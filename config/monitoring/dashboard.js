// @ts-check
/** @typedef {"percent"|"ratio"|"bytes"|"bytes/s"|"tokens/s"|"per-second"|"count"|"seconds"|"watts"|"celsius"|"flag"} Unit */
/** @typedef {{label: string, expr: string, unit?: Unit, of?: string, gate?: string}} Series */
/** @typedef {{title: string, sub?: string, note?: string, showLabel?: boolean, unit: Unit, gate?: string, window?: string, series: Series[]}} Panel */
/** @typedef {{name: string, job: string, note: string, gates: Record<string, string>, status: Panel[], tiles: Panel[], charts: Panel[], extras: Panel[]}} Section */
/** @typedef {{metric: Record<string, string>, value: [number, string], values: [number, string][]}} Sample */
/** @typedef {{start: number, end: number, step: number, instantWindow: string, rangeWindow: string}} Context */
/** @typedef {{el: HTMLElement, refresh: (context: Context) => Promise<unknown>}} Mounted */
/** @typedef {{context: number, cache_mib: number, ssd_gib: number, kv_cleanup_seconds: number, pi_model: string, reasoning: string, max_thinking_tokens: number, answer_room: string, tool_retry: boolean, precision: "packed"|"exl3"|"exact", reuse_reply: boolean, mtp: boolean, lookup: boolean}} CrucibleSettings */
/** @typedef {{context: number, slots: number, kv8: boolean, prompt_cache: number, ssd_gib: number, drafter: string, reasoning: string, max_thinking_tokens: number}} HalogenSettings */
/** @typedef {{context: number, sessions: number, ram_gib: number, ssd_gib: number, speculative: string, reasoning: string}} GufoSettings */
/** @typedef {{id: string, label: string, available: boolean, vision_available: boolean, vision_download: string|null, exl3_available?: boolean}} Weights */
/** @typedef {Weights & {context: number, max_context: number, efforts: string[], drafter: string, mtp_available: boolean}} GufoWeights */
/** @typedef {{state: "stopped"|"starting"|"ready"|"stopping"|"clearing"|"releasing", since: number, weights: string|null, vision: string|null, pi_model: string|null, halogen: string|null, gufo: string|null, crucible: string|null}} Engine */
/** @typedef {{monitoring: "off"|"on"|"partial"|"starting"|"stopping", engines: Record<string, Engine>, logs: string[], npu_models: string, caches: Record<string, number>, weights: {halogen: Weights[], gufo: GufoWeights[], crucible: Weights[], [engine: string]: Weights[]}}} State */

/** Themes load after this file; until then the page shows every reading in the plain layout. */
const themed = () => typeof strixThemes !== "undefined" && strixThemes.themed();

// True when bin/dashboard.py serves this page. It also runs the commands behind the buttons; opened as a file, the page only reads.
const HELPER = location.protocol !== "file:";
const native = window.inferenceTransport;
const PROMETHEUS = "http://127.0.0.1:9090";
const SCRAPE = 2; // Seconds. Keep equal to scrape_interval in prometheus.yml.
const REFRESH = [1, 2, 5, 10, 15, 30];
const RANGES = /** @type {Record<string, number>} */ ({"15 min": 900, "1 h": 3600, "6 h": 21600});
const POINTS = 300;
const COLORS = ["#5ad1c5", "#f2a65a", "#8fa8ff", "#e879a6", "#b5d86b", "#c9a0ff"];
const WIDTH = 600, HEIGHT = 110;

/** @type {{host: Section, npu: Section, engines: Section[]}} */
const config = JSON.parse(/** @type {HTMLElement} */ (document.getElementById("panels")).textContent ?? "");

/** @param {string} id */
const byId = id => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {string} tag
 * @param {string} className
 * @param {...(Node|string|undefined|false)} children
 */
function h(tag, className, ...children) {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children.filter(child => child !== undefined && child !== false));
  return el;
}

/** Wait for every request, even on failure, before another refresh can begin.
 * @template T
 * @param {Iterable<T|PromiseLike<T>>} values
 * @returns {Promise<Awaited<T>[]>}
 */
async function together(values) {
  const results = await Promise.allSettled(values);
  for (const result of results) if (result.status === "rejected") throw result.reason;
  return results.map(result => /** @type {PromiseFulfilledResult<Awaited<T>>} */ (result).value);
}

/**
 * @param {string} path
 * @param {Record<string, string>} params
 * @returns {Promise<Sample[]>}
 */
async function query(path, params) {
  const response = await fetch(`${PROMETHEUS}/api/v1/${path}?${new URLSearchParams(params)}`, {signal: AbortSignal.timeout(5000)});
  const body = await response.json();
  if (body.status !== "success") throw new Error(body.error);
  return body.data.result;
}

/**
 * Apply the rate window and the availability gate, so a stopped target never leaves its last reading looking current.
 * @param {Section} section @param {Panel} panel @param {Series} series @param {string} expr @param {string} window
 */
function compose(section, panel, series, expr, window) {
  const name = series.gate ?? panel.gate ?? "live";
  const gate = name === "none" ? "" : section.gates[name];
  if (gate === undefined) throw new Error(`Unknown gate ${name} in ${section.name} / ${panel.title}`);
  const body = expr.replaceAll("$__rate_interval", panel.window ?? window);
  return gate ? `(${body}) ${gate}` : body;
}

/** @param {string} template @param {Record<string, string>} metric */
const label = (template, metric) => template.replace(/\{\{(\w+)\}\}/g, (_, key) => metric[key] ?? "");

/** @param {number} value */
const digits = value => String(Math.abs(value) >= 1000 ? Math.round(value) : Number(value.toPrecision(3)));

/** @param {number} value @param {number} base @param {string[]} units @returns {[string, string]} */
function scaled(value, base, units) {
  let index = 0;
  while (Math.abs(value) >= base && index < units.length - 1) { value /= base; index++; }
  return [digits(value), units[index]];
}

