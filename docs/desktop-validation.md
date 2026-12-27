# Desktop validation

Strixite was removed on 2026-12-19. Its results below describe the earlier setup.

Validated on CachyOS/KDE Wayland on 2026-11-17, using rootless Podman builds and the installed host WebKitGTK runtime. No runtime packages, kernel settings, limits or sudo policy were changed. Engine starts used the existing launcher policy, including Halogen's existing fabric-clock helper when NPU models were requested.

## Checks exercised

- Release build and TypeScript strict checking passed. Six Rust tests cover metrics decoding, invalid/missing readings, fixed actions, busy-lock lifetime, externally started container state, partial monitoring, helper failures/timeouts and single-instance focus messaging. Native fixtures additionally cover profile/action validation, inherited-environment filtering, refusal propagation, close during an operation, the running-engine close warning, streamed UTF-8 logs, reload/drawer/app-close viewer cleanup and saved state. The release omits the native test probe.
- Six real window restarts passed: resize, maximize, fullscreen from normal, fullscreen from maximized, exiting fullscreen and normal restore. F11 was dispatched through GTK's native key path. Ordinary launches did not write an inspector record.
- Inspector discovery, evaluation, screenshots, console and network capture worked against `@main`. Direct Prometheus queries succeeded in the real WebView. No frontend console errors were observed during the checked launches. Historical host charts and real Prometheus log following rendered successfully. A monitoring stop/start produced one expected connection-refused console entry during the transition; charts and controls recovered automatically with an empty error notice.
- Existing launcher, monitoring, cache, weights and browser-helper tests passed. All three promtool suites passed their reset/freshness/readiness/idle semantics checks; panel definitions were preserved in the HTML. The monitoring fixture covers collector-start failure rollback. NPU tests verify health gating without a device open, packed sensor decoding, bounded model labels, repeated start/stop, occupied-port failure and refusal to kill an unrelated PID.
- All three engines started and stopped through native app actions at their existing default weight profiles and native 262144 context. Halogen and Gufo passed `tests/live.py`; Strixite passed its dedicated live checks, including short-prompt generation, API tools and disconnect cancellation. Strixite released a disconnected request in about 0.25 seconds. These are short decode checks, not deep-prefill or long-context cancellation coverage.
- Halogen's desktop-launched NPU path worked with the existing 40 GiB hard memlock limit and noninteractive fabric-clock helper. A real `embeddinggemma-2` request returned a 768-dimensional embedding. The collector served busy/power/model/queue metrics. Closing and reopening the app left Halogen and the independent collector reachable. After Halogen stopped, the helper released the clock, the collector returned 503 and the NPU suspended while Prometheus remained running.
- Engines ran sequentially. Each stop left roughly 113–114 GiB MemAvailable and no active inference container before the next engine started. The launchers reported their existing non-crun-runtime notice; GPU-backed generation succeeded without changing the runtime. Halogen also emitted its existing warning that pinned weights can remain counted as reclaimable by the kernel; the dashboard retains that caveat.

The installed desktop entry passed `desktop-file-validate`. A Wayland protocol trace confirmed `xdg_toplevel.set_app_id("local.strix-halo.inference")`, matching the canonical desktop entry and icon. Launching the entry reused the existing app. The `gtk-launch` CLI probe emitted a GLib-GIO `g_dbus_connection_call_sync_internal` object-path assertion, but still launched/focused the app successfully. This warning came from the CLI launcher, not the app; its cause remains uninvestigated. If KDE menu launching shows the same problem, investigate the desktop activation path separately. The task-manager icon association is verified by that identity match, not a separate compositor screenshot.

## Performance method

The native measurement probe uses the actual bundled dashboard, real Prometheus host charts, header graphs and a live Prometheus log subscription. It records five one-second process-tree PSS samples per stage, with CPU time from `/proc` accounting including waited children. CPU percentage uses one core as 100%, not the whole 32-thread machine. Engines are stopped, so these figures cover the host dashboard, not every additional engine chart or a long session. The inspector is enabled for the measurement launch. Raw logs and samples are local under `cache/test/desktop-memory*` and are not committed.

| Stage | Median process-tree PSS | CPU, one core = 100% |
|---|---:|---:|
| Host charts, numeric header | 324.2 MiB | 5.06% |
| Host charts, header graphs and logs | 376.9 MiB | 9.68% |
| After minimize request (visibility unchanged) | 376.9 MiB | 4.27% |
| Explicitly hidden window | 376.6 MiB | 0.39% |

These are one final launch, five one-second samples per stage, not long-run bounds. Explicitly hiding the window set `document.hidden=true` and paused the page polls; the log subscription stayed open. WebKit retained its allocations while hidden. The minimize request left `document.hidden=false` and native visibility true, so it is not reported as a successful hidden-window test.

## Limits

