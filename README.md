# Strix Halo inference

Run and compare Qwen3.8-Flash-Next with Halogen Flash and Gufo on a Ryzen AI Max+ 395, Radeon 8060S (`gfx1151`), and 128 GiB shared memory under CachyOS. Gufo also serves Qwen3.8 27B with the Heretic adapter and DFlash2 at 128K. Strixite is a provisioned third-engine trial with native-256K startup, short API tools and cancellation, and guarded synthetic Pi loops validated. Long-context workloads and unrestricted real-project use remain unvalidated.

Separate rootless Podman launchers with digest-pinned upstream images and revision-pinned, SHA-256-verified model downloads. Halogen and Gufo have passed local generation and lifecycle checks with the full native 256K context configured, plus a 40,030-token prompt that exceeds the old 32K limit. Near-capacity prompts remain untested. All 13 selected Halogen and Gufo model files passed a full post-download integrity check. No engine starts automatically at login.

- [Engine research and sources](docs/qwen3.8-engine-research.md), checked October 10, 2026.
- [Strixite third-engine assessment](docs/strixite-research.md), with container compatibility, 256K memory estimates and performance evidence. See the [trial operations, local allocation results and remaining validation gates](docs/strixite.md).
- [Podman setup patterns from the existing toolbox](docs/podman-reference.md).
- [Local validation results and limitations](docs/validation.md).
- [Engine updates](docs/engine-updates.md), with current pins, release changes, unused features and the scope of local validation.
- [Models each engine supports](docs/engine-models.md) beyond our Flash-Next setup, including Halogen's NPU models, with what is provisioned here.
- [Pi coding agent setup for all three engines](docs/pi.md), including model-card sampling, thinking controls and 256K compaction settings.
- [Medium versus xhigh for routine coding](docs/thinking-comparison.md), with local exploratory results and a repeatable Pi comparison.
- [Sandboxed three-engine coding comparison](docs/coding-comparison.md), with matched tasks, strict tool arguments, memory-release checks and a repeatable smoke gate.
- [Optional single-page monitoring dashboard](docs/monitoring.md), with independently containerized collection, bounded history and explicit memory-accounting caveats.
- [Halogen inference telemetry](docs/halogen-monitoring.md), with native token, processing-speed, pool, cache and speculation readings.
- [Gufo inference telemetry](docs/gufo-monitoring.md), with independent readiness probing, live token progress and explicit engine-specific accounting.
- [Strixite inference telemetry](docs/strixite-monitoring.md), with independent health probing, completion-accounted rates, cache pressure and explicit historical-speed semantics.
- [Halogen upstream](https://github.com/peonist-ai/halogen-flash-server).
- [Gufo upstream](https://github.com/gufo-org/gufo).

## Desktop app

Open the dashboard with `bin/desktop.sh run`, or the **Strix Halo Inference** KDE entry once installed. It bundles one WebView and a Rust control backend, with native header metrics, saved window/fullscreen state and agent inspection. Choose weights and **Image input** before starting an engine. Image input defaults off for Halogen and Gufo and on for Strixite when its vision files are installed. The running Gufo card shows the Pi model ID for that launch. Engines and optional monitoring remain explicitly started and stopped; closing the app leaves them running. The [desktop guide](docs/desktop.md) covers Podman builds, F11, logs and debugging; [shortcut setup](docs/desktop-shortcuts.md) covers the local entry. `bin/dashboard.py` remains the browser fallback.

## First run

Requirements: Linux with accessible `/dev/kfd` and `/dev/dri`, rootless Podman, Bash, curl, Python 3, coreutils and `flock`. The default Halogen and Gufo downloads need approximately 215.2 GiB in total, plus images, partial downloads and prompt caches. Gufo’s adapter profiles reuse installed base weights. On Flash-Next, the Huihui adapter adds 2.3 MB; the LoRA profile drafts with the default profile's DFlash2. The separate Strixite package adds about 114 GiB. Existing model files are never deliberately overwritten. Halogen is a proprietary binary engine with a [free-use EULA](https://github.com/peonist-ai/halogen-flash-server/blob/main/LICENSE.md). Model licenses apply separately.

Run from this checkout. Launcher commands take the engine first, then the action. Old action-first commands are rejected with a migration hint. Pull and diagnose each engine before downloading:

```bash
bin/run.sh halogen pull
bin/run.sh halogen diagnose
bin/run.sh gufo pull
bin/run.sh gufo diagnose
```

Gufo 0.41.0 serves the release-image profiles, with DFlash2 drafting for Qwen4 35B-A3B. See the [December 9 release checks](docs/engine-updates.md#december-9-gufo-0410). Halogen 0.22.4 passed the [December 9 profile checks](docs/engine-updates.md#december-9-halogen-0224), including Qwen4 with its v2 draft head. The five built-in Gufo LoRA profiles run an image built from upstream main [`74c4e335`](https://github.com/gufo-org/gufo/commit/74c4e33597380da41836244f47f6168e61b9e60c), which contains the merged LoRA stack; no release includes it yet. See the [December 12 checks](docs/engine-updates.md#december-12-gufo-lora-image-on-upstream-main-74c4e335) and the [December 10 drafting checks](docs/engine-updates.md#december-10-gufo-lora-fork-and-qwen4-mtp). Strixite 0.7.1 passed single-image, image-order, cancellation and Pi attachment checks on November 24. Earlier detailed coding and monitoring measurements also used older versions; see the [update record and unused features](docs/engine-updates.md#november-17-update) for scope. `config/pins.env` records the current immutable image digests, release versions and the Halogen and Strixite model revisions. Gufo’s manifests, starting with `config/gufo-files.tsv`, record the repository and revision of each file. `config/*-files.tsv` records SHA-256, byte size and relative path for each selected file. Downloads use curl, resume `.partial` files and validate hashes before promoting them to final filenames. Downloading a whole upstream repository would fetch unnecessary alternative quantizations, so these manifests select only the required files.

```bash
bin/models.sh download halogen
bin/models.sh download gufo
```

For image input, also run `bin/models.sh download halogen --projector` or `bin/models.sh download strixite --projector` after the corresponding base download. For a named Halogen profile, put its name before `--projector`. Use `verify` with the same arguments to hash-check vision files already on disk.

Downloads can take a long time. Repeating the command verifies existing final files and resumes incomplete files. A size or checksum mismatch fails without replacing the existing file. `bin/models.sh verify ENGINE` performs a full hash check. Launches use `check`, a fast presence and size check, rather than reading hundreds of gigabytes before every start.

Projector and optional MTP downloads are anonymous. Other downloads are anonymous unless a Hugging Face token is available, which gated repositories need and which raises rate limits. `bin/models.sh download` takes `HF_TOKEN` from the environment, otherwise from an `HF_TOKEN=` line in the ignored `.env` at the repository root; see `.env.example`. A read-only or fine-grained read token is enough. The token is sent only to `huggingface.co`, not to the CDN that serves the redirected files, and never into engine containers, which download nothing.

Start one engine, wait for its readiness endpoint, then test and stop it:

```bash
bin/run.sh halogen start
bin/run.sh halogen logs
bin/run.sh halogen status
bin/run.sh halogen smoke
python tests/live.py halogen
bin/run.sh halogen stop

env SPECULATIVE=off bin/run.sh gufo start
bin/run.sh gufo logs
bin/run.sh gufo status
bin/run.sh gufo smoke
python tests/live.py gufo
bin/run.sh gufo stop
```

`start` launches a detached container, not a readiness guarantee. `status` returns nonzero until the service is ready. Check logs after failure. Gufo uses `/ready`, not just its liveness endpoint. A running managed engine blocks another start. `stop` allows 60 seconds for shutdown and prints host memory afterward. Containers are removed on exit, while model files and prompt caches remain.

Strixite uses the same engine-first CLI, for example `bin/run.sh strixite start --wait`, with `/health` at localhost:5300 and a 90-second stop timeout. Its baseline explicitly selects native 262144 capacity, YaRN factor 1, MTP on, thinking nudge off, fail-on-low-memory behavior and a separate cache. The pinned image is pulled and all six files in its approximately 114.1 GiB package are fully hash-verified. Initial startup reported 84.6 GiB GPU buffers and 29.3 GiB post-load MemAvailable, with successful readiness, a bounded `ready` reply and shutdown with memory release. Separate short API tool and disconnect checks passed, followed by filesystem-sandboxed Pi read/edit/bash loops with thinking off and medium and a strict streamed-JSON guard. Follow [the trial guide](docs/strixite.md), not the existing engines' forced-tool live test. The shared Pi profiles include Strixite, installed on this host, with only supported levels and neutral penalties. Normal Pi tools are not sandboxed by provider configuration. Its telemetry appears on the optional monitoring dashboard. These checks do not validate unrestricted real-project use, deep-prefill cancellation or near-capacity workloads.

Use `bin/run.sh halogen start --wait` to wait for readiness and print the endpoint. Starting an engine also makes its model Pi's default, and stopping it restores your previous default; see [Pi setup](docs/pi.md#how-the-launcher-sets-up-pi). Replace `halogen` with `gufo` for that engine. Waiting defaults to 300 seconds, adjustable with `START_TIMEOUT=1..3600`. Individual readiness probes are capped at five seconds. Container exit or timeout fails visibly. Timeout or interruption stops only the wait, leaving any running container available for inspection. Check logs or explicitly stop it before retrying. The startup lock is released after container creation, before waiting.

`bin/run.sh halogen logs` prints the last 100 log lines and exits. Use `bin/run.sh halogen logs --follow` for recent output followed by live server logs. Replace `halogen` with `gufo` for that engine. Pressing `Ctrl+C` stops only the viewer, not inference. Following ends when the container exits. Auto-removed containers have no retained Podman logs, so inspect logs before stopping when needed. There is no foreground-start option.

`bin/run.sh halogen status` summarizes the actual container's image identity and OCI version, context, speculation, cache limits and readiness. Current pins and shell overrides do not redefine a running container's configuration. Cache disk usage comes from `du` over the entire mounted cache directory, including records for other configurations, and is not the active engine's retained-cache counter. RAM cache usage is unavailable unless verified telemetry is added. Allocation figures extracted from recent startup logs are labeled historical, not live. They may become unavailable when startup lines fall outside the last 1,000 log lines. Host RAM and swap come from `/proc/meminfo`; GTT comes from each GPU's sysfs counters and includes other GPU users. These are separate accounting views, not additive estimates of free memory. In particular, Halogen's pinned weights can make `MemAvailable` misleading. Status remains nonzero for missing, stopped, paused, starting or unresponsive engines. Inspection, disk usage, log collection and readiness probes have finite timeouts. The monitoring dashboard is not required.

Flash-Next defaults to one active request with the full native 262,144-token capacity, commonly called 256K. Speculation is on by default. Halogen drafts with `qwen38-flash-next-drafter-r2-ht4.hgn`, which every Halogen Flash-Next weight manifest places beside its checkpoint; the image loads it automatically. The 0.20.7 concurrency mode is enabled by default. This launcher configures one active slot. Gufo's Flash-Next `default` drafts with incoai's DFlash2; its `mtp` profile uses the shared Q8_0 MTP head instead. Use `env SPECULATIVE=off` to disable speculation in either engine, or `env CONTEXT=32768` to reduce capacity for a smaller-memory run. Context must be between 1,024 and 262,144 tokens. Update Pi's matching `contextWindow` if you override capacity. Changing the launcher does not resize an already running container or update your live Pi configuration. Stop and restart the engine, then explicitly update the client.

For stock Qwen3.8 27B, run `bin/models.sh download halogen 27b` and `bin/run.sh halogen start --weights 27b --wait`. The API model ID is `halogen-qwen3.8-27b`. Halogen’s `27b-heretic` profile serves the same checkpoint with three Heretic PEFT adapters; a request picks one with the model ID `halogen-qwen3.8-27b:heretic`, `:trial-003` or `:trial-006`, and the plain ID stays stock. Loading adapters makes stock requests on that profile about 10% slower, so `27b` stays adapter-free. [27B weights, adapters and optional image input](docs/weight-profiles.md#halogen-stock-qwen38-27b)

Halogen’s `qwen4-35b-a3b` profile serves Qwen4 35B-A3B as `halogen-qwen4-35b-a3b` with one slot at 262,144 tokens, the v2 draft head and its own lookup table. It downloads 36.7 GiB and reported 29.5 GiB allocated at startup on 0.22.4; the 19.1 GiB lookup table is read through the file cache, not held. Run `bin/models.sh download halogen qwen4-35b-a3b`, then `bin/run.sh halogen start --weights qwen4-35b-a3b --wait`. Thinking efforts are `low`, `high` and `xhigh`, default `high`. [Weights, memory and vision setup](docs/weight-profiles.md#halogen-qwen4-35b-a3b)

Select weights independently for each engine with a named profile. `default` remains the ordinary start; Gufo's default is Unsloth UD 3.1 `UD-Q4_K_XL` at revision `d96201194f103c906994f283f504209dc8d2a10c` with DFlash2 drafting, and `lora` serves the same files with Huihui v2 active by default. A client can [select stock weights per request](docs/weight-profiles.md#per-request-text-lora). Halogen also offers Quat3rnion's pinned r2 as `abliterated-r2`; its stock native v2 remains `default`. The smaller `abliterated-ht43` profile also passed local validation and is the preferred abliterated option on this host; see [trial results](docs/engine-updates.md#november-15-ht43-abliterated-trial). List installed profiles, stop the current engine and start the chosen one:

```bash
bin/run.sh gufo weights
bin/run.sh gufo stop
bin/run.sh gufo start --weights lora --wait
bin/run.sh gufo status
bin/run.sh gufo smoke
# After stopping it, switch back:
bin/run.sh gufo stop
bin/run.sh gufo start --weights default --wait
```

`WEIGHTS=PROFILE` is the equivalent environment setting; `--weights` takes precedence. The dashboard has the same per-engine selections, marks missing profiles and shows the running container's profile. Switching requires an explicit stop, so it cannot interrupt an active request silently. Gufo’s `27b-heretic` profile serves `qwen3.8-27b` with a 128K context and DFlash2. Select the matching model in Pi when switching between 27B and Flash-Next. See [weight profiles](docs/weight-profiles.md) to register another quant or checkpoint with its manifest and matching companions.

Gufo’s `inkling-2-mini` profile serves Thinking Machines’ 26B MoE with a 262,144-token window, DFlash2 drafting and optional image input. Stock Inkling uses the release image. Run `bin/models.sh download gufo inkling-2-mini`, then `bin/run.sh gufo start --weights inkling-2-mini --wait`. For the AtomicChat adapter, use `inkling-2-mini-lora` in both commands. [Weights, API IDs and vision setup](docs/weight-profiles.md#gufo-inkling-2-mini)

Gufo’s `qwen4-35b-a3b` profile serves Qwen4 35B-A3B as `qwen4-35b-a3b` with a 262,144-token window, DFlash2 drafting and optional image input. It downloads 34.0 GiB and allocated 28.8 GiB of GPU memory at startup on 0.41.0. Run `bin/models.sh download gufo qwen4-35b-a3b`, then `bin/run.sh gufo start --weights qwen4-35b-a3b --wait`. `qwen4-35b-a3b-q8` serves Unsloth’s UD-Q8_K_XL instead: 58.2 GiB of downloads and 40.9 GiB at startup. `qwen4-35b-a3b-lora` and `qwen4-35b-a3b-q8-lora` serve the same weights on the local fork with SC117's abliteration adapter, applied by default and switchable off per request. All four profiles default to DFlash2. For long-document summaries, download the shared 1.87 GiB head once with `bin/models.sh download gufo qwen4-35b-a3b --mtp`, then use `SPECULATIVE=mtp bin/run.sh gufo start --weights PROFILE --wait`. [Weights, reasoning and vision setup](docs/weight-profiles.md#gufo-qwen4-35b-a3b)

Gufo’s lower-memory `iq4-xs` and `iq4-xs-lora` profiles use the separately installed `flash_next_iq` module, rebuilt unchanged for 0.41.0 on December 9. They reuse the existing shared Q8_0 MTP head. Earlier builds allocated 72.64 GiB at native 256K with one session. See [extension provisioning and validation](docs/gufo-extensions.md#iq4_xs-profiles-on-this-host). The default remains Q4_K_XL.

Gufo’s `default` Flash-Next profile drafts with incoai’s 0.36 GB DFlash2 drafter since December 5. Against the shared MTP head its greedy decoding, with identical output, was 5.9% faster on short prompts and 2.9% faster on two 37K-token prompts, and it used about 1.9 GiB less memory. Image input passed with it. The `mtp` profile serves the same shards with the MTP head: run `bin/models.sh download gufo mtp`, then `bin/run.sh gufo start --weights mtp --wait`. The `lora` profile also drafts with DFlash2 on the fork, 8% faster than MTP with the Huihui adapter; the IQ4_XS profiles still use MTP. [A/B results](docs/engine-updates.md#december-5-flash-next-dflash2-versus-mtp)

For an unmanaged Gufo experiment, `GUFO_MODEL=publisher/model/file-00001-of-00004.gguf bin/run.sh gufo start` still replaces only the model file and keeps the default DFlash2 drafter. It cannot be combined with a non-default profile. This escape hatch checks the first file only; verify all shards yourself. Prefer a named profile for repeatable trials.

Halogen and Strixite keep the attention cache in 8 bits by default, about 0.6 of the 16-bit cache's memory. Use `env KV8=off` for the 16-bit cache. Gufo has no such setting. Strixite serves one conversation at a time by default; `env SLOTS=2`, up to 8, serves more at once, each able to grow to the full context.

Strixite enables image input by default and needs the optional `vision.strixw` and `preprocessor_config.json` files for that launch. With just the base download, use `env VISION=off bin/run.sh strixite start --wait` for text. Halogen defaults to text. After downloading its matching tower (0.84 GiB for Flash-Next, 0.86 GiB for 27B, 0.83 GiB for Qwen4), start with `env VISION=on` to enable images. Both engines refuse a vision-enabled start if the vision files are missing. With vision off, both return HTTP 400 for image requests. Halogen accepts `data:` URLs or bare base64 and refuses remote image URLs. Upstream measures about 5.5 seconds per 1280x800 image and 25 seconds at 2560x1440, the size larger images are scaled down to.

Gufo defaults to text. For image input, run `bin/models.sh download gufo PROFILE --projector` once and start with `env VISION=on bin/run.sh gufo start --weights PROFILE --wait`. Choose `default`, `mtp`, `lora`, `iq4-xs` or `iq4-xs-lora` for Flash-Next, `27b-heretic` for 27B, `inkling-2-mini` and `inkling-2-mini-lora` for Inkling, or `qwen4-35b-a3b` and `qwen4-35b-a3b-q8` for Qwen4. The IQ profiles require the pinned extension. The projector downloads are hash-verified. See [Gufo image input](docs/weight-profiles.md#gufo-image-input) and the [November 24 GPU measurements](docs/engine-updates.md#november-24-image-input) for profile compatibility, image answers and memory use. Vision launches raise Gufo's request limit from 8 MiB to 64 MiB, because clients such as Pi resend every earlier screenshot with each request; at the default, a session failed after seven screenshots with HTTP 413, which Pi reports as a connection error (`EPIPE` or `ECONNRESET`).

### Host memory fragmentation

Halogen warns at start when the host has few contiguous 2 MiB blocks free. Its pinned weights and KV pool need them, and on a fragmented host each large allocation stalls to compact memory; Halogen states startup can then take tens of minutes at 100% of one core. On October 24 and 27 it warned with 237 to 327 blocks free and still started in about 28 s.

The usual cause here is the file cache left by reading model files: after an engine stops, the cached pages stay scattered through RAM, so free memory is in small pieces. Desktop applications, transparent huge pages set to `always` and memory the kernel cannot move, such as GPU driver buffers and pinned NPU memory, add to it. `vm.compaction_proactiveness` is `0` on this host, CachyOS's setting rather than the kernel default of 20, so the kernel compacts only when an allocation stalls, never in the background. Check the state with `cat /proc/buddyinfo`: in the `Normal` row, the last two columns count free 2 MiB and 4 MiB blocks.

A reboot is not needed. If Halogen warns, stop it, compact and start again:

```bash
echo 1 | sudo tee /proc/sys/vm/compact_memory
```

Compaction is harmless and takes seconds. Two further options are not applied, because they change host settings:

- `sudo sysctl vm.compaction_proactiveness=20` keeps memory compacted in the background, at a small CPU cost. Persist it with a file in `/etc/sysctl.d/` if it helps.
- `echo 3 | sudo tee /proc/sys/vm/drop_caches` frees the file cache as well, but Halogen reads its 47.7 GiB lookup table through that cache, so the first prompts afterwards read from disk and run slower.

## NPU models

Halogen can serve small models on the NPU beside the Flash model, on the same port. Gufo and Strixite cannot. Name them at start, for example `env NPU_MODELS=decider-0.8b,embeddinggemma-2 bin/run.sh halogen start --wait`. Without `NPU_MODELS` the container starts exactly as before. Which models are worth their memory is still open; see the [NPU plan](.scratch/npu/spec.md). Every NPU model Halogen supports is listed in [Models each engine supports](docs/engine-models.md#npu-models).

Their files are listed in `config/npu-files.tsv` and stored under `/home/bogdan/models/npu`, the layout Halogen reads at `/models/npu`. `bin/npu-manifest.sh` derives the list from the record inside the pinned Halogen image, which Halogen uses to refuse any other file. Rerun it after a Halogen pin change and review the diff. A release can republish a model set with new contents at the same paths, and the downloader skips paths that exist, so delete the superseded files first, then run `bin/models.sh download npu`. The launcher accepts only models whose weights are listed there and checks their files before starting. The listed models are `decider-0.8b`, `decider-4b`, `embeddinggemma-2`, `qwen3guard-stream-0.6b` and `wemm-embedding-4b`, plus `d3-lite`, added October 19 and not yet assigned a use (see the [update record](docs/engine-updates.md#october-19-update)), and the text-to-speech models `qwen3-tts-0.6b-customvoice` and `qwen3-tts-1.7b-customvoice`, added October 24. `HALOGEN_DOWNLOAD` stays unset, so the models volume stays read-only.

The host needs the kernel's `amdxdna` driver, NPU firmware and a held GPU fabric clock. Since 0.19.1 the Halogen image carries XRT, the user-space half of the NPU driver, so the launcher mounts no host XRT. 0.20.5 moved it from 2.25.37 to 2.27.0; the kernel 7.3 driver accepted 2.25.37 on November 7 and 2.27.0 on November 17. Halogen's [host XRT option](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.4/docs/NPU.md#host-xrt) remains the fallback if a future kernel refuses the image's copy. On Strix Halo, GPU and NPU work at once can hang the machine or corrupt NPU results while the fabric clock changes speed, so Halogen refuses NPU models unless it is held. Holding it measured about 2.3 W extra at idle on this host, so the launcher holds it only while Halogen runs NPU models: `start` runs `sudo -n halogen-fabric-clock hold` before the container starts, and `bin/run.sh halogen stop` releases it, also when the container has already exited. A suspend can hand the clock back to the driver; this host does not suspend, so the launcher does not handle it. Restart Halogen after a resume.

Keep holding the clock for now. AMD traced the fault to SMU firmware, which ships in the BIOS, and names PMFW 10.100.8.0 as the first version with the fix ([ROCm/TheRock#8709](https://github.com/ROCm/TheRock/issues/8709)). On December 12, `fwupdmgr get-devices` reported SMU 100.8.0 under Framework Desktop BIOS 03.06, the newest Desktop BIOS. That looks like the same version written without the leading `10.`, but AMD has not confirmed that mapping. A November 18 report on 100.16.0 still had fabric errors and hard hangs with the clock on auto, and none over 63 hours with it held. AMD has not answered that report, and the issue is still open. Linux 7.4, at rc6 on December 6, adds no `amdxdna` or Strix Halo SMU change aimed at this fault. A Strix Halo user still froze on the newest standalone `amdxdna` 2.27.0, and AMD closed that issue in favor of the BIOS fix ([amd/xdna-driver#1605](https://github.com/amd/xdna-driver/issues/1605)), so the fix is not expected in the NPU driver. Running without the hold was not tested on this host, because a failure means a hard hang. After a BIOS update, check that `hold` still succeeds: the 100.16.0 reporter's boot-time hold failed until they set it by hand later.

One-time host setup, with the script from Halogen's [`deploy/host/`](https://github.com/peonist-ai/halogen-flash-server/tree/v0.22.4/deploy/host) at the pinned release, unchanged since 0.18.3. Its boot unit is not used. The host's `xrt` and `xrt-plugin-amdxdna` packages are no longer needed; they stay installed only for the host-XRT fallback and `xrt-smi`:

```bash
curl -fsSLO https://raw.githubusercontent.com/peonist-ai/halogen-flash-server/v0.22.4/deploy/host/halogen-fabric-clock
echo "0dbd47c15f1002e0a8997ec7070e96f3e009125068eab8eccbbd49424a594f5a  halogen-fabric-clock" | sha256sum -c
sudo install -m 755 -o root -g root halogen-fabric-clock /usr/local/sbin/
echo "$USER ALL=(root) NOPASSWD: /usr/local/sbin/halogen-fabric-clock" > halogen-fabric-clock.sudoers
visudo -cf halogen-fabric-clock.sudoers && sudo install -m 440 -o root -g root halogen-fabric-clock.sudoers /etc/sudoers.d/halogen-fabric-clock
sudo mkdir -p /etc/systemd/system/user@$(id -u).service.d
printf '[Service]\nLimitMEMLOCK=32G\n' | sudo tee /etc/systemd/system/user@$(id -u).service.d/memlock.conf
sudo systemctl daemon-reload
```

The NPU's memory must be locked: the small set of `decider-0.8b`, `embeddinggemma-2` and `qwen3guard-stream-0.6b` asks for 5.2 GiB. Measured beside Flash, that set used about 6.2 GiB more host RAM and `decider-4b` with `wemm-embedding-4b` about 8.9 GiB. A continuously busy NPU slowed Flash decode by 5 to 7% with the small models and 11 to 12% with the 4B ones; see the [update record](docs/engine-updates.md#first-npu-run). A rootless container cannot lock more than its user, and the desktop session inherits systemd's 8 MiB default, so the drop-in raises it to 32 GiB for this user only. Log out and back in, then check `ulimit -Hl`. The launcher refuses NPU models below 4 GiB.

`halogen-fabric-clock status` needs no root. `bin/run.sh halogen status` shows the configured NPU models. The [dashboard helper](docs/monitoring.md#dashboard-controls) has a Halogen + NPU button for the small set and shows NPU busy, power, loaded models and locked memory while they run.

### Text to speech

Name one text-to-speech model per start, alone or beside other NPU models. It speaks on `/v1/audio/speech` in OpenAI's request shape, so OpenAI clients work with `base_url` `http://localhost:8731/v1`:

```bash
env NPU_MODELS=qwen3-tts-1.7b-customvoice bin/run.sh halogen start --wait
curl -s localhost:8731/v1/audio/speech -H 'Content-Type: application/json' \
  -d '{"model":"qwen3-tts-1.7b-customvoice","input":"Hello from the NPU.","voice":"ryan"}' -o hello.wav
# Stream raw 24 kHz audio to the speakers as it is made
curl -sN localhost:8731/v1/audio/speech -H 'Content-Type: application/json' \
  -d '{"model":"qwen3-tts-1.7b-customvoice","input":"Streaming speech.","voice":"serena","response_format":"pcm","stream":true}' \
  | aplay -f S16_LE -r 24000 -c 1
```

The voices are `aiden`, `dylan`, `eric`, `ono_anna`, `ryan`, `serena`, `sohee`, `uncle_fu` and `vivian`. `input` takes up to 4,096 characters, about two and a half minutes of speech. `response_format` is `wav` or `pcm`, not mp3. Only the 1.7B accepts `instructions`, a speaking style such as `"read this like a calm audiobook narrator"`. On this host the 0.6B spoke about 1.5 times faster than real time and the 1.7B slightly faster than real time. Short NPU requests, such as a decision of up to 1,024 tokens, run between a speech request's steps; other NPU requests wait while one speaks. The dashboard's Halogen + NPU button starts no speech model unless `DASHBOARD_NPU_MODELS` names one. Every option is in [Halogen's text to speech](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.17/docs/NPU.md#text-to-speech).

## Optional dashboard

Start the independently managed Prometheus, node-exporter and blackbox-exporter containers:

```bash
bin/monitor.sh pull
bin/monitor.sh start
bin/monitor.sh status
```

Open the printed `file://` address of [the dashboard page](config/monitoring/dashboard.html) in a browser. One page shows live CPU, RAM, swap, GTT, memory pressure, disk activity and accessible GPU sensors, followed by the running engine's inference metrics with explicit engine-specific reporting limits. Choose a refresh interval of 1, 2, 5, 10, 15 or 30 seconds in its header; the default is 2 seconds, matching the scrape interval. Gufo and Strixite readiness use the official blackbox-exporter; stop and restart an existing stack to load new scrape/probe configuration. Use `pull` first only if a pinned monitoring image is missing or changed. Use `bin/monitor.sh prometheus logs --follow` for logs and `bin/monitor.sh stop` to stop only monitoring. All services listen on loopback. History survives restart with seven-day and 2 GiB size-based retention. See [monitoring setup and limits](docs/monitoring.md) for permissions, measured overhead and cleanup. Inference remains usable without the dashboard.

For start, stop and log controls on the page, run `bin/dashboard.py` instead and open the `http://127.0.0.1:9099/` address it prints. The page then has buttons to start and stop monitoring and one engine at a time, and a drawer that follows container logs. The helper runs in the foreground, listens on loopback only and can run nothing except those fixed `bin/run.sh` and `bin/monitor.sh` commands. See [dashboard controls](docs/monitoring.md#dashboard-controls) for its boundaries. To start it from the KDE desktop without a terminal, see [Desktop shortcuts](docs/desktop-shortcuts.md).

## Update engine images

`bin/update.py` checks all three publishers' `latest` image tags, validates stable release versions and Linux AMD64 metadata, pulls changed images by their resolved digests, then atomically updates the image and version pins in `config/pins.env`. It prints release notes only for engines whose pin changes, covering every release since the pinned one. It refuses version downgrades and writes none of the pins if any pull fails. Previously pulled images remain available. Updating requires Skopeo in addition to the ordinary launcher requirements. Skopeo is already installed on the validated host.

The updater includes Strixite and normalizes an optional leading `v` in OCI release versions before comparison and pinning. Model revisions are never changed implicitly. The October 11 update selected Halogen 0.18.0, Gufo 0.12.0 and Strixite 0.2.4, followed by [basic runtime checks](docs/engine-updates.md). The October 12 update moved Halogen to 0.18.1, checked briefly at 32K context, and Gufo to 0.13.0, not started yet. The October 14 update moved Halogen to 0.18.3 and Gufo to 0.15.0, followed by the same basic checks for all three engines.

```bash
bin/update.py --check   # Inspect available images and release notes without changing anything
bin/update.py           # Pull changed images and update all three pins
bin/update.py --pull    # Pull all resolved images even if their pins are already current
```

The output shows versions, digests, advertised image revisions and the release notes of every stable version after the current pin up to the one being selected, oldest first, so a jump over several releases also shows the ones it skipped. Gufo and Strixite use their GitHub Releases pages. Halogen currently publishes no GitHub Releases, so the updater explicitly uses the matching version section from its tagged `CHANGELOG.md`. Notes are shown only for engines whose image pin changes. Missing notes are reported without substituting a different release. GitHub rate-limit or other HTTP failures, including the tag lookup, abort the update before pulls and pin changes.

This tracks published stable images, not every commit on `main` or the `edge` tag. Release notes are publisher claims, not local validation results. Review them for model-format and runtime compatibility before restarting. The script does not rebuild source, execute the new images, upgrade model revisions, download weights, alter Pi settings or restart an active container. There is no `--build` flag because these are prebuilt upstream images. Content-addressed layers do not need a global cache prune to fetch a newer image.

To use an updated pin, finish the current request, then explicitly restart one engine and verify it:

```bash
bin/run.sh halogen stop
bin/run.sh halogen start
bin/run.sh halogen status
bin/run.sh halogen smoke
```

Use `gufo` or `strixite` instead for that engine. An image update leaves the currently running container on its existing image until you restart it. Repeat `status` until ready. Run `python tests/live.py ENGINE` for Halogen/Gufo or `python tests/strixite_live.py` for Strixite after a release change to verify conversation, tools and cancellation before relying on it for coding. With Halogen started as `env NPU_MODELS=d3-lite,decider-0.8b,embeddinggemma-2`, `python tests/npu_live.py` sends fixed decision, System One and embedding requests; compare its output with the last update record.

After a Gufo image update, the `iq4-xs` profiles stay unavailable until the `flash_next_iq` module is rebuilt for the new image, because its store is keyed by the image digest. Rerun the [install command](docs/gufo-extensions.md#iq4_xs-profiles-on-this-host) with the new `GUFO_IMAGE`, then check both profiles. The 0.39.0 image and its module store are retained for rollback.

For a deliberately fresh prompt cache, stop all managed engines first and run `bin/update.py --fresh-cache`. This archives only the `halogen`, `gufo` and `strixite` cache directories under the launcher's `CACHE_ROOT`, normally `$HOME/.cache/strix-halo-inference`, into a timestamped sibling archive. The next start creates an empty engine cache. A shared startup lock prevents a managed engine from starting during rotation. Old data is preserved, not deleted, so archives still consume disk space and may contain private conversation state. No weights, unrelated Podman caches or host page caches are cleared. This command also performs the ordinary image update, so review `--check` first. `--check` cannot be combined with `--pull` or `--fresh-cache`.

Review updates with `git diff -- config/pins.env`. To roll back, restore the previous image and version assignments together, pull that digest if it was removed during cleanup, then explicitly restart the selected engine. Do not restore the entire file if it contains unrelated model-pin edits you want to keep. Digest-only current images can appear untagged and reclaimable in Podman; do not use blanket image pruning to clean this setup. Preserve every current engine and monitoring pin.

## Container boundaries

- Separate rootless Podman containers, using upstream images where practical.
- Images and model revisions are pinned in versioned configuration. No moving `latest` tags or review builds are used.
- Start with manual launches. Add user-level systemd Quadlets after both engines work reliably. Do not enable both at login.
- Run only one engine at a time. Separate containers do not create additional GPU memory, and both engines need most of the host's shared memory.
- Publish Halogen at `127.0.0.1:8731` and Gufo at `127.0.0.1:8080`, subject to checking for existing listeners. Do not expose internal engine ports.
- Pass `/dev/kfd`, `/dev/dri` and the NPU's `/dev/accel/accel0` to every engine. The NPU device is world-readable and writable on this host, so it needs no group. Only Halogen uses it, when [NPU models](#npu-models) are named. With `crun`, preserve supplementary GPU groups. This host's `runc` path was verified with directly accessible GPU devices. If devices require group-based access and the container cannot access them, use `crun` rather than changing device permissions.
- Halogen uses its documented host IPC setting. Both launchers request unlimited container memlock, but rootless Podman silently clamps this to the host user's hard limit, raised to 32 GiB on this host for NPU models. The GPU-backed weight allocation worked even at systemd's 8 MiB default. Optional Halogen `mlock` is not enabled. No seccomp disablement, privileged mode or writable host control mount is used. With NPU models, the fabric clock is held by a root-owned host script through one narrow sudoers rule, not from the container.
- Only `bin/run.sh gufo start` adds `io_uring_setup` and `io_uring_register` to Podman’s default seccomp profile. Gufo registers prompt-cache buffers to pin pages long-term so host memory compaction can’t move those pages and pause GPU queues. It submits no I/O through the ring. `io_uring_enter` stays blocked. Allowing the two calls slightly widens the container’s kernel attack surface because `io_uring` has had [kernel CVEs](https://nvd.nist.gov/vuln/detail/CVE-2024-35831). Networking is unchanged and the port stays on `127.0.0.1:8080`.
- Each Gufo start regenerates `$CACHE_ROOT/gufo-seccomp.json` outside the mounted prompt cache from Podman’s active profile (`/usr/share/containers/seccomp.json` here). If the default action changes from `SCMP_ACT_ERRNO` or the profile explicitly lists any of the three calls, startup stops for policy review. To verify Flash-Next pinning, look for equal, nonzero `long_term_pinned_bytes` and `committed_bytes` in the `backing_prepared` or `backing_grown` events in `bin/run.sh gufo logs`. A zero pin count with committed host pages indicates fallback. The pinned 27B runner omits these events.
- Keep existing BIOS, kernel and IOMMU settings for the first baseline. Investigate any required host tuning explicitly rather than applying it silently.

## Model storage

`/home/bogdan/models` is the central host directory. It is not part of this repository and must be bind mounted into each inference container at `/models`. Use a read-only mount during inference:

```text
/home/bogdan/models:/models:ro
```

Use the existing publisher/model directory convention:

```text
/home/bogdan/models/
  peonist-ai/halogen-qwen3.8-27b-ht4/     # Halogen stock 27B checkpoint, tokenizer and optional vision tower
  peonist-ai/halogen-qwen3.8-27b-ht4-heretic/ # Halogen 27B reflink, tokenizer link and Heretic adapter links
  peonist-ai/halogen-qwen3.8-flash-next/  # Halogen native checkpoint and lookup table
  peonist-ai/halogen-qwen4-35b-a3b-ht4/  # Halogen Qwen4 checkpoint, lookup table, draft head, tokenizer and optional vision tower
  unsloth/Qwen3.8-Flash-Next-GGUF/       # Gufo target, shared MTP head, optional projector
  incoai/Qwen3.8-Flash-Next-DFlash2-GGUF/ # Gufo Flash-Next DFlash2 drafter
  unsloth/Qwen3.8-27B-GGUF/              # Gufo 27B target and optional projector
  wemoh/Qwen3.8-Flash-Next-strixw/       # Strixite trial weights, n-gram table and tokenizer
```

Downloads happen on the host before inference. The inference containers receive no automatic-download setting and mount the entire central directory read-only. Downloads that share a destination root share a lock. Optional projector and MTP manifests use the central model root. Override the host root with `MODELS_DIR` only when deliberately using another central store.

Generated prompt caches live under `$HOME/.cache/strix-halo-inference/ENGINE/PROFILE`, each mounted writable at `/cache`. Each named weight profile has a separate directory; the unmanaged Gufo override uses `custom`. Older caches directly under the engine directory remain on disk but are not reused by this launcher. Override their parent with `CACHE_ROOT`. Disk caches are capped at 16 GiB per engine for the active configuration. Gufo additionally caps retained RAM snapshots at 2 GiB. Since 0.15.0 Gufo stages disk writes through a fixed 1 MiB buffer, so the launcher sets no staging limit. Since 0.20.1 Halogen also keeps the end of each reply in its RAM prompt cache by default, about 112 MiB a conversation and evicted like any other entry, so a conversation's next turn continues from the reply instead of processing it again. This replaced the `HALOGEN_FORK_MAP=auto` keep the launcher set before. A change to those settings starts Halogen's disk cache in a new directory; Halogen leaves the old one in place. These caches contain conversation state and must not be committed or shared between engines.

`bin/cache.sh all status` shows each engine's cache size. `bin/cache.sh ENGINE clear` deletes that engine's cache files, and `all` clears all three; the next turn of every conversation then processes its whole prompt once. It refuses while the engine's container exists or a start is in progress, and keeps the empty directory the launcher mounts. Nothing is archived; `bin/update.py --fresh-cache` remains the archiving alternative. The dashboard's Cache buttons run the same command.

Strixite creates its own `$HOME/.cache/strix-halo-inference/strixite/PROFILE` on first start, with a 16 GiB disk cap and an 8 GiB MemAvailable margin for retained RAM state. That margin is not a RAM-cache cap or a memory reservation. Its model store remains read-only, with all prompt state directed to `/cache`.

Pre-existing empty directories and four `.ini` files under `/home/bogdan/models` are untouched. Only the selected Halogen, Gufo and Strixite repositories have received downloads.

## Checks and remaining work

The Halogen/Gufo coding comparison and Strixite Pi tool check share a fail-closed Bubblewrap filesystem and process sandbox. Model-driven Pi tools and independent acceptance code see only the current writable synthetic workspace, immutable temporary settings and read-only software. They cannot access live Pi files, host projects, models, engine caches or GPU devices. Host networking is shared for localhost inference, not sandboxed. See [comparison operation and isolation](docs/thinking-comparison.md) and [Strixite test scope](docs/strixite.md). With the existing Bubblewrap and Homebrew installation, `PYTHONDONTWRITEBYTECODE=1 python tests/pi_sandbox.py` checks the real boundary without inference.

```bash
bash -c 'for file in bin/*.sh tests/*.sh; do bash -n "$file" || exit; done'
shellcheck -x -P SCRIPTDIR bin/*.sh tests/*.sh
tests/models.sh
tests/update.sh
python tests/run.py
python tests/status.py
PYTHONDONTWRITEBYTECODE=1 python tests/monitor.py
PYTHONDONTWRITEBYTECODE=1 python tests/dashboard.py
PYTHONDONTWRITEBYTECODE=1 python tests/weights.py
PYTHONDONTWRITEBYTECODE=1 python tests/strixite_metrics.py
```

The offline model test verifies refusal to overwrite a corrupt, size-correct model file and rejection of missing weights. The offline update test checks all-or-nothing pin changes on pull failure, correct release-section selection, refusal to rotate caches with an active engine, archive preservation and version-downgrade refusal. Its CLI stubs test project policy, not external provider compatibility. `tests/live.py ENGINE` requires a running model and verifies multi-turn recall, forced tool arguments, streaming disconnect slot release and generation after cancellation. It does not run during ordinary offline checks.

Both packages are downloaded and fully hash-verified. Gufo passed autoregressive and MTP validation, with identical greedy text on two comparison prompts. Both engines pass readiness, generation and lifecycle checks at the default 256K allocation. Next, compare matched prompts using the same power profile, sampling and thinking settings, including near-capacity prompts. Record generation quality, cold prompt processing, follow-up latency and memory pressure. Different weight formats make this a practical setup comparison, not a pure engine benchmark. Restart-safe disk restoration, near-capacity workloads and multi-request serving still need validation before adding Quadlets.

Large models can leave little memory for the desktop and other applications. Do not treat successful startup as proof that full context or multiple sessions will fit safely.