/**
 * @param {number|undefined} value @param {Unit} unit
 * @returns {[string, string]} Number and unit suffix.
 */
function format(value, unit) {
  if (value === undefined || !Number.isFinite(value)) return ["—", ""];
  switch (unit) {
    case "percent": return [digits(value), "%"];
    case "ratio": return [digits(value * 100), "%"];
    case "bytes": return scaled(value, 1024, ["B", "KiB", "MiB", "GiB", "TiB"]);
    case "bytes/s": return scaled(value, 1024, ["B/s", "KiB/s", "MiB/s", "GiB/s"]);
    case "tokens/s": return [digits(value), "t/s"];
    case "per-second": return [digits(value), "/s"];
    case "count": return scaled(value, 1000, ["", "k", "M", "G"]);
    case "seconds": return value < 120 ? [digits(value), "s"] : [digits(value / 60), "min"];
    case "watts": return [digits(value), "W"];
    case "celsius": return [digits(value), "°C"];
    case "flag": return [value ? "yes" : "no", ""];
  }
}

/** @param {Section} section @param {Panel} panel @returns {Mounted} */
function chip(section, panel) {
  const el = h("span", "chip", panel.title);
  if (panel.note) el.title = panel.note;
  return {el, async refresh(context) {
    const series = panel.series[0];
    const samples = await query("query", {query: compose(section, panel, series, series.expr, context.instantWindow)});
    const failing = samples.filter(sample => Number(sample.value[1]) !== 1).map(sample => label(series.label, sample.metric));
    el.className = `chip ${samples.length === 0 ? "" : failing.length ? "bad" : "ok"}`;
    el.textContent = [panel.title, samples.length === 0 ? "unavailable" : failing.filter(Boolean).join(", ")].filter(Boolean).join(": ");
  }};
}

/** @param {Section} section @param {Panel} panel @param {boolean} small @returns {Mounted} */
function tile(section, panel, small) {
  const values = h("div", "values");
  const el = h("div", `card tile${small ? " small" : ""}`, h("div", "title", panel.title, panel.sub && h("span", "sub", panel.sub)), values);
  if (panel.note) el.title = panel.note;
  /** @param {Series} series @param {string} expr @param {Context} context */
  const instant = (series, expr, context) => query("query", {query: compose(section, panel, series, expr, context.instantWindow)});
  return {el, async refresh(context) {
    const rows = (await together(panel.series.map(async series => {
      const [samples, totals] = await together([instant(series, series.expr, context), series.of ? instant(series, series.of, context) : []]);
      return samples.map((sample, index) => ({
        label: label(series.label, sample.metric), value: Number(sample.value[1]),
        unit: series.unit ?? panel.unit, of: totals[index] && Number(totals[index].value[1]),
      }));
    }))).flat();
    const labelled = rows.length > 1 || (rows.length === 1 && (panel.showLabel || panel.series.length > 1));
    values.className = `values${labelled ? " multi" : ""}`;
    values.replaceChildren(...(rows.length ? rows : [{label: "", value: NaN, unit: panel.unit, of: undefined}]).map(row => {
      const [number, suffix] = format(row.value, row.unit);
      const total = row.of ? format(row.of, row.unit).join(" ") : "";
      return h("div", "value", h("span", "num", number), h("span", "unit", suffix),
        (labelled || total) && h("span", "label", [labelled && row.label, total && `of ${total}`].filter(Boolean).join(" ")),
        !!row.of && h("div", "bar", Object.assign(h("i", ""), {style: `width:${Math.min(100, 100 * row.value / row.of)}%`})));
    }));
  }};
}

/** @param {string} tag @param {Record<string, string|number>} attributes */
function svg(tag, attributes) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
  return el;
}

/** @param {Section} section @param {Panel} panel @returns {Mounted} */
function chart(section, panel) {
  const plot = svg("svg", {viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: "none"});
  const max = h("span", "max"), at = h("span", "at"), cursor = h("div", "cursor"), legend = h("div", "legend");
  const frame = h("div", "plot", plot, max, at, cursor);
  const el = h("div", "card chart", h("div", "title", panel.title), frame, legend);
  if (panel.note) el.title = panel.note;
  /** @type {{label: string, points: [number, number][]}[]} */
  let lines = [];
  /** @type {Context|undefined} */
  let shown;
  /** @type {number|undefined} */
  let hover;

  // Legend values follow the cursor, falling back to each line's newest point.
  function readout() {
    legend.replaceChildren(...lines.map((line, index) => {
      const point = hover === undefined ? line.points.at(-1)
        : line.points.reduce((best, candidate) => Math.abs(candidate[0] - /** @type {number} */ (hover)) < Math.abs(best[0] - /** @type {number} */ (hover)) ? candidate : best);
      const near = point && (hover === undefined || Math.abs(point[0] - hover) <= /** @type {Context} */ (shown).step);
      return h("span", "", Object.assign(h("i", ""), {style: `background:${COLORS[index % COLORS.length]}`}),
        line.label, h("b", "", format(near ? point[1] : undefined, panel.unit).join(" ")));
    }));
    at.textContent = hover === undefined ? "" : new Date(hover * 1000).toLocaleTimeString();
  }
  frame.addEventListener("mousemove", event => {
    if (!shown) return;
    const box = frame.getBoundingClientRect(), fraction = (event.clientX - box.left) / box.width;
    hover = shown.start + fraction * (shown.end - shown.start);
    cursor.style.cssText = `display:block;left:${event.clientX - box.left}px`;
    readout();
  });
  frame.addEventListener("mouseleave", () => { hover = undefined; cursor.style.display = "none"; readout(); });

  return {el, async refresh(context) {
    const results = await together(panel.series.map(series => query("query_range", {
      query: compose(section, panel, series, series.expr, context.rangeWindow),
      start: String(context.start), end: String(context.end), step: String(context.step),
    })));
    lines = results.flatMap((samples, index) => samples.map(sample => ({
      label: label(panel.series[index].label, sample.metric),
      points: sample.values.map(([time, value]) => /** @type {[number, number]} */ ([time, Number(value)])).filter(point => Number.isFinite(point[1])),
    }))).filter(line => line.points.length); // An idle histogram quantile is all NaN; show "no data" rather than an empty line.
    shown = context;
    const top = Math.max(...lines.flatMap(line => line.points.map(point => point[1])), 0) || 1;
    /** @param {number} time */
    const x = time => ((time - context.start) / (context.end - context.start) * WIDTH).toFixed(1);
    /** @param {number} value */
    const y = value => (HEIGHT - value / top * (HEIGHT - 12)).toFixed(1);
    plot.replaceChildren(
      ...[0, 0.5, 1].map(level => svg("line", {x1: 0, x2: WIDTH, y1: y(top * level), y2: y(top * level)})),
      ...lines.map((line, index) => {
        // Break the line where samples are missing instead of interpolating across a stopped target.
        let path = "", previous = -Infinity;
        for (const [time, value] of line.points) {
          path += time - previous > context.step * 1.5 ? `M${x(time)} ${y(value)}h0` : `L${x(time)} ${y(value)}`;
          previous = time;
        }
        return svg("path", {d: path, stroke: COLORS[index % COLORS.length]});
      }));
    max.textContent = lines.length ? format(top, panel.unit).join(" ") : "no data";
    readout();
  }};
}

