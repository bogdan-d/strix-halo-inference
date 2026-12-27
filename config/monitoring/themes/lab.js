// @ts-check
// A light table: every reading is one strip of coloured film, and all strips share one time axis. Two themes use this one
// layout: "Dark lab" (the table glows in a dark room) and "Light lab". Everything that differs between them is in lab.css.
(() => {
  /** @typedef {{line: keyof Model["lines"], hue: string, fill?: boolean, edge?: boolean, to?: keyof Model["lines"]}} Film `to` fills only the space between two lines. */
  /** @typedef {{unit: string, max: number, top?: string, min?: number}} Scale */
  /** @typedef {{id: string, title: string, height: number, films: Film[], scale: (model: Model) => Scale, read: (model: Model, index: number) => string}} Lane */
  /** @typedef {{label: string, note?: string, text: string, unit: string, alert?: string|false}} Shown */

  const W = 1800, H = 100; // Drawing units of one strip. Strips stretch to their lane; line widths do not.
  const MIB = 1048576;
  const {number, gib, clock, duration, svg: draw} = strixDraw;
  /** @param {number|null} value */
  const round = value => value === null ? "—" : number(Math.round(value));
  /** @param {number|null} value @param {(value: number) => string} text */
  const known = (value, text) => value === null ? "" : text(value);
  /** The engine's own count of context tokens, when it reports one. @param {Model} model */
  const tokens = model => {
    const match = model.running?.pool.detail.match(/^([\d,]+) of ([\d,]+) tokens$/);
    return match ? {held: Number(match[1].replaceAll(",", "")), all: Number(match[2].replaceAll(",", ""))} : null;
  };

  /** Top to bottom. `height` is the lane's share of the table, `read` its text under the crosshair. @type {Lane[]} */
  const LANES = [
    {id: "requests", title: "Requests", height: 48, films: [], scale: model => ({unit: model.running?.phase === "ready" && model.history ? `${model.requests.length} in ${model.rangeLabel}` : "", max: 1}),
      read: (model, i) => model.requests.some(({from, to}) => from <= model.times[i] && model.times[i] <= to) ? "Request running" : ""},
    {id: "decode", title: "Decode", height: 200, films: [{line: "decode", hue: "cobalt", fill: true, edge: true}], scale: ({lines}) => ({unit: "t/s", max: strixDraw.top(lines.decode, 150)}),
      read: ({lines}, i) => known(lines.decode[i], value => `${number(value)} t/s`)},
    {id: "prefill", title: "Prefill", height: 92, films: [{line: "prefill", hue: "violet", fill: true, edge: true}], scale: ({lines}) => ({unit: "t/s", max: strixDraw.top(lines.prefill, 5000)}),
      read: ({lines}, i) => known(lines.prefill[i], value => `${number(value)} t/s`)},
    {id: "context", title: "Context", height: 92, films: [{line: "pool", hue: "teal", fill: true, edge: true}],
      scale: model => { const pool = tokens(model); return pool ? {unit: "tokens", max: 100, top: number(pool.all)} : {unit: "%", max: 100}; },
      read: (model, i) => known(model.lines.pool[i], value => { const pool = tokens(model); return pool ? `${number(value / 100 * pool.all)} tokens` : `${number(value)}%`; })},
    {id: "drafts", title: "Draft acceptance", height: 60, films: [{line: "acceptance", hue: "azure", fill: true, edge: true}], scale: () => ({unit: "%", max: 100}),
      read: ({lines}, i) => known(lines.acceptance[i], value => `${round(value)}%`)},
    {id: "load", title: "Load", height: 116, films: [{line: "gpu", hue: "gold", fill: true, edge: true}, {line: "cpu", hue: "coral", fill: true, edge: true}], scale: () => ({unit: "%", max: 100}),
      read: ({lines}, i) => [known(lines.gpu[i], value => `GPU ${round(value)}%`), known(lines.cpu[i], value => `CPU ${number(value)}%`)].filter(Boolean).join(", ")},
    {id: "power", title: "Power", height: 68, films: [{line: "power", hue: "amber", fill: true, edge: true}], scale: ({lines}) => ({unit: "W", max: strixDraw.top(lines.power, 120)}),
      read: ({lines}, i) => known(lines.power[i], value => `${number(value)} W`)},
    {id: "heat", title: "Temperatures", height: 88, films: [{line: "cpuTemp", hue: "coral", to: "gpuTemp", fill: true, edge: true}, {line: "gpuTemp", hue: "gold", edge: true}],
      scale: ({lines}) => ({unit: "°C", min: 40, max: Math.min(100, strixDraw.top([...lines.cpuTemp, ...lines.gpuTemp], 80))}),
      read: ({lines}, i) => [known(lines.cpuTemp[i], value => `CPU ${round(value)} °C`), known(lines.gpuTemp[i], value => `GPU ${round(value)} °C`)].filter(Boolean).join(", ")},
    {id: "memory", title: "Memory", height: 108, films: [{line: "ram", hue: "steel", fill: true, edge: true}, {line: "gtt", hue: "dense", fill: true}], scale: ({host}) => ({unit: "GiB", max: host.ram?.total ?? 1, top: host.ram ? gib(host.ram.total) : ""}),
      read: ({lines}, i) => [known(lines.ram[i], value => `RAM used ${gib(value)} GiB`), known(lines.gtt[i], value => `GTT ${gib(value)} GiB`)].filter(Boolean).join(", ")},
    {id: "disk", title: "Disk", height: 60, films: [{line: "diskWrite", hue: "steel", fill: true, edge: true}, {line: "diskRead", hue: "ice", edge: true}],
      scale: ({lines}) => { const max = strixDraw.top([...lines.diskWrite, ...lines.diskRead].map(value => value === null ? null : value / MIB), 100); return {unit: "MiB/s", max: max * MIB, top: number(max)}; },
      read: ({lines}, i) => [known(lines.diskWrite[i], value => `Writes ${number(value / MIB)}`), known(lines.diskRead[i], value => `reads ${number(value / MIB)} MiB/s`)].filter(Boolean).join(", ")},
  ];

  /** @param {string} name @param {string} hues @param {string} [size] */
  const row = (name, hues, size = "") => `<div class="row ${size}" data-row="${name}"><span class="what"><i class="swatch ${hues}"></i><b></b> <small></small></span><span class="value"${size.includes("hero") ? " data-ok" : ""}></span><span class="of"></span></div>`;
  /** The current readings beside each lane. @type {Record<string, string>} */
  const READINGS = {
    requests: `<div class="says" data-list="queue"></div>`,
    decode: row("decode", "cobalt", "lead hero"),
    prefill: row("prefill", "violet", "lead"),
    context: `<div class="says" data-list="room"></div>${row("pool", "teal")}${row("hits", "none", "small")}`,
    drafts: row("acceptance", "azure"),
    load: `${row("gpu", "gold")}${row("cpu", "coral", "small")}<div class="says fine" data-list="users"></div>`,
    power: row("power", "amber"),
    heat: `${row("cpuTemp", "coral")}${row("gpuTemp", "gold line", "small")}`,
    memory: `${row("left", "none")}<div class="says" data-list="ram"></div><div class="says fine" data-list="memory"></div>`,
    disk: `${row("diskWrite", "steel", "small")}${row("diskRead", "ice line", "small")}`,
  };
  /** @param {Lane} lane @param {number} index */
  const laneMarkup = ({id, title, films}, index) => `<div class="lane ${id}" style="grid-row:${index + 2}">
    <div class="name"><h3>${title}</h3><p></p><span class="top"></span><span class="base"></span></div>
    <div class="strip"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${films.map(({hue, fill, edge}, layer) => {
      const key = `lab-${id}-${layer}`;
      // The rim is the cut edge of the film, which carries more light than its face. Clipping keeps it inside the film.
      return `<g class="film ${hue}">${fill ? `<defs><linearGradient id="${key}-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0"/><stop offset="1"/></linearGradient><linearGradient id="${key}-rim" class="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0"/><stop offset="1"/></linearGradient><clipPath id="${key}-cut"><path data-shape/></clipPath></defs>
        <path data-shape fill="url(#${key}-light)"/><path class="rim" data-shape stroke="url(#${key}-rim)" clip-path="url(#${key}-cut)"/>` : ""}${edge ? `<path class="halo" data-edge/><path class="edge" data-edge/>` : ""}</g>`;
    }).join("")}</svg><em hidden></em><output hidden></output></div>
    <div class="reading">${id === "context" || id === "memory" ? `<span class="room"><i class="hatch"></i><i class="free"></i></span>` : ""}${READINGS[id]}</div></div>`;

  /** @param {string} id @param {string} name */
  const station = (id, name) => `<article class="station" data-engine="${id}">
    <div class="body"><div class="line"><h2>${name}</h2><span class="status"></span><span class="push" data-place="settings:${id}"></span></div>
      <div class="line"><span class="pick" data-place="weights:${id}"></span><span class="push" data-place="vision:${id}"></span></div>
      <div class="hints" data-place="hint:${id}"></div>${id === "crucible" ? `<div class="hints" data-place="exl3"></div>` : ""}<dl class="facts"></dl></div>
    <div class="cap"><span data-place="start:${id}"></span>${id === "halogen" ? `<span data-place="npu"></span>` : ""}</div></article>`;
  const ENGINES = [["halogen", "Halogen"], ["gufo", "Gufo"], ["crucible", "Crucible"]];

  const MARKUP = `<div class="lab">
    <div class="ribbon"><h1>Strix Halo</h1><div class="says glance" data-list="glance"></div><div class="says glance swap" data-list="swap"></div>
      <div class="controls"><span class="quiet stamp">Updated <span data-place="updated"></span></span><span class="set"><span class="quiet">Range</span><span data-segments="range"></span></span>
        <label class="set"><span class="quiet">Refresh</span><span class="pick" data-place="refresh"></span></label><label class="set"><span class="quiet">Theme</span><span class="pick" data-place="themes"></span></label>
        <span data-place="details"></span><span class="logs" data-place="logs"></span></div></div>
    <div class="alerts" data-place="messages"></div>
    <div class="dock"><article class="run" hidden><div class="body">
        <div class="lamp"><svg viewBox="0 0 148 148" aria-hidden="true"><circle cx="74" cy="74" r="71"/><circle class="gone" cx="74" cy="74" r="71" pathLength="100" transform="rotate(-90 74 74)"/></svg><strong></strong><span></span></div>
        <div class="about"><h2></h2><dl class="facts pair"></dl><ul class="ticks"></ul></div><dl class="facts chosen"></dl></div>
      <div class="cap"><span data-place="stop"></span><span data-place="release"></span><span data-place="released"></span></div></article>
      <p class="rule">Run one at a time. Stop before switching.</p>${ENGINES.map(([id, name]) => station(id, name)).join("")}</div>
    <div class="table" style="--rows:${LANES.map(lane => `minmax(min-content,${lane.height}fr)`).join(" ")};--steps:${LANES.map(lane => `minmax(min-content,calc(${lane.height}px * var(--tall)))`).join(" ")}">
      <div class="plate"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path/></svg></div>${LANES.map(laneMarkup).join("")}
      <div class="hush" hidden><div class="sheets"><i class="cobalt"></i><i class="violet"></i><i class="teal"></i></div><h2></h2><p></p><div data-place="offline"></div></div>
      <div class="axis"><svg viewBox="0 0 ${W} 10" preserveAspectRatio="none" aria-hidden="true"><path/></svg></div>
      <div class="now"><time></time></div><div class="cross" hidden><i></i><time></time></div>
    </div>
    <div class="foot"><h3 class="monitoring"></h3><div class="duo"><ul class="ticks"></ul><span data-place="monitor"></span></div>
      <h3>Prompt caches</h3><div class="caches">${ENGINES.map(([id, name]) => `<div class="duo" data-cache="${id}"><div><span>${name}</span><b></b></div><span data-place="clear:${id}"></span></div>`).join("")}</div>
      <div class="log"><div class="side"><h3>Log</h3><span data-place="follow"></span></div><div class="paper" data-ok data-place="log"></div><div class="sources" data-place="tabs"></div></div></div>
  </div>`;

  const TICK = {true: "M1 6l4 4 7-9", false: "M2 1l9 9M11 1l-9 9", null: "M2 6h9"};
  /** Fill the space between two lines where both have a value. @param {Line} a @param {Line} b @param {number} min @param {number} max */
  function between(a, b, min, max) {
    /** @param {number} index @param {number|null} value */
    const point = (index, value) => `${(index * W / Math.max(1, a.length - 1)).toFixed(1)} ${(H - (Math.min(max, Math.max(min, value ?? min)) - min) / (max - min) * H).toFixed(2)}`;
    let path = "";
    for (let from = 0; from < a.length; from++) {
      if (a[from] === null || b[from] === null) continue;
      let to = from;
      while (to + 1 < a.length && a[to + 1] !== null && b[to + 1] !== null) to++;
      const steps = Array.from({length: to - from + 1}, (_, offset) => from + offset);
      path += `M${steps.map(index => point(index, a[index])).join("L")}L${steps.reverse().map(index => point(index, b[index])).join("L")}Z`;
      from = to;
    }
    return path;
  }
  /** @param {Element} el @param {string} text */
  const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  /** @param {HTMLElement} root @param {Kit} kit */
  function mount(root, kit) {
    root.innerHTML = MARKUP;
    /** @param {string} selector @param {Element} [inside] */
    const $ = (selector, inside = root) => /** @type {HTMLElement} */ (inside.querySelector(selector));
    for (const host of root.querySelectorAll("[data-place]")) kit.place(host.getAttribute("data-place") ?? "", host);
    kit.segments("range", $("[data-segments]"));
    const lab = $(".lab"), run = $(".run"), table = $(".table"), hush = $(".hush"), cross = $(".cross"), lamp = $(".lamp"), narrow = matchMedia("(max-width: 1499px)");
    const lanes = LANES.map(lane => { const el = $(`.lane.${lane.id}`); return {...lane, el, films: lane.films.map((film, index) => ({...film, el: el.querySelectorAll(".film")[index]})), hover: $("output", el), empty: $("em", el)}; });
    const rows = new Map([...root.querySelectorAll(".row")].map(el => [el.getAttribute("data-row"), el]));

    /** Short lists of leaves are rewritten only when their content changes. @type {Map<Element, string>} */
    const written = new Map();
    /** @template T @param {Element} host @param {T[]} items @param {(item: T) => Node} make */
    function list(host, items, make) {
      const key = JSON.stringify(items);
      if (written.get(host) !== key) { written.set(host, key); host.replaceChildren(...items.map(make)); }
    }
    /** Reuse elements that only move. @param {HTMLElement} host @param {number} count @param {string} tag */
    function pool(host, count, tag) {
      const found = /** @type {HTMLElement[]} */ ([...host.querySelectorAll(`:scope > ${tag}`)]);
      while (found.length < count) { const el = h(tag, ""); host.append(el); found.push(el); }
      found.forEach((el, index) => { el.hidden = index >= count; });
      return found;
    }
    /** "**12** tokens": the starred part is the value. @param {string} name @param {string[]} items */
    const says = (name, items) => list($(`[data-list="${name}"]`), items, text => h("span", "", ...text.split("**").map((part, index) => index % 2 ? h("b", "", part) : part)));
    /** @param {Element} host @param {[string, string][]} items */
    const facts = (host, items) => list(host, items, ([label, value]) => { const el = h("div", "", h("dt", "", label), h("dd", "", value)); el.title = `${label} ${value}`.trim(); return el; });
    /** @param {Element} host @param {Check[]} items */
    const ticks = (host, items) => list(host, items, ({name, ok}) => {
      const el = h("li", ok === null ? "unknown" : ok ? "" : "failed", draw("svg", {viewBox: "0 0 13 11"}, draw("path", {d: TICK[`${ok}`]})), name);
      el.title = `${name}: ${ok === null ? "unavailable" : ok ? "ok" : "failing"}`;
      return el;
    });
    /** @param {string} name @param {Shown} shown */
    function show(name, {label, note = "", text, unit, alert = ""}) {
      const el = /** @type {HTMLElement} */ (rows.get(name));
      say($("b", el), label);
      say($("small", el), note);
      say($(".value", el), text);
      say($(".of", el), unit);
      el.classList.toggle("none", text === "—");
      $(".what", el).dataset.alert = alert || "";
      // The value column is fixed, so a longer number is set smaller. A point or comma takes a third of a digit.
      const width = [...text].reduce((sum, letter) => sum + (/[.,]/.test(letter) ? .4 : 1), 0);
      el.style.setProperty("--fit", String(Math.min(1, (el.classList.contains("hero") ? 3 : 4.4) / width)));
    }
    /** @param {string} name @param {Reading} reading @param {Partial<Shown>} [more] */
    const reading = (name, {label, note, value, unit, detail}, more) => show(name, {label, note: detail || note, text: number(value), unit, ...more});

    /** @type {Model} */
    let model;
    let hovered = -1, share = 0, drawnKey = "", /** @type {Line|null} */ drawnLine = null;

    function readout() {
      cross.hidden = hovered < 0 || !model.history;
      hovered = cross.hidden ? -1 : Math.round(share * (model.times.length - 1));
      const at = hovered / Math.max(1, model.times.length - 1);
      table.style.setProperty("--x", `${at * 100}%`);
      table.classList.toggle("flip", at > .82);
      if (hovered >= 0) say($("time", cross), clock(model.times[hovered], true));
      for (const lane of lanes) {
        const text = hovered < 0 ? "" : lane.read(model, hovered);
        lane.hover.hidden = !text;
        say(lane.hover, text);
      }
    }
    const plate = $(".plate");
    table.addEventListener("pointermove", event => {
      const box = plate.getBoundingClientRect(), x = (event.clientX - box.left) / box.width;
      hovered = x >= 0 && x <= 1 && event.clientY >= box.top && event.clientY <= box.bottom ? 0 : -1;
      share = Math.min(1, Math.max(0, x));
      readout();
    });
    table.addEventListener("pointerleave", () => { hovered = -1; readout(); });

    function drawTable() {
      const span = model.end - model.start, {lines, running} = model;
      /** @param {number} time */
      const x = time => (time - model.start) / span;
      const marks = strixDraw.ticks(model, narrow.matches ? 8 : 15), gap = marks.length > 1 ? marks[1].time - marks[0].time : 60;
      $("path", plate).setAttribute("d", marks.map(mark => `M${mark.share * W} 0V${H}`).join(""));
      const minor = [];
      for (let time = Math.ceil(model.start / gap * 4) * gap / 4; time <= model.end; time += gap / 4) minor.push(`M${x(time) * W} 0V${time % gap ? 5 : 10}`);
      const axis = $(".axis");
      $("path", axis).setAttribute("d", minor.join(""));
      pool(axis, marks.length, "span").forEach((el, index) => {
        if (index < marks.length) { el.style.left = `${marks[index].share * 100}%`; say(el, clock(marks[index].time)); }
      });
      for (const lane of lanes) {
        const {unit, max, min = 0, top = max > 1 ? number(max) : ""} = lane.scale(model);
        say($("p", lane.el), unit);
        say($(".top", lane.el), lane.films.length ? top : "");
        say($(".base", lane.el), min ? String(min) : "");
        const box = {w: W, h: H, min, max};
        for (const {el, line, to, fill, edge} of lane.films) {
          const shape = !fill ? "" : to ? between(lines[line], lines[to], min, max) : strixDraw.area(lines[line], box), path = edge ? strixDraw.line(lines[line], box) : "";
          for (const target of el.querySelectorAll("[data-shape]")) target.setAttribute("d", shape);
          for (const target of el.querySelectorAll("[data-edge]")) target.setAttribute("d", path);
        }
        // An engine that does not measure something says so in its lane, instead of leaving it looking broken.
        const known = {prefill: running?.prefill, context: running?.pool, drafts: running?.acceptance}[lane.id];
        const silent = known && running?.phase === "ready" && model.history && lane.films.every(film => lines[film.line].every(value => value === null));
        lane.empty.hidden = !silent;
        if (silent) say(lane.empty, known.note.startsWith("not reported") ? `${known.label} is ${known.note}` : `${running.name} reports no history of ${known.label.replace(/^[A-Z](?=[a-z])/, letter => letter.toLowerCase())}`);
      }
      pool($(".lane.requests .strip"), model.requests.length, "i").forEach((el, index) => {
        const request = model.requests[index];
        if (!request) return;
        const from = Math.max(0, x(request.from));
        el.className = request.running ? "open" : "";
        el.style.left = `${from * 100}%`;
        el.style.width = `${(Math.min(1, x(request.to)) - from) * 100}%`;
      });
    }

    function showDecode() {
      const {running, lines, times} = model;
      if (!running) return show("decode", {label: "Decode", text: "—", unit: "t/s"});
      if (running.phase === "starting") return show("decode", {label: "Loading", note: running.usualLoad ? `usually ${duration(running.usualLoad)}` : "first time with these weights", text: running.elapsed === null ? "—" : number(Math.round(running.elapsed)), unit: "s"});
      let last = lines.decode.length - 1;
      while (last >= 0 && lines.decode[last] === null) last--;
      // Loaded and quiet: say so, with the newest speed that was really measured.
      if (running.decode.value === null && running.phase === "ready" && model.history) return show("decode", {label: "Decode", note: last < 0 ? "waiting for a request" : `last ${number(lines.decode[last])} t/s at ${clock(times[last])}`, text: "Idle", unit: ""});
      reading("decode", running.decode);
    }

    function showReadings() {
      const {running, host, npu} = model, pool = tokens(model), ram = host.ram;
      showDecode();
      /** @type {Reading} */
      const none = {label: "", note: "", value: null, unit: "", share: null, detail: ""};
      const {prefill, pool: context, hits, acceptance} = running ?? {prefill: {...none, label: "Prefill", unit: "t/s"}, pool: {...none, label: "Context", unit: "%"}, hits: {...none, label: "Cache hits", unit: "%"}, acceptance: {...none, label: "Draft acceptance share", unit: "%"}};
      reading("prefill", prefill);
      reading("pool", context, {alert: (context.share ?? 0) >= .9 && "Nearly full"});
      reading("hits", hits);
      reading("acceptance", acceptance);
      /** @param {Reading} item */
      const words = ({label, value, unit, note}) => note.startsWith("not reported") ? "" : `**${number(value)}${unit && ` ${unit}`}** ${label.replace(/^Requests /, "").replace(/^[A-Z](?=[a-z])/, letter => letter.toLowerCase())}`;
      says("queue", running && running.processing.value !== null ? [running.processing, running.deferred, running.wait, ...running.extras].map(words).filter(Boolean) : []);
      says("room", pool ? [`**${number(pool.all - pool.held)}** tokens left`] : []);
      /** @param {string} unit */
      const plain = unit => ({note: "", unit});
      show("gpu", {...plain("%"), label: "GPU busy", text: number(host.gpu)});
      show("cpu", {...plain("%"), label: "CPU busy", text: number(host.cpu)});
      show("power", {...plain("W"), label: "Power", text: number(host.power)});
      show("cpuTemp", {...plain("°C"), label: "CPU", text: round(host.cpuTemp), alert: (host.cpuTemp ?? 0) >= 90 && "Hot"});
      show("gpuTemp", {...plain("°C"), label: "GPU", text: round(host.gpuTemp), alert: (host.gpuTemp ?? 0) >= 90 && "Hot"});
      show("left", {...plain("GiB"), label: "RAM left, estimate", text: gib(host.left), alert: host.left !== null && !!ram && host.left < ram.total * .1 && "Low"});
      show("diskWrite", {...plain("MiB/s"), label: "Writes", text: host.diskWrite === null ? "—" : number(host.diskWrite / MIB)});
      show("diskRead", {...plain("MiB/s"), label: "Reads", text: host.diskRead === null ? "—" : number(host.diskRead / MIB)});
      says("users", [...(host.users.length ? ["GPU use by process", ...host.users.slice(0, 3).map(user => `${user.name} **${user.busy === null ? "—" : `${number(user.busy)}%`}**`)] : []),
        ...(npu ? [`NPU **${number(npu.busy)}%**, **${number(npu.power)} W**, **${number(npu.queued)}** queued`, npu.models.join(", ")].filter(Boolean) : [])]);
      const swap = host.swap ? [`Swap **${gib(host.swap.used)}** of ${gib(host.swap.total)} GiB`] : [];
      says("ram", ram ? [`RAM used **${gib(ram.used)}** of ${gib(ram.total)} GiB`] : ["RAM used **—**"]);
      says("memory", [...(host.gtt ? [`GTT, part of RAM **${gib(host.gtt.used)}** of ${gib(host.gtt.total)} GiB`] : []), ...(host.mapped !== null ? [`Mapped file pages **${gib(host.mapped)}** GiB`] : []), ...(narrow.matches ? swap : [])]);
      says("glance", [`GPU **${number(host.gpu)}%**\u2002**${round(host.gpuTemp)} °C**`, `CPU **${number(host.cpu)}%**\u2002**${round(host.cpuTemp)} °C**`, `Power **${number(host.power)} W**`,
        ...(ram ? [`RAM **${gib(ram.used)}** of ${gib(ram.total)} GiB`] : []), ...(npu ? [`NPU **${number(npu.busy)}%**`] : [])]);
      says("swap", swap);
      // Brackets at the now line: what is still free, and the file pages that explain the gap above RAM used.
      /** @param {string} lane @param {number|null} free @param {number} [hatched] */
      const room = (lane, free, hatched = 0) => {
        const el = $(`.lane.${lane} .room`);
        el.hidden = free === null || free < .02;
        $(".free", el).style.height = `${Math.max(0, free ?? 0) * 100}%`;
        $(".hatch", el).style.cssText = `top:${(free ?? 0) * 100}%;height:${hatched * 100}%`;
      };
      room("context", running?.pool.share === null || running?.pool.share === undefined ? null : 1 - running.pool.share);
      room("memory", ram && host.left !== null ? host.left / ram.total : null, ram && host.available !== null && host.left !== null ? (host.available - host.left) / ram.total : 0);
    }

    function showEngines() {
      const {running} = model;
      run.hidden = !running;
      lab.dataset.running = running?.id ?? "";
      lab.dataset.phase = running?.phase ?? "stopped";
      for (const engine of model.engines) {
        const el = $(`.station[data-engine="${engine.id}"]`);
        el.hidden = running?.id === engine.id;
        $(".status", el).classList.toggle("busy", engine.phase === "clearing");
        say($(".status", el), engine.phase === "clearing" ? "Clearing" : "Stopped");
        facts($(".facts", el), engine.settings);
        say($(`[data-cache="${engine.id}"] b`), engine.cache ? `${gib(engine.cache)} GiB` : "Empty");
      }
      if (!running) return;
      const {phase, elapsed, usualLoad} = running;
      say($("h2", run), running.name);
      say($("strong", lamp), phase.charAt(0).toUpperCase() + phase.slice(1));
      say($("span", lamp), phase === "starting" ? (usualLoad ? `${duration(elapsed)}\nusually ${duration(usualLoad)}` : duration(elapsed)) : phase === "ready" || phase === "releasing" ? `running ${duration(elapsed)}` : "");
      const gone = phase === "starting" && usualLoad && elapsed !== null ? Math.min(97, elapsed / usualLoad * 100) : 0;
      lamp.style.setProperty("--gone", String(gone));
      hush.style.setProperty("--gone", `${gone}%`);
      facts($(".pair", run), [["Weights", running.weights], ["Image input", running.vision]]);
      facts($(".chosen", run), running.settings);
      run.classList.toggle("many", running.settings.length > 8);
      ticks($(".ticks", run), running.checks);
    }

    function showHush() {
      const {running, history, monitoring} = model, down = ["off", "starting", "stopping"].includes(monitoring);
      hush.hidden = !!running && !down && !["starting", "stopping"].includes(running.phase);
      hush.classList.toggle("whole", !history);
      hush.classList.toggle("loading", running?.phase === "starting" || running?.phase === "stopping");
      const [title, text] = !running ? ["No engine running", `Choose weights above and press Start.${history ? " Its readings appear here." : ""}`]
        : down ? ["No history", ""] : running.phase === "stopping" ? [`${running.name} is stopping`, "You can start another engine once it has stopped."] : [`${running.name} is loading`, "Its first request appears here."];
      say($("h2", hush), title);
      say($("p", hush), text);
    }

    return (/** @type {Model} */ next) => {
      model = next;
      lab.classList.toggle("stale", model.stale);
      lab.dataset.monitoring = model.monitoring;
      showEngines();
      showReadings();
      showHush();
      // Sensors repaint more often than the history changes.
      const key = [model.end, model.start, model.running?.id, model.running?.phase, model.history, model.host.ram?.total, narrow.matches].join(), line = model.history ? model.lines.gpu : null;
      if (key !== drawnKey || line !== drawnLine) { drawnKey = key; drawnLine = line; drawTable(); }
      say($(".now time"), model.stale ? `Last reading ${clock(model.end, true)}` : model.history ? clock(model.end, true) : "Now");
      say($(".monitoring"), `Monitoring ${model.monitoring}`);
      ticks($(".foot .ticks"), model.host.checks);
      readout();
    };
  }

  strixThemes.register({id: "dark-lab", name: "Dark lab", script: "lab", mount});
  strixThemes.register({id: "light-lab", name: "Light lab", script: "lab", mount});
})();
