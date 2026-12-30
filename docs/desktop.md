# Inference desktop

The desktop app bundles the existing dashboard in one Tauri 2 WebView. Rust runs the fixed engine/monitoring/cache commands through the existing launchers; it needs no Python dashboard server. The optional browser dashboard shares the same chart and control code. Engines, model pins, weights and prompt caches keep their existing locations and settings.

## Build and run

The host uses its existing GTK 3 and WebKitGTK 4.1 runtime. Build tools run only in rootless Podman. No host compiler, Node or Python package installation is needed.

```bash
bin/desktop.sh image
bin/desktop.sh build
bin/desktop.sh run
```

`build` produces `cache/desktop/target/release/inference-desktop`. `--debug` selects the development build. Rebuild after changing bundled assets. No updater, distribution packaging or login service is installed.

The app restores normal size, maximization and fullscreen state. Press F11 to toggle fullscreen. A second launch focuses the existing window for this checkout. The app ID is `local.strix-halo.inference`, independent of Den. Browser storage, window state, inspector record and rotated native logs live under `cache/desktop/`, outside engine prompt caches.

Closing the window leaves engines and monitoring running. The app does not own them: it reads their state from Podman, and engines started from the CLI keep running too. Closing during a start, stop or cache operation is refused until that operation finishes. On each close request, the app asks Podman for running engine containers. The first close while one runs keeps the window open and says so in the notice line; a second close leaves it running. A different container, such as a later run of the same engine, warns again. Click the engine's Stop button, such as **Stop Gufo**, to free its memory; **Stop monitoring** stops only monitoring. Ordinary close cancels and reaps only the app's log viewers. Start/stop remains explicit; changing a weight selection never replaces a running engine. Profile availability and cache sizes refresh every 30 seconds and after operations. The app polls live container state two seconds after each check finishes. The Halogen card allows three seconds for `/health` to confirm that the engine answered its ping.

Engine and monitoring starts run their launcher under `systemd-run --user --scope --collect` as `strix-halo-<engine>-<launch ms>.scope` or `strix-halo-monitoring-<launch ms>.scope`. These units hold the long-lived conmon, pasta and `npu-exporter.py` processes the launchers leave behind, so they stay out of the app's own unit, which KDE stops with its control group at logout or on `systemctl --user stop`. A scope ends once its processes exit, after the engine or monitoring stops, whichever way it was stopped. Each start gets a new name, so a scope left behind by a timed-out start cannot block the retry. `systemctl --user status 'strix-halo-*'` lists them. The scopes still belong to the user manager: without lingering (`loginctl show-user $USER -p Linger`), it stops about ten seconds after the last session ends, taking engines and monitoring with it. If `systemctl --user` cannot reach a user manager, starts run directly as before. CLI launches are unchanged; stops and cache clears need no scope.

## Themes

Pick a look from **Theme** in the header. The app opens in **Stargate** and remembers your choice; the browser dashboard keeps its own.

| Theme | What it shows |
| --- | --- |
| Stargate | The running engine as an open gate. The lit chevrons are its launch settings, locking one by one while it loads. The lit symbols show how full the context is. |
| Flight deck | Round gauges for Decode and Prefill, a run lever per engine and memory drawn as a tank. |
| Silicon | The chip from above. Lit GPU, CPU and NPU cells show load, and the memory packages fill with RAM used. |
| Dark lab, Light lab | Every reading on one shared timeline. Hover over it to read all lanes at that moment. |
| Star Trek | An engineering console. Prefill and Decode drive the two halves of the reactor. |

Every theme has the same controls: engines, settings, prompt caches, monitoring, range, refresh and logs. **Logs** enlarges the log and closes it again. The log follows the running engine until you choose another source. **All readings** switches to the plain page with every chart and counter, including those the themes leave out, such as cache evictions and latency percentiles.

Once an engine has loaded with the page open, themes show its usual load time for those weights. Shading for "RAM left, estimate" follows the same rule as the Halogen section: available memory minus mapped file pages while Halogen runs.