/** @param {Section} section @returns {Mounted} */
function mount(section) {
  const chips = section.status.map(panel => chip(section, panel));
  const tiles = section.tiles.map(panel => tile(section, panel, false));
  const charts = section.charts.map(panel => chart(section, panel));
  const extras = section.extras.map(panel => tile(section, panel, true));
  /** @param {string} className @param {Mounted[]} mounted */
  const grid = (className, mounted) => mounted.length > 0 && h("div", `grid ${className}`, ...mounted.map(item => item.el));
  const el = h("section", "", h("div", "head", h("h2", "", section.name), ...chips.map(item => item.el)), h("p", "note", section.note),
    grid("tiles", tiles), grid("charts", charts),
    extras.length > 0 && h("details", "metric-details", h("summary", "", "Additional metrics"), grid("extras", extras)));
  return {el, refresh: context => together([...chips, ...tiles, ...charts, ...extras].map(item => item.refresh(context)))};
}

/**
 * @param {string} id @param {string} key @param {string[]} options @param {string} fallback
 * @param {(value: string) => string} text @param {() => void} changed
 */
function control(id, key, options, fallback, text, changed) {
  const select = /** @type {HTMLSelectElement} */ (byId(id));
  select.append(...options.map(option => Object.assign(document.createElement("option"), {value: option, textContent: text(option)})));
  const stored = localStorage.getItem(key);
  select.value = stored !== null && options.includes(stored) ? stored : fallback;
  select.addEventListener("change", () => { localStorage.setItem(key, select.value); changed(); });
  return select;
}

const host = mount(config.host);
const idle = HELPER ? h("div", "idle", "No engine running. Start one above.")
  : h("div", "idle", "No engine running. Start one with ", h("code", "", "bin/run.sh halogen|gufo|crucible start --wait"), ".");
/** @type {Map<string, Mounted>} */
const engines = new Map();
byId("main").append(host.el, idle);

async function refresh() {
  const span = RANGES[range.value], step = Math.max(SCRAPE, Math.ceil(span / POINTS));
  // Align to the step so chart samples do not shift between polls.
  const end = Math.floor(Date.now() / 1000 / step) * step;
  /** @type {Context} */
  const context = {start: end - span, end, step, instantWindow: `${4 * SCRAPE}s`, rangeWindow: `${Math.max(4 * SCRAPE, step + SCRAPE)}s`};
  if (themed()) return strixThemes.refresh(context);
  // The NPU section follows the engines; its scrape is up only while Halogen serves NPU models.
  const sections = [...config.engines, config.npu];
  const jobs = sections.map(section => section.job);
  const up = await query("query", {query: `up{job=~"${jobs.join("|")}"} == 1`});
  const active = new Set(up.map(sample => sample.metric.job));
  for (const engine of sections) {
    const mounted = engines.get(engine.job);
    if (active.has(engine.job) && !mounted) {
      const created = mount(engine);
      engines.set(engine.job, created);
      byId("main").append(created.el);
    } else if (!active.has(engine.job) && mounted) {
      mounted.el.remove();
      engines.delete(engine.job);
    }
  }
  idle.hidden = config.engines.some(engine => engines.has(engine.job));
  await together([host, ...engines.values()].map(section => section.refresh(context)));
}

/** @type {number|undefined} */
let timer;
let polling = false;
async function poll() {
  if (polling) return;
  polling = true;
  clearTimeout(timer);
  if (!document.hidden && !offline()) {
    try {
      await refresh();
      byId("error").textContent = "";
      byId("updated").textContent = new Date().toLocaleTimeString("en-GB");
    } catch (error) {
      byId("error").textContent = `Prometheus query failed: ${error instanceof Error ? error.message : error}. Is bin/monitor.sh started?`;
    }
    document.body.classList.toggle("stale", byId("error").textContent !== "");
  }
  clearTimeout(timer);
  polling = false;
  timer = setTimeout(poll, Number(interval.value) * 1000);
}

const range = control("range", "strix.range", Object.keys(RANGES), "15 min", value => value, poll);
const interval = control("refresh", "strix.refresh", REFRESH.map(String), "2", value => `${value} s`, poll);
document.addEventListener("visibilitychange", poll);

