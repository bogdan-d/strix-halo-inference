// @ts-check
// Silicon: the chip package seen from above, with every reading on the part it comes from. The chip is two pictures, idle and
// working (.scratch/desktop-redesign/scenes/silicon.html draws them); a clip path reveals the working one where there is load.
strixThemes.register({id: "silicon", name: "Silicon", script: "silicon", mount(root, kit) {
  const {number, gib, clock, duration} = strixDraw, HOT = 90, GIB = 1024 ** 3;
  /** @param {Element} node @param {string} text */
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  /** @param {Element} node @param {string} name @param {string} value */
  const attr = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
  /** @param {string} name */
  const unit = name => name === "%" || !name ? name : ` ${name}`;

  // --- Static page ----------------------------------------------------------------------------------------------
  /** A figure with its unit; `say` fills both. @param {string} name @param {string} [classes] */
  const fig = (name, classes = "") => `<div class="fig ${classes}" data-r="${name}"><b data-ok></b><small></small></div>`;
  /** @param {string} name @param {string} title @param {string} [body] */
  const tag = (name, title, body = "") => `<div class="tag t-${name}"><h3>${title}</h3>${body}</div>`;
  /** @param {string} name @param {string} title @param {string} [swatch] */
  const row = (name, title, swatch) => `<div data-r="${name}"><span>${swatch ? `<i class="swatch ${swatch}"></i>` : ""}<span>${title}</span></span><b></b></div>`;
  const ENGINES = [["halogen", "Halogen"], ["gufo", "Gufo"], ["crucible", "Crucible"]];
  const LANES = [
    {name: "Decode", size: 80, unit: "t/s", keys: [["decode", ""]]}, {name: "Prefill", size: 52, unit: "t/s", keys: [["prefill", ""]]},
    {name: "Load", size: 62, unit: "%", keys: [["gpu", "GPU"], ["cpu", "CPU"]]}, {name: "Temperature", size: 62, unit: "°C", keys: [["gpuTemp", "GPU"], ["cpuTemp", "CPU"]]},
    {name: "Package power", size: 46, unit: "W", keys: [["power", ""]]}, {name: "Memory", size: 62, unit: "%", keys: [["pool", "Pool"], ["ram", "RAM"]]},
  ];
  root.innerHTML = `<div class="page">
    <div class="topbar"><h1>Strix Halo</h1>
      <div class="set"><span data-r="monitoring"><i class="dot"></i><span></span></span><span data-host="monitor"></span><span class="soft checks" data-r="checks"></span></div>
      <div class="set tools"><span class="updated soft"><span data-r="updatedLabel"></span> <span data-host="updated"></span></span>
        <label><span class="soft">Theme</span><span data-host="themes"></span></label><label><span class="soft">Refresh</span><span data-host="refresh"></span></label><span data-host="details"></span><span data-host="logs"></span></div>
    </div>
    <div class="alerts" data-host="messages"></div>
    <div class="left">
      <div class="stage"><div data-r="chip"></div>
        ${tag("power", "Package power", fig("power"))}
        ${tag("ram", `<i class="swatch used"></i>RAM used`, fig("ram"))}
        <div class="tag rows r-ram">${row("gtt", "GTT, part of RAM")}${row("owned", "", "owned")}${row("swap", "Swap used")}</div>
        ${tag("users", "GPU use by process", `<div class="rows three">${row("user0", "")}${row("user1", "")}${row("user2", "")}</div>`)}
        ${tag("free", "RAM left, estimate", fig("free"))}
        <div class="tag rows r-free">${row("available", "RAM available")}${row("mapped", "Mapped file pages", "mapped")}</div>
        ${tag("cpu", "CPU busy", fig("cpu", "big") + fig("cpuTemp", "temp"))}
        ${tag("gpu", "GPU busy", fig("gpu", "big") + fig("gpuTemp", "temp"))}
        <div class="tag t-npu"><b>NPU</b> <span class="soft" data-r="npu"></span></div>
      </div>
      <div class="caches"><h2 class="soft">Prompt caches</h2>${ENGINES.map(([id, name]) => `<span>${name}<span class="soft" data-r="cache-${id}"></span><span data-host="clear:${id}"></span></span>`).join("")}</div>
      <div class="history"><div class="ruler"><span class="soft">Range</span><span data-r="range"></span></div>
        <div class="times" data-r="times"><span class="now" data-r="now"></span></div>
        ${LANES.map(lane => `<div class="lane" style="flex-grow:${lane.size}" data-r="lane-${lane.name}"><h3>${lane.name}</h3>
          <div class="keys">${lane.keys.map(([key, label]) => `<span data-r="key-${key}" class="k-${key}"><i></i><span>${label}</span><b></b></span>`).join("")}</div>
          <div class="scale"><span></span><span></span></div><div class="plot"></div></div>`).join("")}
        <div class="notice" data-host="offline"></div></div>
    </div>
    <div class="right">
      <div class="engines">
        <div class="engine">
          <div class="name"><h2 data-r="name" data-ok></h2><span class="state" data-r="state"><i class="dot"></i><span></span></span><span class="soft since" data-r="since"></span><span data-host="stop"></span></div>
          <div class="weights"><span data-r="weights"></span><span class="soft" data-r="engineChecks"></span></div>
          <div class="speed">
            <div class="first"><h3 data-r="decodeLabel"><span></span><span></span></h3>${fig("decode")}</div>
            <div class="second"><h3 data-r="secondLabel"><span></span><span></span></h3>${fig("second")}
              <div class="pool" data-r="pool"><h3><span></span><span></span></h3><div>${fig("poolValue")}<div class="fill"><i></i></div></div></div>
              <p class="soft" data-r="missing"></p><div class="release"><span data-host="release"></span><span data-host="released"></span></div></div>
          </div>
          <div class="waiting"><div class="first"><h3 data-r="waitLabel"></h3>${fig("elapsed")}</div><div class="second"><h3>Usual load time</h3>${fig("usual")}</div>
            <div class="fill" data-r="progress"><i></i></div><p data-r="waitText"></p></div>
          <div class="readings">${Array.from({length: 6}, (_, index) => `<div data-r="reading${index}"><span></span><b></b></div>`).join("")}</div>
          <div class="settings" data-r="settings"></div>
        </div>
        <div class="bays"><p class="soft rule">Run one at a time. Stop before switching.</p>
          ${ENGINES.map(([id, name]) => `<div class="bay" data-r="bay-${id}"><h2>${name}<span class="state"><i class="dot off"></i><span></span></span></h2>
            <div class="picks"><span class="grow" data-host="weights:${id}"></span><span data-host="settings:${id}"></span>${id === "halogen" ? `<span data-host="npu"></span>` : ""}<span data-host="start:${id}"></span></div>
            <div class="settings"><div data-host="vision:${id}"></div></div><div class="hints" data-host="hint:${id}"></div></div>`).join("")}
        </div>
      </div>
      <div class="log"><div class="log-head"><span data-host="tabs"></span><span data-host="follow"></span></div><div class="log-text" data-host="log"></div></div>
    </div></div>`;

  /** @type {Record<string, HTMLElement>} */
  const at = {};
  for (const node of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll("[data-r]"))) at[node.dataset.r ?? ""] = node;
  for (const host of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll("[data-host]"))) kit.place(host.dataset.host ?? "", host);
  kit.place("exl3", /** @type {Element} */ (at["bay-crucible"].querySelector(".hints")));
  kit.segments("range", at.range);
  // Resizing the log panel keeps its end in view while it follows.
  const logHost = /** @type {HTMLElement} */ (root.querySelector(".log-text"));
  new ResizeObserver(() => { if (follow.checked && logHost.firstElementChild) logHost.firstElementChild.scrollTop = logHost.firstElementChild.scrollHeight; }).observe(logHost);

  /** @param {string} name @param {number|null} value @param {string} label @param {(value: number|null) => string} [text] */
  function figure(name, value, label, text = number) {
    const [main, small] = at[name].children;
    say(main, text(value)); say(small, value === null ? "" : label);
  }
  /** @param {string} name @param {string} value */
  const fill = (name, value) => say(/** @type {Element} */ (at[name].lastElementChild), value);
  /** Rewrites a list of launch settings only when it changed; `keep` controls at its start stay. @param {Element} host @param {[string, string][]} pairs @param {number} keep */
  function settings(host, pairs, keep) {
    const signature = JSON.stringify(pairs);
    if (host.getAttribute("data-shown") === signature) return;
    host.setAttribute("data-shown", signature);
    while (host.children.length > keep) host.lastElementChild?.remove();
    host.append(...pairs.map(([name, value]) => h("div", name === "NPU models" ? "wide" : "", h("span", "", name), h("b", "", value))));
  }

  const chip = drawChip(at.chip, kit);
  const lanes = LANES.map(lane => drawLane(at[`lane-${lane.name}`], lane.keys.map(([key]) => key)));
  const marks = Array.from({length: 12}, () => { const mark = h("i", "mark", h("span", "")); at.times.append(mark); return mark; });
  const ruler = strixDraw.svg("path"), rulerBox = strixDraw.svg("svg", {viewBox: "0 0 1000 8", preserveAspectRatio: "none", "aria-hidden": "true"}, ruler);
  at.times.append(rulerBox);
  let plotWidth = 1200;
  new ResizeObserver(([entry]) => { plotWidth = entry.contentRect.width; }).observe(at.times);

  // --- Live values ----------------------------------------------------------------------------------------------
  /** @param {Model} model */
  function drawStage({host, npu, running, history}) {
    const {ram, users} = host;
    const own = running && (users.find(user => user.name.toLowerCase().includes(running.id)) ?? users.reduce((best, user) => (user.memory ?? 0) > (best?.memory ?? GIB) ? user : best, /** @type {typeof users[0]|undefined} */ (undefined)));
    // Mapped weights count as available to the kernel, but not as RAM left while Halogen holds them.
    const mapped = host.left !== null && host.available !== null && host.left < host.available ? host.mapped ?? 0 : 0;
    chip({cpu: host.cpu, gpu: host.gpu, npu: npu?.busy ?? null, total: ram?.total ?? null, used: ram?.used ?? null, owned: Math.min(own?.memory ?? 0, ram?.used ?? 0), mapped});
    figure("power", host.power, "W", value => value === null ? "—" : value.toFixed(1));
    figure("ram", ram?.used ?? null, `of ${gib(ram?.total)} GiB`, gib);
    figure("free", host.left === null ? null : Math.max(0, host.left), "GiB", gib);
    figure("cpu", host.cpu, "%"); figure("gpu", host.gpu, "%");
    figure("cpuTemp", host.cpuTemp, "°C", value => value === null ? "—" : value.toFixed(0)); figure("gpuTemp", host.gpuTemp, "°C", value => value === null ? "—" : value.toFixed(0));
    at.cpuTemp.classList.toggle("high", (host.cpuTemp ?? 0) >= HOT); at.gpuTemp.classList.toggle("high", (host.gpuTemp ?? 0) >= HOT);
    at.free.classList.toggle("high", host.left !== null && !!ram && host.left < ram.total * .06);
    fill("gtt", host.gtt ? `${gib(host.gtt.used)} / ${gib(host.gtt.total)} GiB` : "—"); fill("swap", host.swap ? `${gib(host.swap.used)} / ${gib(host.swap.total)} GiB` : "—");
    at.owned.hidden = !own;
    if (own) { say(at.owned.children[0].children[1], `${own.name.toLowerCase().includes(running.id) ? running.name : own.name} on GPU`); fill("owned", `${gib(own.memory)} GiB`); }
    fill("available", `${gib(host.available)}${host.available === null ? "" : " GiB"}`); fill("mapped", `\u2212${gib(mapped)} GiB`);
    at.mapped.hidden = !mapped;
    for (const index of [0, 1, 2]) {
      const user = users[index], node = at[`user${index}`];
      node.hidden = !user && index > 0;
      say(node.children[0], user?.name ?? (history ? "None reported" : "Needs monitoring"));
      say(node.children[1], user ? `${user.busy === null ? "—" : `${user.busy.toFixed(1)}%`}\u2003${user.memory === null ? "—" : (user.memory / GIB).toFixed(user.memory < GIB ? 2 : 1)} GiB` : "");
    }
    say(at.npu, npu ? `${npu.busy === null ? "loaded" : `${number(npu.busy)}% busy`}${npu.power === null ? "" : ` · ${number(npu.power)} W`}` : history ? "Not in use" : "needs monitoring");
  }

  /** @param {string} name @param {string} label @param {string} note */
  function heading(name, label, note) { say(at[name].children[0], label); say(at[name].children[1], note); }
  /** What to say beside a speed that has no value now. @param {Model} model @param {Reading} reading @param {Line} line */
  function speedNote(model, reading, line) {
    if (reading.value !== null) return reading.note;
    if (!model.history) return "needs monitoring";
    let last = line.length - 1;
    while (last >= 0 && line[last] === null) last--;
    return last < 0 ? "no request yet" : `last ${number(line[last])} ${reading.unit} at ${clock(model.times[last])}`;
  }

  /** @param {Model} model */
  function drawEngine(model) {
    const {running} = model;
    if (!running) {
      say(at.name, model.monitoring === "unknown" ? "Engines out of reach" : "No engine running");
      say(at.weights, model.monitoring === "unknown" ? "The state of the engines is unknown." : "The chip is at rest. Choose weights and press Start.");
      say(at.since, ""); say(at.engineChecks, "");
      return;
    }
    const {phase} = running, known = running.checks.map(({name, ok}) => ({name, ok: model.stale ? null : ok})), busy = phase === "starting" || phase === "stopping";
    say(at.name, running.name); say(at.weights, running.weights); attr(at.weights, "title", running.weights);
    say(at.state.children[1], {starting: "Starting", stopping: "Stopping", releasing: "Releasing KV", ready: "Ready", stopped: "Stopped", clearing: "Clearing"}[phase]);
    say(at.since, running.elapsed === null || busy ? "" : `Running ${duration(running.elapsed)}, since ${clock(model.now - running.elapsed)}`);
    const checks = JSON.stringify(known);
    if (!busy && at.engineChecks.dataset.shown !== checks || busy && at.engineChecks.childNodes.length) {
      at.engineChecks.dataset.shown = busy ? "" : checks;
      at.engineChecks.replaceChildren(...busy ? [] : known.map(({name, ok}) => h("span", ok === false ? "bad" : "", h("i", `dot ${ok ? "" : ok === false ? "bad" : "off"}`), `${name}${ok === false ? " failing" : ok === null ? " unknown" : ""}`)));
    }
    const pairs = /** @type {[string, string][]} */ ([["Image input", running.vision], ...running.settings]);
    at.settings.style.setProperty("--columns", String(pairs.length > 8 ? Math.ceil(pairs.length / 2) : 8));
    if (model.npu?.models.length) pairs.push(["NPU models", model.npu.models.join(", ")]);
    settings(at.settings, pairs, 0);

    if (busy) {
      const {elapsed, usualLoad} = running, starting = phase === "starting";
      say(at.waitLabel, starting ? "Loading for" : "Letting go of its memory");
      const minutes = (elapsed ?? 0) >= 100;
      if (starting) figure("elapsed", elapsed, minutes ? "min" : "s", value => value === null ? "—" : minutes ? `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}` : String(Math.round(value)));
      else { say(at.elapsed.children[0], "Stopping"); say(at.elapsed.children[1], ""); }
      figure("usual", usualLoad, "s");
      at.elapsed.classList.toggle("word", !starting);
      /** @type {HTMLElement} */ (at.usual.parentElement).hidden = !starting || usualLoad === null;
      at.progress.hidden = !starting || usualLoad === null;
      /** @type {HTMLElement} */ (at.progress.firstElementChild).style.width = `${usualLoad && elapsed !== null ? Math.min(100, elapsed / usualLoad * 100) : 0}%`;
      const left = usualLoad === null || elapsed === null ? null : Math.round(usualLoad - elapsed);
      say(at.waitText, !starting ? `${running.name} stays listed here until its memory is released. Then another engine can start.` : left === null ? "First start with these weights on this computer, so there is no usual time to compare with yet." : left > 0 ? `About ${left} s to go.` : "Taking longer than usual. The log below shows what it is doing.");
      return;
    }
    const {decode, prefill, pool} = running, {lines} = model, resting = decode.value === null && phase === "ready" && model.history && !model.stale && running.processing.value === 0;
    heading("decodeLabel", decode.label, speedNote(model, decode, lines.decode));
    figure("decode", decode.value, decode.unit);
    if (resting) say(at.decode.children[0], "Idle");
    at.decode.classList.toggle("word", resting); at.decode.classList.toggle("none", decode.value === null && !resting);
    // Crucible reports pages instead of prefill, so the pages take the second place.
    const pages = pool.unit !== "%", second = pages ? pool : prefill;
    heading("secondLabel", second.label, pages ? [pool.note, pool.detail].filter(Boolean).join(", ") : speedNote(model, prefill, lines.prefill));
    figure("second", second.value, second.unit); at.second.classList.toggle("none", second.value === null);
    at.pool.hidden = pages; at.missing.hidden = !pages; say(at.missing, pages ? `${prefill.label} is ${prefill.note}.` : "");
    if (!pages) {
      const [title, body] = at.pool.children;
      say(title.children[0], pool.label); say(title.children[1], pool.detail || pool.note);
      figure("poolValue", pool.value, "%");
      /** @type {HTMLElement} */ (body.children[1].firstElementChild).style.width = `${Math.min(100, (pool.share ?? 0) * 100)}%`;
    }
    const load = {label: "Load time", note: "", value: running.usualLoad, unit: "s"};
    const readings = [running.hits, running.processing, running.acceptance, running.deferred, running.wait, ...running.extras, ...running.usualLoad === null ? [] : [load]].filter(item => !item.note.startsWith("not reported")).slice(0, 6);
    for (let index = 0; index < 6; index++) {
      const node = at[`reading${index}`], item = readings[index];
      node.hidden = !item;
      if (item) { say(node.children[0], `${item.label}${item.note ? `, ${item.note}` : ""}`); say(node.children[1], `${number(item.value)}${item.value === null ? "" : unit(item.unit)}`); }
    }
  }

  /** @param {Model} model */
  function drawHistory({lines, times, running, host, start, end, ...model}) {
    const share = host.ram ? 100 / host.ram.total : 0, ram = lines.ram.map(value => value === null ? null : value * share);
    const pool = running?.pool.unit === "%" ? running.pool.value : null;
    /** @type {{lines: Line[], now: (number|null)[], floor: number, min?: number, fixed?: boolean}[]} */
    const data = [
      {lines: [lines.decode], now: [running?.decode.value ?? null], floor: 150}, {lines: [lines.prefill], now: [running?.prefill.value ?? null], floor: 5000},
      {lines: [lines.gpu, lines.cpu], now: [host.gpu, host.cpu], floor: 100, fixed: true}, {lines: [lines.gpuTemp, lines.cpuTemp], now: [host.gpuTemp, host.cpuTemp], floor: 80, min: 40},
      {lines: [lines.power], now: [host.power], floor: 120}, {lines: [lines.pool, ram], now: [pool, host.ram ? host.ram.used * share : null], floor: 100, fixed: true},
    ];
    data.forEach((lane, index) => {
      const {name, unit: label, keys} = LANES[index], min = lane.min ?? 0, max = lane.fixed ? lane.floor : strixDraw.top([...lane.lines.flat(), ...lane.now], lane.floor);
      lanes[index](lane.lines, min, max);
      const [top, bottom] = at[`lane-${name}`].children[2].children;
      say(top, number(max) + unit(label)); say(bottom, min ? number(min) + unit(label) : "");
      keys.forEach(([key], line) => fill(`key-${key}`, number(lane.now[line]) + (lane.now[line] === null ? "" : unit(label))));
    });
    at["key-pool"].hidden = !!running && running.pool.unit !== "%";
    say(at["key-pool"].children[1], running?.id === "gufo" ? "Context" : "Pool");
    const ticks = strixDraw.ticks({start, end, lines, times, running, host, ...model}, Math.min(8, plotWidth / 56)), every = ticks.length > 1 ? ticks[1].time - ticks[0].time : 60, minor = every / 12;
    let d = "";
    for (let time = Math.ceil(start / minor) * minor; time <= end; time += minor) d += `M${((time - start) / (end - start) * 1000).toFixed(1)} 8V${Math.round(time) % every ? 5 : 1}`;
    attr(ruler, "d", d);
    marks.forEach((mark, index) => {
      const tick = ticks[index];
      mark.hidden = !tick;
      if (!tick) return;
      mark.style.left = `${(tick.share * 100).toFixed(2)}%`;
      say(mark.children[0], tick.share * plotWidth > 20 && (1 - tick.share) * plotWidth > 100 ? clock(tick.time) : "");
    });
    say(at.now, clock(end, true));
  }

  return model => {
    const {running, monitoring, host} = model;
    const mode = !running ? "none" : running.phase === "starting" || running.phase === "stopping" ? "waiting" : "running";
    attr(root, "data-mode", mode); attr(root, "data-phase", running?.phase ?? "stopped"); root.toggleAttribute("data-stale", model.stale); root.toggleAttribute("data-no-history", !model.history);
    attr(at.monitoring.children[0], "class", `dot ${monitoring === "on" ? "" : monitoring === "partial" ? "bad" : "off"}`);
    say(at.monitoring.children[1], {on: "Monitoring on", off: "Monitoring off", partial: "Monitoring partly up", starting: "Monitoring starting", stopping: "Monitoring stopping", unknown: "Monitoring unknown"}[monitoring]);
    const failing = host.checks.filter(check => check.ok === false), good = host.checks.filter(check => check.ok), measured = !model.stale && (monitoring === "on" || monitoring === "partial");
    say(at.checks, !measured ? "" : failing.length ? failing.length > 1 ? `${failing.length} of ${host.checks.length} checks failing` : `${failing[0].name} failing` : good.length ? `${good.length} of ${host.checks.length} checks OK` : "");
    at.checks.classList.toggle("bad", measured && failing.length > 0); at.checks.title = host.checks.map(check => `${check.name}: ${check.ok ? "OK" : check.ok === false ? "failing" : "unknown"}`).join("\n");
    say(at.updatedLabel, model.stale ? "Readings stopped at" : "Updated");
    for (const engine of model.engines) {
      const node = at[`bay-${engine.id}`], list = node.querySelector(".settings");
      say(at[`cache-${engine.id}`], engine.cache ? `${gib(engine.cache)} GiB` : "Empty");
      node.hidden = running?.id === engine.id;
      say(/** @type {Element} */ (node.querySelector(".state span")), {stopped: "Stopped", clearing: "Clearing its cache", starting: "Starting", ready: "Ready", stopping: "Stopping", releasing: "Releasing KV"}[engine.phase]);
      if (list) settings(list, engine.settings, 1);
    }
    drawStage(model); drawEngine(model); drawHistory(model);
  };

  /** One history row. Lines after the first are drawn thinner and dashed, never only in another colour. @param {HTMLElement} lane @param {string[]} keys */
  function drawLane(lane, keys) {
    const plot = /** @type {Element} */ (lane.querySelector(".plot")), box = {w: 1000, h: 100};
    const area = strixDraw.svg("path", {class: `area k-${keys[0]}`}), paths = keys.map(key => strixDraw.svg("path", {class: `line k-${key}`})), ends = keys.map(key => h("i", `end k-${key}`));
    plot.append(strixDraw.svg("svg", {viewBox: "0 0 1000 100", preserveAspectRatio: "none", "aria-hidden": "true"}, area, ...[...paths].reverse()), ...ends);
    /** @param {Line[]} lines @param {number} min @param {number} max */
    return (lines, min, max) => {
      attr(area, "d", strixDraw.area(lines[0], {...box, min, max}));
      lines.forEach((line, index) => {
        attr(paths[index], "d", strixDraw.line(line, {...box, min, max}));
        const last = line[line.length - 1];
        ends[index].hidden = last === null || last === undefined;
        if (last !== null) ends[index].style.top = `${(100 - (Math.min(max, Math.max(min, last)) - min) / (max - min) * 100).toFixed(1)}%`;
      });
    };
  }

  /** The chip, in its own 1560 x 920 units; the numbers repeat the floorplan of the scene that drew the pictures. @param {HTMLElement} host @param {Kit} kit */
  function drawChip(host, kit) {
    const {svg} = strixDraw, W = 1560, H = 920, BANKS = 128;
    /** @typedef {{x: number, y: number, w: number, h: number}} Box */
    /** @param {number} x @param {number} y @param {number} w @param {number} h */
    const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;
    /** Column by column, the order in which cells light. @param {number} columns @param {number} rows @param {(column: number, row: number) => Box} place */
    const cells = (columns, rows, place) => Array.from({length: columns * rows}, (_, index) => place(Math.floor(index / rows), index % rows));
    const cores = cells(4, 4, (column, row) => ({x: [308, 564, 884, 1140][column], y: 24 + row * 68, w: 112, h: 64}));
    const units = cells(10, 4, (column, row) => ({x: column < 5 ? 362 + column * 68 : 862 + (column - 5) * 68, y: 366 + row * 102, w: 64, h: 98}));
    const tiles = cells(8, 4, (column, row) => ({x: 342 + column * 34, y: 805 + row * 23, w: 32, h: 21}));
    const packages = Array.from({length: 8}, (_, index) => ({x: index < 4 ? 20 : 1376, y: 328 + index % 4 * 148}));
    // The outline of each package's copper, so its traces brighten with it.
    const copper = packages.map(({y}, index) => {
      const slot = index % 4, side = (/** @type {number} */ u) => index < 4 ? 300 - u : 1260 + u;
      const [upper, lower] = [0, 25].map(k => {
        const out = y + 64 + (k - 12.5) * 4, from = 614 + (slot - 1.5) * 97 + (k - 12.5) * 3, bend = 12 + (slot < 2 ? slot * 26 + k : (3 - slot) * 26 + 25 - k) * 1.24, off = k ? 2 : -2;
        return [[side(0), from + off], [side(bend), from + off], [side(bend + Math.abs(out - from)), out + off], [side(116), out + off]];
      });
      return `M${[...upper, ...lower.reverse()].map(point => point.map(value => value.toFixed(1)).join(" ")).join("L")}Z`;
    });

    // Lit cells spill a little of their own colour onto the silicon around them.
    const colours = [[.19, 23, 195, 178], [.37, 58, 107, 255], [.54, 138, 75, 242], [.71, 226, 72, 155], [.87, 242, 169, 59]];
    /** @param {Box} cell */
    const colour = ({x, y, w, h}) => {
      const share = Math.min(.869, Math.max(.191, ((x + w / 2 - 300) * 960 + (y + h / 2 - 16) * 888) / (960 ** 2 + 888 ** 2))), next = colours.findIndex(stop => stop[0] > share), a = colours[next - 1], b = colours[next], t = (share - a[0]) / (b[0] - a[0]);
      return `rgb(${[1, 2, 3].map(index => Math.round(a[index] + (b[index] - a[index]) * t)).join(" ")})`;
    };
    const glows = [...cores, ...units].map((cell, index) => ({
      paint: svg("radialGradient", {id: `si-glow${index}`}, svg("stop", {offset: 0, "stop-color": colour(cell), "stop-opacity": .34}), svg("stop", {offset: .45, "stop-color": colour(cell), "stop-opacity": .2}), svg("stop", {offset: 1, "stop-color": colour(cell), "stop-opacity": 0})),
      node: svg("rect", {x: cell.x - 52, y: cell.y - 52, width: cell.w + 104, height: cell.h + 104, fill: `url(#si-glow${index})`, opacity: 0}),
    }));
    const lit = svg("path"), rest = svg("path", {class: "rest"}), hatch = svg("path", {fill: "url(#si-hatch)"}), edges = svg("path", {class: "edges"}), gauge = svg("path", {class: "gauge"}), end = svg("path", {class: "gauge-end"});
    const pictures = ["dim", "bright"].map(() => svg("image", {width: W, height: H, preserveAspectRatio: "none"}));
    pictures[1].setAttribute("clip-path", "url(#si-lit)");
    host.replaceChildren(svg("svg", {viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true"},
      svg("defs", {}, svg("clipPath", {id: "si-lit"}, lit), svg("clipPath", {id: "si-dies"}, svg("path", {d: box(300, 16, 384, 284) + box(876, 16, 384, 284) + box(300, 324, 960, 580)})), ...glows.map(glow => glow.paint),
        svg("pattern", {id: "si-hatch", width: 7, height: 7, patternUnits: "userSpaceOnUse"}, svg("path", {d: "M-1 8 8 -1M-1 1 1 -1M6 8 8 6", stroke: "#DAD3F2", "stroke-opacity": .4, fill: "none"}))),
      pictures[0], svg("g", {"clip-path": "url(#si-dies)"}, ...glows.map(glow => glow.node)), pictures[1], rest, hatch, edges,
      // The copper rail runs past all eight packages in the order they fill: bright up to what is used, faint where memory is free.
      svg("path", {class: "rail", d: "M280 303.5H20L10 313.5V900M1280 223.5H1540L1550 233.5V900"}), svg("path", {class: "pins", d: "M684 189.5H876M698 599.5H862"}), svg("path", {class: "nodes", d: [[684, 189.5], [876, 189.5], [698, 599.5], [862, 599.5]].map(([x, y]) => box(x - 2.5, y - 2.5, 5, 5)).join("")}), gauge, end));

    // The small pictures are pixel-exact where the chip is drawn at its own size; the large ones serve dense screens.
    let shown = "";
    const pick = () => {
      const suffix = host.clientWidth * devicePixelRatio > 1600 ? "" : "-1x";
      if (suffix !== shown || !pictures[0].hasAttribute("href")) { shown = suffix; pictures.forEach((picture, index) => picture.setAttribute("href", kit.asset(`silicon/chip-${index ? "bright" : "dim"}${suffix}.webp`))); }
    };
    new ResizeObserver(pick).observe(host);
    pick();

    /** @param {number} value */
    const unit = value => Math.max(0, Math.min(1, value));
    /** @param {{cpu: number|null, gpu: number|null, npu: number|null, total: number|null, used: number|null, owned: number, mapped: number}} load */
    return ({cpu, gpu, npu, total, used, owned, mapped}) => {
      let reveal = "", line = "";
      /** The first cells are full, the next one is lit from its foot up. @param {Box[]} list @param {number|null} percent @param {number} [glow] */
      const light = (list, percent, glow) => list.forEach(({x, y, w, h}, index) => {
        const amount = unit((percent ?? 0) / 100 * list.length - index), on = Math.round(h * amount), full = on === h;
        if (on) reveal += box(x - 1, y + h - on - (full ? 1 : 0), w + 2, on + (full ? 2 : 1));
        if (on && !full) line += `M${x} ${y + h - on - .5}h${w}`;
        if (glow !== undefined) attr(glows[glow + index].node, "opacity", String(Number(amount.toFixed(2))));
      });
      light(cores, cpu, 0); light(units, gpu, cores.length); light(tiles, npu);
      let others = "", held = "", rail = "", tip = "";
      if (total !== null && used !== null) {
        const each = total / 8;
        packages.forEach(({x, y}, index) => {
          const level = (/** @type {number} */ value) => y + Math.round(BANKS * unit(value / each - index)), a = level(owned), b = level(used), c = level(used + mapped), outer = index < 4 ? 10 : 1550, inner = index < 4 ? 20 : 1540;
          const own = owned > 0 ? a : b;
          if (b > y) { reveal += box(x + 5, y - 1, 154, b - y + 1) + copper[index]; rail += `M${outer} ${index % 4 ? y - 20 : y - (index < 4 ? 14 : 94)}V${b}`; }
          if (b > own) others += box(x + 5, own, 154, b - own);
          if (c > b) held += box(x + 7, b + 1, 150, c - b - 1);
          if (own > y && own < b) line += `M${x + 5} ${own + .5}h154`;
          if (used / each > index && used / each <= index + 1) { if (b < y + BANKS) line += `M${x + 5} ${b + .5}h154`; tip = `M${outer} ${b}H${inner}` + box(outer - 3.5, b - 3.5, 7, 7); }
        });
      }
      attr(lit, "d", reveal || "M0 0"); attr(edges, "d", line); attr(rest, "d", others); attr(hatch, "d", held); attr(gauge, "d", rail); attr(end, "d", tip);
    };
  }
}});
