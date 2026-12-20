# Crucible and Mistral 5 Nano

[Crucible v0.51.2](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.2) ships a gfx1151 HIP backend for [Mistral 5 Nano Preview](https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview/tree/9cd610c3f4de49ebdaed5ca745acee74757713d6). It loads the official mixed-precision checkpoint directly and includes a GPU vision path. The local trial used less GTT than Gufo with the experimental Nano module and required no separate extension build. One Nano checkpoint serves two model IDs. The stock ID is the default.

## Run

Stop any running engine first. Use the same commands from the repository root for a new installation or a previously downloaded checkpoint. If you already have the stock files, rerun `bin/models.sh download crucible` once to add the required sidecar and notices. Use `bin/models.sh verify crucible` to recheck all hashes.

```bash
bin/run.sh crucible pull
bin/run.sh crucible diagnose
bin/models.sh download crucible
bin/run.sh crucible start --weights mistral-5-nano --wait
bin/run.sh crucible status
bin/run.sh crucible smoke
python3 tests/live.py crucible
bin/run.sh crucible logs
bin/run.sh crucible stop
```

The [manifest](../config/crucible-files.tsv) pins 11 files totaling 63,330,333,382 bytes. Keep the eight Mistral files together under `/home/bogdan/models/mistralai/NemoChonk-Nano-95B-A7B-Preview`. The loader needs the directory, including its index, parameters and Tekken tokenizer. There is no separate projector or drafter to download.

## Choose the model per request

