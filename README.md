# Strix Halo inference

Run [Mistral 5 Nano with vision](docs/crucible.md) on Crucible, or compare Qwen3.8-Flash-Next with Halogen Flash and Gufo on a Ryzen AI Max+ 395, Radeon 8060S (`gfx1151`), and 128 GiB shared memory under CachyOS. Gufo also serves Qwen3.8 27B with the Heretic adapter and DFlash2 at 128K.

Separate rootless Podman launchers with digest-pinned upstream images and revision-pinned, SHA-256-verified model downloads. Halogen and Gufo have passed local generation and lifecycle checks with the full native 256K context configured, plus a 40,030-token prompt that exceeds the old 32K limit. Near-capacity prompts remain untested. All 14 files in the default Halogen and Gufo manifests passed a full post-download integrity check. No engine starts automatically at login.

- [Engine research and sources](docs/qwen3.8-engine-research.md), checked October 10, 2026.
- [Podman setup patterns from the existing toolbox](docs/podman-reference.md).
- [Local validation results and limitations](docs/validation.md).
- [Engine updates](docs/engine-updates.md), with current pins, release changes, unused features and the scope of local validation.
- [Models each engine supports](docs/engine-models.md) beyond our Flash-Next setup, including Halogen's NPU models, with what is provisioned here.
- [Pi coding agent setup for all three engines](docs/pi.md), including model-card sampling, thinking controls and compaction settings.
- [Medium versus xhigh for routine coding](docs/thinking-comparison.md), with local exploratory results and a repeatable Pi comparison.
- [Sandboxed coding comparison](docs/coding-comparison.md), with matched tasks, strict tool arguments, memory-release checks and a repeatable smoke gate.
- [Optional single-page monitoring dashboard](docs/monitoring.md), with independently containerized collection, bounded history and explicit memory-accounting caveats.
- [Halogen inference telemetry](docs/halogen-monitoring.md), with native token, processing-speed, pool, cache and speculation readings.
- [Gufo inference telemetry](docs/gufo-monitoring.md), with independent readiness probing, live token progress and explicit engine-specific accounting.
- [Halogen upstream](https://github.com/peonist-ai/halogen-flash-server).
- [Crucible upstream](https://github.com/jaedync/crucible-strix-halo).
- [Gufo upstream](https://github.com/gufo-org/gufo).

## Desktop app

Open the dashboard with `bin/desktop.sh run`, or the **Strix Halo Inference** KDE entry once installed. It bundles one WebView and a Rust control backend, with native header metrics, saved window/fullscreen state and agent inspection. Choose weights and **Image input** before starting an engine. Image input defaults on for Crucible and off for Halogen and Gufo. The running Gufo or Crucible card shows the Pi model ID for that launch. Engines and optional monitoring remain explicitly started and stopped; closing the app leaves them running. The [desktop guide](docs/desktop.md) covers Podman builds, F11, logs and debugging; [shortcut setup](docs/desktop-shortcuts.md) covers the local entry. `bin/dashboard.py` remains the browser fallback.

## First run

Requirements: Linux with accessible `/dev/kfd` and `/dev/dri`, rootless Podman, Bash, curl, Python 3, coreutils and `flock`. Crucible needs 58.98 GiB for Nano including its vision encoder. The optional EXL3 download adds 1.75 GiB. The default Halogen and Gufo downloads need approximately 215.2 GiB in total, plus images, partial downloads and prompt caches. Gufo’s adapter profiles reuse installed base weights. On Flash-Next, the Huihui adapter adds 2.3 MB; the LoRA profile drafts with the default profile's DFlash2. Existing model files are never deliberately overwritten. Halogen is a proprietary binary engine with a [free-use EULA](https://github.com/peonist-ai/halogen-flash-server/blob/main/LICENSE.md). Model licenses apply separately.

Run from this checkout. Launcher commands take the engine first, then the action. Old action-first commands are rejected with a migration hint. Pull and diagnose each engine before downloading:

```bash
bin/run.sh halogen pull
bin/run.sh halogen diagnose
bin/run.sh gufo pull
bin/run.sh gufo diagnose
bin/run.sh crucible pull
bin/run.sh crucible diagnose
```

Halogen 0.27.1, Gufo 0.46.0 and Crucible 0.63.0 are pinned by digest. All Gufo profiles use the release image, including the seven [per-request text LoRA profiles](docs/weight-profiles.md#per-request-text-lora). See the latest local checks for [Crucible](docs/engine-updates.md#december-30-crucible-0630) and [Halogen and Gufo](docs/engine-updates.md#january-1-gufo-0460-and-halogen-0271). `config/pins.env` records the current immutable image digests, release versions and the Halogen model revision. Crucible’s and Gufo’s manifests record the repository and revision of each file. `config/*-files.tsv` records SHA-256, byte size and relative path for each selected file. Downloads use curl, resume `.partial` files and validate hashes before promoting them to final filenames. Downloading a whole upstream repository would fetch unnecessary alternative quantizations, so these manifests select only the required files.

```bash
bin/models.sh download halogen
bin/models.sh download gufo
bin/models.sh download crucible
```

For [EXL3 precision](docs/crucible.md#exl3-availability), also run `bin/models.sh download crucible --exl3`. Packed and Exact use the base download alone.

For image input, also run `bin/models.sh download halogen --projector` after the Halogen base download. For a named Halogen profile, put its name before `--projector`. Use `verify` with the same arguments to hash-check vision files already on disk.

Downloads can take a long time. Repeating the command verifies existing final files and resumes incomplete files. A size or checksum mismatch fails without replacing the existing file. `bin/models.sh verify ENGINE` performs a full hash check. Launches use `check`, a fast presence and size check, rather than reading hundreds of gigabytes before every start.

Crucible downloads (including Mistral 5 Nano), projector downloads and optional MTP downloads are always anonymous. For other downloads, `bin/models.sh download` uses `HF_TOKEN` from the environment or an `HF_TOKEN=` line in the ignored `.env` at the repository root (see `.env.example`). Without a token, those downloads are also anonymous. A read-only or fine-grained read token provides access to gated repositories and raises rate limits. The token goes only to `huggingface.co`. Redirected CDN requests and engine containers never receive it.

Start one engine, wait for its readiness endpoint, then test and stop it:

```bash
bin/run.sh crucible start --weights mistral-5-nano --wait
bin/run.sh crucible status
bin/run.sh crucible smoke
python3 tests/live.py crucible
bin/run.sh crucible stop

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

`start` launches a detached container, not a readiness guarantee. `status` returns nonzero until the service is ready. Check logs after failure. Gufo uses `/ready`, not just its liveness endpoint. A running managed engine blocks another start. `stop` allows 130 seconds for Crucible shutdown and 60 seconds for the other engines and prints host memory afterward. Containers are removed on exit, while model files and on-disk caches remain.

Use `bin/run.sh halogen start --wait` to wait for readiness and print the endpoint. Starting an engine also makes its model Pi's default, and stopping it restores your previous default; see [Pi setup](docs/pi.md#how-the-launcher-sets-up-pi). Substitute `gufo` or `crucible` as needed. Waiting defaults to 300 seconds, adjustable with `START_TIMEOUT=1..3600`. Individual readiness probes are capped at five seconds. Container exit or timeout fails visibly. Timeout or interruption stops only the wait, leaving any running container available for inspection. Check logs or explicitly stop it before retrying. The startup lock is released after container creation, before waiting.

`bin/run.sh halogen logs` prints the last 100 log lines and exits. Use `bin/run.sh halogen logs --follow` for recent output followed by live server logs. Substitute `gufo` or `crucible` as needed. Pressing `Ctrl+C` stops only the viewer, not inference. Following ends when the container exits. Auto-removed containers have no retained Podman logs, so inspect logs before stopping when needed. There is no foreground-start option.

`bin/run.sh halogen status` summarizes the actual container's image identity and OCI version, context, speculation, cache limits and readiness. Current pins and shell overrides do not redefine a running container's configuration. Cache disk usage comes from `du` over the entire mounted cache directory, including records for other configurations, and is not the active engine's retained-cache counter. RAM cache usage is unavailable unless verified telemetry is added. Allocation figures extracted from recent startup logs are labeled historical, not live. They may become unavailable when startup lines fall outside the last 1,000 log lines. Host RAM and swap come from `/proc/meminfo`; GTT comes from each GPU's sysfs counters and includes other GPU users. These are separate accounting views, not additive estimates of free memory. In particular, Halogen's pinned weights can make `MemAvailable` misleading. Status remains nonzero for missing, stopped, paused, starting or unresponsive engines. Inspection, disk usage, log collection and readiness probes have finite timeouts. The monitoring dashboard is not required.

Crucible’s `mistral-5-nano` profile serves [Stock, Prime, Abliterated and Prime + Abliterated](docs/crucible.md#choose-the-model-per-request) from one checkpoint. Omit `--weights` for the same launch. Older installations without the OpenUncensored v2 sidecar need `bin/models.sh download crucible` once. The default is stock Nano with Packed precision, low Pi effort, one 262,144-token stream, vision, embedded MTP and a 2 GiB RAM-only conversation cache.

Open [Nano settings](docs/crucible.md#launch-choices) on the Crucible card to select Pi’s starting model and effort, cap thinking tokens, reserve tokens for the final answer, retry malformed tool calls or change precision, cache, context and speculation. **Context** defaults to 256K and goes up to 1M for Nano. Switch models or effort in Pi with `/model` and `/thinking`. Use [SSD cache](docs/crucible.md#ssd-conversation-state) for reuse after restarts. [Automatic KV cleanup](docs/crucible.md#release-idle-kv-memory) defaults to Off. Set an idle timeout or click **Release idle KV** while running to free unused GPU cache memory.

Flash-Next defaults to one active request with the full native 262,144-token capacity, commonly called 256K. Speculation is on by default. Halogen drafts with `qwen38-flash-next-drafter-r2-ht4.hgn`, which every Halogen Flash-Next weight manifest places beside its checkpoint; the image loads it automatically. The 0.20.7 concurrency mode is enabled by default. This launcher defaults to one active slot. Gufo's Flash-Next `default` drafts with incoai's DFlash2; its `mtp` profile uses the shared Q8_0 MTP head instead. Use `env SPECULATIVE=off` to disable speculation in either engine, or `env CONTEXT=32768` to reduce capacity for a smaller-memory run. Flash-Next context must be between 1,024 and 262,144 tokens. Stop and restart the engine for changes to take effect. Pi’s registration follows the launch context.

For stock Qwen3.8 27B, run `bin/models.sh download halogen 27b` and `bin/run.sh halogen start --weights 27b --wait`. The API model ID is `halogen-qwen3.8-27b`. Halogen’s `27b-heretic` profile serves the same checkpoint with three Heretic PEFT adapters; a request picks one with the model ID `halogen-qwen3.8-27b:heretic`, `:trial-003` or `:trial-006`, and the plain ID stays stock. Loading adapters makes stock requests on that profile about 10% slower, so `27b` stays adapter-free. [27B weights, adapters and optional image input](docs/weight-profiles.md#halogen-stock-qwen38-27b)

Halogen’s [Qwen4 35B-A3B](docs/weight-profiles.md#halogen-qwen4-35b-a3b) profile now uses HT5 with DFlash2 by default. The profile name `qwen4-35b-a3b` and API ID `halogen-qwen4-35b-a3b` stay the same. Run `bin/models.sh download halogen qwen4-35b-a3b`, then `bin/run.sh halogen start --weights qwen4-35b-a3b --wait`. The complete text profile takes 41.66 GiB. HT4 users can reuse the 19.07 GiB lookup table.

Open [Halogen settings](docs/weight-profiles.md#halogen-settings) after selecting weights. Each profile remembers its speculative decoding method, Pi effort, thinking budget, context, active slots, KV precision, prompt cache mode and SSD budget. Defaults are Auto, xhigh, no additional thinking cap, 256K, one slot, 8-bit KV, Fast and 16 GiB on SSD. For Qwen4 HT5, **Context** also offers 512K, 768K and 1M (1,048,576 tokens). Select **SSD cache → Off** for RAM-only conversation state.

Select weights independently for each engine with a named profile. `default` remains the ordinary Halogen or Gufo start; Gufo's default is Unsloth UD 3.1 `UD-Q4_K_XL` at revision `d96201194f103c906994f283f504209dc8d2a10c` with DFlash2 drafting, and `lora` serves the same files with Huihui v2 active by default. A client can [select stock weights per request](docs/weight-profiles.md#per-request-text-lora). Halogen also offers Quat3rnion's pinned r2 as `abliterated-r2`; its stock native v2 remains `default`. The smaller `abliterated-ht43` profile also passed local validation and is the preferred abliterated option on this host; see [trial results](docs/engine-updates.md#november-15-ht43-abliterated-trial). List installed profiles, stop the current engine and start the chosen one:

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

Gufo’s `inkling-2-mini` profile serves Thinking Machines’ 26B MoE with a 262,144-token window, DFlash2 drafting and optional image input. Run `bin/models.sh download gufo inkling-2-mini`, then `bin/run.sh gufo start --weights inkling-2-mini --wait`. For the AtomicChat adapter, use `inkling-2-mini-lora` in both commands. [Weights, API IDs and vision setup](docs/weight-profiles.md#gufo-inkling-2-mini)

Gufo’s `qwen4-35b-a3b` profile serves Qwen4 35B-A3B as `qwen4-35b-a3b` with a 262,144-token window by default and [up to 1M](docs/weight-profiles.md#gufo-settings), DFlash2 drafting and optional image input. The Q4 and Q8 profiles use [Unsloth Dynamic 3.5](docs/weight-profiles.md#gufo-qwen4-35b-a3b). Existing installations need only the first shard of each quantization. The Q4 text profile takes 34.33 GiB. Run `bin/models.sh download gufo qwen4-35b-a3b`, then `bin/run.sh gufo start --weights qwen4-35b-a3b --wait`. `qwen4-35b-a3b-q8` serves UD-Q8_K_XL and takes 59.28 GiB including the same drafter. `qwen4-35b-a3b-lora` and `qwen4-35b-a3b-q8-lora` serve the same weights with SC117's abliteration adapter, applied by default and switchable off per request. All four profiles default to DFlash2. For long-document summaries, download the shared 1.87 GiB head once with `bin/models.sh download gufo qwen4-35b-a3b --mtp`, then use `SPECULATIVE=mtp bin/run.sh gufo start --weights PROFILE --wait`. [Weights, reasoning and vision setup](docs/weight-profiles.md#gufo-qwen4-35b-a3b)

Gufo’s lower-memory `iq4-xs` and `iq4-xs-lora` profiles use the separately installed `flash_next_iq` module, built for the pinned image. `iq4-xs-lora` applies Huihui v2 by default and supports stock requests at scale 0. Both profiles [passed the live suite on 0.46.0](docs/engine-updates.md#january-1-gufo-0460-and-halogen-0271). They reuse the existing shared Q8_0 MTP head. At 256K with one session, Gufo reported 72.50 GiB allocated for stock IQ4_XS and 72.92 GiB with the adapter. See [extension provisioning and validation](docs/gufo-extensions.md#iq4_xs-profiles-on-this-host). The default remains Q4_K_XL.

Gufo’s `default` Flash-Next profile drafts with incoai’s 0.36 GB DFlash2 drafter since December 5. Against the shared MTP head its greedy decoding, with identical output, was 5.9% faster on short prompts and 2.9% faster on two 37K-token prompts, and it used about 1.9 GiB less memory. Image input passed with it. The `mtp` profile serves the same shards with the MTP head: run `bin/models.sh download gufo mtp`, then `bin/run.sh gufo start --weights mtp --wait`. The `lora` profile also drafts with DFlash2; the IQ4_XS profiles still use MTP. [A/B results](docs/engine-updates.md#december-5-flash-next-dflash2-versus-mtp)

For an unmanaged Gufo experiment, `GUFO_MODEL=publisher/model/file-00001-of-00004.gguf bin/run.sh gufo start` still replaces only the model file and keeps the default DFlash2 drafter. It cannot be combined with a non-default profile. This escape hatch checks the first file only; verify all shards yourself. Prefer a named profile for repeatable trials.

Halogen keeps the attention cache in 8 bits by default, about 0.6 of the 16-bit cache's memory. Use `env KV8=off` for the 16-bit cache. Gufo has no such setting.

Halogen defaults to text. After downloading its matching tower (0.84 GiB for Flash-Next, 0.86 GiB for 27B, 0.83 GiB for Qwen4), start with `env VISION=on` to enable images. Halogen refuses a vision-enabled start if the tower is missing. With vision off, it returns HTTP 400 for image requests. Halogen accepts `data:` URLs or bare base64 and refuses remote image URLs. Upstream measures about 5.5 seconds per 1280x800 image and 25 seconds at 2560x1440, the size larger images are scaled down to.

Gufo defaults to text. For image input, run `bin/models.sh download gufo PROFILE --projector` once and start with `env VISION=on bin/run.sh gufo start --weights PROFILE --wait`. Choose `default`, `mtp`, `lora`, `iq4-xs` or `iq4-xs-lora` for Flash-Next, `27b-heretic` or `27b-heretic-v2` for 27B, `inkling-2-mini` and `inkling-2-mini-lora` for Inkling, or `qwen4-35b-a3b` and `qwen4-35b-a3b-q8` for Qwen4. The IQ profiles require the pinned extension. The projector downloads are hash-verified. See [Gufo image input](docs/weight-profiles.md#gufo-image-input) and the [November 24 GPU measurements](docs/engine-updates.md#november-24-image-input) for profile compatibility, image answers and memory use. Vision launches keep the 64 MiB request limit for clients such as Pi that resend screenshots. Text launches inherit Gufo 0.44.0’s 128 MiB default.

### Host memory fragmentation

Large engine launches make the kernel compact memory. The AMD GPU driver asks for physically contiguous 2 MiB blocks, and loading 30 to 80 GiB uses up the free ones, so allocations stall while the kernel reclaims and moves pages. Most of these stalls succeed. How many occur depends on how much model data sits in the file cache, what the previous engine freed and what the desktop holds: launches on December 20 ranged from 352 to 19,036 stalls. Halogen warns at start when few 2 MiB blocks are free and states that a fragmented host can make startup take tens of minutes at 100% of one core. On October 24 and 27 it warned with 237 to 327 blocks free and still started in about 28 s, so a block count alone does not predict a slow start.

The cost shows at startup and in the first request, not in steady generation. On December 20, Nano reached ready in 18.0 s versus 14.2 s, one Gufo first token took 1,157 ms versus 130 ms, and Nano decoded at 67.98 versus 67.99 tok/s after 19,036 versus 1,539 startup stalls. Swap left after a stop is mostly cold desktop memory, compressed in RAM by zswap. The [investigation](.scratch/host-memory-pressure/research.md) has the measurements, sources and options.

`vm.compaction_proactiveness` is `0` on this host, CachyOS's setting rather than the kernel default of 20. That disables periodic proactive compaction; kcompactd still compacts on demand when allocations need it. Check the state with `cat /proc/buddyinfo`: in the `Normal` row, the last two columns count free 2 MiB and 4 MiB blocks.

No host change is applied or recommended. Keeping a loaded engine running when you will reuse it avoids repeated large allocations. If starts become reproducibly slow, measure first, then consider these privileged one-off steps, each with a cost:

- `echo 1 | sudo tee /proc/sys/vm/compact_memory` compacts once. It stalls the whole host while it moves pages and does not guarantee usable blocks, so count its time as part of the start.
- `sudo sysctl vm.compaction_proactiveness=20` adds background compaction at a host-wide CPU and page-migration cost, which can also stall a running engine. Test it at runtime and restore `0` afterwards; persist it in `/etc/sysctl.d/` only if it measurably helps.
- `echo 3 | sudo tee /proc/sys/vm/drop_caches` frees the file cache as well, but Halogen reads its 47.7 GiB lookup table through that cache, so the first prompts afterwards read from disk and run slower. Do not automate it.

## NPU models

Halogen can serve small models on the NPU beside the Flash model, on the same port. Gufo’s launcher has no NPU model option. Name them at start, for example `env NPU_MODELS=decider-0.8b,embeddinggemma-2 bin/run.sh halogen start --wait`. Without `NPU_MODELS` the container starts exactly as before. Which models are worth their memory is still open; see the [NPU plan](.scratch/npu/spec.md). Every NPU model Halogen supports is listed in [Models each engine supports](docs/engine-models.md#npu-models).

Their files are listed in `config/npu-files.tsv` and stored under `/home/bogdan/models/npu`, the layout Halogen reads at `/models/npu`. `bin/npu-manifest.sh` derives the list from the record inside the pinned Halogen image, which Halogen uses to refuse any other file. Rerun it after a Halogen pin change and review the diff. A release can republish a model set with new contents at the same paths, and the downloader skips paths that exist, so delete the superseded files first, then run `bin/models.sh download npu`. The launcher accepts only models whose weights are listed there and checks their files before starting. The listed models are `decider-0.8b`, `decider-4b`, `embeddinggemma-2`, `qwen3guard-stream-0.6b` and `wemm-embedding-4b`, plus `d3-lite`, added October 19 and not yet assigned a use (see the [update record](docs/engine-updates.md#october-19-update)), and the text-to-speech models `qwen3-tts-0.6b-customvoice` and `qwen3-tts-1.7b-customvoice`, added October 24. `HALOGEN_DOWNLOAD` stays unset, so the models volume stays read-only.

The host needs the kernel's `amdxdna` driver, NPU firmware and a held GPU fabric clock. Since 0.19.1 the Halogen image carries XRT, the user-space half of the NPU driver, so the launcher mounts no host XRT. 0.20.5 moved it from 2.25.37 to 2.27.0; the kernel 7.3 driver accepted 2.25.37 on November 7 and 2.27.0 on November 17. Halogen's [host XRT option](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.1/docs/NPU.md#host-xrt) remains the fallback if a future kernel refuses the image's copy. On Strix Halo, GPU and NPU work at once can hang the machine or corrupt NPU results while the fabric clock changes speed, so Halogen refuses NPU models unless it is held. Holding it measured about 2.3 W extra at idle on this host, so the launcher holds it only while Halogen runs NPU models: `start` runs `sudo -n halogen-fabric-clock hold` before the container starts, and `bin/run.sh halogen stop` releases it, also when the container has already exited. A suspend can hand the clock back to the driver; this host does not suspend, so the launcher does not handle it. Restart Halogen after a resume.

Keep holding the clock for now. AMD traced the fault to SMU firmware, which ships in the BIOS, and names PMFW 10.100.8.0 as the first version with the fix ([ROCm/TheRock#8709](https://github.com/ROCm/TheRock/issues/8709)). On December 12, `fwupdmgr get-devices` reported SMU 100.8.0 under Framework Desktop BIOS 03.06, the newest Desktop BIOS. That looks like the same version written without the leading `10.`, but AMD has not confirmed that mapping. A November 18 report on 100.16.0 still had fabric errors and hard hangs with the clock on auto, and none over 63 hours with it held. AMD has not answered that report, and the issue is still open. Linux 7.4, at rc6 on December 6, adds no `amdxdna` or Strix Halo SMU change aimed at this fault. A Strix Halo user still froze on the newest standalone `amdxdna` 2.27.0, and AMD closed that issue in favor of the BIOS fix ([amd/xdna-driver#1605](https://github.com/amd/xdna-driver/issues/1605)), so the fix is not expected in the NPU driver. Running without the hold was not tested on this host, because a failure means a hard hang. After a BIOS update, check that `hold` still succeeds: the 100.16.0 reporter's boot-time hold failed until they set it by hand later.

One-time host setup, with the script from Halogen's [`deploy/host/`](https://github.com/peonist-ai/halogen-flash-server/tree/v0.27.1/deploy/host) at the pinned release, unchanged since 0.18.3. Its boot unit is not used. The host's `xrt` and `xrt-plugin-amdxdna` packages are not needed and were removed on 2026-12-24; the host-XRT fallback would need a matching pair of both:

```bash
curl -fsSLO https://raw.githubusercontent.com/peonist-ai/halogen-flash-server/v0.27.1/deploy/host/halogen-fabric-clock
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

Open the printed `file://` address of [the dashboard page](config/monitoring/dashboard.html) in a browser. One page shows live CPU, RAM, swap, GTT, memory pressure, disk activity and accessible GPU sensors, followed by the running engine's inference metrics with explicit engine-specific reporting limits. Choose a refresh interval of 1, 2, 5, 10, 15 or 30 seconds in its header; the default is 2 seconds, matching the scrape interval. Gufo and Crucible use blackbox-exporter for readiness. Crucible also reports native throughput, request load, token totals, KV pages and speculative acceptance. Stop and restart an existing stack to load new scrape/probe configuration. Use `pull` first only if a pinned monitoring image is missing or changed. Use `bin/monitor.sh prometheus logs --follow` for logs and `bin/monitor.sh stop` to stop only monitoring. All services listen on loopback. History survives restart with seven-day and 2 GiB size-based retention. See [monitoring setup and limits](docs/monitoring.md) for permissions, measured overhead and cleanup. Inference remains usable without the dashboard.

For start, stop and log controls on the page, run `bin/dashboard.py` instead and open the `http://127.0.0.1:9099/` address it prints. The page then has buttons to start and stop monitoring and one engine at a time, and a drawer that follows container logs. The helper runs in the foreground, listens on loopback only and can run nothing except those fixed `bin/run.sh` and `bin/monitor.sh` commands. See [dashboard controls](docs/monitoring.md#dashboard-controls) for its boundaries. To start it from the KDE desktop without a terminal, see [Desktop shortcuts](docs/desktop-shortcuts.md).

## Update engine images

`bin/update.py` checks all three publishers' `latest` image tags, validates stable release versions and Linux AMD64 metadata, pulls changed images by their resolved digests, then atomically updates the image and version pins in `config/pins.env`. It prints release notes only for engines whose pin changes, covering every release since the pinned one. It refuses version downgrades and writes none of the pins if any pull fails. Previously pulled images remain available. Updating requires Skopeo in addition to the ordinary launcher requirements. Skopeo is already installed on the validated host.

The updater normalizes an optional leading `v` in OCI release versions before comparison and pinning. Model revisions are never changed implicitly. See the [engine update record](docs/engine-updates.md) for previous releases and local checks.

```bash
bin/update.py --check   # Inspect available images and release notes without changing anything
bin/update.py           # Pull changed images and update the pins
bin/update.py --pull    # Pull all resolved images even if their pins are already current
```

The output shows versions, digests, advertised image revisions and the release notes of every stable version after the current pin up to the one being selected, oldest first, so a jump over several releases also shows the ones it skipped. Gufo and Crucible use GitHub Releases. Halogen currently publishes no GitHub Releases, so the updater explicitly uses the matching version section from its tagged `CHANGELOG.md`. Notes are shown only for engines whose image pin changes. Missing notes are reported without substituting a different release. GitHub rate-limit or other HTTP failures, including the tag lookup, abort the update before pulls and pin changes.

This tracks published stable images, not every commit on `main` or the `edge` tag. Release notes are publisher claims, not local validation results. Review them for model-format and runtime compatibility before restarting. The script does not rebuild source, execute the new images, upgrade model revisions, download weights, alter Pi settings or restart an active container. There is no `--build` flag because these are prebuilt upstream images. Content-addressed layers do not need a global cache prune to fetch a newer image.

To use an updated pin, finish the current request, then explicitly restart one engine and verify it:

```bash
bin/run.sh halogen stop
bin/run.sh halogen start
bin/run.sh halogen status
bin/run.sh halogen smoke
```

Substitute `gufo` or `crucible` as needed. An image update leaves the currently running container on its existing image until you restart it. Repeat `status` until ready. Run `python tests/live.py ENGINE` after a release change to verify conversation, tools and cancellation before relying on it for coding. With Halogen started as `env NPU_MODELS=d3-lite,decider-0.8b,embeddinggemma-2`, `python tests/npu_live.py` sends fixed decision, System One and embedding requests; compare its output with the last update record.

After a Gufo image update, the `iq4-xs` profiles stay unavailable until the `flash_next_iq` module is rebuilt for the new image, because its store is keyed by the image digest. Rerun the [install command](docs/gufo-extensions.md#iq4_xs-profiles-on-this-host) with the new `GUFO_IMAGE`, then check both profiles. For rollback, keep the previous image and its matching module store together.

For a deliberately fresh prompt cache, stop all managed engines first and run `bin/update.py --fresh-cache`. This archives only the `halogen`, `gufo` and `crucible` cache directories under the launcher's `CACHE_ROOT`, normally `$HOME/.cache/strix-halo-inference`, into a timestamped sibling archive. The next start creates an empty engine cache. A shared startup lock prevents a managed engine from starting during rotation. Old data is preserved, not deleted, so archives still consume disk space and may contain private conversation state. No weights, unrelated Podman caches or host page caches are cleared. This command also performs the ordinary image update, so review `--check` first. `--check` cannot be combined with `--pull` or `--fresh-cache`.

Review updates with `git diff -- config/pins.env`. To roll back, restore the previous image and version assignments together, pull that digest if it was removed during cleanup, then explicitly restart the selected engine. Do not restore the entire file if it contains unrelated model-pin edits you want to keep. Digest-only current images can appear untagged and reclaimable in Podman; do not use blanket image pruning to clean this setup. Preserve every current engine and monitoring pin.

## Container boundaries

- Separate rootless Podman containers, using upstream images where practical.
- Images and model revisions are pinned in versioned configuration. No moving `latest` tags or review builds are used.
- Start with manual launches. Add user-level systemd Quadlets after the engines work reliably. Do not enable multiple engines at login.
- Run only one engine at a time. Separate containers do not create additional GPU memory, and the engines share host RAM.
- Publish Halogen at `127.0.0.1:8731`, Gufo at `127.0.0.1:8080` and Crucible at `127.0.0.1:8790`, subject to checking for existing listeners. Do not expose internal engine ports.
- Pass `/dev/kfd`, `/dev/dri` and the NPU's `/dev/accel/accel0` to every engine. The NPU device is world-readable and writable on this host, so it needs no group. Only Halogen uses it, when [NPU models](#npu-models) are named. With `crun`, preserve supplementary GPU groups. This host's `runc` path was verified with directly accessible GPU devices. If devices require group-based access and the container cannot access them, use `crun` rather than changing device permissions.
- Halogen uses its documented host IPC setting. Crucible uses private IPC and default seccomp. All launchers request unlimited container memlock, but rootless Podman silently clamps this to the host user's hard limit, measured at 40 GiB in the December 19 launcher session. The GPU-backed weight allocation worked even at systemd's 8 MiB default. Optional Halogen `mlock` is not enabled. No seccomp disablement, privileged mode or writable host control mount is used. With NPU models, the fabric clock is held by a root-owned host script through one narrow sudoers rule, not from the container.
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
  mistralai/NemoChonk-Nano-95B-A7B-Preview/ # Crucible Nano checkpoint, tokenizer and license
  jaedynch/NemoChonk-Nano-95B-A7B-EXL3-full-k54/ # Optional calibrated Nano weights, index and notices
  OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored/ # Nano runtime edit, README and license
  peonist-ai/halogen-qwen3.8-27b-ht4/     # Halogen stock 27B checkpoint, tokenizer and optional vision tower
  peonist-ai/halogen-qwen3.8-27b-ht4-heretic/ # Halogen 27B reflink, tokenizer link and Heretic adapter links
  peonist-ai/halogen-qwen3.8-flash-next/  # Halogen native checkpoint and lookup table
  peonist-ai/halogen-qwen4-35b-a3b-ht5/  # HT5 checkpoint, shared lookup table, DFlash2, MTP, tokenizer and optional vision tower
  unsloth/Qwen3.8-Flash-Next-GGUF/       # Gufo target, shared MTP head, optional projector
  incoai/Qwen3.8-Flash-Next-DFlash2-GGUF/ # Gufo Flash-Next DFlash2 drafter
  unsloth/Qwen3.8-27B-GGUF/              # Gufo 27B target and optional projector
```

Downloads happen on the host before inference. The inference containers receive no automatic-download setting and mount the entire central directory read-only. Downloads that share a destination root share a lock. Optional projector and MTP manifests use the central model root. Override the host root with `MODELS_DIR` only when deliberately using another central store.

Generated prompt caches live under `$HOME/.cache/strix-halo-inference/ENGINE/PROFILE`, mounted writable at `/cache` when needed. Each named weight profile has a separate directory; the unmanaged Gufo override uses `custom`. Older caches directly under the engine directory remain on disk but are not reused by this launcher. Override their parent with `CACHE_ROOT`. Crucible defaults to RAM only. Enabling SSD cache stores conversation state under the profile’s private `states` directory. Halogen and Gufo default to a 16 GiB disk cache per active configuration. Both omit the cache mount when SSD caching is off. Gufo also keeps RAM snapshots, 2 GiB by default. Change either limit in [Gufo settings](docs/weight-profiles.md#gufo-settings). Gufo defaults to an 8 MiB disk transfer buffer for Flash-Next. The launcher leaves staging at the engine default. Since 0.20.1 Halogen also keeps the end of each reply in its RAM prompt cache by default, about 112 MiB a conversation and evicted like any other entry, so a conversation's next turn continues from the reply instead of processing it again. This replaced the `HALOGEN_FORK_MAP=auto` keep the launcher set before. A change to those settings starts Halogen's disk cache in a new directory; Halogen leaves the old one in place. These caches contain conversation state and must not be committed or shared between engines.

`bin/cache.sh all status` shows each engine's cache size. `bin/cache.sh ENGINE clear` deletes that engine's cache files, and `all` clears all three directories. The next turn of every conversation then processes its whole prompt once. It refuses while the engine's container exists or a start is in progress, and keeps the empty directory the launcher mounts. Nothing is archived; `bin/update.py --fresh-cache` remains the archiving alternative. The dashboard's Cache buttons run the same command.

Pre-existing empty directories and four `.ini` files under `/home/bogdan/models` are untouched.

## Checks and remaining work

The Halogen/Gufo coding comparison uses a fail-closed Bubblewrap filesystem and process sandbox. Model-driven Pi tools and independent acceptance code see only the current writable synthetic workspace, immutable temporary settings and read-only software. They cannot access live Pi files, host projects, models, engine caches or GPU devices. Host networking is shared for localhost inference, not sandboxed. See [comparison operation and isolation](docs/thinking-comparison.md). With the existing Bubblewrap and Homebrew installation, `PYTHONDONTWRITEBYTECODE=1 python tests/pi_sandbox.py` checks the real boundary without inference.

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
PYTHONDONTWRITEBYTECODE=1 python tests/cache.py
PYTHONDONTWRITEBYTECODE=1 python tests/halogen_metrics.py
PYTHONDONTWRITEBYTECODE=1 python tests/gufo_metrics.py
node tests/coding_guard.mjs
```

The offline model test verifies refusal to overwrite a corrupt, size-correct model file and rejection of missing weights. The offline update test checks all-or-nothing pin changes on pull failure, correct release-section selection, refusal to rotate caches with an active engine, archive preservation and version-downgrade refusal. Its CLI stubs test project policy, not external provider compatibility. `tests/live.py ENGINE` requires a running model and verifies multi-turn recall, forced tool arguments, streaming disconnect slot release and generation after cancellation. It does not run during ordinary offline checks.

All three default downloads have passed SHA-256 verification. Gufo passed autoregressive and MTP validation, with identical greedy text on two comparison prompts. Halogen and Gufo pass readiness, generation and lifecycle checks at the default 256K allocation. Next, compare matched prompts using the same power profile, sampling and thinking settings, including near-capacity prompts. Record generation quality, cold prompt processing, follow-up latency and memory pressure. Different weight formats make this a practical setup comparison, not a pure engine benchmark. Restart-safe disk restoration, near-capacity workloads and multi-request serving still need validation before adding Quadlets.

Large models can leave little memory for the desktop and other applications. Do not treat successful startup as proof that full context or multiple sessions will fit safely.
