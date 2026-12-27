# Optional monitoring dashboard

Run a local single-page dashboard independently of inference. Start and stop monitoring from this checkout:

```bash
bin/monitor.sh pull
bin/monitor.sh start
bin/monitor.sh status
```

The default interface is the [native desktop app](desktop.md): `bin/desktop.sh run`. Its controls and live header work without monitoring; the historical charts query the local Prometheus API directly. Nothing starts automatically at login. An inference engine does not require monitoring to be running.

For a browser fallback, run `bin/dashboard.py` and open `http://127.0.0.1:9099/`. The page shares its JavaScript, CSS and panel definitions with the app. Opening `config/monitoring/dashboard.html` directly still provides read-only charts without the command helper. Keep its adjacent `.js` and `.css` files together.

The page always shows host readings. For Halogen and Gufo, a successful metrics scrape shows the engine below them, with headline speed, context, reuse and speculation readings, then charts and a collapsed **Additional metrics** section for engine-specific extras. With no engine running it says so. Engine semantics are documented separately for [Halogen](halogen-monitoring.md) and [Gufo](gufo-monitoring.md); similar headline names do not imply identical accounting. Hover over a reading for its caveat. Stop and restart monitoring to load new scrape/probe configuration; run `pull` first only when pinned images are missing or changed. Starting monitoring does not start an engine.

The `crucible` job scrapes [Crucible](crucible.md) at `http://127.0.0.1:8790/metrics`. A successful scrape shows the section. A separate `crucible-ready` job uses blackbox-exporter to check `/health` for HTTP 200 and JSON status `ok`. The dashboard shows engine measurements when both checks pass. The probe duration measures only the health check.

Request load and KV page counts update live. Token totals and timings update on completed engine jobs, which can include a second job for a tool retry. A reply can span multiple jobs. Prompt tokens include cached input and generated tokens include reasoning. Decode speed divides generated tokens by decode time. Gaps in the acceptance chart mean there were no proposals for that method. Totals reset on restart. KV pages describe the GPU pool, **Prompt caches** counts files on disk and neither measures RAM snapshots. CPU, GPU and memory readings remain host-wide.

