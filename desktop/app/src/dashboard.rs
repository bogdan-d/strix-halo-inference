//! Fixed native controls; launchers remain the authority for engine configuration.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        atomic::{AtomicU64, AtomicUsize, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant, SystemTime},
};
use tauri::{ipc::Channel, Webview};
use tokio::{io::AsyncReadExt, process::Command, sync::oneshot, time::timeout};

const ENGINES: [&str; 3] = ["halogen", "gufo", "crucible"];
const CONTEXT_CHOICES: [u32; 7] = [32768, 65536, 131072, 262144, 524288, 786432, 1048576];
const THINKING_CAPS: [u32; 8] = [0, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const COMPONENTS: [&str; 3] = ["prometheus", "exporter", "probe"];
pub struct Backend {
    pub root: PathBuf,
    busy: Mutex<BTreeMap<String, String>>,
    details: tokio::sync::Mutex<Option<(Instant, Value)>>,
    revision: AtomicU64,
    viewer: Mutex<Option<(u64, oneshot::Sender<()>)>>,
    active_viewers: Arc<AtomicUsize>,
    close_warned: Mutex<Vec<String>>,
}
impl Backend {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            busy: Mutex::new(BTreeMap::new()),
            details: tokio::sync::Mutex::new(None),
            revision: AtomicU64::new(0),
            viewer: Mutex::new(None),
            active_viewers: Arc::new(AtomicUsize::new(0)),
            close_warned: Mutex::new(Vec::new()),
        }
    }
    pub fn has_viewers(&self) -> bool {
        self.active_viewers.load(Ordering::SeqCst) > 0
    }
    pub fn is_busy(&self) -> bool {
        !self.busy.lock().unwrap().is_empty()
    }
    // Asks Podman at close time, independent of polling. Each running engine container warns once; a close
    // that finds only acknowledged containers goes through. Blocks the caller for at most two seconds.
    // `run` appends stderr, so only exact `strix-halo-<engine> <id>` lines count; Podman warnings cannot match.
    pub fn close_warning(&self) -> Option<String> {
        let query = run(
            command(
                &self.root,
                "podman",
                &["ps", "--filter", "status=running", "--format", "{{.Names}} {{.ID}}"],
            ),
            2,
        );
        let text = match tauri::async_runtime::block_on(query) {
            Ok(result) if result.status == 200 => result.text,
            other => {
                eprintln!("close check: {other:?}");
                return None;
            }
        };
        let running: Vec<(&str, &str)> = text
            .lines()
            .filter_map(|line| {
                let (name, id) = line.split_once(' ')?;
                let engine = ENGINES.into_iter().find(|e| name == format!("strix-halo-{e}"))?;
                Some((engine, id.trim()))
            })
            .collect();
        let mut warned = self.close_warned.lock().unwrap();
        let mut fresh: Vec<String> = running
            .iter()
            .filter(|(_, id)| !warned.iter().any(|w| w == id))
            .map(|(engine, _)| format!("{}{}", engine[..1].to_uppercase(), &engine[1..]))
            .collect();
        *warned = running.iter().map(|(_, id)| id.to_string()).collect();
        fresh.dedup();
        let names = fresh.join(" and ");
        let stop = fresh.iter().map(|n| format!("Stop {n}")).collect::<Vec<_>>().join(" or ");
        let verb = if fresh.len() == 1 { "is" } else { "are" };
        (!fresh.is_empty()).then(|| format!("{names} {verb} still running and will keep using memory. Click {stop}, or close again to leave it running."))
    }
    fn acquire(&self, target: &str, state: &str) -> Result<Busy<'_>, String> {
        let mut busy = self.busy.lock().unwrap();
        if busy.contains_key(target) {
            return Err(format!("{target} already has an operation running"));
        }
        busy.insert(target.into(), state.into());
        Ok(Busy(self, target.into()))
    }
    pub fn stop_logs(&self, id: Option<u64>) {
        let mut viewer = self.viewer.lock().unwrap();
        if viewer
            .as_ref()
            .is_some_and(|(current, _)| id.is_none_or(|id| id == *current))
        {
            if let Some((_, cancel)) = viewer.take() {
                let _ = cancel.send(());
            }
        }
    }
}
struct Busy<'a>(&'a Backend, String);
impl Drop for Busy<'_> {
    fn drop(&mut self) {
        self.0.busy.lock().unwrap().remove(&self.1);
        self.0.revision.fetch_add(1, Ordering::SeqCst);
    }
}
pub fn authorize(view: &Webview) -> Result<(), String> {
    let url = view.url().map_err(|e| e.to_string())?;
    if view.label() == "main"
        && (url.scheme() == "tauri"
            || (url.scheme() == "http" && url.host_str() == Some("tauri.localhost")))
    {
        Ok(())
    } else {
        Err("Only the bundled dashboard may use native controls".into())
    }
}
#[derive(Debug, Serialize)]
pub struct CommandResult {
    status: u16,
    text: String,
}
fn command(root: &Path, program: &str, args: &[&str]) -> Command {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .current_dir(root)
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    for name in [
        "WEIGHTS",
        "GUFO_MODEL",
        "NPU_MODELS",
        "VISION",
        "HALOGEN_DRAFTER",
        "HALOGEN_KV_SLOTS",
        "HALOGEN_PROMPT_CACHE",
        "HALOGEN_SSD_GIB",
        "HALOGEN_REASONING",
        "HALOGEN_MAX_THINKING_TOKENS",
        "GUFO_SESSIONS",
        "GUFO_RAM_GIB",
        "GUFO_SSD_GIB",
        "GUFO_REASONING",
        "CRUCIBLE_EXACT",
        "CRUCIBLE_PRECISION",
        "CRUCIBLE_NEMO_TRUNK",
        "CRUCIBLE_NEMO_REUSE_REPLY",
        "CRUCIBLE_CACHE_MIB",
        "CRUCIBLE_SSD_GIB",
        "CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS",
        "CRUCIBLE_LOOKUP",
        "CRUCIBLE_REASONING",
        "CRUCIBLE_PI_MODEL",
        "CRUCIBLE_MAX_THINKING_TOKENS",
        "CRUCIBLE_THINKING_ANSWER_ROOM",
        "CRUCIBLE_TOOL_CALL_RETRY",
    ] {
        cmd.env_remove(name);
    }
    cmd
}
async fn run(mut cmd: Command, seconds: u64) -> Result<CommandResult, String> {
    let child = cmd.spawn().map_err(|e| e.to_string())?;
    let pid = child.id().ok_or("Helper exited before waiting")?;
    let wait = child.wait_with_output();
    tokio::pin!(wait);
    let output = match timeout(Duration::from_secs(seconds), &mut wait).await {
        Ok(result) => result.map_err(|e| e.to_string())?,
        Err(_) => {
            unsafe {
                libc::kill(-(pid as i32), libc::SIGKILL);
            }
            let _ = timeout(Duration::from_secs(5), &mut wait).await;
            return Err(format!(
                "No result after {seconds} seconds. Inspect the engine status before retrying."
            ));
        }
    };
    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    Ok(CommandResult {
        status: if output.status.success() { 200 } else { 409 },
        text,
    })
}
#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Halogen,
    Gufo,
    Crucible,
}
impl Engine {
    fn name(&self) -> &'static str {
        match self {
            Self::Halogen => "halogen",
            Self::Gufo => "gufo",
            Self::Crucible => "crucible",
        }
    }
}
#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Precision {
    Packed,
    Exl3,
    Exact,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HalogenSettings {
    context: u32,
    slots: u8,
    kv8: bool,
    prompt_cache: u8,
    ssd_gib: u8,
    drafter: String,
    reasoning: String,
    max_thinking_tokens: u32,
}