Use `http://127.0.0.1:8790/v1` for Chat Completions. Set `model` to `mistral-5-nano` for stock or `mistral-5-nano-ablit` for [reduced refusals](abliterated-models.md#mistral-5-nano-on-crucible). Crucible also accepts the alias `mistral-5-nano-abliterated`. You can enable the edit on the stock ID with `"crucible_ablate": true`. Crucible rejects `"crucible_ablate": false` with either edited ID. No restart is needed.

The launcher passes `--ablate /models/OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored/abliteration_edit.safetensors --ablate-mode request`. The anonymous download adds only the 1,036,800-byte [v2 edit](https://huggingface.co/OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored/tree/ebe02149e9b716be26b00563031bbeed35c69ba2), README and license in that separate directory. Crucible checks the edit hash and isolates prefix reuse by mode. Any local client can select the edit.

Both IDs support vision. Send inline base64 image data URLs. Discovery at `/v1/models` reports `capabilities.vision`. For text only, use `VISION=off bin/run.sh crucible start --wait`. Both IDs stay available. [Pi](pi.md#start-coding-with-crucible) follows the selected mode and context. Leave room for reasoning even at low effort. The smoke and live checks use 1,024 completion tokens for short answers.

## Launch choices

- `--streams 1 --ctx 262144 --fit off` gives both IDs one shared 256K stream. Use `CONTEXT=131072` for the previous 128K window. The checkpoint advertises 1,048,576 positions. The launcher caps context at 262,144. Full-window prompts and concurrency remain untested.
- `--vision` requires the embedded encoder. `--lookup 0` keeps prompt lookup off. The engine uses embedded MTP by default. To disable drafting on one request send `"spec": 0`. The launcher rejects `SPECULATIVE=off` and `SPECULATIVE=mtp` for this engine.
- `--memory-reserve-gib 12` leaves headroom in admission planning. `--conversation-cache-mib 2048 --no-state-dir` keeps prompt reuse in RAM. The [SSD trial](#ssd-conversation-state) restored prefixes after restart on 0.51.2 but slowed decode by about 2%. The writable mount at `$CACHE_ROOT/crucible/mistral-5-nano` follows the usual cache layout. `bin/cache.sh crucible status` measures files only. Stop to discard in-memory state. Check `/v1/crucible/kv-pool` for spill and pool details.
- `--offline --no-auto-mtp` and `CRUCIBLE_NO_UPDATE_CHECK=1` keep provisioning outside serve. The read-only model tree is mounted at `/models`. Podman uses default seccomp, private IPC and 1 GiB shared memory. The unauthenticated listener binds all interfaces inside the container. Publish only to `127.0.0.1:8790` and keep `CRUCIBLE_ALLOWED_HOSTS=127.0.0.1,localhost,[::1]`. Local clients can access the API.
- Readiness uses `/health`, status `ok`, one session and the requested context. The [dashboard](monitoring.md) has a health probe and shared host readings. `status` derives start-to-ready time from Podman timestamps and reports planned resident bytes before cache and reserve while startup lines are available. For observed memory use, read host GTT and RAM separately. Stop allows 130 seconds for graceful exit.

## SSD conversation state

Keep the 2 GiB RAM-only default. On 0.51.2, SSD state restored the prefix after restart, but decode was about 2% slower in two runs per configuration. The ranges did not overlap.

### Local retest on 0.51.2

On December 20 we ran Nano stock with vision, embedded MTP, one 262,144-token stream, balanced power and a 2 GiB host cache. The SSD trial replaced `--no-state-dir` with `--state-dir /cache/states --state-disk-gib 16` in an isolated cache. Each start used the same 49-token story prompt, temperature zero, low effort, one warm-up and five timed replies of 384 tokens. All replies matched and contained only reasoning.

| Launch order | Median decode in tokens/s (range) |
|---|---:|
| RAM after live and vision checks | 67.98 (67.92–68.22) |
| SSD from an empty directory | 66.59 (66.51–66.61) |
| SSD after restart and recall | 66.63 (66.48–66.71) |
| RAM from a fresh start | 67.99 (67.08–68.30) |

With the same 4,040-token synthetic shipping log, both configurations recalled `MAPLE-486` and reused 4,071 of 4,086 follow-up tokens. Time to first token was 109.4 and 115.7 ms with RAM alone and 111.4 ms with SSD.

The launcher’s normal stop took 0.62 s of the 130 s allowance. The state directory held 69 KV pages and two checkpoints. On restart the first request repeated the exact follow-up. Crucible reloaded 63 pages, reused 4,032 tokens, processed 54 and answered correctly with a 207.5 ms time to first token. The turn logged `hit_session` and `replay_hit=false`. Check the token counts to confirm reuse.

### Previous trial on 0.51.0

[Crucible 0.50.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.50.0) moved NVMe and GPU probes off the decode path to address [#168](https://github.com/jaedync/crucible-strix-halo/issues/168). On December 20 we tested 0.51.0 with the default 256K vision profile on balanced power, first with RAM alone and then replacing `--no-state-dir` with `--state-dir /cache/states --state-disk-gib 16`. Both runs kept the same RAM budget.

| Cache | Median decode in tokens/s (range) | Follow-up tokens reused | Time to first token |
|---|---:|---:|---:|
| RAM only | 70.49 (70.41–70.63) | 4,082 of 4,099 | 112.0 ms |
| RAM and SSD | 70.44 (70.36–70.49) | 4,082 of 4,099 | 111.9 ms |

Decode used the same 50-token story prompt, one warm-up and five timed runs per configuration at temperature zero and low effort. All 384 generated tokens went to reasoning and the replies matched byte for byte. The 0.07% difference was within run-to-run variation. For reuse, both runs correctly recalled a code from a separate 4,040-token synthetic shipping log.

After a graceful stop and restart, the SSD pool found 69 pages and reloaded 63 for a new question about the same log. The answer was correct, but Crucible logged `miss`, `replay_hit=false` and zero cached tokens. It processed all 4,092 tokens and took 2.04 seconds to the first token. Check the first turn’s cached and processed token counts when retesting. Page reloads alone do not establish prompt reuse.

## Local trials

On 0.49.0 at the [256K default](engine-updates.md#december-19-crucible-nano-at-256k), the stock ID recovered both identifiers from a 224,098-token synthetic ledger. Crucible planned 55.60 GiB before cache and reserve, up from 54.81 GiB at 128K.

The [per-request checks](engine-updates.md#december-19-crucible-nano-per-request-abliteration) used the same checkpoint and image as the stock trials below. They cover stock parity, prefix isolation, tools, edited vision and the [five refusal probes](abliterated-models.md#mistral-5-nano-on-crucible).

On 2026-12-19 we ran the same checkpoint on Crucible and [Gufo 0.43.0 with mistral5 0.3.0](https://github.com/gufo-extensions/mistral5/tree/81bd084651d4e40ad5c118a64ea1452be5c20797) sequentially on a Ryzen AI Max+ 395 with Radeon 8060S, 128 GiB RAM and 105.47 GiB GTT. Gufo used an isolated extension store for the trial. Both used balanced power, one stream, embedded vision and MTP, 2 GiB conversation cache and no disk state. Each launch passed the Samsung 990 PRO thermal check below 70 °C composite. The page cache stayed warm or partially warm.

Ready includes launch and polling. Crucible reported a plan before cache and reserve, Gufo a device reading at load completion. Compare host-wide GTT across engines. Memory is in GiB unless marked. Drive temperatures are composite and sensor 2 in °C. Sampling every 200 ms may miss brief peaks.

| Engine / context | Ready s | Startup report | GTT before / ready / peak / steady / stopped | Min MemAvailable | Swap before / peak / stopped | Drive at gate / peak |
|---|---:|---|---|---:|---|---|
| Crucible 32K | 17.39 | 58,207,657,152 B (54.21) | 0.46 / 55.56 / 55.56 / 55.56 / 0.45 | 64.19 | 0.38 / 0.59 / 0.50 | 50.85 / 58.85 → 53.85 / 73.85 |
| Crucible 128K | 12.06 | 58,847,026,368 B (54.81) | 0.44 / 55.56 / 55.56 / 55.56 / 0.44 | 65.14 | 0.50 / 0.51 / 0.51 | 48.85 / 55.85 → 49.85 / 65.85 |
| Gufo 32K | 14.18 | 59,963 MiB (58.56) | 0.44 / 59.00 / 59.01 / 59.01 / 0.45 | 59.78 | 0.50 / 0.50 / 0.50 | 46.85 / 54.85 → 49.85 / 68.85 |
| Gufo 128K | 13.07 | 60,507 MiB (59.09) | 0.45 / 59.54 / 59.54 / 59.54 / 0.45 | 59.27 | 0.50 / 0.50 / 0.50 | 45.85 / 52.85 → 49.85 / 68.85 |

At 32K both engines passed two-turn recall, named and streamed tool calls, cancellation during generation and a 17,024-token prefill, then fresh generation. Crucible returned idle within 0.614 s after the streamed disconnect and 1.532 s after the prefill disconnect. Both read `K73M` on a red-square and blue-circle card and `R48X` on a second card of the same dimensions with a green square and orange circle. The follow-up, reversed and repeated pairs, and one strict JSON schema answer all passed. Both servers recovered `TANGO-582` from the longer synthetic log at 128K.

A single 2,442-token story prompt at temperature zero and low effort produced 66.58 tokens/s on Crucible and 38.28 on Gufo. Both used 255 reasoning tokens within a 256-token limit and produced no visible answer. Different cache hits, packing and draft policies limit the comparison. The [launcher check](engine-updates.md#december-19-crucible-0490) separately exercised vision and cancellation with 128K configured.

## Updates

Upstream released several versions per day in December. Check `bin/update.py --check` before updating. Review [release notes](https://github.com/jaedync/crucible-strix-halo/releases), particularly memory fitting, spill defaults and vision support. The updater resolves the stable image digest alongside the other engines. Retain the previous digest and version together for rollback. Repeat the checks above after restarting and verify a known image, disabled spill and memory release. No host tuning was needed despite the diagnostic recommending a higher GTT limit.
