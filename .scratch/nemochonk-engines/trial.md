# Mistral 5 Nano vision trials, 19 December 2026

**Integrate Crucible first for Nano with embedded vision, one stream, 32K and RAM-only caching.** Both engines passed the requested checks. Crucible used about 3.45 GiB less peak GTT, shipped ready to run without a third-party module and had higher throughput on the single text probe. It does mean adding a third engine to the launcher. Gufo is a credible alternative if minimizing launcher changes matters more. Its native module needs review and a rebuild against each new runtime. Gufo also answered the first image sooner in this run (1.63 vs 2.40 s including generation). Keep 128K opt-in until longer real workloads are tested. No launcher changes were made.

## Qualification

Ryzen AI Max+ 395, Radeon 8060S, CachyOS 7.3.9-2-cachyos, 105.47 GiB GTT limit, balanced power before and after each run. Sequential order was Crucible 32K, Crucible 128K, Gufo 32K, Gufo 128K. The 32K checks used Chat Completions, one session, temperature zero, low reasoning effort and a 1,024-token cap unless noted. They adapt [tests/live.py](../../tests/live.py) for Nano's reasoning budget and per-engine idle endpoints. The earlier messages include each engine's actual replies. The tool function was inspected only. No tools were executed.

| Check at 32,768 positions | Crucible v0.49.0 | Gufo 0.43.0 + mistral5 0.3.0 |
|---|---|---|
| Readiness and discovery | Pass, HTTP 200 `/health` ok, 1 × 32,768, active and queued 0, `/v1/models` showed `mistral-5-nano` and vision true | Pass, HTTP 200 `/ready` ready, same model, 32,768 and text + image in discovery, loader confirmed 1 session |
| Generation and two-turn recall | Pass, `ready`, then `OK` → `violet`, 78/93 cached | Pass, `ready`, then `OK` → `violet`, 80/95 cached |
| Forced named tool | Pass, `report_ready({"status":"ready"})` | Pass, same call |
| Streamed automatic / forced tools | Pass, same call in each, 1 / 1 argument fragments | Pass, same call in each, 2 / 2 fragments |
| Disconnect after first content | Pass, cancel after 586 generated tokens, active and queued zero within 0.614 s of close | Pass, cancelled after 569 tokens, single slot idle within 0.102 s |
| New generation after disconnect | Pass, exact `ready` | Pass, exact `ready` |
| Disconnect during 17,024-token prefill | Pass, interrupted at 4,109 tokens, zero output, idle in 1.532 s, then `ready` | Pass, interrupted at 2,048 tokens, zero output, idle in 1.014 s, then `ready` |
| Effort low / high on 23 × 17 + 6 | Pass, `397` at both efforts, 21 / 18 reasoning tokens | Pass, `397` at both efforts, 21 / 22 reasoning tokens |
| RAM cache and disk settings | Pass, `/v1/crucible/kv-pool` supported, two segments totaling 843,579,392 bytes, normal pressure, spill disabled and zero disk bytes | Pass, 2,147,483,648 bytes RAM granted, disk capacity 0, `disk_cache=off` |
| Stop, port release and memory release | Pass, stop 0.72 s, no listener, empty Podman and KFD | Pass, stop 0.72 s, no listener, empty Podman and KFD |

Both streamed tool probes required exactly one indexed call, a nonempty ID, valid assembled arguments, terminal `tool_calls` and `[DONE]`. Both used “Use report_ready with status ready.” The effort check verifies acceptance and correct answers, without assuming monotonically longer reasoning.

### Vision answers verbatim

Two locally generated 672 × 420 inline PNGs. A shows a red square left of a blue circle, with K73M below. B has a green square and an orange circle, with R48X. Neither expected values nor filenames were sent in the prompts. The follow-up repeated the same image and prior turn. The schema required exactly three string properties, no extras, with `strict: true`. The client parsed the JSON and checked exact key/value equality.

