// @ts-check
/** Drawing and formatting shared by the themes. Angles are degrees clockwise from 12 o'clock. */
const strixDraw = (() => {
  const GIB = 1024 ** 3;
  /** @param {number} value */
  const fixed = value => Number(value.toFixed(2));
  /** Break the line at gaps instead of drawing across them. A single sample still shows as a short dash.
   * @param {Line} values @param {{w: number, h: number, max: number, min?: number}} box */
  function runs(values, {w, h, max, min = 0}) {
    /** @type {[number, number][][]} */
    const found = [];
    /** @type {[number, number][]} */
    let run = [];
    const step = w / Math.max(1, values.length - 1);
    values.forEach((value, index) => {
      if (value === null) { if (run.length) found.push(run); run = []; return; }
      run.push([fixed(index * step), fixed(h - (Math.min(max, Math.max(min, value)) - min) / (max - min || 1) * h)]);
    });
    if (run.length) found.push(run);
    return found.map(points => points.length > 1 ? points : /** @type {[number, number][]} */ ([[Math.max(0, points[0][0] - step / 2), points[0][1]], [Math.min(w, points[0][0] + step / 2), points[0][1]]]));
  }
  /** @param {number} cx @param {number} cy @param {number} r @param {number} degrees @returns {[number, number]} */
  const polar = (cx, cy, r, degrees) => [fixed(cx + r * Math.sin(degrees * Math.PI / 180)), fixed(cy - r * Math.cos(degrees * Math.PI / 180))];
  return {
    polar,
    /** @param {Line} values @param {{w: number, h: number, max: number, min?: number}} box */
    line: (values, box) => runs(values, box).map(run => "M" + run.map(point => point.join(" ")).join("L")).join(""),
    /** The same line closed down to the baseline. @param {Line} values @param {{w: number, h: number, max: number, min?: number}} box */
    area: (values, box) => runs(values, box).map(run => `M${run[0][0]} ${box.h}L${run.map(point => point.join(" ")).join("L")}L${run[run.length - 1][0]} ${box.h}Z`).join(""),
    /** @param {number} cx @param {number} cy @param {number} r @param {number} from @param {number} to */
    arc(cx, cy, r, from, to) {
      const [x1, y1] = polar(cx, cy, r, from), [x2, y2] = polar(cx, cy, r, to);
      return `M${x1} ${y1}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${x2} ${y2}`;
    },
    /** @param {number} cx @param {number} cy @param {number} inner @param {number} outer @param {number} from @param {number} to */
    ring(cx, cy, inner, outer, from, to) {
      const [ax, ay] = polar(cx, cy, outer, from), [bx, by] = polar(cx, cy, outer, to), [ex, ey] = polar(cx, cy, inner, to), [dx, dy] = polar(cx, cy, inner, from), large = Math.abs(to - from) > 180 ? 1 : 0;
      return `M${ax} ${ay}A${outer} ${outer} 0 ${large} 1 ${bx} ${by}L${ex} ${ey}A${inner} ${inner} 0 ${large} 0 ${dx} ${dy}Z`;
    },
    /** A round scale maximum that is at least `floor` and leaves the data room. @param {Line} values @param {number} floor */
    top(values, floor) {
      const peak = values.reduce((/** @type {number} */ best, value) => Math.max(best, value ?? 0), 0);
      if (peak <= floor) return floor;
      const unit = 10 ** Math.floor(Math.log10(peak));
      return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(step => step * unit).find(step => step >= peak) ?? peak;
    },
    /** A reading as text: 120, 2,890, 87.7, 0.4; an em dash when unavailable. @param {number|null|undefined} value */
    number: value => value === null || value === undefined ? "—" : Math.abs(value) >= 1000 ? Math.round(value).toLocaleString("en-US") : String(Number(value.toFixed(Math.abs(value) < 1 ? 2 : Math.abs(value) < 100 ? 1 : 0))),
    /** @param {number|null|undefined} bytes */
    gib: bytes => bytes === null || bytes === undefined ? "—" : (bytes / GIB).toFixed(1),
    /** @param {number|null|undefined} bytes */
    mib: bytes => bytes === null || bytes === undefined ? "—" : (bytes / 1048576).toFixed(1),
    /** @param {number} seconds Unix time. @param {boolean} [withSeconds] */
    clock: (seconds, withSeconds = false) => new Date(seconds * 1000).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit", ...(withSeconds ? {second: "2-digit"} : {})}),
    /** Running time in words: 45 s, 34 min, 2 h 5 min. @param {number|null} seconds */
    duration: seconds => seconds === null ? "—" : seconds < 60 ? `${Math.round(seconds)} s` : seconds < 3600 ? `${Math.floor(seconds / 60)} min` : `${Math.floor(seconds / 3600)} h ${Math.floor(seconds % 3600 / 60)} min`,
    /** Whole-minute marks inside the shown range, about `count` of them. @param {Model} model @param {number} count */
    ticks(model, count) {
      const span = model.end - model.start, every = [60, 120, 300, 600, 900, 1800, 3600, 7200].find(step => span / step <= count) ?? 7200;
      const marks = [];
      for (let time = Math.ceil(model.start / every) * every; time <= model.end; time += every) marks.push({time, share: (time - model.start) / span});
      return marks;
    },
    /** Element shorthand for SVG. @param {string} tag @param {Record<string, string|number>} [attributes] @param {...(Node|string)} children */
    svg(tag, attributes = {}, ...children) {
      const el = svg(tag, attributes);
      el.append(...children);
      return el;
    },
  };
})();