The page opens in a [theme](desktop.md#themes) that shows the main readings. **All readings** opens the full page described here. Use the header controls to choose the chart range (15 minutes, 1 hour or 6 hours) and the refresh interval (1, 2, 5, 10, 15 or 30 seconds, default 2). Both choices are remembered by the browser. Polling pauses while the tab is hidden.

```bash
bin/monitor.sh prometheus logs --follow
bin/monitor.sh exporter logs --follow
bin/monitor.sh probe logs --follow
bin/monitor.sh stop
```

The component comes before `logs`. Snapshot logs include the last 100 lines. Following ends when the container exits, and `Ctrl+C` stops only the viewer. Containers are auto-removed after stopping, so their logs are unavailable afterward. Logs use the file driver with a 10 MB size limit per container. Stopping preserves the Prometheus volume. Repeating `stop` is safe when the stack is already stopped.

## Dashboard controls

```bash
bin/dashboard.py
```

This optional helper serves the same page at `http://127.0.0.1:9099/` and runs the commands behind its buttons. It uses only the Python standard library and runs on the host, not in a container, because it has to call Podman through the existing launchers. It runs in the foreground and nothing starts it at login. `Ctrl+C` stops only the helper; engines and monitoring keep running. Set `DASHBOARD_PORT` to use another port. The [desktop shortcut](desktop-shortcuts.md) opens the native app; this helper remains an explicit browser fallback.

Served by the helper, the page has a compact header for logs and chart settings, followed by an engine control area. Each engine groups its weight selector, image input checkbox, start actions and status together; these groups stack on narrow screens. Controls include:

- **Monitoring:** its state and one Start or Stop button. While monitoring is off the page says so instead of reporting a query error. Start still needs the pinned images from `bin/monitor.sh pull`.
- **Engine:** a Start button in each engine group, a Start with NPU action for Halogen and a Stop button naming the active engine. Start with NPU starts Halogen with `NPU_MODELS` set to `decider-0.8b,embeddinggemma-2,qwen3guard-stream-0.6b`, or to `DASHBOARD_NPU_MODELS` if that was exported before starting the helper; hover over the button to see the set. The host setup in [NPU models](../README.md#npu-models) is still required, and Stop releases the fabric clock as `bin/run.sh halogen stop` does. Starts use the selected weights and image input setting. Each engine’s settings supply the rest, including context and speculation. While any engine is starting, ready or stopping the other buttons are disabled, so switching needs an explicit stop first. The starting engine shows seconds since its container started until its health check passes. Engine controls work while monitoring is off.
- **Cache:** a collapsed **Prompt caches** disclosure with one button per engine and its cache size on disk. A click asks for confirmation on the button itself, and a second click within five seconds runs `bin/cache.sh <engine> clear`, which deletes that cache. The button is disabled while its engine runs or when its cache is empty.
- **Logs:** a drawer with one tab per container that follows its log, starting from the last 100 lines. It opens on an engine's tab when that engine is started, so a failed start is visible. Scrolling up pauses following. Tabs for containers that do not exist are disabled, and a stopped container's log is gone once it is removed.

Pull, update, diagnose, smoke and status stay in the terminal. A refused or failed command shows its last output line below the controls; hover over it for the full output. The dashboard polls Podman and the running engine’s health address two seconds after each check finishes, so engines started or stopped in a terminal show up too. Halogen’s `/health` waits for the engine to answer a ping. The card allows three seconds for that response.

The helper adds the first loopback endpoint here that acts instead of only reading, so its boundary is deliberately narrow:

- It binds `127.0.0.1` only and accepts only its own `Host` name, which defeats DNS rebinding.
- It refuses any request a browser marks as coming from another site, requires its own `Origin` on every command, and sends no cross-origin headers. Other pages open in the browser can neither run commands nor read state or logs.
- The helper limits commands to `bin/run.sh <engine> start [--weights <configured-profile>]|stop|logs --follow`, `bin/run.sh crucible release-kv`, `env NPU_MODELS=<set> bin/run.sh halogen start`, `bin/cache.sh <engine> clear` or `bin/monitor.sh start|stop` and `bin/monitor.sh <component> logs --follow`. The helper selects arguments from fixed lists. The NPU model set comes from its environment. The one-engine rule stays in `bin/run.sh`. The helper relays its refusal.
- It has no authentication. Any local process, under any local user, can still start or stop these engines and monitoring and read their logs through it. Do not run it on a shared host, and do not tunnel or expose the port.
- `GET /metrics` serves NPU readings for Prometheus, described under [NPU readings](#npu-readings). Like `/state`, it is readable by local processes but not by other sites' pages.
- Logs are streamed to the page and not stored. Closing the drawer, switching tabs or closing the page ends that log viewer. The Gufo log seen during validation held request metadata, not prompt text. The other engines and other settings were not reviewed, so treat the drawer like a terminal showing those logs.

### Weights and image input

Stop the active engine, select a weight profile and set **Image input** before clicking **Start**. Halogen’s **Start with NPU** uses both selections. The browser remembers the weight profile for each engine and the image input choice for each profile. Image input defaults on for Crucible and off for Gufo and Halogen. A missing or wrong-sized projector file disables image input for that profile and shows the matching download command. Text-only starts need just the base profile and any required extension. The [profile catalog](../config/weights.json) lists the manifests for each engine.

[Halogen settings](weight-profiles.md#halogen-settings) persist per profile in this browser. Both start buttons apply the selected profile’s context, slots, KV precision, speculation, prompt cache, SSD limit and Pi effort. The running card shows the settings recorded at launch. Check `bin/run.sh halogen status` to see which drafter Auto selected.

[Gufo settings](weight-profiles.md#gufo-settings) also persist per profile. Each profile offers only the drafters, context sizes and Pi effort levels its model supports. The helper accepts a fixed set of values, and the launcher refuses combinations the selected weights do not support.

Crucible’s [Nano settings](crucible.md#launch-choices) persist across page reloads. The browser sends all choices together on Crucible starts. Choose Pi’s starting model and reasoning independently. Answer room, tool retry and [automatic KV cleanup](crucible.md#release-idle-kv-memory) default off. Precision defaults to Packed. Selecting [EXL3](crucible.md#exl3-availability) without the optional files shows the download command and disables Start. [Reply reuse](crucible.md#reply-reuse) defaults off and is selectable for Packed and EXL3. [SSD cache](crucible.md#ssd-conversation-state) defaults to Off and requires RAM cache. The helper maps only allowed values to fixed environment variables and rejects unknown, duplicate or incompatible options. Use [Release idle KV](crucible.md#release-idle-kv-memory) on a ready Crucible instance without stopping it. Restart a running helper after upgrading.

The running card reads the weight profile and vision mode from container labels, including for terminal starts. Gufo and Crucible also record the Pi model ID for the launch. Only Gufo vision starts use the matching `-vision` alias. Older containers show `unknown` for missing labels.

Gufo’s `iq4-xs` and `iq4-xs-lora` profiles also require the pinned `flash_next_iq` module for the current engine image. See [extension setup and validation](gufo-extensions.md#iq4_xs-profiles-on-this-host).

A missing manifest, size-mismatched file or missing required extension marks a profile “not installed” and disables its start. These are fast presence/size checks, not checksum verification; use `bin/models.sh verify ENGINE PROFILE` after provisioning. Restart `bin/dashboard.py` after adding or removing profiles so its fixed command allowlist reloads. Engine starts through the dashboard ignore inherited `WEIGHTS`, `GUFO_MODEL`, `NPU_MODELS` and `VISION`. The controls supply the launch settings. See [weight profiles](weight-profiles.md) for adding a quant or checkpoint. Cache clearing still clears every profile for that engine.

## Stack and boundaries

| Component | Pinned version | Loopback interface | Persistent data |
|---|---|---|---|
| Prometheus | 3.17.0 | `127.0.0.1:9090` | Volume `strix-halo-monitor-prometheus` |
| node-exporter | 1.13.1 | `127.0.0.1:9100` | None |
| blackbox-exporter | 0.30.0 | `127.0.0.1:9115` | None |

Images come from Prometheus's official registry. Exact digests are in [monitoring pins](../config/monitoring/pins.env). The launcher uses installed images only. Run `pull` before the first start, or after deliberately changing those pins. `bin/update.py` still updates engine images only, not this monitoring stack. Image changes require an explicit monitoring stop and restart. Back up monitoring data before version changes because older images may not understand migrated databases.

All three containers use rootless Podman, read-only root filesystems, dropped capabilities and no-new-privileges. Only Prometheus has a writable data volume. Its container user is mapped to the host user with `keep-id`, without changing host permissions. There are no privileged containers, GPU device grants, Podman socket mounts or whole-host filesystem mounts.

Host networking lets the services reach each other on loopback without a proxy or special host-gateway address. Each process binds explicitly to `127.0.0.1`, rather than relying on a port-publishing rule. Host networking is not network isolation. These processes can reach other host-local services. The endpoints have no network authentication for local readers, so keep them local and do not tunnel or expose them publicly without adding appropriate access controls. The dashboard page is a local file, not a network service. It works because Prometheus answers cross-origin reads from any origin by default, so any page open in a local browser could read these metrics too. That is acceptable only while the stored telemetry stays free of prompts and other private content.

Only node-exporter gets additional host mounts, all read-only:

- `/proc/stat` for aggregate CPU counters.
- `/proc/meminfo` for physical RAM and swap counters.
- `/proc/vmstat` for aggregate virtual-memory counters.
- `/proc/diskstats` for disk activity.
- `/proc/pressure` for pressure-stall information.
- `/sys` for DRM and hwmon sensors, including their symlink targets under the device tree.

There is no host PID namespace or whole `/proc` mount. The exporter cannot inspect host process environments through these mounts. It does not receive model weights, user directories, engine cache directories or conversation logs. The selected collectors are CPU, meminfo, vmstat, diskstats, pressure, DRM and hwmon. Filesystem, process-list and broad default collectors are not enabled. Prometheus separately scrapes reviewed Halogen and Gufo aggregate metrics over their existing loopback endpoints, and the [NPU readings](#npu-readings) from `bin/npu-exporter.py`. The readiness probe receives only its read-only configuration and probes Gufo's `/ready`, without recording response bodies. Its local probe endpoint accepts caller-supplied targets, another reason not to expose this host-network service beyond loopback.

The page loads no external scripts, fonts or styles and sends requests only to `127.0.0.1:9090`. Its panel definitions and queries are a JSON block inside the same file, which the offline query-policy tests read.

## Read the dashboard

Prometheus scrapes every target every two seconds with a two-second timeout, so the default two-second refresh shows each new sample. A one-second refresh only shortens the delay before a new sample appears. Current rate readings use an eight-second window, four scrapes. Charts widen it to at least the chart step. Headline shares marked "5 min" use a fixed five-minute window so they stay readable between requests. Rates describe activity over their window, not an instantaneous speed.

| Reading | Source and meaning |
|---|---|
| CPU activity | Rates of `/proc/stat` CPU-time counters, averaged across logical CPUs. Non-idle includes I/O wait. |
| Physical RAM | `/proc/meminfo` total, free, available, and cache plus buffers plus reclaimable slab. These overlapping counters are deliberately not stacked. |
| Mapped file pages | `/proc/meminfo` `Mapped`, file pages mapped into any process. Charted with the other memory counters; it jumps by the weight size when Halogen loads. |
| Swap | Kernel total and free swap counters, with used swap shown as their difference. Existing swapped pages can remain after inference stops. |
| GTT | AMDGPU `mem_info_gtt_total` and `mem_info_gtt_used`, exported in bytes. Includes all GPU users, not only inference. |
| Memory pressure | Rates of cumulative PSI waiting and stalled seconds. The resulting percentages are not the kernel's `avg10` field. |
| Disk activity | Read and write byte-counter rates summed over whole NVMe, SCSI, virtio and MMC devices. Partitions, loop devices and device-mapper views are excluded to avoid duplicate accounting. |
| GPU load | AMDGPU `gpu_busy_percent`, from DRM sysfs. |
| GPU users and GPU memory | Per-process readings from the host collector, described under [GPU use by process](#gpu-use-by-process). |
| GPU temperature | AMDGPU hwmon temperature in Celsius, normalized from millidegrees. |
| PPT power | AMDGPU hwmon power in watts, normalized from microwatts. On this APU, do not call it isolated GPU power or wall power. |

**Kernel counters are not engine allocations or guaranteed desktop headroom.** Halogen's pinned file-backed weights can still appear reclaimable in `MemAvailable`. Its GTT charge also excludes some resident weight memory. Do not add GTT usage to physical RAM usage or interpret free GTT as free RAM. The host section does not estimate memory left for applications or invent a live engine allocation. The Halogen section adds one labelled estimate for its pinned weights, described in [Halogen telemetry](halogen-monitoring.md#pinned-weights-and-memavailable). The existing engine `status` command separately labels measured startup allocation reports as historical.

The Collectors status names any failing collector. A missing sensor reading shows a dash, not a manufactured zero. Current values use instant queries gated on successful scrapes, so a stopped exporter does not leave its last reading looking current. Historical charts retain earlier samples and show gaps. If Prometheus cannot be reached, the page shows an error in its header and dims the last drawn readings; this is not an engine failure.

All requested readings are accessible on the validated Strix Halo host without changing permissions. On another host, verify the driver and exporter semantics before trusting sensor values. In particular, native DRM exporters can report zero defaults for unsupported fields, and metric presence alone cannot establish that a different driver supports the sensor.

## NPU readings

The NPU section appears while Halogen serves NPU models and monitoring runs. `bin/monitor.sh start` starts the independent read-only `bin/npu-exporter.py` collector on `127.0.0.1:9098/metrics`, scraped as job `npu`. Closing the desktop or browser helper does not stop it or its history. `bin/monitor.sh stop` stops the owned collector. The browser helper on 9099 proxies its old `/metrics` path; it no longer opens the device itself. Restart older helpers and stop/start monitoring once after updating to reload the new target. `DASHBOARD_PORT` changes only the browser fallback, not the NPU collector.

| Reading | Source and meaning |
|---|---|
| NPU busy | The amdxdna driver's sensor query (`DRM_AMDXDNA_QUERY_SENSORS` through `/dev/accel/accel0`), which passes on the power-management firmware's busy percentage per NPU column. The dashboard shows the mean of the eight columns; Halogen spreads its work over all of them, so they read alike. |
| NPU power | The same query's total NPU power in watts. It is part of PPT power, not an addition to it. |
| Models in NPU memory | Halogen's `/health` `npu.loaded` for each configured model. Large models take turns, so a served model can read no. |
| NPU requests queued | Halogen's `/health` `npu.queued`. |
| Locked memory | `/proc/meminfo` `Unevictable` for the whole host, where NPU models lock their memory. About 0.1 GiB is locked without them. |

The firmware averages its readings. On October 14, 2026, back-to-back embedding requests read 37 to 41% busy and about 1.5 W, the decider 41 to 44% and 1.15 W. Busy dropped to zero within four seconds of the last request, while power fell off over tens of seconds. Opening the NPU device wakes it from runtime suspend for five seconds, so the collector reads the sensors only while Halogen reports NPU models and answers 503 otherwise; with NPU models stopped, the NPU suspended while Prometheus kept scraping. `xrt-smi` 2.21.75 shows only the power reading, because it asks for one sensor. Halogen's own `/metrics` has nothing about the NPU.

## GPU use by process

The host section’s **GPU users** tile and **GPU use by process** chart help investigate contention on the Strix Halo iGPU. If a browser’s gfx activity rises as inference slows and GPU busy stays high, pause the browser workload and repeat the same request to see whether throughput recovers. Restart monitoring after updating the collector and rebuild the desktop app with `bin/desktop.sh build` to bundle the panels.

Prometheus scrapes `127.0.0.1:9098/gpu` every two seconds. The host collector reads processes owned by the user who started monitoring, including that user’s rootless engine containers, without extra privileges. DRM work goes unattributed when the collector cannot read a process’s fd directory, even for the same user. This includes the `kwin_wayland` compositor on this host. Running the collector on the host keeps the host PID namespace and process files outside the node-exporter container. The host has one DRM card and one KFD GPU node. Both account for the same iGPU.

- **DRM engine time.** Desktop, browser and Vulkan clients report cumulative gfx and compute nanoseconds in `/proc/<pid>/fdinfo/<fd>`. The collector credits each open DRM client once, to its topmost holder. Each client gets separate gfx and compute counters from its first observation, including zeros for unused engines. The counters track new work and hold their high-water marks through driver dips and a single missed scrape. Restarting the collector during a dip loses that history and can briefly overstate work when the driver counter recovers. The dashboard sums the estimated client rates for each process and engine. Prometheus extrapolates each rate separately, so a client handover can briefly push the sum above 100%. A closed client ends its series. The process start time distinguishes reused PIDs. Two samples are needed for a rate. [Linux DRM usage statistics](https://docs.kernel.org/gpu/drm-usage-stats.html), [AMDGPU fdinfo implementation](https://codebrowser.dev/linux/linux/drivers/gpu/drm/amd/amdgpu/amdgpu_fdinfo.c.html#117)
- **KFD wave occupancy.** ROCm engines such as Gufo submit through KFD queues. On Linux 7.3.8, `cu_occupancy` counts in-flight waves in units of one CU’s maximum wave capacity, rounded up. Dividing by the iGPU’s 40 CUs gives the percentage shown as `waves`. It measures occupancy at the instant of the scrape. Reading the sensor briefly wakes the GPU, so the collector reports zero for supported sensors when `gpu_busy_percent` reads zero. Missing topology, busy readings or occupancy data leave a gap. [Linux KFD occupancy calculation](https://codebrowser.dev/linux/linux/drivers/gpu/drm/amd/amdkfd/kfd_process.c.html)
- **GPU memory.** The **GPU memory** tile sums requested VRAM and GTT buffer sizes from `drm-total-vram` and `drm-total-gtt`. The separate `drm-memory-*` fields are aliases for resident bytes. Shared buffers, such as browser frames passed to the compositor, count toward each holder’s total. The collector reports memory-only processes once their combined VRAM and GTT reaches 1 MiB.

The GPU users tile shows up to four process and DRM engine pairs above 0.5%, and the chart shows up to five at each evaluation step. Different pairs can enter the chart over time. Both panels also show available KFD wave readings. The GPU memory tile shows the four largest totals. The collector sends up to 199 per-process samples. It prioritizes processes with new DRM engine time or positive KFD occupancy, then those holding the most GPU memory. Each process’s samples stay together unless that process alone exceeds the budget. An active process that cannot fit whole keeps its changing engine counters and positive occupancy, ahead of idle processes. The remaining sample, `gpu_process_samples_omitted`, counts eligible samples left out. The **GPU process scrape** indicator flags omissions and shows unavailable if the scrape fails. Treat per-process rates around a flagged scrape as unreliable: dropped samples can inflate the estimates (for example 133% for one fully busy engine) or hide part of a large process's work. This host normally sends 16–23 samples, far below the budget. Process names come from `comm`, with Nix’s `.name-wrapped` displayed as `name`.

On December 10, 2026, a short Gufo generation (Qwen4 Q8, 113 tokens) showed 22.5 to 100% wave occupancy during decode while `gpu_busy_percent` rose to 94%, and zero while idle. DRM fdinfo attributed about 45 GiB of requested GTT to Gufo. Desktop clients (plasmashell, Xwayland, the T3 Code Electron app and the Zen browser) appeared through DRM fdinfo. The original Chrome WebGL contention case was diagnosed by hand from fdinfo. Chrome was closed before the panel could be checked against it. Halogen’s per-process visibility still needs local verification.

## Storage and overhead

Prometheus keeps history until either seven-day or 2 GiB size-based retention applies. This is a retention policy, not a hard filesystem quota. The write-ahead log, active chunks and temporary compaction overlap require additional space. Expired-block cleanup is asynchronous. Two-second scraping stores 2.5 times the samples of the earlier five-second setup, so the size limit covers a shorter period. No prompt or completion text is stored by this stack.

Find the actual data locations with:

```bash
podman volume inspect strix-halo-monitor-prometheus
```

On this host it is under `~/.local/share/containers/storage/volumes/`, managed by rootless Podman. Sparse files have larger apparent sizes, and history grows as more samples arrive. The volume survives ordinary stop and start. Containers do not mount `/home/bogdan/models` or either inference cache.

An exploratory 60-second idle measurement with the browser closed and the earlier five-second scraping observed:

| Process | RSS snapshot | Mean CPU, where one logical CPU is 100% |
|---|---|---|
| node-exporter | 24 MiB | 0.38% |
| Prometheus | 99 MiB | 0.28% |

CPU was calculated from each process's native `process_cpu_seconds_total` counter. Memory came from `process_resident_memory_bytes`. RSS can include shared pages. This initial host-only measurement predates engine scraping, the readiness probe and two-second scraping; it is not the current stack's exact cost and was not repeated. Removing Grafana removed its measured 355 MiB RSS. The added readiness probe measured approximately 35 MiB RSS and 0.067% of one logical CPU in a later idle window. Engine collection costs and updated whole-Prometheus readings are documented in the separate engine guides. Startup, an open dashboard page and inference activity can raise resource use. Each refresh sends roughly 30 to 70 small queries to Prometheus, depending on the active engine. No peak-memory or controlled throughput comparison was performed.

## Troubleshooting and cleanup

- **Start fails:** use the reported error to check whether an image is missing, a name is occupied, or port 9090, 9100 or 9115 is in use. The launcher refuses to replace existing containers or reuse volumes without its ownership label.
- **Partial startup:** HTTP readiness is bounded to 60 seconds, with two-second probes. Failure or interruption stops containers whose IDs this invocation captured and retains volumes. If interrupted during container creation before its ID returns, inspect `podman ps -a` and use `bin/monitor.sh stop` to clean up the owned stack. No engine is stopped by that command.
- **Unavailable sensor:** inspect exporter logs and the collector-health panel. Verify the source is readable on the host. Do not fix it by granting privileged mode, exposing the Podman socket or changing device permissions.
- **No CPU rate yet:** allow several two-second scrapes to arrive. The default dashboard shows the last 15 minutes, which may initially contain mostly empty space.
- **Controls unavailable:** the page was served by `bin/dashboard.py` and can no longer reach it. Start the helper again; readings continue meanwhile. Opened as a `file://` address the page has no controls by design.
- **Dashboard changes:** edit the panel JSON block in the checked-in page and reload the browser tab. Keep `SCRAPE` in the page equal to `scrape_interval` in the Prometheus configuration. A scrape or launcher change needs a stop and start.
- **Page shows a query error:** check `bin/monitor.sh status`. The page needs Prometheus on `127.0.0.1:9090` and a browser that permits a local file to read it. Firefox was verified.
- **Lost history:** check whether the monitoring volume was removed or retention expired. Ordinary container removal does not delete the named volume. Back it up while monitoring is stopped before replacing storage or upgrading databases.

To permanently delete only monitoring data, first decide that the history is no longer needed. Stop the stack, inspect the exact volume, then remove only this name:

```bash
bin/monitor.sh stop
podman volume inspect strix-halo-monitor-prometheus
podman volume rm strix-halo-monitor-prometheus
```

This deletion is irreversible without a backup. A `strix-halo-monitor-grafana` volume and a pulled Grafana image left by the earlier Grafana setup are no longer used. The launcher never removes them. Delete that volume and image by name once you no longer want them. Do not use a global Podman prune. Weights, engine caches and unrelated containers are outside monitoring cleanup.

## Validation and sources

`PYTHONDONTWRITEBYTECODE=1 python tests/monitor.py` checks argument rejection, ownership guards, detached launch, partial-start rollback and preservation of volumes. Its CLI stubs test project policy, not compatibility with Podman. `PYTHONDONTWRITEBYTECODE=1 python tests/gpu_metrics.py` checks fdinfo parsing, client attribution and the KFD occupancy reading against fixture `/proc` and `/sys` trees. `PYTHONDONTWRITEBYTECODE=1 python tests/dashboard.py` runs the helper against script stubs and checks that foreign hosts, other sites' requests and commands without its origin are refused before any command runs, that only the listed paths map to commands, and that closing a log connection ends its viewer. Real-service validation of the page ran every panel query against real Prometheus, compared readings with each engine's raw `/metrics` after real generations, and rendered the page in headless Firefox. Engine generation checks and validation details are recorded in [local validation](validation.md).

- [node-exporter container and collector documentation](https://github.com/prometheus/node_exporter/blob/v1.13.1/README.md).
- [Pinned DRM collector and metric definitions](https://github.com/prometheus/node_exporter/blob/v1.13.1/collector/drm_linux.go).
- [Prometheus HTTP API](https://prometheus.io/docs/prometheus/latest/querying/api/).
- [Prometheus retention behavior](https://prometheus.io/docs/prometheus/latest/storage/).