/** @type {State|undefined} */
let state;
let failure = "";
/** @type {string|undefined} */
let tab;
/** @type {AbortController|undefined} */
let stream;
/** One per engine. A theme may move them, so they are not looked up by container. @type {HTMLButtonElement[]} */
const cacheButtons = [];
/** The cache button waiting for its confirming click, if any. @type {string|undefined} */
let confirming;
/** @type {number|undefined} */
let unconfirm;
const SOURCES = [...config.engines.map(engine => ({id: engine.job, name: engine.name})),
  {id: "prometheus", name: "Prometheus"}, {id: "exporter", name: "Exporter"}, {id: "probe", name: "Probe"}];
const follow = /** @type {HTMLInputElement} */ (byId("follow"));

// Monitoring is known to be down, so its absence is a state to show rather than a query error.
const offline = () => state !== undefined && state.monitoring !== "on" && state.monitoring !== "partial";
/** Each weight profile keeps its own image input choice. @param {string} engine @param {string} profile */
const visionKey = (engine, profile) => `strix.vision.${engine}.${profile}`;
const active = () => Object.entries(state?.engines ?? {}).find(([, engine]) => engine.state !== "stopped");

/** @param {string} id @param {string} text @param {() => void} clicked */
function button(id, text, clicked) {
  const el = /** @type {HTMLButtonElement} */ (h("button", "", text));
  el.dataset.id = id;
  el.addEventListener("click", clicked);
  return el;
}

function render() {
  const monitoring = state?.monitoring, running = active();
  byId("monitoring").className = `chip ${monitoring === "on" ? "ok" : monitoring === "partial" ? "bad" : ""}`;
  byId("monitoring").textContent = monitoring ?? "unknown";
  const monitor = /** @type {HTMLButtonElement} */ (byId("monitor"));
  monitor.textContent = monitoring === "off" ? "Start monitoring" : "Stop monitoring";
  monitor.disabled = !state || monitoring === "starting" || monitoring === "stopping";
  for (const el of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll(".engine-start"))) {
    const engine = state?.engines[el.dataset.id ?? ""], name = SOURCES.find(source => source.id === el.dataset.id)?.name;
    const shown = engine?.state === "starting" && engine.since ? `loading ${Math.max(0, Math.round(Date.now() / 1000 - engine.since))} s` : engine?.state;
    const status = byId(`status-${el.dataset.id}`), profile = byId(`profile-${el.dataset.id}`);
    status.textContent = shown ?? "unknown";
    status.className = `chip ${engine?.state === "ready" ? "ok" : ""}`;
    profile.hidden = !engine?.weights;
    profile.textContent = `Running weights: ${engine?.weights} · Vision: ${engine?.vision ?? "unknown"}`
      + (el.dataset.id !== "halogen" ? ` · Pi model: ${engine?.pi_model ?? "unknown"}` : "")
      + (engine?.halogen ? ` · ${engine.halogen}` : "")
      + (engine?.gufo ? ` · ${engine.gufo}` : "")
      + (engine?.crucible ? ` · ${engine.crucible}` : "");
    el.textContent = "Start";
    el.setAttribute("aria-label", `Start ${name}`);
    // One engine at a time: starting another needs an explicit stop first.
    el.disabled = !state || !!running;
  }
  for (const engine of config.engines) {
    const select = /** @type {HTMLSelectElement} */ (byId(`weights-${engine.job}`));
    const entries = state?.weights[engine.job] ?? [];
    const signature = JSON.stringify(entries);
    if (select.dataset.entries !== signature) {
      const previous = select.value || localStorage.getItem(`strix.weights.${engine.job}`) || "default";
      select.replaceChildren(...entries.map(entry => {
        const option = new Option(`${entry.label}${entry.available ? "" : " (not installed)"}`, entry.id);
        option.disabled = !entry.available;
        return option;
      }));
      select.value = entries.some(entry => entry.id === previous) ? previous : entries[0]?.id ?? "";
      select.dataset.entries = signature;
    }
    select.disabled = !state || !!running;
    const chosen = entries.find(entry => entry.id === select.value);
    select.title = chosen?.label ?? "";
    const vision = /** @type {HTMLInputElement} */ (byId(`vision-${engine.job}`));
    const hint = byId(`vision-hint-${engine.job}`);
    const choice = localStorage.getItem(visionKey(engine.job, select.value));
    vision.checked = !!chosen?.vision_available && (choice ? choice === "on" : engine.job === "crucible");
    vision.disabled = !!running || !chosen?.available || !chosen.vision_available;
    hint.hidden = !chosen || chosen.vision_available;
    hint.textContent = chosen?.vision_download ? `Install vision files: ${chosen.vision_download}` : "Vision unavailable for this profile.";
    const start = /** @type {HTMLButtonElement} */ (document.querySelector(`.engine-start[data-id="${engine.job}"]`));
    start.disabled ||= !chosen?.available;
    if (engine.job === "halogen") {
      halogen?.select(select.value, chosen?.label ?? "");
      byId("halogen-summary").hidden = !!state?.engines.halogen.weights;
      const open = /** @type {HTMLButtonElement} */ (byId("halogen-open"));
      open.disabled = !chosen || !!running;
    }
    if (engine.job === "gufo") {
      gufo?.select(state?.weights.gufo.find(entry => entry.id === select.value));
      byId("gufo-summary").hidden = !!state?.engines.gufo.weights;
      const open = /** @type {HTMLButtonElement} */ (byId("gufo-open"));
      open.disabled = !chosen || !!running;
    }
    if (engine.job === "crucible") {
      const missing = !chosen?.exl3_available && byId("nano-summary").dataset.precision === "exl3";
      byId("exl3-install").hidden = !!chosen?.exl3_available;
      byId("exl3-missing").hidden = !missing || !!running;
      start.disabled ||= missing;
    }
  }
  byId("nano-summary").hidden = !!state?.engines.crucible.weights;
  const settings = /** @type {HTMLButtonElement} */ (byId("nano-open"));
  settings.disabled = !state || !!running;
  const phase = state?.engines.crucible.state;
  const release = /** @type {HTMLButtonElement} */ (byId("release-kv"));
  release.hidden = phase !== "ready" && phase !== "releasing";
  release.disabled = phase !== "ready";
  release.textContent = phase === "releasing" ? "Releasing…" : "Release idle KV";
  if (release.hidden) byId("kv-result").textContent = "";
  const npu = /** @type {HTMLButtonElement} */ (byId("npu"));
  npu.disabled = !state || !!running || !state.weights.halogen.some(entry => entry.id === selectedWeights("halogen") && entry.available);
  npu.title = state ? `Start Halogen with NPU models ${state.npu_models}` : "";
  for (const el of cacheButtons) {
    const id = el.dataset.id ?? "", engine = state?.engines[id], size = state ? format(state.caches[id] ?? 0, "bytes").join(" ") : "";
    const name = SOURCES.find(source => source.id === id)?.name;
    el.textContent = engine?.state === "clearing" ? `${name} · clearing` : confirming === id ? `Clear ${name} ${size}?` : themed() ? "Clear" : `${name} ${size}`;
    el.setAttribute("aria-label", confirming === id ? el.textContent : `Clear ${name} prompt cache, ${size}`);
    el.className = confirming === id ? "on" : "";
    // A running engine has its cache open; bin/cache.sh refuses it too.
    el.disabled = !state || engine?.state !== "stopped" || !state.caches[id];
    el.title = "Delete this engine's prompt cache. Each conversation then processes its whole prompt once.";
  }
  const stop = /** @type {HTMLButtonElement} */ (byId("stop"));
  stop.hidden = !running || running[1].state === "clearing";
  stop.disabled = running?.[1].state === "stopping" || phase === "releasing";
  stop.textContent = running ? `Stop ${SOURCES.find(source => source.id === running[0])?.name ?? "engine"}` : "Stop engine";
  for (const el of /** @type {NodeListOf<HTMLButtonElement>} */ (byId("tabs").childNodes)) {
    el.className = el.dataset.id === tab ? "on" : "";
    el.disabled = el.dataset.id !== tab && !state?.logs.includes(el.dataset.id ?? "");
  }
  byId("notice").textContent = state ? failure : native ? "Native controls unavailable. See cache/desktop/app.log." : "Controls unavailable. Is bin/dashboard.py running?";
  byId("offline").textContent = `Monitoring is ${monitoring}. Charts and engine readings need it. Engines run without it.`;
  byId("offline").hidden = !offline();
  byId("main").hidden = offline();
  if (offline()) {
    byId("error").textContent = "";
    document.body.classList.remove("stale");
  }
  if (themed()) strixThemes.changed();
}

