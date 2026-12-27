// @ts-check
// Stargate: the running engine is an open gate. The seven chevrons above the ramp each stand for one launch setting, and
// the 39 symbols on the ring are the context gauge. The gate itself is three pre-rendered pictures with one geometry
// (open, dim, closed), made by .scratch/desktop-redesign/scenes/stargate.html. What changes is drawn over them:
// lit symbols, lit chevrons, callouts and text. Ring coordinates are relative to its centre, 1440 units to a side.
(() => {
  const {polar, ring, number, gib, clock, duration, line, area, top, ticks} = strixDraw, GIB = 1024 ** 3, NONE = "—";
  const CELL = 360 / 39, SPRITE = 260, DIAL = [1, 2, 3, 6, 7, 8, 0]; // chevron positions, 40° apart, in dialling order
  /** The setting each chevron stands for, in dialling order. Any other setting is listed on the engine's card.
   * @type {Record<string, string[]>} */
  const CHEVRONS = {
    halogen: ["Context", "Active slots", "Drafting", "KV cache", "Prompt cache", "SSD cache", "Pi effort"],
    gufo: ["Context", "Sessions", "Drafting", "RAM cache", "SSD cache", "Image input", "Pi effort"],
    crucible: ["Context", "Precision", "MTP", "RAM cache", "SSD cache", "KV cleanup", "Pi effort"],
  };
  /** @type {Record<Engine["state"], string>} */
  const PHASE = {stopped: "Stopped", starting: "Starting", ready: "Ready", stopping: "Stopping", clearing: "Clearing cache", releasing: "Releasing KV"};
  /** Ring symbols after the owl: dot coordinates, pairs of joined dots, and the main dot. @type {[number[], number[], number][]} */
  const SYMBOLS = [
    [[7.5,15.2,15,2.2,15,-15.2,-7.5,-10.8,-15,2.2],[0,1,1,2,1,3,3,4],1], [[0,-17.3,15,-8.7,7.5,13,-15,0,-15,17.3],[0,1,1,2,2,3,3,4],1], [[-11.2,19.5,11.3,15.2,3.8,-6.5,11.3,-19.5],[0,1,1,2,2,3],1],
    [[-15,-2.2,0,6.5,15,6.5,-15,15.2,7.5,-15.2],[0,1,1,2,1,3,0,4],1], [[0,-17.3,-15,-17.3,-7.5,4.3,15,0,15,17.3],[0,1,1,2,2,3,3,4],1], [[-7.5,19.5,7.5,2.2,-15,-2.2,0,-19.5,15,-19.5],[0,1,1,2,1,3,3,4],1],
    [[15,8.7,0,17.3,-7.5,4.3,-15,-17.3],[0,1,1,2,2,3],1], [[0,17.3,0,-8.7,15,-8.7,-15,-17.3,-15,17.3],[0,1,1,2,1,3,0,4],1], [[-3.7,-10.8,-11.2,2.2,11.3,6.5,11.3,-19.5,3.8,19.5],[0,1,1,2,2,3,3,0,2,4],2],
    [[0,-2.2,-7.5,10.8,15,15.2,-15,-2.2,-7.5,-15.2],[0,1,1,2,1,3,0,4],1], [[-7.5,-17.3,15,-13,7.5,8.7,-15,-4.3,-7.5,17.3],[0,1,1,2,2,3,3,0,2,4],2], [[-3.7,15.2,-11.2,2.2,3.8,2.2,-11.2,-15.2,11.3,-10.8],[0,1,1,2,1,3,2,4],1],
    [[-7.5,15.2,-15,-6.5,0,-15.2,15,-6.5],[0,1,1,2,2,3],1], [[7.5,15.2,-7.5,-2.2,15,-6.5,-15,-15.2,0,-15.2],[0,1,1,2,2,0,1,3,3,4],1], [[-3.7,-4.3,11.3,-4.3,3.8,-17.3,11.3,13,-11.2,17.3],[0,1,1,2,1,3,0,4],1],
    [[-11.2,10.8,-11.2,-6.5,3.8,2.2,3.8,19.5,11.3,-19.5],[0,1,1,2,2,0,0,3,1,4],0], [[7.5,-15.2,-7.5,-6.5,-15,-19.5,15,6.5,7.5,19.5],[0,1,1,2,2,0,0,3,3,4],0], [[-15,-8.7,0,-8.7,15,-17.3,15,0,-7.5,4.3,0,17.3],[0,1,1,2,2,3,3,4,4,5],1],
    [[15,-17.3,0,0,0,17.3,-15,0,15,8.7],[0,1,1,2,1,3,2,4],1], [[-3.7,-17.3,3.8,-4.3,-11.2,13,11.3,17.3,11.3,-17.3],[0,1,1,2,1,3,0,4],1], [[11.3,0,11.3,17.3,-11.2,13,-11.2,-13,11.3,-17.3],[0,1,1,2,2,0,2,3,3,4],2],
    [[-7.5,-15.2,-15,6.5,7.5,19.5,7.5,-6.5,15,-19.5],[0,1,1,2,2,3,3,4],1], [[-15,8.7,0,-8.7,-15,-17.3,15,-8.7,15,17.3],[0,1,1,2,2,0,1,3,3,4],1], [[11.3,-10.8,-3.7,-19.5,-3.7,6.5,3.8,19.5,-11.2,19.5],[0,1,1,2,2,3,3,4],1],
    [[-7.5,13,15,17.3,7.5,-4.3,-15,-17.3,-15,0],[0,1,1,2,2,0,2,3,3,4],2], [[-15,-19.5,-15,-2.2,0,-2.2,15,6.5,7.5,19.5,-7.5,19.5],[0,1,1,2,2,3,3,4,4,5],1], [[-15,-15.2,0,-15.2,15,-15.2,15,10.8,-7.5,15.2],[0,1,1,2,2,3,3,4],1],
    [[0,6.5,7.5,-15.2,-15,-19.5,-15,6.5,-7.5,19.5,15,6.5],[0,1,1,2,2,3,3,4,4,5],1], [[-15,-19.5,-7.5,-6.5,15,-19.5,-7.5,19.5,7.5,10.8],[0,1,1,2,1,3,3,4],1], [[-7.5,19.5,-15,6.5,0,6.5,-7.5,-6.5,7.5,-6.5,15,-19.5],[0,1,1,2,2,3,3,4,4,5],1],
    [[-3.7,4.3,11.3,4.3,3.8,-17.3,3.8,17.3,-11.2,-17.3],[0,1,1,2,1,3,2,4],1], [[-7.5,2.2,15,6.5,7.5,19.5,-15,15.2,0,-19.5],[0,1,1,2,2,3,3,0,0,4],0], [[15,0,7.5,13,-7.5,-4.3,15,-17.3,-15,17.3],[0,1,1,2,2,0,0,3,1,4],0],
    [[15,15.2,0,-2.2,7.5,-15.2,-7.5,-15.2,-15,-2.2],[0,1,1,2,2,3,3,4],1], [[0,0,-15,-8.7,-15,17.3,15,0,0,-17.3],[0,1,1,2,2,0,0,3,1,4],0], [[-3.7,19.5,-3.7,-6.5,11.3,2.2,-11.2,-19.5,3.8,-19.5],[0,1,1,2,1,3,3,4],1],
    [[-7.5,2.2,-7.5,-15.2,7.5,-6.5,15,6.5,0,15.2,-15,15.2],[0,1,1,2,2,3,3,4,4,5],1], [[0,17.3,7.5,-4.3,-15,-8.7,-15,17.3,15,-17.3],[0,1,1,2,2,3,3,0,1,4],1],
  ];
  const OWL = {dots: [-20.5, -20, 20.5, -20, -6.5, -9.5, 6.5, -9.5, 0, 13.5, -11.4, 2.5, 11.4, 2.5], lines: [0, 2, 2, 4, 4, 3, 3, 1], sizes: [2.9, 2.9, 2.2, 2.2, 2.9, 2.9, 2.9], eyes: [[-11.4, 2.5], [11.4, 2.5]]};

  /** Path data for one symbol, placed through a function from its own coordinates.
   * @param {{dots: number[], lines: number[], sizes: number[], eyes?: number[][]}} mark @param {(x: number, y: number) => [number, number]} place @param {number} scale */
  function trace({dots, lines, sizes, eyes = []}, place, scale) {
    /** @param {[number, number]} centre @param {number} r */
    const round = ([x, y], r) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    /** @param {number} index */
    const dot = index => place(dots[2 * index], dots[2 * index + 1]);
    return {
      lines: Array.from({length: lines.length / 2}, (_, i) => `M${dot(lines[2 * i]).join(" ")}L${dot(lines[2 * i + 1]).join(" ")}`).join("") + eyes.map(([x, y]) => round(place(x, y), 7.8 * scale)).join(""),
      dots: sizes.map((size, i) => round(dot(i), size * scale)).join(""),
    };
  }
  const MARKS = [OWL, ...SYMBOLS.map(([dots, lines, main]) => ({dots, lines, sizes: Array.from({length: dots.length / 2}, (_, i) => i === main ? 4 : 2.8)}))];

  const owl = trace(OWL, (x, y) => [x, y], 1);
  const OWL_ICON = `<svg class="sg-owl" viewBox="-24 -23.5 48 42" aria-hidden="true"><path d="${owl.lines}"/><path d="${owl.dots}"/></svg>`;
  const CHEVRON_ICON = `<svg class="sg-mark" viewBox="0 0 34 30" aria-hidden="true"><path d="M5 3h24l4 4v7l-6 5H7L1 14V7z"/><path d="M3 1h6.5L17 17.5 24.5 1H31L19.8 29h-5.6z"/><path d="M10.8 1h12.4L18 12.5h-2z"/></svg>`;
  const CARET = `<svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1l5 5.5L11 1"/></svg>`;
  /** @param {string} name */
  const slot = name => `<span data-slot="${name}"></span>`;
  /** @param {string} name */
  const pick = name => `<span class="sg-pick sg-cut" data-slot="${name}">${CARET}</span>`;

  /** @param {string} id @param {string} name */
  const engineCard = (id, name) => `<article class="sg-engine" data-engine="${id}">${CHEVRON_ICON}<header><h3>${name}</h3><p class="sg-state"></p></header>
    <div class="sg-running"><dl class="sg-facts"><dt>Weights</dt><dd data-f="weights"></dd><dt>Image input</dt><dd data-f="vision"></dd><dt data-f="since"></dt><dd data-f="time"></dd><dt>Checks</dt><dd><ul class="sg-checks"></ul></dd></dl><div class="sg-more"><dl class="sg-summary" data-f="more"></dl>${id === "crucible" ? slot("release") + slot("released") : ""}</div></div>
    <div class="sg-launch"><div class="sg-load">${pick(`weights:${id}`)}${slot(`vision:${id}`)}</div>${slot(`hint:${id}`)}<dl class="sg-summary" data-f="plan"></dl>
      <div class="sg-actions">${slot(`settings:${id}`)}${id === "halogen" ? slot("npu") : ""}${slot(`start:${id}`)}</div>${id === "crucible" ? slot("exl3") : ""}</div></article>`;
  /** @param {string} name @param {string} label @param {string} [kind] */
  const row = (name, label, kind = "") => `<div class="sg-row ${kind}" data-r="${name}"><dt><span>${label}</span><small></small></dt><div class="sg-meter"><i></i></div><dd><b></b> <small></small></dd></div>`;
  const MARKUP = `<div class="sg" data-gate="closed">
    <div class="sg-stage">
      <img class="sg-art" data-art="closed" alt=""><img class="sg-art" data-art="dim" alt=""><img class="sg-art" data-art="open" alt="">
      <svg class="sg-ring" viewBox="-720 -636 1440 1440" aria-hidden="true"><defs><radialGradient id="sg-back" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="442"><stop offset=".87" stop-color="#2E93CC" stop-opacity=".62"/><stop offset="1" stop-color="#1B6A9E" stop-opacity=".42"/></radialGradient></defs></svg>
      <section class="sg-pool" aria-label="Engine" data-ok><h2></h2><p class="sg-figure"><span></span><small></small></p><p class="sg-unit"></p><p class="sg-note"></p></section>
      <dl class="sg-calls">${DIAL.map(at => `<div data-at="${at}"><dt></dt><dd></dd></div>`).join("")}<div class="sg-share"><dt></dt><dd><span></span> <small></small></dd></div></dl>
      <section class="sg-now"><h2></h2><p class="sg-state"></p><p class="sg-weights"></p>${slot("stop")}</section>
    </div>
    <header class="sg-head"><div class="sg-brand">${OWL_ICON}<h1>Strix Halo</h1><p class="sg-updated"><span>Updated</span> ${slot("updated")}</p></div>
      <div class="sg-tools"><div class="sg-choice" data-slot="range"><span>Range</span></div><label>Refresh ${pick("refresh")}</label><label>Theme ${pick("themes")}</label><span class="sg-buttons">${slot("details")}${slot("logs")}</span></div></header>
    <div class="sg-messages" data-slot="messages"></div>
    <div class="sg-left"><section class="sg-panel sg-engines sg-cut"><header><h2>Engines</h2><p>Run one at a time. Stop before switching.</p></header><div class="sg-cards">${config.engines.map(engine => engineCard(engine.job, engine.name)).join("")}</div></section>
      <section class="sg-panel sg-upkeep sg-cut"><div class="sg-monitor"><h2>Monitoring <b></b></h2>${slot("monitor")}<ul class="sg-checks"></ul>${slot("offline")}</div>
        <div class="sg-caches"><h2>Prompt caches</h2>${config.engines.map(engine => `<div data-cache="${engine.job}"><span>${engine.name}</span><b></b><small></small>${slot(`clear:${engine.job}`)}</div>`).join("")}</div></section></div>
    <div class="sg-right"><section class="sg-panel sg-reads sg-cut" aria-label="Engine readings"><dl>
        <div class="sg-lead"><dt></dt><span></span><dd><b data-ok></b><small></small></dd></div>${row("second", "", "sg-plain")}${row("hits", "", "sg-wide")}${row("acceptance", "", "sg-wide")}
        <div class="sg-counts">${"<div><dt></dt><dd><b></b><small></small></dd></div>".repeat(4)}</div></dl></section>
      <section class="sg-panel sg-host sg-cut"><h2>Host</h2><dl>
        <div class="sg-gauges"><p class="sg-axis" aria-hidden="true"><span>0</span><span>50</span><span>100</span></p>${row("gpu", "GPU busy")}${row("cpu", "CPU busy", "sg-second")}${row("gpuTemp", "GPU temperature")}${row("cpuTemp", "CPU temperature", "sg-second")}${row("power", "Power", "sg-power")}</div>
        <div class="sg-memory"><div class="sg-left-over"><dt>RAM left, estimate</dt><small></small><dd><b></b> <small></small></dd></div>
          <div class="sg-bar"><i class="used"></i><i class="gtt"></i><i class="mapped"></i><i class="free"></i></div>
          <div class="sg-legend">${[["used", "RAM used"], ["gtt", "GTT, part of RAM"], ["mapped", "Mapped file pages"]].map(([name, label]) => `<div data-m="${name}"><dt>${label}</dt><dd><b></b> <small></small></dd></div>`).join("")}</div>${row("swap", "Swap used", "sg-second")}</div>
        <div class="sg-users"><div class="sg-npu">${row("npu", "NPU busy")}<p></p></div><h3>GPU use by process</h3>${row("user0", "")}${row("user1", "")}${row("user2", "")}${row("user3", "")}</div></dl></section></div>
    <section class="sg-panel sg-strips sg-speed sg-cut"></section><section class="sg-panel sg-strips sg-pages sg-cut"></section><section class="sg-panel sg-strips sg-machine sg-cut"></section>
    <section class="sg-panel sg-log sg-cut" aria-label="Log"><header>${slot("tabs")}${slot("follow")}</header><span data-slot="log" data-ok></span><p class="sg-nolog">No log open. Choose a source above.</p></section></div>`;

  strixThemes.register({id: "stargate", name: "Stargate", script: "stargate", mount(root, kit) {
    root.innerHTML = MARKUP;
    /** @param {string} selector @param {ParentNode} [within] @returns {HTMLElement} */
    const $ = (selector, within = root) => {
      const found = /** @type {HTMLElement|null} */ (within.querySelector(selector));
      if (!found) throw new Error(`Stargate has no ${selector}`);
      return found;
    };
    /** @param {string} selector @param {ParentNode} [within] @returns {HTMLElement[]} */
    const all = (selector, within = root) => [...within.querySelectorAll(selector)].map(el => /** @type {HTMLElement} */ (el));
    /** @param {Element} el @param {string} text */
    const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    /** Weights names are long; let them wrap between their parts, not inside a file name. @param {HTMLElement} el @param {string} text */
    const putName = (el, text) => {
      if (el.dataset.shown === text) return;
      el.dataset.shown = text;
      el.replaceChildren(...text.split(" · ").flatMap((part, i, parts) => [h("span", "sg-part", i < parts.length - 1 ? `${part} ·` : part), " "]));
    };
    for (const host of all("[data-slot]")) {
      const name = host.dataset.slot ?? "";
      if (name === "range") kit.segments("range", host); else kit.place(name, host);
    }
    // The log was scrolled to its end in a fallback font. Its lines wrap elsewhere once the real one arrives.
    void Promise.all([400, 500, 600, 700].map(weight => document.fonts.load(`${weight} 15px "Chakra Petch"`))).then(() => { const log = byId("log"); if (root.contains(log)) log.scrollTop = log.scrollHeight; });
    const page = $(".sg"), svg = strixDraw.svg;

    // --- Gate -------------------------------------------------------------------------------------------------
    const overlay = $(".sg-ring");
    // A blurred glow would be a live filter; three widths of the same stroke look alike and cost nothing.
    const symbols = MARKS.map((mark, i) => {
      const scale = i ? .98 : 1.06, angle = i * CELL, turn = angle * Math.PI / 180;
      const {lines, dots} = trace(mark, (x, y) => { const [px, py] = polar(0, 0, 414 - y * scale, angle); return [Number((px + x * scale * Math.cos(turn)).toFixed(1)), Number((py + x * scale * Math.sin(turn)).toFixed(1))]; }, scale);
      return svg("g", {class: "sg-symbol"}, svg("path", {d: ring(0, 0, 387, 441, angle - CELL / 2 + .4, angle + CELL / 2 - .4), fill: "url(#sg-back)"}),
        ...[[9, .12], [6, .22], [4, .4]].map(([width, opacity]) => svg("path", {d: lines + dots, fill: "none", stroke: "#5CC8FF", "stroke-width": width, "stroke-opacity": opacity, "stroke-linecap": "round"})),
        svg("path", {d: lines, fill: "none", stroke: "#A9E4FF", "stroke-width": 2}), svg("path", {d: dots, fill: "#E6F9FF"}));
    });
    const lamps = DIAL.map((at, i) => {
      const [x, y] = polar(0, 0, 500, at * 40);
      return svg("g", {class: "sg-lamp"}, svg("svg", {x: x - SPRITE / 2, y: y - SPRITE / 2, width: SPRITE, height: SPRITE, viewBox: `${i * SPRITE} 0 ${SPRITE} ${SPRITE}`},
        svg("image", {href: kit.asset("stargate/chevrons.webp"), width: DIAL.length * SPRITE, height: SPRITE})));
    });
    const leaders = DIAL.map(at => {
      const [x, y] = polar(0, 0, 556, at * 40);
      return svg("path", {class: "sg-leader", d: at ? `M${x} ${y}H${x > 0 ? 570 : -570}` : "M0 -554V-564M-30 -564h60"});
    });
    const shareLeader = svg("path", {class: "sg-leader sg-share-leader"}), shareShade = svg("path", {class: "sg-leader sg-share-shade"});
    overlay.append(...symbols, ...lamps, ...leaders, shareShade, shareLeader);
    const calls = all(".sg-calls [data-at]"), shareCall = $(".sg-share");
    calls.forEach((call, i) => { if (DIAL[i]) placeCall(call, polar(0, 0, 556, DIAL[i] * 40)); });
    /** @param {HTMLElement} call @param {[number, number]} at */
    function placeCall(call, [x, y]) {
      call.dataset.side = x > 0 ? "right" : "left";
      call.style.top = `${(636 + y) / 14.4}%`;
    }
    let labelled = NaN;
    /** Label the context gauge near the end of its lit arc, in the nearest gap between two chevrons. @param {number} end */
    function labelShare(end) {
      if (end === labelled) return;
      labelled = end;
      const gaps = [[20, -540, -515], [60, -318, -205], [100, 12, 165], [140, 386, 394], [220, 386, 394], [260, 12, 165], [300, -318, -205]];
      const [middle, low, high] = gaps.reduce((best, gap) => Math.abs(gap[0] - end) < Math.abs(best[0] - end) ? gap : best);
      const angle = Math.min(middle + 9, Math.max(middle - 9, end)), [x, y] = polar(0, 0, 446, angle), [u, v] = polar(0, 0, 527, angle), side = u > 0 ? 1 : -1;
      const level = Math.min(high, Math.max(low, v)), path = `M${x} ${y}L${u} ${v}${level === v ? "" : `L${u + side * Math.abs(level - v)} ${level}`}`;
      shareLeader.setAttribute("d", `${path}H${side * 570}`);
      shareShade.setAttribute("d", `M${x} ${y}L${u} ${v}`);
      placeCall(shareCall, [u, level]);
    }
    /** @type {"open"|"dim"|"closed"|undefined} */
    let gate;
    /** Show another picture only once it is decoded, so the gate never blinks. @param {"open"|"dim"|"closed"} next */
    async function turn(next) {
      if (gate === next) return;
      gate = next;
      const art = /** @type {HTMLImageElement} */ ($(`[data-art="${next}"]`));
      if (!art.src) art.src = kit.asset(`stargate/${next}.webp`);
      await art.decode().catch(() => {});
      if (gate === next) page.dataset.gate = next;
    }

    /** Split the settings into the seven on the chevrons and the rest. A missing one gives its chevron to another setting.
     * @param {Running} running @returns {[([string, string]|undefined)[], [string, string][]]} */
    function assign(running) {
      const left = [...running.settings], wanted = CHEVRONS[running.id] ?? [];
      if (wanted.includes("Image input")) left.push(["Image input", running.vision]);
      /** @param {number} index */
      const take = index => index < 0 ? undefined : left.splice(index, 1)[0];
      const chosen = DIAL.map((_, i) => take(left.findIndex(([name]) => name === wanted[i])));
      return [chosen.map(found => found ?? take(left.length - 1)), left];
    }

    const pool = {title: $(".sg-pool h2"), figure: $(".sg-figure"), big: $(".sg-figure span"), small: $(".sg-figure small"), unit: $(".sg-unit"), note: $(".sg-note")};
    /** What the middle of the gate says: title, figure, unit beside it, unit below it, note. @param {Model} model @param {boolean} busy @returns {string[]} */
    function says({running, monitoring, stale}, busy) {
      if (monitoring === "unknown") return ["Status unknown", "", "", "", "The engine controls do not answer."];
      if (!running) return ["No engine running", "", "", "", "Start one to open the gate."];
      const {phase, elapsed, usualLoad, decode, processing} = running;
      if (phase === "starting") return ["Loading", elapsed === null ? NONE : String(Math.floor(elapsed)), elapsed === null ? "" : "s", "", usualLoad === null ? "First load, no usual time yet" : `of a usual ${duration(usualLoad)}`];
      if (phase === "stopping") return ["Stopping", "", "", "", `${running.name} is closing down.`];
      if (decode.value !== null) return [decode.label, number(decode.value), "", decode.unit, stale ? "Last known, not current" : decode.note];
      if (monitoring === "off") return ["", "Ready", "", "", "Monitoring is off, so speeds are not measured."];
      if (processing.value === null) return ["", "Ready", "", "", "Waiting for the first readings."];
      return busy ? ["", "Working", "", "", "Decode appears with the first tokens."] : ["", "Idle", "", "", "Decode appears with the next request."];
    }

    const now = $(".sg-now"), nowState = $(".sg-state", now);
    /** @param {Model} model */
    function drawGate(model) {
      const {running} = model, phase = running?.phase, up = phase === "ready" || phase === "releasing";
      // Requests follow each other within seconds while an agent works; the pool should not blink between them.
      const last = model.requests.at(-1), busy = up && !!(running?.processing.value || last && model.end - last.to < 20);
      void turn(!up ? "closed" : busy && model.history && !model.stale ? "open" : "dim");
      const [title, figure, small, unit, note] = says(model, busy);
      put(pool.title, title); put(pool.big, figure); put(pool.small, small); put(pool.unit, unit); put(pool.note, note);
      page.dataset.says = !figure ? "words" : /^[A-Z]/.test(figure) ? "word" : figure.length > 3 ? "long" : "figure";

      const [chosen, rest] = running ? assign(running) : [[], []], count = chosen.filter(Boolean).length;
      // While loading, chevrons lock at the pace of a usual load and the last one waits until the engine is ready.
      const locked = up ? count : running && phase === "starting" ? Math.min(count - 1, Math.floor((running.elapsed ?? 0) / (running.usualLoad ?? 60) * count)) : 0;
      DIAL.forEach((_, i) => {
        const found = chosen[i], lit = !!found && i < locked;
        lamps[i].classList.toggle("on", lit); leaders[i].classList.toggle("on", lit); calls[i].classList.toggle("on", lit);
        leaders[i].classList.toggle("gone", !found); calls[i].classList.toggle("gone", !found);
        put(calls[i].children[0], found?.[0] ?? ""); put(calls[i].children[1], found?.[1] ?? "");
      });

      const reading = up ? running?.pool : undefined, share = reading?.share ?? null;
      const filled = share === null ? 0 : Math.min(39, share > 0 ? Math.max(1, Math.round(share * 39)) : 0);
      symbols.forEach((symbol, i) => symbol.classList.toggle("on", i < filled));
      const shown = !!reading && reading.value !== null;
      for (const el of [shareCall, shareLeader, shareShade]) { el.classList.toggle("gone", !shown); el.classList.toggle("plain", share === null); }
      if (shown) {
        labelShare(share === null ? 140 : Math.max(0, filled - .5) * CELL);
        const [name, value] = shareCall.children;
        put(name, reading.label); put(value.children[0], number(reading.value)); put(value.children[1], reading.unit);
      }

      now.hidden = !running;
      put(now.children[0], running?.name ?? ""); put(nowState, running ? PHASE[running.phase] : ""); putName($(".sg-weights", now), running?.weights ?? "");
      now.dataset.phase = phase ?? "";
      return rest;
    }

    // --- Panels -----------------------------------------------------------------------------------------------
    /** @param {HTMLElement} list @param {Check[]} checks */
    function drawChecks(list, checks) {
      while (list.children.length > checks.length) list.lastChild?.remove();
      checks.forEach(({name, ok}, i) => {
        const item = list.children[i] ?? list.appendChild(document.createElement("li"));
        put(item, ok === false ? `${name} failing` : name);
        item.className = ok === null ? "unknown" : ok ? "ok" : "bad";
        item.setAttribute("aria-label", `${name}: ${ok === null ? "unavailable" : ok ? "ok" : "failing"}`);
      });
    }
    /** @param {HTMLElement} list @param {[string, string][]} settings */
    function drawSettings(list, settings) {
      const text = JSON.stringify(settings);
      if (list.dataset.shown === text) return;
      list.dataset.shown = text;
      list.replaceChildren(...settings.map(([name, value]) => h("div", "", name && h("dt", "", name), h("dd", "", value))));
    }
    const cards = all(".sg-engine").map(card => ({card, id: card.dataset.engine ?? "", state: $(".sg-state", card), checks: $(".sg-checks", card), plan: $("[data-f=plan]", card), more: $("[data-f=more]", card),
      weights: $("[data-f=weights]", card), vision: $("[data-f=vision]", card), since: $("[data-f=since]", card), time: $("[data-f=time]", card)}));
    /** @param {Model} model @param {[string, string][]} rest */
    function drawEngines({running, engines, monitoring}, rest) {
      for (const {card, id, state, checks, plan, more, weights, vision, since, time} of cards) {
        const choice = engines.find(item => item.id === id), mine = running?.id === id ? running : null, phase = mine?.phase ?? choice?.phase ?? "stopped";
        card.classList.toggle("on", !!mine);
        card.dataset.phase = phase;
        put(state, monitoring === "unknown" ? "Unknown" : PHASE[phase]);
        drawSettings(plan, choice?.settings ?? []);
        if (!mine) continue;
        putName(weights, mine.weights); put(vision, mine.vision); put(since, phase === "starting" ? "Loading" : "Running"); put(time, duration(mine.elapsed));
        drawChecks(checks, mine.checks);
        drawSettings(more, rest);
      }
    }
    const caches = all("[data-cache]").map(el => ({el, id: el.dataset.cache, size: $("b", el), note: $("small", el)}));
    const watched = $(".sg-monitor h2 b"), hostChecks = $(".sg-monitor .sg-checks"), updated = $(".sg-updated");
    /** @param {Model} model */
    function drawUpkeep({monitoring, stale, host, engines}) {
      put(watched, monitoring);
      page.dataset.monitoring = monitoring;
      page.classList.toggle("stale", stale);
      drawChecks(hostChecks, host.checks);
      for (const {el, id, size, note} of caches) {
        const choice = engines.find(item => item.id === id), bytes = choice?.cache ?? 0;
        put(size, monitoring === "unknown" ? NONE : format(bytes, "bytes").join(" "));
        put(note, choice?.phase === "clearing" ? "clearing" : choice && choice.phase !== "stopped" ? "in use" : bytes || monitoring === "unknown" ? "" : "empty");
        el.classList.toggle("empty", !bytes);
      }
      updated.hidden = !byId("updated").textContent;
      put(updated.children[0], stale ? "Last readings" : "Updated");
    }

    const rows = Object.fromEntries(all("[data-r]").map(el => [el.dataset.r, {el, label: $("dt span", el), note: $("dt small", el), bar: $(".sg-meter i", el), value: $("dd b", el), unit: $("dd small", el)}]));
    /** @param {string} name @param {{label?: string, note?: string, value: string, unit?: string, share?: number|null, high?: boolean}} shown share null: no bar. */
    function setRow(name, {label, note, value, unit = "", share = null, high = false}) {
      const target = rows[name];
      if (label !== undefined) put(target.label, label);
      if (note !== undefined) put(target.note, note);
      put(target.value, value); put(target.unit, value === NONE ? "" : unit);
      target.bar.style.width = `${Math.min(1, Math.max(0, share ?? 0)) * 100}%`;
      target.el.classList.toggle("bare", share === null); target.el.classList.toggle("none", value === NONE); target.el.classList.toggle("high", high);
    }
    const lead = $(".sg-lead"), counts = all(".sg-counts > div");
    /** @param {Running|null} running */
    function drawReads(running) {
      // Crucible does not measure prefill, so its page count leads instead.
      const swap = running?.id === "crucible", first = swap ? running.pool : running?.prefill, second = swap ? running.prefill : running?.pool;
      const [name, note, value] = lead.children;
      put(name, first?.label ?? "Prefill"); put(note, !running ? "no engine running" : [first?.note, first?.detail].filter(Boolean).join(", "));
      put(value.children[0], number(first?.value)); put(value.children[1], first?.value == null ? "" : first.unit);
      lead.classList.toggle("none", first?.value == null);
      setRow("second", {label: second?.label ?? "Context pool", note: "", value: number(second?.value), unit: second?.unit});
      put(rows.second.note, second?.detail || second?.note || "");
      for (const [key, fallback] of /** @type {["hits"|"acceptance", string][]} */ ([["hits", "Cache request hit share"], ["acceptance", "Draft acceptance share"]])) {
        const reading = running?.[key];
        setRow(key, {label: reading?.label ?? fallback, note: reading?.note ?? "", value: number(reading?.value), unit: reading?.unit, share: !reading || reading.unit === "%" ? reading?.share ?? 0 : null});
      }
      const list = running ? [running.processing, running.deferred, running.wait, ...running.extras] : [];
      counts.forEach((cell, i) => {
        const reading = list[i] ?? (running || i > 2 ? undefined : {label: ["Requests processing", "Requests deferred", "Longest queue wait"][i], value: null, unit: "", note: ""});
        cell.hidden = !reading;
        if (!reading) return;
        const [label, value] = cell.children;
        put(label, reading.label); put(value.children[0], number(reading.value)); put(value.children[1], reading.value === null ? (reading.note.startsWith("not") ? "not reported" : "") : reading.unit);
        cell.classList.toggle("none", reading.value === null);
      });
    }

    const memory = $(".sg-memory"), bars = Object.fromEntries(all(".sg-bar i").map(el => [el.className, el])), legend = Object.fromEntries(all("[data-m]").map(el => [el.dataset.m, el]));
    const leftOver = $(".sg-left-over"), npu = $(".sg-npu"), users = $(".sg-users h3");
    /** @param {Model} model */
    function drawHost({host, npu: unit, lines}) {
      const {gpu, cpu, gpuTemp, cpuTemp, power, ram, gtt, swap, left} = host, most = top([...lines.power, power], 120);
      setRow("gpu", {value: number(gpu), unit: "%", share: (gpu ?? 0) / 100}); setRow("cpu", {value: number(cpu), unit: "%", share: (cpu ?? 0) / 100});
      setRow("gpuTemp", {value: number(gpuTemp), unit: "°C", share: (gpuTemp ?? 0) / 100, note: (gpuTemp ?? 0) >= 85 ? "hot" : "", high: (gpuTemp ?? 0) >= 85});
      setRow("cpuTemp", {value: number(cpuTemp), unit: "°C", share: (cpuTemp ?? 0) / 100, note: (cpuTemp ?? 0) >= 85 ? "hot" : "", high: (cpuTemp ?? 0) >= 85});
      setRow("power", {value: number(power), unit: "W", share: (power ?? 0) / most});
      rows.power.bar.parentElement?.setAttribute("data-top", `${most} W`);

      const total = ram?.total ?? 0, low = left !== null && total > 0 && left / total < .08;
      // Mapped pages matter only where they hide pinned weights from the estimate: with Halogen.
      const mapped = ram && left !== null && host.available !== null && left < host.available ? host.available - left : 0;
      memory.classList.toggle("high", low); memory.classList.toggle("unknown", left === null);
      put(leftOver.children[1], low ? "nearly full" : ""); put(leftOver.children[2].children[0], gib(left)); put(leftOver.children[2].children[1], left === null ? "" : "GiB");
      /** @param {string} name @param {number} from @param {number} size */
      const part = (name, from, size) => { bars[name].style.left = `${total ? 100 * from / total : 0}%`; bars[name].style.width = `${total ? 100 * Math.max(0, size) / total : 0}%`; };
      part("used", 0, ram?.used ?? 0); part("gtt", 0, Math.min(gtt?.used ?? 0, ram?.used ?? 0)); part("mapped", ram?.used ?? 0, mapped); part("free", total - (left ?? 0), left ?? 0);
      /** @param {string} name @param {string} value @param {string} note */
      const say = (name, value, note) => { const cell = legend[name].children[1]; put(cell.children[0], value); put(cell.children[1], note); };
      say("used", gib(ram?.used), ram ? `of ${gib(ram.total)} GiB` : ""); say("gtt", gib(gtt?.used), gtt ? `of ${gib(gtt.total)} GiB` : ""); say("mapped", gib(mapped), "GiB");
      legend.mapped.hidden = !mapped;
      setRow("swap", {value: gib(swap?.used), unit: swap ? `of ${gib(swap.total)} GiB` : "", share: swap ? swap.used / swap.total : 0});

      npu.hidden = !unit;
      if (unit) {
        setRow("npu", {value: number(unit.busy), unit: "%", share: (unit.busy ?? 0) / 100});
        put(npu.children[1], [unit.power === null ? "" : `${number(unit.power)} W`, unit.queued === null ? "" : `${unit.queued} queued`, unit.models.join(", ")].filter(Boolean).join(" · "));
      }
      put(users, host.users.length ? "GPU use by process" : "GPU use by process: no data");
      for (let i = 0; i < 4; i++) {
        const user = host.users[i], target = rows[`user${i}`];
        target.el.hidden = !user;
        if (user) setRow(`user${i}`, {label: user.name, note: user.memory === null ? "" : `${number(user.memory / GIB)} GiB`, value: number(user.busy), unit: "%", share: (user.busy ?? 0) / 100});
      }
    }

    // --- History ----------------------------------------------------------------------------------------------
    /** @typedef {{values: Line, now: string, kind: "area"|"line"|"second"|"dashed", name?: string}} Trace */
    /** @typedef {{title: string, unit: string, min?: number, max: number, traces: Trace[], empty?: string}} Chart */
    const W = 1000, H = 100;
    /** Charts stacked over one time axis. @param {string} selector @param {number} count */
    function strips(selector, count) {
      const box = $(selector);
      const charts = Array.from({length: count}, () => {
        const title = h("h3", ""), values = h("p", ""), high = h("span", "sg-max"), low = h("span", "sg-min"), empty = h("span", "sg-empty"), grid = svg("path", {class: "sg-grid"});
        const paths = [0, 1].map(() => ({fill: svg("path"), line: svg("path"), dot: h("i", "")}));
        const plot = svg("svg", {viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true"}, grid, ...paths.flatMap(path => [path.fill, path.line]));
        return {el: h("div", "sg-chart", h("header", "", title, values), h("div", "sg-plot", high, low, plot, empty, ...paths.map(path => path.dot))), title, values, high, low, empty, grid, paths};
      });
      const axis = h("div", "sg-times", ...Array.from({length: 8}, () => h("span", "")));
      box.append(...charts.map(chart => chart.el), axis);
      /** @param {Model} model @param {Chart[]} list @param {boolean} redraw */
      return (model, list, redraw) => {
        list.forEach(({title, unit, min = 0, max, traces, empty = "No readings yet"}, i) => {
          const chart = charts[i], signature = traces.map(trace => `${trace.kind} ${trace.name}`).join();
          put(chart.title, title);
          if (chart.values.dataset.shown !== signature) {
            chart.values.dataset.shown = signature;
            chart.values.replaceChildren(...traces.map(trace => h("span", trace.kind, trace.name && h("small", "", trace.name), h("b", ""))), h("small", "", ""));
          }
          traces.forEach((trace, k) => put($("b", chart.values.children[k]), trace.now));
          put(/** @type {Element} */ (chart.values.lastElementChild), traces.some(trace => trace.now !== NONE) ? unit : "");
          if (!redraw) return;
          put(chart.high, Number.isInteger(max) ? max.toLocaleString("en-US") : max.toFixed(1)); put(chart.low, String(min));
          const blank = traces.every(trace => trace.values.every(value => value === null));
          put(chart.empty, blank ? model.monitoring === "off" ? "Monitoring is off" : model.monitoring === "unknown" ? "No connection" : empty : "");
          chart.paths.forEach(({fill, line: stroke, dot}, k) => {
            const trace = traces[k], frame = {w: W, h: H, min, max}, last = trace?.values.at(-1) ?? null;
            fill.setAttribute("d", trace?.kind === "area" ? area(trace.values, frame) : trace?.kind === "line" && min === 0 ? area(trace.values, frame) : "");
            fill.setAttribute("class", trace?.kind === "area" ? "sg-fill strong" : "sg-fill");
            stroke.setAttribute("d", trace && trace.kind !== "area" ? line(trace.values, frame) : "");
            stroke.setAttribute("class", `sg-line ${trace?.kind ?? ""}`);
            dot.className = trace?.kind ?? "";
            dot.hidden = last === null;
            if (last !== null) dot.style.top = `${100 * (1 - (Math.min(max, Math.max(min, last)) - min) / (max - min))}%`;
          });
          chart.grid.setAttribute("d", ticks(model, 4).map(tick => `M${(tick.share * W).toFixed(1)} 0V${H}`).join(""));
        });
        if (!redraw) return;
        const marks = ticks(model, 4).filter(mark => mark.share < .97); // the last one would stick out of the panel
        [...axis.children].forEach((label, i) => {
          const mark = marks[i];
          put(label, mark ? clock(mark.time) : "");
          if (mark) /** @type {HTMLElement} */ (label).style.left = `${mark.share * 100}%`;
        });
      };
    }
    const speed = strips(".sg-speed", 2), pages = strips(".sg-pages", 2), machine = strips(".sg-machine", 3);
    let drawn = "";
    /** @param {Model} model */
    function drawHistory(model) {
      const {lines, host, running} = model, crucible = running?.id === "crucible", none = running ? undefined : "No engine running";
      // History only moves when the page asks Prometheus again; the readings beside it can change more often.
      const hottest = Math.max(80, host.gpuTemp ?? 0, host.cpuTemp ?? 0, ...lines.gpuTemp.map(value => value ?? 0), ...lines.cpuTemp.map(value => value ?? 0));
      const most = top([...lines.power, host.power], 120);
      const known = [lines.decode, lines.processing, lines.gpu].map(values => values.filter(value => value !== null).length);
      const key = [model.start, model.end, running?.id, running?.phase, model.monitoring, known, lines.gpu.at(-1), host.ram?.total, hottest, most].join(), redraw = key !== drawn;
      drawn = key;
      /** @param {string} title @param {string} unit @param {number} max @param {Line} values @param {number|null|undefined} current @returns {Chart} */
      const single = (title, unit, max, values, current) => ({title, unit, max, traces: [{values, now: number(current), kind: "line"}], empty: none});
      const acceptance = single(running?.acceptance.label ?? "", "%", 100, lines.acceptance, running?.acceptance.value);
      speed(model, [single("Decode", "t/s", top(lines.decode, 150), lines.decode, running?.decode.value),
        crucible ? acceptance : single("Prefill", "t/s", top(lines.prefill, 5000), lines.prefill, running?.prefill.value)], redraw);
      const total = host.ram ? host.ram.total / GIB : 128, inGib = (/** @type {Line} */ values) => values.map(value => value === null ? null : value / GIB);
      pages(model, [crucible ? single("Requests processing", "", top(lines.processing, 4), lines.processing, running.processing.value) : single(running?.pool.label ?? "Context pool", "%", 100, lines.pool, running?.pool.value),
        {title: "Memory", unit: "GiB", max: Math.round(total * 10) / 10, traces: [{values: inGib(lines.gtt), now: gib(host.gtt?.used), kind: "line", name: "GTT in RAM"}, {values: inGib(lines.ram), now: gib(host.ram?.used), kind: "second", name: "RAM"}]}], redraw);
      machine(model, [{title: "Load", unit: "%", max: 100, traces: [{values: lines.gpu, now: number(host.gpu), kind: "area", name: "GPU"}, {values: lines.cpu, now: number(host.cpu), kind: "second", name: "CPU"}]},
        {title: "Power", unit: "W", max: most, traces: [{values: lines.power, now: number(host.power), kind: "line"}]},
        {title: "Temperature", unit: "°C", min: 40, max: hottest > 80 ? 100 : 80, traces: [{values: lines.gpuTemp, now: number(host.gpuTemp), kind: "line", name: "GPU"}, {values: lines.cpuTemp, now: number(host.cpuTemp), kind: "dashed", name: "CPU"}]}], redraw);
    }

    return model => {
      const rest = drawGate(model);
      drawEngines(model, rest);
      drawUpkeep(model);
      drawReads(model.running);
      drawHost(model);
      drawHistory(model);
    };
  }});
})();