The composited window's minimize request did not produce a minimized state in Tauri, and WebKit continued reporting `document.hidden=false`. A minimized-window polling pause is therefore not established on this Wayland setup. The probe distinguishes a minimize request from explicitly hiding the window. No KWin-specific workaround or pause-on-focus-loss policy was added.

The NPU test establishes device access, metric decoding, API operation and gating, not calibrated accuracy of firmware busy/power readings under a sustained load. Low memory at arbitrary context lengths, multiple simultaneous clients, HiDPI/multiple monitors and logout during lifecycle operations were not tested.

Inference and Den still have independent startup locks. The new inference guard rejects an already-running ComfyUI container, but simultaneous starts in both apps remain a documented race. No Den launcher change was made. Both real desktop binaries were also run simultaneously with fixture backends and separate scratch profiles: Den exposed its shell/dashboard views, Inference exposed its single main view, both storage directories stayed independent, and both closed cleanly. This coexistence check did not start ComfyUI or an inference engine.

## Close warning and start scopes

Checked on 2026-12-10 with Podman 6.2.1 (systemd cgroup manager). The app ran as a KDE-style transient service (`systemd-run --user --slice=app.slice -p ExitType=cgroup -p KillMode=control-group -p TimeoutStopSec=5s … bin/desktop.sh run --inspect`) and was closed with `tests/browser.py close @main`. Gufo used `inkling-2-mini` with vision off.

- The monitoring button read **Start monitoring** / **Stop monitoring**. The engine Stop button reads **Stop Gufo**; each card's **Start** sits on its engine card.
- Rootless Podman does not move conmon or pasta out of the caller's unit itself. A monitoring start left three conmons and `npu-exporter.py` in `strix-halo-monitoring.scope`, and a Gufo start left its conmon and pasta in `strix-halo-gufo.scope`. The app's unit held only the app, WebKit and its log viewer.
- With Gufo ready, the first close was refused with "Gufo is still running and will keep using memory. Click Stop Gufo, or close again to leave it running." The second close exited the app, and its unit went inactive immediately. Gufo still answered `/ready`.
- A relaunched app's unit was then stopped with `systemctl --user stop` while the window was open. Gufo's conmon and pasta survived in their scope, `/ready` returned 200, and a chat completion generated 40 tokens. `bin/run.sh gufo stop` then exited 0, the container and scope were gone within two seconds, and used memory returned from 39 GiB to 6.6 GiB.
- A start and stop entirely through the app left `strix-halo-gufo.scope` inactive as soon as the stop finished, so the next start can reuse the name. With only monitoring running, the first close went through. Stopping monitoring from the app removed its scope and stopped the NPU collector.
- Not exercised: a real KDE logout and a start from an app launched without a user manager. Without lingering, a logout still ends the user manager and the scopes about ten seconds after the last session exits.

Rechecked on 2026-12-10 after the close check moved to a Podman query at close time and scopes gained a per-launch suffix, with the same KDE-style launch and `inkling-2-mini` with vision off:

- With the window minimized, `bin/run.sh gufo start` from the CLI and an immediate close: the page still showed Gufo as stopped, yet the close was refused with the Gufo warning. WebKitGTK kept `document.hidden` false while minimized, so the page itself kept polling.
- After stopping that run, a detached `sleep` held a scope under the old fixed name `strix-halo-gufo.scope`, and `systemd-run --unit=strix-halo-gufo` was refused. An app start then succeeded in `strix-halo-gufo-<launch ms>.scope` with Gufo's conmon and pasta, reached `/ready` in about 10 seconds and generated 40 tokens.
- The first close with this new container warned again; the second exited the app and its unit went inactive while `/ready` stayed 200. After `bin/run.sh gufo stop`, used memory returned from 39 GiB to 6.2 GiB and no `strix-halo-*` unit remained.

## Themes

Checked on 2026-12-27 in the release app on the 2560x1440 monitor, maximized (2560x1352 CSS pixels at scale 1), with temporary cache and Pi directories.

- Halogen (Qwen4 HT5), Gufo (`inkling-2-mini`) and Crucible (EXL3) were each started and stopped with a theme's buttons, one at a time, and answered real requests. Monitoring was also started and stopped from the theme. All six themes were captured with Halogen generating, two each with Gufo and Crucible. **Release idle KV** answered, with nothing idle to release.
- With Halogen loaded but idle and one window open, DRM fdinfo attributed 0.4% to 1.0% GPU time to the app's processes in Stargate, Flight deck, Silicon, Dark lab and Star Trek, against 0.8% for All readings. CPU was 10% to 13% of one core, against 15%. Each is a single eight-second sample.
- `desktop-check` switches through every theme, requires each control exactly once, and checks that leaving a theme returns them.
- Loading, idle, stopping, nothing running, monitoring off, failed queries, refused starts, nearly full memory and NPU models were checked with sample data in Chromium at 2560x1440, and a selection down to 900x800.
- Not exercised: Start with NPU from a theme, the 1.5x monitor in the real app and long sessions.