/** @type {number|undefined} */
let watcher;
let watching = false;
async function watch() {
  if (watching) return;
  watching = true;
  clearTimeout(watcher);
  if (!document.hidden) {
    const was = offline();
    try {
      if (native) state = await native.state();
      else {
        const response = await fetch("/state", {signal: AbortSignal.timeout(5000)});
        if (!response.ok) throw new Error(await response.text());
        state = await response.json();
      }
    } catch {
      state = undefined;
    }
    render();
    if (was && !offline()) poll();
  }
  clearTimeout(watcher);
  watching = false;
  watcher = setTimeout(watch, 2000);
}

/**
 * Run one of the helper's fixed commands. Resolves once it has finished.
 * @param {string} path
 * @param {CrucibleSettings | HalogenSettings | GufoSettings} [settings]
 */
async function act(path, settings) {
  failure = "";
  byId("kv-result").textContent = "";
  byId("notice").title = "";
  for (const el of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("#helper button, #theme-root button:not(.segments button, #theme-details, #logs)"))) el.disabled = true;
  try {
    const query = new URLSearchParams();
    if (settings) for (const [key, value] of Object.entries(settings)) query.set(key, String(value));
    const response = native ? await native.action(path, settings) : await fetch(settings ? `${path}?${query}` : path, {method: "POST"});
    const output = (await response.text()).trim();
    if (!response.ok) {
      failure = output.split("\n").at(-1) || `Request failed: ${response.status}`;
      byId("notice").title = output;
    } else if (path === "/engine/crucible/release-kv") {
      byId("kv-result").textContent = output;
    }
    return response.ok;
  } catch (error) {
    failure = String(error);
    return false;
  } finally {
    await watch();
  }
}

/**
 * Show one container's log and follow it until another tab opens, the drawer closes or the container exits.
 * @param {string} id
 */
async function tail(id) {
  stream?.abort();
  const controller = stream = new AbortController(), log = byId("log");
  tab = id;
  log.replaceChildren();
  // A theme can hold the log itself; then there is no drawer to open.
  const drawn = byId("drawer").contains(log);
  byId("drawer").hidden = !drawn;
  document.body.classList.toggle("logs", drawn);
  follow.checked = true;
  render();
  /** @param {string} text */
  const write = text => {
    if (controller.signal.aborted) return;
    log.append(text.replace(/\x1b\[[0-9;]*m/g, ""));
    while (log.childNodes.length > 2000 || (log.textContent?.length ?? 0) > 1_000_000) log.firstChild?.remove();
    if (follow.checked) log.scrollTop = log.scrollHeight;
  };
  try {
    if (native) { await native.logs(id, controller.signal, write); return; }
    const response = await fetch(`/logs/${id}`, {signal: controller.signal});
    if (!response.ok) throw new Error(await response.text());
    const reader = /** @type {ReadableStream<BufferSource>} */ (response.body).pipeThrough(new TextDecoderStream()).getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) write(part.value);
    write("\n[log ended]\n");
  } catch (error) {
    if (!controller.signal.aborted) write(`\n[${error}]\n`);
  }
}

function closeLogs() {
  stream?.abort();
  byId("drawer").hidden = true;
  document.body.classList.remove("logs");
}

