// Usage: node render.mjs <page.html> <out.png> [WIDTHxHEIGHT=2560x1440] [scale=1]
// Renders one page with the installed headless Chromium, reports console errors, failed files and layout problems.
import {spawn} from "node:child_process";
import {writeFileSync, mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";

const [page, out, size = "2560x1440", scale = "1"] = process.argv.slice(2);
if (!page || !out) { console.error("Usage: node render.mjs <page.html> <out.png> [WxH] [scale]"); process.exit(2); }
const [width, height] = size.split("x").map(Number);
const chrome = `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell`;
const profile = mkdtempSync(join(tmpdir(), "strix-shot-"));
const child = spawn(chrome, ["--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "--disable-gpu",
  "--allow-file-access-from-files", "--force-color-profile=srgb", "about:blank"], {stdio: ["ignore", "ignore", "pipe"]});
const endpoint = await new Promise((done, fail) => {
  let text = "";
  const timer = setTimeout(() => fail(new Error("Chromium did not start: " + text)), 20000);
  child.stderr.on("data", chunk => { text += chunk; const match = text.match(/ws:\/\/\S+/); if (match) { clearTimeout(timer); done(match[0]); } });
});
const socket = new WebSocket(endpoint);
await new Promise(done => socket.addEventListener("open", done, {once: true}));
let serial = 0;
const waiting = new Map(), problems = [];
let loaded;
const load = new Promise(done => { loaded = done; });
socket.addEventListener("message", ({data}) => {
  const message = JSON.parse(data);
  if (message.id) { const {done, fail} = waiting.get(message.id); waiting.delete(message.id); message.error ? fail(new Error(message.error.message)) : done(message.result); return; }
  if (message.method === "Page.loadEventFired") loaded();
  if (message.method === "Runtime.exceptionThrown") problems.push("script error: " + (message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text));
  if (message.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(message.params.type)) problems.push("console: " + message.params.args.map(arg => arg.value ?? arg.description).join(" "));
  if (message.method === "Network.loadingFailed") problems.push("failed to load: " + message.params.errorText);
  if (message.method === "Log.entryAdded" && message.params.entry.level === "error") problems.push("log: " + message.params.entry.text + " " + (message.params.entry.url ?? ""));
});
const send = (method, params = {}, sessionId) => new Promise((done, fail) => { const id = ++serial; waiting.set(id, {done, fail}); socket.send(JSON.stringify({id, method, params, sessionId})); });

try {
  const {targetId} = await send("Target.createTarget", {url: "about:blank"});
  const {sessionId} = await send("Target.attachToTarget", {targetId, flatten: true});
  for (const domain of ["Page", "Runtime", "Network", "Log"]) await send(`${domain}.enable`, {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: Number(scale), mobile: false}, sessionId);
  await send("Page.navigate", {url: /^(https?|file):/.test(page) ? page : "file://" + resolve(page)}, sessionId);
  await load;
  // Let fonts and any entrance finish.
  await send("Runtime.evaluate", {expression: "document.fonts.ready.then(() => new Promise(r => setTimeout(r, Number(document.documentElement.dataset.wait ?? 900))))", awaitPromise: true}, sessionId);
  const {result} = await send("Runtime.evaluate", {returnByValue: true, expression: `(${inspect})(${width}, ${height})`}, sessionId);
  const {data} = await send("Page.captureScreenshot", {format: "png"}, sessionId);
  writeFileSync(out, Buffer.from(data, "base64"));
  console.log(`saved ${out} (${width}x${height} @${scale}x)`);
  if (problems.length) console.log("PROBLEMS\n  " + [...new Set(problems)].join("\n  "));
  for (const [title, rows] of Object.entries(result.value ?? {})) if (rows.length) console.log(`${title} (${rows.length})\n  ` + rows.slice(0, 40).join("\n  "));
  if (!problems.length && Object.values(result.value ?? {}).every(rows => !rows.length)) console.log("checks clean");
} finally {
  socket.close(); child.kill();
  await new Promise(done => child.once("exit", done));
  rmSync(profile, {recursive: true, force: true});
}

/** Runs in the page. Finds text that is clipped, overlapping, too small, off-screen or low-contrast. Mark intentional cases with data-ok. */
function inspect(width, height) {
  const report = {"PAGE OVERFLOW": [], "OFF SCREEN": [], "CLIPPED TEXT": [], "OVERLAPPING TEXT": [], "TEXT UNDER 12px": [], "LOW CONTRAST (estimate, flat backgrounds only)": [], "FONTS NOT LOADED": []};
  const root = document.documentElement;
  if (root.scrollWidth > width) report["PAGE OVERFLOW"].push(`page is ${root.scrollWidth}px wide`);
  if (root.scrollHeight > height) report["PAGE OVERFLOW"].push(`page is ${root.scrollHeight}px tall, viewport ${height}px`);
  for (const face of document.fonts) if (face.status === "error") report["FONTS NOT LOADED"].push(`${face.family} ${face.weight}`);
  const parse = value => { const m = value.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return {r: p[0], g: p[1], b: p[2], a: p[3] ?? 1}; };
  const luminance = ({r, g, b}) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const boxes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode, text = node.textContent.trim();
    if (!text) continue;
    const el = node.parentElement;
    if (!el || el.closest("script,style,[data-ok],[hidden]")) continue;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1);
    if (!rects.length) continue;
    const box = range.getBoundingClientRect(), name = `"${text.slice(0, 46)}" at ${Math.round(box.left)},${Math.round(box.top)}`;
    const svg = el.closest("svg");
    let fontSize = parseFloat(style.fontSize);
    if (svg && el.getScreenCTM) { const m = el.getScreenCTM(); if (m) fontSize *= Math.hypot(m.a, m.b); }
    if (fontSize < 11.9) report["TEXT UNDER 12px"].push(`${name} (${fontSize.toFixed(1)}px)`);
    if (box.left < -1 || box.top < -1 || box.right > width + 1 || box.bottom > height + 1) report["OFF SCREEN"].push(name);
    for (let up = svg ? svg.parentElement : el; up && up !== document.body; up = up.parentElement) {
      const s = getComputedStyle(up);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const b = up.getBoundingClientRect();
      if (box.right > b.right + 1 || box.left < b.left - 1 || box.bottom > b.bottom + 2 || box.top < b.top - 2) { report["CLIPPED TEXT"].push(`${name} by <${up.tagName.toLowerCase()} class="${up.className?.baseVal ?? up.className}">`); }
      break;
    }
    const color = parse(svg && style.fill !== "none" ? style.fill : style.color);
    let back = null;
    for (let up = el; up; up = up.parentElement) {
      const s = getComputedStyle(up);
      if (s.backgroundImage !== "none") { back = null; break; }
      const c = parse(s.backgroundColor);
      if (c && c.a > .95) { back = c; break; }
      if (c && c.a > .05) { back = null; break; }
    }
    if (color && back && color.a > .3 && !svg) {
      const mix = {r: color.r * color.a + back.r * (1 - color.a), g: color.g * color.a + back.g * (1 - color.a), b: color.b * color.a + back.b * (1 - color.a)};
      const [hi, lo] = [luminance(mix), luminance(back)].sort((a, b) => b - a), ratio = (hi + .05) / (lo + .05);
      const large = fontSize >= 24 || (fontSize >= 18.6 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) report["LOW CONTRAST (estimate, flat backgrounds only)"].push(`${name} ratio ${ratio.toFixed(1)}`);
    }
    for (const r of rects) boxes.push({r, name, el, inset: Math.min(r.height * .22, 5)});
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el === b.el) continue;
    const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom - a.inset, b.r.bottom - b.inset) - Math.max(a.r.top + a.inset, b.r.top + b.inset);
    if (x > 2 && y > 1) report["OVERLAPPING TEXT"].push(`${a.name} / ${b.name}`);
  }
  return report;
}
