// Sample data shared by every concept, so they show the same moment and can be compared fairly.
// One simulated 15-minute coding session: Pi sends requests to Halogen, runs tools between them, and one request
// is still generating at "now" (14:32:08). Every series is derived from that same list of requests.
// Speeds, memory sizes and labels follow this repo's docs; the session itself is invented.
(() => {
  /** Small seeded generator: the same picture on every load. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const SPAN = 900, STEP = 3, COUNT = SPAN / STEP + 1, NOW = 14 * 3600 + 32 * 60 + 8;
  const POOL = 262144;
  const random = rng(20);
  const between = (low, high) => low + (high - low) * random();
  const clock = seconds => {
    const s = Math.round(seconds), pad = value => String(value).padStart(2, "0");
    return `${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  };

  // --- Requests -----------------------------------------------------------------------------------------------
  /** Seconds relative to now; decode ends at 0 for the request still running. */
  const requests = [];
  const plan = [
    // [idle before, new prompt tokens, generated tokens, decode t/s, acceptance, tool CPU after]
    [0, 11800, 1240, 121, .62, 34], [7, 1150, 620, 118, .60, 12], [6, 2300, 1880, 124, .66, 58], [15, 760, 340, 109, .52, 9],
    [5, 920, 2350, 126, .68, 22], [9, 1900, 760, 115, .57, 67], [19, 540, 410, 108, .50, 8], [6, 1160, 1430, 122, .64, 18],
    [8, 440, 290, 111, .53, 61], [17, 1450, 2120, 125, .67, 11], [58, 7400, 980, 113, .55, 15], [7, 680, 1660, 120, .61, 42],
    [12, 420, 380, 107, .49, 9], [6, 980, 2740, 127, .70, 26], [9, 840, 530, 114, .56, 58], [20, 480, 1190, 119, .60, 12],
    [7, 1460, 1510, 121, .63, 16], [10, 390, 450, 110, .52, 49], [16, 920, 1980, 123, .65, 10], [9, 610, 870, 117, .58, 20],
    [11, 5200, 1320, 118, .59, 36], [13, 350, 260, 106, .48, 8], [5, 1240, 2210, 126, .69, 14], [8, 560, 700, 116, .57, 64],
    [23, 430, 1080, 119, .61, 11], [6, 1720, 1640, 122, .64, 24], [10, 380, 520, 112, .54, 9], [7, 890, 1890, 124, .66, 55],
    [18, 510, 430, 109, .51, 12], [6, 1330, 1750, 123, .65, 17], [12, 640, 1190, 119, .60, 31], [9, 1260, 1510, 121, .63, 44],
    [13, 390, 450, 110, .52, 10], [15, 920, 1980, 123, .65, 22], [12, 1210, 0, 117, .59, 0],
  ];
  // The conversation holds 99,614 tokens (38% of the pool) once the last finished request is counted.
  let held = 99614 - plan.slice(0, -1).reduce((sum, [, fresh, generated]) => sum + fresh + generated, 0);
  // Work out the timing backwards from now, so the running request began 14 seconds ago.
  let t = 0;
  plan.forEach(([gap, fresh, generated, rate, acceptance, toolCpu], index) => {
    t += gap;
    const prefillRate = 4120 - 2300 * Math.exp(-fresh / 1500) + between(-60, 60);
    const running = index === plan.length - 1;
    const first = t + fresh / prefillRate + .25, end = running ? t + 14 : first + generated / rate;
    requests.push({id: 180 + index, start: t, first, end, running, fresh, cached: held, generated: running ? Math.round((end - first) * rate) : generated,
      prefillRate, rate, acceptance, toolCpu});
    held += fresh + generated;
    t = end;
  });
  for (const request of requests) { request.start -= t; request.first -= t; request.end -= t; }
  const visible = requests.filter(request => request.end > -SPAN);
  // --- Series -------------------------------------------------------------------------------------------------
  const times = Array.from({length: COUNT}, (_, index) => -SPAN + index * STEP);
  const phase = at => {
    for (const request of requests) {
      if (at >= request.start && at < request.first) return ["prefill", request];
      if (at >= request.first && at <= request.end) return ["decode", request];
    }
    return ["idle", requests.filter(request => request.end <= at).at(-1)];
  };
  const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
  const window8 = (at, from, to) => overlap(at - 8, at, from, to);

  const decode = times.map((at, index) => {
    let tokens = 0, seconds = 0;
    for (const request of requests) { const s = window8(at, request.first, request.end); seconds += s; tokens += s * request.rate; }
    return seconds > .4 ? tokens / seconds + 2.2 * Math.sin(index * 1.7) + between(-1.4, 1.4) : null;
  });
  const prefill = times.map(at => {
    let tokens = 0, seconds = 0;
    for (const request of requests) { const s = window8(at, request.start, request.first); seconds += s; tokens += s * request.prefillRate; }
    return seconds > .05 ? tokens / seconds : null;
  });
  const generatedPerSecond = times.map(at => requests.reduce((sum, request) => sum + window8(at, request.first, request.end) * request.rate, 0) / 8);
  const acceptance = times.map((at, index) => {
    let weight = 0, sum = 0;
    for (const request of requests) { const s = window8(at, request.first, request.end); weight += s; sum += s * request.acceptance; }
    return weight > .4 ? sum / weight + .022 * Math.sin(index * 2.1) + between(-.012, .012) : null;
  });
  const proposed = times.map((at, index) => acceptance[index] === null ? 0 : generatedPerSecond[index] * .86 / acceptance[index]);
  const accepted = times.map((_, index) => acceptance[index] === null ? 0 : generatedPerSecond[index] * .86);
  const pool = times.map(at => {
    const done = requests.filter(request => request.end <= at && !request.running).at(-1);
    return (done ? done.cached + done.fresh + done.generated : requests[0].cached) / POOL;
  });
  const gpu = times.map(at => { const [kind] = phase(at); return kind === "idle" ? between(2, 7) : kind === "prefill" ? between(97, 99.5) : between(94, 98.5); });
  const cpu = times.map(at => {
    const [kind, request] = phase(at);
    if (kind !== "idle") return between(6.5, 10.5);
    const since = request ? at - request.end : 99;
    return request && since < 14 ? Math.max(4, request.toolCpu * (1 - since / 26) + between(-4, 4)) : between(2.5, 5.5);
  });
  const power = [], gpuTemp = [], cpuTemp = [];
  let watts = 24, hot = 52, warm = 55;
  times.forEach((at, index) => {
    const [kind] = phase(at);
    const target = kind === "prefill" ? 119 : kind === "decode" ? 98 : 18 + cpu[index] * .62;
    watts += (target - watts) * .72; power.push(watts + between(-1.6, 1.6));
    hot += ((41 + watts * .27) - hot) * .11; gpuTemp.push(hot + between(-.4, .4));
    warm += ((44 + watts * .24 + cpu[index] * .16) - warm) * .16; cpuTemp.push(warm + between(-.7, .7));
  });
  const available = times.map((at, index) => 81.2 - 2.8 * (index / COUNT) + .25 * Math.sin(index / 9) + between(-.05, .05));
  const gtt = times.map((_, index) => 37.2 + .12 * Math.sin(index / 23) + between(-.02, .02));
  const pressure = times.map((_, index) => Math.max(0, .12 * Math.sin(index / 6) + between(-.1, .22)));
  const diskWrite = times.map(at => requests.reduce((sum, request) => sum + (request.running ? 0 : window8(at, request.end + .5, request.end + 2.2) * (260 + request.generated * .12)), 0) / 8 + between(.1, 1.4));
  const diskRead = times.map(at => requests.reduce((sum, request) => sum + (request.toolCpu > 30 ? window8(at, request.end + 1, request.end + 6) * 58 : 0), 0) / 8 + between(0, .8));

  /** Bend the newest samples so each line ends exactly on the value shown as current. */
  const settle = (values, target, samples = 5) => values.map((value, index) => {
    const from = values.length - 1 - index;
    if (from >= samples || value === null) return value;
    const share = 1 - from / samples;
    return value * (1 - share) + target * share;
  });
  const series = {
    decode: settle(decode, 117), prefill, generated: generatedPerSecond, acceptance: settle(acceptance, .59),
    proposed, accepted, pool: settle(pool, .38, 2), gpu: settle(gpu, 96, 3), cpu: settle(cpu, 9.4, 3),
    power: settle(power, 96.4), gpuTemp: settle(gpuTemp, 66, 24), cpuTemp: settle(cpuTemp, 71, 24),
    available: settle(available, 78.4), gtt: settle(gtt, 37.3), pressure, diskRead, diskWrite,
  };

  // --- Log ----------------------------------------------------------------------------------------------------
  const whole = value => Math.round(value).toLocaleString("en-US");
  const log = requests.slice(-8).flatMap(request => {
    const drafts = Math.round(request.generated * .86), proposals = Math.round(drafts / request.acceptance);
    return [
      [request.start, `request ${request.id} started, ${whole(request.fresh)} new prompt tokens, ${whole(request.cached)} from cache`],
      [request.first, `request ${request.id} read its prompt at ${whole(request.prefillRate)} t/s`],
      ...(request.running ? [] : [
        [request.end, `request ${request.id} finished, ${whole(request.generated)} tokens at ${request.rate.toFixed(1)} t/s, ${whole(drafts)} of ${whole(proposals)} drafts accepted`],
        [request.end + 1.6, `prompt cache saved to SSD, ${whole(260 + request.cached / 620)} MiB`],
      ]),
    ];
  }).map(([at, text]) => [clock(NOW + at), text]);

  // --- Current readings ---------------------------------------------------------------------------------------
  window.DATA = {
    app: "Strix Halo",
    now: {clock: clock(NOW), seconds: NOW},
    range: {selected: "15 min", options: ["15 min", "1 h", "6 h"]},
    refresh: {selected: "2 s", options: ["1 s", "2 s", "5 s", "10 s", "15 s", "30 s"]},
    // Header readings. Work without monitoring. RAM is kernel-accounted: total minus available.
    host: {
      gpuBusy: 96, cpuBusy: 9.4, cpuTemp: 71, gpuTemp: 66, power: 96.4,
      ram: {used: 46.7, total: 125.1, available: 78.4}, gtt: {used: 37.3, total: 105.5}, swap: {used: 3.9, total: 63.9},
      memoryPressure: .2, diskRead: .4, diskWrite: 1.1,
      gpuUsers: [{name: "halogen", busy: 94.1, memory: 35.7}, {name: "kwin_wayland", busy: 1.3, memory: .42}, {name: "firefox", busy: .4, memory: .61}],
      checks: [{name: "Host scrape", ok: true}, {name: "GPU process scrape", ok: true}, {name: "Collectors", ok: true}],
    },
    monitoring: "on",
    rule: "Run one at a time. Stop before switching.",
    engines: [
      {
        id: "halogen", name: "Halogen", state: "ready", startedAt: "13:58", running: "34 min", loadSeconds: 24,
        weights: "Qwen4 35B-A3B · HT5", profiles: 7, vision: true, settingsName: "Halogen settings",
        // The seven choices in Halogen settings, in the order the launcher records them.
        settings: [["Context", "256K"], ["Active slots", "1"], ["Drafting", "DFlash2"], ["KV cache", "8-bit"], ["Prompt cache", "Fast"], ["SSD cache", "16 GiB"], ["Pi effort", "XHigh"]],
        actions: ["Stop Halogen"], cache: "15.2 GiB",
        checks: [{name: "Metrics scrape", ok: true}, {name: "Engine probe", ok: true}],
        readings: {
          decode: {label: "Decode", value: 117, unit: "t/s", note: "last 5 min"},
          prefill: {label: "Prefill", value: 3986, unit: "t/s", note: "new tokens, last 5 min"},
          pool: {label: "Pool occupancy", value: 38, unit: "%", note: "99,614 of 262,144 tokens"},
          cacheHits: {label: "Cache request hit share", value: 92, unit: "%", note: "last 5 min"},
          acceptance: {label: "Draft acceptance share", value: 59, unit: "%", note: "last 5 min"},
          processing: {label: "Requests processing", value: 1, unit: ""},
          deferred: {label: "Requests deferred", value: 0, unit: ""},
          queueWait: {label: "Longest queue wait", value: 0, unit: "s"},
          ramLeft: {label: "RAM left, estimate", value: 54.1, unit: "GiB", of: 125.1},
          mapped: {label: "Mapped file pages", value: 24.3, unit: "GiB", of: 125.1},
        },
      },
      {
        id: "gufo", name: "Gufo", state: "stopped", weights: "QFN · UD-Q4_K_XL", profiles: 13, vision: false, settingsName: "Gufo settings",
        settings: [["Context", "256K"], ["Drafting", "DFlash2"], ["Sessions", "1"], ["RAM cache", "2 GiB"], ["SSD cache", "16 GiB"], ["Pi effort", "XHigh"]],
        actions: ["Start"], cache: "9.8 GiB",
      },
      {
        id: "crucible", name: "Crucible", state: "stopped", weights: "Mistral 5 Nano Preview (95B-A7B)", profiles: 1, vision: true, settingsName: "Nano settings",
        settings: [["Precision", "Packed"], ["Context", "256K"], ["RAM cache", "2 GiB"], ["SSD cache", "Off"], ["Pi effort", "Low"]],
        actions: ["Start"], cache: "0 B",
      },
    ],
    logTabs: ["Halogen", "Gufo", "Crucible", "Prometheus", "Exporter", "Probe"],
    log,
    times, series, requests: visible, span: SPAN, step: STEP,
  };

  // --- Drawing helpers ----------------------------------------------------------------------------------------
  const fixed = value => Number(value.toFixed(2));
  window.draw = {
    rng, clock,
    /** SVG path for a series. null values break the line. {w,h,min,max,step:true for a stepped line} */
    line(values, {w, h, min = 0, max, step = false, x0 = 0, y0 = 0}) {
      let path = "", open = false, previous = 0;
      values.forEach((value, index) => {
        if (value === null || !Number.isFinite(value)) { open = false; return; }
        const x = fixed(x0 + index / (values.length - 1) * w), y = fixed(y0 + h - (value - min) / (max - min) * h);
        path += !open ? `M${x} ${y}` : step ? `L${x} ${previous}L${x} ${y}` : `L${x} ${y}`;
        previous = y; open = true;
      });
      return path;
    },
    /** Same, closed down to the baseline, one closed shape per unbroken run. */
    area(values, {w, h, min = 0, max, step = false, x0 = 0, y0 = 0}) {
      let path = "", run = [];
      const flush = () => {
        if (run.length > 1) {
          let d = `M${run[0][0]} ${fixed(y0 + h)}L${run[0][0]} ${run[0][1]}`;
          for (let i = 1; i < run.length; i++) d += step ? `L${run[i][0]} ${run[i - 1][1]}L${run[i][0]} ${run[i][1]}` : `L${run[i][0]} ${run[i][1]}`;
          path += `${d}L${run.at(-1)[0]} ${fixed(y0 + h)}Z`;
        }
        run = [];
      };
      values.forEach((value, index) => {
        if (value === null || !Number.isFinite(value)) { flush(); return; }
        run.push([fixed(x0 + index / (values.length - 1) * w), fixed(y0 + h - (value - min) / (max - min) * h)]);
      });
      flush();
      return path;
    },
    /** Point on a circle; 0 degrees is 12 o'clock, clockwise. */
    polar: (cx, cy, r, degrees) => [fixed(cx + r * Math.sin(degrees * Math.PI / 180)), fixed(cy - r * Math.cos(degrees * Math.PI / 180))],
    /** Arc stroke path between two angles, same convention. */
    arc(cx, cy, r, from, to) {
      const [x1, y1] = window.draw.polar(cx, cy, r, from), [x2, y2] = window.draw.polar(cx, cy, r, to);
      return `M${x1} ${y1}A${r} ${r} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${x2} ${y2}`;
    },
    /** Filled ring segment between two radii and two angles. */
    ring(cx, cy, inner, outer, from, to) {
      const [ax, ay] = window.draw.polar(cx, cy, outer, from), [bx, by] = window.draw.polar(cx, cy, outer, to);
      const [cx2, cy2] = window.draw.polar(cx, cy, inner, to), [dx, dy] = window.draw.polar(cx, cy, inner, from);
      const large = Math.abs(to - from) > 180 ? 1 : 0;
      return `M${ax} ${ay}A${outer} ${outer} 0 ${large} 1 ${bx} ${by}L${cx2} ${cy2}A${inner} ${inner} 0 ${large} 0 ${dx} ${dy}Z`;
    },
    /** Seconds relative to now (−900…0) to an x position. */
    x: (seconds, w) => fixed((seconds + SPAN) / SPAN * w),
  };
})();