| Probe | Crucible | Gufo |
|---|---|---|
| A, OCR and layout | Pass, `K73M — left: red square; right: blue circle.` | Pass, `K73M — left: red square; right: blue circle.` |
| A, right of the square | Pass, `Blue circle`, 475/495 cached, 0.413 s | Pass, `Blue circle`, 471/491 cached, 0.446 s |
| B, same prompt and dimensions, different pixels | Pass, `R48X — left: green square; right: orange circle.`, 13/414 cached | Pass, `R48X — left: green square; right: orange circle.`, 0/414 cached |
| A + strict JSON schema | Pass, `{"code":"K73M","left_color":"red","right_color":"blue"}` | Pass, `{"code":"K73M","left_color":"red","right_color":"blue"}` |
| A then B | Pass, `K73M, R48X` | Pass, `K73M, R48X` |
| B then A | Pass, `R48X, K73M` | Pass, `R48X, K73M` |
| A twice | Pass, `K73M, K73M` | Pass, `K73M, K73M` |
| Additional A replay, `spec: 0` | Pass, `K73M — left: red square; right: blue circle.`, 414/414 cached | Not run, Crucible-specific request switch |

### Load, memory and throughput

Ready time includes Podman launch and readiness polling. Crucible reports planned resident bytes before conversation cache and reserve. Gufo reports device usage at load completion. Use the same host GTT counter for cross-engine comparisons. Steady is the sample at the end of requests before shutdown. The table shows GiB except for seconds and Samsung temperatures in °C (composite / sensor 2). The page cache was left alone, so these are warm or partially warm starts.

| Engine / context | Ready s | Startup report | GTT before / ready / peak / steady / stopped | Min MemAvailable | Swap before / peak / stopped | Drive at gate / peak |
|---|---:|---|---|---:|---|---|
| Crucible 32K | 17.39 | 58,207,657,152 B (54.21) | 0.46 / 55.56 / 55.56 / 55.56 / 0.45 | 64.19 | 0.38 / 0.59 / 0.50 | 50.85 / 58.85 → 53.85 / 73.85 |
| Crucible 128K | 12.06 | 58,847,026,368 B (54.81) | 0.44 / 55.56 / 55.56 / 55.56 / 0.44 | 65.14 | 0.50 / 0.51 / 0.51 | 48.85 / 55.85 → 49.85 / 65.85 |
| Gufo 32K | 14.18 | 59,963 MiB (58.56) | 0.44 / 59.00 / 59.01 / 59.01 / 0.45 | 59.78 | 0.50 / 0.50 / 0.50 | 46.85 / 54.85 → 49.85 / 68.85 |
| Gufo 128K | 13.07 | 60,507 MiB (59.09) | 0.45 / 59.54 / 59.54 / 59.54 / 0.45 | 59.27 | 0.50 / 0.50 / 0.50 | 45.85 / 52.85 → 49.85 / 68.85 |

At 131,072 configured positions, each server again exposed the correct vision-capable model and answered `ready`. Each retrieved `TANGO-582` from the start of the same 38,643-token synthetic log (Crucible 20.049 s, Gufo 24.495 s). Both stopped in under a second and released memory. This tests beyond 32K, short of a full 128K window. The full image and lifecycle suite ran at 32K only.

One informational speed sample each on a warm 32K server after the functional checks. The same 160-line voyage log plus a request for a 600-word lighthouse story yielded 2,442 prompt tokens each. Temperature zero, low effort, MTP enabled, 256 output tokens, balanced power. Rates from each response's `timings`, excluding cached prompt tokens. Different repacking, draft policies and cache hits prevent isolating engine speed.

| Engine | Cached / processed | Prefill | Decode | Drafts accepted / proposed | Wall time |
|---|---|---|---|---|---|
| Crucible | 13 / 2,429 | 1,949.55 tok/s | 66.58 tok/s | 111 / 186 | 5.098 s |
| Gufo | 0 / 2,442 | 1,600.28 tok/s | 38.28 tok/s | 116 / 231 | 8.225 s |

