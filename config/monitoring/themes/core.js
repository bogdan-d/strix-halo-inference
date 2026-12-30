// @ts-check
// Themes decide layout and appearance only. This file turns the panel queries, container state and native sensors into one
// Model, and moves the page's existing controls into the active theme, so every theme starts engines and saves settings
// through the same code in dashboard.js. Leaving a theme returns each control to its place in "All readings".

/** @typedef {(number|null)[]} Line One value per entry in Model.times; null is a gap. */
/** @typedef {{label: string, note: string, value: number|null, unit: string, share: number|null, detail: string}} Reading share is 0..1 when the reading is part of a whole. */
/** @typedef {{name: string, ok: boolean|null}} Check null: unavailable. */
/** @typedef {{id: string, name: string, phase: Engine["state"], elapsed: number|null, usualLoad: number|null, weights: string, vision: string, settings: [string, string][],
 *   checks: Check[], decode: Reading, prefill: Reading, pool: Reading, hits: Reading, acceptance: Reading, processing: Reading, deferred: Reading, wait: Reading, extras: Reading[]}} Running */
/** @typedef {{id: string, name: string, phase: Engine["state"], settings: [string, string][], cache: number}} Choice */
/** @typedef {{used: number, total: number}} Usage */
/** @typedef {{now: number, start: number, end: number, times: number[], rangeLabel: string, monitoring: State["monitoring"]|"unknown", history: boolean, stale: boolean,
 *   running: Running|null, engines: Choice[],
 *   host: {gpu: number|null, cpu: number|null, gpuTemp: number|null, cpuTemp: number|null, power: number|null, ram: Usage|null, available: number|null, mapped: number|null, left: number|null, gtt: Usage|null, swap: Usage|null,
 *     diskRead: number|null, diskWrite: number|null, users: {name: string, pid: string, busy: number|null, memory: number|null}[], checks: Check[]},
 *   npu: {busy: number|null, power: number|null, queued: number|null, models: string[]}|null,
 *   lines: {decode: Line, prefill: Line, pool: Line, acceptance: Line, processing: Line, gpu: Line, cpu: Line, gpuTemp: Line, cpuTemp: Line, power: Line, ram: Line, gtt: Line, diskRead: Line, diskWrite: Line},
 *   requests: {from: number, to: number, running: boolean}[]}} Model Bytes, watts, °C, percent 0..100, seconds; times are Unix seconds. */
/** @typedef {{place: (name: string, host: Element) => void, segments: (name: "range"|"refresh", host: Element) => void, asset: (path: string) => string}} Kit */
/** @typedef {{id: string, name: string, script: string, mount: (root: HTMLElement, kit: Kit) => (model: Model) => void}} Theme */