Choose **Image input** on the engine card before clicking **Start** or Halogen’s **Start with NPU**. It defaults off for Halogen and Gufo and on for [Crucible](crucible.md), and the app remembers your choice for each weight profile. The single Crucible choice, Mistral 5 Nano, includes the vision encoder. Stop the active engine before switching. A disabled checkbox with a download command means that the selected profile needs vision files. You can start it with text input while those files are missing. Once running, the card shows the configured vision mode and, for Gufo and Crucible, the Pi model ID to select.

On the Halogen card, select the weights first and open [Halogen settings](weight-profiles.md#halogen-settings). Choose speculative decoding, Pi starting effort, maximum thinking tokens, context, active slots, prompt caching, SSD budget and 8-bit or 16-bit KV. **Save settings** remembers these choices for the selected profile. Both **Start** and **Start with NPU** use them. With Qwen4 HT5, Auto selects DFlash2 and **Context** goes up to **1M**. Every Halogen profile defaults to **256K**. The running card shows the container’s launch settings.

On the Gufo card, open [Gufo settings](weight-profiles.md#gufo-settings) after selecting the weights. Choose speculative decoding, Pi starting effort, context, sessions, RAM cache and SSD cache. The app remembers these choices for each profile. **QFN** in a weight name stands for Qwen3.8 Flash-Next.

On the Crucible card, open **Nano settings** before starting. Choose [Pi’s starting model and effort, maximum thinking tokens, answer room, tool retry, precision, context, RAM and SSD caches, reply reuse, MTP and prompt lookup](crucible.md#launch-choices), then click **Save settings**. The app remembers these choices between launches. **Context** defaults to **256K** and supports up to **1M** (1,048,576 tokens). All four Nano variants use the selected window on the next start. The browser dashboard stores its choices separately. Image input stays on the card. Packed precision and RAM-only caching are the defaults. [EXL3](crucible.md#exl3-availability) requires a one-time download. [Reply reuse](crucible.md#reply-reuse) starts off and applies to Packed and EXL3. Exact handles it automatically. With RAM cache enabled, choose an [SSD cache](crucible.md#ssd-conversation-state) size to reuse conversation state across restarts. Choosing **Off** leaves existing files on disk. In Pi, use `/model` to switch between Stock, Prime, Abliterated and Prime + Abliterated, and `/thinking` to change effort.

Under **Nano settings → Automatic KV cleanup**, choose Off (default), 1, 5, 15 or 30 minutes. Crucible can evict unused GPU cache pages after that delay. Once Crucible is ready, [Release idle KV](crucible.md#release-idle-kv-memory) shows how much GPU memory Crucible returned and how many cached pages it evicted. Start [monitoring](monitoring.md) for request counts, decode speed, KV pages and speculative acceptance.

In **All readings**, click anywhere in the header metrics to toggle the two-minute graphs. The mode persists; history does not. Temperature is CPU / GPU. APU power includes CPU power. RAM* is kernel-accounted usage (`MemTotal - MemAvailable`); Halogen's pinned weights can still appear reclaimable, so this understates use while Halogen has them loaded. GTT overlaps RAM and is never added to it. These header readings work without monitoring; the historical dashboard charts require `bin/monitor.sh start`.

## Agent debugging

```bash
bin/desktop.sh run --inspect
tests/browser.py views
tests/browser.py eval @main - <<<'document.title'
tests/browser.py shot @main cache/test/dashboard.png
tests/browser.py console @main
tests/browser.py network @main 3 reload
tests/browser.py click @main '#logs'
```

The helper supports evaluation, screenshots, console history, network capture, synthetic clicks/drags/typing/keys and raw inspector methods. Its docstring lists commands. This is WebKit's inspector protocol, not CDP. Input is DOM-dispatched and untrusted, so it cannot drive native dialogs or the native F11 shortcut. Network capture has no prior history or response bodies. Commands serialize per view; a long capture holds the inspector until it finishes.

Inspection is chosen at startup. Close an ordinary app before launching `--inspect`; a second launch only focuses it. The inspector is unauthenticated and permits code execution in the privileged dashboard. Explicit inspection uses a random loopback address/port recorded in a mode-600 file; ordinary launch clears inherited inspector variables and opens no inspector. Local processes can still discover it. Do not publish its address. Rerun discovery/evaluation/screenshot/console checks after WebKitGTK upgrades.

## Checks

```bash
bin/desktop.sh test
tests/browser.py desktop-check
bin/desktop.sh build --agent-debug
tests/browser.py desktop-window-check
bin/desktop.sh build
python3 tests/npu_exporter.py
python3 tests/dashboard.py
python3 tests/run.py
python3 tests/monitor.py
python3 tests/halogen_metrics.py
python3 tests/gufo_metrics.py
```

The native IPC fixture uses independent storage and stub launchers, not real engines. With monitoring running and engines stopped, `tests/browser.py desktop-memory` measures charts, logs, a minimize request and an explicitly hidden window. The window check uses native GTK key events and six real restarts; its probe exists only in `--agent-debug` builds. Restore a normal release build afterward. The existing live engine tests require an already-ready engine and run short generation and cancellation checks; run one engine at a time and never interrupt a user workload.

## Implementation boundaries

The page's existing JSDoc-typed chart implementation remains a single checked JavaScript source at `config/monitoring/dashboard.js`. The native transport and header are strict TypeScript. Themes live in `config/monitoring/themes/`. `core.js` turns the panel queries, container state and native sensors into one model and moves the existing controls into the active theme, so a theme only decides layout and drawing. To add one, call `strixThemes.register` in a new script, list the script in `dashboard.html` and place every control named in `core.js`; `tests/browser.py desktop-check` fails when one is missing. The Stargate and Silicon pictures are rendered from `.scratch/desktop-redesign/scenes/`. Theme fonts are open licensed, with their licences beside them. Both pass TypeScript 7 checking during every build. This avoids rewriting the proven chart implementation merely to change its syntax. Panel JSON remains in `dashboard.html`, where the Prometheus tests read it. The browser fallback serves the shared CSS and JavaScript with no build step.

The WebView directly queries the read-only Prometheus API at `127.0.0.1:9090`; its CORS behavior was checked in WebKitGTK. CSP permits that one network origin, local assets and Tauri IPC. Inline styles are allowed for the existing chart styling; inline scripts are not. Native commands also check the bundled origin and view label. No native command accepts arbitrary executable paths or shell text. Logs stream through Tauri channels, with explicit cancellation, renderer/reload cleanup and a bounded display buffer.

NPU collection belongs to monitoring. `bin/npu-exporter.py` serves read-only metrics on `127.0.0.1:9098`; it uses the existing standard-library Python ioctl reader, with Halogen's health gate before opening the device. Monitoring starts/stops it independently of the GUI. Locked lifecycle files, a process identity check and Linux pidfds guard shutdown against PID reuse. The browser helper keeps port 9099 and proxies its legacy `/metrics` path to the collector. Restart old browser helpers after updating; stop/start monitoring to reload the scrape target. No second collector should scrape the device through an old helper.

Inference refuses starts while Den's named ComfyUI container runs. This closes the previous one-way check, but the launchers use independent startup locks: simultaneous starts across both repositories are still a race. A shared lock needs a coordinated Den change; this port does not claim strict cross-app exclusion.

## Dependency pins

Direct dependencies were rechecked against crates.io and npm on 2026-11-17: Tauri 2.12.6, tauri-build 2.7.5, serde 1.0.229, serde_json 1.0.154, Tokio 1.54.1, libc 0.2.191, WebKitGTK bindings 2.0.2, TypeScript 7.0.2 and npm 12.2.2. GTK bindings remain 0.18.2 because that is the API version shared by Tauri/wry and WebKitGTK; the newer 0.19 line is not a compatible substitution. Rust 1.100 and Node 26.13.1 LTS build images are digest-pinned. Cargo.lock and package-lock.json fix the resolved dependency graph. [Tauri releases](https://github.com/tauri-apps/tauri/releases), [TypeScript releases](https://github.com/microsoft/TypeScript/releases) and [Node 26.13.1](https://nodejs.org/en/blog/release/v26.13.1/) document the selected release lines.

See [desktop validation](desktop-validation.md) for measurements and exercised behavior.