/** @param {string} engine */
function selectedWeights(engine) {
  return /** @type {HTMLSelectElement} */ (byId(`weights-${engine}`)).value;
}

/** @param {HTMLFormElement} form @param {string} key */
function restoreForm(form, key) {
  form.reset();
  const saved = localStorage.getItem(key);
  if (!saved) return;
  const values = new URLSearchParams(saved);
  for (const input of form.querySelectorAll("input")) {
    if (input.type === "checkbox") input.checked = values.has(input.name);
    if (input.type === "radio" && !input.disabled && values.get(input.name) === input.value) input.checked = true;
    if (input.type === "number") input.value = values.get(input.name) ?? input.defaultValue;
  }
  for (const select of form.querySelectorAll("select")) {
    const value = values.get(select.name);
    if (value && [...select.options].some(option => option.value === value)) select.value = value;
  }
}

/** @param {HTMLFormElement} form @param {string} key */
function saveForm(form, key) {
  const values = new URLSearchParams();
  new FormData(form).forEach((value, name) => values.set(name, String(value)));
  localStorage.setItem(key, values.toString());
}

/**
 * Add an engine's settings button and launch summary to its card and wire its dialog.
 * @param {string} name @param {string} text @param {HTMLElement} actions
 * @param {{restore: () => void, sync: () => void, save: () => void}} handlers
 */
function settingsDialog(name, text, actions, {restore, sync, save}) {
  const dialog = /** @type {HTMLDialogElement} */ (byId(`${name}-settings`));
  const form = /** @type {HTMLFormElement} */ (byId(`${name}-form`));
  const open = button(`${name}-settings`, text, () => { restore(); dialog.showModal(); });
  open.id = `${name}-open`;
  open.setAttribute("aria-haspopup", "dialog");
  const summary = h("small", "");
  summary.id = `${name}-summary`;
  actions.append(open, summary);
  form.addEventListener("change", sync);
  byId(`${name}-defaults`).addEventListener("click", () => { form.reset(); sync(); });
  byId(`${name}-cancel`).addEventListener("click", () => dialog.close());
  form.addEventListener("submit", event => {
    event.preventDefault();
    save();
    dialog.close();
    render();
  });
  return summary;
}