const strixThemes = (() => {
  const BASE = new URL(".", /** @type {HTMLScriptElement} */ (document.currentScript).src).href;
  const DETAILS = "details", DEFAULT = "stargate", KEY = "strix.theme";
  /** @type {Theme[]} */
  const themes = [];
  /** @type {Theme|undefined} */
  let active;
  /** @type {((model: Model) => void)|undefined} */
  let update;
  /** @type {Metrics|undefined} */
  let metrics;
  /** @type {SystemMetrics|null} */
  let sensors = null;
  /** @type {Map<Element, Comment>} */
  const homes = new Map();
  /** @type {(() => void)[]} */
  let mirrors = [];
  const root = h("div", "");
  root.id = "theme-root";
  root.hidden = true;

  // --- Queries ------------------------------------------------------------------------------------------------
  /** @typedef {{instant: Record<string, Sample[]>, lines: Record<string, Line>, context: Context, job: string|undefined}} Metrics */
  /** @param {Section} section @param {"status"|"tiles"|"charts"|"extras"} group @param {string} title @param {string} [name] */
  function find(section, group, title, name) {
    const panel = section[group].find(item => item.title === title);
    const series = panel?.series.find(item => name === undefined || item.label === name);
    if (!panel || !series) throw new Error(`No panel ${section.name} / ${title} / ${name ?? ""}`);
    return {section, panel, series};
  }
  const hostSection = config.host;
  const CPU_TEMPERATURE = "node_hwmon_temp_celsius{job='host'} * on(chip, job, instance) group_left(chip_name) node_hwmon_chip_names{job='host',chip_name='k10temp'}";

  /** What each engine calls the shared readings. Engines count differently, so the label and note stay the panel's own.
   * @type {Record<string, {instant: Record<string, ["tiles"|"charts"|"extras", string, string?]>, lines: Record<string, ["tiles"|"charts", string, string?]>, checks: string[]}>} */
  const SOURCES_BY_ENGINE = {
    halogen: {
      instant: {
        decode: ["tiles", "Decode"], prefill: ["tiles", "Prefill"], pool: ["tiles", "Pool occupancy"], hits: ["tiles", "Cache request hit share"],
        acceptance: ["tiles", "Draft acceptance share"], processing: ["tiles", "Requests in flight", "Processing"], deferred: ["tiles", "Requests in flight", "Deferred"],
        wait: ["tiles", "Longest queue wait"], held: ["charts", "Pool positions, last completed request", "Occupied, busy + held"],
        capacity: ["charts", "Pool positions, last completed request", "Pool capacity"],
      },
      lines: {
        decode: ["charts", "Processing speed", "Decode"], prefill: ["charts", "Processing speed", "Prefill, new tokens"], pool: ["tiles", "Pool occupancy"],
        proposed: ["charts", "Speculative proposal throughput", "Proposed"], accepted: ["charts", "Speculative proposal throughput", "Accepted"], processing: ["tiles", "Requests in flight", "Processing"],
      },
      checks: ["Metrics scrape", "Engine probe"],
    },
    gufo: {
      instant: {
        decode: ["tiles", "Decode"], prefill: ["tiles", "Prefill"], pool: ["tiles", "Context share"], hits: ["tiles", "Prefix-cache hit rate"],
        acceptance: ["tiles", "Draft acceptance share"], processing: ["tiles", "Requests in flight", "Admitted"], deferred: ["tiles", "Requests in flight", "Deferred"],
        wait: ["charts", "Time to first token and queue wait", "Queue p95"], first: ["charts", "Time to first token and queue wait", "TTFT p50"],
      },
      lines: {
        decode: ["charts", "Latest positive request processing speed", "Latest positive decode"], prefill: ["charts", "Latest positive request processing speed", "Latest positive prefill"],
        pool: ["charts", "In-flight logical context share", "In-flight logical fraction"], proposed: ["charts", "Speculative proposal throughput", "Proposed, finish-accounted"],
        accepted: ["charts", "Speculative proposal throughput", "Accepted, finish-accounted"], processing: ["tiles", "Requests in flight", "Admitted"],
      },
      checks: ["Metrics scrape", "Readiness collection", "Model readiness"],
    },
    crucible: {
      instant: {
        decode: ["tiles", "Decode speed"], pages: ["tiles", "KV pages", "Allocated"], cold: ["tiles", "KV pages", "Cold"], acceptance: ["charts", "Speculative acceptance", "Draft"],
        processing: ["tiles", "Requests", "Active"], deferred: ["tiles", "Requests", "Queued"], jobs: ["tiles", "Completed jobs"],
      },
      lines: {decode: ["tiles", "Decode speed"], ratio: ["charts", "Speculative acceptance", "Draft"], processing: ["charts", "Request load", "Active"]},
      checks: ["Metrics scrape", "Model readiness"],
    },
  };

  /** @param {Context} context */
  async function refresh(context) {
    const running = Object.entries(state?.engines ?? {}).find(([, engine]) => engine.state !== "stopped")?.[0];
    const section = config.engines.find(item => item.job === running), sources = running ? SOURCES_BY_ENGINE[running] : undefined;
    /** @type {Record<string, Sample[]>} */
    const instant = {};
    /** @type {Record<string, Line>} */
    const lines = {};
    const count = Math.round((context.end - context.start) / context.step) + 1;
    /** @param {string} name @param {string} expr */
    const now = async (name, expr) => { instant[name] = await query("query", {query: expr}); };
    /** @param {string} name @param {string} expr */
    const past = async (name, expr) => {
      const [first] = await query("query_range", {query: expr, start: String(context.start), end: String(context.end), step: String(context.step)});
      /** @type {Line} */
      const line = Array(count).fill(null);
      for (const [time, text] of first?.values ?? []) {
        const value = Number(text), index = Math.round((time - context.start) / context.step);
        if (Number.isFinite(value) && index >= 0 && index < count) line[index] = value;
      }
      lines[name] = line;
    };
    /** @param {ReturnType<typeof find>} item @param {string} window */
    const expr = ({section, panel, series}, window) => compose(section, panel, series, series.expr, window);
    /** @param {ReturnType<typeof find>} item */
    const whole = ({section, panel, series}) => compose(section, panel, series, series.of ?? "", context.instantWindow);
    const instantWindow = context.instantWindow, rangeWindow = context.rangeWindow;
    const gtt = find(hostSection, "tiles", "GTT used"), swap = find(hostSection, "tiles", "Swap used"), available = find(hostSection, "tiles", "MemAvailable");
    const temperature = find(hostSection, "charts", "GPU temperature"), power = find(hostSection, "charts", "PPT power");
    const cpuTemperature = `(${CPU_TEMPERATURE}) ${hostSection.gates.live}`;
    /** @type {Promise<void>[]} */
    const work = [
      now("cpu", expr(find(hostSection, "tiles", "CPU busy"), instantWindow)), now("gpu", expr(find(hostSection, "tiles", "GPU busy"), instantWindow)),
      now("available", expr(available, instantWindow)), now("ramTotal", whole(available)),
      now("mapped", expr(find(hostSection, "charts", "Memory counters", "Mapped file pages"), instantWindow)),
      now("gtt", expr(gtt, instantWindow)), now("gttTotal", whole(gtt)), now("swap", expr(swap, instantWindow)), now("swapTotal", whole(swap)),
      now("gpuTemp", expr(temperature, instantWindow)), now("cpuTemp", cpuTemperature), now("power", expr(power, instantWindow)),
      now("users", expr(find(hostSection, "tiles", "GPU users", "{{name}} {{pid}} {{engine}}"), instantWindow)),
      now("waves", expr(find(hostSection, "tiles", "GPU users", "{{name}} {{pid}} waves"), instantWindow)),
      now("memory", expr(find(hostSection, "tiles", "GPU memory"), instantWindow)),
      now("diskRead", expr(find(hostSection, "charts", "Physical disk activity", "Read"), instantWindow)), now("diskWrite", expr(find(hostSection, "charts", "Physical disk activity", "Write"), instantWindow)),
      ...hostSection.status.map(panel => now(`check:${panel.title}`, expr({section: hostSection, panel, series: panel.series[0]}, instantWindow))),
      now("npuBusy", expr(find(config.npu, "tiles", "NPU busy"), instantWindow)), now("npuPower", expr(find(config.npu, "tiles", "NPU power"), instantWindow)),
      now("npuQueued", expr(find(config.npu, "tiles", "NPU requests queued"), instantWindow)), now("npuModels", expr(find(config.npu, "tiles", "Models in NPU memory"), instantWindow)),
      past("cpu", expr(find(hostSection, "charts", "CPU and GPU activity", "CPU non-idle"), rangeWindow)), past("gpu", expr(find(hostSection, "charts", "CPU and GPU activity", "GPU {{card}}"), rangeWindow)),
      past("available", expr(available, rangeWindow)), past("gtt", expr(gtt, rangeWindow)), past("gpuTemp", expr(temperature, rangeWindow)), past("cpuTemp", cpuTemperature),
      past("power", expr(power, rangeWindow)), past("diskRead", expr(find(hostSection, "charts", "Physical disk activity", "Read"), rangeWindow)),
      past("diskWrite", expr(find(hostSection, "charts", "Physical disk activity", "Write"), rangeWindow)),
    ];
    if (section && sources) {
      for (const [name, [group, title, series]] of Object.entries(sources.instant)) work.push(now(`engine:${name}`, expr(find(section, group, title, series), instantWindow)));
      for (const [name, [group, title, series]] of Object.entries(sources.lines)) work.push(past(`engine:${name}`, expr(find(section, group, title, series), rangeWindow)));
      for (const title of sources.checks) work.push(now(`engine-check:${title}`, expr(find(section, "status", title), instantWindow)));
    }
    await together(work);
    metrics = {instant, lines, context, job: running};
    paint();
  }

  // --- Model --------------------------------------------------------------------------------------------------
  /** The launcher records settings as one label, for example "262144 tokens · Slots 1 · 8-bit KV". @param {string|null|undefined} text @returns {[string, string][]} */
  function recorded(text) {
    if (!text) return [];
    /** @type {[RegExp, string][]} */
    const names = [[/^Slots (.+)$/, "Active slots"], [/^Sessions (.+)$/, "Sessions"], [/^(.+) KV$/, "KV cache"], [/^Cache (.+)$/, "Prompt cache"], [/^RAM cache (.+)$/, "RAM cache"], [/^(.+) RAM cache$/, "RAM cache"],
      [/^SSD (.+)$/, "SSD cache"], [/^Pi start (.+)$/, "Pi effort"], [/^Pi (.+)$/, "Pi effort"], [/^MTP (.+)$/, "MTP"], [/^Lookup (.+)$/, "Prompt lookup"], [/^Reply reuse (.+)$/, "Reply reuse"],
      [/^KV cleanup (.+)$/, "KV cleanup"], [/^Thinking cap (.+)$/, "Thinking cap"], [/^Answer room (.+)$/, "Answer room"], [/^Tool retry (.+)$/, "Tool retry"]];
    return text.split(" · ").map(part => {
      const tokens = part.match(/^(\d+) tokens$/);
      if (tokens) return ["Context", windowText(Number(tokens[1]))];
      if (/^Draft (off|auto)$|^DFlash2$|^MTP$/.test(part)) return ["Drafting", capital(part.replace(/^Draft /, ""))];
      if (part === "Answer room 0") return ["Answer room", "Off"];
      if (/^(Packed|EXL3|Exact)$/i.test(part)) return ["Precision", /^exl3$/i.test(part) ? "EXL3" : capital(part)];
      for (const [pattern, name] of names) { const match = part.match(pattern); if (match) return [name, setting(match[1])]; }
      return ["", part];
    });
  }
  /** Saved choices for the next start, from the summary on the engine's card. @param {string} text @returns {[string, string][]} */
  function planned(text) {
    return text.split(" · ").filter(Boolean).map(part => {
      if (/^\d+(K|M)$/.test(part)) return ["Context", part];
      if (/^(Packed|EXL3|Exact)$/.test(part)) return ["Precision", part];
      if (/^(DFlash2|MTP|Draft .+)$/.test(part)) return ["Drafting", capital(part.replace(/^Draft /, ""))];
      const kv = part.match(/^(\d+-bit) KV$/), many = part.match(/^(\d+) (slots|sessions)$/);
      if (kv) return ["KV cache", kv[1]];
      if (many) return [many[2] === "slots" ? "Active slots" : "Sessions", many[1]];
      const named = part.match(/^(Pi|RAM|SSD|Cache|KV cleanup|Thinking cap|Answer room|Tool retry|Reply reuse) (.+)$/);
      if (named) return [({Pi: "Pi effort", RAM: "RAM cache", SSD: "SSD cache", Cache: "Prompt cache"})[named[1]] ?? named[1], setting(named[2])];
      return ["Pi model", part];
    });
  }
  /** @param {number} tokens */
  const windowText = tokens => tokens >= 1048576 && tokens % 1048576 === 0 ? `${tokens / 1048576}M` : tokens % 1024 === 0 ? `${tokens / 1024}K` : tokens.toLocaleString("en-US");
  /** @param {string} text */
  const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
  /** @param {string} text */
  const setting = text => text === "xhigh" ? "XHigh" : /^\d+ MiB$/.test(text) && parseInt(text) % 1024 === 0 ? (parseInt(text) ? `${parseInt(text) / 1024} GiB` : "Off") : /^[a-z]+$/.test(text) ? capital(text) : text;

  /** @param {string} name */
  function value(name) {
    const number = Number(metrics?.instant[name]?.[0]?.value[1] ?? NaN);
    return Number.isFinite(number) ? number : null;
  }
  /** @param {string} name @param {string} title @returns {Check} */
  function check(name, title) {
    // After a failed query the last answers are old, so they no longer prove anything.
    const samples = document.body.classList.contains("stale") ? [] : metrics?.instant[name] ?? [];
    return {name: title, ok: samples.length ? samples.every(sample => Number(sample.value[1]) === 1) : null};
  }
  /** @param {string} label @param {number|null} amount @param {string} unit @param {{note?: string, share?: number|null, detail?: string}} [more] @returns {Reading} */
  const reading = (label, amount, unit, {note = "", share = null, detail = ""} = {}) => ({label, note, value: amount, unit, share, detail});
  /** @param {number|null} ratio */
  const percent = ratio => ratio === null ? null : ratio * 100;
  const whole = (/** @type {number} */ number) => Math.round(number).toLocaleString("en-US");

  /** Remember how long each engine and weight profile takes to load, so a theme can show progress. */
  const loading = new Map();
  /** @param {string} id @param {Engine} engine */
  function loadTime(id, engine) {
    const key = `strix.load.${id}.${engine.weights}`;
    if (engine.state === "starting") loading.set(id, engine.since);
    else {
      if (engine.state === "ready" && engine.since && loading.get(id) === engine.since) localStorage.setItem(key, String(Math.max(1, Math.round(Date.now() / 1000 - engine.since))));
      loading.delete(id);
    }
    return Number(localStorage.getItem(key)) || null;
  }

  /** @returns {Running|null} */
  function runningModel() {
    const found = Object.entries(state?.engines ?? {}).find(([, engine]) => engine.state !== "stopped" && engine.state !== "clearing");
    if (!found) return null;
    const [id, engine] = found, live = metrics?.job === id && engine.state !== "starting" && !offline();
    /** @param {string} name */
    const get = name => live ? value(`engine:${name}`) : null;
    const profile = state?.weights[id]?.find(entry => entry.id === engine.weights);
    const pool = percent(get("pool")), held = get("held"), capacity = get("capacity");
    /** @type {Pick<Running, "decode"|"prefill"|"pool"|"hits"|"wait"|"extras">} */
    let own;
    if (id === "gufo") own = {
      decode: reading("Decode", get("decode"), "t/s", {note: "latest request"}), prefill: reading("Prefill", get("prefill"), "t/s", {note: "latest request"}),
      pool: reading("Context share", pool, "%", {note: "in flight", share: get("pool")}), hits: reading("Prefix-cache hit rate", percent(get("hits")), "%", {note: "last 5 min", share: get("hits")}),
      wait: reading("Queue wait, p95", get("wait"), "s"), extras: [reading("Time to first token, p50", get("first"), "s")],
    };
    else if (id === "crucible") own = {
      decode: reading("Decode", get("decode"), "t/s", {note: "last minute"}), prefill: reading("Prefill", null, "t/s", {note: "not reported by Crucible"}),
      pool: reading("KV pages", get("pages"), "", {note: "allocated", detail: get("cold") === null ? "" : `${whole(get("cold") ?? 0)} cold`}), hits: reading("Completed jobs", get("jobs"), "", {note: "since start"}),
      wait: reading("Longest queue wait", null, "s", {note: "not reported by Crucible"}), extras: [],
    };
    else own = {
      decode: reading("Decode", get("decode"), "t/s", {note: "last 5 min"}), prefill: reading("Prefill", get("prefill"), "t/s", {note: "new tokens, last 5 min"}),
      pool: reading("Pool occupancy", pool, "%", {share: get("pool"), detail: held !== null && capacity ? `${whole(held)} of ${whole(capacity)} tokens` : ""}),
      hits: reading("Cache request hit share", percent(get("hits")), "%", {note: "last 5 min", share: get("hits")}), wait: reading("Longest queue wait", get("wait"), "s"), extras: [],
    };
    return {
      id, name: capital(id), phase: engine.state, elapsed: engine.since ? Math.max(0, Date.now() / 1000 - engine.since) : null, usualLoad: loadTime(id, engine),
      weights: profile?.label ?? engine.weights ?? "Unknown weights", vision: capital(engine.vision ?? "unknown"), settings: recorded(engine.halogen ?? engine.gufo ?? engine.crucible),
      checks: SOURCES_BY_ENGINE[id].checks.map(title => live ? check(`engine-check:${title}`, title) : {name: title, ok: null}), ...own,
      acceptance: reading("Draft acceptance share", percent(get("acceptance")), "%", {note: id === "crucible" ? "last minute" : "last 5 min", share: get("acceptance")}),
      processing: reading("Requests processing", get("processing"), ""), deferred: reading("Requests deferred", get("deferred"), ""),
    };
  }

  /** @returns {Model} */
  function model() {
    const down = offline(), context = metrics?.context, end = context?.end ?? Math.floor(Date.now() / 1000), start = context?.start ?? end - RANGES[range.value], step = context?.step ?? Math.ceil((end - start) / POINTS);
    const times = Array.from({length: Math.round((end - start) / step) + 1}, (_, index) => start + index * step);
    /** @type {Line} */
    const blank = Array(times.length).fill(null);
    const running = runningModel(), current = metrics?.job === running?.id;
    /** @param {string} name @returns {Line} */
    const line = name => (down ? undefined : metrics?.lines[name]) ?? blank;
    /** @param {string} name @returns {Line} */
    const own = name => running && current ? line(`engine:${name}`) : blank;
    /** @param {string} name */
    const get = name => down ? null : value(name);
    /** @param {Line} values @param {(value: number) => number} change @returns {Line} */
    const map = (values, change) => values.map(item => item === null ? null : change(item));
    /** @param {number|null} used @param {number|null} total @returns {Usage|null} */
    const usage = (used, total) => used === null || !total ? null : {used, total};
    const total = sensors?.ram?.total ?? get("ramTotal"), available = sensors?.ram ? sensors.ram.total - sensors.ram.used : get("available"), mapped = get("mapped");
    const proposed = own("proposed"), accepted = own("accepted"), ratio = own("ratio"), processing = own("processing");
    /** @type {Map<string, {name: string, pid: string, busy: number|null, memory: number|null}>} */
    const users = new Map();
    /** @param {string} name @param {"busy"|"memory"} field */
    const collect = (name, field) => {
      for (const sample of down ? [] : metrics?.instant[name] ?? []) {
        const {name: process = "", pid = ""} = sample.metric, user = users.get(pid) ?? {name: process, pid, busy: null, memory: null};
        user[field] = Math.max(user[field] ?? 0, Number(sample.value[1]));
        users.set(pid, user);
      }
    };
    collect("users", "busy"); collect("waves", "busy"); collect("memory", "memory");
    /** @type {Model["requests"]} */
    const requests = [];
    processing.forEach((amount, index) => {
      if (!amount) return;
      const last = requests.at(-1), to = times[index] + step / 2;
      if (last && processing[index - 1]) last.to = to; else requests.push({from: times[index] - step / 2, to, running: false});
    });
    const open = requests.at(-1);
    if (open && processing.at(-1)) { open.running = true; open.to = end; }
    const npuModels = (down ? [] : metrics?.instant.npuModels ?? []).filter(sample => Number(sample.value[1]) === 1).map(sample => sample.metric.model ?? "");
    const npuBusy = get("npuBusy");
    return {
      now: Date.now() / 1000, start, end, times, rangeLabel: range.value, monitoring: state?.monitoring ?? "unknown", history: !down && !!metrics, stale: document.body.classList.contains("stale"), running,
      engines: config.engines.map(section => ({
        id: section.job, name: section.name, phase: state?.engines[section.job]?.state ?? "stopped", cache: state?.caches[section.job] ?? 0,
        settings: planned(byId(`${section.job === "crucible" ? "nano" : section.job}-summary`).textContent ?? ""),
      })),
      host: {
        gpu: sensors?.gpu_percent ?? get("gpu"), cpu: get("cpu"), gpuTemp: sensors?.gpu_temperature_c ?? get("gpuTemp"), cpuTemp: sensors?.cpu_temperature_c ?? get("cpuTemp"), power: sensors?.power_w ?? get("power"),
        ram: total && available !== null ? {used: total - available, total} : null, available, mapped, left: running?.id !== "halogen" ? available : available !== null && mapped !== null ? available - mapped : null,
        gtt: sensors?.gtt ?? usage(get("gtt"), get("gttTotal")), swap: sensors?.swap ?? usage(get("swap"), get("swapTotal")), diskRead: get("diskRead"), diskWrite: get("diskWrite"),
        users: [...users.values()].sort((a, b) => (b.busy ?? 0) - (a.busy ?? 0) || (b.memory ?? 0) - (a.memory ?? 0)).slice(0, 4),
        checks: hostSection.status.map(panel => down ? {name: panel.title, ok: null} : check(`check:${panel.title}`, panel.title)),
      },
      npu: npuBusy === null && !npuModels.length ? null : {busy: npuBusy, power: get("npuPower"), queued: get("npuQueued"), models: npuModels},
      lines: {
        decode: own("decode"), prefill: own("prefill"), pool: map(own("pool"), item => item * 100), processing,
        acceptance: ratio !== blank ? map(ratio, item => item * 100) : proposed.map((item, index) => item && accepted[index] !== null ? 100 * /** @type {number} */ (accepted[index]) / item : null),
        gpu: line("gpu"), cpu: line("cpu"), gpuTemp: line("gpuTemp"), cpuTemp: line("cpuTemp"), power: line("power"), ram: total ? map(line("available"), item => total - item) : blank, gtt: line("gtt"),
        diskRead: line("diskRead"), diskWrite: line("diskWrite"),
      },
      requests,
    };
  }

  // --- Controls -----------------------------------------------------------------------------------------------
  /** Every control a theme can place, by name. @param {string} name @returns {Element} */
  function part(name) {
    const [kind, engine] = name.split(":");
    const settings = engine === "crucible" ? "nano" : engine;
    const id = {
      stop: "stop", npu: "npu", release: "release-kv", released: "kv-result", exl3: "exl3-missing", monitor: "monitor", monitoring: "monitoring", updated: "updated", logs: "logs", log: "log", tabs: "tabs",
      messages: "messages", offline: "offline", weights: `weights-${engine}`, status: `status-${engine}`, hint: `vision-hint-${engine}`, settings: `${settings}-open`,
      range: "range", refresh: "refresh", themes: "theme-picker", details: "theme-details",
    }[kind];
    const found = kind === "start" ? document.querySelector(`.engine-start[data-id="${engine}"]`) : kind === "vision" ? byId(`vision-${engine}`).closest("label")
      : kind === "clear" ? cacheButtons.find(el => el.dataset.id === engine) : kind === "follow" ? follow.closest("label") : id ? byId(id) : null;
    if (!found) throw new Error(`Unknown control ${name}`);
    return found;
  }
  /** @type {Kit} */
  const kit = {
    place(name, host) {
      const control = part(name);
      if (!homes.has(control)) { const home = document.createComment(name); control.before(home); homes.set(control, home); }
      host.append(control);
    },
    // A short list reads better as adjacent choices; the page's own select stays the single source of truth.
    segments(name, host) {
      const select = /** @type {HTMLSelectElement} */ (byId(name));
      const buttons = [...select.options].map(option => {
        const el = button(`${name}-${option.value}`, option.text, () => { select.value = option.value; select.dispatchEvent(new Event("change")); });
        el.value = option.value;
        return el;
      });
      const group = h("div", "segments", ...buttons), show = () => { for (const el of buttons) el.setAttribute("aria-pressed", String(el.value === select.value)); };
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", name === "range" ? "Chart range" : "Refresh interval");
      select.addEventListener("change", show);
      mirrors.push(() => select.removeEventListener("change", show));
      show();
      host.append(group);
    },
    asset: path => BASE + path,
  };

  function leave() {
    delete document.documentElement.dataset.logOpen;
    for (const [control, home] of homes) home.replaceWith(control);
    homes.clear();
    for (const stop of mirrors) stop();
    mirrors = [];
    root.replaceChildren();
    // A theme may keep state on the root itself; the next one must not inherit it.
    for (const {name} of [...root.attributes]) if (name !== "id" && name !== "hidden") root.removeAttribute(name);
    update = undefined;
  }

  // --- Switching ----------------------------------------------------------------------------------------------
  let shownError = "";
  function paint() {
    if (!update) return;
    try {
      update(model());
      if (shownError) { shownError = ""; byId("notice").textContent = ""; }
    } catch (error) {
      // A drawing fault must not take the controls away.
      shownError = `This theme could not draw the readings: ${error instanceof Error ? error.message : error}`;
      byId("notice").textContent = shownError;
      console.error(error);
    }
  }

  let turn = 0;
  /** @param {string} id */
  async function show(id) {
    const theme = themes.find(item => item.id === id), mine = ++turn;
    if (theme) {
      // Wait for the stylesheet and fonts, so the page never flashes unstyled.
      const href = `${BASE}${theme.script}.css`;
      if (!document.querySelector(`link[href="${href}"]`)) await new Promise(done => {
        const link = Object.assign(document.createElement("link"), {rel: "stylesheet", href, onload: done, onerror: done});
        document.head.append(link);
      });
      if (mine !== turn) return;
    }
    leave();
    active = theme;
    document.documentElement.dataset.theme = theme?.id ?? DETAILS;
    root.hidden = !theme;
    if (theme) {
      update = theme.mount(root, kit);
      picker.value = theme.id;
      if (byId("log").closest("#theme-root")) byId("drawer").hidden = true;
      details.textContent = "All readings";
      followed = undefined;
    } else {
      closeLogs();
      details.textContent = "Back to theme";
    }
    render();
    paint();
    // Before the first state arrives it is unknown whether monitoring runs; dashboard.js polls once it is.
    if (state) poll();
  }
  /** @param {string} id */
  function choose(id) {
    if (id !== DETAILS) localStorage.setItem(KEY, id);
    void show(id);
  }

  const picker = document.createElement("select");
  picker.id = "theme-picker";
  picker.setAttribute("aria-label", "Theme");
  picker.addEventListener("change", () => choose(picker.value));
  const details = button("theme-details", "All readings", () => choose(active ? DETAILS : picker.value));
  details.id = "theme-details";
  details.title = "Every chart and counter, in the plain layout";

  /** The log panel follows the running engine until another source is chosen. @type {string|undefined} */
  let followed;
  function followLog() {
    if (!active || !byId("log").closest("#theme-root")) return;
    const running = Object.entries(state?.engines ?? {}).find(([, engine]) => engine.state !== "stopped")?.[0];
    if (running && running !== followed && state?.logs.includes(running)) {
      followed = running;
      if (tab !== running || !stream || stream.signal.aborted) void tail(running);
    }
    if (!running) followed = undefined;
  }

  window.addEventListener("strix:metrics", event => { sensors = /** @type {CustomEvent<SystemMetrics|null>} */ (event).detail; paint(); });

  return {
    /** @param {Theme} theme */
    register(theme) { themes.push(theme); },
    themed: () => !!active,
    refresh,
    /** Called by render() whenever container state changes. */
    changed() { followLog(); paint(); },
    /** Run once every theme has registered. */
    start() {
      if (!HELPER) return;
      picker.append(...themes.map(theme => new Option(theme.name, theme.id)));
      const saved = localStorage.getItem(KEY);
      const label = h("label", "", "Theme ", picker);
      document.querySelector("header .controls")?.append(label, details);
      document.body.append(root);
      void show(themes.some(theme => theme.id === saved) ? String(saved) : DEFAULT);
    },
  };
})();
document.addEventListener("DOMContentLoaded", () => strixThemes.start());