impl HalogenSettings {
    fn apply(&self, cmd: &mut Command, profile: &str) -> Result<(), String> {
        let qwen4 = profile == "qwen4-35b-a3b";
        if !CONTEXT_CHOICES.contains(&self.context)
            || (!qwen4 && self.context > 262144)
            || !THINKING_CAPS.contains(&self.max_thinking_tokens)
            || !matches!(self.slots, 1 | 2 | 4 | 8)
            || self.prompt_cache > 2
            || !matches!(self.ssd_gib, 0 | 4 | 8 | 16 | 32 | 64)
            || (self.prompt_cache == 0 && self.ssd_gib != 0)
            || !(matches!(self.drafter.as_str(), "auto" | "off")
                || (qwen4 && matches!(self.drafter.as_str(), "mtp" | "block")))
            || !(matches!(self.reasoning.as_str(), "off" | "low" | "xhigh")
                || self.reasoning == if qwen4 { "high" } else { "medium" })
        {
            return Err("Invalid Halogen settings".into());
        }
        cmd.env("CONTEXT", self.context.to_string())
            .env("HALOGEN_KV_SLOTS", self.slots.to_string())
            .env("KV8", if self.kv8 { "on" } else { "off" })
            .env("HALOGEN_PROMPT_CACHE", self.prompt_cache.to_string())
            .env("HALOGEN_SSD_GIB", self.ssd_gib.to_string())
            .env("HALOGEN_DRAFTER", &self.drafter)
            .env(
                "SPECULATIVE",
                if self.drafter == "off" { "off" } else { "on" },
            )
            .env("HALOGEN_REASONING", &self.reasoning)
            .env(
                "HALOGEN_MAX_THINKING_TOKENS",
                self.max_thinking_tokens.to_string(),
            );
        Ok(())
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GufoSettings {
    context: u32,
    sessions: u8,
    ram_gib: u64,
    ssd_gib: u64,
    speculative: String,
    reasoning: String,
}

impl GufoSettings {
    // Checks the fixed choices. The launcher refuses a combination the selected weights do not support.
    fn apply(&self, cmd: &mut Command) -> Result<(), String> {
        if !CONTEXT_CHOICES.contains(&self.context)
            || !matches!(self.sessions, 1 | 2 | 4 | 8)
            || !matches!(self.ram_gib, 0 | 1 | 2 | 4 | 8)
            || !matches!(self.ssd_gib, 0 | 4 | 8 | 16 | 32 | 64)
            || !matches!(self.speculative.as_str(), "on" | "mtp" | "off")
            || !matches!(
                self.reasoning.as_str(),
                "off" | "low" | "medium" | "high" | "xhigh"
            )
        {
            return Err("Invalid Gufo settings".into());
        }
        cmd.env("CONTEXT", self.context.to_string())
            .env("GUFO_SESSIONS", self.sessions.to_string())
            .env("GUFO_RAM_GIB", self.ram_gib.to_string())
            .env("GUFO_SSD_GIB", self.ssd_gib.to_string())
            .env("SPECULATIVE", &self.speculative)
            .env("GUFO_REASONING", &self.reasoning);
        Ok(())
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CrucibleSettings {
    context: u32,
    cache_mib: u32,
    ssd_gib: u32,
    kv_cleanup_seconds: u32,
    pi_model: String,
    reasoning: String,
    max_thinking_tokens: u32,
    answer_room: String,
    tool_retry: bool,
    precision: Precision,
    reuse_reply: bool,
    mtp: bool,
    lookup: bool,
}

impl CrucibleSettings {
    fn apply(&self, cmd: &mut Command) -> Result<(), String> {
        if !CONTEXT_CHOICES.contains(&self.context)
            || !matches!(self.cache_mib, 0 | 1024 | 2048 | 4096 | 8192)
            || !matches!(self.ssd_gib, 0 | 4 | 8 | 16 | 32 | 64)
            || !matches!(self.kv_cleanup_seconds, 0 | 60 | 300 | 900 | 1800)
            || !THINKING_CAPS.contains(&self.max_thinking_tokens)
            || (self.ssd_gib != 0 && self.cache_mib == 0)
            || (self.reuse_reply && matches!(self.precision, Precision::Exact))
            || !matches!(
                self.pi_model.as_str(),
                "mistral-5-nano"
                    | "mistral-5-nano-prime"
                    | "mistral-5-nano-ablit"
                    | "mistral-5-nano-prime-ablit"
            )
            || (self.answer_room != "auto"
                && !self
                    .answer_room
                    .parse::<u32>()
                    .is_ok_and(|n| n <= 262144 && n.to_string() == self.answer_room))
            || !matches!(self.reasoning.as_str(), "off" | "low" | "high" | "max")
            || (self.lookup && !self.mtp)
        {
            return Err("Invalid Crucible settings".into());
        }
        cmd.env("CONTEXT", self.context.to_string())
            .env("CRUCIBLE_CACHE_MIB", self.cache_mib.to_string())
            .env("CRUCIBLE_SSD_GIB", self.ssd_gib.to_string())
            .env(
                "CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS",
                self.kv_cleanup_seconds.to_string(),
            )
            .env("CRUCIBLE_REASONING", &self.reasoning)
            .env("CRUCIBLE_PI_MODEL", &self.pi_model)
            .env(
                "CRUCIBLE_MAX_THINKING_TOKENS",
                self.max_thinking_tokens.to_string(),
            )
            .env("CRUCIBLE_THINKING_ANSWER_ROOM", &self.answer_room)
            .env(
                "CRUCIBLE_TOOL_CALL_RETRY",
                if self.tool_retry { "1" } else { "0" },
            )
            .env(
                "CRUCIBLE_PRECISION",
                match self.precision {
                    Precision::Packed => "packed",
                    Precision::Exl3 => "exl3",
                    Precision::Exact => "exact",
                },
            )
            .env(
                "CRUCIBLE_NEMO_REUSE_REPLY",
                if self.reuse_reply { "1" } else { "0" },
            )
            .env("SPECULATIVE", if self.mtp { "on" } else { "off" })
            .env("CRUCIBLE_LOOKUP", if self.lookup { "7" } else { "0" });
        Ok(())
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Action {
    Start {
        engine: Engine,
        profile: String,
        npu: bool,
        vision: Option<bool>,
        halogen: Option<HalogenSettings>,
        gufo: Option<GufoSettings>,
        crucible: Option<CrucibleSettings>,
    },
    Stop {
        engine: Engine,
    },
    Clear {
        engine: Engine,
    },
    ReleaseKv,
    Monitoring {
        start: bool,
    },
}
fn action_args(action: &Action) -> Result<(&str, &str, Vec<String>), String> {
    let (target, state, args) = match action {
        Action::Start {
            engine,
            profile,
            npu,
            halogen,
            gufo,
            crucible,
            ..
        } => {
            if profile.is_empty()
                || !profile
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            {
                return Err("Invalid weight profile".into());
            }
            if *npu && !matches!(engine, Engine::Halogen) {
                return Err("Only Halogen supports NPU models".into());
            }
            if halogen.is_some() && !matches!(engine, Engine::Halogen) {
                return Err("Only Halogen accepts Halogen settings".into());
            }
            if gufo.is_some() && !matches!(engine, Engine::Gufo) {
                return Err("Only Gufo accepts Gufo settings".into());
            }
            if crucible.is_some() && !matches!(engine, Engine::Crucible) {
                return Err("Only Crucible accepts Nano settings".into());
            }
            (
                engine.name(),
                "starting",
                vec!["bin/run.sh", engine.name(), "start", "--weights", profile],
            )
        }
        Action::Stop { engine } => (
            engine.name(),
            "stopping",
            vec!["bin/run.sh", engine.name(), "stop"],
        ),
        Action::Clear { engine } => (
            engine.name(),
            "clearing",
            vec!["bin/cache.sh", engine.name(), "clear"],
        ),
        Action::ReleaseKv => (
            "crucible",
            "releasing",
            vec!["bin/run.sh", "crucible", "release-kv"],
        ),
        Action::Monitoring { start } => (
            "monitoring",
            if *start { "starting" } else { "stopping" },
            vec!["bin/monitor.sh", if *start { "start" } else { "stop" }],
        ),
    };
    Ok((target, state, args.into_iter().map(str::to_owned).collect()))
}
fn npu_models() -> String {
    std::env::var("DASHBOARD_NPU_MODELS")
        .unwrap_or_else(|_| "decider-0.8b,embeddinggemma-2,qwen3guard-stream-0.6b".into())
}
async fn weights(root: &Path, engine: &str) -> Result<Vec<Value>, String> {
    let result = run(
        command(
            root,
            "python3",
            &["-I", "bin/weights.py", engine, "dashboard"],
        ),
        15,
    )
    .await?;
    if result.status != 200 {
        return Err(result.text);
    }
    serde_json::from_str::<Vec<Value>>(&result.text)
        .map_err(|e| format!("Invalid dashboard profiles: {e}"))
}
#[tauri::command]
pub async fn dashboard_action(
    webview: Webview,
    backend: tauri::State<'_, Backend>,
    action: Action,
) -> Result<CommandResult, String> {
    authorize(&webview)?;
    let (target, state, args) = action_args(&action)?;
    let _busy = backend.acquire(target, state)?;
    let mut argv = vec!["bash".to_owned()];
    argv.extend(args);
    // Starts leave conmon, pasta and the NPU collector running. Give them their own user scope, so stopping
    // the app's own unit (logout, KDE) cannot kill them under a running container. --scope execs in place,
    // keeping this PID, its pipes and the process-group timeout. Without a reachable user manager, run directly.
    // A per-launch suffix keeps a scope that outlived a timed-out start from blocking the retry.
    let long_lived = matches!(
        action,
        Action::Start { .. } | Action::Monitoring { start: true }
    );
    if long_lived
        && run(
            command(
                &backend.root,
                "systemctl",
                &["--user", "show", "--property=Version"],
            ),
            2,
        )
        .await
        .is_ok_and(|r| r.status == 200)
    {
        let launch = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap_or_default();
        let unit = format!("--unit=strix-halo-{target}-{}", launch.as_millis());
        let scope = [
            "systemd-run",
            "--user",
            "--scope",
            "--collect",
            "--quiet",
            &unit,
            "--",
        ];
        argv.splice(0..0, scope.map(str::to_owned));
    }
    let mut cmd = command(
        &backend.root,
        &argv[0],
        &argv[1..].iter().map(String::as_str).collect::<Vec<_>>(),
    );
    if let Action::Start {
        engine,
        profile,
        vision,
        npu,
        halogen,
        gufo,
        crucible,
    } = &action
    {
        let entries = weights(&backend.root, engine.name()).await?;
        let entry = entries
            .iter()
            .find(|entry| entry["id"] == *profile && entry["available"] == true)
            .ok_or("Unknown or unavailable weight profile; refresh the selection")?;
        let enabled = vision.unwrap_or(matches!(engine, Engine::Crucible));
        if enabled && entry["vision_available"] != true {
            return Err(format!(
                "Vision unavailable for {profile}. {}",
                entry["vision_download"].as_str().unwrap_or("")
            ));
        }
        cmd.env("VISION", if enabled { "on" } else { "off" });
        if let Some(settings) = halogen {
            settings.apply(&mut cmd, profile)?;
        }
        if let Some(settings) = gufo {
            settings.apply(&mut cmd)?;
        }
        if let Some(settings) = crucible {
            settings.apply(&mut cmd)?;
        }
        if *npu {
            cmd.env("NPU_MODELS", npu_models());
        }
    }
    eprintln!("dashboard_action: {action:?}");
    let result = run(cmd, 180).await;
    eprintln!(
        "dashboard_action finished: {}",
        result
            .as_ref()
            .map(|r| r.status.to_string())
            .unwrap_or_else(|e| e.clone())
    );
    result
}
fn disk_bytes(path: &Path) -> std::io::Result<u64> {
    use std::os::unix::fs::MetadataExt;
    let entries = match fs::read_dir(path) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(e) => return Err(e),
    };
    let mut bytes = 0;
    for entry in entries {
        let entry = entry?;
        let meta = match fs::symlink_metadata(entry.path()) {
            Ok(meta) => meta,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error),
        };
        bytes += if meta.is_dir() {
            disk_bytes(&entry.path())?
        } else {
            meta.blocks() * 512
        };
    }
    Ok(bytes)
}
async fn details(backend: &Backend) -> Result<Value, String> {
    let mut cache = backend.details.lock().await;
    let revision = backend.revision.load(Ordering::SeqCst);
    if let Some((when, value)) = &*cache {
        if when.elapsed() < Duration::from_secs(30) && value["revision"] == revision {
            return Ok(value.clone());
        }
    }
    let mut entries = json!({});
    for engine in ENGINES {
        entries[engine] = Value::Array(weights(&backend.root, engine).await?);
    }
    let cache_root = std::env::var_os("CACHE_ROOT")
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(std::env::var_os("HOME").unwrap_or_default())
                .join(".cache/strix-halo-inference")
        });
    let caches = tauri::async_runtime::spawn_blocking(move || -> Result<Value, String> {
        let mut values = json!({});
        for engine in ENGINES {
            values[engine] =
                json!(disk_bytes(&cache_root.join(engine)).map_err(|e| e.to_string())?);
        }
        Ok(values)
    })
    .await
    .map_err(|e| e.to_string())??;
    let value = json!({"weights":entries,"caches":caches,"revision":revision});
    *cache = Some((Instant::now(), value.clone()));
    Ok(value)
}
fn state_from(
    containers: &Value,
    busy: &BTreeMap<String, String>,
    ready: &[bool; ENGINES.len()],
) -> Result<Value, String> {
    let list = containers.as_array().ok_or("Invalid Podman response")?;
    let named = |name: &str| {
        list.iter().find(|c| {
            c["Names"]
                .as_array()
                .is_some_and(|names| names.iter().any(|n| n == name))
        })
    };
    let mut engines = json!({});
    let mut logs = Vec::new();
    for (i, engine) in ENGINES.iter().enumerate() {
        let c = named(&format!("strix-halo-{engine}"));
        let state = busy.get(*engine).map(String::as_str).unwrap_or(match c {
            None => "stopped",
            Some(c) if c["State"] != "running" => "stopping",
            _ if ready[i] => "ready",
            _ => "starting",
        });
        engines[*engine] = json!({"state":state,"since":c.map(|c|c["StartedAt"].clone()).unwrap_or(json!(0)),
            "weights":c.map(|c|c["Labels"]["io.strix-halo-inference.weights"].as_str().unwrap_or("unknown")),
            "vision":c.and_then(|c|c["Labels"]["io.strix-halo-inference.vision"].as_str()),
            "halogen":c.and_then(|c|c["Labels"]["io.strix-halo-inference.halogen"].as_str()),
            "gufo":c.and_then(|c|c["Labels"]["io.strix-halo-inference.gufo"].as_str()),
            "crucible":c.and_then(|c|c["Labels"]["io.strix-halo-inference.crucible"].as_str()),
            "pi_model":c.and_then(|c|c["Labels"]["io.strix-halo-inference.pi-model"].as_str())});
        if c.is_some() {
            logs.push(*engine);
        }
    }
    let mut running = 0;
    for component in COMPONENTS {
        if let Some(c) = named(&format!("strix-halo-monitor-{component}")) {
            logs.push(component);
            if c["State"] == "running" {
                running += 1;
            }
        }
    }
    Ok(
        json!({"engines":engines,"logs":logs,"monitoring":busy.get("monitoring").map(String::as_str).unwrap_or(match running {0=>"off",3=>"on",_=>"partial"}),"npu_models":npu_models()}),
    )
}
#[tauri::command]
pub async fn dashboard_state(
    webview: Webview,
    backend: tauri::State<'_, Backend>,
) -> Result<Value, String> {
    authorize(&webview)?;
    let result = run(
        command(
            &backend.root,
            "podman",
            &["ps", "--all", "--format", "json"],
        ),
        10,
    )
    .await?;
    if result.status != 200 {
        return Err(result.text);
    }
    let containers: Value = serde_json::from_str(&result.text).map_err(|e| e.to_string())?;
    let mut ready = [false; ENGINES.len()];
    // Halogen's /health waits for an engine PONG, which can take over a second at idle.
    for (i, (url, seconds)) in [
        ("http://127.0.0.1:8731/health", 3),
        ("http://127.0.0.1:8080/ready", 1),
        ("http://127.0.0.1:8790/health", 1),
    ]
    .into_iter()
    .enumerate()
    {
        if containers.as_array().is_some_and(|list| {
            list.iter().any(|c| {
                c["State"] == "running"
                    && c["Names"].as_array().is_some_and(|names| {
                        names
                            .iter()
                            .any(|n| n == &format!("strix-halo-{}", ENGINES[i]))
                    })
            })
        }) {
            ready[i] = run(
                command(
                    &backend.root,
                    "curl",
                    &[
                        "--noproxy",
                        "*",
                        "-fsS",
                        "--max-time",
                        &seconds.to_string(),
                        "-o",
                        "/dev/null",
                        url,
                    ],
                ),
                seconds + 1,
            )
            .await
            .is_ok_and(|r| r.status == 200);
        }
    }
    let extra = details(&backend).await?;
    let mut value = state_from(&containers, &backend.busy.lock().unwrap(), &ready)?;
    value["weights"] = extra["weights"].clone();
    value["caches"] = extra["caches"].clone();
    Ok(value)
}
fn log_args(source: &str) -> Result<Vec<&str>, String> {
    if ENGINES.contains(&source) {
        Ok(vec!["bin/run.sh", source, "logs", "--follow"])
    } else if COMPONENTS.contains(&source) {
        Ok(vec!["bin/monitor.sh", source, "logs", "--follow"])
    } else {
        Err("Unknown log source".into())
    }
}
#[derive(Clone, Serialize)]
pub struct LogChunk {
    bytes: Vec<u8>,
    done: bool,
}
#[tauri::command]
pub fn logs_stop(
    webview: Webview,
    backend: tauri::State<'_, Backend>,
    id: u64,
) -> Result<(), String> {
    authorize(&webview)?;
    backend.stop_logs(Some(id));
    Ok(())
}
#[tauri::command]
pub async fn logs_start(
    webview: Webview,
    backend: tauri::State<'_, Backend>,
    source: String,
    id: u64,
    channel: Channel<LogChunk>,
) -> Result<(), String> {
    authorize(&webview)?;
    let args = log_args(&source)?;
    let mut child = command(&backend.root, "bash", &args)
        .spawn()
        .map_err(|e| e.to_string())?;
    let pid = child.id().ok_or("Log viewer exited")?;
    let mut stdout = child.stdout.take().unwrap();
    let mut stderr = child.stderr.take().unwrap();
    let (cancel, mut canceled) = oneshot::channel();
    backend.stop_logs(None);
    *backend.viewer.lock().unwrap() = Some((id, cancel));
    let active = backend.active_viewers.clone();
    active.fetch_add(1, Ordering::SeqCst);
    tauri::async_runtime::spawn(async move {
        let mut out = [0; 8192];
        let mut err = [0; 8192];
        let mut out_end = false;
        let mut err_end = false;
        loop {
            let chunk = tokio::select! {
                _=&mut canceled => break,
                result=stdout.read(&mut out), if !out_end => match result {Ok(0)|Err(_)=>{out_end=true;Vec::new()},Ok(n)=>out[..n].to_vec()},
                result=stderr.read(&mut err), if !err_end => match result {Ok(0)|Err(_)=>{err_end=true;Vec::new()},Ok(n)=>err[..n].to_vec()},
                _=tokio::time::sleep(Duration::from_secs(1)) => Vec::new(),
            };
            if channel
                .send(LogChunk {
                    bytes: chunk,
                    done: out_end && err_end,
                })
                .is_err()
                || out_end && err_end
            {
                break;
            }
        }
        // Only this viewer's group, never an engine or its detached monitor.
        unsafe {
            libc::kill(-(pid as i32), libc::SIGTERM);
        }
        if timeout(Duration::from_secs(2), child.wait()).await.is_err() {
            unsafe {
                libc::kill(-(pid as i32), libc::SIGKILL);
            }
            let _ = child.wait().await;
        }
        active.fetch_sub(1, Ordering::SeqCst);
    });
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fixed_actions_and_busy_lifetime() {
        for bad in [
            r#"{"kind":"start","engine":"other","profile":"default","npu":false}"#,
            r#"{"kind":"monitoring","start":true,"command":"sh"}"#,
            r#"{"kind":"pull","engine":"halogen"}"#,
        ] {
            assert!(serde_json::from_str::<Action>(bad).is_err());
        }
        assert!(action_args(&Action::Start {
            engine: Engine::Gufo,
            profile: "../x".into(),
            npu: false,
            vision: Some(false),
            halogen: None,
            gufo: None,
            crucible: None,
        })
        .is_err());
        assert!(action_args(&Action::Start {
            engine: Engine::Gufo,
            profile: "default".into(),
            npu: true,
            vision: Some(true),
            halogen: None,
            gufo: None,
            crucible: None,
        })
        .is_err());
        assert_eq!(
            action_args(&Action::Start {
                engine: Engine::Halogen,
                profile: "default".into(),
                npu: true,
                vision: Some(true),
                halogen: None,
                gufo: None,
                crucible: None,
            })
            .unwrap()
            .2,
            vec!["bin/run.sh", "halogen", "start", "--weights", "default"]
        );
        assert!(log_args("../other").is_err());
        let b = Backend::new(PathBuf::new());
        let guard = b.acquire("halogen", "starting").unwrap();
        assert!(b.is_busy());
        assert!(b.acquire("halogen", "stopping").is_err());
        drop(guard);
        assert!(!b.is_busy());
    }
    #[test]
    fn external_state_and_partial_monitoring() {
        let c = json!([{"Names":["strix-halo-gufo"],"State":"running","StartedAt":42,"Labels":{"io.strix-halo-inference.weights":"iq4-xs","io.strix-halo-inference.vision":"on","io.strix-halo-inference.pi-model":"qwen3.8-flash-next-vision"}},{"Names":["strix-halo-monitor-exporter"],"State":"running"}]);
        let state = state_from(&c, &BTreeMap::new(), &[false, true, false]).unwrap();
        assert_eq!(state["engines"]["gufo"]["state"], "ready");
        assert_eq!(state["engines"]["gufo"]["weights"], "iq4-xs");
        assert_eq!(state["engines"]["gufo"]["vision"], "on");
        assert_eq!(
            state["engines"]["gufo"]["pi_model"],
            "qwen3.8-flash-next-vision"
        );
        assert_eq!(state["monitoring"], "partial");
    }
    #[test]
    fn env_scrub_failure_and_timeout() {
        tauri::async_runtime::block_on(async {
            let mut cmd = command(
                Path::new("."),
                "sh",
                &[
                    "-c",
                    "test -z \"$WEIGHTS$GUFO_MODEL$NPU_MODELS$VISION\" && echo refused; exit 1",
                ],
            );
            cmd.env_remove("WEIGHTS");
            let result = run(cmd, 5).await.unwrap();
            assert_eq!(result.status, 409);
            assert!(result.text.contains("refused"));
            let result = run(command(Path::new("."), "sh", &["-c", "sleep 20 & wait"]), 1).await;
            assert!(result.unwrap_err().contains("No result"));
        });
    }
}