**Both speed samples hit the length limit with empty visible content.** Each reported 255 reasoning tokens in 256 generated tokens. These rates measure internal generation. Allow more room for reasoning in clients, even on low. No story quality or visible answer speed claim.

## Warnings and limits

- Crucible over two starts emitted two no-key wildcard-listener warnings, two notices about ignoring the image's `CRUCIBLE_CONTAINER_OPEN_BIND` engine switch and two lenient-field notices. Both logs confirmed the three allowed hosts and host sockets bound only to 127.0.0.1. Two intentional cancellations at 32K were recorded as `crucible_cancel`. No permission relaxation or thermal wait was needed. Container memlock was clamped to 40 GiB, seccomp mode 2 on every leg.
- Gufo build and listing took 24 s. One local-source warning, two CMake CMP0218 developer warnings about ignored deprecated-variable settings, zero compiler warnings and one expected offline registry DNS failure from `extension list`. It listed `mistral5 0.3.0 [installed, ready]`. Module SHA-256 `d09e32bb1b75ce22e62ef8aa9514c3d206084ef7092fbb6c08343ff929ffedbe`. Two runtime warnings were the two deliberate client disconnects. No other runtime failures observed.
- No failures in the requested functional checks. No sampled quality suite, malformed media, maximum image size, standalone extension tests, persistent state, reboot recovery, concurrent users, Pi or desktop integration. The strict schema case verifies one valid result. It cannot establish enforcement across arbitrary schemas. No host configuration changes, no persistent service.

## Files and cleanup

