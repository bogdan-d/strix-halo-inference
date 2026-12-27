// @ts-check
// Flight deck: black glass displays in a graphite panel. White is scales and names, green live values, cyan what the user
// selected, amber attention, red limits and Stop. The hero gauges are drawn from two geometries, wide and compact, so text
// keeps its size when the window shrinks.
(() => {
  const {number, gib, polar, arc, ring, top, clock, duration, svg: draw} = strixDraw;
  const GIB = 1024 ** 3, MIB = 1048576, ENGINES = ["halogen", "gufo", "crucible"];

  /** @typedef {{label: string, note?: string, value: number|null, text?: string, unit?: string, warn?: boolean}} Cell One reading as shown. */
  /** @typedef {{cell: Cell, max: number, high: number|null, highNote: string, notch: Cell}} Dial */
  /** @typedef {{names: Cell[], lines: Line[], max: number, min?: number, limit?: boolean, scale?: (value: number) => string}} Lane */
  /** Offsets are from the hub. `rows` are the baselines of name, note, notch label and notch value.
   * @typedef {{w: number, h: number, cx: number, cy: number, r: number, tick: number, line: number, numeral: number, box: [number, number, number, number], digits: number, name: number, small: number, value: number, rows: number[], high: number}} Geometry */

  /** @type {{wide: Geometry[], compact: Geometry[]}} */
  const GEOMETRY = {
    wide: [
      {w: 636, h: 508, cx: 272, cy: 296, r: 262, tick: 26, line: 8, numeral: 21, box: [60, -78, 288, 138], digits: 114, name: 32, small: 16, value: 28, rows: [106, 132, 170, 203], high: 22},
      {w: 480, h: 508, cx: 208, cy: 296, r: 196, tick: 20, line: 7, numeral: 18, box: [44, -52, 224, 92], digits: 72, name: 24, small: 16, value: 28, rows: [76, 100, 170, 203], high: 20},
    ],
    compact: [
      {w: 372, h: 312, cx: 158, cy: 178, r: 150, tick: 16, line: 6, numeral: 15, box: [34, -44, 178, 82], digits: 68, name: 22, small: 14, value: 20, rows: [66, 85, 110, 132], high: 16},
      {w: 300, h: 312, cx: 122, cy: 178, r: 112, tick: 12, line: 5, numeral: 14, box: [28, -27, 144, 58], digits: 45, name: 17, small: 14, value: 20, rows: [54, 73, 110, 132], high: 14},
    ],
  };
  const START = 220, SWEEP = 200;

  /** @param {Element} host @param {string} selector */
  const pick = (host, selector) => /** @type {HTMLElement} */ (host.querySelector(selector));
  /** @param {Element} el @param {string} text */
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  /** @param {Element} el @param {Record<string, string|number>} values */
  const attr = (el, values) => { for (const [name, value] of Object.entries(values)) if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value)); };
  /** Rebuild a short list only when its content changed. @param {HTMLElement} el @param {unknown} content @param {() => (Node|string)[]} build */
  function list(el, content, build) {
    const signature = JSON.stringify(content);
    if (el.dataset.shown === signature) return;
    el.dataset.shown = signature;
    el.replaceChildren(...build());
  }
  /** @param {string} text */
  const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
  /** The highest value of the shown range, the live one included; null without history. @param {Line} values @param {number|null} [live] */
  const highest = (values, live = null) => values.reduce((/** @type {number|null} */ best, value) => value === null ? best : Math.max(best ?? value, value, live ?? value), null);
  /** @param {Line} values @param {number} by */
  const divide = (values, by) => values.map(value => value === null ? null : value / by);
  /** Major step that gives at most six divisions. @param {number} span */
  function stepOf(span) {
    const unit = 10 ** Math.floor(Math.log10(span / 6));
    return [1, 2, 2.5, 5, 10].map(step => step * unit).find(step => span / step <= 6.01) ?? span;
  }
  /** Width of a reading in em: the figures are monospaced, the comma and point proportional. @param {string} text */
  const ems = text => [...text].reduce((sum, letter) => sum + (/[.,:]/.test(letter) ? .3 : .65), 0);
  /** @param {string} name @param {string} className */
  const label = (name, className) => draw("text", {class: className}, name);
  /** A value with its unit, for SVG. @param {string} className */
  function amount(className) {
    const figure = draw("tspan"), unit = draw("tspan", {class: "fd-unit", dx: 6}), el = draw("text", {class: `fd-m ${className}`}, figure, unit);
    /** @param {Cell} cell */
    const show = cell => { set(figure, cell.text ?? number(cell.value)); set(unit, unitOf(cell)); attr(el, {"data-tone": tone(cell)}); };
    return {el, show};
  }
  /** @param {Cell} cell */
  const tone = cell => cell.value === null ? "none" : cell.warn ? "warn" : "live";

  /** A missing reading carries no unit. @param {Cell|undefined} cell */
  const unitOf = cell => !cell || cell.value === null ? "" : cell.unit ?? "";

  // --- Instruments --------------------------------------------------------------------------------------------
  /** Round engine gauge: dark body from zero to the pointer, open triangle at the highest value, boxed readout.
   * @param {Element} host */
  function gauge(host) {
    const body = draw("path", {class: "fd-body"}), minors = draw("path", {class: "fd-tick"}), majors = draw("path", {class: "fd-tick"}), rim = draw("path", {class: "fd-tick"}), numerals = draw("g", {class: "fd-m fd-white"});
    const mark = draw("path", {class: "fd-tick"}), high = label("", "fd-m fd-white"), highNote = label("", "fd-label"), pointer = draw("path", {class: "fd-pointer"});
    const box = draw("rect", {class: "fd-box"}), digits = label("", "fd-m fd-bold"), name = draw("tspan", {class: "fd-white fd-bold"}), unit = draw("tspan", {class: "fd-label", dx: 10}), title = draw("text", {}, name, unit), note = label("", "fd-label");
    const notch = label("", "fd-white"), value = amount("");
    const root = draw("svg", {role: "img"}, body, minors, majors, rim, mark, high, highNote, pointer, numerals, box, digits, title, note, notch, value.el);
    host.append(root);
    /** @type {{el: Element, x: number, y: number, half: number}[]} */
    let figures = [];
    let scale = "";
    /** @param {Dial} dial @param {Geometry} g */
    return (dial, g) => {
      const {cell, max} = dial, {cx, cy, r} = g, [bx, by, bw, bh] = g.box;
      /** @param {number} amount */
      const angle = amount => START + SWEEP * Math.min(1, Math.max(0, amount / max));
      /** @param {number} radius @param {number} degrees */
      const at = (radius, degrees) => polar(cx, cy, radius, degrees).join(" ");
      if (scale !== `${max}/${g.w}`) {
        scale = `${max}/${g.w}`;
        const major = stepOf(max), minor = major / 5;
        let small = "", large = "";
        figures = [];
        /** @param {number} amount */
        const numeral = amount => {
          const text = amount.toLocaleString("en-US"), half = ems(text) * g.numeral / 2, turn = angle(amount) * Math.PI / 180;
          const [x, y] = polar(cx, cy, r - g.tick - g.numeral * .42 - Math.abs(Math.sin(turn)) * half - Math.abs(Math.cos(turn)) * g.numeral * .38, angle(amount));
          figures.push({el: draw("text", {x, y: y + g.numeral * .375, "font-size": g.numeral, "text-anchor": "middle"}, text), x, y, half});
        };
        for (let index = 0; index * minor <= max + 1e-6; index++) {
          const amount = index * minor, big = index % 5 === 0;
          if (big && (amount === max || max - amount > max * .07)) numeral(amount);
          const line = `M${at(r, angle(amount))}L${at(r - (big ? g.tick : g.tick * .54), angle(amount))}`;
          if (big) large += line; else small += line;
        }
        if (Math.abs(max / major - Math.round(max / major)) > 1e-6) { numeral(max); large += `M${at(r, angle(max))}L${at(r - g.tick, angle(max))}`; }
        numerals.replaceChildren(...figures.map(item => item.el));
        attr(root, {viewBox: `0 0 ${g.w} ${g.h}`, width: g.w, height: g.h});
        attr(minors, {d: small, "stroke-width": g.r > 180 ? 1.75 : 1.25}); attr(majors, {d: large, "stroke-width": g.r > 180 ? 3.5 : 2.5});
        attr(rim, {d: arc(cx, cy, r, START - .4, START + SWEEP + .4), "stroke-width": g.r > 180 ? 4 : 3});
        attr(box, {x: cx + bx + 1.5, y: cy + by + 1.5, width: bw - 3, height: bh - 3, "stroke-width": g.r > 180 ? 3 : 2});
        attr(title, {x: cx + bx, y: cy + g.rows[0], "font-size": g.name}); attr(unit, {"font-size": g.small + 3});
        attr(note, {x: cx + bx, y: cy + g.rows[1], "font-size": g.small});
        attr(notch, {x: cx + bx, y: cy + g.rows[2], "font-size": g.small}); attr(value.el, {x: cx + bx, y: cy + g.rows[3], "font-size": g.value});
      }
      const shown = cell.value !== null, now = angle(cell.value ?? 0), turn = now * Math.PI / 180;
      attr(body, {d: shown ? ring(cx, cy, .01, r, START, Math.max(START + .1, now)) : ""});
      attr(pointer, {d: shown ? `M${cx} ${cy}L${at(r - 2, now)}` : "", "stroke-width": g.line});
      for (const {el, x, y, half} of figures) { // A numeral the pointer would touch steps back; the readout says it better.
        const distance = Math.abs((x - cx) * Math.cos(turn) + (y - cy) * Math.sin(turn)), reach = half * Math.abs(Math.cos(turn)) + g.numeral * .38 * Math.abs(Math.sin(turn));
        attr(el, {opacity: shown && (x - cx) * Math.sin(turn) - (y - cy) * Math.cos(turn) > 0 && distance - reach < g.line / 2 + 6 ? 0 : 1});
      }
      const text = cell.text ?? number(cell.value), size = Math.min(g.digits, (bw - g.digits * .26) / ems(text));
      set(digits, text);
      attr(digits, {x: cx + bx + bw - g.digits * .14, y: cy + by + bh / 2 + size * .375, "font-size": size.toFixed(1), "text-anchor": "end", "data-tone": tone(cell)});
      if (!shown) attr(digits, {x: cx + bx + bw / 2, y: cy + by + bh / 2 + g.digits * .2, "font-size": g.digits / 2, "text-anchor": "middle"});
      set(name, cell.label); set(unit, cell.unit ?? ""); set(note, cell.note ?? "");
      set(notch, dial.notch.label); value.show(dial.notch);
      if (dial.high === null) { attr(mark, {d: ""}); set(high, ""); set(highNote, ""); }
      else {
        const peak = angle(dial.high), right = peak > 345, [x, y] = polar(cx, cy, r + g.high, peak), spread = Math.asin(g.high * .42 / r) * 180 / Math.PI;
        attr(mark, {d: `M${at(r + 5, peak)}L${at(r + g.high, peak - spread)}L${at(r + g.high, peak + spread)}Z`, "stroke-width": g.r > 180 ? 2 : 1.5});
        // Near the top of the arc both words share one line, clear of the rim.
        const above = right && peak < 385, figure = right || r > 180 ? number(dial.high < 10 ? dial.high : Math.round(dial.high)) : "";
        set(high, figure);
        attr(high, {x: x + (right ? g.high * .8 : -g.high * .6), y: y + 2, "font-size": g.small, "text-anchor": right ? "start" : "end"});
        set(highNote, !right ? "" : peak > 402 || r < 180 ? dial.highNote.replace(/ in .*/, "") : dial.highNote);
        attr(highNote, {x: x + g.high * .8 + (above ? ems(figure) * g.small + 8 : 0), y: above ? y + 2 : y + g.small + 5, "font-size": 14});
      }
      attr(root, {"aria-label": `${cell.label}: ${text} ${cell.unit ?? ""}. ${dial.notch.label}: ${dial.notch.text ?? number(dial.notch.value)} ${dial.notch.unit ?? ""}`});
    };
  }

  /** Vertical scale with the same grammar as the gauges. @param {Element} host @param {string} name @param {string} unit @param {{min?: number, limit?: boolean}} [options] */
  function tape(host, name, unit, {min = 0, limit = false} = {}) {
    const H = 170, X = 40, W = 28, Y = 7;
    const body = draw("rect", {class: "fd-body", x: X, width: W}), scale = draw("g", {class: "fd-m fd-white", "font-size": 13, "text-anchor": "end"}), ticks = draw("path", {class: "fd-tick", "stroke-width": 2});
    const level = draw("path", {class: "fd-pointer", "stroke-width": 6}), mark = draw("path", {class: "fd-mark"}), figure = h("span", "fd-m"), high = h("span", "fd-m fd-white"), suffix = h("span", "fd-unit", unit), value = h("p", "fd-tape-value", figure, suffix);
    /** @param {number} amount @param {number} max */
    const y = (amount, max) => Math.round(Y + H - Math.min(1, Math.max(0, (amount - min) / (max - min))) * H);
    const band = draw("g", {}, ...(limit ? [draw("path", {class: "fd-amber", d: `M${X} ${y(100, 100)}V${y(90, 100)}`}), draw("path", {class: "fd-red", d: `M${X - 10} ${Y}H${X + W}`})] : []));
    host.append(h("div", "fd-tape", /** @type {any} */ (draw("svg", {width: 84, height: H + 14, "aria-hidden": "true"}, draw("rect", {class: "fd-track", x: X, y: Y, width: W, height: H}), body, ticks, scale,
      draw("path", {class: "fd-tick", "stroke-width": 2, d: `M${X} ${Y - 1}V${Y + H}H${X + W}`}), band, level, mark)),
      h("div", "", h("p", "fd-white", name), value, h("p", "fd-high", /** @type {any} */ (draw("svg", {width: 10, height: 10, "aria-hidden": "true"}, draw("path", {class: "fd-mark", d: "M1.5 5L8.5 1.2V8.8Z"}))), "Highest ", high))));
    let drawn = 0;
    /** @param {number|null} amount @param {number} max @param {number|null} peak */
    return (amount, max, peak) => {
      if (drawn !== max) {
        drawn = max;
        const step = stepOf(max - min);
        let d = "";
        scale.replaceChildren();
        for (let mark = min; mark <= max + 1e-6; mark += step / 2) {
          const big = Math.round((mark - min) / step * 2) % 2 === 0;
          d += `M${X - (big ? 10 : 6)} ${y(mark, max)}H${X}`;
          if (big) scale.append(draw("text", {x: X - 14, y: y(mark, max) + 5}, String(mark)));
        }
        attr(ticks, {d});
      }
      const at = amount === null ? 0 : y(amount, max);
      attr(body, {y: at, height: amount === null ? 0 : Y + H - at});
      attr(level, {d: amount === null ? "" : `M${X + 1} ${at}H${X + W}`});
      attr(mark, {d: peak === null ? "" : `M${X + W + 4} ${y(peak, max)}l8 -4.5v9z`});
      set(figure, number(amount)); suffix.hidden = amount === null; set(high, number(peak === null ? null : Math.round(peak)));
      value.dataset.tone = tone({label: name, value: amount, warn: limit && amount !== null && amount >= 90});
    };
  }

  /** Memory as a fuel page: GTT inside the used part of RAM, swap to the same scale beside it. @param {Element} host */
  function memory(host) {
    const TOP = 12, BOTTOM = 392, X = 58, WIDE = 232, SWAP = 500, SWAP_WIDE = 92, NOTE = 328, TALL = BOTTOM - TOP;
    /** @param {number} x @param {number} y @param {number} w */
    const tank = (x, y, w) => `M${x + 10} ${y}H${x + w - 10}l10 10V${BOTTOM - 10}l-10 10H${x + 10}l-10 -10V${y + 10}z`;
    const outline = draw("path", {class: "fd-tick", "stroke-width": 2, d: tank(X, TOP, WIDE)}), swapOutline = draw("path", {class: "fd-tick", "stroke-width": 2}), swapClip = draw("path");
    const ticks = draw("path", {class: "fd-tick", "stroke-width": 2}), scale = draw("g", {class: "fd-m fd-white", "font-size": 14, "text-anchor": "end"});
    const used = draw("rect", {class: "fd-body", x: X, width: WIDE}), mapped = draw("rect", {fill: "url(#fd-hatch)", x: X, width: WIDE}), gtt = draw("rect", {class: "fd-inner", x: X, width: 142}), swap = draw("rect", {class: "fd-body", x: SWAP, width: SWAP_WIDE});
    const levels = draw("path", {class: "fd-pointer", "stroke-width": 4}), swapLevel = draw("path", {class: "fd-pointer", "stroke-width": 4}), leaders = draw("path", {class: "fd-leader"}), span = draw("path", {class: "fd-leader fd-live-line"});
    /** @param {string} name @param {number} size @param {number} step @param {string} className */
    const block = (name, size, step, className = "fd-white") => {
      const value = amount(size > 40 ? "fd-bold" : ""), of = label("", "fd-label");
      attr(value.el, {y: step, "font-size": size}); attr(of, {y: step + 22, "font-size": 14});
      const el = draw("g", {}, draw("text", {class: className, "font-size": 16}, name), value.el, of);
      /** @param {number} x @param {number} y @param {Cell} cell @param {string} [more] */
      const show = (x, y, cell, more = "") => { attr(el, {transform: `translate(${x} ${y})`}); value.show(cell); set(of, more); };
      return {el, show};
    };
    const left = block("RAM left, estimate", 42, 44), pages = block("Mapped file pages", 16, 21, "fd-label"), ram = block("RAM used", 28, 31), graphics = block("GTT used", 20, 26), swaps = block("Swap used", 20, 26);
    const part = draw("text", {class: "fd-label", "font-size": 14, y: 68}, "part of RAM used");
    graphics.el.append(part);
    host.append(draw("svg", {viewBox: "0 0 594 402", role: "img", "aria-label": "Memory"},
      draw("defs", {}, draw("pattern", {id: "fd-hatch", width: 9, height: 9, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)"}, draw("path", {d: "M0 0V9", stroke: "#56626B", "stroke-width": 2.4})),
        draw("clipPath", {id: "fd-ram"}, draw("path", {d: tank(X, TOP, WIDE)})), draw("clipPath", {id: "fd-swap"}, swapClip)),
      ticks, scale, draw("g", {"clip-path": "url(#fd-ram)"}, used, mapped, gtt, levels), outline, leaders, span, left.el, pages.el, ram.el, graphics.el,
      draw("g", {"clip-path": "url(#fd-swap)"}, swap, swapLevel), swapOutline, swaps.el));
    let drawn = 0;
    /** @param {Model["host"]} host */
    return ({ram: r, gtt: g, swap: s, mapped: m, left: free}) => {
      const total = r?.total ?? 0;
      /** @param {number} bytes */
      const y = bytes => Math.round(BOTTOM - (total ? Math.min(1, bytes / total) : 0) * TALL);
      if (total && drawn !== total) {
        drawn = total;
        const step = stepOf(total / GIB) * GIB, marks = [];
        for (let bytes = 0; bytes < total * .95; bytes += step) marks.push(bytes);
        marks.push(total);
        attr(ticks, {d: marks.map(bytes => `M${X - 14} ${y(bytes)}h8`).join("")});
        scale.replaceChildren(...marks.map(bytes => draw("text", {x: X - 19, y: y(bytes) + 5}, bytes === total ? gib(bytes) : number(bytes / GIB))));
      }
      const usedAt = y(r?.used ?? 0), takenAt = y((r?.used ?? 0) + (free === null ? 0 : (r?.total ?? 0) - (r?.used ?? 0) - free)), gttAt = y(g?.used ?? 0);
      attr(used, {y: usedAt, height: BOTTOM - usedAt}); attr(mapped, {y: takenAt, height: Math.max(0, usedAt - takenAt)}); attr(gtt, {y: gttAt, height: r && g ? BOTTOM - gttAt : 0});
      attr(levels, {d: (r ? `M${X} ${usedAt}h${WIDE}` : "") + (r && g ? `M${X} ${gttAt}h142` : "")});
      // Labels sit at their level, pushed apart when levels crowd together.
      const ramY = Math.min(BOTTOM - 56, Math.max(TOP + 176, usedAt + 16)), pagesY = Math.min(ramY - 52, Math.max(TOP + 122, (usedAt + takenAt) / 2)), leftY = Math.max(TOP + 16, Math.min(pagesY - 80, (TOP + takenAt) / 2 - 20)), edge = X + WIDE;
      left.show(NOTE, leftY, {label: "", value: free, text: gib(free), unit: "GiB", warn: free !== null && free < total * .1});
      pages.show(NOTE, pagesY, {label: "", value: m, text: gib(m), unit: "GiB"});
      ram.show(NOTE, ramY, {label: "", value: r?.used ?? null, text: gib(r?.used), unit: "GiB"}, r ? `of ${gib(r.total)} GiB` : "");
      attr(span, {d: free === null ? "" : `M${edge + 10} ${TOP}h14M${edge + 10} ${takenAt}h14M${edge + 17} ${TOP}V${takenAt}`});
      attr(leaders, {d: r ? `M${edge + 6} ${usedAt}h10L${NOTE - 8} ${ramY - 5}` + (usedAt - takenAt > 3 ? `M${edge + 6} ${(usedAt + takenAt) / 2}h10L${NOTE - 8} ${pagesY - 5}` : "") : ""});
      const inside = BOTTOM - gttAt > 98; // Else the label stands in the free part above every level.
      attr(graphics.el, {class: inside ? "" : "fd-halo"});
      graphics.show(X + 14, inside ? gttAt + 25 : Math.max(TOP + 18, Math.min(gttAt, takenAt) - 80), {label: "", value: g?.used ?? null, text: gib(g?.used), unit: "GiB"}, g ? `of ${gib(g.total)} GiB` : "");
      const swapTop = Math.max(TOP + 90, y(s?.total ?? total / 2)), swapAt = Math.round(BOTTOM - (s ? s.used / s.total : 0) * (BOTTOM - swapTop)), shape = tank(SWAP, swapTop, SWAP_WIDE);
      attr(swapOutline, {d: shape}); attr(swapClip, {d: shape}); attr(swap, {y: swapAt, height: BOTTOM - swapAt}); attr(swapLevel, {d: s ? `M${SWAP} ${swapAt}h${SWAP_WIDE}` : ""});
      swaps.show(SWAP, swapTop - 60, {label: "", value: s?.used ?? null, text: gib(s?.used), unit: "GiB"}, s ? `of ${gib(s.total)} GiB` : "");
    };
  }

  /** Eight small charts on two shared time axes. @param {Element} host */
  function trends(host) {
    const W = 1000, H = 100;
    const groups = [0, 1].map(() => {
      const grid = draw("svg", {class: "fd-grid", viewBox: `0 0 ${W} 10`, preserveAspectRatio: "none", "aria-hidden": "true"}), axis = h("div", "fd-axis");
      const lanes = [0, 1, 2, 3].map(() => {
        const names = h("div", "fd-lane-names"), high = h("span", "fd-m"), low = h("span", "fd-m"), areas = [0, 1].map(index => draw("path", {class: index ? "fd-inner" : "fd-body"})), lines = [0, 1].map(index => draw("path", {class: `fd-line fd-line-${index}`}));
        const caution = draw("rect", {class: "fd-caution", width: W}), limit = draw("path", {class: "fd-limit", d: `M0 1H${W}`});
        return {names, high, low, areas, lines, caution, limit, el: h("div", "fd-lane", names, h("div", "fd-lane-scale", high, low), h("div", "fd-plot", /** @type {any} */ (draw("svg", {viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true"}, caution, limit, ...areas, ...lines))))};
      });
      host.append(h("div", "fd-lanes", ...lanes.map(lane => lane.el), h("div", "fd-gridbox", /** @type {any} */ (grid)), axis));
      return {grid, axis, lanes};
    });
    /** @type {unknown} */
    let drawn;
    /** @param {Model} model @param {Lane[]} shown @param {string} what */
    return (model, shown, what) => {
      const half = shown.length / 2, fresh = drawn !== model.lines.gpu || host.getAttribute("data-what") !== what;
      drawn = model.lines.gpu;
      attr(host, {"data-what": what});
      groups.forEach(({grid, axis, lanes}, side) => {
        if (fresh) {
          const marks = model.history ? strixDraw.ticks(model, 6) : [], minor = model.history ? strixDraw.ticks(model, 18) : [];
          grid.replaceChildren(...[...minor, ...marks].map(({share}, index) => draw("path", {class: index < minor.length ? "" : "fd-major", d: `M${(share * W).toFixed(1)} 0V10`})));
          list(axis, marks, () => marks.map(({time, share}) => Object.assign(h("span", "fd-m", clock(time)), {style: `left:${(share * 100).toFixed(2)}%`})));
        }
        lanes.forEach(({el, names, high, low, areas, lines, caution, limit}, index) => {
          const lane = index < half ? shown[side * half + index] : undefined;
          el.hidden = !lane;
          if (!lane) return;
          const {min = 0, max, scale = number} = lane;
          list(names, lane.names, () => lane.names.map((cell, order) => {
            const value = h("span", "fd-m", cell.text ?? number(cell.value)), row = h("p", "", lane.names.length > 1 && h("i", `fd-sample fd-sample-${order}`), h("span", "fd-lane-name", cell.label), h("span", "fd-lane-value", value, h("span", "fd-unit", unitOf(cell))));
            value.dataset.tone = tone(cell);
            return row;
          }));
          names.classList.toggle("fd-pair", lane.names.length > 1);
          if (!fresh) return;
          set(high, scale(max)); set(low, scale(min));
          areas.forEach((area, order) => attr(area, {d: strixDraw.area(lane.lines[order] ?? [], {w: W, h: H, max, min})}));
          lines.forEach((line, order) => attr(line, {d: strixDraw.line(lane.lines[order] ?? [], {w: W, h: H, max, min})}));
          attr(caution, {height: lane.limit ? (100 - 90) / (max - min) * H : 0}); attr(limit, {opacity: lane.limit ? 1 : 0});
        });
      });
    };
  }

  // --- What the displays say ------------------------------------------------------------------------------------
  const STATES = {stopped: "Stopped", starting: "Starting", ready: "Ready", stopping: "Stopping", clearing: "Clearing cache", releasing: "Releasing idle KV"};
  /** @param {Model} model */
  const watched = model => model.monitoring === "on" || model.monitoring === "partial";
  /** @param {Model} model @returns {(reading: Reading) => Cell} */
  const cellOf = model => ({label: name, note, value, unit, detail}) => ({label: name, value, unit, note: capital(value === null && !watched(model) ? "monitoring is off" : [note, detail].filter(Boolean).join(", "))});
  /** @param {number|null} bytes @param {string} name @param {string} [note] @returns {Cell} */
  const gibCell = (bytes, name, note = "") => ({label: name, value: bytes, text: gib(bytes), unit: "GiB", note});
  /** On a gauge the value is in GiB too, like its scale. @param {number|null} bytes @param {string} name @param {string} note @returns {Cell} */
  const gibDial = (bytes, name, note) => ({...gibCell(bytes, name, note), value: bytes === null ? null : bytes / GIB});
  /** @param {number|null} bytes @param {string} name @returns {Cell} */
  const diskCell = (bytes, name) => ({label: name, value: bytes === null ? null : bytes / MIB, unit: "MiB/s"});

  /** What the primary display shows in each state. @param {Model} model @returns {{state: Engine["state"]|"none", title: string, lamp: string, weights: string, dials: [Dial, Dial], cells: Cell[]}} */
  function primary(model) {
    const {running, host, lines} = model, cell = cellOf(model), highNote = `Highest in ${model.rangeLabel}`;
    const disk = [diskCell(host.diskRead, "Disk read"), diskCell(host.diskWrite, "Disk write")];
    /** @type {Dial} */
    const graphics = {cell: gibDial(host.gtt?.used ?? null, "GTT used", "Part of RAM used"), max: host.gtt ? Number(gib(host.gtt.total)) : 100, high: highest(divide(lines.gtt, GIB), host.gtt && host.gtt.used / GIB), highNote, notch: gibCell(host.ram?.used ?? null, "RAM used")};
    /** @type {Dial} */
    const room = {cell: gibDial(host.available, "RAM available", running ? `Rises as ${running.name} frees memory` : "Room for an engine"), max: host.ram ? Number(gib(host.ram.total)) : 125, high: null, highNote, notch: gibCell(host.swap?.used ?? null, "Swap used")};
    const quiet = [...disk, gibCell(host.mapped, "Mapped file pages"), running ? gibCell(host.left, "RAM left, estimate") : gibCell(model.engines.reduce((sum, engine) => sum + engine.cache, 0), "Prompt caches"), {label: "GPU processes", value: host.users.length || null}];
    if (!running) return {state: "none", title: "No engine running", lamp: "off", weights: "", dials: [room, graphics], cells: quiet};
    const {phase, elapsed, usualLoad} = running, common = {state: phase, title: running.name, weights: running.weights, lamp: phase === "ready" ? "on" : "half"};
    if (phase === "starting") {
      const left = elapsed !== null && usualLoad !== null ? Math.max(0, usualLoad - elapsed) : null;
      return {...common, cells: quiet, dials: [{
        cell: {label: "Loading", unit: "s", value: elapsed, text: elapsed === null ? "—" : String(Math.floor(elapsed)), note: usualLoad === null ? "First start with these weights" : elapsed !== null && elapsed > usualLoad ? "Longer than last time" : `Took ${duration(usualLoad)} last time`},
        max: top([usualLoad && usualLoad * 1.2, elapsed], 30), high: usualLoad, highNote: "Last time", notch: {label: "Time left, estimate", value: left, text: left === null ? "—" : left ? String(Math.ceil(left)) : "Any moment", unit: left ? "s" : ""},
      }, graphics]};
    }
    if (phase === "stopping") return {...common, dials: [room, graphics], cells: quiet};
    const decode = cell(running.decode), crucible = running.id === "crucible", requests = running.processing.value;
    if (decode.value === null && requests === 0) decode.note = "No request running";
    return {...common, dials: [
      {cell: decode, max: top([...lines.decode, running.decode.value], 150), high: highest(lines.decode, running.decode.value), highNote, notch: cell(crucible ? running.hits : running.acceptance)},
      // Crucible reports no prefill speed, so its second gauge is the share of accepted drafts.
      crucible ? {cell: {...cell(running.acceptance), label: "Drafts accepted"}, max: 100, high: highest(lines.acceptance, running.acceptance.value), highNote, notch: {label: `${running.prefill.label}, not reported`, value: null}}
        : {cell: cell(running.prefill), max: top([...lines.prefill, running.prefill.value], 5000), high: highest(lines.prefill, running.prefill.value), highNote, notch: cell(running.hits)},
    ], cells: [{...cell({...running.pool, detail: running.pool.unit ? "" : running.pool.detail}), warn: (running.pool.share ?? 0) > .9}, {label: "Requests", value: requests, unit: "running", note: requests === null ? "" : `${number(running.deferred.value)} waiting`}, cell(running.wait), ...running.extras.map(cell), ...disk].slice(0, 5)};
  }
  /** @param {Model} model */
  const stale = model => model.stale && watched(model);

  /** @param {Model} model @returns {Lane[]} */
  function lanes({running, host, lines}) {
    const watts = {names: [{label: "Power", value: host.power, unit: "W"}], lines: [lines.power], max: top([...lines.power, host.power], 120)};
    const hot = {names: [{label: "CPU temp", value: host.cpuTemp, unit: "°C"}, {label: "GPU temp", value: host.gpuTemp, unit: "°C"}], lines: [lines.cpuTemp, lines.gpuTemp], min: 40, max: 100, limit: true};
    const ram = {names: [{...gibCell(host.ram?.used ?? null, "RAM used")}, gibCell(host.gtt?.used ?? null, "GTT used")], lines: [lines.ram, lines.gtt], max: host.ram?.total ?? 128 * GIB, scale: gib};
    const gpu = {names: [{label: "GPU busy", value: host.gpu, unit: "%"}], lines: [lines.gpu], max: 100}, cpu = {names: [{label: "CPU busy", value: host.cpu, unit: "%"}], lines: [lines.cpu], max: 100};
    const read = divide(lines.diskRead, MIB), write = divide(lines.diskWrite, MIB), disk = {names: [diskCell(host.diskRead, "Disk read"), diskCell(host.diskWrite, "Disk write")], lines: [read, write], max: top([...read, ...write], 10)};
    if (!running || !["ready", "releasing"].includes(running.phase)) return [cpu, disk, ram, gpu, watts, hot];
    /** @param {Reading} reading @param {Line} line @param {number} max @returns {Lane} */
    const own = ({label: name, value, unit}, line, max) => ({names: [{label: name, value, unit}], lines: [line], max});
    const decode = own(running.decode, lines.decode, top([...lines.decode, running.decode.value], 150));
    return [decode, ...(running.id === "crucible" ? [own({...running.acceptance, label: "Drafts accepted"}, lines.acceptance, 100), disk] : [own(running.prefill, lines.prefill, top([...lines.prefill, running.prefill.value], 5000)), own(running.pool, lines.pool, 100)]), ram, gpu, cpu, watts, hot];
  }

  /** The pool as remaining range where the engine reports tokens, else as its own share or count. @param {Running|null} running @returns {{title: string, big: Cell, small: Cell, share: number|null, marks: string[]}} */
  function range(running) {
    if (!running) return {title: "Context pool", big: {label: "", value: null, text: ""}, small: {label: "", value: null, text: "No engine running"}, share: null, marks: []};
    const {pool} = running, tokens = pool.detail.match(/^([\d,]+) of ([\d,]+) tokens$/)?.slice(1).map(part => Number(part.replaceAll(",", "")));
    if (tokens) {
      const [used, total] = tokens;
      return {title: pool.label, big: {label: "", value: total - used, unit: "tokens left", warn: used > total * .9}, small: {label: "", value: used, unit: `of ${number(total)} used`}, share: used / total,
        marks: [0, .25, .5, .75, 1].map(part => part * total / 1024).map(k => k >= 1024 && k % 1024 === 0 ? `${k / 1024}M` : k ? `${number(k)}K` : "0")};
    }
    return {title: pool.label, big: {label: "", value: pool.value, unit: [pool.unit, pool.note].filter(Boolean).join(" ")}, small: {label: "", value: pool.detail ? 0 : null, text: pool.detail}, share: pool.share, marks: pool.unit === "%" ? ["0", "25", "50", "75", "100"] : []};
  }

  // --- Page -------------------------------------------------------------------------------------------------------
  /** @param {string} id */
  const engineMarkup = id => `<article class="fd-engine" data-engine="${id}">
    <div class="fd-info">
      <header><h2></h2><p class="fd-state"><i class="fd-lamp"></i><span></span></p><p class="fd-since"></p></header>
      <dl class="fd-rows"></dl>
      <p class="fd-next">For the next start</p>
      <div class="fd-vision" data-place="vision:${id}"></div>
      <div class="fd-weights" data-place="weights:${id}"></div>
      <div class="fd-hints" data-place="hint:${id}${id === "crucible" ? ",exl3,released" : ""}"></div>
      <dl class="fd-planned"></dl>
    </div>
    <svg class="fd-lever" width="48" height="152" role="img">
      <path d="M10 22h28v108h-28z" fill="#07090A" stroke="#363D43" stroke-width="2"/>
      <text x="24" y="13" text-anchor="middle">RUN</text><text x="24" y="149" text-anchor="middle">OFF</text>
      <g class="fd-handle"><path class="fd-grip" d="M2 5l5 -5h34l5 5v16l-5 5h-34l-5 -5z"/><path class="fd-bar" d="M10 6h28v7h-28z"/><path class="fd-ribs" d="M10 17.5h28M10 21.5h28"/></g>
    </svg>
    <div class="fd-keys" data-place="start:${id}${id === "halogen" ? ",npu" : ""},settings:${id}${id === "crucible" ? ",release" : ""}"></div>
  </article>`;
  const MARKUP = `<div class="fd">
    <header class="fd-head">
      <h1>Strix Halo</h1>
      <div class="fd-caution-panel" data-place="messages"></div>
      <div class="fd-tools"><label class="fd-legend fd-theme">Theme</label><span data-place="themes"></span><span data-place="details"></span><span class="fd-legend">Updated</span><div class="fd-glass fd-clock fd-m" data-place="updated"></div><span data-place="logs"></span></div>
    </header>
    <section class="fd-engines" aria-label="Engines"><div class="fd-glass fd-engine-glass"></div>
      ${ENGINES.map(engineMarkup).join("")}
      <div class="fd-stop" data-place="stop"></div><p class="fd-rule">Run one at a time. Stop before switching.</p>
    </section>
    <section class="fd-primary" aria-label="Running engine"><div class="fd-glass">
      <header class="fd-lead"><h2></h2><p class="fd-state"><i class="fd-lamp"></i><span></span></p><p class="fd-about"></p></header>
      <div class="fd-gauges"><div></div><div></div></div>
      <div class="fd-tapes"></div>
      <div class="fd-cells"></div>
    </div></section>
    <section class="fd-systems" aria-label="Memory and checks"><div class="fd-glass">
      <h2>Memory</h2><div class="fd-memory"></div>
      <div class="fd-pool"><h2></h2><p class="fd-big fd-m"><span></span><span class="fd-unit"></span></p><p class="fd-small fd-m"><span></span><span class="fd-unit"></span></p>
        <div class="fd-range"><i></i></div><div class="fd-range-marks fd-m"></div></div>
      <div class="fd-lists"><div><h3>GPU use by process</h3><table class="fd-users"><tbody></tbody></table></div><div><h3>Checks</h3><dl class="fd-checks"></dl></div></div>
      <div class="fd-npu"><h3>NPU</h3><p></p></div>
      <div class="fd-caches"><h3>Prompt caches</h3>${ENGINES.map(() => `<div><p></p><p class="fd-m"><span></span><span class="fd-unit"></span></p></div>`).join("")}</div>
    </div><div class="fd-bezel fd-clear">${ENGINES.map(id => `<span data-place="clear:${id}"></span>`).join("")}</div></section>
    <section class="fd-trends" aria-label="Trends"><div class="fd-glass"><div class="fd-offline" data-place="offline"></div><div class="fd-charts"></div></div>
      <div class="fd-bezel"><span class="fd-legend">Range</span><span data-segments="range"></span>
        <span class="fd-monitoring"><span class="fd-legend">Monitoring</span><span class="fd-state"><i class="fd-lamp"></i><span></span></span><span data-place="monitor"></span></span>
        <span class="fd-legend">Refresh</span><span class="fd-refresh" data-segments="refresh"></span></div></section>
    <section class="fd-log" aria-label="Log"><div class="fd-glass"><header><h2>Log</h2><span data-place="follow"></span></header><div class="fd-logbox" data-ok data-place="log"></div></div><div class="fd-bezel" data-place="tabs"></div></section>
  </div>`;

  strixThemes.register({id: "flight-deck", name: "Flight deck", script: "flight-deck", mount(root, kit) {
    root.innerHTML = MARKUP;
    for (const slot of root.querySelectorAll("[data-place]")) for (const name of (slot.getAttribute("data-place") ?? "").split(",")) kit.place(name, slot);
    for (const slot of root.querySelectorAll("[data-segments]")) kit.segments(/** @type {"range"|"refresh"} */ (slot.getAttribute("data-segments")), slot);
    const page = pick(root, ".fd"), rows = new Map([...root.querySelectorAll("article")].map(el => [el.dataset.engine, el]));
    const heading = pick(root, ".fd-lead"), dials = [...root.querySelectorAll(".fd-gauges > div")].map(gauge), tapes = pick(root, ".fd-tapes"), cells = pick(root, ".fd-cells");
    const gpu = tape(tapes, "GPU busy", "%"), cpu = tape(tapes, "CPU busy", "%"), gpuTemp = tape(tapes, "GPU temp", "°C", {min: 40, limit: true}), cpuTemp = tape(tapes, "CPU temp", "°C", {min: 40, limit: true}), power = tape(tapes, "Power", "W");
    const slots = Array.from({length: 5}, () => {
      const name = h("p", "fd-white"), value = h("span", "fd-m"), unit = h("span", "fd-unit"), note = h("p", "fd-note");
      cells.append(h("div", "", name, h("p", "", value, unit), note));
      return {name, value, unit, note};
    });
    const tanks = memory(pick(root, ".fd-memory")), charts = trends(pick(root, ".fd-charts"));
    const pool = pick(root, ".fd-pool"), users = pick(root, ".fd-users tbody"), checks = pick(root, ".fd-checks"), npu = pick(root, ".fd-npu"), caches = [...root.querySelectorAll(".fd-caches > div")], monitoring = pick(root, ".fd-monitoring .fd-state");
    /** @param {Check} check */
    const verdict = ({ok}) => Object.assign(h("dd", ok === null ? "fd-na" : ok ? "fd-ok" : "fd-bad", ok === null ? "—" : ok ? "OK" : "Failed"));

    /** @param {Model} model */
    function engines(model) {
      const {running} = model;
      attr(page, {"data-running": running?.id ?? "none"});
      for (const engine of model.engines) {
        const row = rows.get(engine.id);
        if (!row) continue;
        const mine = running?.id === engine.id ? running : null, phase = mine?.phase ?? engine.phase;
        attr(row, {"data-phase": phase, "data-lead": String(!!mine)});
        set(pick(row, "h2"), engine.name);
        set(pick(row, ".fd-state span"), STATES[phase]);
        attr(pick(row, ".fd-lever"), {"aria-label": `${engine.name} lever: ${phase === "stopped" || phase === "stopping" || phase === "clearing" ? "off" : "run"}`});
        set(pick(row, ".fd-since"), mine && mine.phase !== "stopping" && mine.elapsed !== null ? `${mine.phase === "starting" ? "Starting" : "Running"} ${duration(mine.elapsed)}, since ${clock(model.now - mine.elapsed)}` : "");
        /** @type {[string, string][]} */
        const own = mine ? [["Image input", mine.vision], ...mine.settings] : [], found = mine?.checks ?? [], dl = pick(row, ".fd-rows");
        list(dl, [own, found], () => [...own.flatMap(([name, value]) => [h("dt", "", name || "Setting"), h("dd", "", value)]), ...found.flatMap(check => [h("dt", "", check.name), verdict(check)])]);
        dl.classList.toggle("fd-many", own.length + found.length > 11);
        pick(row, ".fd-planned").classList.toggle("fd-many", engine.settings.length > 6);
        list(pick(row, ".fd-planned"), engine.settings, () => engine.settings.map(([name, value]) => h("div", "", h("dt", "", name), h("dd", "", value))));
      }
    }

    /** @param {Model} model */
    function systems(model) {
      const {running, host} = model, {title, big, small, share, marks} = range(running);
      tanks(host);
      set(pick(pool, "h2"), title);
      for (const [selector, cell] of /** @type {[string, Cell][]} */ ([[".fd-big", big], [".fd-small", small]])) {
        const el = pick(pool, selector);
        set(/** @type {Element} */ (el.firstElementChild), cell.text ?? number(cell.value)); set(/** @type {Element} */ (el.lastElementChild), unitOf(cell)); el.dataset.tone = tone(cell);
      }
      pick(pool, ".fd-range").hidden = pick(pool, ".fd-range-marks").hidden = !marks.length;
      pick(pool, ".fd-range i").style.width = `${((share ?? 0) * 100).toFixed(2)}%`;
      pick(pool, ".fd-range i").hidden = share === null;
      list(pick(pool, ".fd-range-marks"), marks, () => marks.map(mark => h("span", "", mark)));
      list(users, host.users, () => host.users.length ? host.users.map(user => h("tr", "", h("td", "", user.name), h("td", "fd-m", number(user.busy), h("span", "fd-unit", "%")), h("td", "fd-m", user.memory === null ? "—" : number(user.memory / GIB), h("span", "fd-unit", "GiB")))) : [h("tr", "", h("td", "fd-na", watched(model) ? "None" : "—"))]);
      list(checks, host.checks, () => host.checks.flatMap(check => [h("dt", "", check.name), verdict(check)]));
      npu.hidden = !model.npu;
      if (model.npu) {
        const {busy, power: watts, queued, models} = model.npu;
        list(pick(npu, "p"), model.npu, () => [h("span", "fd-m fd-ok", number(busy)), h("span", "fd-unit", "% busy"), h("span", "fd-m fd-ok", number(watts)), h("span", "fd-unit", "W"), h("span", "fd-m fd-ok", number(queued)), h("span", "fd-unit", "queued"), h("span", "fd-models", models.join(", "))]);
      }
      model.engines.forEach((engine, index) => {
        const [name, value] = caches[index].children, bytes = engine.cache, [figure, unit] = value.children;
        set(name, engine.name); set(figure, bytes ? number(bytes / GIB) : "0"); set(unit, bytes ? "GiB" : "B");
        attr(value, {"data-tone": bytes ? "live" : "none"});
      });
    }

    const log = byId("log");
    let enlarged = false, following = true;
    return model => {
      // Enlarging rewraps the log; stay at its end if it was there.
      const open = document.documentElement.hasAttribute("data-log-open");
      if (open !== enlarged && following) log.scrollTop = log.scrollHeight;
      enlarged = open; following = follow.checked;
      const {running, host, lines} = model, show = primary(model), size = matchMedia("(min-width: 1680px)").matches ? GEOMETRY.wide : GEOMETRY.compact;
      engines(model);
      attr(page, {"data-state": show.state, "data-stale": String(stale(model)), "data-sensors": String(!!native)});
      heading.dataset.lamp = show.lamp;
      set(pick(heading, "h2"), show.title);
      set(pick(heading, ".fd-state span"), running && stale(model) ? "Readings out of date" : running ? STATES[running.phase] : "Choose weights, then press Start. One engine runs at a time.");
      const about = pick(heading, ".fd-about");
      list(about, [show.weights, !running], () => running ? [h("span", "fd-legend", "Weights"), show.weights] : []);
      show.dials.forEach((dial, index) => dials[index](dial, size[index]));
      slots.forEach(({name, value, unit, note}, index) => {
        const cell = show.cells[index];
        set(name, cell?.label ?? ""); set(value, cell ? cell.text ?? number(cell.value) : ""); set(unit, unitOf(cell)); set(note, cell?.note ?? "");
        value.dataset.tone = cell ? tone(cell) : "none";
      });
      gpu(host.gpu, 100, highest(lines.gpu, host.gpu)); cpu(host.cpu, 100, highest(lines.cpu, host.cpu));
      gpuTemp(host.gpuTemp, 100, highest(lines.gpuTemp, host.gpuTemp)); cpuTemp(host.cpuTemp, 100, highest(lines.cpuTemp, host.cpuTemp));
      power(host.power, top([...lines.power, host.power], 120), highest(lines.power, host.power));
      systems(model);
      charts(model, lanes(model), `${running?.id}/${running?.phase}/${model.rangeLabel}/${model.history}`);
      set(pick(monitoring, "span"), capital(model.monitoring));
      monitoring.dataset.monitoring = model.monitoring;
    };
  }});
})();