/** @param {HTMLFormElement} form @param {(radio: HTMLInputElement) => boolean} offered */
function offerRadios(form, offered) {
  for (const radio of /** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll('input[type="radio"]'))) {
    radio.disabled = !offered(radio);
    if (radio.labels) radio.labels[0].hidden = radio.disabled;
  }
}

for (const select of document.querySelectorAll('select[name="max_thinking_tokens"]')) {
  for (const k of [1, 2, 4, 8, 16, 32, 64]) select.append(new Option(`${k}K`, String(k * 1024)));
}

/** @type {ReturnType<typeof halogenSettings> | undefined} */
let halogen;
/** @type {ReturnType<typeof gufoSettings> | undefined} */
let gufo;

/** @param {HTMLElement} actions */
function halogenSettings(actions) {
  const form = /** @type {HTMLFormElement} */ (byId("halogen-form"));
  const context = /** @type {HTMLSelectElement} */ (byId("halogen-context"));
  const extended = [...context.options].filter(option => Number(option.value) > 262144);
  const ssd = /** @type {HTMLSelectElement} */ (byId("halogen-ssd"));
  let key = "";
  /** @type {HalogenSettings} */
  let saved;
  function sync() {
    const cache = Number(new FormData(form).get("prompt_cache"));
    byId("halogen-cache-hint").textContent = [
      "Read the entire conversation on every turn.",
      "Reuse complete prompt chunks for repeatable results. Short prompts may be read again.",
      "Reuse conversation prefixes for faster follow-up turns."
    ][cache];
    ssd.disabled = cache === 0;
    if (ssd.disabled) ssd.value = "0";
    byId("halogen-ssd-hint").textContent = ssd.disabled ? "Enable prompt caching to use the SSD."
      : ssd.value === "0" ? "Keep conversation state in memory only." : "Keep conversation state across restarts.";
  }
  function read() {
    const data = new FormData(form);
    saved = {
      context: Number(data.get("context")), slots: Number(data.get("slots")), kv8: data.has("kv8"),
      prompt_cache: Number(data.get("prompt_cache")), ssd_gib: Number(data.get("ssd_gib")),
      drafter: String(data.get("drafter")), reasoning: String(data.get("reasoning")),
      max_thinking_tokens: Number(data.get("max_thinking_tokens")),
    };
    const draft = saved.drafter === "block" ? "DFlash2" : saved.drafter === "mtp" ? "MTP" : `Draft ${saved.drafter}`;
    summary.textContent = `${context.selectedOptions[0].text} · ${draft} · ${saved.kv8 ? 8 : 16}-bit KV · Pi ${saved.reasoning}`
      + (saved.max_thinking_tokens ? ` · Thinking cap ${saved.max_thinking_tokens / 1024}K` : "")
      + (saved.slots > 1 ? ` · ${saved.slots} slots` : "")
      + (saved.prompt_cache === 0 ? " · Cache off" : saved.ssd_gib ? ` · SSD ${saved.ssd_gib} GiB` : " · SSD off");
  }
  /** @param {string} profile @param {string} label */
  function select(profile, label) {
    const next = `strix.halogen.settings.${profile}`;
    if (!profile || next === key) return;
    key = next;
    const qwen4 = profile === "qwen4-35b-a3b";
    if (qwen4) context.append(...extended);
    else for (const option of extended) option.remove();
    byId("halogen-profile").textContent = label;
    byId("drafter-hint").textContent = qwen4
      ? "Auto uses DFlash2 on HT5. MTP uses the v2 draft head."
      : "Auto uses the model’s draft head. Off also disables prompt lookup.";
    offerRadios(form, radio => radio.value !== (qwen4 ? "medium" : "high") && (qwen4 || !["mtp", "block"].includes(radio.value)));
    restore();
    read();
  }
  function restore() {
    restoreForm(form, key);
    sync();
  }
  const summary = settingsDialog("halogen", "Halogen settings", actions, {restore, sync, save: () => { saveForm(form, key); read(); }});
  return {select, saved: () => saved};
}

/** @param {HTMLElement} actions */
function gufoSettings(actions) {
  const dialog = /** @type {HTMLDialogElement} */ (byId("gufo-settings"));
  const form = /** @type {HTMLFormElement} */ (byId("gufo-form"));
  const context = /** @type {HTMLSelectElement} */ (byId("gufo-context"));
  const windows = [...context.options];
  /** @type {GufoWeights} */
  let weights;
  /** @type {GufoSettings} */
  let saved;
  let shown = "";
  const key = () => `strix.gufo.settings.${weights.id}`;
  const restore = () => restoreForm(form, key());
  function read() {
    const data = new FormData(form);
    saved = {
      context: Number(data.get("context")), sessions: Number(data.get("sessions")),
      ram_gib: Number(data.get("ram_gib")), ssd_gib: Number(data.get("ssd_gib")),
      speculative: String(data.get("speculative")), reasoning: String(data.get("reasoning")),
    };
    const draft = {on: weights.drafter, mtp: "MTP", off: "Draft off"}[saved.speculative];
    summary.textContent = `${context.selectedOptions[0].text} · ${draft} · Pi ${saved.reasoning}`
      + (saved.sessions > 1 ? ` · ${saved.sessions} sessions` : "")
      + (saved.ram_gib ? ` · RAM ${saved.ram_gib} GiB` : " · RAM off")
      + (saved.ssd_gib ? ` · SSD ${saved.ssd_gib} GiB` : " · SSD off");
  }
  /** Offer what the selected weights support. @param {GufoWeights} [entry] */
  function select(entry) {
    const signature = JSON.stringify(entry);
    // A finished download changes the entry; refreshing the form then would drop unsaved choices.
    if (!entry || signature === shown || dialog.open) return;
    shown = signature;
    weights = entry;
    context.replaceChildren(...windows.filter(option => Number(option.value) <= entry.max_context));
    // Use defaults resets to this profile's own window.
    for (const option of windows) option.defaultSelected = Number(option.value) === entry.context;
    byId("gufo-profile").textContent = entry.label;
    byId("gufo-drafter-hint").textContent = `Auto uses this profile’s ${entry.drafter} drafter.`;
    offerRadios(form, radio => radio.name === "reasoning" ? entry.efforts.includes(radio.value) : radio.value !== "mtp" || entry.mtp_available);
    restore();
    read();
  }
  const summary = settingsDialog("gufo", "Gufo settings", actions, {restore, sync: () => {}, save: () => { saveForm(form, key()); read(); }});
  return {select, saved: () => saved};
}

/** @param {HTMLElement} actions */
function nanoSettings(actions) {
  const form = /** @type {HTMLFormElement} */ (byId("nano-form"));
  const model = /** @type {HTMLSelectElement} */ (byId("nano-model"));
  const custom = /** @type {HTMLInputElement} */ (byId("nano-custom"));
  const count = /** @type {HTMLInputElement} */ (byId("nano-count"));
  const retry = /** @type {HTMLInputElement} */ (byId("nano-retry"));
  const context = /** @type {HTMLSelectElement} */ (byId("nano-context"));
  const ram = /** @type {HTMLSelectElement} */ (byId("nano-ram"));
  const ssd = /** @type {HTMLSelectElement} */ (byId("nano-ssd"));
  const exact = /** @type {HTMLInputElement} */ (byId("nano-exact"));
  const exl3 = /** @type {HTMLInputElement} */ (byId("nano-exl3"));
  const reuse = /** @type {HTMLInputElement} */ (byId("nano-reuse"));
  const mtp = /** @type {HTMLInputElement} */ (byId("nano-mtp"));
  const lookup = /** @type {HTMLInputElement} */ (byId("nano-lookup"));
  const key = "strix.crucible.settings";
  const lookupHint = byId("lookup-hint").textContent;
  const ssdHint = byId("ssd-hint").textContent;
  const reuseHint = byId("reuse-hint").textContent;

  function sync() {
    count.disabled = byId("nano-tokens").hidden = !custom.checked;
    reuse.disabled = exact.checked;
    if (reuse.disabled) reuse.checked = false;
    byId("reuse-hint").textContent = reuse.disabled ? "Exact manages reply state automatically." : reuseHint;
    ssd.disabled = ram.value === "0";
    if (ssd.disabled) ssd.value = "0";
    byId("ssd-hint").textContent = ssd.disabled ? "Enable RAM cache to use SSD cache." : ssdHint;
    lookup.disabled = !mtp.checked;
    if (lookup.disabled) lookup.checked = false;
    byId("lookup-hint").textContent = lookup.disabled ? "Requires embedded MTP." : lookupHint;
  }
  function restore() {
    restoreForm(form, key);
    if (!Number.isInteger(count.valueAsNumber) || count.valueAsNumber < 1 || count.valueAsNumber > 262144) count.value = count.defaultValue;
    sync();
  }
  function read() {
    const data = new FormData(form);
    /** @type {CrucibleSettings} */
    const settings = {
      pi_model: model.value, tool_retry: retry.checked,
      max_thinking_tokens: Number(data.get("max_thinking_tokens")),
      answer_room: custom.checked ? String(count.valueAsNumber) : String(data.get("room")),
      reasoning: String(data.get("reasoning")), precision: exact.checked ? "exact" : exl3.checked ? "exl3" : "packed",
      reuse_reply: reuse.checked,
      context: Number(context.value), cache_mib: Number(ram.value), ssd_gib: Number(ssd.value),
      kv_cleanup_seconds: Number(data.get("kv_cleanup_seconds")),
      mtp: mtp.checked, lookup: lookup.checked,
    };
    const label = {packed: "Packed", exl3: "EXL3", exact: "Exact"}[settings.precision];
    summary.dataset.precision = settings.precision;
    summary.textContent = `${label} · ${context.selectedOptions[0].text} · Pi ${settings.reasoning}`
      + (model.selectedIndex ? ` · ${model.selectedOptions[0].text}` : "")
      + (settings.max_thinking_tokens ? ` · Thinking cap ${settings.max_thinking_tokens / 1024}K` : "")
      + (settings.answer_room !== "0" ? ` · Answer room ${settings.answer_room}` : "")
      + (settings.tool_retry ? " · Tool retry on" : "")
      + (settings.reuse_reply ? " · Reply reuse on" : "")
      + (settings.kv_cleanup_seconds ? ` · KV cleanup ${settings.kv_cleanup_seconds / 60} min` : "")
      + (settings.ssd_gib ? ` · SSD ${settings.ssd_gib} GiB` : " · SSD off");
    return settings;
  }
  /** @type {CrucibleSettings} */
  let saved;
  const summary = settingsDialog("nano", "Nano settings", actions, {restore, sync, save: () => { saveForm(form, key); saved = read(); }});
  restore();
  saved = read();
  const missing = h("small", "vision-hint", byId("exl3-install").textContent ?? "");
  missing.id = "exl3-missing";
  missing.hidden = true;
  const release = button("release-kv", "Release idle KV", () => act("/engine/crucible/release-kv"));
  release.id = "release-kv";
  release.title = "Free idle GPU cache memory. Evicted prefixes may need to be processed again. SSD files stay intact.";
  release.hidden = true;
  const result = h("small", "");
  result.id = "kv-result";
  result.setAttribute("role", "status");
  summary.before(release);
  actions.append(missing, result);
  return () => saved;
}

if (HELPER) {
  for (const engine of config.engines) {
    const label = h("label", "weight-label", "Weights");
    const select = document.createElement("select");
    select.id = `weights-${engine.job}`;
    select.setAttribute("aria-label", `${engine.name} weights`);
    select.addEventListener("change", () => { localStorage.setItem(`strix.weights.${engine.job}`, select.value); render(); });
    label.append(select);
    const vision = document.createElement("input");
    vision.type = "checkbox";
    vision.id = `vision-${engine.job}`;
    vision.setAttribute("aria-label", `${engine.name} image input`);
    vision.addEventListener("change", () => localStorage.setItem(visionKey(engine.job, select.value), vision.checked ? "on" : "off"));
    const hint = h("small", "vision-hint");
    hint.id = `vision-hint-${engine.job}`;
    vision.setAttribute("aria-describedby", hint.id);
    const visionLabel = h("label", "vision-label", vision, "Image input");
    const selection = () => `${select.value}/${vision.checked ? "on" : "off"}`;
    const status = h("span", "chip", "unknown");
    status.id = `status-${engine.job}`;
    const profile = h("p", "running-profile");
    profile.id = `profile-${engine.job}`;
    profile.hidden = true;
    /** @type {(() => CrucibleSettings | HalogenSettings | GufoSettings) | undefined} */
    let saved;
    const start = button(engine.job, "Start", async () => {
      // Open the log at once, so a failed start is visible.
      if (await act(`/engine/${engine.job}/start/${selection()}`, saved?.())) tail(engine.job);
    });
    start.className = "engine-start";
    const actions = h("div", "engine-actions", start);
    if (engine.job === "crucible") saved = nanoSettings(actions);
    if (engine.job === "gufo") {
      gufo = gufoSettings(actions);
      saved = gufo.saved;
    }
    if (engine.job === "halogen") {
      const npu = button("halogen-npu", "Start with NPU", async () => {
        if (await act(`/engine/halogen/start-npu/${selection()}`, saved?.())) tail("halogen");
      });
      npu.id = "npu";
      actions.append(npu);
      halogen = halogenSettings(actions);
      saved = halogen.saved;
    }
    byId("engines").append(h("div", "engine-control",
      h("div", "engine-heading", h("h3", "", engine.name), status), label, visionLabel, hint, actions, profile));
  }
  byId("helper").hidden = byId("logs").hidden = false;
  // Clearing deletes, so the first click only asks; a second click within five seconds clears.
  cacheButtons.push(...config.engines.map(engine => button(engine.job, engine.name, () => {
    clearTimeout(unconfirm);
    if (confirming === engine.job) {
      confirming = undefined;
      act(`/cache/${engine.job}/clear`);
    } else {
      confirming = engine.job;
      unconfirm = setTimeout(() => { confirming = undefined; render(); }, 5000);
      render();
    }
  })));
  byId("caches").append(...cacheButtons);
  byId("tabs").append(...SOURCES.map(source => button(source.id, source.name, () => tail(source.id))));
  byId("monitor").addEventListener("click", () => act(`/monitoring/${state?.monitoring === "off" ? "start" : "stop"}`));
  byId("stop").addEventListener("click", () => { const running = active(); if (running) act(`/engine/${running[0]}/stop`); });
  byId("logs").addEventListener("click", () => {
    if (!byId("drawer").contains(byId("log"))) { document.documentElement.toggleAttribute("data-log-open"); return; }
    const available = state?.logs ?? [];
    if (byId("drawer").hidden) tail(tab && available.includes(tab) ? tab : available[0] ?? tab ?? "prometheus"); else closeLogs();
  });
  byId("close").addEventListener("click", closeLogs);
  // Scrolling up pauses following; returning to the end resumes it.
  byId("log").addEventListener("scroll", () => { const log = byId("log"); follow.checked = log.scrollHeight - log.scrollTop - log.clientHeight < 8; });
  follow.addEventListener("change", () => { if (follow.checked) byId("log").scrollTop = byId("log").scrollHeight; });
  document.addEventListener("visibilitychange", watch);
  watch().then(poll);
} else {
  poll();
}