The seven runtime files total 63,329,284,335 bytes. Each SHA-256 matched the [research table](research.md#exact-first-trial-manifest), all five LFS entries matched the Hub SHA-256 values, and the index, params and license matched their Hub Git blob IDs. LICENSE.md is 3,010 bytes, SHA-256 `6fe2ba6703c7530629e338d7e6cbb5e31a3bce8140872798fd75f21f2f70d38b`, independently matched against the pinned raw response. All eight local SHA-256 values and lengths matched [the extension lock](https://github.com/gufo-extensions/mistral5/blob/81bd084651d4e40ad5c118a64ea1452be5c20797/models.lock.json).

- Retained checkpoint including license, 63,329,287,345 logical bytes (58.98 GiB), 63,329,304,576 allocated by `du -sB1`.
- Podman image sizes, 1,705,927,604 bytes for newly pulled Crucible (OCI v0.49.0, revision `f36db9c2f81bd476cee511b8832b6dfa48792f32`) and 3,984,958,715 bytes for existing Gufo. These are image sizes, not exclusive filesystem deltas. No temporary container image was built.
- Allocated trial directories, 401,408 bytes Crucible and 25,165,824 bytes Gufo including 22,188,032 bytes for the isolated extension store. Synthetic fixtures remain in the trial notes directory. No on-disk conversation state.
- Final stop left empty `podman ps`, no KFD process, both ports closed, balanced power, 0.45 GiB GTT immediately after stop versus 0.46 GiB before the first launch. Desktop GTT fluctuates at idle. Swap ended about 0.13 GiB above the initial reading.

## Provenance and isolation

- [Official checkpoint](https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview/tree/9cd610c3f4de49ebdaed5ca745acee74757713d6) under `/home/bogdan/models/mistralai/NemoChonk-Nano-95B-A7B-Preview`. Anonymous HTTPS only (`curl -q` on revision-specific resolve URLs). The [Hub metadata](https://huggingface.co/api/models/mistralai/NemoChonk-Nano-95B-A7B-Preview/revision/9cd610c3f4de49ebdaed5ca745acee74757713d6?blobs=true) identified this commit as public and ungated. No credentials were used or forwarded. No login, terms acceptance or host install.
- [Crucible v0.49.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.49.0) remained the latest published release at preflight. RAM-only conversation state avoids [#168](https://github.com/jaedync/crucible-strix-halo/issues/168). Default packed weights, embedded MTP, no lookup or external drafter.
- [Gufo 0.43.0](https://github.com/gufo-org/gufo/tree/b4ffa663343bc76d565d554a91a4985e8fe005e7), pre-existing stock image, engine revision from its OCI label. [mistral5 v0.3.0 source](https://github.com/gufo-extensions/mistral5/tree/81bd084651d4e40ad5c118a64ea1452be5c20797) via GitHub codeload, gzip archive SHA-256 `6fd1956823d2c706ff9f77c8830dcdb86292bb3439a071577ba8c833b84978c4`, archive commit marker verified. Default MXINT8 copies of dense BF16 weights, embedded vision and MTP-3.
- Host checks before each GPU launch require balanced power, empty Podman and KFD process lists, idle GTT, free port and the [Samsung 990 PRO thermal gate](../../docs/engine-updates.md#launcher-checks) below 70 °C composite. Use the existing GPU, quiet and start locks. Rootless runc, launcher device array, no NPU requests, default seccomp, private IPC, 1 GiB shared memory, localhost publishing, read-only models, no persistent prompt volume. GTT is host-wide and shares RAM. Do not add GTT to RAM usage. Samples every 200 ms can miss shorter peaks.

## Extension review before building

The [manifest](https://github.com/gufo-extensions/mistral5/blob/81bd084651d4e40ad5c118a64ea1452be5c20797/extension.json) declares no extension dependencies, API ≥0.3.76 and one safetensors provider. Its model lock lists exactly the same eight files. The [build](https://github.com/gufo-extensions/mistral5/blob/81bd084651d4e40ad5c118a64ea1452be5c20797/extension.cmake) uses Gufo targets, HIP and ICU, with optional tests and probes. No download, shell hook, extra package installation or invocation of the Nix or Python reference tooling found. The stock installer's registry lookup is separate and runs offline. No runtime network, subprocess, dynamic code loader or arbitrary file output found in the module's compiled sources. This is a targeted review of native code, not a guarantee of safety.

Registration adds the provider, probe and tool dialect. The [probe](https://github.com/gufo-extensions/mistral5/blob/81bd084651d4e40ad5c118a64ea1452be5c20797/probe.cpp) checks the three JSON paths and parses config. The [runner](https://github.com/gufo-extensions/mistral5/blob/81bd084651d4e40ad5c118a64ea1452be5c20797/runner.cpp) reads local Tekken, config and the model. The [weight loader](https://github.com/gufo-extensions/mistral5/blob/81bd084651d4e40ad5c118a64ea1452be5c20797/weights.cpp) rejects empty, dotted-prefix or path-containing shard names, maps the files read-only, parses safetensors headers and checks tensor membership and duplicates against the index. The device uploader stages the model and vision weights through Gufo HIP services. No external projector, draft, model install or additional download required.

## Commands

From the launcher root, with the checkpoint already verified. These paths are the retained trial directories. Use fresh directories for a new build. The flags omitted by Crucible's help (`--offline`, `--no-auto-mtp`, `--no-state-dir`) are handled by the [setup parser](https://github.com/jaedync/crucible-strix-halo/blob/f36db9c2f81bd476cee511b8832b6dfa48792f32/rust/crucible-server/src/cli/zero_config.rs). The network-disabled help check had no devices. No engine state directory is mounted for Crucible. The only persisted data there are host-side trial materials and measurements.

```bash
t=$HOME/.cache/strix-halo-inference/trials
c=$t/nemochonk-crucible
g=$t/nemochonk-gufo
repo=mistralai/NemoChonk-Nano-95B-A7B-Preview
img=ghcr.io/jaedync/crucible-strix-halo@sha256:3aa963bb1214bae5f2d27eaef8bf40327b9cb95fd03b555696d9c29fd89e35a3
GUFO_IMAGE=ghcr.io/gufo-org/toolboxes/gufo-runtime@sha256:c4595aabf4e4222b0daa2966e851ef05612c3bc3704e12569fb838c4ae34cf6d
echo '{"auths":{}}' >"$c/empty.json"
podman pull --authfile "$c/empty.json" "$img"
podman run --rm --network none "$img" --help
gpu=(--device /dev/kfd --device /dev/dri --device /dev/accel/accel0 --ulimit memlock=-1:-1)
ctx=32768
python3 ../gufo-build/scripts/nvme_thermal.py gate "nano-c-$ctx"
podman run --pull=never --rm -d --name "nano-c-$ctx" --stop-timeout 130 --ipc private --shm-size 1g \
  "${gpu[@]}" -p 127.0.0.1:8790:8790 -v "$HOME/models:/models:ro" \
  -e 'CRUCIBLE_ALLOWED_HOSTS=127.0.0.1,localhost,[::1]' -e CRUCIBLE_NO_UPDATE_CHECK=1 \
  "$img" "/models/$repo" --offline --no-auto-mtp --no-state-dir --host 0.0.0.0 --port 8790 \
  --model-id mistral-5-nano --streams 1 --ctx "$ctx" --fit off --vision \
  --memory-reserve-gib 12 --conversation-cache-mib 2048 --lookup 0
# Wait for /health and run the checks before stopping.
podman stop -t 130 "nano-c-$ctx"
```

Gufo uses its stock runtime without rebuilding the image. Extension installation and listing ran without GPU access. The store is read-only at serve time. Like Crucible, Gufo ran with 2 GiB RAM cache and disk cache off for this comparison. Default seccomp sufficed, so these runs did not use the launcher's Gufo-specific io_uring allowances.

```bash
ext=81bd084651d4e40ad5c118a64ea1452be5c20797
curl -q -fsSL "https://codeload.github.com/gufo-extensions/mistral5/tar.gz/$ext" -o "$g/src.tgz"
gzip -dc "$g/src.tgz" | git get-tar-commit-id
mkdir "$g/src" "$g/store"
tar --no-same-owner --no-same-permissions -xzf "$g/src.tgz" -C "$g/src" --strip-components=1
# Review the exported source before running the build.
podman run --rm --network none --read-only --tmpfs /tmp:rw,exec,size=16g \
  --userns=keep-id:uid=1000,gid=1000 --env HOME=/tmp --env XDG_CACHE_HOME=/tmp/cache \
  --volume "$g/src:/src:ro" --volume "$g/store:/extensions:rw" --env GUFO_EXTENSIONS_DIR=/extensions \
  "$GUFO_IMAGE" gufo extension install /src --yes
podman run --rm --network none --read-only --tmpfs /tmp:rw \
  --userns=keep-id:uid=1000,gid=1000 --volume "$g/store:/extensions:ro" --env GUFO_EXTENSIONS_DIR=/extensions \
  "$GUFO_IMAGE" gufo extension list
ctx=32768
python3 ../gufo-build/scripts/nvme_thermal.py gate "nano-g-$ctx"
podman run --pull=never --rm -d --name "nano-g-$ctx" --stop-timeout 60 --ipc private --shm-size 1g \
  "${gpu[@]}" -p 127.0.0.1:8080:8080 -v "$HOME/models:/models:ro" --userns=keep-id:uid=1000,gid=1000 \
  -v "$g/store:/extensions:ro" -e GUFO_EXTENSIONS_DIR=/extensions \
  "$GUFO_IMAGE" gufo serve --host 0.0.0.0 --port 8080 --sessions 1 llm --model "/models/$repo" \
  --served-model-name mistral-5-nano --context "$ctx" --cache-ram-bytes 2147483648 \
  --max-request-bytes 67108864 --speculative mtp
# Wait for /ready and run the checks before stopping.
podman stop -t 60 "nano-g-$ctx"
```

For each engine the second launch changed only `ctx=131072` (including the corresponding container name). The trial harness, synthetic PNGs and request definitions are in `$c/notes`. The two engine directories contain logs, response JSON and memory samples in subdirectories named for context size. Raw responses remain outside Git.
