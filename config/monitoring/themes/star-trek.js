// @ts-check
// Star Trek: the main engineering console. Flat blocks on black whose labels carry real readings, two swept frames, and in the
// middle the reactor: prompt tokens come in from above, generated tokens go out below, the context pool sits in the chamber.
// Each hue has one job; star-trek.css lists them.
strixThemes.register({id: "star-trek", name: "Star Trek", script: "star-trek", mount(root, kit) {
  const {number, gib, clock, duration, top, svg: shape} = strixDraw;
  const DASH = "—", HOT = 85;

  // --- Text and blocks ----------------------------------------------------------------------------------------
  /** Write only what changed. @param {Element} el @param {string} text */
  const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  /** @param {Element} el @param {string} name @param {string|number} value */
  const attr = (el, name, value) => { if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value)); };
  /** @param {HTMLElement} el @param {string} name @param {string} value */
  const style = (el, name, value) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };
  /** @param {string} classes @param {string} [text] */
  const text = (classes, text = "") => h("span", `t ${classes}`, ...spaced(text));
  /** Antonio's two Ts run into one shape in GTT. @param {string} text @returns {(string|HTMLElement)[]} */
  const spaced = text => text.startsWith("GTT") ? [h("span", "gtt", "GTT"), text.slice(3)] : [text];
  /** @param {string} classes @param {...HTMLElement} content */
  const block = (classes, ...content) => h("div", `block ${classes}`, ...content);
  /** A number with a smaller, quieter unit. @param {string} classes */
  function figure(classes) {
    const amount = h("b", ""), unit = h("i", "");
    return {el: h("span", `t ${classes}`, amount, unit), set(/** @type {string} */ value, of = "") { put(amount, value); put(unit, value === DASH ? "" : of); }};
  }
  /** Replace a list only when its content changed. @template T @param {HTMLElement} host @param {(item: T) => HTMLElement[]} make */
  function list(host, make) {
    let shown = "";
    return (/** @type {T[]} */ items) => {
      const next = JSON.stringify(items);
      if (next !== shown) { shown = next; host.replaceChildren(...items.flatMap(make)); }
    };
  }
  /** @param {string} name @param {string} [classes] */
  function place(name, classes = "") {
    const host = h("div", `slot ${classes}`);
    kit.place(name, host);
    return host;
  }

  // --- Host readings ------------------------------------------------------------------------------------------
  const gpu = figure("l"), cpu = figure("l");
  const column = h("div", "column", block("lilac mid", text("caps m", "Strix Halo")), block("blue tall", text("caps m", "GPU"), gpu.el), block("blue tall sweep", text("caps m", "CPU"), cpu.el));

  const vitals = h("div", "vitals"), memory = h("div", "memory"), people = h("div", "people");
  /** @param {string} name */
  function vital(name) {
    const label = text("caps", name), value = figure("m");
    vitals.append(label, value.el);
    /** A reading in its caution range says so in words and in the alert colour. @param {string} shown @param {string} unit */
    return (shown, unit, high = false) => { value.set(shown, unit); put(label, high ? `${name}, high` : name); label.classList.toggle("caution", high); value.el.classList.toggle("caution", high); };
  }
  const gpuTemp = vital("GPU temperature"), cpuTemp = vital("CPU temperature"), power = vital("Power"), diskRead = vital("Disk read"), diskWrite = vital("Disk write");
  /** One GiB scale for every row, so the bars can be compared. @param {string} name */
  function amount(name) {
    const value = figure("m"), of = text("of"), track = h("div", "track"), fill = h("div", "fill"), mark = h("div", "mark"), rail = h("div", "rail", track, fill, mark);
    const label = text("caps", name);
    memory.append(label, value.el, of, rail);
    return (/** @type {number|null|undefined} */ used, /** @type {number|null|undefined} */ total, /** @type {number|null|undefined} */ scale, start = 0, /** @type {number|null} */ limit = null, low = false) => {
      const share = (/** @type {number} */ bytes) => `${Math.min(100, 100 * bytes / (scale || 1))}%`;
      value.set(gib(used), "");
      for (const el of [label, value.el, fill]) el.classList.toggle("caution", low);
      put(of, total ? `of ${gib(total)} GiB` : "");
      style(track, "width", scale && total ? share(total) : "0%");
      style(fill, "left", share(start));
      style(fill, "width", scale && used ? share(used) : "0%");
      fill.classList.toggle("from", start > 0);
      mark.hidden = limit === null || !scale || limit > (total ?? 0);
      if (limit !== null) style(mark, "left", share(limit));
    };
  }
  const ramLeft = amount("RAM left, estimate"), mapped = amount("Mapped file pages"), ramUsed = amount("RAM used"), gttUsed = amount("GTT, part of RAM"), swapUsed = amount("Swap used");
  const users = Array.from({length: 4}, () => {
    const name = text("who"), fill = h("div", "fill"), busy = figure("m"), held = figure("m"), row = h("div", "user", name, h("div", "rail", h("div", "track"), fill), busy.el, held.el);
    people.append(row);
    return (/** @type {Model["host"]["users"][number]|undefined} */ user) => {
      row.hidden = !user;
      if (!user) return;
      put(name, user.name);
      attr(name, "title", `${user.name}, process ${user.pid}`);
      style(fill, "width", `${Math.min(100, user.busy ?? 0)}%`);
      busy.set(number(user.busy), "%");
      held.set(user.memory === null ? DASH : (user.memory / 1024 ** 3).toFixed(user.memory < 1024 ** 3 ? 2 : 1), "GiB");
    };
  });
  const nobody = text("none", "No readings");
  people.append(nobody);

  // --- Bars ---------------------------------------------------------------------------------------------------
  const updated = text("lit-ink"), ranges = h("div", "slot ranges");
  kit.segments("range", ranges);
  const upperBar = h("div", "beam tools", block("lilac grow", text("caps", "Last update"), updated), block("lilac word", text("caps", "Theme")), place("themes", "pick"), place("details"));
  const chartBar = h("div", "beam tools span", block("lilac word", text("caps", "Range")), ranges, block("lilac word", text("caps", "Refresh")), place("refresh", "pick"), place("logs", "grow open-log"));

  // --- Running engine -----------------------------------------------------------------------------------------
  const since = figure("m"), sinceName = text("caps m"), startedAt = text(""), startedName = text("caps", "Started");
  const elbow = block("engine tall sweep down", h("div", "stack", h("div", "pair", startedName, startedAt), h("div", "pair", sinceName, since.el)));
  const name = text("caps engine-name"), phase = text("caps l phase"), weights = h("span", "weights");
  const checks = h("div", "checks"), settings = h("div", "settings"), settingsHead = block("lilac tall", text("caps m", "Launch settings"));
  const lead = h("div", "lead", h("div", "crest", name, h("div", "halt", place("stop", "stop"), text("rule", "Run one at a time. Stop before switching."))),
    h("div", "state", phase, weights), checks, h("p", "invite", "Choose weights, then press Start."));
  /** @param {Check} check */
  const verdict = ({name, ok}) => [h("span", "pair", text("caps", name), text(ok === false ? "bad" : "strong", ok === null ? DASH : ok ? "OK" : "Failed"))];
  const showChecks = list(checks, (/** @type {Check} */ check) => [h("div", `block engine ${check.ok === false ? "failed" : ""}`, ...verdict(check))]);
  const showSettings = list(settings, (/** @type {[string, string]} */ [label, value]) => [block("lilac", text("caps", label)), text("m", value)]);

  // --- Engine bays --------------------------------------------------------------------------------------------
  const bays = config.engines.map(({job, name: title}) => {
    const state = text("caps"), head = block("peri tall engine-head", h("div", "stack", state, text("caps m", title)));
    const plan = h("div", "plan"), cache = figure("m");
    const body = h("div", "bay", place(`weights:${job}`, "pick weights-of"), place(`vision:${job}`, "image"), place(`start:${job}`, "start"), plan, place(`settings:${job}`, "options"),
      block("lilac cache", text("caps", "Prompt cache")), cache.el);
    const more = h("div", "slot more"), notes = h("div", "notes");
    if (job === "halogen") kit.place("npu", more);
    if (job === "crucible") { kit.place("release", more); kit.place("exl3", notes); kit.place("released", notes); }
    kit.place(`hint:${job}`, notes);
    body.append(more, place(`clear:${job}`, "clear"), notes);
    const showPlan = list(plan, (/** @type {[string, string]} */ [label, value]) => [h("span", "pair", text("caps", label), text("lit", value))]);
    return {head, body, set(/** @type {Choice} */ choice) {
      const on = !["stopped", "clearing"].includes(choice.phase);
      head.classList.toggle("engine", on);
      put(state, on ? "Next start" : choice.phase); // The settings that run now are listed above; these are the saved ones.
      showPlan(choice.settings);
      plan.classList.toggle("many", choice.settings.length > 6);
      const size = format(choice.cache, "bytes");
      cache.set(choice.cache ? size[0] : "Empty", choice.cache ? size[1] : "");
    }};
  });
  const monitoring = text("caps m"), monitorHead = block("lilac mid monitoring-head", text("caps m", "Monitoring"), monitoring), hostChecks = h("div", "scrapes");
  const showHostChecks = list(hostChecks, verdict);
  const monitor = h("div", "monitor", hostChecks, place("monitor", "monitor-button"));

  // --- Engine readings, beside the stream they measure --------------------------------------------------------
  /** Advance widths of Antonio at weight 700, so a figure of any length fills its column and never leaves it. @param {string} value */
  const ems = value => [...value].reduce((sum, letter) => sum + ({1: .33, 0: .493, ".": .26, ",": .238, [DASH]: .563, " ": .18}[letter] ?? .466), 0);
  /** @param {string} classes */
  function speed(classes) {
    const label = text("caps m"), note = text("about"), value = text("big"), el = h("div", `speed ${classes}`, h("div", "over", label, note), h("div", "fit", value));
    return {el, set(/** @type {string} */ name, /** @type {string} */ about, /** @type {string} */ shown) {
      put(label, name); put(note, about); put(value, shown);
      style(value, "--ems", ems(shown).toFixed(3));
      el.classList.toggle("none", shown === DASH);
    }};
  }
  /** @param {string} [classes] */
  function line(classes = "") {
    const label = text("caps"), note = text("about"), value = figure("m"), el = h("div", `line ${classes}`, h("div", "labels", label, note), value.el);
    return {el, set(/** @type {Reading|undefined} */ reading) {
      el.hidden = !reading;
      if (!reading) return;
      put(label, reading.label); put(note, reading.note); value.set(number(reading.value), reading.unit);
    }};
  }
  const prefill = speed("in"), decode = speed("out"), room = speed("room"), hits = line(), wait = line(), processing = line(), deferred = line(), extra = line(), acceptance = line();
  const poolName = text("caps m"), poolValue = figure("l"), poolNote = h("span", "detail");
  const npuBusy = figure("m"), npuPower = figure("m"), npuQueue = text("about"), npuModels = h("span", "detail small");
  const npu = h("div", "npu", h("div", "line", h("div", "labels", text("caps", "NPU busy, power"), npuQueue), h("div", "pair", npuBusy.el, npuPower.el)), npuModels);
  const ask = text("m ask", "Ready for a request");
  const readings = h("div", "readings", h("div", "upper", prefill.el, h("div", "lines", hits.el, wait.el, processing.el, deferred.el, extra.el)),
    h("div", "middle", h("div", "pool", poolName, poolValue.el, poolNote), npu), h("div", "lower", decode.el, ask, acceptance.el), room.el);
  const core = reactor();

  // --- History ------------------------------------------------------------------------------------------------
  /** @typedef {{tone: "orange"|"blue"|"lit", kind: "bars"|"peaks"|"line"}} Style peaks keeps each slice's highest sample, so a busy plateau stays a plateau. */
  /** @typedef {{per: number, pitch: number, last: number, x: (time: number) => number}} Slices */
  /** @type {Map<Element, {w: number, h: number}>} */
  const sizes = new Map();
  /** @type {Model|undefined} */
  let latest;
  const observer = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) sizes.set(target, {w: Math.floor(contentRect.width), h: Math.floor(contentRect.height)});
    if (latest) drawHistory(latest);
  });
  /** @param {string} classes @param {Style[]} styles */
  function chart(classes, styles) {
    const heads = styles.map(({tone}) => {
      const label = text("caps"), value = figure(styles.length > 1 ? "" : "m");
      return {el: block(`${tone} reading`, h("div", styles.length > 1 ? "pair" : "stack", label, value.el)), label, value};
    });
    const grid = shape("path", {class: "grid"}), paths = styles.map(({tone, kind}) => shape("path", {class: `${kind} ${tone}`}));
    const picture = shape("svg", {"aria-hidden": "true"}, grid, ...paths), high = text("high"), low = text("low");
    const area = h("div", "plot", picture), missing = h("span", "missing");
    area.append(missing);
    observer.observe(area);
    const el = h("div", `chart ${classes} ${styles[0].tone}`, h("div", "heads", ...heads.map(head => head.el)), area, h("div", "scale", high, low));
    /** @param {Model} model @param {[string, string, string][]} values @param {Line[]} lines @param {number} min @param {number} max @param {string} [why] */
    function set(model, values, lines, min, max, why = "") {
      heads.forEach(({label, value}, index) => { if (label.textContent !== values[index][0]) label.replaceChildren(...spaced(values[index][0])); value.set(values[index][1], values[index][2]); });
      put(high, number(max)); put(low, number(min)); put(missing, why);
      const {w, h: tall} = sizes.get(area) ?? {w: 0, h: 0};
      if (w < 40 || tall < 10) return;
      const slices = cut(model, w);
      attr(picture, "viewBox", `0 0 ${w} ${tall}`);
      attr(grid, "d", strixDraw.ticks(model, 5).map(({time}) => slices.x(time)).filter(x => x > 0).map(x => `M${Math.round(x)} 0h2V${tall}h-2Z`).join(""));
      paths.forEach((path, index) => attr(path, "d", styles[index].kind === "line"
        // Samples sit at the middle of their slot, like the bars.
        ? strixDraw.line(lines[index], {w: slices.pitch / slices.per * (lines[index].length - 1), h: tall - 4, min, max})
        : bars(model, lines[index], slices, tall - 2, max, styles[index].kind === "peaks")));
      if (styles.some(({kind}) => kind === "line")) for (const path of paths) attr(path, "transform", `translate(${(slices.x(model.times[0]) + slices.pitch / slices.per / 2).toFixed(1)} 2)`);
    }
    return {el, set};
  }
  /** Whole-pixel bars, as many as fit. Slices are cut at fixed times, so bars move left without changing shape. @param {Model} model @param {number} w @returns {Slices} */
  function cut(model, w) {
    const count = model.times.length, step = model.times[1] - model.times[0];
    // The finest slices whose whole-pixel bars still fill the plot.
    const options = [1, 2, 3, 4, 5, 6, 8, 10].map(per => { const bars = Math.ceil(count / per) + 1, pitch = Math.floor(w / bars); return {per, pitch, filled: pitch * bars / w}; }).filter(({pitch}) => pitch >= 3);
    const {per, pitch} = options.find(({filled}) => filled > .84) ?? options[0] ?? {per: 10, pitch: 3};
    const last = Math.floor(model.end / (step * per) + 1e-6);
    return {per, pitch, last, x: time => w - (last + 1 - time / (step * per)) * pitch};
  }
  /** @param {Model} model @param {Line} values @param {Slices} slices @param {number} tall @param {number} max @param {boolean} peaks */
  function bars(model, values, {per, pitch, x}, tall, max, peaks) {
    const slot = (model.times[1] - model.times[0]) * per;
    /** @type {Map<number, {sum: number, high: number, found: number}>} */
    const groups = new Map();
    values.forEach((value, index) => {
      if (value === null) return;
      const at = Math.floor(model.times[index] / slot + 1e-6), group = groups.get(at) ?? {sum: 0, high: 0, found: 0};
      groups.set(at, {sum: group.sum + value, high: Math.max(group.high, value), found: group.found + 1});
    });
    const wide = pitch - (pitch > 5 ? 2 : 1), round = wide / 2;
    return [...groups].map(([at, {sum, high, found}]) => {
      // A slice that was mostly silent stays a gap: pauses are part of the record.
      if (found <= per / 2) return "";
      const height = Math.max(2, Math.min(1, (peaks ? high : sum / found) / max) * tall), curve = Math.min(round, height);
      return `M${x(at * slot)} ${tall}v${(curve - height).toFixed(1)}a${round} ${curve.toFixed(1)} 0 0 1 ${wide} 0V${tall}Z`;
    }).join("");
  }
  const charts = {
    decode: chart("main own", [{tone: "orange", kind: "bars"}]), pool: chart("main own", [{tone: "orange", kind: "bars"}]), prefill: chart("main own", [{tone: "blue", kind: "bars"}]),
    gpu: chart("", [{tone: "blue", kind: "peaks"}]), cpu: chart("", [{tone: "blue", kind: "peaks"}]), power: chart("", [{tone: "blue", kind: "peaks"}]),
    heat: chart("two", [{tone: "blue", kind: "line"}, {tone: "lit", kind: "line"}]), memory: chart("two", [{tone: "blue", kind: "bars"}, {tone: "lit", kind: "bars"}]),
  };
  const axis = h("div", "axis"), axisMarks = Array.from({length: 8}, () => text("mark-time"));
  axis.append(...axisMarks);
  const history = h("div", "history", place("offline", "offline"), ...Object.values(charts).map(item => item.el), axis);
  const logPanel = h("div", "log-panel", h("div", "log-bar", place("follow", "follow"), place("tabs", "tabs")), place("log", "log"));

  /** @param {Model} model */
  function drawHistory(model) {
    const {running, host, lines} = model, run = running;
    /** @param {Reading|undefined} reading @param {string} name @returns {[string, string, string]} */
    const said = (reading, name) => [reading?.label ?? name, number(reading?.value), reading?.unit ?? ""];
    // Crucible counts pages without a total, so its second chart is the share it does record.
    const second = run?.id === "crucible" ? run.acceptance : run?.pool, secondLine = run?.id === "crucible" ? lines.acceptance : lines.pool;
    charts.decode.set(model, [said(run?.decode, "Decode")], [lines.decode], 0, top([...lines.decode, run?.decode.value ?? null], 150));
    charts.pool.set(model, [said(second, "Pool occupancy")], [secondLine], 0, 100);
    charts.prefill.set(model, [said(run?.prefill, "Prefill")], [lines.prefill], 0, top([...lines.prefill, run?.prefill.value ?? null], 5000), run?.id === "crucible" ? run.prefill.note : "");
    charts.gpu.set(model, [["GPU busy", number(host.gpu), "%"]], [lines.gpu], 0, 100);
    charts.cpu.set(model, [["CPU busy", number(host.cpu), "%"]], [lines.cpu], 0, 100);
    charts.power.set(model, [["Power", number(host.power), "W"]], [lines.power], 0, top([...lines.power, host.power], 120));
    const hot = top([...lines.cpuTemp, ...lines.gpuTemp, host.cpuTemp, host.gpuTemp], 80);
    charts.heat.set(model, [["CPU", number(host.cpuTemp), "°C"], ["GPU", number(host.gpuTemp), "°C"]], [lines.cpuTemp, lines.gpuTemp], 40, hot);
    const total = host.ram?.total ?? null, inGiB = (/** @type {Line} */ values) => values.map(value => value === null ? null : value / 1024 ** 3);
    charts.memory.set(model, [["RAM", gib(host.ram?.used), "GiB"], ["GTT in RAM", gib(host.gtt?.used), "GiB"]], [inGiB(lines.ram), inGiB(lines.gtt)], 0, total ? Number(gib(total)) : 128);
    const size = sizes.get(charts.gpu.el.children[1]);
    if (!size || size.w < 40) return;
    const slices = cut(model, size.w), marks = strixDraw.ticks(model, 5);
    axisMarks.forEach((mark, index) => {
      const at = marks[index] && slices.x(marks[index].time);
      mark.hidden = !at || at < 20 || at > size.w - 14;
      if (mark.hidden) return;
      put(mark, clock(marks[index].time));
      style(mark, "left", `${Math.round(at) + 1}px`);
    });
  }

  // --- Page ---------------------------------------------------------------------------------------------------
  const page = h("div", "trek", column, h("div", "host", vitals, memory), h("div", "users", text("caps deck", "Main engineering"), text("caps heading", "GPU use by process"), people),
    block("beam blue tail"), upperBar, chartBar, h("div", "beam engine tail"), block("beam engine readings-bar", text("caps", "Engine readings")), block("beam peri history-bar", text("caps", "History")), place("messages", "alert"),
    elbow, lead, settingsHead, settings, ...bays.flatMap(({head, body}) => [head, body]), monitorHead, monitor, core.el, readings, history, logPanel);
  root.append(page);

  return model => {
    latest = model;
    const {host, running: run} = model;
    page.dataset.phase = run?.phase ?? "none";
    page.dataset.monitoring = model.monitoring;
    page.classList.toggle("stale", model.stale);
    page.classList.toggle("dense", !!run && run.settings.length > 7);

    gpu.set(number(host.gpu), "%"); cpu.set(number(host.cpu), "%");
    gpuTemp(number(host.gpuTemp), "°C", (host.gpuTemp ?? 0) >= HOT); cpuTemp(number(host.cpuTemp), "°C", (host.cpuTemp ?? 0) >= HOT); power(number(host.power), "W");
    diskRead(strixDraw.mib(host.diskRead), "MiB/s"); diskWrite(strixDraw.mib(host.diskWrite), "MiB/s");
    const total = host.ram?.total, used = host.ram?.used ?? 0;
    ramLeft(host.left, total, total, total && host.left !== null ? total - host.left : 0, null, !!total && host.left !== null && host.left < total * .05);
    mapped(host.mapped, total, total, used);
    ramUsed(host.ram?.used, total, total);
    gttUsed(host.gtt?.used, host.gtt?.total, total, 0, host.ram ? used : null);
    swapUsed(host.swap?.used, host.swap?.total, total);
    users.forEach((show, index) => show(host.users[index]));
    nobody.hidden = host.users.length > 0;
    put(updated, model.history ? clock(model.end, true) : DASH);

    // The name and phase of the running engine; with none, the column heads the list of engines below.
    put(name, run ? run.name : "No engine running");
    put(phase, run?.phase ?? "");
    put(weights, run?.weights ?? "");
    // Approximate widths in em: a short weights name is as large as the phase, a long one shrinks and then wraps.
    style(weights, "--ems", ((run?.weights.length ?? 1) * .4).toFixed(2));
    style(weights, "--phase", ((run?.phase.length ?? 0) * .46).toFixed(2));
    startedName.hidden = startedAt.hidden = !run?.elapsed;
    if (run?.elapsed) put(startedAt, clock(model.now - run.elapsed));
    put(sinceName, !run ? "Engines" : run.phase === "ready" || run.phase === "releasing" ? "Running" : run.phase);
    since.set(run && run.phase !== "stopping" ? duration(run.elapsed) : "");
    showChecks(run?.checks ?? []);
    showSettings(run ? [["Image input", run.vision], ...run.settings] : []);
    bays.forEach((bay, index) => bay.set(model.engines[index]));
    put(monitoring, model.monitoring);
    showHostChecks(host.checks);

    const loading = run?.phase === "starting", waiting = run?.phase === "ready" && run.decode.value === null && !!model.history;
    /** @param {Reading} reading */
    const about = reading => [reading.unit, reading.note].filter(Boolean).join(", ");
    if (run) {
      prefill.set(run.prefill.label, run.prefill.value === null && run.id === "crucible" ? run.prefill.note : about(run.prefill), number(run.prefill.value));
      if (loading) decode.set("Loading", run.usualLoad ? `seconds, usually ${Math.round(run.usualLoad)}` : "seconds", String(Math.round(run.elapsed ?? 0)));
      else decode.set(run.decode.label, about(run.decode), waiting ? "Idle" : number(run.decode.value));
      decode.el.classList.toggle("waiting", waiting);
      put(poolName, run.pool.label);
      poolValue.set(number(run.pool.value), run.pool.unit);
      put(poolNote, [run.pool.note, run.pool.detail].filter(Boolean).join(", "));
    }
    room.set("RAM left, estimate", total ? `of ${gib(total)} GiB` : "GiB", gib(host.left));
    ask.hidden = !waiting;
    hits.set(run?.hits); wait.set(run?.wait); processing.set(run?.processing); deferred.set(run?.deferred); extra.set(run?.extras[0]); acceptance.set(run?.acceptance);
    npu.hidden = !model.npu;
    if (model.npu) {
      npuBusy.set(number(model.npu.busy), "%"); npuPower.set(number(model.npu.power), "W");
      put(npuQueue, model.npu.queued === null ? "" : `${number(model.npu.queued)} queued`);
      put(npuModels, model.npu.models.join(", "));
    }
    core.set(model);
    drawHistory(model);
  };

  // --- Reactor ------------------------------------------------------------------------------------------------
  /** Ten rings each way, one pitch, tapering away from the chamber. Every ring holds both states, so an update only switches classes. */
  function reactor() {
    const HALF = 536, SHELL = 186, PITCH = 34.4, TALL = 25, RAIL = 178, RINGS = 10;
    const COLD = ["#0A1B3A", "#1E4A8C", "#4F8BDD", "#9CC7FF", "#DCEBFF", "#FFFFFF"], HOT = ["#2E0F00", "#8A3503", "#E06A0A", "#FF9A2E", "#FFD6A3", "#FFFAF2"];
    const defs = shape("defs"), back = shape("g"), rings = shape("g"), front = shape("g");
    /** @param {string} id @param {[number, string, number?][]} stops @param {Record<string, string|number>} [attributes] */
    const gradient = (id, stops, attributes = {}) => defs.append(shape("linearGradient", {id: `trek-${id}`, ...attributes}, ...stops.map(([offset, color, opacity = 1]) => shape("stop", {offset, "stop-color": color, "stop-opacity": opacity}))));
    /** @param {string} color @param {string} other @param {number} share */
    const mix = (color, other, share) => "#" + [1, 3, 5].map(at => Math.round(parseInt(color.slice(at, at + 2), 16) * (1 - share) + parseInt(other.slice(at, at + 2), 16) * share).toString(16).padStart(2, "0")).join("");
    gradient("steel", [[0, "#0D1126"], [.18, "#1B2145"], [.5, "#333C70"], [.82, "#1B2145"], [1, "#0D1126"]]);
    gradient("shaft", [[0, "#05060F"], [.5, "#1A2044"], [1, "#05060F"]]);
    gradient("shade", [[0, "#FFFFFF", .32], [.1, "#FFFFFF", .05], [.35, "#000000", 0], [.7, "#000000", .12], [1, "#000000", .5]], {x2: 0, y2: 1});

    /** @type {{prefill: SVGElement[], decode: SVGElement[]}} */
    const lit = {prefill: [], decode: []};
    /** @type {{prefill: SVGElement[], decode: SVGElement[]}} */
    const marks = {prefill: [], decode: []};
    const LAST = SHELL + RINGS * PITCH;
    // The shaft runs into the bar above and off the page below.
    for (const sign of [-1, 1]) {
      const from = sign * (SHELL - 20), to = sign * HALF;
      back.append(shape("path", {d: `M-84 ${from}H84L34 ${sign * LAST}V${to}H-34V${sign * LAST}Z`, fill: "url(#trek-shaft)"}));
      for (const side of [-1, 1]) back.append(shape("rect", {x: side * RAIL - 5, y: Math.min(sign * 98, to), width: 10, height: HALF - 98, class: "rail-side"}));
    }
    for (const [kind, sign, ramp] of /** @type {["prefill"|"decode", number, string[]][]} */ ([["prefill", -1, COLD], ["decode", 1, HOT]])) {
      for (let index = 0; index < RINGS; index++) {
        const near = SHELL + 7 + index * PITCH, y = sign < 0 ? -near - TALL : near, half = 150 - index * 10.4, level = index * .055, id = `${kind}${index}`;
        const tone = (/** @type {number} */ step) => mix(ramp[step], ramp[0], level);
        gradient(id, [[0, tone(1)], [.1, tone(2)], [.3, tone(3)], [.43, tone(4)], [.5, tone(5)], [.57, tone(4)], [.7, tone(3)], [.9, tone(2)], [1, tone(1)]]);
        const box = {x: -half, y, width: 2 * half, height: TALL, rx: 9}, edge = {x: .75 - half, y: y + .75, width: 2 * half - 1.5, height: TALL - 1.5, rx: 8.25, fill: "none", "stroke-width": 1.5};
        const mid = y + TALL / 2;
        back.append(shape("rect", {x: -RAIL, y: mid - 2, width: 2 * RAIL, height: 4, class: "strut"}));
        const glow = shape("g", {class: "glow"}, shape("rect", {x: -13, y: sign < 0 ? y - 10 : y + TALL, width: 26, height: 10, fill: tone(4)}), shape("rect", {...box, fill: `url(#trek-${id})`}), shape("rect", {...edge, stroke: tone(4), opacity: .55}));
        rings.append(shape("g", {class: `ring ${kind}`}, shape("rect", {...box, fill: "url(#trek-steel)"}), shape("rect", {...edge, class: "rim"}), glow, shape("rect", {...box, fill: "url(#trek-shade)"})));
        lit[kind].push(glow);
        if (index % 2) {
          const mark = shape("text", {class: kind});
          marks[kind].push(mark);
          front.append(shape("rect", {x: -RAIL - 15, y: mid - 1, width: 10, height: 2, class: `tick ${kind}`}), shape("g", {transform: `translate(${-RAIL - 22} ${mid})`}, mark));
        }
      }
    }

    // Chamber: a tall faceted housing. Ten slats on each side fill with the context pool, from the bottom.
    const slats = (/** @type {string} */ fill) => {
      const pieces = [], TOP = 178, each = 2 * TOP / 10;
      const outer = (/** @type {number} */ y) => 168 - Math.max(0, Math.abs(y) - 96) * .5, inner = (/** @type {number} */ y) => 100 - Math.max(0, Math.abs(y) - 96) * .5;
      for (let index = 0; index < 10; index++) {
        const a = -TOP + index * each + 3, b = a + each - 6, bends = [a, ...[-96, 96].filter(y => y > a && y < b), b];
        const right = `M${bends.map(y => `${outer(y).toFixed(1)} ${y}`).join("L")}L${bends.reverse().map(y => `${inner(y).toFixed(1)} ${y}`).join("L")}Z`;
        pieces.push(shape("path", {d: right, fill}), shape("path", {d: right, fill, transform: "scale(-1 1)"}));
      }
      return pieces;
    };
    const window = "M-49 -178H49L90 -96V96L49 178H-49L-90 96V-96Z", level = shape("rect", {x: -220, y: 178, width: 440, height: 0, class: "level"});
    defs.append(shape("clipPath", {id: "trek-level"}, level), shape("clipPath", {id: "trek-window"}, shape("path", {d: window})),
      shape("radialGradient", {id: "trek-light", gradientUnits: "userSpaceOnUse", cx: 0, cy: 0, r: 100, gradientTransform: "scale(1 1.5)"}, ...[[0, .5], [.3, .24], [.65, .06], [1, 0]].map(([offset, opacity]) => shape("stop", {offset, "stop-color": "#FFFFFF", "stop-opacity": opacity}))));
    /** Bands of light stepping out from the core: a half diamond per step. @param {string[]} colors @param {number} sign */
    const bands = (colors, sign) => [[150, 262], [112, 196], [76, 134], [44, 80]].map(([x, y], index) => shape("path", {d: `M${-x} 0L0 ${sign * y}L${x} 0Z`, fill: colors[index]}));
    const light = shape("g", {class: "light"},
      shape("g", {class: "in"}, shape("rect", {x: -101, y: -178, width: 202, height: 178, fill: COLD[0]}), ...bands(["#163463", "#2F66B8", "#6FA9F2", "#ABCFFF"], -1), shape("path", {d: "M-13 -178H13L9 -30H-9Z", class: "axis-light", fill: "#EAF3FF"})),
      shape("g", {class: "out"}, shape("rect", {x: -101, y: 0, width: 202, height: 178, fill: HOT[0]}), ...bands(["#6B2A04", "#C9590A", "#FF9A2E", "#FFC073"], 1), shape("path", {d: "M-13 178H13L9 30H-9Z", class: "axis-light", fill: "#FFF1DD"})),
      shape("rect", {x: -101, y: -178, width: 202, height: 356, fill: "url(#trek-light)"}));
    const dark = [...bands(["#0E1328", "#141A36", "#1B2247", "#252D5A"], -1), ...bands(["#0E1328", "#141A36", "#1B2247", "#252D5A"], 1)];
    const facet = (/** @type {string} */ d, /** @type {string} */ name) => shape("path", {d, class: name});
    const crystal = shape("g", {class: "crystal"}, facet("M0 -54L-27 -18V0H0Z", "a"), facet("M0 -54L27 -18V0H0Z", "b"), facet("M0 54L-27 18V0H0Z", "c"), facet("M0 54L27 18V0H0Z", "d"));
    front.append(shape("path", {d: "M-134 -190H134L180 -98V98L134 190H-134L-180 98V-98Z", class: "housing"}), ...slats("#1E2244"), shape("g", {"clip-path": "url(#trek-level)"}, ...slats("#FF9A2E")),
      shape("path", {d: window, fill: "#080A18"}), shape("g", {"clip-path": "url(#trek-window)"}, ...dark, light), crystal);

    const picture = shape("svg", {viewBox: `-262 ${-HALF} 490 ${2 * HALF}`, role: "img", class: "reactor"}, defs, shape("g", {class: "machine"}, back, rings, front));
    return {el: h("div", "core", /** @type {any} */ (picture)), set(/** @type {Model} */ {running: run, lines}) {
      const loading = run?.phase === "starting", progress = loading && run.usualLoad && run.elapsed !== null ? Math.min(1, run.elapsed / run.usualLoad) : null;
      for (const [kind, floor] of /** @type {["prefill"|"decode", number][]} */ ([["prefill", 5000], ["decode", 150]])) {
        const value = run?.[kind].value ?? null, max = top([...lines[kind], value], floor), count = value ? Math.max(1, Math.round(value / max * RINGS)) : 0;
        // While weights load, light gathers from both ends toward the chamber, by the time this profile usually takes.
        lit[kind].forEach((ring, index) => ring.classList.toggle("on", loading ? index >= RINGS - Math.max(1, Math.round((progress ?? 0) * RINGS)) : index < count));
        marks[kind].forEach((mark, index) => put(mark, number(max * (index + 1) / 5)));
      }
      const share = run?.pool.share ?? 0;
      attr(level, "y", (178 - 356 * share).toFixed(1));
      attr(level, "height", (356 * share).toFixed(1));
      const burning = !!run && run.phase !== "stopping" && (run.decode.value !== null || run.prefill.value !== null);
      attr(picture, "class", `reactor ${burning ? "burning" : run ? "warm" : "cold"} ${run && run.prefill.value === null && burning ? "dry" : ""}`);
      attr(picture, "aria-label", !run ? "No engine running" : loading ? `Loading for ${Math.round(run.elapsed ?? 0)} s` : `Prefill ${number(run.prefill.value)} t/s, decode ${number(run.decode.value)} t/s, ${run.pool.label} ${number(run.pool.value)}${run.pool.unit}`);
    }};
  }
}});
