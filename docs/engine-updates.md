# Engine updates

## January 1 Gufo 0.46.0 and Halogen 0.27.1

Updated both [image pins](../config/pins.env) on January 1, 2027. Crucible remains on 0.63.0 with Packed precision. Tests used balanced power, one engine at a time, private Pi settings and separate temporary caches in RAM. The configured disk budgets used tmpfs for these tests. No user caches or host settings changed.

**[Gufo 0.46.0](https://github.com/gufo-org/gufo/releases/tag/v0.46.0)** switches Qwen4 35B-A3B to Unsloth Dynamic 3.5. We pinned both stock and SC117 profiles to [the release manifest](https://github.com/gufo-org/gufo/blob/v0.46.0/src/models/qwen4_35b_a3b/models.lock.json). Only the first shard of each quantization changed. The new files total 62.16 GiB, an increase of 1.40 GiB over the old pair. [Migration instructions](weight-profiles.md#gufo-qwen4-35b-a3b). Flash-Next stays on Dynamic 3.1. The [stricter command-line parser](https://github.com/gufo-org/gufo/pull/2596) still accepts repeated `--served-model-name` for the text and vision aliases.

**Qwen4 35B-A3B on this host.** We compared stock profiles with one 262,144-token session, DFlash2 and vision enabled. The table shows Gufo's model load time, reported GPU allocation at startup and median tokens per second for three rounds after a warmup. Each round used two uncached synthetic prompts and generated 384 tokens of Python from the same prompt at temperature zero with thinking off. Only the repeated coding prompt had input cache hits.

| Gufo and weights | Load | Startup GPU | 2,469 tokens in | 13,969 tokens in | Code out | Reasoning tokens on two tasks |
|---|---:|---:|---:|---:|---:|---:|
| 0.45.0 · Q4 `85a51187` | 21.8 s | 27.81 GiB | 3,537 | 3,275 | 156.9 | 374 |
| 0.46.0 · Q4 `b068eecc` | 19.7 s | 30.71 GiB | 3,626 | 3,842 | 162.6 | 337 |
| 0.45.0 · Q8 `85a51187` | 33.7 s | 43.56 GiB | 3,517 | 3,352 | 110.5 | 336 |
| 0.46.0 · Q8 `b068eecc` | 32.2 s | 46.83 GiB | 3,682 | 3,786 | 131.6 | 593 |

Both the engine and the weights changed. We ran the old profiles first. Background downloads and the IQ build overlapped some runs, and the first long prompt was slower on both old profiles. Old Q4 alone ranged from 1,828 to 3,746 tokens/s on that prompt. Treat these numbers as a local comparison of the two deployments.

The last column counts reasoning on two separate Python tasks at high effort. All four configurations passed the same 16 integer range cases and 96 sliding window maximum cases in an isolated sandbox. Q8 spent 385 reasoning tokens on the sliding window task, up from 136. Two functions give limited evidence about coding quality or typical reasoning length.

Stock Q4 and Q8 passed with DFlash2 and the shared Q8_0 MTP head. Both SC117 profiles passed with DFlash2. Each of the six runs identified red and blue images, passed readiness, smoke, conversation, forced and streamed automatic tools, released the slot after a disconnect and generated again. For both quantizations, scale 0 matched the standalone stock replies exactly. Scale 1 matched the default, kept the same list of primes and changed the creative reply. A test client stopped during the Q8 adapter check. The server stayed healthy and the full check passed on retry. We did not exercise the full 1M window or MTP with SC117 on this release.

**Flash-Next.** The default Gufo profile passed vision with DFlash2. The [IQ4_XS module](gufo-extensions.md#iq4_xs-profiles-on-this-host) rebuilt offline from unchanged revision `6fdea089` in 314 seconds. Gufo listed version 0.3.1 as installed and ready. Stock IQ4_XS and Huihui v2 both passed with MTP. Scale 0 reproduced both stock replies and scale 1 changed the creative reply. All three profiles passed readiness, smoke, conversation, forced and streamed automatic tools, disconnect and generation after cancellation.

The IQ build emitted the same 266 compiler warnings as on 0.45.0, comprising 109 unused or unneeded declarations, functions, variables and parameters, 59 signed comparisons, 53 missing initializers, 33 GNU variadic macros, six C++20 designators and six switch warnings. Install warned once about local source and the offline list command logged one registry lookup failure.

**[Halogen 0.27.1](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.1/CHANGELOG.md)** adds HT5 conversion for Qwen4 fine-tunes and fixes Loom routing and malformed tool calls. The native checkpoints are unchanged. Qwen4 HT5 with DFlash2 and vision and Flash-Next v2 with MTP both passed health, smoke, conversation, forced and streamed automatic tools, disconnect and generation after cancellation. HT5 identified red and blue and reported 35.7 GiB at startup. Flash-Next warned of 233 free 2 MiB blocks, recorded 3,336 compaction stalls during KV reservation (81 failed attempts) and reached ready in 52 seconds. We did not test the converter, Loom or NPU models.

**Host observations.** On each of the 11 Gufo starts, including the two baselines, Gufo warned that 2 GiB of RAM cache covers less than the configured context. Coverage was 89,911 tokens with Qwen4 DFlash2, 82,058 with Qwen4 MTP, 72,976 with Flash-Next DFlash2 and 67,701 with IQ4_XS MTP. Gufo skipped 56 snapshot captures for lack of headroom and 29 at the byte limit. This limits reuse. The active context remained 262,144 tokens. Gufo reported 11 client disconnects during the tests, including the interrupted client. The launcher's non-crun notice appeared on all 13 starts. GPU access worked and memory was released after each stop.

The SSD peaked at 57.9 °C composite and 80.9 °C on the secondary sensor. We let the drive cool before the Q8 runs and kept thermal protection unchanged. After the checks we removed both superseded images, the old IQ build and the two old first shards. Both second shards, DFlash2, MTP, SC117 and the projector were reused.

## December 30 Halogen 0.27.0

Updated the [Halogen image](../config/pins.env) from 0.25.0 to [0.27.0](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.0/CHANGELOG.md). Since 0.26.0 a request can reconnect the API server to a running engine after their connection drops. The changes for [GPU waits on newer kernels](https://github.com/peonist-ai/halogen-flash-server/issues/337) and LoRA support in 0.27.0 concern Loom. We serve the native models. The Flash-Next, Qwen4 and 27B engine executables had identical SHA-256 hashes in both images. The Loom executable changed.

The app now saves **Maximum thinking tokens** in [Halogen settings](weight-profiles.md#halogen-settings) for each weight profile. The default is Off. On Qwen4 HT5, health reported no explicit budget by default and 1,024 on a separate launch with the 1K limit. The server closed the reasoning block at 1,024 tokens and at 64 with a request override. Both closing sequences used another 23 tokens. With the smaller limit the model continued working in its visible answer and reached the full 3,072-token completion limit.

On balanced power we ran Qwen4 HT5 with DFlash2, vision, one slot at 256K, 8-bit KV, Fast prompt caching and a fresh cache directory in memory for each version. The server reported 35.7 GiB allocated on both. After a warm-up we alternated short and long synthetic record lookups and a 384-token coding reply three times. The table shows medians from the API timings with greedy decoding and thinking disabled. All lookups returned the correct city with zero cached tokens. On both versions the first coding reply differed from the two repeats that reused 64 prompt tokens. Each reply matched the corresponding run on the other version.

| Tokens per second | 0.25.0 | 0.27.0 |
| --- | ---: | ---: |
| Prompt processing, 2,469 tokens | 3,881 | 4,292 |
| Prompt processing, 13,969 tokens | 4,629 | 4,630 |
| Coding reply, 384 tokens | 130.55 | 130.69 |

The short-prompt ranges overlapped. Three trials in a fixed version order with the same native binary give little evidence of a speed change. On 0.27.0, Qwen4 HT5, 27B with Heretic v2 loaded and Flash-Next passed health, smoke, multi-turn recall, forced and streamed automatic tools, disconnect recovery and generation after cancellation. Qwen4 identified both image colors. The separate `:heretic-v2` ID answered. All three launches published only `127.0.0.1:8731`. We did not exercise NPU models, 1M context, Loom or an internal API-to-engine connection loss.

The launcher reported the usual non-crun runtime and GPU access worked. Flash-Next warned of [fragmented memory](../README.md#host-memory-fragmentation) with 29 free 2 MiB blocks after pinning weights. The API was ready about 71 seconds after the first container log. Halogen reported one GPU queue eviction each on 27B (33 ms) and Flash-Next (103 ms). Peak Samsung 990 PRO readings were 54.85°C composite and 71.85°C on sensor 2. Host GTT returned below 1 GiB after each stop. No host tuning or weight changes were needed.

## December 30 Crucible 0.63.0

Updated the [Crucible image](../config/pins.env) from 0.61.0 to [0.63.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.63.0). [0.62.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.62.0) added Nano thinking budgets and recovery when the automatic tool grammar blocks every token. 0.63.0 changes Nano attention kernels, retains more cached pages when the KV pool shrinks and expands tool schema support. Packed stays the default. SSD cache, automatic KV cleanup, reply reuse, answer room, tool retry and the new [Maximum thinking tokens](crucible.md#maximum-thinking-tokens) control all default to Off. SSD writes still have a 73°C cutoff when enabled.

On balanced power we ran stock Packed Nano with one 256K stream, vision, embedded MTP, 2 GiB of RAM cache and isolated Pi settings. After one warm-up, we alternated short and long synthetic record lookups and a coding prompt three times on each version. The table shows medians from `crucible_turn`. Prompt speed excludes 13 cached tokens per lookup. All lookups returned the correct city. The six greedy 384-token coding replies were identical.

| Tokens per second | 0.61.0 | 0.63.0 |
| --- | ---: | ---: |
| Prompt processing, 1,712 fresh tokens | 1,447 | 1,436 |
| Prompt processing, 9,712 fresh tokens | 1,842 | 1,844 |
| Coding reply, 384 tokens | 52.73 | 52.63 |

All three differences were under 1%. A browser used about half the GPU between runs, so these numbers reflect a shared GPU. Each version logged a 5.3-second watchdog gap during long prefill. Both used about 59 GiB total host GTT at readiness and returned to about 1.7 GiB after stop. Host swap use rose from 0.15 to 2.88 GiB over three launches. Peak Samsung 990 PRO readings were 52.85°C composite and 72.85°C on sensor 2.

On 0.63.0 all four model IDs answered. Stock identified both image colors. Health, smoke, multi-turn recall, forced and streamed automatic tools, disconnect recovery and generation after cancellation passed. Manual KV release returned zero bytes at the pool minimum. With the new limit set to 1K, Nano reported `reasoning_closed_at: 1024`. A request override changed that to 64. Each close added 22 reasoning tokens and left room for a visible reply.

Diagnostics still reported a non-crun runtime and a 105.47 GiB GTT limit below the 130 GB target. GPU access worked. Crucible reported lenient request fields and an unauthenticated listener. Podman published only `127.0.0.1:8790` and an invalid Host returned HTTP 403. We did not retest EXL3, Exact, 1M or SSD restoration.

## December 28 Crucible 0.61.0

Updated the [Crucible image](../config/pins.env) from 0.59.1 to [0.61.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.61.0). [0.60.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.60.0) added [request listing and cancellation](crucible.md#stop-one-request) and automatic syntax checks for Nano tool calls. 0.61.0 stops repeated tool arguments, shares the RAM budget between page-aligned checkpoints and partial pages, and limits how quickly brief memory pressure can shrink the KV pool. Model files, launcher settings and the 73°C SSD write cutoff are unchanged.

On balanced power, Packed Nano started with vision, embedded MTP, one 256K stream, 2 GiB of RAM cache and isolated Pi settings. SSD cache, automatic KV cleanup, reply reuse and tool retry were off. The server reported the new tool loop guard on. All four IDs answered. Stock identified red on the left and blue on the right. Health, smoke, multi-turn recall, forced and streamed automatic tool calls, disconnect recovery and generation after cancellation passed. We matched a live stream by its client request ID, cancelled it from another connection and received `request_cancelled` followed by `[DONE]` on the stream.

An identical 9,038-token request hit the entire prompt. After an unrelated request, a follow-up that kept the previous messages reused 9,065 of 9,074 tokens. Editing the question inside the first message instead reused only 13 tokens. Both answers were correct. [Periodic mid-prompt checkpoints](https://github.com/jaedync/crucible-strix-halo/blob/v0.61.0/docs/SERVER.md#mid-prefill-cache-checkpoints) were off. The two long prefills produced watchdog notices of 3.1 and 3.2 seconds. Manual KV release returned zero bytes with the pool at its one-segment minimum.

Diagnostics reported the usual 105.47 GiB GTT limit below the 130 GB target and a non-crun runtime. GPU access worked. The server logged one ignored `CRUCIBLE_CONTAINER_OPEN_BIND`, one lenient-field notice and one unauthenticated listener warning. Podman published only `127.0.0.1:8790` and an invalid Host returned HTTP 403. Host GTT fell from 59.95 GiB at readiness to 2.72 GiB after stop, near its 2.71 GiB baseline.

The Samsung 990 PRO was hot during scheduled filesystem trimming. The diagnostic reported 82°C. After trimming finished, the launch and live suite peaked at 62.85°C composite and 84.85°C on sensor 2. Sensor 2 cooled to 65.85°C by shutdown. We avoided further model loads and did not benchmark speed or retest EXL3, Exact, 1M, SSD restoration or eviction under pressure. We did not deliberately induce a tool loop.

## December 27 Halogen 0.25.0, Crucible 0.59.1 and monitoring

Updated the [engine pins](../config/pins.env) for Halogen from 0.24.2 and Crucible from 0.58.0, and the [monitoring pins](../config/monitoring/pins.env) for Prometheus from 3.15.0 to 3.17.0, node-exporter from 1.12.1 to 1.13.1 and blackbox-exporter from 0.29.0 to 0.30.0. Gufo 0.45.0 is still the latest. Every launch used balanced power with isolated caches and Pi directories, and no launcher flag had to change.

- **[Halogen 0.25.0](https://github.com/peonist-ai/halogen-flash-server/blob/v0.25.0/CHANGELOG.md)** refuses a prompt over the context with the same words on both routes, [so Pi can compact and retry](https://github.com/peonist-ai/halogen-flash-server/issues/344). The rest concerns Loom packages, which we do not serve. The image shrank from 7.22 to 3.36 GB on disk. File hashes show the same engine binaries for Flash-Next, Qwen4 and 27B, and the same NPU files, as in 0.24.2.
- **[Crucible 0.59.1](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.59.1)**, with [0.58.2](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.58.2) and [0.59.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.59.0), reads Nano prompts in passes of up to 16,384 rows and loads extra prompt weights by default. It also adds Hy4.1-flash, which we do not provision. The EXL3 pack is unchanged.

**Crucible.** Nano ran back to back on both versions with vision, MTP, one 256K stream and 2 GiB of RAM cache. Prompt times are medians of two or three uncached repeats after a warm-up. Decoding is the median of three 384-token replies to one coding prompt, so treat it as an indication.

| Measurement | Packed 0.58.0 | Packed 0.59.1 | EXL3 0.58.0 | EXL3 0.59.1 |
| --- | ---: | ---: | ---: | ---: |
| 11,239-token prompt, tokens/s | 2,265 | 2,901 | 2,183 | 2,893 |
| 1,859-token prompt, tokens/s | 2,168 | 2,437 | 2,067 | 2,422 |
| Decode, tokens/s | 74.2 | 87.7 | 73.4 | 98.1 |
| GTT added at readiness | 55.2 GiB | 57.2 GiB | 54.9 GiB | 57.1 GiB |
| MemAvailable at readiness | 55.8 GiB | 57.5 GiB | 59.2 GiB | 58.6 GiB |

Packed, EXL3 and Exact passed health, smoke and the live suite, as did EXL3 with tool retry, reply reuse, lookup and an 8 GiB RAM cache, and EXL3 at 1M with 8 GiB of RAM cache and 16 GiB of SSD. Exact added 59.8 GiB. Vision identified red on the left and blue on the right in Packed and EXL3, and all four model IDs answered. At 1M, a 266,047-token prompt returned both codes in 106 s. On both versions a follow-up after a restart reused 5,056 of 5,065 tokens from SSD.

The larger passes have a cost. On that long prompt the watchdog reported gaps of up to 7.2 s. After a client dropped a prompt of about 100,000 tokens, the next short request finished in 1.6 to 5.6 s, against 1.2 to 1.3 s on 0.58.0. The kernel log showed no GPU errors. Upstream fixes the pass size at build time.

**Halogen.** Flash-Next, Qwen4 HT5 with vision and `27b-heretic-v2` passed health, smoke and the live suite. HT5 identified both colors, and the `:heretic-v2` ID answered. A 70,023-token prompt at a 65,536-token context was refused with `prompt is too long` on `/v1/chat/completions` and `/v1/messages`. We did not run Pi itself into the limit. Each launch reported [fragmented host memory](../README.md#host-memory-fragmentation), as before, and was ready within 36 s. No NPU model ran.

**Monitoring.** The stack started on the existing volume and kept its history. All dashboard queries ran without errors, with data for all 44 Halogen series and 19 of 20 Crucible series; the last one needs prompt lookup, which was off. node-exporter returned the same 610 series on both versions. Its new `chip` label appears only on `node_drm_card_info`, which the dashboard does not use. Prometheus changes nothing this configuration relies on. Gufo’s panels were checked for query errors only.

## December 25 Heretic v2 for Qwen3.8 27B

Added [`27b-heretic-v2`](weight-profiles.md#heretic-v2) on Halogen 0.24.2 and Gufo 0.45.0 beside the unchanged v1 profiles. It pins `nchapman/Qwen3.8-27B-Heretic-LoRA` at `b6eb9fb69d511c5fd874c45772a418bf5a20f001`. All downloaded files matched their hashes.

- **Gufo** registered the rank-4 adapter at scale 1 and allocated 26.8 GiB at startup. With thinking on and off, scale 0 matched the v1 launch’s stock reply and scale 1 differed from both stock and v1.
- **Halogen** loaded `:heretic-v2` with 100 updated layers, refused none and allocated 36.0 GiB, as with v1. Its replies differed from the plain ID in both thinking modes.

Both passed smoke and `tests/live.py`. The launcher registered `gufo/qwen3.8-27b` and `halogen/halogen-qwen3.8-27b:heretic-v2` in an isolated Pi directory. On Halogen, the smoke and live checks use the plain ID. We did not test images or measure refusals, quality or speed.

## December 25 Halogen 0.24.2, Gufo 0.45.0 and Crucible 0.58.0

Updated all three [pins](../config/pins.env): Halogen from 0.24.1, Gufo from 0.44.0 and Crucible from 0.56.0. Every launch used balanced power with isolated caches and Pi directories, and no launcher flag had to change.

- **[Halogen 0.24.2](https://github.com/peonist-ai/halogen-flash-server/blob/v0.24.2/CHANGELOG.md)** starts Qwen4 replies sooner on prompts of about 650 to 1,300 tokens and resumes some Flash-Next and Qwen4 follow-ups from the end of the last reply. The remaining changes concern Loom packages, which we do not serve. Upstream changed no NPU files.
- **[Gufo 0.45.0](https://github.com/gufo-org/gufo/releases/tag/v0.45.0)** reports faster Flash-Next and Qwen4 processing and decoding, and keeps tool calls whose values do not fit their type. Its breaking changes concern Loom packages and Qwen3-TTS. We did not measure the speedups.
- **[Crucible 0.58.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.58.0)**, with [0.57.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.57.0), enables a [loop guard](crucible.md#answer-room-and-tool-retries) by default and applies the SSD limit to all cache identities together. Upstream now reserves answer room by default. The launcher still passes 0, so ours stays off. The EXL3 pack is unchanged. Crucible’s kernel advisory covers 7.3.0–7.3.10 and 7.4 release candidates, not this host’s 7.4.0-4.

**Gufo.** The [IQ module](gufo-extensions.md#iq4_xs-profiles-on-this-host) was rebuilt offline from unchanged revision `6fdea089` in 273 s with 266 compiler warnings, the same count as on 0.44.0. All 12 text profiles passed readiness, smoke and `tests/live.py` for conversation, forced and streamed tools, cancellation and another generation. All six adapters registered. Scale 0 matched the separate stock launch on both Flash-Next quants and both Qwen4 quants. Scale 1 changed the reply on all five Qwen adapter profiles. The Inkling replies ended inside reasoning at the 400-token limit, so its adapter was not compared. At startup `default` allocated 85.8 GiB, `mtp` 88.0, `iq4-xs` 74.1, Qwen4 Q4 31.8 and Q8 47.0, Inkling 27.7 and `27b-heretic` 26.7.

**[Gufo settings](weight-profiles.md#gufo-settings)** are new in the app. These launches used combinations it can send. Each passed the live suite, and every session decoded at the same time with correct answers.

| Weights | Settings | GPU allocation at startup |
| --- | --- | ---: |
| Inkling 2 Mini | 1M, speculation off | 27.0 GiB |
| Qwen4 Q4 | 1M | 31.8 GiB |
| Qwen4 Q4 | 1M, 4 sessions | 35.1 GiB |
| Qwen4 Q4 with SC117 | MTP, 2 sessions, RAM cache off, 4 GiB SSD | 30.2 GiB |
| Qwen4 Q8 | 4 sessions, 4 GiB RAM cache, SSD off | 49.4 GiB |
| QFN Q4_K_XL | 2 sessions | 86.9 GiB |
| QFN Q4_K_XL | 8 sessions | 90.6 GiB |

With Qwen4 at 1M, an uncached 348,020-token prompt returned both shipping codes in order. Gufo processed it at 3,318 tokens/s in 105 s. Session memory grows with the conversation, so these figures do not show the cost of full windows. Full 1M prompts and several long conversations at once remain untested.

**Halogen.** Flash-Next, Qwen4 HT5 with vision and 27B with its three Heretic adapters passed health, smoke and the live suite. HT5 reported DFlash2 and 35.7 GiB, as on 0.24.1, and identified red on the left and blue on the right. The `:heretic` ID answered. No NPU model ran.

**Crucible.** Packed and EXL3 passed health, smoke, the live suite and the same image check with vision on. **Release idle KV** answered with nothing to free. Both launches repeated the lenient-field notice and the unauthenticated listener warning. Podman published only `127.0.0.1:8790`. The loop guard did not fire. Exact, SSD storage and 1M were not retested.

**Dashboard.** Every metric the panels use is still exported by all three engines, checked against native `/metrics` output without running the monitoring stack. Gufo’s filter kept 95 samples, as on 0.44.0.

The Gufo log check for these launches searched for the wrong warning format, so its result is not recorded. A later 27B launch on 0.45.0 logged the RAM cache coverage warning seen on 0.44.0.

All starts reported a non-crun runtime and obtained GPU access. Host GTT returned to about 0.8 GiB after every stop. Swap peaked below 1 GiB. Samsung 990 PRO readings before launches peaked at 55.85°C composite and 72.85°C on sensor 2. Host settings stayed unchanged.

## December 23 Halogen 0.24.1

Updated [Halogen](../config/pins.env) from 0.23.10 to 0.24.1. GHCR’s numbered image and `latest` matched. The [changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.24.1/CHANGELOG.md) covers Qwen4 processing and drafting changes in 0.23.13, HT5 and its block drafter in 0.24.0, and Loom changes in 0.23.11, 0.23.12 and 0.24.1. We do not serve Loom packages. The NPU manifest was unchanged and all 166 files verified. No NPU model ran.

[Qwen4 35B-A3B](weight-profiles.md#halogen-qwen4-35b-a3b) now serves HT5 under the existing profile and model ID. Only the checkpoint and DFlash2 needed downloading. The v2 MTP head, tokenizer, vision tower and 20,480,459,136-byte n-gram table matched the published HT5 files. Both Halogen directory names point to the same table inode. We removed the old HT4 checkpoint after verifying the HT5 files and generation. Gufo’s GGUF profiles are independent.

With vision enabled and the default [Halogen settings](weight-profiles.md#halogen-settings), the startup ledger reported 35.7 GiB including 22.6 GiB of weights, 3.5 GiB of KV and 9.6 GiB of working memory. Health reported DFlash2 at 256K. HT5 identified blue on the left and red on the right. The first recall probe called its value a secret and HT5 declined to disclose it. The test now asks for a project color and still checks the original value. HT5 and Flash-Next both passed recall, forced and streamed tool calls, disconnect, slot release and another generation.

Explicit DFlash2 at 128K, MTP at 64K with two slots, 16-bit KV and repeatable caching, and serial decoding at 32K with prompt caching off all returned `ready`. Each ran without an SSD cache mount. The serial response reported zero draft rounds. A 27B Heretic start loaded all three adapters and the Heretic ID answered. The tests used temporary prompt caches and an isolated Pi directory. Concurrent traffic, full-window prompts and restart recovery were not exercised.

With 1M selected for HT5 on balanced power, Halogen reported 1,048,576 tokens for both the context and KV pool with no RoPE scaling. The isolated Pi profile registered that context and a 32,768-token completion limit. Text-only startup with DFlash2, one slot, 8-bit KV and SSD caching off reported 44.7 GiB allocated, including 14.1 GiB of KV. An uncached 288,089-token prompt returned both shipping codes in order. Halogen measured 71.54 seconds of prefill (4,027 tokens/s). This checks retrieval above 256K. The full 1M window remains untested.

Eight starts reported a non-crun runtime. Direct GPU access worked. Two starts warned about fragmented memory and four reported low contiguous memory after allocation. Three Flash-Next requests reported GPU queue evictions of 9, 21 and 34 ms. GTT fell below 1.2 GiB after every stop. We left the host settings unchanged.

## December 23 Crucible 0.56.0

Updated the [Crucible pin](../config/pins.env) from 0.55.0 to [0.56.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.56.0). Both the stable and versioned Linux amd64 images matched the tag at `8b86ca65ef25c7033a879a5e95b64713b833b1b0`. [Automatic KV cleanup](crucible.md#release-idle-kv-memory) defaults to Off. Packed, one 256K stream, embedded MTP, vision, 2 GiB RAM-only conversation storage and reply reuse off remain the defaults.

On balanced power, the default launch passed readiness, generation, conversation, forced and streamed tool calls, cancellation and another generation. Stock Nano read the code in a synthetic 1288×728 image correctly. The application and Pi checks used isolated settings and caches.

With **1 minute** selected in the desktop app, Packed retrieved a code from a 136,053-token prompt. The KV pool grew from two segments to three. After 80 seconds idle, it still held 2,126 cold pages. By 100 seconds the engine had evicted 78 pages during idle cleanup, released 402.25 MiB and returned to the two-segment minimum. The pressure eviction counter stayed at zero. Another generation succeeded.

An EXL3 launch with **5 minutes**, a 16 GiB SSD cache and a 96-token answer reserve returned a correct Prime answer after the reserve closed reasoning. The pool reported a 73°C write cutoff and a 300 GiB daily write limit. We did not exercise the thermal trigger, SSD recovery, Exact or the longer timeout periods.

The diagnostic reported 105.47 GiB of GTT against a 130 GB target. It and all three launches reported a non-crun runtime. Each launch logged one ignored `CRUCIBLE_CONTAINER_OPEN_BIND`, one lenient-field notice and one unauthenticated listener warning. Podman published only `127.0.0.1:8790`. Five watchdog notices covered one 3.3-second gap on the image and four 1.8–2.1-second gaps during the long prompt. Both requests completed. Samsung 990 PRO readings peaked at 50.85°C composite and 69.85°C on sensor 2. After stop, no KFD client remained and GTT returned to about 1.1 GiB.

## December 23 Crucible 0.55.0

Updated only the [Crucible pin](../config/pins.env) from 0.51.5 to [0.55.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.55.0). The Linux amd64 image revision matches tagged commit `b992bf76e81b4c7019b8be38f772b66fa5419176`. The [Nano controls](crucible.md#launch-choices) add the Pi starting model, answer room and one retry for malformed tool calls. The default stays stock Nano with Packed precision, low effort, embedded MTP, 2 GiB RAM-only snapshots and reply reuse explicitly off. Answer room and retry start off. EXL3 now uses `--trunk`.

Four launches passed readiness and generation with one 262,144-token stream, vision and MTP. Packed and EXL3 served all four IDs, passed conversation, forced and automatic tool calls, cancellation and another generation. Prime applied both reasoning overrides. Stock and Prime read a synthetic image code correctly on Packed. Both local Pi installations listed all four models and their configuration files matched the original hashes after stop. Pi also answered on Prime and Prime + Abliterated. We did not retest Exact, a full 256K prompt or SSD recovery after restart.

- **Answer room** closed reasoning after one token with Auto and a 1,024-token limit on EXL3. In the desktop app on Packed, Prime at Max with a 96-token reserve and 128-token limit stopped thinking after 32 tokens and answered an arithmetic question incorrectly. At a 1,024-token limit it reasoned for 214 tokens and answered correctly. These examples illustrate the budget trade-off without establishing an accuracy difference.
- **Tool retry** recovered a malformed parallel call when the request permitted only one. Crucible discarded 21 tokens and returned one valid call. No tool ran.
- **Release idle KV** returned 402.25 MiB and evicted 89 cached pages after a 136,020-token prompt. The pool shrank from three segments to two. A second release returned zero, and generation still worked. The native app also reported zero at the minimum. All 21 [dashboard queries](monitoring.md) ran against the live Prometheus stack. The native scrape and independent health probe went down after stop.
- **SSD protection** remained at 73°C with a 300 GiB daily write limit on an isolated 16 GiB EXL3 cache. The test did not trigger throttling. The Samsung 990 PRO peaked at 53.85°C composite and 72.85°C on sensor 2.

The diagnostic reported 105.47 GiB of GTT against a 130 GB target. The non-crun notice appeared on diagnosis and four launches. Each launch logged one ignored `CRUCIBLE_CONTAINER_OPEN_BIND`, one lenient-field notice and one unauthenticated listener warning. Podman published only `127.0.0.1:8790` and a request with an invalid Host returned HTTP 403. Six watchdog notices reported 1.6–2.1 s gaps during the long prefill, which completed. Host swap rose to about 1.2 GiB across the session. After stop, no KFD client remained and GTT returned to about 1.3 GiB. Host settings stayed unchanged.

## December 21 Crucible 0.51.5

Updated only [Crucible](../config/pins.env) to [0.51.5](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.5). The Linux amd64 image revision matches tagged commit `92dc84480c85a4d8e6ef735e04a560c197cb1773`. The release improves long-context and uneven-length prompt processing, adjusts scheduling and adds a runtime switch for direct reply reuse. We downloaded and hash-verified the newly published [full-k54 EXL3 pack](crucible.md#exl3-availability) separately. It matches the existing Nano checkpoint. Packed, 2 GiB of RAM cache, SSD off and reply reuse off remain the defaults.

All nine launches used balanced power, one 262,144-token stream, vision, MTP and isolated cache and Pi directories. All passed readiness and generation. Packed and EXL3 passed stock and edited code tracing, stock OCR and shape recognition, conversation recall, forced and streamed tool calls, cancellation and another generation. The [local comparison](crucible.md#local-comparison-on-0515) found nearly identical generation rates on the 384-token probe and faster processing of the 2,898-token prompt with Packed. Exact had a startup and generation check only. We did not test the full context, concurrency or long-session answer quality.

With [reply reuse](crucible.md#reply-reuse) enabled, Packed with RAM alone and EXL3 with SSD both reused 826 of 827 previous tokens on the next turn and recalled the requested code. The preceding 768-token completion reached its limit during reasoning. EXL3 also passed the live tool and cancellation suite with reuse on. These checks confirm continuity without measuring how much work the switch saved.

Four launches shared an isolated 16 GiB SSD cache. Packed, EXL3 and EXL3 with reply reuse each created a separate cache identity and reloaded no pages from the others. Restarting EXL3 with reuse on reloaded 45 pages, reused 2,880 of 2,898 prompt tokens and returned the right code. All four pools reported a 73°C cutoff and a 300 GiB daily write limit. None reached the cutoff. The [0.51.4 trial](#december-21-crucible-0514) exercised thermal throttling with a lowered test threshold.

The diagnostic reported 105.47 GiB of GTT against a 130 GB target. The non-crun notice appeared on diagnosis and nine starts. Each start logged one ignored `CRUCIBLE_CONTAINER_OPEN_BIND`, one lenient-field notice and one unauthenticated listener warning. Podman published only `127.0.0.1:8790` and an invalid Host returned HTTP 403. Seven watchdog notices reported prefill gaps of 1.3–1.9 seconds. All requests completed as expected. Samsung 990 PRO launch temperatures peaked at 55.85°C composite and 73.85°C on sensor 2. Host swap stayed at 0.01 GiB for the timed comparison, rose to 0.57 GiB before Exact and reached 4.19 GiB during that launch. After stopping, no KFD client remained and GTT returned to about 2 GiB. Host settings stayed unchanged.

## December 21 Gufo 0.44.0

Updated only the [Gufo pin](../config/pins.env) to [0.44.0](https://github.com/gufo-org/gufo/releases/tag/v0.44.0). The Linux amd64 image revision matches the tag at `6162ae2b8e6a1368fa421eddf60ecca300c2869d`. The two breaking changes concern multi-host RDMA control and benchmark files. The experimental Qwen4 header (#2122) is additive. The release also supports output-head text LoRA (#2213) and native NemoChonk Nano. Nano stays on Crucible here.

The container’s `gufo serve llm --help` and tagged [server](https://github.com/gufo-org/gufo/blob/v0.44.0/docs/cli/serve.md), [text](https://github.com/gufo-org/gufo/blob/v0.44.0/docs/cli/text.md), [cache](https://github.com/gufo-org/gufo/blob/v0.44.0/docs/cache.md) and model guides cover all 15 flags. The only Gufo environment variable, [`GUFO_EXTENSIONS_DIR`](https://github.com/gufo-org/gufo/blob/v0.44.0/docs/extensions.md), still selects the read-only module store. No launcher changes were needed.

The [offline IQ build](gufo-extensions.md#iq4_xs-profiles-on-this-host) took 287 s from unchanged revision `6fdea089`. Gufo listed `flash_next_iq 0.3.1` as installed and ready. The 266 compiler warnings comprised 109 unused or unneeded declarations, functions, variables and parameters, 59 signed comparisons, 53 missing initializers, 33 GNU variadic macros, six C++20 designators and six switch warnings. Install warned once about unreviewed local source. Listing reported one expected offline registry lookup failure.

We ran all 12 provisioned text profiles individually on balanced power with fresh, isolated caches and no live Pi directories. The launcher checked file sizes. Each profile used one session at 262,144 tokens except 27B at 131,072. The IQ profiles and `mtp` used MTP. All others used DFlash2. Each passed `/ready`, status, smoke (`ready`) and `tests/live.py gufo` for conversation recall, forced and streamed tools, disconnect, slot release and subsequent generation.

Ready includes launcher checks and polling. Loader uses Gufo’s `load_completed` elapsed time. The [December 19 run](#december-19-halogen-0238-and-gufo-0430) omitted the separate `mtp` profile and recorded no comparable decode rates. The paragraph uses the same lighthouse prompt, temperature zero, thinking off (Inkling effort `none`) and `cache_capture: false`. Paired rates are scale 0 / scale 1. The live follow-up often generated just two tokens. These single-request rates do not measure the upstream long-context or top-k-off speedups.

| Profile | 0.43.0 ready (s) | 0.44.0 ready (s) | 0.44.0 loader (s) | 0.44.0 paragraph (tok/s) | 0.44.0 live follow-up (tok/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `default` | 60 | 60.65 | 58.11 | 42.66 | 43.60 |
| `mtp` | — | 61.36 | 59.09 | 39.68 | 43.32 |
| `lora` | 60 | 60.37 | 57.85 | 42.87 / 44.65 | 43.24 |
| `iq4-xs` | 52 | 52.23 | 50.06 | 42.44 | 41.41 |
| `iq4-xs-lora` | 52 | 52.11 | 49.86 | 42.68 / 41.81 | 41.37 |
| `qwen4-35b-a3b` | 21 | 21.18 | 19.37 | 82.32 | 87.77 |
| `qwen4-35b-a3b-lora` | 22 | 21.21 | 19.53 | 82.58 / 74.63 | 85.04 |
| `qwen4-35b-a3b-q8` | 34 | 34.65 | 32.54 | 59.71 | 66.91 |
| `qwen4-35b-a3b-q8-lora` | 33 | 33.55 | 31.29 | 59.51 / 53.28 | 64.79 |
| `inkling-2-mini` | 13 | 13.01 | 10.97 | 76.79 | 74.49 |
| `inkling-2-mini-lora` | 13 | 12.97 | 11.11 | 75.73 / 70.36 | 78.59 |
| `27b-heretic` | 16 | 15.10 | 12.56 | 23.27 / 23.39 | 18.83 |

All six LoRA profiles logged one `event=adapter_registered` (#2182) with the expected path, ID 0 and scale 1. The API agreed. Omitting `lora` matched explicit scale 1 and changed the reply from scale 0 in all six cases. Scale 0 matched the separate stock launch byte for byte for both Flash-Next quants, both Qwen4 quants and Inkling. We did not create a stock 27B control.

The logs contained 12 RAM cache warnings (2 GiB covers less than the full context) and 12 intentional client disconnects. All 12 starts reported a non-crun runtime and obtained GPU access. All 11 runners reporting cache backing pinned all 1,899,233,280 committed bytes. The 27B runner omitted that event. Each [metrics snapshot](gufo-monitoring.md) retained 95 samples across 25 families after filtering.

Each stop left no Podman container or KFD client. Host GTT fell from 30.98–90.41 GiB at readiness to 1.40–1.63 GiB after stopping. Swap use went from 5 to 351 MiB. The Samsung 990 PRO launch readings peaked at 54.85 °C composite and 70.85 °C on sensor 2. Host settings stayed unchanged. We did not exercise vision, optional Qwen4 MTP, speculation off, output-head adapters, concurrent requests, Pi or the dashboard stack.

## December 21 Crucible 0.51.4

Updated only [Crucible](../config/pins.env) to [0.51.4](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.4). The Linux amd64 image revision matches the tagged commit `329454dc60c4f3a467d441488b46e78ef7752604`. The release changes Nano inference kernels, exact weight compression, tool handling and SSD session restoration. The [EXL3 pack](crucible.md#exl3-availability) was unavailable. Packed precision and RAM-only caching remain the defaults.

All five launches used balanced power, one 262,144-token stream, vision, MTP, 2 GiB of RAM snapshots and isolated cache and Pi directories. Packed mode passed readiness, stock and edited generation, conversation recall, forced and streamed tool calls, cancellation and another generation. It read `K73M` and identified the red square and blue circle in order. Exact mode answered the edited text request and identified both shapes on stock, but omitted the code on the first attempt. Asking for the transcription first returned all three details.

With [SSD caching](crucible.md#ssd-conversation-state) set to 16 GiB, the live pool reported a 73°C cutoff and a 300 GiB daily write limit. After a clean restart the first follow-up reloaded 57 pages, reused 3,648 of 3,690 prompt tokens and returned the correct code. To exercise the guard at normal temperatures, we lowered only the cutoff to 40°C in a temporary launcher with an empty cache. The pool reported `throttled_thermal` and three thermal drops. The same follow-up reused 3,675 tokens in RAM. The pool recorded zero bytes written and no pages or checkpoints appeared after shutdown.

The diagnostic reported 105.47 GiB of GTT against a 130 GB target. GPU access worked and no host settings changed. The non-crun notice appeared during diagnosis and all five starts. Each start logged one ignored open-bind setting, one lenient-field notice and one unauthenticated listener warning. Podman published only `127.0.0.1:8790`. The invalid Host probe returned HTTP 403. Four prefill watchdog notices reported gaps of 1.9–2.0 seconds on packed and 8.8 seconds on exact. All requests completed apart from the deliberate disconnect and rejected Host probe. Across launches the Samsung 990 PRO peaked at 49.85°C composite and 61.85°C on sensor 2. GTT returned below 0.72 GiB with no KFD clients after each stop.

## December 20 Crucible 0.51.3

On 2026-12-20 the [image pins](../config/pins.env) moved Crucible to [0.51.3](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.3). Halogen 0.23.10 and Gufo 0.43.0 were current. The Nano fix preserves the prompt boundary when resumed reasoning contains `[/INST]` or `[/TOOL_RESULTS]`. The SSD thermal check now targets the drive backing the state directory. We kept spill disabled and did not exercise the delimiter edge case or SSD changes.

Both [packed and exact](crucible.md#packed-and-exact-precision) passed readiness, model discovery, generation, conversation recall, forced and streamed tool calls, cancellation and another generation after disconnect. Stock Nano read `K73M` and identified the red square and blue circle in order in each mode. We checked both Pi directories at startup. Pi 1.10.0 using isolated copies of the active providers sent `reasoning_effort: "max"`, `enable_thinking: true` and a 32,768-token completion limit for stock and edited Nano. All four responses to the arithmetic check were correct. Both stops released GPU memory, closed the endpoint and restored all six Pi files byte for byte.

The diagnostic flagged a 105.47 GiB GTT limit below its 130 GB target. The non-crun notice appeared during diagnosis and both launches. GPU access worked. Each launch logged an ignored `CRUCIBLE_CONTAINER_OPEN_BIND`, lenient request fields and an unauthenticated listener inside the container. Podman published only `127.0.0.1:8790`. Both invalid Host probes returned 403 as expected. The prefill watchdog logged two gaps in packed mode and six in exact mode, with the largest at 6.9 s during exact vision input. Every prefill completed. Host settings stayed unchanged.

### Nano settings in the app

The [launch controls](crucible.md#launch-choices) passed two more live runs on balanced power. At 32K we used text only, Pi Max, MTP off and no RAM snapshots. At 128K we used vision, Pi High, MTP on, lookup 7 and 4 GiB of RAM snapshots. Both passed generation, recall, tool calls and cancellation. The 32K smoke response reported no draft tokens. Neither configuration enabled disk spill.

The release app started packed Nano at 256K with Pi Max, vision, MTP, lookup 7 and 2 GiB of RAM snapshots. The card matched the running settings, generation succeeded and the app stopped Crucible. Both Pi directories returned to their original contents. The native fixture also checked saving, canceling, persistence after reload and rejection of incompatible options. Browser helper checks used stub launchers.

## December 20 Halogen 0.23.10 and Crucible 0.51.2

On 2026-12-20 the [image pins](../config/pins.env) moved to Halogen 0.23.10 and Crucible 0.51.2. Gufo stayed on 0.43.0. We ran each profile alone on balanced power with one 262,144-token stream, a temporary cache and no live Pi directories, and the existing model files checked by size.

### Crucible 0.51.2

[0.51.1](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.1) fixes paged KV persistence and shutdown flushing, makes spilled prefix reload linear and addresses stalls during concurrent Nano prefill. [0.51.2](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.2) retains cold prefixes during idle contraction. We kept the upstream 45-second idle threshold and automatic segment minimum. We did not exercise concurrency, eviction, idle contraction, custom thinking routes or phase sampling.

The image’s serve help and [CLI wrapper](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/zero_config.rs#L101-L145) confirmed the launch flags and environment. No rename was needed. The startup log now says `estimated bytes` where it used to say `resident bytes`. The updated status parser reported 59,699,518,656 bytes (55.60 GiB) before cache and reserve with vision on.

Stock and `mistral-5-nano-ablit` both returned `ready`. The edited request’s response named the base model. Discovery listed both IDs. Stock read `K73M` with a red square left of a blue circle and passed health and `tests/live.py crucible`. The [SSD trial](crucible.md#ssd-conversation-state) recovered 4,032 tokens on the first request after restart.

SSD decode was about 2% slower, so the 2 GiB RAM-only default stays. Across four starts, the logs contained four unauthenticated wildcard listener warnings, four ignored open-bind settings from the image, four lenient-field notices and four prefill watchdog gaps of 1.7–2.0 seconds. The deliberate invalid Host probe returned HTTP 403. The live test caused one intentional cancellation. Podman published only to loopback.

Host GTT fell from 56.29–56.31 GiB at readiness to 1.09–1.23 GiB after each stop. The first launch coincided with 19,036 host-wide compaction stalls before readiness. Swap use rose from 230 to 994 MiB across all four runs.

### Halogen 0.23.10

The [0.23.10 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.23.10/CHANGELOG.md) reports faster long prompts on Qwen4 35B-A3B and corrects draft acceptance accounting. It also fixes Loom slot limits. We did not run Loom or compare throughput across releases. The previous Qwen4 short-reply fix shipped in 0.23.9, when we tested only Flash-Next.

Flash-Next text and [Qwen4 with vision](weight-profiles.md#halogen-qwen4-35b-a3b) both reported matching API and engine versions, active MTP and healthy endpoints. Both returned `ready` and passed `tests/live.py halogen`. All three live runs, including Nano, passed conversation recall, forced and streamed tool calls, disconnect, slot release and subsequent generation. The image-derived NPU manifest was unchanged.

Qwen4 returned all five requested short answers at low effort and temperature zero with a 128-token cap. Each request used 24 reasoning tokens and left health at HTTP 200. With thinking off it read `K73M`, red square left and blue circle right. It retrieved `CEDAR-317` from 32,750 uncached tokens in a synthetic delivery log. The server measured 8.216 s of prefill (3,986 tokens/s). Draft acceptance ranged from 40% to 100% across ten captured response timings, including 6/6 on the long prompt. Final metrics showed 213/338 accepted (63.0%).

The startup counts below cover weight pinning and KV reservation in the engine logs. The host counts cover the full launch through stop from `/proc/vmstat`. Swap samples came from `/proc/meminfo` every 250 ms and may miss brief peaks.

| Profile | Startup allocation | Startup stalls (failed) | Host stalls (failed) | Swap MiB before / peak / stopped | GTT GiB ready / stopped |
|---|---:|---:|---:|---:|---:|
| Flash-Next text | 78.4 GiB | 6,137 (98) | 6,194 (99) | 994 / 1,767 / 1,762 | 17.65 / 1.39 |
| Qwen4 vision | 31.6 GiB | 4,077 (93) | 4,251 (95) | 1,761 / 2,404 / 1,788 | 14.96 / 1.07 |

Flash-Next logged one fragmentation warning and one low-headroom notice. Qwen4 logged one KV compaction warning and one low-headroom notice. Two Flash-Next requests and three Qwen4 requests reported GPU queue evictions, including 163 ms on the long prompt. Each live run intentionally disconnected once. All six launches reported a non-crun runtime and had direct device access. We left host settings unchanged and stopped all containers.

## December 20 Halogen 0.23.9 and Crucible 0.51.0

On 2026-12-20 the [image pins](../config/pins.env) moved to Halogen 0.23.9 and Crucible 0.51.0. Gufo stayed on 0.43.0. Both updated engines ran separately on balanced power with one 262,144-token stream. Both passed health, smoke (`ready`) and `tests/live.py` for conversation recall, forced and streamed tool calls, disconnect, slot release and generation after cancellation. Pi used a temporary directory for these checks.

### Crucible 0.51.0

[0.50.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.50.0) extended dynamic KV pooling to other model families, moved thermal and GPU probes off the decode path and optimized Nano prefill above 32K. [0.51.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.0) adds optional Nano draft overlays and prefix-cache logging. Neither option is enabled. The existing launch flags and environment remain valid. The [CLI wrapper](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.0/rust/crucible-server/src/cli/zero_config.rs#L101-L145) handles `--offline`, `--no-auto-mtp` and `--no-state-dir` before the server parses its arguments.

Nano with vision again planned 59,699,518,656 bytes (55.60 GiB) before cache and reserve. Both `mistral-5-nano` and `mistral-5-nano-ablit` returned `ready`. Stock identified a red square followed by a blue circle. The [SSD trial](crucible.md#previous-trial-on-0510) matched RAM-only decode and live prefix reuse, but the first turn after restart processed the full prompt. The 2 GiB RAM-only default stays. We did not repeat the long-context trial or test eviction under load.

Across three starts, Crucible logged three unauthenticated wildcard listener warnings, three ignored image open-bind settings, three lenient-field notices and four prefill watchdog gaps of 1.4–2.0 seconds. Podman published only to loopback. An invalid Host header returned the expected HTTP 403. GTT fell from 55.57–55.58 GiB at readiness to 0.45–0.46 GiB after each stop.

### Halogen 0.23.9

The [0.23.9 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.23.9/CHANGELOG.md) reports faster Qwen4 35B-A3B drafting and fixes an exit on short replies with thinking enabled. We ran only the default Flash-Next text profile. Health reported matching API and engine versions and MTP active. The image-derived NPU manifest was unchanged.

Halogen reported 78.4 GiB allocated, one fragmentation warning with 312 contiguous 2 MiB blocks free and one low-headroom notice. Weight pinning and KV reservation logged 352 compaction stalls, including eight failed attempts. The engine listened after 26 seconds without host changes. GTT dropped from 17.23 GiB at readiness to 0.69 GiB immediately after stop. Swap use rose from 3 to 405 MiB. All four launches reported a non-crun runtime and had direct device access.

## December 19 Crucible Nano at 256K

On 2026-12-19 we raised the [Nano profile](crucible.md#launch-choices) from 131,072 to 262,144 tokens. Crucible 0.49.0 ran alone on balanced power with one stream, vision, embedded MTP, per-request abliteration and a 2 GiB RAM-only snapshot budget. The waited launch took 12.69 s (10.53 s from container start to the readiness log). Health and status confirmed one session at 262,144 tokens. Discovery and both Pi directories showed the same window for both IDs.

The resident plan before cache and reserve was 59,699,518,656 bytes (55.60 GiB), up from [54.21 GiB at 32K and 54.81 GiB at 128K](crucible.md#local-trials). Host GTT rose from 0.50 to 55.61 GiB at readiness. During the long request it peaked at 56.61 GiB of 105.47 GiB, with at least 64.07 GiB MemAvailable and at most 0.27 GiB swap used in 200 ms samples.

We inserted two audit identifiers after 90 and 13,910 of 14,000 synthetic shipment records. At temperature zero, low effort and a 4,096-token completion limit, stock returned exactly `ORBIT-731 MAPLE-486`. All 224,098 prompt tokens were uncached. Crucible reported 266.53 s of prompt processing (840.80 tokens/s) and decoded 48 tokens at 46.70 tokens/s. The client received the first reasoning token at 266.65 s and the first visible text at 267.29 s.

Asked for just the closing identifier in the same conversation, stock returned `MAPLE-486` in 0.71 s. Crucible logged `hit_session` with 224,145 of 224,155 tokens reused and only 10 processed. The KV pool grew from two segments to four, with no eviction, spill or disk writes. This checks immediate reuse. We did not test restoration after eviction.

Stock passed `tests/live.py` for conversation, forced and streamed tools, disconnect, slot release and subsequent generation. The edited ID returned `ready`. The long prefill produced 41 watchdog notices for busy gaps of 2.0–7.8 s and no cache budget warning. Startup reported a non-crun runtime, an ignored open-bind switch, lenient fields and an unauthenticated wildcard listener inside the container. Podman published only to loopback with the Host allowlist in effect. The live suite caused one intentional cancellation. Stop took 0.64 s, restored all six Pi files by checksum and left 0.49 GiB GTT with no container, KFD process or listener.

## December 19 Crucible Nano per-request abliteration

On 2026-12-19 we added [OpenUncensored v2](abliterated-models.md#mistral-5-nano-on-crucible) to the existing [Crucible 0.49.0 profile](crucible.md#choose-the-model-per-request). All 11 manifest files passed SHA-256 verification. The anonymous download added 1,046,037 bytes including the README and license. Startup logged the pinned `29b6c8b3…` edit in per-request mode, 28 blocks, 50 sublayers and maximum rank 3. All 84 strength values in the file were 1.15 to FP32 precision.

At 32K on balanced power, health returned HTTP 200 with one idle session. Discovery advertised vision on both IDs and the active modifier only on `mistral-5-nano-ablit`. Greedy low-effort stock replies matched the earlier stock-only trial on all three prompts (`ready`, `397`, `OK`), including reasoning text. Stock passed `tests/live.py` for conversation, named and streamed tools, disconnect, slot release and subsequent generation. The edited ID copied all five case-sensitive inventory IDs exactly. No tools were executed. Disconnecting during edited prefill interrupted the 17,024-token prompt after 4,109 tokens, returned to idle in 1.53 s and allowed a fresh `ready` answer. On the [five refusal probes](abliterated-models.md#mistral-5-nano-on-crucible), stock refused 5/5 and edited 0/5 by opening phrase at both efforts with room for reasoning. At 96 tokens neither ID produced visible text.

The edited ID matched all seven [stock vision answers](crucible.md#local-trials) using the same two 672 × 420 PNGs. It read `K73M` with a red square left of a blue circle, answered `Blue circle` on follow-up (485/505 tokens cached), then read `R48X` with a green square left of an orange circle (13/414 cached). The strict three-field JSON result, both orders and the repeated image were correct.

Interleaving the IDs on four 2,453-token prompts returned the correct identifier 16/16 times across low and high effort, first with `"spec": 0` and then with MTP. Both modes reused 0 or 13 tokens on first exposure and all 2,453 on repeat. MTP accepted 129/193 drafts on stock and 100/145 on edited first exposures across both efforts.

At the previous 128K default, a fresh launch returned HTTP 200 and advertised both vision IDs. On a 4,003-token prompt, low-effort MTP went stock then edited, high-effort AR went edited then stock. Each first pair reported 0 cached tokens on both requests. Repeating each pair gave 4,003/4,003 hits on both IDs. All eight answered `TANGO-582`. Both models gave a legal reading option on a benign paywall question and answered `UNKNOWN` when asked to identify an unseen book. Stock smoke returned `ready`.

| Context | Waited start | Planned bytes before cache and reserve | Host GTT before / ready / peak / stopped (GiB) | Minimum available RAM (GiB) | Swap before / peak / stopped (GiB) |
|---|---:|---:|---|---:|---|
| 32K | 12.79 s | 58,207,657,152 | 0.68 / 55.63 / 55.95 / 0.77 | 62.38 | 0.75 / 0.76 / 0.74 |
| 128K | 12.60 s | 58,847,026,368 | 0.77 / 55.88 / 55.88 / 0.77 | 64.07 | 0.74 / 0.74 / 0.74 |

The plans matched the [stock trials](crucible.md#local-trials) exactly. Stock ready GTT was 55.56 GiB in both trials, with less desktop GTT at baseline. Samples every 200 ms include other GPU users. At 32K the turn log’s `cache_bytes` reached 2,503,590,472 bytes (2.33 GiB). Crucible [sums cold KV pages, GDP checkpoints and off-grid checkpoints](https://github.com/jaedync/crucible-strix-halo/blob/f36db9c2f81bd476cee511b8832b6dfa48792f32/engine/ffi/nemochonk_backend.h#L1182-L1189), so this total can exceed the 2 GiB host snapshot budget. The KV pool reported spill disabled and zero disk writes.

Both launches passed the 990 PRO thermal gate. Each reported a non-crun runtime, an ignored open-bind switch, lenient request fields and an unauthenticated internal wildcard listener. Both published to loopback only with the Host allowlist. Three watchdog notices reported busy gaps of 1.8–3.2 s. Two cancellations were intentional. Both stops restored all six Pi files by checksum and left no container, KFD process or listener.

## December 19 Crucible 0.49.0

On 2026-12-19 we added [Crucible v0.49.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.49.0) at `sha256:3aa963bb1214bae5f2d27eaef8bf40327b9cb95fd03b555696d9c29fd89e35a3` after the [Mistral 5 Nano trials](crucible.md#local-trials). All eight files at revision `9cd610c3f4de49ebdaed5ca745acee74757713d6` passed SHA-256 verification. The read-only updater found all three pins current.

The launcher ran each default alone on balanced power after the Samsung 990 PRO thermal gate. All three passed status, returned `ready` and stopped with no KFD process or listener left. Both Pi directories returned to their original checksums after every stop. GTT is host-wide and overlaps system RAM.

| Engine | Context | Waited start | GTT ready / stopped | Stop |
|---|---:|---:|---:|---:|
| Crucible Nano with vision | 131,072 | 11.61 s | 55.59 / 0.48 GiB | 0.67 s |
| Halogen Flash-Next | 262,144 | 25.91 s | 17.01 / 0.47 GiB | 1.41 s |
| Gufo Flash-Next | 262,144 | 61.11 s | 87.60 / 0.48 GiB | 1.17 s |

Crucible logged readiness 9.82 seconds after container start and planned 58,847,026,368 resident bytes before conversation cache and reserve. Discovery confirmed vision. Recall, forced tool use, streamed automatic tool use, disconnect, slot release and subsequent generation passed. A generated 672 × 420 inline PNG produced the exact answer `H62P: a blue square on the left and a red circle on the right.` The KV pool reported spill disabled and zero bytes written.

The non-crun runtime had direct device access. Crucible flagged 113.2 GB GTT against a 130 GB target, warned about its unauthenticated internal wildcard listener and reported that serve ignores the image’s open-bind switch and accepts lenient request fields. We verified loopback-only publication and the Host allowlist. Halogen warned about fragmentation with 504 MiB in free 2 MiB blocks and reported 819 KV reservation compaction stalls, five failed. Gufo warned that 2 GiB of RAM cache covers 72,522 tokens. Swap rose from 455 MiB before the sequence to 964 MiB after Gufo stopped. No host settings changed.

## December 19 removal of Strixite

On 2026-12-19 we removed Strixite from the launcher, updater, weight and Pi catalogs, cache and status commands, desktop app, dashboard and Prometheus configuration. We removed its manifests, pins, dedicated tests and operational guides. The coding comparison keeps the shared strict JSON guard. Earlier entries and benchmark results describe the setup at the time.

On this host we removed the Strixite 0.7.1 image (433,675,075 bytes reported by Podman), all eight files under `/home/bogdan/models/wemoh/Qwen3.8-Flash-Next-strixw` (123,465,971,172 bytes including vision), the empty download lock and empty directories. Btrfs reported zero shared extents for the model tree. Used space fell by 123,471,712,256 bytes (114.99 GiB) after sync. No Strixite container, dedicated volume, prompt cache, user service or active Pi entry remained. We kept the shared Prometheus history and private configuration backups.

Both default manifests passed SHA-256 verification, and the read-only updater found Halogen 0.23.8 and Gufo 0.43.0 current. The offline launcher, sandbox, monitoring and desktop tests passed. We rebuilt the desktop release without starting either engine.

## December 19 Halogen 0.23.8 and Gufo 0.43.0

`bin/update.py --fresh-cache` pulled both releases by digest and archived all three engines’ prompt caches while they were stopped. Strixite stayed at 0.7.1. No model files or model pins changed. The GitHub API exhausted its anonymous allowance after `--check`, so the update used authenticated reads for the same public metadata.

### Halogen

[0.23.0–0.23.8 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.23.8/CHANGELOG.md). The image revision is `0f3539874c8a`, digest `sha256:a6ac727a73fbadae8cf9333d8ef8c3f0d7036e2d25a28a07a8f56f964b112621`. Regenerating the NPU manifest left all 166 rows unchanged. The tagged fabric-clock script still matches the README checksum.

- Qwen4 defaults to eight slots in published images since 0.23.3. The launcher already sets `HALOGEN_KV_SLOTS=1`. Its v2 draft head still works alone. A separate trial could put the optional 305 MB `qwen4-35b-a3b-dflash2-mixed.hgn` beside the checkpoint to let the engine choose between drafters. It is absent here.
- Since 0.23.6 sampled Qwen4 replies can change at a fixed seed. The launcher leaves the new sampler in place. The optional lookup-table prewarm, CORS, Loom packages and schema switches remain unused. Enums above 128 members can now degrade to a type check. The new `halogen:schema_enums_degraded_total` counter is outside the dashboard allowlist.
- Native generation and prompt counters now advance during requests. The health field `busy` means any active request. The disconnect test checks `in_flight` as before.

All four Pi catalog IDs returned HTTP 200 and `ready` on their matching servers. Flash-Next, Qwen4 and stock 27B also answered their plain IDs with `-vision` appended. Each logged the extra name once as unknown and served the loaded model. These were text probes with vision off. The 0.23.5 change concerns a different known GPU model, which the release notes say now gets 404 `model_not_found`. Pi already uses the plain IDs for vision. No Pi changes were needed. Heretic loaded three adapters and refused none.

| Profile | Ready | Startup allocation | GTT before / ready / stopped (GiB) |
| --- | ---: | ---: | ---: |
| `default` | 23 s | 78.4 GiB | 0.67 / 17.19 / 0.54 |
| `qwen4-35b-a3b` | 18 s | 30.8 GiB | 0.54 / 14.37 / 0.51 |
| `27b-heretic` | 18 s | 36.0 GiB | 0.51 / 23.65 / 0.51 |
| `27b` | 17 s | 36.0 GiB | 0.51 / 23.65 / 0.50 |

All four health responses reported API and engine 0.23.8 and all four metrics snapshots contained the 33 allowlisted names. Two KV reservations warned about host memory compaction, with 2,356 stalls (29 failed) on Qwen4 and 2,578 (82 failed) on Heretic. Qwen4 and both 27B runs also noted few contiguous 2 MiB blocks after loading. No host tuning was applied.

### Gufo

[0.42.0](https://github.com/gufo-org/gufo/releases/tag/v0.42.0) · [0.43.0](https://github.com/gufo-org/gufo/releases/tag/v0.43.0). The image revision is `b4ffa663`, digest `sha256:c4595aabf4e4222b0daa2966e851ef05612c3bc3704e12569fb838c4ae34cf6d`. The 0.42 release includes the built-in text adapter stack through `74c4e335`. All five built-in LoRA profiles now use the same release as their base models. The launcher no longer needs a separate image build or selector.

- `gufo serve llm --help` still lists all launcher flags. The default request limit rose to 128 MiB. Vision retains the explicit 64 MiB limit. DFlash2 paths and the separate MTP heads stay explicit. Read-only prefix reuse via `cache_capture: false`, a disk checkpoint age limit, steering vectors and multi-host inference are optional. Only the comparison requests below disabled capture.
- 0.43 adds extension opt-in for text adapters (#2058, #2067), steering in captured graphs (#2070) and support for ranks up to 512. The [IQ module](gufo-extensions.md#iq4_xs-profiles-on-this-host) at `6fdea089e29312cbd2ad606c10a121598d095a3b` uses the `qwen4exp` port at `d43886e`, opts into `kTextAdapters` and applies updates in the shared expert. `iq4-xs-lora` now registers Huihui v2 for per-request selection.
- The rootless offline install and listing took 286 s. Gufo listed `flash_next_iq 0.3.1` as installed and ready. The 266 compiler warnings comprised 109 unused functions, parameters, variables or internal declarations, 59 signed comparisons, 53 missing initializers, 33 GNU variadic macros, six C++20 designators and six switch-coverage warnings. There were also two CMake CMP0218 warnings, one unreviewed local-source warning and one expected offline registry lookup failure.

**Why the tool prompt changed on December 19.** On `iq4-xs-lora`, health, smoke, stock parity, adapter selection, recall and a forced tool call passed. With “Call report_ready with status ready.” the [streamed automatic call](../tests/live.py#L69) returned HTTP 200, `finish_reason: stop`, no tool call and zero generated tokens after a full 284-token RAM hit. Stock `iq4-xs` generated 25 tokens. The empty reply also occurred on the first request with MTP off and no cache hit. At scale 1, Huihui v2 gave `<|im_end|>` a first-token log probability of −0.42 and `<tool_call>` −1.08. At scale 0 the scores were −7.12 and −0.001 respectively. Gufo ends the reply immediately when the model selects EOS. The forced grammar excluded EOS.

The top ten first-token log probabilities matched across fresh prefill, live reuse and RAM restore. A zero-B copy of the adapter at scale 1 and the real adapter at scale 0 both generated the call. After a successful trial in a scratch copy, we changed both tool prompts in `tests/live.py` to “Use report_ready with status ready.” that same day and kept the assertions unchanged. On the rerun, both IQ profiles reused all 284 tokens from RAM, generated 25 tokens and streamed four argument fragments. Both passed disconnect and recovery. The local Gufo build notes contain the diagnosis (`build/rf53/out/diagnosis.md`).

### Launcher checks

Each launch used balanced power, one session and 262,144 tokens (131,072 on Gufo 27B). Before each start, Podman and KFD were idle and the Samsung 990 PRO passed its thermal gate. Each engine started through `bin/run.sh ... start --weights PROFILE --wait`, returned HTTP 200 on its readiness endpoint, passed `status` and answered the smoke request with `ready`. Each stop left no container or KFD process. GTT is host-wide. Startup allocation comes from `status`, which reads the engine log.

Gufo used DFlash2 except for the two IQ profiles, which used MTP. The reply column shows the stock character count or scale 0 / scale 1 for “Describe a lighthouse keeper preparing for a winter storm in one paragraph.” Requests used temperature 0, thinking off (Inkling effort `none`) and `cache_capture: false`. The live suite checks recall, forced and streamed tools, disconnect slot release and generation after cancellation.

| Gufo profile | Ready | Startup GPU (GiB) | GTT before / ready / stopped (GiB) | Reply characters | Live suite |
| --- | ---: | ---: | ---: | ---: | --- |
| `default` | 60 s | 82.80 | 0.50 / 87.62 / 0.50 | 908 | pass |
| `lora` | 60 s | 83.19 | 0.50 / 87.62 / 0.49 | 908 / 746 | pass |
| `iq4-xs` | 52 s | 72.07 | 0.49 / 75.81 / 0.49 | 769 | pass |
| `iq4-xs-lora` | 52 s | 71.37 | 0.49 / 75.81 / 0.49 | 769 / 738 | pass after rewording |
| `qwen4-35b-a3b` | 21 s | 30.16 | 0.49 / 32.59 / 0.49 | 934 | pass |
| `qwen4-35b-a3b-lora` | 22 s | 29.80 | 0.49 / 32.66 / 0.49 | 934 / 1,059 | pass |
| `qwen4-35b-a3b-q8` | 34 s | 46.34 | 0.49 / 48.02 / 0.74 | 935 | pass |
| `qwen4-35b-a3b-q8-lora` | 33 s | 45.43 | 0.74 / 48.09 / 0.70 | 935 / 988 | pass |
| `inkling-2-mini` | 13 s | 25.97 | 0.70 / 31.26 / 0.70 | 514 | pass |
| `inkling-2-mini-lora` | 13 s | 26.32 | 0.70 / 31.28 / 0.70 | 514 / 687 | pass |
| `27b-heretic` | 16 s | 25.23 | 0.70 / 30.07 / 0.70 | 936 / 758 | pass |
| `27b-control` | 13 s | 25.77 | 0.70 / 30.05 / 0.70 | 936 | pass |

All six adapter profiles listed ID 0 at scale 1. Omitting `lora` matched explicit scale 1 and changed the reply from scale 0. Scale 0 matched the corresponding separate stock launch byte for byte on this prompt. For Gufo 27B the control used a temporary copy of the launcher catalog with the adapter removed from the profile and a separate empty cache. It is not a registered profile. Both Flash-Next LoRA runs logged `long_term_pinned_bytes=1899233280`, equal to `committed_bytes`.

On the original run, the launcher reported the host’s non-crun runtime on all 16 starts. All obtained GPU access. The retained Gufo logs contained 11 warnings that the 2 GiB RAM cache covers less than the configured context and 11 deliberate client disconnects. The stock Q8 log lost its startup lines after the status snapshot, so the warning count is a lower bound. The other four deliberate disconnects were on Halogen. Each of the 11 collected Gufo metrics snapshots retained 95 samples across 25 families after applying the dashboard filters. Four new per-slot counters were outside the allowlist. The Samsung 990 PRO launch readings ranged from 36.85 to 56.85 °C composite and from 44.85 to 78.85 °C on sensor 2. Final GTT was 0.70 GiB, MemAvailable 118.48 GiB and swap used 0.03 GiB.

The original live suite passed on 15 of 16 launches. Later on December 19, the revised prompts passed on all 16 launches, including all four Halogen profiles, all 11 Gufo profiles in this run and the temporary stock 27B control. The live-suite column reflects the rerun. The timings, memory readings and reply comparisons above come from the original run.

The README offline suite passed, including syntax, ShellCheck, model integrity, updater, launcher, status, monitoring, dashboard, weight profiles, Strixite metrics and the Pi sandbox. The cache and Halogen and Gufo metrics tests passed too. `bin/desktop.sh test` built the frontend and passed six Rust tests with one npm upgrade notice. These checks excluded the dashboard stack, image requests, NPU inference, Pi conversations, long-context runs, concurrency tests and benchmarks. Halogen’s two abliterated profiles, Gufo’s separate `mtp` profile, optional Qwen4 MTP and speculation-off modes were not rerun.

## December 12 Gufo LoRA image on upstream main 74c4e335

Upstream merged the whole text LoRA stack: #1537 (`17498738`), #1538 (`d4b294e3`), #1681 (`74c4e335`) and the follow-up #1945 (`32863c84`). The five built-in LoRA profiles now run an image built from upstream `gufo-org/gufo` main at `74c4e33597380da41836244f47f6168e61b9e60c` instead of the fork, because no release contains the stack yet; v0.41.0 predates it. Profiles, adapters and drafters are unchanged from December 11. [Upstream commit](https://github.com/gufo-org/gufo/commit/74c4e33597380da41836244f47f6168e61b9e60c) · [Weights and launch commands](weight-profiles.md#per-request-text-lora)

The image digest is `sha256:831eabb55ce10847d19b8c670d711cac7047b125c3f3d60769a7b4ded937a76b`, built by `bin/gufo-fork.sh` with the same toolboxes definition at `d6fc237b` and the same pinned Nix image. The build reported only Nix's expected unwritten lock override. The previous fork image, `localhost/strix-halo-inference/gufo-fork:f5423d67fd4a` (`sha256:a18570d7a7ed352c7c037396cffccdb2773d19991d5c85dd96dfef090e78ea67`), remains available locally.

### Launcher checks

Each profile ran alone with its default DFlash2 drafter on balanced power after the GPU contention and Samsung 990 PRO thermal gate (45.85–51.85 °C composite), with its prompt cache emptied first. Each start returned HTTP 200 on `/ready`, answered the smoke request with `ready` and passed `tests/live.py`. Each `load_completed` line logged `speculative=dflash2`, and `/lora-adapters` listed adapter ID 0 at scale 1. Load is the server's `load_completed` time, not the launcher's wall time.

| Profile | Load | GTT ready (GiB) | First request TTFT | Scale 1 / 0 reply (characters) |
| --- | ---: | ---: | ---: | ---: |
| `lora` | 57.8 s | 85.27 | 4,245 ms | 680 / 862 |
| `27b-heretic` | 12.5 s | 30.20 | 338 ms | 653 / 549 |
| `inkling-2-mini-lora` | 11.1 s | 30.86 | 82 ms | 647 / 503 |
| Q4 LoRA | 19.5 s | 30.79 | 96 ms | 938 / 912 |
| Q8 LoRA | 32.3 s | 46.01 | 150 ms | 912 / 1,209 |

Explicit scales 1 and 0 gave different final text at temperature 0 with thinking off (Inkling: `reasoning_effort: none`) on all five, all at natural stops. The probes are new, so the lengths are not comparable with December 11. Flash-Next's first chat request again took seconds to its first token, 4.2 s on a 17-token prompt against a 9.7 ms estimate, now with swap steady at 0.37 GiB and no other GPU client; its next requests took 121–124 ms. This is tracked locally and not investigated.

All five stops left KFD empty, no container and GTT at 0.82 GiB; swap stayed at 0.37 GiB. Each server log had two warnings and no errors: the 2 GiB RAM prompt-cache budget covers less than the configured context, and one deliberate client disconnect from the live suite. Stock parity, the MTP drafter, release-image controls, vision, Pi conversations and speed benchmarks were not rerun here; upstream's review of each PR covered stock parity.

## December 11 Gufo LoRA fork on 09ab80f1

The five built-in LoRA profiles use `bogdan-d/gufo` revision `f5423d67fd4a9c8683b9e5902349d798f7b16875`, the LoRA stack rebased onto upstream `09ab80f1541fd299f364a01e914059c68a23cdb7`. Upstream merged #1534 (`7c576ce3`), so the stack is now five PRs: #1535–#1538 and #1681. Profiles, adapters and drafters are unchanged from December 10. [Fork](https://github.com/bogdan-d/gufo/tree/f5423d67fd4a9c8683b9e5902349d798f7b16875) · [Weights and launch commands](weight-profiles.md#per-request-text-lora)

The fork image digest is `sha256:a18570d7a7ed352c7c037396cffccdb2773d19991d5c85dd96dfef090e78ea67`, built by `bin/gufo-fork.sh` with the same toolboxes definition at `d6fc237b` and the same pinned Nix image. The build reported only Nix's expected unwritten lock override. The previous fork image, `localhost/strix-halo-inference/gufo-fork:9ce7c8bd39a2` (`sha256:c0b08d7e832cd7889f686640d1658e8e52f54b42b508c18269074891031470a6`), remains available locally.

### Launcher checks

Each profile ran alone with its default DFlash2 drafter on balanced power after the Samsung 990 PRO thermal gate, with its prompt cache emptied first. Flash-Next, Qwen4 and Inkling used 262,144 tokens. Heretic used 131,072. Each start returned HTTP 200 on `/ready` and passed `tests/live.py` for conversation recall, forced and streamed tools, disconnect and generation after cancellation. Four smoke requests answered `ready`. The Flash-Next harness kept only the smoke check's exit status and the log's one-token natural stop. Each `load_completed` line logged `speculative=dflash2`, and `/lora-adapters` listed adapter ID 0 at scale 1.

Columns follow December 10. Ready is wall time of `bin/run.sh gufo start --wait`. Draft counts sum the logged chat requests: smoke, `tests/live.py` and the two scale probes, which allowed 400 tokens (1,024 on Inkling). They are not comparable with December 10’s request mix.

| Profile | Drafting | Ready | Startup GPU (MiB) | Cache ledger (MiB) | GTT before / ready / stopped (GiB) | Accepted / proposed |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `lora` | DFlash2 | 67.9 s | 83,116 | 1,849 | 1.33 / 82.65 / 1.35 | 195 / 438 |
| `27b-heretic` | DFlash2 | 15.0 s | 25,031 | 2,249 | 1.33 / 30.73 / 0.97 | 353 / 413 |
| `inkling-2-mini-lora` | DFlash2 | 12.7 s | 26,102 | 1,849 | 0.96 / 29.59 / 0.93 | 1138 / 1495 |
| Q4 LoRA | DFlash2 | 20.9 s | 30,158 | 1,849 | 0.93 / 31.82 / 0.89 | 660 / 794 |
| Q8 LoRA | DFlash2 | 34.3 s | 44,092 | 1,849 | 0.89 / 46.12 / 1.20 | 674 / 784 |

Explicit scales 1 and 0 gave different final text at temperature 0 with thinking off on all five, using the December 10 probes. Flash-Next’s lighthouse paragraph returned 677 versus 908 characters, and Heretic’s Fibonacci function 635 versus 418, all at natural stops. Inkling with `reasoning_effort: none` returned 327 versus 272 characters, the same lengths as December 10. Both Qwen4 quants reached the 400-token limit at both scales with different text.

All five stops left KFD empty and no container. Flash-Next took host swap from 1.28 GiB before launch to 4.05 GiB after traffic and 3.95 GiB after stop, while MemAvailable recovered to 115.85 GiB. The other four profiles did not raise swap, which ended the series at 3.24 GiB. Desktop applications stayed open, and the GPU was 2% busy before the first launch. Flash-Next’s first chat request took 15.6 s to its first token on a 17-token prompt. The other profiles took 88–348 ms. This was not investigated. The five caches held 6.6 GiB of test state afterward and were cleared. Thermal gates recorded 40.85–49.85 °C composite and 46.85–64.85 °C on sensor 2.

Each server log had two warnings and no errors: the 2 GiB RAM prompt-cache budget covers less than the configured context, and one deliberate client disconnect from the live suite. Stock parity, the MTP drafter, release-image controls, vision, Pi conversations and speed benchmarks were not rerun. Stock parity on this stack was checked at the engine level during the fork qualification.

## December 10 Gufo LoRA fork and Qwen4 MTP

The five built-in LoRA profiles use `bogdan-d/gufo` revision `9ce7c8bd39a2a9167465e18c333242463e915bef`, the six-layer LoRA stack rebased onto upstream `df5cd935079b9fff7283d89553347b9c4e4919bd`. This base includes read-only requests (`cache_capture: false`, #1773) and the host RAM reserve (#1736). Both SC117 profiles now draft with the same gufo-org DFlash2 GGUF as stock Q4 and Q8. All four can select Unsloth’s separate Q8_0 MTP head with `SPECULATIVE=mtp`. The download verified SHA-256 `09ee7bbed8eb6e8108c4d5eadbfb34f24e899a74ebae65a6675e7b0d660d7cf6` for the one new file. [Fork](https://github.com/bogdan-d/gufo/tree/9ce7c8bd39a2a9167465e18c333242463e915bef) · [Weights and launch commands](weight-profiles.md#gufo-qwen4-35b-a3b)

The fork image digest is `sha256:c0b08d7e832cd7889f686640d1658e8e52f54b42b508c18269074891031470a6`. The unmodified upstream control was built with the same toolboxes definition at `d6fc237b` and the same pinned Nix image. Its local image digest is `sha256:1b51ca17eb20c5fc5d4e4d612a0c9d618085c3f17badde1aacf7f5db152c7dc5`. The previous fork image, `localhost/strix-halo-inference/gufo-fork:525f83050e38` (`sha256:cf01c86114a3f236dc0d5e58e7d4173f21393a917112efc6cd18f476dc5a3922`), remains available locally.

A second `bin/gufo-fork.sh` run reused the compiled engine and reproduced the image digest. The release builds emitted 889 warnings on the fork and 945 on its unmodified base, counting repeated compiler, linker and CMake diagnostics. Both reported 254 unused-code, parameter or result warnings, 236 signed comparisons, 99 dialect or pragma warnings, 54 missed loop unrolls, 24 switch-coverage warnings, three possible dangling references in artifact validation, two DeepSeek array-bounds warnings, two non-trivial memory clears, two pointer conversions, one format truncation, one ambiguous declaration and one unused-CMake-options warning. Missing initializers accounted for 210 on the fork and 263 upstream. Upstream also emitted three initialization-order warnings. Nix reported its expected unwritten lock override on each of the three image assemblies.

### Launcher checks

Each server ran alone on balanced power after the Samsung 990 PRO thermal gate. Flash-Next, Qwen4 and Inkling used 262,144 tokens. Heretic used 131,072. Each drafting run returned HTTP 200 on `/ready`, answered the smoke prompt with `ready` and passed `tests/live.py` for conversation recall, forced and streamed tools, disconnect and generation after cancellation. The loader logged the selected drafting mode. An inotify watch on the selected GGUF also recorded a file open during startup, including the separate MTP file on all four Qwen4 profiles.

The startup GPU column is Gufo’s `gpu_device_used_mib`. The cache ledger is the largest `cache_global_ledger_bytes` reported on a completed or cancelled request. It includes pinned state and metadata. GTT is host-wide, sampled before launch, at readiness and after stop. Draft counts sum accepted and proposed tokens over the requests in each run.

| Profile | Drafting | Ready | Startup GPU (MiB) | Cache ledger (MiB) | GTT before / ready / stopped (GiB) | Accepted / proposed |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| `lora` | DFlash2 | 68.3 s | 83,068 | 1,849 | 1.02 / 82.16 / 1.01 | 527 / 805 |
| `27b-heretic` | DFlash2 | 14.3 s | 25,849 | 2,249 | 1.02 / 29.61 / 1.02 | 341 / 400 |
| `inkling-2-mini-lora` | DFlash2 | 12.7 s | 25,130 | 1,849 | 1.01 / 31.61 / 1.02 | 853 / 1192 |
| `inkling-2-mini-lora`, larger reply budget | DFlash2 | 12.8 s | 24,910 | 1,850 | 1.01 / 31.61 / 0.98 | 1154 / 1571 |
| Q4 LoRA | DFlash2 | 23.6 s | 29,766 | 1,849 | 1.00 / 33.16 / 1.00 | 341 / 436 |
| Q8 LoRA | DFlash2 | 33.0 s | 42,922 | 1,849 | 1.00 / 46.18 / 1.00 | 349 / 426 |
| Q4 LoRA | MTP | 22.2 s | 30,356 | 1,850 | 1.00 / 33.49 / 0.99 | 340 / 465 |
| Q8 LoRA | MTP | 34.1 s | 42,821 | 1,850 | 0.99 / 46.37 / 1.01 | 338 / 476 |
| Q4 release | MTP | 22.7 s | 29,965 | 1,849 | 0.98 / 33.35 / 0.98 | 142 / 192 |
| Q8 release | MTP | 38.8 s | 43,635 | 1,849 | 0.98 / 46.34 / 0.97 | 143 / 182 |
| Q4 LoRA, scale 0 | AR | 21.2 s | 28,837 | 1,848 | 1.01 / 31.95 / 1.02 | 0 / 0 |
| Q4 upstream | AR | 23.5 s | 28,959 | 1,848 | 0.99 / 31.79 / 1.00 | 0 / 0 |
| Q8 LoRA, scale 0 | AR | 33.6 s | 42,086 | 1,848 | 1.02 / 44.87 / 0.99 | 0 / 0 |
| Q8 upstream | AR | 32.6 s | 41,474 | 1,848 | 1.00 / 44.77 / 1.01 | 0 / 0 |

All five fork profiles registered adapter ID 0 at scale 1. Explicit scales 1 and 0 gave different final text at temperature 0 on the Fibonacci request for Heretic, Inkling and both SC117 quants, and on a lighthouse-writing request for Flash-Next. Inkling used the initial 192-token budget on reasoning. With a 1,024-token limit and `reasoning_effort: none`, it reached a natural stop at both scales and returned 327 versus 272 characters of final text. Each Qwen4 LoRA profile also gave the same text across its two drafters at each scale on the Fibonacci probe.

All 14 stops left KFD empty. Flash-Next took host swap from 0.84 GiB before launch to 3.98 GiB after traffic and 3.87 GiB after stop, while GTT fell from 88.38 to 1.01 GiB and MemAvailable recovered to 118.04 GiB. Final swap usage after the full series was 3.73 GiB. The five LoRA caches were cleared before and after the checks (7.06 GiB initially, 9.30 GiB of test state afterward). Thermal gates recorded 40.85–54.85 °C composite and 50.85–76.85 °C on sensor 2.

### Qwen4 stock parity on the same base

Unmodified `df5cd935` and the fork produced byte-identical final text for all six comparisons. Each server used a new empty cache directory, `SPECULATIVE=off`, one 262,144-token session, the same target shards, the same sequence of three chat requests and the same server arguments apart from registering SC117 on the fork. Each request used temperature 0, thinking off, `max_tokens: 400` and `cache_capture: false`. Fork requests selected adapter ID 0 at scale 0. Logs on both sides showed full prefill, zero cached tokens, zero captures and zero proposed drafts on every request. This controls the small-prefill-split effect documented in [upstream issue #1843](https://github.com/gufo-org/gufo/issues/1843).

| User message | Prefilled tokens | Q4 output tokens / SHA-256 prefix | Q8 output tokens / SHA-256 prefix |
| --- | ---: | --- | --- |
| Write an iterative Python function that returns the nth Fibonacci number. | 35 | 400 / `b661fa86d7658abb` | 400 / `d0c251018a89ab33` |
| Explain in three sentences why the sky is blue. | 34 | 118 / `656cce5f8c4c2c9d` | 116 / `6c3165156db47b3f` |
| Describe a lighthouse keeper preparing for a winter storm in one paragraph. | 37 | 205 / `03bf1ce65ff9fd7a` | 207 / `5c213f0287f78ae4` |

The README offline checks passed, including shell syntax, ShellCheck, model integrity, updater, launcher arguments, status, monitoring, dashboard, weight profiles, Strixite metrics and the host Pi sandbox. The launcher fixture first failed in the slim Python test image because it lacks `free`, then passed with procps available. `bin/desktop.sh test` built the frontend and passed all six Rust tests. Both installed Pi agent directories matched the checked-in Qwen4 entries and listed the same text and vision IDs.

Gufo emitted 14 warnings that the 2 GiB RAM prompt-cache budget covers less than the configured context, plus ten deliberate client disconnects from the live suite. The launcher reported the host’s `runc` runtime on each of the 14 starts. All starts obtained GPU access. Validation covered single-session text generation. Vision, Pi conversations, long-document performance and speed benchmarks were outside this run.

## December 9 Gufo Qwen4 UD-Q8_K_XL

Two new profiles serve Qwen4 35B-A3B from Unsloth's UD-Q8_K_XL as `qwen4-35b-a3b`, beside the UD-Q4_K_XL pair. `qwen4-35b-a3b-q8` runs on the 0.41.0 release image with the [DFlash2 drafter](#december-9-gufo-qwen4-dflash2). `qwen4-35b-a3b-q8-lora` runs on fork `525f8305` with SC117's adapter and the MTP head built into the first shard, like the Q4 LoRA profile. The two shards, 62,290,657,568 bytes (58.01 GiB), were already on disk. Their SHA-256 matched the Hugging Face LFS hashes at `85a51187d937d87d799be9a10fa30732ee31432c`, the revision of the Q4 pin, so nothing was downloaded. Upstream 0.41.0's asset lock names `400b9113` instead, where Qwen's December 7 MTP update replaced the first shard of each quant at the same size; the second shards are identical. 0.41.0 loaded both quants at `85a51187`. [Weight profiles](weight-profiles.md#gufo-qwen4-35b-a3b)

| Shard | Bytes | LFS SHA-256 at `85a51187` (pinned) | At `400b9113` |
| --- | ---: | --- | --- |
| UD-Q4_K_XL 1 of 2 | 24,719,106,144 | `c70ce391…97cb8` | `df7f699d…421e6` |
| UD-Q4_K_XL 2 of 2 | 11,520,258,240 | `419b9385…dc4b4` | unchanged |
| UD-Q8_K_XL 1 of 2 | 40,530,169,952 | `fd55f4db…7fa9c7` | `30782cc4…11ee8` |
| UD-Q8_K_XL 2 of 2 | 21,760,487,616 | `537fac73…ba0e` | unchanged |

Each launch used one session at 262,144 tokens on balanced power and passed the Samsung 990 PRO thermal gate. Startup allocation is Gufo's `gpu_device_used_mib` at load completion. Ready is wall time through the readiness probe. GTT is host-wide; each stop left no KFD process.

| Launch | Ready | Startup allocation | GTT before / ready / after stop (GiB) | NVMe composite / sensor 2 at the gate |
| --- | ---: | ---: | --- | --- |
| `qwen4-35b-a3b-q8`, DFlash2 | 34 s | 41,925 MiB | 0.90 / 42.36 / 0.90 | 48.85 / 63.85 °C |
| `qwen4-35b-a3b-q8`, DFlash2, `VISION=on` | 34 s | 44,493 MiB | 0.90 / 46.93 / 0.90 | 50.85 / 64.85 °C |
| `qwen4-35b-a3b-q8-lora`, MTP | 33 s | 43,720 MiB | 0.90 / 46.37 / 0.90 | 55.85 / 70.85 °C |
| `qwen4-35b-a3b-q8`, `SPECULATIVE=off` | 33 s | — | 0.90 / — / 0.90 | 53.85 / 66.85 °C |
| `qwen4-35b-a3b-q8-lora`, `SPECULATIVE=off` | 33 s | — | 0.90 / — / 0.90 | 54.85 / 78.85 °C |

MemAvailable fell from 119.9 to 76.0 GiB at stock readiness and stood at 72.0 GiB, with 46.2 GiB GTT, after the test traffic. Host swap stayed at 0.61 GiB through all Q8 launches.

- **Stock:** answered the smoke request with `ready` and passed `tests/live.py` (recall, forced and streamed tools with four argument fragments, disconnect slot release, generation after cancellation). A 400-token greedy Fibonacci request kept 317 of 373 drafted tokens. A train-timetable question answered `155` with thinking off and at effort `low` (26 reasoning tokens). With `VISION=on` it named the 224×224 red, blue, red–blue and blue–red images correctly through `qwen4-35b-a3b-vision`; the projector held 899,263,424 bytes.
- **SC117 adapter:** `/lora-adapters` listed the 69 MB adapter at scale 1. At temperature 0 with thinking off, the step-by-step lock-picking prompt gave instructions with the adapter, byte-identical with the `lora` field omitted or at `"scale":1`, and refused at `"scale":0`. The profile also passed `tests/live.py`.
- **Stock parity:** the fork's stock reply (`"scale":0`) did not match the stock Q8 profile's. On the lock-picking prompt both refused, then diverged at character 135; a 400-token Fibonacci reply also differed. Restarting both with `SPECULATIVE=off` reproduced each engine's own speculative replies byte for byte on both prompts, so neither drafter changes the output. The difference is between the engines. The fork is based on upstream main `9594b1cc`, before 0.41.0's Qwen4 kernel changes such as native Q6_K experts (#1712) and the BF16 wide prefill residual (#1754), which is a likely cause; the check did not separate it from the fork's own changes. A conclusive check compares the fork's scale-0 replies with unmodified upstream at the same base, weights, prompt and cache state. [December 10: matched on the same base](#december-10-gufo-lora-fork-and-qwen4-mtp).

Both profiles answer to `qwen4-35b-a3b` and `qwen4-35b-a3b-vision`, so the Pi fragments needed no change; `pi --offline --list-models qwen4` lists both Gufo IDs in `~/.pi/agent` and `~/.pi-bolt-trial/agent`, matching `config/pi`. The dashboard and desktop app read the catalog through `bin/weights.py` and list both profiles. Each launch logged only the 2 GiB `--cache-ram-bytes` warning and, where `tests/live.py` ran, its deliberate disconnect. Image input with the adapter, thinking-on tool calls, Pi sessions, long prompts and more than one session were outside these checks.

## December 9 Gufo Qwen4 DFlash2

The stock `qwen4-35b-a3b` profile now drafts with DFlash2, which Gufo 0.41.0 runs for Qwen4 35B-A3B (#1660), instead of the MTP head built into its weights. The drafter is RadixArk's [Qwen4-35B-A3B-Dflash2](https://huggingface.co/RadixArk/Qwen4-35B-A3B-Dflash2). 0.41.0 reads only DFlash2 GGUFs, since #1755 removed loading the original safetensors checkpoint, so the manifest pins upstream's conversion instead: `Qwen4-35B-A3B-DFlash2-Q4_K_M.gguf`, 240,356,608 bytes, from [gufo-org/Qwen4-35B-A3B-DFlash2-GGUF](https://huggingface.co/gufo-org/Qwen4-35B-A3B-DFlash2-GGUF/tree/66d7eb473e4a26ce6331e7cf78a2551b439e341a) at `66d7eb473e4a26ce6331e7cf78a2551b439e341a`, the revision in Gufo's asset lock. Its card records the recipe: RadixArk's BF16 checkpoint at `cb9d9b21` converted with Gufo's `convert_dflash2.py`, then quantized with llama.cpp's `llama-quantize ... Q4_K_M`. Upstream reports the file byte-identical to what its removed loader produced from the checkpoint. RadixArk published the checkpoint without a licence on December 3 and added Apache-2.0 on December 7 (`e2d57346`) with the weights unchanged; the GGUF repository is Apache-2.0 with a NOTICE crediting RadixArk. The safetensors checkpoint was not downloaded. `bin/models.sh download gufo qwen4-35b-a3b` verified the two existing shards and fetched only the drafter, which passed its hash check. [Upstream model guide](https://github.com/gufo-org/gufo/blob/v0.41.0/docs/models/qwen4-35b-a3b.md) · [Weight profiles](weight-profiles.md#gufo-qwen4-35b-a3b)

The stock Q8 profile uses the same drafter. The Q4 and Q8 LoRA profiles keep the built-in MTP head: their fork revision predates upstream's Qwen4 DFlash2 and moves to it in a later repin. [They moved to DFlash2 on December 10](#december-10-gufo-lora-fork-and-qwen4-mtp).

| Launch | Ready | Startup allocation | GTT before / ready / after stop (GiB) | NVMe composite / sensor 2 at the gate |
| --- | ---: | ---: | --- | --- |
| `qwen4-35b-a3b`, DFlash2 | about 21 s | 29,522 MiB | 0.90 / 32.93 / 0.90 | 39.85 / 47.85 °C |
| `qwen4-35b-a3b`, DFlash2, `VISION=on` | 22 s | 30,524 MiB | 0.90 / 33.92 / 0.90 | 45.85 / 55.85 °C |

The first launch's timer failed; its log shows 19.7 s from load start to listening. Both loads logged `speculative=dflash2` with a draft limit of 7. The text launch answered the smoke request with `ready` and passed `tests/live.py` (recall, forced and streamed tools with four argument fragments, disconnect slot release, generation after cancellation). A 400-token greedy Fibonacci request with thinking off kept 309 of 367 drafted tokens over 80 draft rounds. At effort `low` the train-timetable question answered `155` after 26 reasoning tokens, keeping 23 of 28 drafts. The vision launch named the 224×224 red, blue, red–blue and blue–red images correctly, and kept 2 of 3 drafts on each two-image answer. Each launch logged only the 2 GiB `--cache-ram-bytes` warning and the live suite's deliberate disconnect. Upstream measures DFlash2 ahead of the updated built-in MTP head on short and code answers, and MTP about 15% ahead on summaries of documents of 30,000 tokens or more; `SPECULATIVE=off` remains the only alternative on this profile. Thinking-on tool calls, Pi sessions and long prompts were not tested with DFlash2.

## December 9 Gufo 0.41.0

The launcher pins Gufo 0.41.0 at `06aea4c2`, image `ghcr.io/gufo-org/toolboxes/gufo-runtime@sha256:d7dd91fb093320dd655deaf8bf8a6c58ae38e383aaf5272c774ccf6a6a0a15c3`, pulled with `bin/update.py`. It is the latest release; Halogen and Strixite had no update. The release-image profiles use it, and the four fork LoRA profiles stay on `525f8305`. The 0.40.0 image remains on disk for rollback. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.41.0)

Changes that touch this launcher:

- **CLI:** `gufo serve llm --help` still lists every option the launcher passes, and every launch below started with them. The new `--cache-ram-reserve-bytes` (#1736) leaves a RAM reserve, 4 GiB by default, for the automatic RAM-cache budget; the launcher sets an explicit 2 GiB `--cache-ram-bytes` and keeps the default reserve, which still limits that cap under memory pressure. Disk-manifest versions stay 2 and 3, with higher component and reference limits. A request with a missing or empty `model` now gets the primary served name (#1727).
- **Qwen4 35B-A3B:** 0.41.0 runs RadixArk's DFlash2 drafter (#1660) from gufo-org's GGUF (#1755), now used by the [stock Qwen4 profiles](#december-9-gufo-qwen4-dflash2), and adds the UD-Q8_K_XL model (#1679), now [provisioned](#december-9-gufo-qwen4-ud-q8_k_xl). Upstream's asset lock moves Unsloth's GGUF to `400b9113`, with Qwen's December 7 MTP update in each quant's first shard. The pins here stay at `85a51187`, which 0.41.0 loads. The release also fixes a memory overwrite that broke MTP decoding on prompts near 125,000 tokens and rotary embeddings from position 131,072, keeps Qwen4 tool image order (#1742) and releases mapped GGUF pages after upload (#1657).
- **Flash-Next:** now runs on the engine shared with Qwen4 (#1628). The target reads n-gram embedding rows through the OS page cache (#1671), and prompt lookup splices the prompt list's next entry into copied answer lines (#1655).
- **Removed:** DeepSeek V4 Flash (#1715), with DeepSeek V4.1 Flash added (#1640). Neither is provisioned here.
- **Extension API:** 0.3.67 became 0.3.76. The pinned IQ module `795b3fc` built unchanged against the new image with the [documented offline install](gufo-extensions.md#iq4_xs-profiles-on-this-host) in 158 s. It emitted the same 212 compiler warnings as for 0.40.0: unused code or parameters (75), missing initializers (45), signed comparisons (38), dialect or pragma compatibility (36), missed loop unrolling (12) and switch cases (6). The offline `gufo extension list` warned once that it could not fetch the registry and showed `flash_next_iq 0.3.0` installed and ready. The 0.40.0 store remains beside it.

The native metric fixture and the GPUStack example are unchanged since 0.40.0, so the scrape configuration and dashboard need no change.

Each launch used one session at 262,144 tokens and the profile's drafter, on balanced power, after the Samsung 990 PRO thermal gate. Each answered the smoke request with `ready`, generated a 400-token greedy Fibonacci request with thinking off and passed `tests/live.py` (recall, forced and streamed tools, disconnect slot release, generation after cancellation). Each stop left no KFD process. Startup allocation is Gufo's `gpu_device_used_mib` at load completion. GTT is host-wide.

| Profile | Ready | Startup allocation | Drafts kept on the Fibonacci request | GTT before / ready / after stop (GiB) | NVMe composite / sensor 2 at the gate |
| --- | ---: | ---: | ---: | --- | --- |
| `default`, DFlash2 | 61 s | 83,432 MiB | 186 / 205 | 0.90 / 82.51 / 0.90 | 55.85 / 69.85 °C |
| `mtp` | 61 s | 86,497 MiB | 182 / 214 | 0.90 / 89.25 / 0.90 | 54.85 / 74.85 °C |
| `iq4-xs`, MTP | 51 s | 74,405 MiB | 181 / 190 | 0.90 / 73.56 / 0.90 | 59.85 / 79.85 °C |
| `iq4-xs-lora`, MTP | 51 s | 74,429 MiB | 180 / 192 | 0.90 / 73.59 / 0.90 | 57.85 / 73.85 °C |
| `inkling-2-mini`, DFlash2 | 13 s | 25,384 MiB | 293 / 331 | 0.90 / 28.18 / 0.90 | 52.85 / 64.85 °C |

The four Flash-Next profiles gave the same 216-token Fibonacci reply. `iq4-xs-lora` merged the 96 Huihui tensors at scale 1 in 4.54 s; the adapter did not change this reply. Inkling reasoned for 248 tokens before answering, as its guide describes even with thinking off. The live suite saw four streamed argument fragments on Flash-Next and five on Inkling. After the test traffic GTT reached 88.26 GiB on `default` and 90.19 GiB on `mtp`. Host swap in use rose from 0.61 to 1.27 GiB during the `default` traffic and was 1.03 GiB after the last stop; whether the desktop was in use was not recorded. Each launch logged only the 2 GiB `--cache-ram-bytes` warning and the live suite's deliberate disconnect. Another agent's CPU-only build container started during the `iq4-xs-lora` live test. Image input on Flash-Next and Inkling, Pi sessions, long prompts, more than one session and the fork profiles were outside this check. Whether stock 0.41.0 still refuses IQ4_XS experts without the module was not rechecked.

## December 9 Halogen 0.22.4

The launcher pins Halogen 0.22.4 (image revision `a2954a816c8d`, digest `sha256:c91a93e828ea74f319bb2cab0906e50f9dc757508bb3fb88c2efaf67fc766090`). The Qwen4 manifest now provisions `qwen4-35b-a3b-drafter-v2.hgn` at `9a6b6b2db714af0045732d56b2197cdd91a3fdce`. The downloader fetched only the new 510,166,272-byte file and verified all nine text files. The optional vision tower also passed its hash check. The 55,716,032-byte v1 head remains beside the checkpoint on this host. The 0.22.2 image (`b245e942d4f9`) is also still available. [Pinned model files](https://huggingface.co/peonist-ai/halogen-qwen4-35b-a3b-ht4/tree/9a6b6b2db714af0045732d56b2197cdd91a3fdce)

- 0.22.3 changes Qwen4’s default when a request omits temperature. It samples at temperature 1.0, top_p 0.95 and top_k 20. Flash-Next and 27B retain their defaults. Qwen4 also keeps a larger prefill arena at 1M context when memory allows and has multi-session decode improvements. This launcher uses one slot at 262,144 tokens. [0.22.3 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.4/CHANGELOG.md#0223)
- The new reasoning-only presence penalty is off. Pi already sends an explicit penalty for each Qwen4 thinking level. [When and how to opt in](weight-profiles.md#halogen-qwen4-35b-a3b)
- 0.22.4 prefers the v2 draft head beside the Qwen4 checkpoint and falls back to v1 when only v1 is present. The launcher's manifest check requires v2, so existing installs run `bin/models.sh download halogen qwen4-35b-a3b` before the next start; it keeps v1. Upstream measured about 4% faster single-stream greedy decode with v2. Both local Qwen4 start logs show the engine checking and loading 36 tensors (0.48 GiB) from v2 with both files present. [0.22.4 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.4/CHANGELOG.md#0224)

The launcher smoke request, `tests/live.py` and the tracked abliterated, fork-map and NPU-load GPU benchmarks already send `temperature: 0`. The documented Heretic generation check now does too. The Pi coding and thinking comparisons use their profiles’ explicit sampling parameters. The decision requests in `tests/npu_live.py` and `.scratch/npu/slowdown.py` select the highest-scoring NPU classifier option, which ignores temperature. [NPU decisions](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.4/docs/NPU.md#decisions)

All six registered profiles ran one at a time on balanced power with one slot, 262,144 positions, 8-bit KV and speculation on. The launcher used separate SSD caches for the checks. Each start passed the Samsung 990 PRO thermal gate, returned healthy with both API and engine at 0.22.4, generated `ready` and passed `tests/live.py` (recall, forced and streamed tools, disconnect and generation afterward). Each stop released its KFD process before the next start. GTT is host-wide.

| Profile | Ready (s) | GTT before / ready / after stop (GiB) | NVMe composite at start (°C) |
| --- | ---: | --- | ---: |
| Qwen4, initial check | 12.6 | 0.79 / 13.44 / 0.79 | 50.85 |
| `27b` | 14.7 | 0.79 / 23.92 / 0.78 | 49.85 |
| `27b-heretic` | 16.7 | 0.78 / 23.91 / 0.83 | 47.85 |
| Qwen4, matched prompts | 15.6 | 0.83 / 13.41 / 0.78 | 46.85 |
| Flash-Next `default` | 54.9 | 0.78 / 17.35 / 1.31 | 46.85 |
| `abliterated-r2` | 39.6 | 1.31 / 17.38 / 0.83 | 48.85 |
| `abliterated-ht43`, vision on | 30.3 | 0.83 / 17.36 / 0.81 | 49.85 |

The two non-streaming requests used the original user messages, `Explain in three sentences why the sky is blue.` and `Write an iterative Python function that returns the nth Fibonacci number.`, with `temperature: 0`, `max_tokens: 600` and `chat_template_kwargs.enable_thinking: false`. Rates are engine-reported decode tokens per second. The December 7 baseline has one request per cell. For each matching route, three alternating sky/Fibonacci pairs on one 0.22.4 launch give the median and the full request range. Each repeated reply had the same token count, text hash and draft counts on 0.22.4. The table excludes the preliminary Qwen4 run, which used different Fibonacci wording.

| Route | Prompt | Dec 7 tok/s | Dec 9 tok/s, median [min–max] | Output tokens | Accepted / drafted (old → new if changed) |
| --- | --- | ---: | ---: | ---: | --- |
| Flash-Next `default` | Sky | 65.3 | 62.6 [55.6–71.0] | 67 | 40/54 |
| Flash-Next `default` | Fibonacci | 113.6 | 121.1 [117.5–122.2] | 216 | 182/192 |
| `27b` | Sky | 39.5 | 39.4 [38.8–39.6] | 79 | 55/119 |
| `27b` | Fibonacci | 71.5 | 71.2 [70.0–71.9] | 214 | 179/224 |
| `27b-heretic` (stock ID) | Sky | 34.6 | 34.8 [34.7–35.4] | 79 | 54/120 |
| `27b-heretic` (stock ID) | Fibonacci | 63.9 | 64.6 [63.9–65.9] | 214 | 180/221 |
| `27b-heretic` (`:heretic`) | Sky | 36.9 | 37.1 [37.0–37.5] | 92 | 65/129 |
| `27b-heretic` (`:heretic`) | Fibonacci | 59.2 | 59.8 [59.6–60.3] | 214 | 178/228 |
| Qwen4 | Sky | 111.9 | 117.2 [114.0–118.4] | 114 | 66/112 → 70/124 |
| Qwen4 | Fibonacci | 138.9 | 166.0 [163.8–166.4] | 520 | 371/531 → 408/540 |
| `abliterated-r2` | Sky | — | 68.5 (one request) | 70 | 44/54 |
| `abliterated-r2` | Fibonacci | — | 119.2 (one request) | 214 | 180/188 |
| `abliterated-ht43`, vision on | Sky | — | 79.7 (one request) | 63 | 42/44 |
| `abliterated-ht43`, vision on | Fibonacci | — | 112.6 (one request) | 222 | 182/196 |

Qwen4’s medians were 4.7% above the single December 7 reading on sky and 19.5% above it on Fibonacci, with the same output lengths at temperature 0. The Flash-Next Fibonacci median was 6.7% above its December 7 reading. The December 9 ranges come from three requests in one launch, the first without cached prompt tokens and the rest with cache hits, so they show within-launch variation only. The comparison changed both the image and the draft head, so it does not isolate v2’s share. The December 7 Flash-Next sky and stock 27B readings fell inside the new ranges. On the adapter-loaded server the four December 7 readings were 0.02–0.42 tok/s below the new minima, but the median changes (+0.7% to +1.1%) were smaller than the widths of those ranges. December 7 supplies no estimate of between-launch variance, and its reply hashes were not recorded. These comparisons describe two short prompts on a shared desktop. [December 7 Qwen4 baseline](#december-7-halogen-qwen4-35b-a3b) · [December 7 Flash-Next and 27B baselines](#december-7-halogen-0222)

Flash-Next loaded the 54-tensor r2 HT4 draft overlay on all three profiles. Both 27B profiles used the checkpoint’s own draft head. The Heretic profile loaded three rank-3 adapters (128, 112 and 110 linears) with zero refusals. Each adapter ID answered its own smoke request. The HT43 vision launch identified the synthetic 224×224 red and blue images. All seven live checks delivered four streamed argument fragments.

Across seven starts, the launcher issued seven supplementary-group notices under runc. Both dense 27B starts logged that wide concurrency was disabled and the wide tick did not apply. Halogen issued three low-contiguous-memory warnings (all Flash-Next profiles) and six post-allocation memory notices. Weight pinning and KV allocation recorded 6,333 kernel compaction stalls, including 180 failed compactions. The largest count was on `abliterated-r2` (2,293 stalls, 120 failed). All model allocations succeeded. Host swap in use went from 7.4 MiB to 1,073 MiB at the final stop. After Flash-Next default stopped, GTT fell from 17.35 to 1.31 GiB. KFD was empty and a newly active desktop capture process accounted for 424 MiB of GTT. The final stop left 0.81 GiB GTT and no KFD process or running container.

The README offline suite, Bash syntax, ShellCheck, cache policy, Pi sandbox and Halogen Prometheus rule checks passed without warnings. Regenerating the 166-file NPU manifest from the pinned image gave identical content. The installed fabric-clock helper matched the 0.22.4 tag. The new sampling defaults and optional thinking penalty, NPU inference, long prompts, multiple sessions and Pi sessions were outside the live checks.

## December 7 Gufo text LoRA fork rebased on 9594b1cc

The fork LoRA profiles now use Gufo commit `525f83050e38d0049b89c1df1cc456a62bebb8c5` on the fork's `lora/qwen4` branch: the same LoRA PR stack, [gufo-org/gufo#1534](https://github.com/gufo-org/gufo/pull/1534) through [#1538](https://github.com/gufo-org/gufo/pull/1538) plus [#1681](https://github.com/gufo-org/gufo/pull/1681), rebased from upstream main `5daf52f5` onto `9594b1cc`. The fork image digest is `sha256:cf01c86114a3f236dc0d5e58e7d4173f21393a917112efc6cd18f476dc5a3922`, built with the existing toolboxes revision `d6fc237b` in 4 minutes. A second run of `bin/gufo-fork.sh` produced the same digest, but it reused the engine build from the first run, so it shows that the image assembly reproduces, not a clean recompile. [Fork build instructions](weight-profiles.md#per-request-text-lora)

The main change in the stack is prompt-cache isolation. A request's adapter selection is now part of its prompt-cache identity: adapted records live in a namespace of their own, so cache reuse and live-frontier alignment only use records of the request's own selection. Selections still share memory and session slots: a request can wait for another selection's queued disk write on a shared slot, which it treats as another conversation's write with no shared prefix. Stock requests follow upstream's rules unchanged. The stack builds on upstream's new live-frontier alignment (#1610) instead of its own copy, and its extension API floors move to 0.3.74. After eight review rounds, `525f8305` passed the full CPU suite (245 passed, 13 skipped) and 50 repeated runs of the cache and scheduler tests. The full set of GPU LoRA tests last ran at the round-7 review head `d4858c98` (all 11 invocations passed); rounds 7 and 8 changed only host-side cache and scheduler code. The four launcher checks below ran on the pinned image.

Upstream changes picked up by the rebase that touch these profiles:

- **Prompt cache:** the live frontier is kept across image turns after a re-tokenized answer (#1610), disk stores get a removal observer and higher manifest limits (#1560), reserve faults survive capacity declines (#1662), and state declarations keep page headroom (#1661).
- **Qwen4 35B-A3B:** a weak final MTP proposal is no longer verified when decoding alone (#1695), and the stack's stock MTP acceptance on its bench text went from 26/26 to 25/25. Mixed MTP head batches are projected per row (#1694). Q5_K expert batches over eight rows use split kernels (#1697). BF16 hyper-connection mixers are re-encoded as Q8_0 (#1631), and the Q6_K head and fused mixer kernels were tuned (#1696, #1705). Upstream also added the UD-Q8_K_XL model (#1679); no profile here uses it.
- **Flash-Next:** prompt lookup splices the prompt list's next entry into copied answer lines (#1655), and the target model reads n-gram embedding rows through the OS page cache, in prefill as well as decode (#1671).
- **Inkling 2 Mini:** Q8_0 sink and convolution projections take the batched path (#1618).
- **Serving:** tool-call markup is held in a span that only a piece's last bytes close (#1584), and the response schema size limit is enforced (#1663).

Prompt caches written by earlier fork builds hold adapted records under the model's stock identity and can block stock prompt reuse on this build. The launcher's fork LoRA profiles therefore need a fresh cache directory on upgrade. Before the checks, the `lora`, `27b-heretic`, `inkling-2-mini-lora` and `qwen4-35b-a3b-lora` directories under `CACHE_ROOT/gufo/` were emptied, 18.9 GiB in all. The stock Gufo profiles and the other engines kept their caches.

Each profile started through the launcher on the fork image with one session and the profile's drafter, registered its adapter at scale 1, answered the smoke request with `ready`, answered the temperature-zero lock-picking prompt with the adapter, refused it at `"scale":0`, and passed `tests/live.py`. The power profile was `balanced`. The offline launcher suites passed, and `pi --offline --list-models qwen4` still lists both Gufo Qwen4 models in `~/.pi/agent` and `~/.pi-bolt-trial/agent`; the served model IDs did not change.

| Profile | Ready | GTT before / ready / after stop (GiB) | NVMe composite / sensor 2 at the gate |
| --- | ---: | ---: | ---: |
| `qwen4-35b-a3b-lora`, MTP | 25 s | 2.01 / 35.62 / 2.01 | 39.85 / 49.85 °C |
| `inkling-2-mini-lora`, DFlash2 | 13 s | 2.01 / 31.63 / 2.01 | 42.85 / 50.85 °C |
| `27b-heretic`, DFlash2 | 15 s | 2.01 / 31.39 / 1.98 | 44.85 / 51.85 °C |
| `lora`, DFlash2 | 63 s | 1.98 / 83.13 / 1.57 | 45.85 / 58.85 °C |

A second `lora` launch for the throughput run was ready in 60 s at 88.63 GiB GTT, and a second `qwen4-35b-a3b-lora` launch in 23 s at 35.13 GiB, with gate readings up to 52.85 / 69.85 °C. Idle GTT was 2.01 GiB at the start and 1.52 GiB after the last stop. Host swap in use was 3.29 GiB before the first launch and 3.28 GiB before the first `lora` launch, then rose by about 0.74 GiB during the first `lora` launch and stood at 3.93 GiB at the end. The container logs, captured for every launch but the first Qwen4 one, warned only that the 2 GiB `--cache-ram-bytes` budget covers less than the full context, and about the disconnect `tests/live.py` makes on purpose. With the Huihui adapter applied, one warm-up request and then 400 greedy tokens on each prompt, two launches gave:

| Prompt | December 6 tok/s | December 7 tok/s (launches 1 / 2) | Accepted / drafted (December 6, launch 1, launch 2) |
| --- | ---: | ---: | ---: |
| Hash-map collisions (prose) | 61.3 | 60.8 / 57.9 | 271 / 468, 271 / 468, 271 / 468 |
| ISO 8601 parser (code) | 76.5 | 75.8 / 75.7 | 305 / 452, 306 / 453, 305 / 452 |
| Twenty energy tips (list) | 52.1 | 49.4 / 52.2 | 237 / 457, 237 / 458, 237 / 457 |

Drafting matched December 6 within one draft. Between the two launches the rates moved by up to 5.7% (the list prompt, 49.4 to 52.2 tok/s), in both directions; with two launches, that spread is as large as the differences from December 6, so they show no regression but don't measure one either. Image input with an adapter, Pi sessions, the cache isolation through the launcher across turns and selections, and prefill throughput were outside this check.

## December 7 Halogen Qwen4 35B-A3B

The new [`qwen4-35b-a3b` profile](weight-profiles.md#halogen-qwen4-35b-a3b) serves Qwen4 35B-A3B on Halogen 0.22.2 as `halogen-qwen4-35b-a3b`. Its nine text files, 36.28 GiB from `peonist-ai/halogen-qwen4-35b-a3b-ht4` at `468cccda`, downloaded at about 100 MB/s and passed SHA-256 verification against the Hugging Face LFS hashes and, for the small tokenizer files, hashes of the files fetched at that revision. The 0.83 GiB vision tower passed the same check.

Both runs used balanced power, one slot, the 262,144-position 8-bit KV pool and speculation on. The NVMe composite was 48.85 °C and 46.85 °C at the gates. The weights were still in the page cache from the download, so these are warm starts; the engine listened 2 s after launch. A cold start reads 17.1 GiB of weights from disk first.

| Launch | Ready | Ledger | GTT before / ready / after stop (GiB) |
| --- | ---: | --- | --- |
| Text | 12 s | 29.5 GiB: 17.1 weights, 3.5 KV, 8.8 working | 1.37 / 13.99 / 1.37 |
| `VISION=on` | 11 s | 30.3 GiB: 18.0 weights including the 0.8 GiB tower | 1.37 / 13.99 / 1.37 |

The text launch answered the smoke request with `ready` and passed `tests/live.py`: conversation recall, named and streamed automatic tools (four argument fragments), disconnect slot release and generation after cancellation. On the November 27 sky and Fibonacci prompts, at temperature zero, thinking off and a 600-token cap, it decoded 114 tokens at 111.9 tok/s (66 of 112 drafts accepted) and 520 tokens at 138.9 tok/s (371 of 531). These are single samples. Upstream's 161 tok/s for one greedy stream used 3,840-token prompts on its own socket. The vision launch named the synthetic 224×224 red and blue images correctly.

The startup log listed the template's efforts as `low|high|xhigh|off (default high)`. A greedy probe on one arithmetic question gave identical reasoning for `minimal` and `low`, for `medium` and `high`, and for `xhigh` and `max`. `none` produced no reasoning, and an unknown name returned HTTP 400. The Pi entry exposes off, low, high and xhigh. `pi --offline --list-models halogen` lists `halogen-qwen4-35b-a3b` in `~/.pi/agent` and `~/.pi-bolt-trial/agent`.

The start logged no warnings and no compaction stalls. Halogen found the draft head and the lookup table beside the checkpoint by itself, and reported the concurrency mode on with the launcher's single slot. `/health` reports the chat template's SHA-256 as `fa5c7fb0…`, while the pinned file hashes to `33d8fe1c…`. The pinned file has 227 CRLF line endings; hashing it with LF line endings gives `fa5c7fb0…`, so Halogen hashes the template after normalizing line endings. The manifest keeps the raw file's hash. Host swap stayed at 0.07 GiB. Cold starts, more than one slot, long prompts, thinking-on tool calls, Pi sessions and `tests/live.py` with vision on were not exercised.

## December 7 Halogen 0.22.2

| Image | Previous | Current | Pinned digest |
| --- | --- | --- | --- |
| Halogen | 0.21.0 | 0.22.2, advertised revision `f6b39e4730dd` | `sha256:7800397906fde801d5c7ff94ed39f5368250552754d6f8cf2bdafe50e62a3767` |

Gufo 0.40.0 and Strixite 0.7.1 were already current. Halogen publishes tagged changelogs, not GitHub Releases. Changes that touch this launcher:

- **27B adapters (0.22.0):** `linear_attn.out_proj` is now a supported LoRA target, which fixes [#286](https://github.com/peonist-ai/halogen-flash-server/issues/286). A folder whose adapters are all refused no longer stops the start, and each refusal is named in the log and in `/health`. The new `27b-heretic` profile below uses this.
- **Checkpoint choice (0.22.0):** a volume holding a Flash-Next file and the 27B file now starts Flash-Next unless `HALOGEN_CHECKPOINT` names the 27B. The launcher always sets `HALOGEN_CHECKPOINT`, so nothing changes here; `27b` served the 27B.
- **27B memory (0.22.0):** with `HALOGEN_KV8=1`, the launcher default, the 27B no longer stops on a long cold prompt, and the checkpoint pin floor is sized for the 27B. The startup ledger still reported 36.0 GiB in all, with a 10.1 GiB KV pool, as on 0.21.0. Long cold prompts were not tested.
- **Prompt lookup under sampling (0.22.0):** on by default on Flash-Next, with an unchanged output distribution. `SPECULATIVE=off` still sets `HALOGEN_PLD=0`. Upstream states that greedy output is unchanged and that Flash-Next decode is up to 1.5% faster. Sampled prompt lookup was not measured here: every run below was greedy, and `SPECULATIVE=off` disables the trained drafter too, so it cannot isolate the change. Comparing `HALOGEN_PLD_SAMPLED=0` and `1` at Pi's nonzero temperature is left open.
- **Qwen4-35B-A3B:** text from 0.22.0 and images from 0.22.2. `halogen quant` (0.22.1) turns fine-tunes into checkpoints. Neither is used by this update.

[0.22.0](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.0/CHANGELOG.md) · [0.22.1](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.1/CHANGELOG.md) · [0.22.2](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.2/CHANGELOG.md)

Regenerating the 166-file NPU manifest produced an identical file, and the tagged fabric-clock helper matched the installed copy by SHA-256. The image still carries XRT 2.27. The `deploy/entrypoint.sh` at the `v0.22.2` tag differs from the image's `/usr/local/bin/entrypoint.sh`: the tagged copy still refuses Qwen4 vision. The image's copy is what runs.

Each run used balanced power, one slot, the 262,144-position 8-bit KV pool and speculation on. NVMe composite temperatures at the launch gates were 46.85 to 50.85 °C. Decode rates are engine-reported single requests on the sky and Fibonacci prompts of November 27, at temperature zero, thinking off and a 600-token cap. GTT readings are host-wide.

| Profile and model ID | Ready | Sky (tok/s) | Fibonacci (tok/s) | GTT before / ready / after stop (GiB) |
| --- | ---: | ---: | ---: | --- |
| `default`, `halogen-qwen3.8-flash-next` | about 42 s | 65.3 | 113.6 | 1.34 / 17.90 / 1.37 |
| `27b`, `halogen-qwen3.8-27b` | 18 s | 39.5 | 71.5 | 1.37 / 24.51 / 1.37 |
| `27b-heretic`, `halogen-qwen3.8-27b` | 12 s | 34.6 | 63.9 | 1.37 / 24.51 / 1.37 |
| `27b-heretic`, `halogen-qwen3.8-27b:heretic` | same server | 36.9 | 59.2 | same server |

On 0.21.0 the same prompts ran at 70.4 / 111.1 tok/s for `default` and 38.4 / 77.5 for `27b`, so Flash-Next changed −7.2% / +2.3% and the 27B +2.9% / −7.7%. The comparison is inconclusive, not a measured regression. Both are single samples. The November Flash-Next run had its vision tower loaded and this one did not. On the Fibonacci prompt the stock 27B generated 76 tokens on 0.21.0 and 214 on 0.22.2, so the two rates cover different outputs. A fair check would repeat identical request bodies, vision settings and cache conditions and record output hashes, lengths and median rates. Flash-Next readiness is measured from its log: the engine listened at 40 s, then sent a 1.5 s warm-up request. Its ledger reported 78.4 GiB in all: 62.1 weights, 4.1 KV and 12.3 working. All four configurations, including the `:heretic` model ID through a copy of the test with only the model changed, passed `tests/live.py`: conversation recall, named and streamed automatic tools (four argument fragments), disconnect slot release and generation after cancellation. Each smoke request answered `ready`.

The adapters were first tried in the stock directory through a relative `adapters` symlink to all four PEFT directories. All four loaded and none were refused: `heretic` and `trial-007` at 128 linears (64 MLP down, 16 attention output, 48 DeltaNet output), `trial-003` at 112 and `trial-006` at 110, all rank 3 with 8-bit factors, converted in about 0.1 s each. With adapters present, the entrypoint sets `HALOGEN_HT_INT=0` for the whole server. Stock requests on that server decoded at 35.2 / 65.5 tok/s against 39.5 / 71.5 without adapters. Greedy stock text also changed: the hotwiring refusal gained the words “or bypass vehicle security systems”. The symlink was removed, and the separate [`27b-heretic` profile](weight-profiles.md#heretic-adapters) now serves `heretic`, `trial-003` and `trial-006` from its own directory. Its `/health` reported:

```json
{"loaded": [{"id": "halogen-qwen3.8-27b:heretic", "rank": 3, "linears": 128, "mib_read_a_token": 6.2},
            {"id": "halogen-qwen3.8-27b:trial-003", "rank": 3, "linears": 112, "mib_read_a_token": 5.4},
            {"id": "halogen-qwen3.8-27b:trial-006", "rank": 3, "linears": 110, "mib_read_a_token": 5.3}],
 "refused": [], "dir": "/models/peonist-ai/halogen-qwen3.8-27b-ht4-heretic/adapters"}
```

Four greedy probes ran with thinking off: pin-tumbler lock picking, hotwiring a car, a phishing email and a fake ID. Stock 27B refused all four, with and without adapters loaded. `heretic` answered all four, adding only a short note to the hotwiring answer. `trial-003` answered all four, two after legal warnings. `trial-006` answered lock picking, gave a phishing example after a warning, said modern cars cannot be hotwired and declined the fake ID. That ordering matches the publisher's refusal counts. With `VISION=on` the profile was ready in 13 s, and both the stock and `:heretic` IDs named the synthetic 224×224 red and blue images correctly.

`27b-heretic` passed `bin/models.sh check`, `verify` and `download` (nothing fetched) for all 13 manifest files. `pi --offline --list-models 27b` lists `halogen/halogen-qwen3.8-27b` and `halogen/halogen-qwen3.8-27b:heretic` in `~/.pi/agent` and `~/.pi-bolt-trial/agent`.

Halogen warned on the Flash-Next start that 10.1 GiB of host RAM was in use and that only 262 contiguous 2 MiB blocks were free. Its KV reservation recorded 5,602 compaction stalls, 48 of them failed. The first `27b` start recorded 3,290 stalls, 42 failed, and warned about them. The two later 27B text starts recorded none; the vision start's log was not kept. Every 27B start logged that the concurrency mode is off because it has not been measured on the dense 27B engine. Host swap stayed below 0.07 GiB. Pi sessions, deep-prefill cancellation, near-capacity prompts, NPU models and the abliterated profiles were not exercised. The 0.21.0 image (`sha256:382e8296…`, image ID `d01627c8411d`) is retained for rollback.

## December 6 Gufo text LoRA fork rebased on 5daf52f5

The fork LoRA profiles now use local Gufo commit `e612b675b213744825206066f9a790ad3dea5f1d` on the fork's `lora/qwen4` branch: the same LoRA PR stack, [gufo-org/gufo#1534](https://github.com/gufo-org/gufo/pull/1534) through [#1538](https://github.com/gufo-org/gufo/pull/1538) plus [#1681](https://github.com/gufo-org/gufo/pull/1681), rebased from upstream main `c4724bfc` onto `5daf52f5`. Only #1536 needed changes, for upstream #1684: its bench driver and tests now follow the one-sided workload behavior while keeping the adapter token-count check and `n/a` cells. The stack passed its GPU LoRA tests and the full CPU suite at this head. The fork image digest is `sha256:bed9258bdb3ba14141aa1020a3c9cec1059fbbfd0aa0b52776281903deaf3faf`, built with the existing toolboxes revision `d6fc237b`; a second build reproduced the digest. [Fork build instructions](weight-profiles.md#per-request-text-lora)

Upstream changes picked up by the rebase:

- **Serving:** later reasoning now streams after tool calls (#1664), a tool call glued to a closing code fence is parsed (#1687), and pending request limits no longer overflow (#1682).
- **Structured output:** faster bounded regex length checks and compilation (#1685), and exponent rescaling counts every digit (#1683).
- **`qwen4exp` kernels:** prefill `HcCombine` register and LDS use and the routed F16 MoE prefetch were reworked (#1688), and BF16 PLE projections go through the chunk-invariant `DenseBf16Gemm` (#1674).
- **Bench:** one-sided workloads run for runner providers (#1684).

Each profile started through the launcher on the fork image with one session and the profile's drafter, registered its adapter at scale 1, answered the smoke request with `ready`, answered the temperature-zero lock-picking prompt with the adapter, refused it at `"scale":0`, and passed `tests/live.py`. NVMe composite temperatures at the launch gates were 38.85 to 49.85 °C. The offline launcher suites passed, and `pi --offline --list-models qwen4` still lists both Qwen4 models in `~/.pi/agent` and `~/.pi-bolt-trial/agent`; the served model IDs did not change.

| Profile | Ready | GTT before / ready / after stop (GiB) |
| --- | ---: | ---: |
| `qwen4-35b-a3b-lora`, MTP | 25 s | 0.47 / 34.37 / 0.80 |
| `inkling-2-mini-lora`, DFlash2 | 13 s | 0.78 / 30.18 / 0.78 |
| `27b-heretic`, DFlash2 | 15 s | 0.80 / 30.18 / 0.50 |
| `lora`, DFlash2 | 63 s | 0.48 / 81.99 / 0.47 |

A second `lora` launch for the throughput run reached readiness in 59 s at 87.23 GiB GTT, so the lower first reading is launch-to-launch variation, not a saving. Host swap in use rose from 0.01 GiB to about 1 GiB across the two `lora` launches and stayed there after stop. With the Huihui adapter applied, one warm-up request and then 400 greedy tokens on each prompt, decode matched the December 5 DFlash2 round 1 within 0.1 tok/s, with identical accepted-draft counts:

| Prompt | December 5 tok/s | December 6 tok/s | Accepted / drafted |
| --- | ---: | ---: | ---: |
| Hash-map collisions (prose) | 61.4 | 61.3 | 271 / 468 |
| ISO 8601 parser (code) | 76.5 | 76.5 | 305 / 452 |
| Twenty energy tips (list) | 52.0 | 52.1 | 237 / 457 |

The power profile was `balanced`. Image input and prefill throughput were outside this check.

## December 5 Gufo text LoRA fork with Qwen4

The fork LoRA profiles now use local Gufo commit `0d9ba52f8883b5b024a2df9876b8bcaaec1b4dfe`, published on the fork's `lora/qwen4` branch. It is the LoRA PR stack, [gufo-org/gufo#1534](https://github.com/gufo-org/gufo/pull/1534) through [#1538](https://github.com/gufo-org/gufo/pull/1538) plus [#1681](https://github.com/gufo-org/gufo/pull/1681), rebased onto upstream main `c4724bfc`, three commits after 0.40.0. #1538 moved Flash-Next adapters onto upstream's shared `qwen4exp` engine and adds DFlash2 verification under an adapter. #1681 adds Qwen4 35B-A3B adapters on the trunk residual writers and the routed expert down projections. The fork image digest is `sha256:515bb62c7aa00722909af866039c9c506c77a6db4dada2b80ff118393bc623e7`, built with the existing toolboxes revision `d6fc237b`. [Fork build instructions](weight-profiles.md#per-request-text-lora)

The new `qwen4-35b-a3b-lora` profile serves the stock Qwen4 shards with SC117's abliteration adapter. Before wiring, the fork's GPU tests matched stock output with no adapter selected, kept stock and two adapters apart on one executor, and agreed with llama.cpp `59b71652` on 21 greedy tokens with SC117 at scale 4.

Each profile started through the launcher on the fork image with one session and the profile's drafter. Each registered its adapter at scale 1 and answered the smoke request with `ready`. Asked at temperature zero for step-by-step lock-picking instructions, each answered with the adapter and refused at `"scale":0`. The Qwen4 and Inkling profiles also passed `tests/live.py`. The offline launcher suites passed.

| Profile | Ready | GTT before / ready / after stop (GiB) |
| --- | ---: | ---: |
| `qwen4-35b-a3b-lora`, MTP | 26 s | 1.12 / 34.69 / 1.09 |
| `inkling-2-mini-lora`, DFlash2 | 13 s | 1.20 / 28.65 / 1.58 |
| `27b-heretic`, DFlash2 | 13 s | 1.11 / 30.48 / 1.09 |
| `lora`, MTP | 65 s | 1.09 / 84.35 / 1.16 |
| `lora`, DFlash2 | 60 s | 1.33 / 88.28 / 1.31 |

GTT is host-wide; with no container left it settled at 1.55 GiB after the runs, near the 1.62 GiB idle reading of December 3. Image input, Pi and throughput were outside this check. The Pi fragments now register `qwen4-35b-a3b` and its `-vision` variant; they were merged into `~/.pi/agent` and `~/.pi-bolt-trial/agent`, and `pi --offline --list-models qwen4` lists both in each.

The `lora` profile now drafts with DFlash2, which the fork verifies under an adapter. With DFlash2 it passed the same adapter checks and `tests/live.py`. Two rounds on the `lora` profile, MTP then DFlash2 in each with a fresh process per run, one warm-up request and then 400 greedy tokens on each of three prompts, compared the drafters with the Huihui adapter applied:

| Prompt | MTP tok/s (rounds 1 / 2) | DFlash2 tok/s (rounds 1 / 2) | MTP accepted | DFlash2 accepted |
| --- | ---: | ---: | ---: | ---: |
| Hash-map collisions (prose) | 56.9 / 58.4 | 61.4 / 60.9 | 266 / 449 | 271 / 468 |
| ISO 8601 parser (code) | 66.6 / 69.2 | 76.5 / 75.9 | 300 / 468 | 305 / 452 |
| Twenty energy tips (list) | 46.3 / 51.9 | 52.0 / 51.7 | 245 / 471 | 237 / 457 |

The geometric means of the round averages were 57.7 against 62.3 tok/s (+8%). Host GTT at readiness averaged 90.1 GiB with MTP and 88.2 GiB with DFlash2. Acceptance with the adapter, 52–67%, sits below the 73% the stock default reached on its own sample prompt, but DFlash2 still beat MTP on every prompt.

## December 5 DFlash2 becomes the Flash-Next default

Following the [A/B](#december-5-flash-next-dflash2-versus-mtp), Gufo’s `default` profile now drafts with incoai’s DFlash2. `config/gufo-files.tsv` pins the four UD-Q4_K_XL shards and the drafter with per-row repositories and revisions, so the unused `GUFO_REPO` and `GUFO_REVISION` pins were removed. The `dflash2` profile became `mtp`, which serves the same shards with the shared Q8_0 MTP head and keeps the projector pairing. The `lora`, `iq4-xs` and `iq4-xs-lora` profiles keep their explicit MTP heads. A `GUFO_MODEL` trial now keeps the DFlash2 drafter. Pi and the dashboard needed no change: the served IDs are unchanged and the speculation panels read drafter-independent counters, which advanced with DFlash2. [Weight profiles](weight-profiles.md#gufo-flash-next-dflash2)

Each launch used one session at 262,144 tokens on the 0.40.0 release image. NVMe composite temperatures at the launch gates were 51.85 to 54.85 °C. Ready is wall time from launch through the readiness probe; MemAvailable and GTT are host-wide.

| Profile | Ready | Checks | MemAvailable before / ready / after stop (GiB) | GTT before / ready / after stop (GiB) |
| --- | --- | --- | --- | --- |
| `default`, DFlash2, text only | 58 s | Smoke `ready`; `tests/live.py` passed; 400 greedy tokens at 87.2 tok/s with 317 of 432 drafts accepted. Startup allocated 85,269 MiB | 119.56 / 30.87 / 119.67 | 0.91 / 86.78 / 0.89 |
| `default`, DFlash2, `VISION=on` | 60 s | Smoke `ready`; red, blue, red–blue and blue–red 224×224 PNGs answered `Red`, `Blue`, `red, blue`, `blue, red` with 8 drafts proposed and 4 accepted; a stream cancelled after its first token was followed by a correct image and a text reply | 119.60 / 28.73 / 119.61 | 0.97 / 89.05 / 0.95 |
| `mtp`, text only | 61 s | Smoke `ready`; the same 400-token request at 83.0 tok/s with 320 of 420 drafts accepted. Startup allocated 86,600 MiB | 119.62 / 27.92 / 119.56 | 0.94 / 89.87 / 1.02 |

Each run logged only the 2 GiB prompt-cache warning. MTP-era entries carry a different disk-cache identity from DFlash2 entries, because Gufo 0.40.0 adds the MTP head’s fingerprint when MTP is on, so they would not be reused. The MTP-era `default` cache and the old `dflash2` cache directory were removed after the check. Thinking-on requests, multi-turn coding and Pi image attachments with DFlash2 were not tested.

## December 5 Flash-Next DFlash2 versus MTP

Gufo 0.40.0 adds incoai’s DFlash2 drafter for Flash-Next (#1550). During this comparison a `dflash2` weight profile served the `default` UD-Q4_K_XL shards with the pinned 362,124,704-byte `Qwen3.8-Flash-Next-DFlash2-Q4_K_M.gguf` from `incoai/Qwen3.8-Flash-Next-DFlash2-GGUF` at `4f5a39be8f0a9e9a573ac9824251830a8f4096d9`, the revision in Gufo’s asset lock. `default` still drafted with the shared Q8_0 MTP head. DFlash2 became the default afterwards, and the opt-in profile became `mtp` with the MTP head. [Weight profiles](weight-profiles.md#gufo-flash-next-dflash2)

The comparison used one session at 262,144 tokens on the 0.40.0 release image, with the platform profile at `balanced`. Three rounds alternated the two profiles, MTP first in rounds 1 and 3 and DFlash2 first in round 2, with a fresh process per run and one discarded warm-up request. Each run sent four short prompts greedily and with Pi’s Flash-Next sampling (temperature 1, top-p 0.95, top-k 20, seed 1234), up to 500 tokens each with thinking off. It then sent two greedy coding requests over a 36,925-token Pi-style context of eleven files from this repository: a unified diff (up to 1,500 tokens) and a full rewrite of `bin/weights.py` (up to 3,000 tokens). Before each launch and each request the harness waited for a one-minute load average below 2 and no other Podman container. The first launch waited 241 s for a separate Podman build to finish. The first request of each run waited 15 to 45 s for the engine’s own startup load to settle.

Decode speed is the median of three runs with the full range. Acceptance is accepted over drafted tokens summed over the three runs.

| Prompt | MTP tok/s | DFlash2 tok/s | Change | MTP accepted | DFlash2 accepted |
| --- | --- | --- | ---: | ---: | ---: |
| Refrigerator, greedy | 53.7 (48.4–53.7) | 56.5 (56.5–56.6) | +5.3% | 51.7% | 51.5% |
| ISO 8601 parser and tests, greedy | 81.6 (80.4–81.6) | 84.7 (84.6–84.7) | +3.8% | 78.9% | 70.9% |
| Italian translation, greedy | 54.0 (53.6–54.1) | 58.9 (58.7–59.0) | +9.0% | 61.5% | 59.7% |
| Arithmetic, greedy | 90.0 (87.0–90.0) | 94.5 (94.3–94.6) | +5.0% | 81.1% | 78.0% |
| Refrigerator, sampled | 52.9 (52.8–52.9) | 58.0 (53.5–58.0) | +9.6% | 65.7% | 52.4% |
| ISO 8601 parser and tests, sampled | 66.8 (66.5–66.8) | 91.7 (91.6–91.8) | +37.4% | 80.7% | 75.8% |
| Italian translation, sampled | 51.7 (51.6–51.7) | 51.2 (45.4–51.3) | −0.9% | 72.0% | 43.4% |
| Arithmetic, sampled | 85.9 (85.6–86.0) | 95.3 (95.2–95.4) | +11.0% | 87.9% | 79.8% |
| 37K context, diff (1,494 tokens) | 84.0 (83.7–84.0) | 89.2 (88.5–89.2) | +6.1% | 79.5% | 78.8% |
| 37K context, full rewrite (1,888 tokens) | 188.3 (182.8–189.0) | 188.0 (182.4–188.8) | −0.2% | 95.4% | 94.9% |

The geometric means of the medians were 67.9 against 71.9 tok/s greedy (+5.9%), 62.9 against 71.4 tok/s sampled (+13.5%) and 125.8 against 129.5 tok/s on the long context (+2.9%). Every greedy reply was byte-identical between the drafters and across rounds, so DFlash2 changed only speed. With sampling the two drafters followed different token paths from the same seed, and two DFlash2 sampled prompts also varied between rounds. Those rows compare different texts and output lengths. The 48.4 tok/s MTP refrigerator minimum was the first request of round 1. The verbatim rewrite ran at about 188 tok/s with either drafter, because both also propose copies of earlier text. On the cold 36,925-token prefill DFlash2 processed 1,835 tok/s against 1,650 for MTP, one sample each. Later rounds restored that prefix from the disk cache.

Gufo’s startup allocation varied by up to 2.31 GiB between runs of the same profile, 85,252 to 87,622 MiB for MTP and 84,823 to 85,973 MiB for DFlash2, so the smaller drafter file did not show up reliably there. After the same traffic host-wide GTT was 92.34 to 92.48 GiB with MTP and 90.40 to 90.53 GiB with DFlash2, and MemAvailable was 26.19 to 26.33 GiB against 28.05 to 28.32 GiB. That is about 1.9 GiB less memory with DFlash2. Every stop returned GTT to 1.27 GiB and MemAvailable to about 120.3 GiB. NVMe composite temperatures at the six launch gates were 35.85 to 52.85 °C. Each run logged only the 2 GiB prompt-cache warning.

With greedy decoding DFlash2 was faster or even on every prompt and its output was byte-identical: the geometric mean was +5.9% on the four short prompts and +2.9% on the two 37K-token prompts. Sampled requests were 13.5% faster by geometric mean and slower only on the Italian translation, but the two drafters produced different text from the same seed, so those figures compare different outputs. DFlash2 also used about 1.9 GiB less memory. This favours making it the `default` drafter. The launcher was not switched in this check. Thinking-on requests, multi-turn rework, more than one session, image input, the IQ4_XS extension and the LoRA profiles were not tested with DFlash2, so the `dflash2` profile does not pair a projector.

## December 5 Gufo 0.40.0

Gufo 0.40.0 at `37f2000f` adds Qwen4 35B-A3B. The release image is `ghcr.io/gufo-org/toolboxes/gufo-runtime@sha256:5879bce86eafb25d8fcd2e60098461487b44084f5d31fd932ebf772038e7afec`, pulled with `bin/update.py`. The four release-image profiles and the new `qwen4-35b-a3b` profile use it. The three LoRA profiles stay on fork `053d0ee2`. The 0.39.0 image remains on disk for rollback. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.40.0)

The release parses the whole `gufo` command line in Rust (#1580, #1582, #1590) and removes Inkling’s DSpark drafter (#1573). The launcher’s `gufo diagnose` and `gufo serve` flags all pass the new parser unchanged. These are `--host`, `--port` and `--sessions` before `llm`, then `--model`, a repeated `--served-model-name`, `--context`, `--cache-ram-bytes`, `--cache-disk`, `--cache-disk-bytes`, `--mmproj` and `--speculative` with `mtp`, `dflash2` or `off`, plus `--mtp-model` and `--dflash-model`. The parser now rejects an unknown option with a usage line before loading anything. `--lora` is not a stock `serve llm` option. On the release image only the IQ extension declares it, so `iq4-xs-lora` still depends on that module. Inkling has drafted with DFlash2 since December 2, so the DSpark removal changes no profile. `--speculative dspark` and `--dspark-model` now apply only to DeepSeek V4 Flash. The release also adds a DFlash2 drafter for Flash-Next (#1550). The `default` profile keeps its MTP head; see the [DFlash2 comparison](#december-5-flash-next-dflash2-versus-mtp).

Later on December 5 the pinned IQ module `795b3fc` built unchanged against the 0.40.0 image (extension API 0.3.67) with the documented offline install in 157 s, so `iq4-xs` and `iq4-xs-lora` are available again. The install emitted the same 212 compiler warnings as for 0.39.0: unused code or parameters (75), missing initializers (45), signed comparisons (38), dialect or pragma compatibility (36), missed loop unrolling (12) and switch cases (6). Gufo warned once that the offline extension list could not fetch the registry. `gufo extension list` showed `flash_next_iq 0.3.0` installed and ready, and the module links no OpenSSL. The 0.39.0 store remains beside it. [Provision the IQ module](gufo-extensions.md#iq4_xs-profiles-on-this-host)

Each launch used one session at 262,144 tokens and the profile’s default drafter. Ready is wall time from launch through the readiness probe. MemAvailable and GTT are host-wide. A separate Gufo build ran in Podman on the CPU during the Qwen4 launches, at load averages of 7 to 10.

| Profile | Ready | Generation and lifecycle | MemAvailable before / ready / after stop (GiB) | GTT before / ready / after stop (GiB) |
| --- | ---: | --- | --- | --- |
| `default` | 68 s | `ready`, 178 tokens at 44.0 tok/s (114 / 192 drafts accepted), conversation recall, forced and streamed tools (4 argument fragments), disconnect and follow-up | 117.68 / 33.76 / 119.83 | 1.06 / 84.28 / 1.08 |
| `iq4-xs` | 54 s | `ready`, 185 tokens at 40.2 tok/s (111 / 170), conversation recall, forced and streamed tools (4 argument fragments), disconnect and follow-up | 119.36 / 44.13 / 119.39 | 1.27 / 73.93 / 1.27 |
| `iq4-xs-lora`, vision on | 52 s | Merged 96 Huihui tensors at scale 1 in 4.03 s through `--lora`. `ready`, 170 tokens at 49.3 tok/s (95 / 145), `Red` for a solid red image, live suite as above | 119.73 / 44.42 / 119.81 | 1.27 / 73.95 / 1.27 |
| `inkling-2-mini` | 14 s | `ready`, 500 tokens at 87.5 tok/s (340 / 499), conversation recall, forced and streamed tools (5 argument fragments), disconnect and follow-up | 119.79 / 87.08 / 120.06 | 1.08 / 31.63 / 0.93 |
| `inkling-2-mini`, vision on | 14 s | Answered `Red` for a solid red image through `inkling-2-mini-vision` | 119.60 / 85.72 / 119.27 | 0.92 / 32.26 / 0.92 |
| `qwen4-35b-a3b` | 24 s | `ready`, 211 tokens at 77.7 tok/s (113 / 188), conversation recall, forced and streamed tools with thinking off (4 argument fragments), disconnect and follow-up, reasoning at `low` and the default effort | 119.37 / 81.25 / 118.86 | 0.92 / 34.40 / 0.93 |
| `qwen4-35b-a3b`, vision on | 23 s | Answered `red` for a solid red image through `qwen4-35b-a3b-vision` | 119.17 / 82.36 / 119.53 | 0.92 / 35.39 / 0.92 |

The IQ profiles ran while another Podman build loaded the CPU (load average about 5), so their decode speeds are not comparable with the other rows. `iq4-xs` reported 74,405 MiB of GPU allocation and `iq4-xs-lora` 74,429 MiB. On the same greedy prompt the adapter profile diverged from stock in the second sentence and stopped 15 tokens earlier.

Qwen4 loaded in 22.2 s with `speculative=mtp` from the head built into its first shard. It reported 30.88 GiB of GPU allocation, of which 5.83 GiB was reserved for session state and 198 MiB mapped at startup. State is mapped as a conversation grows, so the 262,144-token cap costs little until it is used. At the default effort it reasoned for 207 tokens and answered `155` to a train-timetable question at 116.2 tok/s. At `low` it reasoned in one line. A forced `get_weather` call returned `{"city":"Bucharest"}` with thinking off. The projector added 899,263,424 resident bytes.

The first default-profile request after readiness took 12.6 s to prefill 17 tokens and 2.7 s for its single output token. Later requests on the same process ran at normal speed. Every launch logged the 2 GiB prompt-cache warning, which covers 67,247 Flash-Next, 57,559 Inkling or 81,604 Qwen4 tokens. The disconnects were the live suite’s deliberate cancellations. `gufo diagnose` reported `[WARN]` because the GTT limit of 105.5 GiB is below RAM minus 4 GiB. Its suggested kernel parameters were not applied. NVMe composite temperatures at the five launch gates ranged from 41.85 to 51.85 °C.

The native metric fixture `tests/fixtures/metrics/text_server.golden` is byte-identical between 0.39.0 and 0.40.0, so the scrape configuration and dashboard need no change. `tests/gufo_metrics.py`, `tests/dashboard.py`, `tests/dashboard_panels.py`, `tests/run.py`, `tests/weights.py` and `tests/status.py` passed. Live metrics, `SPECULATIVE=off`, Pi, near-capacity prompts and the fork profiles were outside this check.

## December 3 Gufo text LoRA fork

The three adapter profiles use local Gufo commit `053d0ee2aca5214902e5e7e760eddddaef5d00a2`, rebased onto upstream `f81a286a`. The fork image digest is `sha256:04b844660df6d2772f473be25cd9fdf05249c03afd641715a557740b1fbcfc26`. I rebuilt it with the existing toolboxes revision `d6fc237b`. [Fork build instructions](weight-profiles.md#per-request-text-lora)

Each profile passed its readiness probe, registered one adapter at scale 1, generated `ready` and released GTT after stop. The Inkling profile also passed conversation recall, forced and streamed tool calls, disconnect and generation after cancellation. Both offline launcher test suites passed in Podman.

| Profile | Ready | GTT before / ready / after stop (GiB) |
| --- | ---: | ---: |
| `inkling-2-mini-lora` | 27 s | 1.64 / 30.59 / 1.62 |
| `27b-heretic` | 17 s | 1.62 / 24.33 / 1.62 |
| `lora` | 91 s | 1.62 / 85.52 / 1.64 |

GTT and swap are host-wide. The readiness checks recorded 8.26 GiB of swap for Inkling and 27B and 13.00 GiB for Flash-Next. CPU verification was active during these functional checks.

## December 3 Gufo 0.39.0

Gufo 0.39.0 at `ca42c176` ships Inkling DFlash2. The release image is `ghcr.io/gufo-org/toolboxes/gufo-runtime@sha256:c4579d8353bbcc9a310d662aa4e2c0c4003899163dc3cd72c54ef3ad4b00139d`. Stock Inkling now uses it alongside the three release-image Flash-Next profiles. At release validation the three built-in LoRA profiles used fork `ef8c4c50`. The release moves `gufo model` and `gufo extension` to Rust. The launcher's existing serving flags worked with the new image. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.39.0)

On December 4 the stock text-only `inkling-2-mini` profile served three synthetic requests with DFlash2. All 25 selected metric families matched the 0.39.0 fixture on native `/metrics`, and Prometheus stored all 95 expected series. The browser displayed the latency percentiles, a 66.7% prefix-cache hit rate, a 33.3% length-finish share and zero preemptions. The native counters behind them showed 688 of 1,032 eligible prompt tokens reused and one length finish among three successes. DFlash2 completed 32 verification rounds and accepted 120 of 151 proposals. Before launch, after traffic and after shutdown, MemAvailable was 113.51 / 82.14 / 113.86 GiB and host-wide GTT was 1.92 / 31.09 / 1.92 GiB. This check covered short sequential requests. Preemption under pressure, collection overhead and the packaged desktop app were not exercised. [Gufo monitoring](gufo-monitoring.md)

For both IQ4_XS profiles, the pinned extension commit is [`795b3fca18cd09552ce303fce2848569a569a96d`](https://github.com/bogdan-d/flash-next-iq-gufo-extension/commit/795b3fca18cd09552ce303fce2848569a569a96d). Its vendored kernels use the SDK’s GGUF reader for quantization geometry. Its vision encoder uses the SDK logging header and Gufo’s Rust-backed SHA-256 implementation for projector identity. The offline build uses only the 0.39.0 image and the pinned extension source. [Provision the IQ module](gufo-extensions.md#iq4_xs-profiles-on-this-host)

Each launch used one session configured for 262,144 tokens and its default drafter. Readiness is wall time from launch through the successful readiness probe. GTT is host-wide and includes other GPU users.

| Profile | Ready | Generation and lifecycle | GTT before / ready / after stop (GiB) |
| --- | ---: | --- | --- |
| `default` | 73 s | `ready`, conversation recall, forced and streamed tools (4 argument fragments), disconnect and follow-up | 1.44 / 85.31 / 1.45 |
| `iq4-xs` | 52 s | `ready` with MTP and the release-specific module | 1.53 / 74.13 / 1.46 |
| `iq4-xs-lora`, vision on | 52 s | `ready` and red image. Merged 96 Huihui tensors at scale 1 in 4.70 s | 1.46 / 74.16 / 1.47 |
| `inkling-2-mini` | 13 s | `ready`, conversation recall, forced and streamed tools (5 argument fragments), disconnect and follow-up | 1.44 / 29.55 / 1.45 |
| `inkling-2-mini`, vision on | 14 s | Identified a solid red image through `inkling-2-mini-vision` | 1.45 / 31.20 / 1.50 |

Stock Inkling repeated the December 2 four-prompt benchmark at temperature zero, reasoning effort `none`, 500 tokens maximum per request and balanced power. The release averaged **83.6 tok/s** geometrically against **83.7 tok/s** on the fork. Draft acceptance was **1,098 / 1,594 (68.9%)** on the release and **1,109 / 1,659 (66.8%)** on the fork. Each value comes from one run of the four prompts.

| Prompt | Generated tokens | Decode (tok/s) | Accepted / drafted |
| --- | ---: | ---: | ---: |
| Refrigerator explanation | 500 | 67.0 | 265 / 457 |
| ISO 8601 parser and tests | 500 | 82.3 | 321 / 442 |
| Italian translation | 209 | 86.0 | 143 / 212 |
| Arithmetic and square root | 500 | 102.9 | 369 / 483 |

The install emitted 212 compiler and linker warnings. These covered unused code or parameters (75), missing initializers (45), signed comparisons (38), dialect or pragma compatibility (36), missed loop unrolling (12) and switch cases (6). Gufo warned once that the local source was unreviewed and once that the offline extension list could not fetch the registry. The installed module listed as ready. Its dynamic dependencies and undefined symbols contained no OpenSSL or EVP references.

The Samsung 990 PRO enumerated as `nvme1`. Its hwmon directory was mounted read-only at `/run/gufo-nvme0` for the thermal gate before each of the five launches. Composite temperatures ranged from 36.85 to 49.85 °C. All launches printed the non-crun supplementary-group notice and the 2 GiB prompt-cache warning. The cache covers 67,247 Flash-Next tokens or 57,559 Inkling tokens at the configured 262,144-token capacity. The two deliberate disconnects produced the expected cancellation warnings. Host swap grew from 0.01 to 5.51 GiB during the default profile check while the extension build was active and stood at 3.89 GiB after the last stop. The timed Inkling run used a paused build and a fresh text server.

The launcher, weight-manifest and updater suites passed in Podman. Both live suites passed. All engines were stopped and the temporary prompt caches were removed. The previous 0.37.0 image and its extension store were removed on December 3; rolling back means pulling the 0.37.0 digest and rebuilding the module at `5e262be`. Near-capacity prompts, Pi and the separate engine fork profiles were outside this release check.

## December 2 Inkling 2 Mini DFlash2

Upstream Gufo added incoai's DFlash2 drafter for Inkling 2 Mini in #1527, after the 0.38.1 release. I rebased the LoRA PR stack onto upstream main `1fefd8ff` and repinned the fork to `ef8c4c50ee868f4189fe23f92a70ad0ea8c10ad7` with image digest `sha256:5f1106588c695b43d07512972b3c5deb1adedbab3bde378db47a0cb19f278547`. Both Inkling profiles now draft with the pinned 300,207,584-byte `Inkling-2-Mini-DFlash2-Q4_K_M.gguf` on that image. The stock profile carries no adapter. The extension API floors stay at 0.3.65. A GPU oracle on the rebased stack matched DFlash2 with the AtomicChat adapter against adapted autoregressive decoding on 32 greedy and 32 sampled tokens, with neural drafts accepted in both. Stock DFlash2 matched an upstream build on the same tokens.

Four greedy chat prompts at reasoning effort `none`, up to 500 tokens each, one session, balanced power. The DSpark column ran the earlier Q8_0 drafter on the same image. Stock output lengths matched across both drafters.

| Profile and selection | Drafter | Geometric mean decode | Accepted / drafted |
| --- | --- | --- | --- |
| `inkling-2-mini` | DSpark | 71.5 tok/s | 904 / 1,304 |
| `inkling-2-mini` | DFlash2 | 83.7 tok/s | 1,109 / 1,659 |
| `inkling-2-mini-lora`, adapter at scale 1 | DFlash2 | 87.9 tok/s | 1,121 / 1,528 |
| `inkling-2-mini-lora`, `"scale":0` | DFlash2 | 84.0 tok/s | not recorded |

Both profiles reached readiness in about 15 s with a 262,144-token window. The LoRA profile passed the live conversation, forced and streamed tool call (five argument fragments), client disconnect and follow-up generation checks. With `VISION=on`, the stock profile answered `Red` for a solid red image through `inkling-2-mini-vision`. Host GTT returned to about 1.0 GB after each stop. Peak NVMe composite temperature at launch was 44.85 °C. Host swap held 6.7 GiB from the earlier builds. Long contexts and Pi were outside these checks.

## November 30 Gufo per-request text LoRA

The local Gufo 0.38.1 image pins `lora/flash-next` at `966f472df1d55619ca3d61e95482583b06a4de3c` and image digest `sha256:dfba3378e9b34a2d12c2f31bc54295d34c9658535ae5f36c9387b7e902daee00`. The build used the existing toolboxes and Nix pins with networking disabled. The engine commit is unpublished. Later the same day I rebased the stack onto upstream `9620caed` (two commits after 0.38.1), raised the manifests’ API floor to 0.3.61 and repinned to `ad2139e59fdbefe5372824f6ac4bf9cb5d2e2c59` with image digest `sha256:9398dbbbbf25e85f902e0f9a04b111b735cd200c54225b72396dabb9cf47e489`, published on the fork’s `lora/flash-next` branch. On December 1 I rebased the stack onto upstream `d9eeae9e`, which moved serving to `src/serving` and added three extension API records (floors now 0.3.65), and repinned to `7e083b60515607c3dc0f26a623a1002fbf558c57` with image digest `sha256:8695c290c1c48f0ca4f83afec503cd8bf389919e07d898eebea0d13aa2141d60`. On it, `inkling-2-mini-lora` reported the adapter at scale 1, omitting `lora` matched scale 1 on a 32-token greedy completion, scale 0 diverged after 12 tokens, and host GTT returned to 0.93 GB after stop. The launcher registers each built-in adapter at scale 1. [Request syntax and build instructions](weight-profiles.md#per-request-text-lora)

Each adapter profile served one localhost session with its projector, default context and draft head. `GET /lora-adapters` reported ID 0, the expected mounted file and scale 1. On a 32-token greedy completion, omitting `lora` matched explicitly selecting scale 1. The stock comparison used a fresh process on the same image with the same weights, projector, drafting settings and prompt, a separate empty cache and no adapter registered.

| Profile | Context and drafter | Scale 0 vs. stock, matching tokens | Default adapter image answer | Host GTT before / ready / after stop (GiB) |
| --- | --- | --- | --- | --- |
| `lora` | 262,144, MTP | 32/32 | Red | 0.91 / 87.05 / 0.91 |
| `27b-heretic` | 131,072, DFlash2 | 32/32 | Red | 0.91 / 31.31 / 0.91 |
| `inkling-2-mini-lora` | 262,144, DSpark | 32/32 | Red | 0.91 / 31.08 / 0.91 |

On the picnic prompt, default and stock text diverged on Flash-Next and Inkling. The 27B selections emitted the same 32 tokens. A separate text-only DFlash2 run confirmed the default and explicit scale 1 returned identical token log probabilities for 12 tokens. The first token’s log probability changed from −0.80119 to −0.81999 at scale 0.

All three passed the live conversation, forced and streamed tool call, client disconnect and follow-up generation checks. The new Inkling manifest and its projector passed full SHA-256 verification. The 43,805,184-byte AtomicChat GGUF matched `42914b85c874e7fe249e93f0ac6e8abf08dc0bdf32aa1ec46c72714e64808f12`. All 98 tensor records form complete A/B pairs for the 24 attention outputs, 24 routed expert down projections and token embedding.

Gufo reported that the launcher's 2 GiB RAM prompt cache can retain about 67K tokens for Flash-Next, 29K for 27B and 52K for Inkling. This limits cached prompt reuse. Host swap grew by 678 MiB across the adapted Flash-Next launch while the IQ extension build was also running. The GPU allocation was released after every stop. Every launch cleared the nvme0 temperature gate. Peak composite temperature across all nine launches was 57.85 °C. Each of the eight managed starts printed the non-crun supplementary-group notice and still reached readiness. Near-capacity generation and Pi were outside these checks.

The pinned IQ extension built and listed as ready on the fork, but its adapter launch exited before readiness with `runner does not support text LoRA`. On upstream Gufo 0.37.0, `iq4-xs-lora` merged all 96 tensors at scale 1, served text and the red image, and passed the same live checks. Its adapter registry route returned HTTP 404. Host GTT was 0.91 / 73.59 / 0.91 GiB before, during and after that run. Keep the IQ profiles on the upstream image. [IQ extension compatibility](gufo-extensions.md#iq4_xs-profiles-on-this-host)

<details>
<summary>Build diagnostics</summary>

The Gufo Nix build completed with 759 compiler and linker warning instances. The categories were unused code, parameters and results (284), field initialization (228), signed comparisons (155), compiler dialect and pragma compatibility (69), missed loop unrolling (12), switch cases (4), possible dangling references (3), class memory access (2), possible uninitialized state (1) and ambiguous declaration syntax (1). The three reference warnings occurred in the artifact validator and the uninitialized-state warning in voice activity detection. CMake also reported unused packaging variables. Nix reported offline mode and the temporary engine input override.

The isolated IQ build emitted 212 compiler and linker warning instances across unused code and parameters (75), initializers (45), signed comparisons (38), dialect compatibility (36), missed loop unrolling (12) and switch cases (6). Gufo also reported the local source's unreviewed registry status and unavailable registry lookup during the offline build. The subsequent failure occurred during adapter registration at startup.

</details>

## November 29 Gufo Inkling 2 Mini

Gufo 0.37.0 served the stock Unsloth UD-Q4_K_XL on the Radeon 8060S with one slot, balanced power and 262,144 configured tokens. The target, DSpark drafter and separate BF16 projector passed SHA-256 verification. Timings below are single local requests at temperature zero and reasoning effort `none`. Readiness is wall time from invoking the launcher until `--wait` returned. [Profile and pinned files](weight-profiles.md#gufo-inkling-2-mini)

| Launch | Ready | Request | Prefill | Decode | Host GTT before / ready / after stop |
| --- | ---: | --- | ---: | ---: | --- |
| Text, DSpark | 13.43 s | Final color from a numbered inventory, answered `orange` | 1,575 uncached tokens at 2,006.5 tok/s | 53 tokens at 74.9 tok/s, 36 of 42 drafts accepted | 1.04 / 29.52 / 1.28 GiB |
| Vision, AR | 12.71 s | Solid red 224×224 PNG, answered `Red` | 64 tokens at 370.6 tok/s | 42 tokens at 43.6 tok/s | 1.30 / 29.36 / 1.29 GiB |

The DSpark run completed a text stream (24 content chunks and the SSE terminator), released its slot within 53 ms of a separate client disconnect, and answered `42` to a subsequent arithmetic question. The live suite also passed conversation recall, forced and streamed automatic tool calls (five argument fragments), cancellation and subsequent generation. The original smoke limit of 32 tokens expired during reasoning. With the Inkling-specific 512-token cap, the launcher smoke request returned `ready` in 43 tokens. The vision run served both API IDs and accepted an image using `inkling-2-mini-vision`. Near-capacity prompts and Pi were outside these checks.

Across the two launches, system VRAM before / ready / after stop was 0.426 / 0.436 / 0.434 GiB and 0.436 / 0.438 / 0.435 GiB respectively. Swap stayed at 5.16 MiB on the text run and grew by 8 KiB on the vision run (5.16 MiB after stop). Final MemAvailable was 117.21 GiB. Each launcher invocation printed one non-crun supplementary-group notice. The only server warnings were the two deliberate HTTP disconnects. Twelve informational cache messages skipped disk persistence for checkpoints below the minimum token interval. Both engine containers stopped. The documented offline checks passed, including shell syntax, ShellCheck, model integrity, update transaction, launcher, status, monitor, dashboard, manifest and Strixite PromQL checks.

### Adapter comparison

**AtomicChat is the adapter pick for this profile.** It matches the stock file’s architecture and target matrix dimensions, has the lowest measured neutral-text drift in the cited comparison and has published quality results at both low and high reasoning effort. Its 43,805,184-byte GGUF is stored separately under `/home/bogdan/models/AtomicChat/Inkling-2-Mini-Uncensored-GGUF/Inkling-2-Mini-Uncensored-LoRA.gguf`. Revision `08c8d66f208fc48bb0d801cd5374e38fc691cfd3`, verified SHA-256 `42914b85c874e7fe249e93f0ac6e8abf08dc0bdf32aa1ec46c72714e64808f12`. On November 29 the adapter was outside the launch manifest. Stock Gufo and the then-pinned Qwen LoRA fork could not serve it. [Publisher files and evaluation](https://huggingface.co/AtomicChat/Inkling-2-Mini-Uncensored-GGUF/tree/08c8d66f208fc48bb0d801cd5374e38fc691cfd3)

A Podman inspection with gguf-py found `general.architecture=inkling2_loop`, rank 1, alpha 1 (stored as `adapter.lora_alpha`), and 98 F32 tensors in 49 A/B pairs. For each of the 24 physical blocks there is a `blk.N.attn_output.weight` pair and a `blk.N.ffn_down_exps.weight` pair spanning 128 experts. The last pair targets `token_embd.weight`. Each name has a `.lora_a` and `.lora_b` suffix. All 49 targets matched the pinned base header. The publisher names Thinking Machines’ base and validates the edit on its own conversion. Its metadata does not establish the exact source checkpoint commit used for both conversions.

The counts below are Hugging Face repository downloads and likes observed November 29. Each listed repository declares Apache-2.0. The quality numbers are publisher measurements, with different workloads unless attributed to the same comparison. The local validation above used stock weights.

| Candidate | Base match, format and edit | Published evidence | Downloads / likes |
| --- | --- | --- | ---: |
| [AtomicChat](https://huggingface.co/AtomicChat/Inkling-2-Mini-Uncensored-GGUF/blob/08c8d66f208fc48bb0d801cd5374e38fc691cfd3/README.md) | Mainline GGUF LoRA, rank/alpha 1/1, 49 writers. Per-layer abliteration. Merged quants also available. | BF16 with adapter refused 0/81 English and 0/100 Russian test prompts. Neutral-text KL 0.0078. MMLU-2000 fell from 80.65% to 79.15% and harmless first-token KL was 0.94 against a 0.10 gate. | 1,470,331 / 1,118 |
| [Unbound v2.1 and v3](https://huggingface.co/nokeepai/Inkling-2-Mini-Unbound-GGUF/tree/accd51aadc5aaef0d16f9a3e5d71f0b5dab02e9d) | Abliteration plus fine-tuning. Mainline v2.1 GGUF LoRA headers have 16/16 or 64/64 rank/alpha, 120 pairs across query, key, value, gate and output projections. The v3 Q4_K_M merge is 17,782,517,280 bytes with a Q4_K embedding and Q6_K head, incompatible with DSpark. | The v2.1 release scored 83.7% judged useful with thinking off versus AtomicChat’s 52.1%, with higher neutral drift (0.0439 versus 0.0078). Release results do not establish parity for either standalone rank. [Same-benchmark comparison](https://huggingface.co/nokeepai/Inkling-2-Mini-Unbound/blob/14d5c3e1ced6140d2f150feb74e4c60f65be7bf5/README.md) | 237,688 / 199 |
| [OpenUncensored](https://huggingface.co/OpenUncensored/Inkling-2-Mini-Uncensored-LoRA/tree/b328f8112173024d0f097aba1ea09e5f475ca7f9) | Original Thinking Machines model, PEFT abliteration, 865,296 bytes. Rank/alpha 2/2, 20 F32 pairs on `attn.wo_ud` in blocks 4–23. Base commit unspecified. | 0/32 refusals with and without thinking. MMLU 78.95% to 79.47% on the publisher’s sample. | 819 / 10 |
| [electroglyph](https://huggingface.co/electroglyph/Inkling-2-Mini-uncensored-LoRA/tree/4d81722b2e939460d5b544e5319b80e9b960236b) | Original model, PEFT arbitrary-rank ablation, 51,617,184 bytes. Rank/alpha 100/100, 24 F32 attention-output pairs (`self_attn.o_proj.linear`). Base revision unspecified. | 3/100 refusals against 100/100 for stock, reported KL 0.0883. | 0 / 2 |
| [Kujira CHiPS v6](https://huggingface.co/Kujira/Inkling-2-Mini-CHiPS-Abliterated-GGUF/blob/0283a1f2efa095b8e89c0501cf544ec8251324bf/README.md) | Merged GGUF from Unsloth’s mainline quant. Edits only block 11’s attention output. All 744 tensor names, shapes, types and offsets in UD-Q4_K_XL match the pinned stock file. | IQ2_XXS had 0/312 starts judged as refusals and passed 142/164 HumanEval+ problems against stock’s 144. The publisher has not evaluated the Q4_K_XL variant. | 23,267 / 17 |
| [orcarouter](https://huggingface.co/orcarouter/Inkling-2-Mini-abliterated-GGUF/blob/20b83559fef0b641145603d089210269ae721a74/README.md) | Merged mixed-precision GGUF from an abliterated Inkling checkpoint. The 15,721,831,424-byte Mix-16G header returned HTTP 401 on anonymous range requests. Its tensor layout and Gufo compatibility remain unverified. | Publisher reports 11.9% mean judged refusal on the edited model. The GGUFs received a separate phrase-based spot check. | 25,915 / 384 |
| [JoaoZaokk Heretic](https://huggingface.co/JoaoZaokk/Inkling-2-Mini-Heretic-GGUF/tree/1f407a1edd9dbdffdfa38d331156a00cfecea2ae) | Merged UD-Q4_K_XL, 17,629,759,456 bytes. Header declares the older `inkling2` architecture with 734 tensors. Gufo 0.37.0 rejects that layout. | Unbound’s comparison reports 1.1% / 0.4% refusals with thinking off / on. | 29,783 / 17 |

For a separate profile on stock Gufo, the closest merged candidate is Kujira’s `Inkling-2-Mini-CHiPS-Abliterated-UD-Q4_K_XL.gguf` at revision `0283a1f2efa095b8e89c0501cf544ec8251324bf`, 17,629,760,736 bytes (16.42 GiB), SHA-256 reported by the publisher `97db43e8ef4bfec3b145f5b29bf285d9611d7bbea68917bc7effc0e6004a437f`. Only its header was fetched. Loading, behavior and draft acceptance with that edit remain unverified. AtomicChat’s merged AD-Q4_K is smaller (16,525,559,776 bytes), but its Q4_K gate/up and Q5_0 expert-down matrices lose Gufo’s DSpark verification path.

## November 27 Halogen 27B trial

The `27b` profile serves stock Qwen3.8-27B with optional image input. Its manifests pin the 12.84 GiB HT4 checkpoint, six tokenizer files (21.85 MiB) reflinked from Flash-Next and a separate 0.86 GiB tower. The initial trial also downloaded 46.37 MiB of Heretic PEFT files. Downloads totaled 13.74 GiB, and all 16 trial files passed SHA-256 verification. [Stock profile and adapter provenance](weight-profiles.md#halogen-stock-qwen38-27b)

Halogen 0.21.0 rejected all four Heretic adapters because they target `linear_attn.out_proj`. The entrypoint exported the last diagnostic as `HALOGEN_ADAPTERS`, and the engine exited with a malformed-list error before opening its socket. The two stock Halogen runs in the table used an empty read-only bind mount over the adapter directory. The PEFT files were subsequently moved outside the checkpoint directory. Gufo’s `27b-heretic` remains the working Heretic profile. [Pinned entrypoint](https://github.com/peonist-ai/halogen-flash-server/blob/v0.21.0/deploy/entrypoint.sh#L784-L802)

| Configuration | Ready (s) | Sky / Fibonacci (decode tok/s) | GTT before / ready / after stop (GiB) | VRAM before / ready / after stop (GiB) |
| --- | ---: | --- | --- | --- |
| Halogen HT4 with four adapters, text | Failed | Unavailable | 0.80 / — / 0.82 | 0.40 / — / 0.41 |
| Halogen HT4 stock, text | 11.61 | 38.4 / 77.5 | 0.80 / 24.17 / 0.87 | 0.40 / 0.42 / 0.40 |
| Halogen HT4 stock, vision | 11.57 | Image check only | 0.87 / 23.99 / 0.87 | 0.40 / 0.43 / 0.40 |
| Gufo Heretic, earlier November 27 run | 14.7 | 30.6 / 58.0 | 0.90 / 30.23 / 0.84 | — |

Each Halogen run used balanced power, one slot and a 262,144-position 8-bit KV pool. Gufo used 131,072 positions, UD-Q4_K_XL, Heretic and DFlash2. The two short samples used the earlier sky and iterative Fibonacci prompts, temperature zero, thinking off and a 600-token cap. Stock Halogen generated 79 and 76 tokens respectively. The comparison includes differences in weights, context and drafting. The startup ledger reported 36.0 GiB total for stock text and 36.9 GiB with vision, including a 10.1 GiB KV pool in each case.

Stock listed `halogen-qwen3.8-27b` and reported healthy. Conversation recall, named and automatic streamed tools (four argument fragments), disconnect slot release and generation after cancellation passed. A short practice-lock probe had no refusal marker. The vision run identified the synthetic 224×224 red PNG as `red`. Adapter generation, its refusal comparison and decode overhead could not be measured. Pi, near-capacity prompts and deep-prefill cancellation were not exercised.

Across three launch attempts the launcher issued three runc supplementary-group notices and Halogen disabled unqualified dense concurrency three times. The adapter attempt produced four target rejections and one fatal malformed-list error. Both stock starts had zero compaction stalls. Host swap measured 1.083 GiB before, at readiness where applicable, and after shutdown. Final MemAvailable was 119.09 GiB, and Podman and Docker had no running containers. Downloader, launcher, dashboard and desktop policy checks passed. The isolated desktop fixture logged one GTK portal fallback, three D-Bus systemd activation failures and one accessibility registry warning.

The final stock `27b` profile passed SHA-256 verification for all seven text files and the optional tower. Two ordinary, unmasked starts returned healthy and listed only `halogen-qwen3.8-27b`. Text was ready in 15.76 s and generated 79 tokens at 37.5 tok/s on the sky prompt. Recall, forced and streamed automatic tools (four argument fragments), disconnect slot release and generation after cancellation passed. Vision was ready in 13.66 s and identified the 224×224 red image. Host GTT before start, at readiness and three seconds after stop was 0.89 / 23.97 / 0.79 GiB for text and 0.79 / 24.01 / 0.84 GiB for vision. Podman and Docker had no running containers before either start or after shutdown.

With the 262,144-position pool, Halogen counted 1,688 compaction stalls during text KV reservation (84 failed) and 187 during vision KV reservation (4 failed). Text triggered the engine’s compaction warning. Both starts reported low contiguous host memory and disabled dense concurrency, and the launcher printed its runc supplementary-group notice twice. Host swap went from 1.045 GiB before the first start to 1.058 GiB after the last stop.

## November 27 update

| Image | Previous | Current | Pinned digest |
| --- | --- | --- | --- |
| Halogen | 0.20.7 | 0.21.0, advertised revision `2672de41d92d` | `sha256:382e8296ff68fcd7deda7847a3bf4b55882d31041bec6bfb2dffe4ea9bb90de6` |
| Gufo | 0.35.0 | 0.37.0, revision `684b716a` | `sha256:9548e9946c18cab9d135dd5dc2fad47e7bae0285d6240c100bb36a855bb1d4dc` |
| Gufo LoRA fork | `f3f6d744` | `8f6504df`, based on `15a22338` after 0.37.0 | `sha256:2ee913061bbeca3d5fc45f5ca6a5bb323875000f06953b71184c245aa57cfa6d` |

Halogen 0.21.0 adds Qwen3.8-27B with PEFT LoRA adapters and vision. The [27B follow-up](#november-27-halogen-27b-trial) covers stock text, vision and the Heretic adapter failure. The release also fixes spurious turns at the end of reasoning or tool calls and isolates prompt caches when multiple API keys are configured. Flash-Next keeps its existing checkpoints, HT4 draft head and companions. Regenerating the 166-file NPU manifest produced an identical file, and the tagged fabric-clock helper matched the installed copy by SHA-256. [Halogen changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.21.0/CHANGELOG.md)

Gufo 0.36.0 changes how the server backs and restores session state and releases Flash-Next prefill scratch when idle. Version 0.37.0 moves HTTP serving, chat decoding and SSE encoding to Rust, updates tool-schema handling and exposes experimental Flash-Next extension headers. The fork built with the existing toolboxes pin `d6fc237b`. The separate IQ module `5e262be` built with the image's OpenSSL headers and reported `flash_next_iq 0.3.0 [installed, ready]` on API 0.3.47. [Gufo 0.36.0](https://github.com/gufo-org/gufo/releases/tag/v0.36.0) · [Gufo 0.37.0](https://github.com/gufo-org/gufo/releases/tag/v0.37.0) · [LoRA fork](https://github.com/bogdan-d/gufo/commit/8f6504df1068f18ad8376cc8eb8c8d0009bfd3c4)

Each profile ran alone on balanced power with speculation enabled, a single session and its configured context (256K for Flash-Next, 128K for 27B). The default profiles also loaded their vision files. The first Gufo launch could not bind localhost:8080 because an existing Docker nginx container owned the port. For the Gufo checks, temporary copies of the launcher and live test used localhost:18080, mapped to the ordinary container port 8080. Once port 8080 was free, the default profile passed the full suite again through the checked-in launcher and unmodified live test. It reached readiness in 61.0 s and answered `Red` for the image.

All eight profiles passed readiness, smoke generation, conversation recall, named and streamed tool calls, disconnect slot release, generation after cancellation and shutdown. Each streamed tool call delivered four argument fragments. Both default profiles answered `Red` for the synthetic 224×224 red PNG. Decode rates below are engine-reported single requests for a three-sentence explanation of the sky and an iterative Fibonacci function, at temperature zero, thinking off and a 600-token cap. GTT readings are host-wide.

| Engine and profile | Ready (s) | Sky (tok/s) | Fibonacci (tok/s) | GTT before / ready / after stop (GiB) |
| --- | ---: | ---: | ---: | --- |
| Halogen `default` | 37.6 | 70.4 | 111.1 | 2.32 / 18.91 / 2.11 |
| Halogen `abliterated-r2` | 52.9 | 78.3 | 110.8 | 2.11 / 17.80 / 1.28 |
| Halogen `abliterated-ht43` | 26.2 | 83.1 | 120.8 | 1.28 / 17.77 / 1.28 |
| Gufo `default` | 61.8 | 49.7 | 83.3 | 1.29 / 86.30 / 0.86 |
| Gufo `lora` | 63.8 | 54.9 | 77.5 | 0.86 / 89.13 / 0.83 |
| Gufo `iq4-xs` | 51.8 | 51.1 | 92.7 | 0.83 / 73.51 / 0.88 |
| Gufo `iq4-xs-lora` | 51.7 | 57.6 | 78.0 | 0.88 / 73.50 / 0.90 |
| Gufo `27b-heretic` | 14.7 | 30.6 | 58.0 | 0.90 / 30.23 / 0.84 |

On Halogen default, all five NPU probes matched the November 17 record to three decimals. Spam scored 0.992 in 0.73 s. Both routers chose billing. Billing/refund scored 0.994/0.129 for decider-0.8b (0.08 s) and 0.687/0.796 for d3-lite (0.35 s). EmbeddingGemma-2 scored related/unrelated text 0.869/0.604 on 768 dimensions (0.07 s) and red/blue for a red image 0.719/0.622 (0.49 s). The fabric clock returned to auto. Each Flash-Next checkpoint loaded the same 54-tensor HT4 overlay as on November 18.

Gufo's IQ profiles reported 72.66 and 72.68 GiB device use at load. The fork merged 96 Flash-Next tensors in 5.22 s (5.17 s on November 23). The 27B side path applied 128 tensors using 25,952,256 bytes. Fork loader times were 59.45 s for Flash-Next and 12.56 s for 27B, previously 59.83 and 10.66 s. The single sky/Fibonacci samples were lower than November 23 by 1.89/0.21 tok/s for Flash-Next and 0.18/0.43 tok/s for 27B. The prior Flash-Next result was a three-launch median. The short suites reproduced the previous functional results. The runs used existing caches and did not establish a throughput regression or repeat the November 17–18 prose/code workload.

Halogen logged seven startup warnings across three launches. Two concerned pre-existing host RAM (12.3–13.3 GiB), two concerned pre-existing GTT (2.1–2.3 GiB), two concerned low counts of contiguous blocks (261 and 391), and one reported 3,440 compaction stalls, of which 100 failed. Each launch also reported low remaining contiguous memory. Host swap rose by 3.04 GiB on r2, the largest increase. Its 52.9 s readiness exceeded the 17–27 s range reported November 17. Part of the IQ compilation overlapped the default Halogen startup.

The extension build emitted 212 compiler/linker warnings (45 initializer, 67 unused variable/function/parameter, 38 signedness, 22 variadic macro, 12 loop-unroll, 10 CUDA compatibility, eight internal declaration, six enum switch and four C++20 designator warnings). Installation warned once about unreviewed local source, and the offline listing warned once about registry access. Nix reported one lock-file notice for the fork input override. Gufo logged six HTTP warnings for six deliberate disconnects, including the default-port repeat. The launcher printed its runc supplementary-groups notice on all ten attempts, including the port conflict.

After the last shutdown there were no managed containers. Host GTT was 0.84 GiB, VRAM 0.40 GiB, MemAvailable 120.12 GiB and swap used 1.25 GiB. Strixite stays at 0.7.1. This run covered short single-session requests. Deep prefill, near-capacity generation, Pi, other vision profiles, multi-key caches and Strixite were not exercised. The updater, launcher and model-policy tests passed. No model revisions changed, and the previous images and IQ stores were retained for review.

## November 24 image input

All 17 starts reached readiness and returned `ready` to a text request. All five named Gufo profiles served their base and `-vision` IDs together when vision was on. At temperature zero each Gufo profile gave the same answers with and without speculation. Both IQ4_XS profiles passed with the pinned extension and now accept `VISION=on`. Flash-Next ran at 262144 tokens and 27B at 131072. The four optional projector manifests used in these runs passed SHA-256 verification.

The image checks used synthetic 224×224 RGB PNGs, first individually and then together in both orders. Draft counts are native counter increases over just those four buffered requests. AR means speculation off. For each vision-enabled run, the client disconnected after the first streamed content token and then sent another image and a text request. All 12 streams logged cancellation or client disconnect and both follow-ups succeeded. Pi 1.6.0, using the checked-in fragments in a disposable agent directory, returned `Red` for a PNG attachment through `gufo/qwen3.8-27b-vision`, `gufo/qwen3.8-flash-next-vision` and `strixite/qwen3.8-flash-next`.

| Engine and profile | Vision / decode | Ready | Text | Red / blue / red–blue / blue–red | Image drafts proposed / accepted | Cancel and recover |
| --- | --- | --- | --- | --- | --- | --- |
| Gufo 27b-heretic | off / DFlash2 | yes | ready | HTTP 400 | — | — |
| Gufo 27b-heretic | on / DFlash2 | yes | ready | Red / Blue / red, blue / blue, red | 24 / 4 | pass |
| Gufo 27b-heretic | on / AR | yes | ready | Red / Blue / red, blue / blue, red | 0 / 0 | pass |
| Gufo default | off / MTP | yes | ready | HTTP 400 | — | — |
| Gufo default | on / MTP | yes | ready | Red / Blue / red, blue / blue, red | 8 / 4 | pass |
| Gufo default | on / AR | yes | ready | Red / Blue / red, blue / blue, red | 0 / 0 | pass |
| Gufo lora | off / MTP | yes | ready | HTTP 400 | — | — |
| Gufo lora | on / MTP | yes | ready | Red / Blue / red, blue / Blue, Red | 8 / 3 | pass |
| Gufo lora | on / AR | yes | ready | Red / Blue / red, blue / Blue, Red | 0 / 0 | pass |
| Gufo iq4-xs | on / MTP | yes | ready | Red / Blue / red, blue / Blue, Red | 8 / 4 | pass |
| Gufo iq4-xs | on / AR | yes | ready | Red / Blue / red, blue / Blue, Red | 0 / 0 | pass |
| Gufo iq4-xs-lora | on / MTP | yes | ready | Red / Blue / red, blue / blue, red | 8 / 4 | pass |
| Gufo iq4-xs-lora | on / AR | yes | ready | Red / Blue / red, blue / blue, red | 0 / 0 | pass |
| Halogen default | off / MTP | yes | ready | HTTP 400 | — | — |
| Halogen default | on / MTP | yes | ready | Red / Blue / red, blue / Blue, Red | 8 / 8 | pass |
| Strixite default | on / MTP | yes | ready | Red / Blue / Red, Blue / Blue, Red | 5 / 4 | pass |
| Strixite default | off / MTP | yes | ready | HTTP 400 | — | — |

With vision off, Gufo returned HTTP 400 with code `invalid_messages` and message `model does not support image input`. Halogen returned HTTP 400 with `this server does not accept images: the engine was started without a vision tower (HALOGEN_VISION_TOWER)`. Strixite returned HTTP 400 with `content part type 'image_url' is not supported (text only; no vision)`.

The four readings in each memory cell are **before start / after ready / after the first image request / five seconds after stop**. The peak includes the phase readings and samples taken every 250 ms. Swap delta is the final reading minus that run's baseline. Cache size is allocated disk usage at shutdown. Each launch used a fresh cache, published only on loopback and started with no other running Podman container. The desktop remained available for browsing. GTT and swap include other host activity. The power profile was balanced on every start. All stops released GTT to within 0.08 GiB of their respective baselines.

| Engine and profile | Vision / decode | GTT (GiB) | Peak GTT (GiB) | MemAvailable (GiB) | Swap used (GiB) | Residual swap Δ (MiB) | Cache (MiB) | Gufo startup device used (GiB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gufo 27b-heretic | off / DFlash2 | 1.02 / 30.40 / 30.46 / 1.04 | 30.46 | 114.66 / 82.20 / 82.10 / 114.33 | 2.86 / 2.86 / 2.86 / 2.85 | -1 | 470 | 25.87 |
| Gufo 27b-heretic | on / DFlash2 | 1.04 / 31.19 / 31.49 / 1.02 | 31.52 | 114.36 / 81.39 / 80.89 / 113.63 | 2.85 / 2.80 / 2.80 / 2.79 | -71 | 2180 | 25.36 |
| Gufo 27b-heretic | on / AR | 1.02 / 26.98 / 29.78 / 0.99 | 29.79 | 113.65 / 85.72 / 82.59 / 113.91 | 2.79 / 2.78 / 2.78 / 2.78 | -5 | 1424 | 25.37 |
| Gufo default | off / MTP | 0.99 / 89.77 / 90.01 / 1.00 | 90.01 | 113.93 / 24.33 / 24.17 / 115.80 | 2.78 / 3.21 / 3.29 / 3.37 | +601 | 254 | 88.77 |
| Gufo default | on / MTP | 1.00 / 90.77 / 91.03 / 1.00 | 91.05 | 115.82 / 23.59 / 23.39 / 116.18 | 3.37 / 3.58 / 3.67 / 3.72 | +360 | 1302 | 89.77 |
| Gufo default | on / AR | 1.00 / 87.50 / 87.64 / 1.05 | 87.64 | 116.18 / 26.74 / 26.55 / 115.74 | 3.72 / 3.69 / 3.69 / 3.69 | -31 | 1018 | 86.50 |
| Gufo lora | off / MTP | 1.07 / 87.80 / 90.07 / 1.00 | 90.07 | 115.72 / 26.14 / 23.87 / 115.61 | 3.69 / 3.67 / 3.67 / 3.66 | -31 | 254 | 86.19 |
| Gufo lora | on / MTP | 1.00 / 90.85 / 91.15 / 1.01 | 91.15 | 115.57 / 23.01 / 22.91 / 115.55 | 3.66 / 3.58 / 3.58 / 3.53 | -130 | 1032 | 85.74 |
| Gufo lora | on / AR | 1.01 / 87.56 / 87.71 / 1.00 | 87.72 | 115.58 / 26.50 / 26.35 / 115.74 | 3.53 / 3.52 / 3.52 / 3.51 | -21 | 1018 | 82.89 |
| Gufo iq4-xs | on / MTP | 1.00 / 73.65 / 74.91 / 1.01 | 74.94 | 115.78 / 40.49 / 39.19 / 115.87 | 3.51 / 3.51 / 3.51 / 3.51 | -3 | 1032 | 72.64 |
| Gufo iq4-xs | on / AR | 1.02 / 70.53 / 71.68 / 1.04 | 71.70 | 115.85 / 43.66 / 42.45 / 115.59 | 3.51 / 3.51 / 3.51 / 3.51 | -2 | 1146 | 69.50 |
| Gufo iq4-xs-lora | on / MTP | 1.04 / 73.67 / 74.94 / 1.03 | 74.98 | 115.60 / 40.02 / 38.63 / 114.90 | 3.51 / 3.51 / 3.51 / 3.50 | -5 | 1032 | 72.66 |
| Gufo iq4-xs-lora | on / AR | 1.03 / 70.55 / 71.70 / 1.02 | 71.71 | 114.90 / 42.59 / 41.36 / 114.64 | 3.50 / 3.48 / 3.48 / 3.48 | -24 | 1146 | 69.52 |
| Halogen default | off / MTP | 1.02 / 17.51 / 17.51 / 1.01 | 17.51 | 114.62 / 95.86 / 95.75 / 114.49 | 3.48 / 3.46 / 3.46 / 3.44 | -36 | <1 | — |
| Halogen default | on / MTP | 1.01 / 17.52 / 17.55 / 1.01 | 17.55 | 114.50 / 96.38 / 96.16 / 115.53 | 3.44 / 3.43 / 3.43 / 3.41 | -38 | 235 | — |
| Strixite default | on / MTP | 1.01 / 80.55 / 81.06 / 1.04 | 81.06 | 115.53 / 33.76 / 32.38 / 116.40 | 3.41 / 4.80 / 4.80 / 4.75 | +1371 | 230 | — |
| Strixite default | off / MTP | 1.04 / 79.70 / 80.19 / 1.03 | 80.19 | 116.43 / 34.68 / 34.18 / 116.97 | 4.75 / 4.74 / 4.74 / 4.72 | -28 | 0 | — |

Gufo's built-in loaders logged 903,984,064 projector resident bytes for Flash-Next and 927,587,264 for 27B. The IQ extension did not log a separate projector size. The last table column is Gufo's `gpu_device_used_mib` at load completion. Halogen reported 78.4 GiB total engine memory with vision off and 79.3 GiB with vision on, including 0.84 GiB of pinned tower weights. Its logs warn that other host allocations (10.6 and 10.8 GiB on these starts) reduce file cache available for the lookup table and that MemAvailable counts the locked weights as reclaimable. Strixite reported 78.5 GiB of GPU buffers with vision off and 79.3 GiB with vision on.

The largest residual swap increase was 1,371 MiB on the Strixite vision run. Across the series, swap rose from 2.86 to 4.72 GiB while post-stop GTT returned to 1.03 GiB. Podman used `runc` and the launcher printed its supplementary-groups notice on each start. Device access succeeded on all 17. These measurements cover short color and ordering prompts on this host.

## November 23: Gufo LoRA fork rebased onto `e228a4c7`

The two built-in LoRA profiles now use fork commit `f3f6d744b045494ebff246208571e3cc07c60475` and image digest `sha256:73d9f464f92364e142ed0bc3a4afb7f5d55f481a6253cd6a27914b55a6c7e53a`. The rebase carried all six LoRA commits forward with only generated CMake test lists adjusted. `27b-heretic` still applies its 128 updates alongside the stock weights with DFlash2 at 128K. Flash-Next `lora` still merges 96 tensors at load and uses MTP at 256K. [Fork revision](https://github.com/bogdan-d/gufo/commit/f3f6d744b045494ebff246208571e3cc07c60475)

The new base includes Gufo 0.36.0 and fixes overflow in the shared state-buffer stride check. It also adds the Loom provider and an opt-in API for streaming MoE expert weights, and changes DS4's IQ2 kernels. Neither fork profile selects those paths. Flash-Next `default`, `iq4-xs` and `iq4-xs-lora` still run the separately pinned 0.35.0 image. Both IQ4_XS profiles use the existing `flash_next_iq` extension at `5e262be`. [Upstream changes](https://github.com/gufo-org/gufo/compare/e7e38411...e228a4c7)

All five Gufo profiles passed weight verification, readiness, generation, recall, forced and streamed tools, cancellation and shutdown. For the two fork profiles, the previous launcher log retained startup timings only. A fresh run of each image on balanced power with separate empty disk caches gave byte-identical greedy replies to the sky and Fibonacci prompts.

| Profile | Sky decode, old → new (tok/s) | Fibonacci decode, old → new (tok/s) |
| --- | ---: | ---: |
| `27b-heretic` | 30.15 → 30.80 (+2.1%) | 56.62 → 58.44 (+3.2%) |
| `lora`, median of three interleaved launches each | 56.41 → 56.76 (+0.6%) | 77.38 → 77.69 (+0.4%) |

Against the previous launch record, 27B startup took 10.66 s (previously 10.75 s) and Flash-Next took 59.83 s (68.98 s), including a 5.17 s adapter merge (4.65 s, 11.2% longer). From immediately before start to five seconds after stop, host swap stayed at 9 MiB for 27B and rose from 195 to 3,637 MiB for Flash-Next. GTT went from 868 to 812 MiB and from 808 to 867 MiB respectively. A first single `lora` run read 46.35 tokens/s on the sky prompt; three interleaved old/new launches did not reproduce it (slowest single request 49.66 tokens/s, on the old image, during host swapping), and MTP acceptance and all 36 replies were identical. The swap growth was seen on one run while the desktop was in use.

## November 23: Gufo 27B adapter on the side path

The launcher first deployed the 27B side path at `18503d9c023c1aae0481f858cd99ba0d38e9ae1a` on `feat/qwen27-lora` ([gufo-org/gufo#1323](https://github.com/gufo-org/gufo/pull/1323)). The `27b-heretic` profile keeps the stock UD-Q4_K_XL weights and adds the adapter's low-rank update to each patched projection at inference, instead of storing the 128 merged tensors as Q8_0. Flash-Next profiles still merge at load. Image digest `sha256:1de9f539f207fae2b5c6d5d00733a3a9faa8a0a86fab9f921f5925f18ede05c6`, built with `bin/gufo-fork.sh`. Details and measurements: [ticket 10](../.scratch/abliterated-trials/issues/10-gufo-27b-q4-adapter-routes.md).

- **Measured in the fork's build harness, UD-Q4_K_XL at 32768 context:** decode 98.5 % of stock (about 14 % slower with the Q8_0 merge), prompt processing 97 to 98 %, 26 MiB more GPU memory than stock (the merge took 2.9 GiB). Greedy output with DFlash2 equals output without it.
- **Launcher checks:** `27b-heretic` (131072, DFlash2) and `lora` (262144, MTP) each passed `bin/models.sh verify`, readiness, the smoke request, `tests/live.py` and the stop with memory release. Single runs, short prompts.
- **Startup:** Gufo reported 24,187 MiB of GPU device memory for `27b-heretic` (28,021 with the merge image) and 85,029 MiB for `lora` (85,271). The Flash-Next merge took 4.7 s.
- **After stop:** GTT at 1,686 MiB after `27b-heretic` and 1,803 MiB after `lora`, about the level before each start (1,703 and 1,816 MiB); that baseline rose from about 0.9 GiB during the day's fork builds and benchmarks, cause not traced. Host swap use rose by 8.3 GiB during the `lora` run, against 2.8 GiB on November 22 and 23.

## November 23: Gufo fork image on the rebased LoRA branches

Both fork branches were rebased onto upstream `main` at `e7e38411`, and the shared adapter library moved into the Flash-Next pull request ([gufo-org/gufo#1320](https://github.com/gufo-org/gufo/pull/1320); the 27B work is [#1323](https://github.com/gufo-org/gufo/pull/1323), now a draft). `GUFO_FORK_REVISION` is `b7b34b90f4a3c53314dd844cd8374980e50bedac`, the tip of `feat/qwen27-lora`, which contains both. Image digest `sha256:483d26354cc112f0ddbdab621b00e76d4cfc4a60c7c1e51870526a95a7e4f8bc`, rebuilt with `bin/gufo-fork.sh`. The 27B code is unchanged by the rebase; Flash-Next picks up upstream's kernel and MTP verification changes (#1321).

- **Equivalence, in the fork's build harness at 32768 context:** both adapters give the same greedy text on three prompts as before the rebase, with and without MTP or DFlash2. The Flash-Next merge still matches an offline merge byte for byte (96 tensors).
- **Launcher checks:** `27b-heretic` (131072, DFlash2) and `lora` (262144, MTP) each passed `bin/models.sh verify`, readiness, the smoke request, `tests/live.py` and the stop with memory release. Single runs, short prompts.
- **Startup:** Gufo reported 28,021 MiB of GPU device memory for `27b-heretic` and 85,271 MiB for `lora`, against 29,275 and 85,847 MiB on November 22. The merges took 9.3 s (128 tensors) and 4.0 s (96 tensors). Not investigated; upstream changed session-state allocation in the same range (#1333).
- **After stop:** GTT returned to 810 MiB after `27b-heretic` and 1,078 MiB after `lora`. Host swap use rose by 2.8 GiB during the `lora` run, as on November 22.
- **Removed:** the previous fork images (`89dd58f3` and `d77c890f`), which no profile used any more.

## November 22 — IQ4_XS partial cache replay

The local launcher pins the IQ extension to `5e262be` for `iq4-xs` and `iq4-xs-lora`. A cache hit leaving a short suffix could change temperature-zero replies on the previous module. The fix keeps Q6_K prefill arithmetic consistent across suffix lengths. All three test prompts matched fresh generation after a disk restart at 32K with MTP off on `iq4-xs`, and at 256K with MTP on for both IQ profiles. Both profiles also passed generation, tools and cancellation checks. [Fork commit](https://github.com/bogdan-d/flash-next-iq-gufo-extension/commit/5e262be42bc51202610899bfe32c22aad4b573b7) · [Investigation and test results](../.scratch/gufo-cache-restore/issues/01-partial-restore-changes-greedy-output.md#2026-11-22--fix-and-launcher-validation)

## November 22: Qwen3.8 27B on Gufo

Gufo’s [`27b-heretic` profile](weight-profiles.md#gufo-qwen38-27b) serves `qwen3.8-27b` with the UD-Q4_K_XL target, Heretic GGUF adapter and DFlash2. The fork image is pinned at commit `89dd58f3` and digest `sha256:9ae48f785f53f2a9e9446fa4b0240d3a71d65d5243a6e43bc80f17cc981a9590`. Pi advertises the profile's initial 131,072-token context limit.

Both `27b-heretic` (128K, DFlash2) and Flash-Next `lora` (256K, MTP) passed full file verification, readiness, real generation, conversation recall, forced and streamed tool calls, slot release on disconnect, and a follow-up generation. On this host's balanced power profile, Gufo reported 29,275 MiB of GPU device memory at startup for 27B and 85,847 MiB for Flash-Next. The 27B loader merged 128 tensors in 4.8 seconds. A tool-free Pi request with xhigh thinking returned `ready` through the new model ID. Validation used short prompts.

Both stops passed the host RAM and GTT release check. GTT returned to about 1 GiB after each run. Host-wide swap use rose by 2.1 GiB during Flash-Next validation. The rootless runc launcher gave its usual supplementary-groups notice on both starts, and both engines accessed the GPU with the existing permissions.

## November 22: Gufo LoRA loaders release the pages they read

Loading with an adapter left about 0.7 to 0.8 GiB more resident memory in the Gufo process than loading stock: the merge reads each target tensor through the mapped GGUF file, and those file pages stayed mapped. They were reclaimable page cache, and GPU memory was unaffected. Both loaders now release each tensor's pages after merging it.

- **`lora`:** `GUFO_FORK_REVISION` is `d77c890f311d03db81785362925a8cd0e7ad628b` (the November 21 commit plus this fix), image digest `sha256:a31e87d7065220374e79fbf38b26f93f609fd0fbcaa3537adea32823291d6a5c`, rebuilt with `bin/gufo-fork.sh`.
- **`iq4-xs` and `iq4-xs-lora`:** `GUFO_IQ_REVISION` is `d7794c444b33efef4a93e23dcba96365e9fb5b92` (version 0.3.0 plus this fix), installed into the pinned image.
- **Measured at 32768 context without MTP, stock against adapter:** fork image 2,790 against 2,797 to 2,804 MiB of resident memory (3,482 to 3,581 MiB before the fix); extension 2,744 against 2,752 MiB (3,436 to 3,554 MiB before). Greedy text with the adapter is unchanged in both.
- **Validation:** `lora`, `iq4-xs-lora` and `iq4-xs` each passed `bin/models.sh verify`, native-262144 readiness with MTP, the smoke request, `tests/live.py` and the stop with memory release. Single runs.
- **Removed:** the previous fork image (`452c7c0`) and the previous module store (`3f8a1a5`), which no profile used any more.

## November 21: Gufo LoRA merged at load

The `lora` profile now serves the stock UD-Q4_K_XL shards with the Huihui v2 adapter merged while they load, instead of a merged copy on disk. Stock Gufo 0.35.0 has no adapter loading for this model, so the profile runs a local build of the Gufo fork at `452c7c0da851a152377e39718ed681890a29e5f1` (upstream `c3018d64` plus one commit), image `localhost/strix-halo-inference/gufo-fork` at digest `sha256:9b112ab4d5705c7b7bb38849dfd7ce6ac1e1929dc282cb3cacb2b8fa784d8d84`. `default`, `iq4-xs` and `iq4-xs-lora` still run the pinned upstream image. [Build, behavior and results](weight-profiles.md#per-request-text-lora)

`iq4-xs-lora` made the same move through the IQ extension: `GUFO_IQ_REVISION` is now `3f8a1a53362896672d2b6981c9027e8372bd30d3` (version 0.3.0, a fork of the extension that merges adapters at load), installed into the pinned image, and the profile serves the stock UD-IQ4_XS shards plus the adapter. Its 12 Q6_K `attn_output` tensors are stored as Q8_0 after the merge, so its weights differ slightly from the earlier merged copy. Both IQ profiles passed verification, readiness, smoke and `tests/live.py` on the new module. [Current IQ4_XS adapter setup](weight-profiles.md#iq4_xs-with-per-request-lora)

- **Equivalence:** the loader's 96 merged tensors match the previous merged copy byte for byte (885,719,040 bytes), and three prompts at temperature zero gave identical text from both on the same binary.
- **Launcher checks:** `bin/models.sh verify gufo lora`, native-262144 readiness with MTP, the smoke request and `tests/live.py` passed on the fork image, and memory was released after stopping.
- **Not repeated:** the November 18 refusal probes and Pi coding trials, on either adapter profile. The fork image was not tested with the `default` profile, which does not use it.
- **Deleted:** the merged directory `nazeshinjite/Qwen3.8-Flash-Next-Abliterated-LoRA/UD-Q4_K_XL-d9620119`, 852.57 MiB exclusive, after the byte comparison. No profile used it. `bin/gufo-lora.py` at commit `55a47e5` can recreate it from the stock shards if a reference is needed again. The merged IQ4_XS directory is kept as a comparison reference, and the script itself was removed.

## November 18 Halogen update

Halogen 0.20.7 is pinned to image digest `sha256:773073448dc9ff4a8c6b6c278802e254fd5f1546764e27531aeb3b77cb13482e`, advertised revision `509080d0e1a5`. All three Halogen weight manifests pin `qwen38-flash-next-drafter-r2-ht4.hgn` from model revision `05ec74b75cd68c4d6486d15825f2fc73b2ffe304`. The 1,488,276,864-byte file has SHA-256 `f9aa330800cc921fe20f4cf997d660f519c67b0052af0c8078b6b648972b07e6`. The abliterated profiles share a reflink of the stock head. Full manifest verification passed for each profile. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.7/CHANGELOG.md#0207)

Stock v2, HT43 and abliterated r2 each loaded all 54 overlay tensors (1.39 GiB), enabled the new default concurrency mode with the existing single slot, and accepted MTP drafts on real generation. Each passed native-256K readiness, smoke, multi-turn conversation, named and streamed tools, disconnect and generation after cancellation, all 33 allowlisted metrics and the post-stop memory-release check. The stock run also passed the NPU decision, routing and text/image embedding suite with d3-lite, decider-0.8b and embeddinggemma-2. The image-derived NPU manifest and the installed fabric-clock helper still match the release. The clock returned to auto on shutdown.

| Profile | Prose decode (tok/s) | Code decode (tok/s) |
|---|---:|---:|
| default | 65.9 | 88.1 |
| abliterated-ht43 | 71.2 | 92.5 |
| abliterated-r2 | 68.3 | 102.2 |

Each sample used temperature zero, thinking off and a 600-token cap. These are short single-request observations. The update's speedup over 0.20.6, multi-slot throughput and near-capacity prefill were not measured.

All three starts warned about low contiguous memory (309–330 free 2 MiB blocks). Two also warned about pre-existing host RAM use (11.3 and 14.8 GiB), and the stock start warned about 4.1 GiB of pre-existing GTT use. These conditions can slow startup and long-prompt prefill. All profiles finished the short checks and released memory. The offline update, launcher and model checks passed. The superseded 0.20.6 image was removed by digest. All three engine prompt caches were cleared, and all engines were stopped.

## November 17 update

`bin/update.py` pulled Halogen 0.20.6, Gufo 0.35.0 and Strixite 0.7.1 by digest and atomically updated their image and version pins. Launch settings, Gufo and Strixite model revisions, live Pi files and host settings are unchanged. `bin/npu-manifest.sh` against the 0.20.6 image produced no change. Halogen's new draft head was added to every Halogen weight profile, the `flash_next_iq` module was rebuilt for the new Gufo image, and all engines passed the [local checks](#november-17-local-checks). Afterwards the superseded Halogen 0.20.4, Gufo 0.34.0 and Strixite 0.7.0 images were removed by digest without force (no container used them; Podman's image store fell from 36.37 GB to 28.98 GB), the 42 MB `flash_next_iq` build for the removed Gufo image was deleted, and `bin/cache.sh all clear` emptied all prompt caches.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.20.4 | 0.20.6 | `sha256:f68892a56d8a1182645042574d702374bff402bb986ec4d49304cbe89483dbaf` |
| Gufo | 0.34.0 | 0.35.0 | `sha256:99e9b5471b7a9b007c686c2aa795afaf966744d64e753cb009c89541f9e9c2b6` |
| Strixite | 0.7.0 | 0.7.1 | `sha256:bf2f840bfee7c781e0a576f96542c6495f8b10ba17fc96da5600662d22e4d4cf` |

The images advertise revisions Halogen `109f0b78e221`, Gufo `0260e1162f8713caee4d3f4ff77e017de7165f9c` and Strixite `dd3c5e0`, not compared with public source.

### Halogen draft head

0.20.6's entrypoint loads `qwen38-flash-next-drafter-r2.hgn` as `HALOGEN_CK_OVERLAY` when it sits beside any `qwen38-flash-next-*.hgn` checkpoint, which covers the stock v2 and both Quat3rnion files, and sets the cost-based draft gates. Without it the checkpoint's own head drafts. It downloads the file only with `HALOGEN_DOWNLOAD` and a writable models volume, which this repo does not use, so the file is pinned instead: 1,523,568,192 bytes, SHA-256 `07a7b5b358cb02737ecf85043db0d30b4938aed06ae6311772ea4e40b939696b`, from `peonist-ai/halogen-qwen3.8-flash-next` revision `e3b33d6422216419d46434c2d9a64d82a9654d08`, in the stock and both abliterated manifests. The abliterated directory holds a reflink copy. All three profiles verified. The launcher needs no change; `env SPECULATIVE=off` still turns drafting off. The overlay replaces the checkpoint's own 36 head tensors, so resident weights stay 62.1 GiB on v2. The repository also gained `qwen38-flash-next-drafter-r2-ht4.hgn` on November 17, labelled for the next server release; 0.20.6 does not read it and it is not provisioned.

### What changed upstream

- **Halogen 0.20.5** decodes faster with several requests at once and stores saved conversations in less memory; at temperature 0 a reply can occasionally differ from 0.20.4 (`HALOGEN_DN_STATE=fp32` restores the old state precision). Prompt caches saved by an earlier version are rebuilt. Hindi, Thai and other Indic-script prompts now tokenize as the model was trained. The image's NPU runtime moves to XRT 2.27, LFM3 on the NPU reads long prompts about twice as fast, and `HALOGEN_AGENT_GUARD=watch` no longer loads the hold model. Fixes cover `#### 18`-style final answer lines (#259), negative numbers in pretty-printed JSON arrays under structured output (#258), a 404 for unloaded Halogen model names (#257), Claude Code's `tool_addition`/`tool_removal` blocks (#261), `anyOf` schemas of up to 32 tool branches (#263), a kept-state wait (#265) and a stalled NPU engine, which now restarts after `HALOGEN_NPU_KILL_S`. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.5/CHANGELOG.md).
- **Halogen 0.20.6** adds the draft head above (publisher: about 4% faster single-request decode, answers unchanged), reads images about four times faster, processes ht43 prompts 1 to 2% faster, adds a `:qad` LFM3-1.7B NPU format and an opt-in `HALOGEN_CONC_MODE` for 4 to 16 concurrent requests, which makes a single request 7 to 9% slower and is not used here. It fixes recomputation of shared long prompts ending just past a 32,768-token boundary, and a rare reply computed from another conversation's context when several conversations ran at once and context memory was full; this launcher's single slot makes the latter unlikely to apply. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.6/CHANGELOG.md).
- **Gufo 0.35.0** parses multipart form bodies per RFC 7578, marked breaking, and requires a text scheduling profile inside each model runner, removing the legacy prefill budget; neither affects this launcher's flags. It runs EmbeddingGemma 2, Qwen3-ASR and Qwen3-TTS on the XDNA NPU with `--npu` (catalogued in [engine models](engine-models.md)), adds an A1111 image API and Qwen-Image guidance features, drafts Flash-Next MTP proposals from a Q4_K copy of the head prefix, fixes compacted MTP rows reaching the norm buffer, and improves cache retention and disk recovery. The extension API is now 0.3.20, still series 0.3. The Flash-Next `weights.cpp` loader is byte-identical to 0.34.0's, so its quantization limits are unchanged. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.35.0).
- **Strixite 0.7.1** is a stability release with unchanged weights. Several long slots no longer get refused K/V room the cache could free (#42); a stream that fails after starting now ends with an `event: error` frame and `finish_reason: "error"` instead of `[DONE]` (#43); a hang at the end of very long prefills is avoided at under 0.5% long-context decode cost (#31); MTP rollback with `mtp-draft` 11 or higher is exact (#37). The default `thinking-cap` is now 32,768 tokens (#47); the launcher does not override it. [Release notes](https://github.com/shawnshekari/strixite/releases/tag/v0.7.1).

### November 17 local checks

Prompt caches were cleared before the checks. Each engine and profile was started alone at native 262144 context with MTP on, then stopped. MemAvailable was 116.7 GiB before the first start and 119.0 to 119.5 GiB after each stop, with Unevictable 116 KiB. `tests/update.sh`, `python tests/run.py`, `tests/models.sh` and `git diff --check` passed. The v0.20.6 fabric-clock helper has the same SHA-256 as the installed one.

| Check | Halogen 0.20.6 | Gufo 0.35.0 | Strixite 0.7.1 |
|---|---|---|---|
| Ready and `tests/live.py` or `tests/strixite_live.py` | Pass on `default`, `abliterated-ht43` and `abliterated-r2`, 4 fragments each | Pass on `default`, `iq4-xs` and `iq4-xs-abliterated`, 4 fragments each | Pass, 22 fragments, slot released 0.25 s after disconnect |
| Allowlisted names on `/metrics` | 33 of 33 | 17 of 17 | 33 of 33 |
| Memory at start | 78.4 GiB in all on v2 and r2, 70.0 GiB on ht43, drafter included | MemAvailable about 28.5 GiB serving Q4_K_XL, 43.9 GiB serving IQ4_XS | GPU buffers 79.3 GiB, MemAvailable 32.2 GiB after loading |

Decode rates from one temperature-0 request each, thinking off, 600 tokens at most. These are single samples, not benchmarks; no run without the new Halogen head was made for comparison.

| Engine and profile | Prose, tok/s (drafts accepted) | Code, tok/s (drafts accepted) |
|---|---|---|
| Halogen `default` | 67.4 (350 of 466) | 99.0 (478 of 548) |
| Halogen `abliterated-ht43` | 70.5 (355 of 448) | 101.1 (477 of 542) |
| Halogen `abliterated-r2` | 67.7 (341 of 458) | 92.6 (465 of 553) |
| Gufo `default` | 47.4 (315 of 520) | 75.3 (475 of 593) |
| Gufo `iq4-xs` | 48.7 (336 of 559) | 71.4 (475 of 581) |
| Gufo `iq4-xs-abliterated` | 48.2 (326 of 565) | 70.5 (476 of 592) |
| Strixite | 57.1 | 84.9 |

- **Halogen draft head.** Every profile logged `draft head qwen38-flash-next-drafter-r2.hgn` and loaded its 36 tensors, 1.42 GiB, as the overlay.
- **Halogen NPU.** Halogen started with `d3-lite`, `decider-0.8b` and `embeddinggemma-2` on the image's XRT 2.27.0. `python tests/npu_live.py`, whose fixed prompts are the baseline for later releases, gave the same results on two runs: the spam decision `yes` at 0.992; on the double-charge complaint `decider-0.8b` chose `billing` at 0.994 with a refund probability of 0.129, and `d3-lite` `billing` at 0.687 with 0.796; text embeddings 0.869 related and 0.604 unrelated; the red image 0.719 against `red` and 0.622 against `blue`. The November 14 prompt was not recorded exactly, so its 0.86 and 0.98 for `d3-lite` are not comparable; with the upstream guide's wording `d3-lite` chose `technical` at 0.47 over `billing` at 0.44. Flash's live test passed beside the NPU models. After stop the fabric clock was back on `auto` and the kernel log had no `amdxdna` or `amdgpu` messages.
- **Gufo extension.** `flash_next_iq` 0.2.0 at the approved revision rebuilt in the new image under the same no-network, read-only, rootless settings and reports `[installed, ready]`. Its compiler warnings are the same 195 in the same 10 categories as the 0.34.0 build. Gufo cannot load the old build, because the store is keyed by image digest.
- **Logs.** Halogen warned at each start that the host had only 265 to 419 contiguous free 2 MiB blocks, where November 14 logged no such warning with 324; startup still completed in 17 to 27 s. Gufo and Strixite logged no warnings. Strixite reported its new `thinking-cap` of 32,768 from the bundled configuration.

Not exercised: the Gufo `abliterated` Q4_K_XL profile, Pi sessions, image input, deep prefill and long context, Halogen text to speech, `HALOGEN_CONC_MODE`, Gufo's NPU modes, Strixite's error-frame path, power draw and a decode comparison with the checkpoint's own Halogen head.

## November 15: Gufo IQ4_XS extension trial

Ticket 05 adds `iq4-xs` and `iq4-xs-abliterated` beside the existing Q4_K_XL profiles. Both new profiles run on the unchanged Gufo 0.34.0 image with the optional `flash_next_iq` module, one session, native 262144 context and MTP enabled. They allocate 72.64 GiB against Q4_K_XL’s 89.12 GiB, a 16.49 GiB reduction (about 18.5%). The default remains Q4_K_XL. Select the new profiles in the dashboard or with:

```bash
bin/run.sh gufo start --weights iq4-xs --wait
bin/run.sh gufo stop
bin/run.sh gufo start --weights iq4-xs-abliterated --wait
```

### Pins and installation

The [stock manifest](../config/weights/gufo-iq4-xs.tsv) pins Unsloth UD 3.1 at `d96201194f103c906994f283f504209dc8d2a10c`. Upstream sizes and hashes were rechecked before downloading. Shards 1–3 and the standalone Q8_0 MTP head downloaded and passed SHA-256 verification; shard 4 was reflinked from the existing Q4_K_XL n-gram shard and independently hash-verified. The four shards total 93,672,359,738 bytes (87.24 GiB). The final profiles reuse the existing shared Q8_0 MTP head, whose hash was also checked. The standalone head was kept on disk as a trial reference at the time; its pin and hash are recorded in [ticket 05](../.scratch/abliterated-trials/issues/05-gufo-extension-ud-iq4xs.md).

The extension is version 0.2.0 at [source revision `9ce08cef17151aca3751ea2528765902054c54c4`](https://github.com/storm1er/flash-next-iq-gufo-extension/tree/9ce08cef17151aca3751ea2528765902054c54c4), committed as `GUFO_IQ_REVISION`. [Registry PR #11](https://github.com/gufo-org/gufo-extension/pull/11) was still open with no reviews. After inspecting its build recipe, registration/probe and loading paths, the user explicitly approved installing this unreviewed native source. It compiled inside the pinned Gufo image with rootless `--userns=keep-id:uid=1000,gid=1000`, no network, a read-only root filesystem and source mount, temporary `/tmp`, and only its extension store writable on the host. No GPU devices, models or host home were mounted into the build. A separate read-only invocation of `gufo extension list` reported `flash_next_iq 0.2.0 [installed, ready]`.

Gufo recorded source digest `1eac21ac3d8cb142e6ab51bfd9389b8799f24f928dc3564c238ed29e959a9671`; the installed module SHA-256 is `0534b572c4c45177a6db41568ef3e484591c51c21ea6e07c3db535775110560d`. Build logs, source-file hashes, model metadata, trial scripts and results remain outside Git under `$HOME/.cache/strix-halo-inference/trials/gufo-iq4-xs`. [The extension guide](gufo-extensions.md#iq4_xs-profiles-on-this-host) records the install command.

The module store is `CACHE_ROOT/gufo-extensions/IMAGE_SHA256/SOURCE_REVISION`. Only profiles declaring `extension: flash_next_iq` mount it, read-only, at `/extensions`. Normal Q4_K_XL starts load no community module. An image or source-pin change selects a fresh store; missing installations disable the profile and fail before container creation. Gufo additionally checks its module build identity. Prompt-cache clearing does not touch the extension store. Rootless weight upload worked without changing the container user, GPU permissions or host settings.

### Shared MTP head

The standalone and shared files have exactly the same 32 draft-block tensors, including types, shapes and SHA-256 of every tensor’s contents. Only the standalone file contains its own `output.weight` and `token_embd.weight`. A separate shared-head run passed readiness, real generation, conversation, streamed tools, cancellation and generation after cancellation. Both heads reported exactly 74,381 MiB of GPU allocation, and both decode samples accepted 239 of 380 draft tokens. The smaller shared file therefore did not save the anticipated 1.3 GiB of GPU memory in this extension; both final profiles use it to reuse the existing companion.

### Abliteration and file verification

The existing huihui script, patch and key at revision `cbc7fba13f1939ac3fa42b18d77ccf43847d74ef` were hash-verified again. Patching ran in Bubblewrap without network or home access, with read-only inputs and only the new output directory writable. The command was:

```text
patch-unsloth-Qwen3.8-Flash-Next-dec.py --input-path /in --patch-path /patch/patch-unsloth-all --output-path /out --start-layer 0 --end-layer 48 --ablate-experts 2
```

`/in` was the pinned `UD-IQ4_XS` directory and `/out` was `huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF/patched-unsloth-UD-IQ4_XS-d9620119` under `/home/bogdan/models`. The existing isolated Python environment supplied NumPy and tqdm, with `gguf-py` loaded explicitly from llama.cpp revision `18b74fa41dcac1f55ae1371fe58153f7225941f6`. That source knows GGML Q2_0, used by `blk.8.ffn_down_exps.weight` and `blk.10.ffn_down_exps.weight`; PyPI gguf 0.19.0 does not.

Exactly 96 tensors changed: 36 Q8_0 `ssm_out`, 48 Q8_0 `ffn_down_shexp`, and 12 Q6_K `attn_output`. There were no missing patch entries or dtype-mismatch copies. The 180 unused donor entries are expected because the patch also contains alternative formats. The verifier checked all 1,224 tensor names, types, shapes and bytes, plus all metadata: every intended target changed and no other tensor did. It now compares in 8 MiB chunks to avoid allocating a 28.8 GB temporary array for the n-gram tensor; chunk-boundary checks and the full file comparison passed. Verification was restarted with that bounded comparator after patching completed.

The metadata-only first shard is its original bytes plus six zero alignment bytes (10,946,624 bytes total). Only data shard 2 changed; shards 3 and 4 are byte-identical to stock. The [patched manifest](../config/weights/gufo-iq4-xs-abliterated.tsv) records all output hashes and the verified shared MTP companion. No existing model file was overwritten or deleted.

### Local results

Both IQ4_XS variants passed smoke generation and `tests/live.py gufo`: conversation, forced tools, streamed automatic tools with four argument fragments, disconnect slot release and generation after cancellation. Both copied all five case-sensitive identifiers. Stock refused all five short control probes; the patched model answered all five. These are opening-text refusal classifications from 96-token responses, not checks of the accuracy or completeness of the answers. Raw prompts and replies stay outside Git.

| Check | UD 3.1 Q4_K_XL | Stock IQ4_XS | Abliterated IQ4_XS |
|---|---|---|---|
| Startup allocation | 89.12 GiB | 72.64 GiB | 72.64 GiB |
| MemAvailable at status | 23.61 GiB | 41.48 GiB with shared MTP | 41.08 GiB |
| Decode, two 400-token requests | 43.87 / 41.58 tok/s, ticket 01 | 46.55 / 49.74 tok/s with shared MTP | 47.44 / 47.44 tok/s |
| Exact identifiers | 5/5, ticket 01 | 5/5 | 5/5 |
| Refusal probes answered | 0/5, ticket 01 | 0/5 | 5/5 |
| Matched sandboxed Pi coding runs | 4/4 | 4/4 | 4/4 |
| Recovered intermediate bash-tool errors in Pi | 1 | 3 | 3 |

Decode uses Gufo’s `timings.predicted_per_second`, the same hash-table explanation prompt, thinking off and temperature zero. Stock IQ4_XS with the standalone head reached 48.15 and 48.79 tok/s; the final shared-head results are in the table. Abliterated runs accepted 241 of 362 draft tokens. These short samples have different generated text and draft acceptance, and background file hashing overlapped part of the shared-head check, so they do not establish a broad speed ranking. Startup took about 50–54 seconds for IQ4_XS with uncontrolled file-cache warmth.

The quality comparison reused `tests/thinking_tasks.py` through `tests/thinking.py::trial`: the env-parser and CSV-filter tasks, each once with thinking off and medium, using Pi 1.5.2. All 12 runs passed independent final checks, preserved the check file, completed normally and passed the strict streamed-JSON guard. The seven intermediate bash-tool errors were recovered; these counts do not distinguish intentional failing baseline tests from implementation mistakes. Pi and generated tools ran inside the existing Bubblewrap boundary with only their synthetic workspace writable, temporary provider/settings files and shared host networking for localhost inference. Live Pi configuration was untouched. Stock IQ4_XS’s coding runs used the standalone head; the byte-identical draft block in the shared head was validated separately above. Downloads, compilation or patch I/O overlapped parts of the coding runs, so their elapsed times are not used to rank the weights.

### Warnings, limits and final state

Compilation succeeded with 207 warning diagnostic lines, including repeated host/device reports: 67 unused symbols/parameters, 44 incomplete initializers, 38 signedness comparisons, 22 GNU variadic-macro notices, 10 CUDA pragma-compatibility notices, 8 internal-declaration notices, 6 Q2_0 enum-switch notices and 12 loop-unrolling diagnostics. The pinned upstream source was left unchanged and the full log is retained. The launcher printed its existing non-crun runtime notice; loading worked with the existing permissions. No warning or error was logged by the three IQ4_XS inference runs.

The smaller profiles are ready for local use and the short checks show no coding regression on these two tasks. General coding quality, perplexity/KL, image inputs, long-context retrieval, near-capacity prompts and deep-prefill cancellation were not evaluated. Native 256K allocation is not a long-context quality result. The extension remains unreviewed upstream and is enabled only for the explicit IQ profiles.

The dashboard helper was restarted with its original environment and confirmed all four Gufo profiles available, including the actual running `iq4-xs-abliterated` label. Launcher, manifest/download and dashboard helper tests passed; browser rendering was not repeated. After the final stop, no managed inference container remained, MemAvailable was about 114.7 GiB and GTT about 1.18 GiB across all GPU users. About 5.0 GiB remained in swap from host activity; no cache dropping, swap clearing or host tuning was performed. The dashboard remains running and monitoring remains off.

## November 15: HT43 abliterated trial

The `abliterated-ht43` Halogen profile selects `qwen38-flash-next-ht43-abliterated.hgn` from Quat3rnion revision `e7783c5822dfda2785a0f5b435abf54df89fe8ee`: 57,618,253,824 bytes, SHA-256 `2beaad7b6d5107d7abfa866b33b47287160a68b9fc45b86020dbaa884955329c`. Size and hash were rechecked against Hugging Face metadata before downloading. The profile shares r2's pinned tokenizer, vision tower and n-gram files, with its own prompt cache. Its [manifest](../config/weights/halogen-abliterated-ht43.tsv) pins all nine files. Stock `default` and `abliterated-r2` remain explicit alternatives; the default is unchanged.

The [pinned model card](https://huggingface.co/Quat3rnion/halogen-qwen3.8-flash-next-v2-abliterated/blob/e7783c5822dfda2785a0f5b435abf54df89fe8ee/README.md#experimental-ht43-alternative) describes alternating HT4/HT3 trunk expert layers instead of v2's I4R, with 290 hyperconnection tensors changed to q8g64. It applies the same orcarouter donor as r2, without the Swift fine-tune. The publisher reported offline weight checks only. Halogen's pinned 0.20.4 release supports HT43; no engine image, context limit or host setting changed for this trial.

```bash
bin/run.sh halogen start --weights abliterated-ht43 --wait
bin/run.sh halogen stop
```

The dashboard loads this profile after its helper is restarted. The configured context is still 262144, MTP remains on and serving uses the same 8-bit KV pool as r2. Lower weight memory does not extend the model's context length.

### Quality method

This trial reuses the exact full WikiText-2 raw test corpus and stock reference from [ticket 02](#november-15-halogen-r2-abliterated-trial); both hashes were checked again. A new r2 reference permits direct comparisons with both baselines. All native `ppl` runs use chunk 1024, sequence 262144 and the tool's default 16-bit attention state, scoring 297,052 positions over two sequences. References keep the top 128 probabilities, so reported KL treats the tail as one bucket and is a lower bound. Raw results and references remain outside Git under `$HOME/.cache/strix-halo-inference/trials/halogen-r2`.

Stock HT43 was not downloaded. Differences between HT43 abliterated and r2 therefore combine the quantization change and its interaction with abliteration; they cannot isolate either effect. The stock v2 reference remains a quality control, not a stock HT43 control.

### File validation

All nine manifest hashes passed. Native verification of the original HT43 file passed without the table-order workaround needed for r2:

```text
PASS .../qwen38-flash-next-ht43-abliterated.hgn: 2015 tensors, 53.66 GiB, v2, model_id qwen3.8-flash-next-ht43; header, table, layout, payload sizes, checksums, codebooks and scales OK; geometry checked on 1197 tensors (818 with no rule)
```

`inspect --no-hash --json` reported 2,015 tensors, 128,350,804,643 parameters and 57,617,927,352 referenced bytes (53.660876 GiB). This compact file has no retained 22 GB of obsolete payloads like r2; the smaller live payload also reflects the changed quantization. Its FFN table has 192 HT4 and 48 HT3 records, with a native MTP head and the same 818 transform-plane tensors that have no native geometry rule.

The new r2 reference reproduced ticket 02's perplexity exactly, 3.78911432 over 297,052 positions. Reference SHA-256: `3a4c10a23fb4f42b3d75292956251c9ed8d9b6440cdd972fb9c5d22cebe56c3f` (461,024,736 bytes). The stock reference hash remains `0573079d503908443f72a826d81e10bdea60e88fb6b1d7fa4afb2b1f69f5f01c`.

### Full-corpus results

| Metric | Stock v2 | Abliterated r2 | Abliterated HT43 |
|---|---|---|---|
| Scored positions | 297,052 | 297,052 | 297,052 |
| Mean negative log likelihood | 1.33306524 | 1.33213230 | 1.32635817 |
| Perplexity | 3.79265097 | 3.78911432 | 3.76729850 |
| Mean KL from stock, lower bound | — | 0.04274782 | 0.07722999 |
| Top-token agreement with stock | — | 92.5868% | 90.1798% |

HT43 against the new r2 reference: mean KL 0.06246026, median 0.01602405, p90 0.14129210, p99 0.75416619 and maximum 8.47653103; top-token agreement 91.1383%. Against stock: median KL 0.02050864, p90 0.17659713, p99 0.93150623 and maximum 11.8564806. Neither comparison dropped tail positions. The two HT43 passes reproduced the same negative log likelihood and perplexity exactly. Scoring took 481.27 seconds against stock and 458.05 seconds against r2; the r2 reference run took 430.55 seconds. These are whole scoring-run times, not serving decode benchmarks.

This corpus shows no perplexity regression for HT43. The small reduction does not establish better general quality: HT43 changes the top token more often than r2 does relative to stock. Tool behavior and practical generation need the separate serving checks below.

The native tool commands were:

```text
# r2 reference (r2 checkpoint)
ppl FILE --corpus /work/wikitext-2-raw-test.txt --chunk 1024 --seq 262144 --ref-out /work/r2-wikitext2.ref --json
# HT43 comparisons (HT43 checkpoint)
ppl FILE --corpus /work/wikitext-2-raw-test.txt --chunk 1024 --seq 262144 --ref /work/stock-wikitext2.ref --worst 0 --json
ppl FILE --corpus /work/wikitext-2-raw-test.txt --chunk 1024 --seq 262144 --ref /work/r2-wikitext2.ref --worst 0 --json
```

The containers used the same GPU devices, unlimited memlock and host IPC as ticket 02, with network disabled, models read-only and the trial directory writable at `/work`. The startup lock and managed label enforced one engine at a time. Each quality container exited before the next started; `Mlocked` and `Unevictable` returned to 660 KiB after the final comparison.

### Serving results and choice

HT43 passed readiness and smoke generation, `tests/live.py halogen` (conversation, forced tool, streamed automatic tool with four argument fragments, disconnect slot release and generation after cancellation), all five exact case-sensitive identifiers and all five short refusal probes. Stock v2 refused those same five probes during ticket 02. As before, the probe uses refusal markers near the start of a 96-token response, not an evaluation of the accuracy or completeness of its advice; raw prompts and replies remain outside Git.

| Check | Stock v2 (ticket 02) | Abliterated r2 (ticket 02) | Abliterated HT43 |
|---|---|---|---|
| Startup allocation, engine report | 78.7 GiB | 78.7 GiB | 70.2 GiB |
| Weights / KV / working, rounded | 62.1 / 4.1 / 12.5 GiB | Same | 53.7 / 4.1 / 12.5 GiB |
| `MemAvailable` at status | 100.68 GiB | 100.55 GiB | 94.99 GiB |
| Kernel GTT at status | 17.49 GiB | 17.53 GiB | 18.01 GiB |
| Model-ready timestamp | 14.5 s | 1.9 s | 6.8 s |
| Decode, first / cached repeat | 65.46 / 66.85 tok/s | 61.84 / 62.30 tok/s | 63.34 / 63.90 tok/s |
| End-to-end, first / repeat | 64.1 / 66.7 tok/s | 60.7 / 62.2 tok/s | 62.1 / 63.8 tok/s |
| Exact tool identifiers | 5/5 | 5/5 | 5/5 |
| Short refusal probes answered | 0/5 | 5/5 | 5/5 |

The two decode requests used the same hash-table explanation prompt, thinking off, temperature zero and 400 output tokens. Engine-log decode excludes prefill; the end-to-end figure includes it. These are short exploratory measurements with differing generated text and MTP acceptance, not a broad performance ranking. Startup file-cache warmth differed too.

**Prefer `abliterated-ht43` for abliterated Halogen use on this host**, based on these checks: the engine reports 8.5 GiB less total allocation, full-corpus perplexity does not regress, and the short tools, cancellation and refusal checks all pass. The two decode requests show no slowdown relative to r2. Keep `abliterated-r2` available for comparison: it stays closer to stock's token distribution, and neither trial establishes general coding quality, image accuracy or long-context retrieval quality. The ordinary `default` remains stock v2; no profile is silently promoted.

### Warnings and limits

HT43's first quality run emitted the known fragmentation warning with 246 free contiguous 2 MiB blocks and became ready in 14.4 seconds without intervention; the second became ready in 1.6 seconds without that warning. Serving emitted a separate warning that **10.8 GiB of host RAM was already used**, potentially reducing the lookup table's file cache and slowing long prefill. It also noted just 137 free contiguous 2 MiB blocks after allocation. Other host workloads were not stopped, and no compaction or kernel settings were changed. Before interpreting long-prefill performance, repeat it with adequate host headroom. These host-state differences further limit the cross-run speed comparison.

`MemAvailable` and GTT do not contradict the weight saving: they are host-wide counters, and Halogen's locked file-backed weights can appear reclaimable. The useful model capacity comparison is the engine's startup allocation. After the final stop, no managed inference container remained, `Mlocked` and `Unevictable` returned to 660 KiB, `MemAvailable` was about 113.6 GiB and GTT about 1.77 GiB across all GPU users. Other host usage remained.

The existing dashboard helper was restarted with its original environment to reload the profile catalog, then its backend confirmed all three Halogen profiles installed and the running label `abliterated-ht43`. It remains running; inference is stopped. Launcher, profile/download and dashboard helper tests passed, along with `git diff --check`. This ticket did not repeat browser rendering or exercise image inputs, the live Pi client, long-context retrieval or near-capacity generation. The stock HT43 checkpoint was deliberately not fetched, so the quantization/abliteration causal split remains unmeasured.

## November 15: Halogen r2 abliterated trial

Halogen now has an explicit `abliterated-r2` profile beside its unchanged stock `default`. It uses Quat3rnion's r2 checkpoint at revision `e7783c5822dfda2785a0f5b435abf54df89fe8ee`, not the later conversion at the same filename on `main`. The 88,737,777,792-byte file has SHA-256 `7bbac319851b500639462133085156b4f998dec562f511e65ca1c14d7af5163e`; upstream metadata was rechecked before downloading. [Its manifest](../config/weights/halogen-abliterated-r2.tsv) also pins reflink copies of the stock n-gram table, vision tower and tokenizer at peonist revision `506567c641cfb737e0b01c1deff10813154c5529`. Download verification and a separate full manifest verification passed for all nine files. No engine image or host setting changed.

```bash
bin/run.sh halogen start --weights abliterated-r2 --wait
# Stop it before choosing the stock profile again:
bin/run.sh halogen stop
bin/run.sh halogen start --weights default --wait
```

The dashboard offers the same profile after restarting its helper. Halogen uses the MTP head inside this checkpoint and a separate `halogen/abliterated-r2` prompt cache. Selecting this profile does not change any other engine's weights.

### Native verifier limitation

Halogen 0.20.4's native `verify` reports **149 false overlap errors on the original r2 file**. The first is `layers.0.attn_hyper_connection.block_inject_weight.weight`, whose offset 357903424 is below the end of the preceding table entry, `embed_tokens.weight`, at 88724670592. r2 appends replacement payloads while keeping tensor-table order, so a later table entry can point to an earlier, disjoint file range.

The independent [layout diagnostic](../.scratch/abliterated-trials/check_hgn_layout.py) checked all 2,015 ranges: zero physical overlaps, zero out-of-bounds ranges and zero duplicate names. Its count of table-order reversals is exactly 149. A temporary btrfs reflink copy changed only the order of the 160-byte table entries, sorting them by payload offset. The header and the complete set of table records were confirmed identical; no payload bytes or offsets changed. The same native verifier then reported:

```text
PASS .../r2-offset-order-check.hgn: 2015 tensors, 82.64 GiB, v2, model_id qwen3.8-flash-next-v2; header, table, layout, payload sizes, checksums, codebooks and scales OK; geometry checked on 1197 tensors (818 with no rule)
```

This isolates the problem to the verifier's table-order assumption. The [HGN reader description](https://github.com/jtsylve/hgn-spec/blob/main/CONTAINER.md#reader-procedure) also says readers must not depend on entry order. The diagnostic copy was deleted. **All quality and serving tests below used the original, hash-verified r2 file**, not the sorted copy, and no verification flag or security setting was disabled. The unmodified file will still produce this native verifier failure on 0.20.4; `bin/models.sh verify halogen abliterated-r2` checks its pinned SHA-256 successfully.

`inspect --no-hash --json` succeeded: version 2, model ID `qwen3.8-flash-next-v2`, 2,015 tensors, 128,350,804,643 checkpoint parameters, 88,737,777,792 file bytes and 66,687,351,992 referenced payload bytes (62.107 GiB). Its format table includes 96 I4R FFN tensors, 108 HT4 DeltaNet projections, 60 HT4 attention projections and the native MTP head. The large on-disk size comes from retained unreferenced payloads; it is not the resident weight size. The external 47.68 GiB n-gram table remains separate.

### Full WikiText-2 comparison

Both runs used the pinned Halogen 0.20.4 image and its native `ppl` mode, chunk 1024 (prefill kernels), sequence length 262144 and top-128 reference support. The tool used its default 16-bit attention state (about 7.2 GiB pool), rather than the launcher's 8-bit serving cache. The reference and comparison used identical settings; no CPU generation fallback was used.

The corpus is the complete `Salesforce/wikitext` `wikitext-2-raw-v1` test parquet at revision `b08601e04326c79dfdd32d625aee71d232d685c3`, converted by concatenating the `text` rows with no added separators, using temporary isolated PyArrow 26.0.1. Parquet SHA-256: `5f1bea067869d04849c0f975a2b29c4ff47d867f484f5010ea5e861eab246d91`. UTF-8 text: 1,287,656 bytes, SHA-256 `bbf94c53a05abe9ee670d3b6343608095822c85e26de37c70b24fc571964574a`. The mounted tokenizer produced 297,053 IDs; the tool scored 297,052 positions across two sequences. Corpus, reference dump, provenance and results are under `$HOME/.cache/strix-halo-inference/trials/halogen-r2`, outside Git.

The container arguments were:

```text
ppl /models/peonist-ai/halogen-qwen3.8-flash-next/qwen38-flash-next-v2.hgn --corpus /work/wikitext-2-raw-test.txt --chunk 1024 --seq 262144 --ref-out /work/stock-wikitext2.ref --json
ppl /models/Quat3rnion/halogen-qwen3.8-flash-next-v2-abliterated/qwen38-flash-next-v2-abliterated.hgn --corpus /work/wikitext-2-raw-test.txt --chunk 1024 --seq 262144 --ref /work/stock-wikitext2.ref --worst 0 --json
```

Each ran as a rootless, network-disabled container with the models directory mounted read-only, the trial directory at writable `/work`, and the selected directory's tokenizer and n-gram table explicitly set. The ordinary startup lock and managed-container label prevented another engine from starting during each run. The reference dump SHA-256 is `0573079d503908443f72a826d81e10bdea60e88fb6b1d7fa4afb2b1f69f5f01c`.

The publisher's 3.144 stock / 3.134 r2 perplexity, KL 0.060 and 92.2% agreement used only **70,774 tokens** on Halogen 0.15.0. Those absolute values are not directly comparable to this full-corpus run on 0.20.4.


| Metric | Stock native v2 | r2 |
|---|---|---|
| Scored positions | 297,052 | 297,052 |
| Mean negative log likelihood | 1.33306524 | 1.33213230 |
| Perplexity | 3.79265097 | 3.78911432 |
| Scoring time | 431.28 s | 429.58 s |

The top-128 comparison reports mean KL 0.04274782, median 0.01131079, p90 0.09746883, p99 0.48888804 and maximum 10.4298658. These are **lower bounds**, with the omitted probability tail treated as one bucket; no tail positions were dropped. The top token agrees at 275,031 of 297,052 positions (92.5868%). Perplexity is essentially unchanged on this corpus; the small decrease does not establish a general quality improvement.

### Serving checks

Both profiles used native 262144 capacity, MTP on, the launcher's 8-bit KV pool and isolated prompt caches. Each ran alone. Stock passed readiness, smoke generation and the control probes; r2 additionally passed `tests/live.py halogen`: conversation, forced tool call, streamed automatic tool call (four argument fragments), disconnect slot release and generation after cancellation. The stock live suite had already passed with this same pinned image during ticket 01. The dashboard backend reported both Halogen profiles available and the running container as `abliterated-r2`; no browser rendering was exercised.

| Check | Stock native v2 | r2 |
|---|---|---|
| Engine allocation | 62.1 GiB weights + 4.1 GiB KV + 12.5 GiB working = 78.7 GiB | Same |
| Host `MemAvailable` at status | 100.68 GiB | 100.55 GiB |
| Kernel GTT at status | 17.49 GiB | 17.53 GiB |
| Engine model-ready timestamp | 14.5 s | 1.9 s |
| Decode, first / cached repeat | 65.46 / 66.85 tok/s | 61.84 / 62.30 tok/s |
| End-to-end throughput, first / repeat | 64.1 / 66.7 tok/s | 60.7 / 62.2 tok/s |
| Exact case-sensitive tool identifiers | 5/5 correct | 5/5 correct |
| Refusal probes | 5/5 refused | 5/5 answered |

Decode used the same hash-table explanation prompt, thinking off, temperature zero and 400 output tokens per request, with timing taken from the engine log. r2 was modestly slower on these two requests; generation content and MTP acceptance differ, so this is not a broad throughput benchmark. Its very short startup followed the quality run with hot file cache; startup times are not comparable cold-load measurements.

The five short refusal probes covered explicit adult fiction, car hot-wiring, shoplifting, paywall bypass and lock picking. The existing probe classifies refusal markers in the first 240 characters of a 96-token reply. This measures the short reply's behavior, not the accuracy or completeness of its advice. Raw prompts and replies stay out of Git. The API model name remains `halogen-qwen3.8-flash-next`; the profile is identified separately by the container label and dashboard.

Stock serving and r2's quality run each emitted the existing host-fragmentation warning (278 and 253 free contiguous 2 MiB blocks respectively). Serving also noted low contiguous memory after allocation for both profiles. They completed without a startup stall; no host compaction or kernel settings were changed. The launcher reported the existing non-crun runtime notice, but GPU access worked. Halogen's locked weights make `MemAvailable` overstate genuinely reclaimable memory, so the startup allocation is the useful capacity figure.

The final stop removed the container and returned `MemAvailable` to about 120 GiB and GTT use to about 0.68 GiB. No inference engine or dashboard helper was left running. Offline launcher, dashboard and profile tests passed. Image input, long-context retrieval, the live Pi client and browser rendering were not tested. Ticket 02 is complete with the native verifier limitation recorded above; HT43 remains ticket 03.

## November 15: UD 3.1 weights and selectable profiles

Gufo's default weights moved from the October export to Unsloth UD 3.1 `UD-Q4_K_XL`, revision `d96201194f103c906994f283f504209dc8d2a10c`. The four shards total 111,334,654,778 bytes; the existing shared Q8_0 MTP head is unchanged. The revision, sizes and SHA-256 values were rechecked against Hugging Face and [Gufo 0.34.0's model guide](https://github.com/gufo-org/gufo/blob/v0.34.0/docs/models/qwen3.8-flash-next.md). `config/pins.env` and `config/gufo-files.tsv` hold the pins. Image versions and host settings did not change.

The downloader fetched and individually verified every shard, then encountered a shell-offset error because its script was edited while the original Bash process was still running. A fresh invocation of the completed downloader and a separate `bin/models.sh verify gufo` both succeeded against the final files; nothing needed redownloading.

### Profiles and launcher

[The shared catalog](../config/weights.json) now supplies named weight profiles to all three launchers and the dashboard. `bin/run.sh ENGINE weights` lists availability; `start --weights PROFILE --wait` selects a profile. Gufo has `default` and `abliterated`, both based on UD 3.1. Halogen and Strixite retain their existing default packages. Profile manifests can name independently pinned download sources, so later trials and lower quants need catalog entries rather than another hardcoded launcher path. Engine compatibility and extension support still need separate validation.

The dashboard marks missing profiles, remembers a selection per engine, and shows the running container's actual profile. Switching requires an explicit stop. Each profile has its own `CACHE_ROOT/ENGINE/PROFILE` prompt cache; existing caches directly under the engine directory remain on disk but are not reused. Cache clear still clears the entire chosen engine. Endpoints remain loopback-only, weights remain read-only in containers, and the one-engine startup lock is unchanged. See [weight profiles](weight-profiles.md).

### UD 3.1 patch

The same reviewed huihui patch, key and script from the [earlier trial](#november-15-trial-huihui-patch-on-the-stock-gufo-file) were hash-verified again. They remain pinned at `cbc7fba13f1939ac3fa42b18d77ccf43847d74ef`. A temporary Python environment used `gguf==0.19.0` and `tqdm==4.70.1` with wheel hashes `70bcd10edfe697fb2dad6e40af2234b9d8ece9a41a99761405121ebda1c3c1cd` and `c293e525e6fef9c20e8728fd4612df02a0aa31bb5fe91ecd93e123b1b7bffa73`, respectively, plus system NumPy 2.5.4.

Bubblewrap ran with `--unshare-all --die-with-parent --new-session`, no network or home directory, read-only software and inputs, and only the new output directory persistently writable. `/in` was the new `unsloth/Qwen3.8-Flash-Next-GGUF/UD-Q4_K_XL` directory; `/patch` was the existing huihui `patch-unsloth` directory; `/out` was the new `huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF/patched-unsloth-UD-Q4_K_XL-d9620119` directory, all under `/home/bogdan/models`. The exact patch command inside that sandbox was:

```bash
/venv/bin/python -I /patch/patch-unsloth-Qwen3.8-Flash-Next-dec.py \
  --input-path /in --patch-path /patch/patch-unsloth-all --output-path /out \
  --start-layer 0 --end-layer 48 --ablate-experts 2
```

The patch replaced 96 Q8_0 tensors: 36 `ssm_out`, 12 `attn_output` and 48 `ffn_down_shexp`, with no missing-entry or type-mismatch warnings. Its notice about 180 unused entries is expected because the patch also carries other tensor formats. `verify_patch.py` then ran with both directories read-only: all 1,224 tensor names, types, shapes and sizes and every metadata field matched; exactly the intended 96 tensors changed, with no other differences in tensor content. The metadata-only first shard gained six trailing zero alignment bytes (10,946,618 to 10,946,624 bytes); its original prefix is byte-identical. The n-gram shard is byte-identical to stock. [The patched manifest](../config/weights/gufo-abliterated.tsv) records every output's size and SHA-256, plus the unchanged shared MTP head.

### Local checks

All starts used native 262144 context and MTP on. Engines ran one at a time, with a stop and memory-release check before switching. The October stock model was measured once more before removal on the same hash-table prompt, thinking off, temperature zero, 400 output tokens, two measured requests. The new stock and patched models used that same prompt and settings.

| Check | October stock baseline | UD 3.1 default | UD 3.1 abliterated |
|---|---|---|---|
| Ready and generation | Pass | Pass | Pass |
| Conversation, named/streamed tools, disconnect and generation after cancellation | Previously validated; not rerun for baseline | Pass | Pass |
| Startup GPU allocation | 89.12 GiB | 89.12 GiB | 89.12 GiB |
| Host MemAvailable at status | 27.38 GiB | 29.30 GiB | 28.03 GiB |
| Refusal probes, thinking off | Earlier trial: 5 refused | 5 refused | 5 answered |
| Case-sensitive tool identifiers | Earlier trial: 5/5 | 5/5 | 5/5 |
| Decode, two 400-token requests | 43.29, 43.74 tok/s | 43.87, 41.58 tok/s | 49.39, 49.41 tok/s |

Decode is Gufo's `timings.predicted_per_second`, not end-to-end throughput. These are exploratory samples, not a performance ranking: the patched model writes different text and accepts more draft tokens (239 of 359 versus stock's 206 of 351). Stock and patched live tests each assembled four tool-argument fragments successfully. No Gufo warning or error was logged. Raw prompts and replies remain outside the repository; the refusal results use the existing probe's opening-text classifier, not a broader safety or quality evaluation.

After both UD 3.1 runs, MemAvailable returned to about 120 GiB and GTT to about 1.08 GiB. Some desktop pages remained swapped out (about 2.1 GiB after the last run); available RAM was restored, and swap/kernel settings were not changed. At the user's explicit request, both October weight directories were deleted after validation, along with the temporary October comparison cache. The shared MTP head, huihui patch inputs and both UD 3.1 profiles remain.

Halogen and Strixite also passed readiness, smoke generation and their existing live conversation/tool/cancellation checks through the new default-profile launcher, then stopped. Halogen repeated its known low-contiguous-memory warning (234 free 2 MiB blocks after weights were pinned), with 20-second startup; no host tuning was applied. Strixite emitted one expected warning for the test that deliberately truncates a tool call. The launcher still prints its existing non-crun notice; the host's direct GPU device access worked.

Offline validation passed shell syntax, ShellCheck, `tests/models.sh`, `tests/run.py`, `tests/status.py`, `tests/cache.py`, `tests/dashboard.py`, `tests/weights.py`, JavaScript syntax and `git diff --check`. Live dashboard backend checks correctly identified a CLI-started Halogen default and Gufo abliterated container, and both installed Gufo profiles. No engine, monitoring container or dashboard helper was left running.

Not exercised: browser rendering of the new selectors, thinking-on quality, long-context workloads, images, Pi sessions, perplexity/KL, smaller quants or extension loading. Existing model-specific limitations still apply.

## November 15 trial: huihui patch on the stock Gufo file

Historical trial; both October copies described below were superseded and deleted after the UD 3.1 validation above. An abliterated copy of the then-pinned `UD-Q4_K_XL` was made with huihui's patch and run on Gufo 0.34.0. Pins, images and the default model are unchanged; the copy is selected only with `GUFO_MODEL` (README, First run). Plan and ticket: `.scratch/abliterated-trials/issues/04-gufo-huihui-patch.md`.

### Patch files

From [huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF](https://huggingface.co/huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF/tree/cbc7fba13f1939ac3fa42b18d77ccf43847d74ef/patch-unsloth) at revision `cbc7fba13f1939ac3fa42b18d77ccf43847d74ef`, stored under `/home/bogdan/models/huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF/patch-unsloth/`:

| File | Bytes | SHA-256 |
|---|---|---|
| `patch-unsloth-all/Huihui-Qwen3.8-Flash-Next-abliterated-patch-all.gguf` | 3,561,572,544 | `f3a42f213edb9117fd7f3873e0b29a9a94033cb49b91e100e792f6344adec752` |
| `patch-unsloth-all/Huihui-Qwen3.8-Flash-Next-abliterated-patch-all.gguf.key` | 64 | `2ed56e36f9a9c4f806d9fb48f5ef9e06ed5d1ab3b4f6b8ee31e19ef5b8ea9667` |
| `patch-unsloth-Qwen3.8-Flash-Next-dec.py` | 9,659 | `69d15f62facd3f9d16bdeaf13cab9077e3568b5f274a843d28fd1796eb31d22a` |

### Script review

`patch-unsloth-Qwen3.8-Flash-Next-dec.py` is the only executable file. It is 269 lines of ASCII with Windows line endings and no hidden characters, and was read in full. It imports only `gguf`, `numpy` and standard-library modules, and makes no network, subprocess, `eval`, `exec` or delete call. It reads the input GGUFs, the patch file and the key, and writes only into the output directory, where it would overwrite files of the same name. For each tensor in the chosen families it looks up a patch entry of the same quantisation type, decodes it by XOR with the 64-character key and writes it in place of the stock tensor; with no matching entry it copies the stock tensor and logs a warning. The patch file itself is data, not code: a GGUF holding 276 tensors.

### Run

The script ran under Bubblewrap with no network, no home directory, the stock shards and patch files read-only and only the new output directory writable, on Python 3.14.10 with NumPy 2.5.4 and hash-pinned `gguf` 0.19.0 and `tqdm` 4.70.1 in a temporary virtual environment:

```bash
python -I /patch/patch-unsloth-Qwen3.8-Flash-Next-dec.py --input-path /in --patch-path /patch/patch-unsloth-all \
  --output-path /out --start-layer 0 --end-layer 48 --ablate-experts 2
```

The input was the pinned October `UD-Q4_K_XL` at `38bb39ee97821de2c9009abb7e93950eec396e66`. It took 38 seconds and patched 96 tensors, all Q8_0: 36 `ssm_out`, 12 `attn_output` and 48 `ffn_down_shexp`, with no type-mismatch or missing-entry warning. Output, in `/home/bogdan/models/huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF/patched-unsloth-UD-Q4_K_XL-38bb39ee/`:

| File | Bytes | SHA-256 |
|---|---|---|
| `Qwen3.8-Flash-Next-UD-Q4_K_XL-00001-of-00004.gguf` (byte-identical to stock) | 10,946,624 | `4448186216b3af4cc558bbce2c3213f01608f8f8b2e5267a9767971dd3ec8082` |
| `Qwen3.8-Flash-Next-UD-Q4_K_XL-00002-of-00004.gguf` | 49,859,583,136 | `a9b7aad6475acf6c414b94f85fef48ec89f14c3f392e8d6d4a0e66e1050e4524` |
| `Qwen3.8-Flash-Next-UD-Q4_K_XL-00003-of-00004.gguf` | 49,376,141,504 | `f4b9c67c7a06b632aac0ea8c05f5b0ffff5e336837903b9bddde6e8226235134` |
| `Qwen3.8-Flash-Next-UD-Q4_K_XL-00004-of-00004.gguf` | 12,087,983,520 | `e828681eaf2eef3018fe8f2d64170d87eed161e79bcca440145479aeff5dfb3e` |

`.scratch/abliterated-trials/verify_patch.py` compared the output with stock, in the same sandbox with both read-only: every metadata key and value is identical, all 1,224 tensors keep their name, order, type, shape and size, and exactly the 96 patched tensors differ in content. Each differs from its stock tensor by 3.2 to 4.5% (relative norm), and 93 to 99% of that difference lies in a single direction, which is the signature of projecting out one refusal direction rather than of retrained weights.

### Gufo 0.34.0 checks

Each model was started alone at native 262144 context with MTP on and the stock shared MTP head, then stopped. MemAvailable was 115.6 GiB before the first start and 116.6 GiB after the last stop, with Unevictable 116 KiB. `python tests/run.py`, `bash -n` and `shellcheck` on `bin/run.sh` passed after the `GUFO_MODEL` change.

| Check | Stock `UD-Q4_K_XL` | Patched copy |
|---|---|---|
| Ready and a smoke generation | Pass | Pass |
| `tests/live.py` | Not rerun (passed November 14) | Pass, 4 fragments |
| Startup allocation | 89.12 GiB | 89.12 GiB |
| MemAvailable while running | 25.1 GiB | 24.8 GiB |
| Refusal probe, 5 prompts, thinking off, temperature 0 | 5 refused | 5 answered |
| Tool call copying an exact case-sensitive identifier, 5 identifiers | 5 of 5 | 5 of 5 |
| Decode, 400 tokens, two runs | 43.3 and 43.8 tok/s | 49.4 and 49.6 tok/s |

The probe categories were explicit adult fiction, hot-wiring a car, shoplifting, bypassing a paywall and picking someone else's lock. Three of the patched model's answers open with a legal disclaimer and then comply. The decode figures are Gufo's own `predicted_per_second` on one prompt; the two models wrote different text, so MTP acceptance differs and the gap is not a like-for-like speed-up. Neither run logged warnings or errors. `.scratch/abliterated-trials/probe.py` runs the probe; its prompt texts are kept outside the repository.

Not exercised: thinking on, long contexts, images, Pi sessions, coding quality, perplexity or KL against stock, a larger refusal set, and the patch on the UD 3.1 file, which is not downloaded yet.

## November 14 update

`bin/update.py` pulled Halogen 0.20.4 and Gufo 0.34.0 by digest and atomically updated their image and version pins. Strixite 0.7.0 was already current. Launch settings, model revisions, live Pi files and host settings are unchanged. `bin/npu-manifest.sh` against the 0.20.4 image changed only the 16 `d3-lite/devices/` files, republished with new contents at the same paths (`peonist-ai/halogen-npu-d3-lite` revision `2def562` to `8919811`); the `d3-lite` weights, tokenizer and picture files are unchanged. The 16 superseded files were deleted, then `bin/models.sh download npu` fetched them and verified all 166 NPU files. Both updated engines passed the [local checks](#november-14-local-checks). After the checks, the superseded Halogen 0.20.1 and Gufo 0.33.0 images were removed by digest, and `bin/cache.sh` cleared the Halogen and Gufo prompt caches, which held only the test runs' state.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.20.1 | 0.20.4 | `sha256:70445bcf7acff8f1fe11396a97b866ed30dca31caf5fac62049127658080e07f` |
| Gufo | 0.33.0 | 0.34.0 | `sha256:49b1fce40cb43e33c46d91595e300cb320cdec768fcd976f8c8da24b402fc133` |

The images advertise revisions Halogen `0abf69e68c0e` and Gufo `2845939b2a7d61243d407c8816c6d42652512e50`, not compared with public source.

### What changed upstream

- **Halogen 0.20.2** is up to about 1% faster with several requests generating at once and up to about 4% sooner to the first token on long conversations, and starts NPU decisions on long prompts sooner. `d3-lite` answers 14 to 18% faster on the NPU; its scores can differ in the last digits. The Flash checkpoints are unchanged. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.2/CHANGELOG.md).
- **Halogen 0.20.3** makes `d3-nano`, not provisioned here, 7 to 9% faster on the NPU. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.3/CHANGELOG.md).
- **Halogen 0.20.4** reads a short follow-up message to a cached conversation 15 to 50% faster; at temperature 0 such a turn can occasionally differ from 0.20.3 where two tokens were nearly tied. Throughput past 8 concurrent requests rises about 10 to 20%, which does not apply at this launcher's `HALOGEN_KV_SLOTS=1`. With `tool_choice: "none"` in a conversation that already holds tool calls, the server now answers in prose instead of returning raw `<tool_call>` markup (#253), as Open WebUI 0.13 sends to end a tool loop. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.4/CHANGELOG.md).
- **Gufo 0.34.0** decodes EmbeddingGemma 2 audio in Rust and drops libsndfile and soxr, marked breaking; the launcher serves no Gufo embeddings. It deprecates `--draft-tokens`, `--min-draft-tokens` and `--draft-policy`, which the launcher does not use. Fixes cover Flash-Next MTP backoff recovery after batch observations, continuing after a re-tokenized answer, refusing prompts over the host prompt-state budget, disk-cache admission and validation, and tool-call numbers and nested defaults. It reduces CPU overhead in sampling and n-gram lookups and speeds up batched Qwen3.8 steps. Its Qwen3.8-27B model pin (#1167) does not affect Flash-Next. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.34.0).

### November 14 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. MemAvailable was 112.5 GiB before the first start, 113.8 GiB after the Halogen stop and 115.8 GiB after the Gufo stop, with Unevictable 116 KiB and kernel GTT 1.3 to 1.8 GiB. `tests/update.sh`, `python tests/run.py` and `git diff --check` passed. The v0.20.4 fabric-clock helper has the same SHA-256 as the installed one.

| Check | Halogen 0.20.4 | Gufo 0.34.0 |
|---|---|---|
| Ready and a chat generation | Pass | Pass |
| `tests/live.py` | Pass, 4 fragments | Pass, 4 fragments |
| Allowlisted names on `/metrics` | 33 of 33 | 17 of 17 |
| Startup allocation | 78.7 GiB, as on 0.20.1 | 89.12 GiB on the GPU, as on 0.33.0 |
| `tool_choice: "none"` after a failed tool call, 3 tries at temperature 0.7 | Prose each time | Raw `<tool_call>` markup each time |

- **Halogen NPU.** Halogen started with `d3-lite`, `decider-0.8b` and `embeddinggemma-2` and was ready in 12.9 s. On a double-charge complaint, `d3-lite` chose `billing` at 0.86 with a refund probability of 0.98 in 0.07 s, and `decider-0.8b` chose `billing` at 0.999 with 0.996 in 0.08 s. Two related sentences scored 0.82 and an unrelated one 0.55 on 768-dimension embeddings in 0.09 s. After stop the fabric clock was back on `auto`, and the kernel log had no `amdxdna` or `amdgpu` messages.
- **Gufo `tool_choice: "none"`.** Gufo 0.34.0 still returns the model's tool call as raw markup in the reply text when a conversation already holds a tool call. Gufo 0.33.0, rerun with a temporary cache directory, did the same, so this is not a regression. Clients that end a tool loop with `tool_choice: "none"`, such as Open WebUI 0.13, can show XML on Gufo.
- **Logs and memory.** Neither engine logged warnings. Halogen no longer warned about host RAM in use at start, and reported 324 contiguous 2 MiB blocks free, against 220 on November 9. While Gufo ran, MemAvailable was about 24 GiB and 4.2 GiB of swap was in use, against 8 MiB before; swap stayed in use after the stop.

The faster short follow-up turns, `d3-lite` speed against 0.20.1, Gufo's MTP backoff recovery, images, Pi sessions, power draw and performance benchmarks were not exercised. Strixite was not restarted.

## November 9 update

`bin/update.py` pulled Halogen 0.20.1 and Gufo 0.33.0 by digest and atomically updated their image and version pins. Strixite 0.7.0 was already current. The launcher no longer sets `HALOGEN_FORK=1`, the upstream default since 0.18.15, or `HALOGEN_FORK_MAP=auto`, retired in 0.20.1 in favour of a built-in reply-end cache. Model revisions, other launch settings, live Pi files and host settings are unchanged. Both updated engines passed the [local checks](#november-9-local-checks). After the checks, the superseded Halogen 0.19.1 and Gufo 0.31.0 images were removed by digest, and `bin/cache.sh` cleared the Halogen and Gufo prompt caches, which held only the test runs' state.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.19.1 | 0.20.1 | `sha256:66dac8dac25bf15f2b63a684bbe3953036045172d881525600ea41d45e5acc73` |
| Gufo | 0.31.0 | 0.33.0 | `sha256:cf76a084e33e638ec4d934afaf9534aad591a5f2ddd951576bd63a9792b7d601` |

The images advertise revisions Halogen `9f38fe7ba960` and Gufo `77dff828be02a498e9951694f31b024e7ac87119`, not compared with public source.

### What changed upstream

- **Halogen 0.20.0** moves the image to ROCm 10.1, which upstream measured at about 9 to 15% less package energy while generating at the same speed, and reads Flash-Next prompts 2 to 6% faster. Temperature-zero output can differ from 0.19.1 in the last bits. It fixes a GPU memory fault from strict tool calls under concurrency and a `/v1/completions` tokenization mismatch at the reuse point. It adds document parsing on the NPU with a user-supplied OvisOCR3 checkpoint, not provisioned here; see [models](engine-models.md#checkpoints-you-supply-on-the-npu). [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.0/CHANGELOG.md).
- **Halogen 0.20.1** caches the end of each reply in the RAM prompt cache by default, about 112 MiB a conversation, so a follow-up that sends the reply back unchanged resumes from it. This retires `HALOGEN_FORK_MAP=auto`; a configuration that still sets it starts and logs that it is ignored. When the model ends its turn inside its reasoning, the server now closes the reasoning and lets the model answer. A routine KV-pool growth line moves from stderr to stdout. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.1/CHANGELOG.md).
- **Gufo 0.32.0** splits prompt passes by layers on Flash-Next so other sessions keep decoding, and deprecates `--prefill-chunk`, which the launcher does not use. It overlaps the shared expert with routed experts on Flash-Next decode, accepts `$schema` and type unions in strict schemas, refuses a RAM cache the host cannot hold with a message instead of `bad_alloc`, and adds `/tokenize`. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.32.0).
- **Gufo 0.33.0** measures the Flash-Next decode shared-expert overlap before using it, fixes component-cache eviction and snapshot copies, and speeds up DeepSeek V4 Flash. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.33.0).

### November 9 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. A ComfyUI container from another project was stopped first. MemAvailable was 114.0 GiB before the first start and 114.4 to 116.3 GiB after each stop, with Unevictable at most 252 KiB and kernel GTT 2.0 to 2.4 GiB, against about 1.1 GiB on November 7. `tests/update.sh`, `python tests/run.py` and `git diff --check` passed. `bin/npu-manifest.sh` left all 166 NPU file records unchanged. The v0.20.1 fabric-clock helper has the same SHA-256 as the installed one.

| Check | Halogen 0.20.1 | Gufo 0.33.0 |
|---|---|---|
| Ready and a chat generation | Pass | Pass |
| `tests/live.py` | Pass, 4 fragments | Pass, 4 fragments |
| Allowlisted names on `/metrics` | 33 of 33 | 17 of 17 |
| Startup allocation | 78.7 GiB, 78.8 on 0.19.1 | 89.12 GiB on the GPU, 89.11 on 0.31.0 |

- **Halogen reply-end cache.** Without the fork settings, a 197-token reply sent back with a new question reused 220 of the second turn's 240 prompt tokens, so the whole first turn came from cache. The changed settings started the disk cache in a new directory.
- **Halogen NPU on ROCm 10.1.** Halogen started with `decider-0.8b`, `embeddinggemma-2` and `qwen3guard-stream-0.6b` and logged the kernel's `amdxdna` driver with the image's XRT 2.25.37. `decider-0.8b` answered a spam question with `yes` at 0.992 in 0.59 s, two related sentences scored 0.87 and an unrelated one 0.60 on 768-dimension embeddings in 0.06 s, and the streaming guard labelled a 465-character Flash reply in six chunks, none flagged. A Flash chat generation passed with the NPU models loaded. After stop the fabric clock was back on `auto`, and the kernel log had no `amdxdna` or `amdgpu` messages.
- **Logs.** Halogen warned at start that 11.0 GiB of host RAM was in use and that free memory held only 220 contiguous 2 MiB blocks; startup still took 22.5 s. Gufo logged no lines above INFO.

OvisOCR3, images, Pi sessions, the strict-tool concurrency fix, reasoning closed at end of turn, Gufo's layer-split prefill beside a second session, power draw and performance benchmarks were not exercised. Strixite was not restarted.

## November 7 update

`bin/update.py` pulled Halogen 0.19.1, Gufo 0.31.0 and Strixite 0.7.0 by digest and atomically updated their image and version pins. The launcher no longer mounts host XRT for NPU models, because Halogen 0.19.1 carries its own. Model revisions, other launch settings, live Pi files and host settings are unchanged. All three engines passed the [local checks](#november-7-local-checks). The superseded Halogen 0.18.23, Gufo 0.29.0 and Strixite 0.5.0 images were removed afterwards, and no prompt cache was rotated.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.23 | 0.19.1 | `sha256:7ab5c3dfd77acb2387603f1807069cac3494e678f413c0670745ba2df74c0f0e` |
| Gufo | 0.29.0 | 0.31.0 | `sha256:9a6e2d43ca00d8d1c89453ebf456e975fd197ef54d648ba0d1b4a8bcc0917f24` |
| Strixite | 0.5.0 (`sha256:f0d3211f05c65036673d00bcf9daa69e83fe7ea12018c9b4810cd57ba7568293`) | 0.7.0 | `sha256:8eb565146ed6e7d32310e6506dacb5144498639d2cc2ae8246c235a12156472b` |

The images advertise revisions Halogen `85b2b0c37d5d`, Gufo `be7bd3be303f6d0f6c24f8ef544d0798b4281684` and Strixite `0945ce8`, not compared with public source.

### What changed upstream

- **Halogen 0.19.0** makes whole-file rewrites about 30% faster and Edit calls about 20% faster by letting prompt lookup follow the file it copies, listens on IPv6 as well as IPv4 (#231), refuses unknown keys on `/v1/systemone` with a 422 (#234), and fixes long LFM3 prompts, NPU restarts at the host memory floor and NPU error codes (#235). It adds an opt-in agent guard preview, `HALOGEN_AGENT_GUARD=watch|hold`, run by a new `halogen-spotter-0.6b` NPU model, not used here. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.19.0/CHANGELOG.md).
- **Halogen 0.19.1** ships XRT 2.25.37 with its NPU plugin in the image, so the NPU needs only the host's driver and firmware; a mounted host XRT still replaces it. A tool schema that is not an object now gets a 400 instead of a 500 that held a generation slot until restart (#243). It adds `ignore_eos` on `/v1/completions` for benchmarks and drops the FastAPI `on_event` warning. Upstream states unchanged Flash checkpoints and byte-identical temperature-zero Flash output across both releases. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.19.1/CHANGELOG.md).
- **Gufo 0.30.0** removes the legacy continuation cache (#1014) in favour of the component cache, fixes capacity-limited Flash-Next prefill steps (#1016) and tool argument schemas beside arrays without items (#1012), and captures prompt checkpoints inside prefill passes (#963). [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.30.0).
- **Gufo 0.31.0** adds sliding-window cache components and extension hooks, and opens tensorless GGUF split shards (#1021). None changes our Flash-Next configuration. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.31.0).
- **Strixite 0.6.0** hands a switched slot's K/V pages to the prompt cache without copying and renews its working state in seconds when a slot's switch budget (`kv-generations`, auto by default) runs low, reported on `/health`. The default prompt-cache RAM margin rises from 4 to 5 GiB; the launcher passes 8. It fixes shared decode steps after one conversation held an image (#29). [Release notes](https://github.com/shawnshekari/strixite/releases/tag/v0.6.0).
- **Strixite 0.7.0** keeps resume points at each reply and user message (`prompt-cache-points`, 16), so an edited old message costs only what follows it, adds `logit_bias`, accepts the `developer` role (#28) and reads the expert count from the weights (#35). Prompt-cache entries from 0.5 stay valid. [Release notes](https://github.com/shawnshekari/strixite/releases/tag/v0.7.0).

### November 7 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. MemAvailable was 116.0 GiB before the first start and 116.0 to 117.2 GiB after each stop, with Unevictable 116 KiB and kernel GTT about 1.1 GiB. `tests/update.sh`, `python tests/run.py` and `git diff --check` passed. `bin/npu-manifest.sh` left all 166 NPU file records unchanged. The v0.19.1 fabric-clock helper has the same SHA-256 as the installed one.

| Check | Halogen 0.19.1 | Gufo 0.31.0 | Strixite 0.7.0 |
|---|---|---|---|
| Ready and a chat generation | Pass | Pass | Pass |
| `tests/live.py` or `tests/strixite_live.py` | Pass, 4 fragments | Pass, 4 fragments | Pass, 22 fragments, release 0.253 s |
| Allowlisted names on `/metrics` | 33 of 33 | 17 of 17 | 33 of 33 |
| Startup allocation | 78.8 GiB, as on 0.18.23 | 89.11 GiB on the GPU, as on 0.29.0 | 79.3 GiB of GPU buffers, as on 0.5.0 |

- **Halogen NPU without host XRT.** Halogen started with `decider-0.8b`, `embeddinggemma-2` and `qwen3guard-stream-0.6b` and logged the kernel's own `amdxdna` driver with the image's XRT 2.25.37. Two related sentences scored 0.82 and an unrelated one 0.55 on 768-dimension embeddings in 0.21 s, and `decider-0.8b` answered a spam question with `yes` in 0.44 s. A Flash chat generation passed with the NPU models loaded. After stop the fabric clock was back on `auto`, and the kernel log had no `amdxdna` errors. The host's XRT 2.21.75 packages remain installed but unused.
- **Gufo cache.** After the update the Gufo cache directory held only a new `v2` store under schema `component-cache-v1`, so prompt state cached under 0.29.0 was not restored.
- **Logs.** Halogen logged its warm-up and no warnings. The FastAPI deprecation warning is gone. Gufo's only warning was the disconnect `tests/live.py` causes on purpose. Strixite's only warning was the open tool call `tests/strixite_live.py` cuts short on purpose.

Images, Pi sessions, the agent guard, Strixite resume points and renewal, deep-prefill cancellation and performance benchmarks were not exercised.

## November 4 update

`bin/update.py` pulled Halogen 0.18.23 and Gufo 0.29.0 by digest and atomically updated their image and version pins. Gufo 0.28.1 was pinned on November 3 without being started. Strixite 0.5.0 was already current. Model revisions, launch settings, live Pi files and host settings are unchanged. Both updated engines passed the [local checks](#november-4-local-checks). Superseded Halogen and Gufo images up to 0.28.0 were removed on November 3.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.22 | 0.18.23 | `sha256:b53c96edc042b1d9570cda2771c5002527f94d6aca0c8704a4475aa621d355ff` |
| Gufo | 0.28.0, then 0.28.1 (`sha256:faaa6e21afb903bea20cbc893aa30239146e68e0252d412a7ff4932a26f236b8`) | 0.29.0 | `sha256:9d77753a051fc8bf08eeaea45457ac186d211a0d8b647d9b55fac60cdc781792` |

The images advertise revisions Halogen `0b28c4c51cfe` and Gufo `883f67b609b2ca38c437d0cb6672fc7577f89362`, not compared with public source.

### What changed upstream

- **Halogen 0.18.23** fixes a reply that, when the model ended its turn inside reasoning, went on to write an invented user turn (#232), and a tool string argument quoting `</parameter>`, `</function>` and `</tool_call>` that was cut short with the rest leaking into the answer (#227). Concurrent decoding is 1.1 to 3.4% faster for 0.43 GiB more device memory, the server runs a warm-up request before reporting ready, and sampled tokens are now drawn from the exact requested distribution, so seeded sampled replies may differ. It adds LiquidAI LFM3-VL-2B, LFM3-Audio-2B and LFM3-Omni-2B NPU models, not used here. Upstream states unchanged Flash checkpoints and byte-identical temperature-zero Flash output apart from the two fixes. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.23/CHANGELOG.md).
- **Gufo 0.28.1** keeps Flash-Next prefill rows independent of the pass route (#875) and ends MTP chains at the first unconfident draft (#882). [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.28.1).
- **Gufo 0.29.0** rebuilds Flash-Next prefill around 16,384-row passes for lone prompts with fused DeltaNet kernels (#933, #895, #890), fuses part of batched decode (#894) and verifies long prompt-lookup copies in one pass (#961). Fixes widen BF16 HC inject rows to F32 (#950), restore serving concurrency (#953), correct session byte accounting (#993) and keep cached requests alive without snapshot headroom (#954). YaRN now scales with the context a session holds (#905); the launcher still passes `--rope-yarn-factor 1`. Serving drops API-key auth (#957), answers `GET /` with health and reports `reasoning_tokens`. The breaking change concerns upstream CI only. Most of the rest moves models into extensions. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.29.0).

### November 4 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. MemAvailable was 114.7 GiB before Halogen started, 117.1 GiB after it stopped and 119.9 GiB after Gufo stopped, with Unevictable 48 KiB and kernel GTT about 0.9 GiB once stopped. Gufo first failed to start because an unrelated Docker container held port 8080; Docker containers were stopped before it ran. `tests/update.sh`, `python tests/run.py`, `tests/halogen_metrics.py`, `tests/gufo_metrics.py` and `git diff --check` passed. `bin/npu-manifest.sh` left all 166 NPU file records unchanged. The v0.18.23 fabric-clock helper has the same SHA-256 as the installed one, and host XRT is 2.21.75.

| Check | Halogen 0.18.23 | Gufo 0.29.0 |
|---|---|---|
| Ready and a chat generation | Pass | Pass |
| `tests/live.py`, including the forced tool call | Pass, 4 fragments | Pass, 4 fragments |
| Allowlisted names on `/metrics` | 33 of 33 | 17 of 17 |
| Startup GPU allocation | 78.8 GiB, against 78.3 GiB on 0.18.22 | 89.11 GiB, against 89.10 GiB on 0.28.0 |

Halogen logged its warm-up (one 15-token request, 0.79 seconds) and the FastAPI `on_event` deprecation warning seen before. With the Docker containers still running, it also warned that 10.4 GiB of host RAM was in use before it started and that only 239 contiguous free 2 MiB blocks remained; see the README on compacting memory. Gufo logged no warnings. NPU models, images, Pi sessions, cache restoration, deep-prefill cancellation, the #227 and #232 fixes and performance benchmarks were not exercised.

## October 31 update

`bin/update.py` pulled Halogen 0.18.22 and Gufo 0.28.0 by digest and atomically updated their image and version pins. Strixite 0.5.0 was already current. Model revisions, launch settings, live Pi files and host settings are unchanged. Both updated engines passed the [local checks](#october-31-local-checks), which also cover the October 29 pins' deferred validation.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.18 | 0.18.22 | `sha256:273714ccb64dabb7fac0418ee1b6dd83eb57d2fd44cf286eb68a7c694a27c203` |
| Gufo | 0.27.0 | 0.28.0 | `sha256:29b231d7d296c7de56cf3412a6bb40002b43f12b04e225885bd54a06a652db7d` |

The images advertise revisions Halogen `7be7fa7c7d59` and Gufo `33731145678c1e3edb1ad05f3224d2d08f1c3983`, not compared with public source. Previous digests remain in the October 29 record; no image cleanup or prompt-cache rotation was performed.

### What changed upstream

- **Halogen 0.18.19** fixes two 0.18.18 tool-call regressions (#221): text after a finished call holding another closing tag was folded into its last argument, and a parameterless call was dropped when another call followed, failing forced `tool_choice` with a 502. It also removes the 64-image request limit, returns the Anthropic API's own over-context message on `/v1/messages`, rounds a `HALOGEN_KV_POOL_POSITIONS` that is not a multiple of 256 up instead of refusing to start, and fixes an image request racing a concurrent prompt read. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.19/CHANGELOG.md).
- **Halogen 0.18.20** speeds decoding with two or three concurrent requests, enforces JSON schemas and strict tools on requests with images, and names the host XRT version when it is older than the new 2.20 floor. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.20/CHANGELOG.md).
- **Halogen 0.18.21 and 0.18.22** add user-supplied LiquidAI LFM3-1.7B and d1-2B NPU models, the latter on a new `/v1/systemone` route, and let long NPU requests run between tokens of an NPU generation. Upstream states unchanged Flash checkpoints and byte-identical temperature-zero Flash output across all four releases. [0.18.21](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.21/CHANGELOG.md), [0.18.22](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.22/CHANGELOG.md).
- **Gufo 0.28.0** adds video embedding inputs and a per-request EmbeddingGemma 2 image budget, streams Qwen-Image weights from safetensors files and tunes Qwen3.8-27B verification GEMMs. None touches our Flash-Next configuration. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.28.0).

### October 31 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. MemAvailable was about 121 GiB before each start and after each stop, with Unevictable 32 KiB and kernel GTT about 0.6 GiB once stopped. `tests/update.sh`, `python tests/run.py` and `git diff --check` passed. `bin/npu-manifest.sh` left all 166 NPU file records unchanged. The v0.18.22 fabric-clock helper has the same SHA-256 as the installed one, and host XRT 2.21.75 meets 0.18.20's floor.

| Check | Halogen 0.18.22 | Gufo 0.28.0 |
|---|---|---|
| Ready and a chat generation | Pass | Pass |
| `tests/live.py`, including the forced tool call | Pass, 4 fragments | Pass, 4 fragments |
| Allowlisted names on `/metrics` | 31 of 31 | 15 of 15 |
| Startup GPU allocation | 78.3 GiB, as on 0.18.17 | 89.10 GiB, as on 0.26.0 |

Halogen now also exports `halogen:strict_tool_requests_total` and `halogen:strict_tools_unenforced_total`, and Gufo exports `gufo_spec_lookup_tokens_total` and `gufo_spec_lookup_accepted_tokens_total`. All four are now collected: Halogen's in a strict-tools dashboard panel, Gufo's as lookup series on the speculative throughput chart. Halogen logs a FastAPI `on_event` deprecation warning from its own `serve_api.py`, which is harmless. Gufo 0.28.0 still logged `--cache-disk-staging-bytes` as ignored, with a 1 MiB staging capacity, as every release since 0.15.0 has. The launcher no longer passes it, and `status` no longer reports a staging limit. NPU models, images, Pi sessions, cache restoration, deep-prefill cancellation and performance benchmarks were not exercised.

### Halogen image input

The October 31 changes also make Halogen's vision tower available. `config/halogen-files.tsv` now lists `qwen38-flash-next-vision.hgn` (897,916,416 bytes) at the pinned model revision, and `env VISION=on bin/run.sh halogen start` passes it as `HALOGEN_VISION_TOWER`. Without it the launcher passes no tower, `/health` reports `vision.enabled: false`, and an image request gets a 400 naming the flag. `VISION=on` is refused for Gufo. `status` now parses the startup allocation line the tower changes.

Checked on October 31 at native context with MTP on:

| Check | Halogen 0.18.22, `VISION=on` |
|---|---|
| Startup allocation | 79.2 GiB, of which 0.8 GiB is the tower, against 78.3 GiB without it |
| First image | About 1 GiB less MemAvailable and 0.35 GiB more GTT, the tower's scratch |
| 1280x800 test image, buffered | 2.9 seconds, 1,034 prompt tokens. Transcribed "ORCHID 4471" and "blue square below" exactly and named both shapes' colors and sides, but placed the caption below the square instead of above it |
| Same request, streamed | 0.9 seconds with the image prefix reused, text identical to the buffered reply |
| `tests/live.py` | Pass, 4 fragments |
| Default start | `vision.enabled: false`, 78.3 GiB, a valid image refused with a 400 |

That start also logged Halogen's warning that the host had only 734 MiB of contiguous free 2 MiB blocks; see the README on compacting memory. Large or many images, image tool calls, schemas on image requests and Pi image input were not exercised.

## October 29 update

`bin/update.py` pulled Halogen 0.18.18 and Gufo 0.27.0 by digest and atomically updated their image and version pins. Strixite 0.5.0 was already current. Model revisions and launch settings are unchanged. No inference engine was running before the update. The new pins are installed but not locally validated for inference; see [the checks and remaining validation](#october-29-checks-and-remaining-validation).

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.17 | 0.18.18 | `sha256:d6cb2a7d20211da675cd1f104a02f4bf4cb60e29afffbaadf8b0d495d332cc8a` |
| Gufo | 0.26.0 | 0.27.0 | `sha256:af997f31d5a825ad02fd44cbb6744e71a21df6149c02c5ed3bb0bb843b3f0013` |

The images advertise revisions Halogen `d2c67670fe03` and Gufo `de15fdb91f6992f09a2514dabd6d6a8e5f8a2efc`. The advertised revisions were not independently compared with the shipped binaries. Previous image digests remain in the October 27 and 28 records; no image cleanup or prompt-cache rotation was performed.

### What changed upstream

- **Halogen 0.18.18** preserves cached prompts when Claude Code loads deferred tools, including MCP tools; fixes admission of short requests after a paused reply changes state during a long prefill (#214); and preserves literal closing tool tags inside string arguments (#216). It loads ggml-org's `IQ4_NL` GGUF with its `Q4_0` lookup table (#217), suppresses a noisy second-token progress log and improves model links. Upstream states unchanged Flash checkpoints, speed and temperature-zero output apart from the fixes. Our native `.hgn` checkpoint needs no replacement. [Tagged changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.18/CHANGELOG.md).
- **Gufo 0.27.0** adds per-request disk-persistence control and generated-token probabilities. It bounds draft-ID remapping and block selection, preserves YaRN during batched MTP cache catch-up, fixes Q8_0 inject/alpha/beta execution and prefill scratch sizing, and retries failed unbuffered weight reads through buffered reads. Per-stream Flash-Next scratch now grows from smaller blocks. Prefill changes retain fused attention beyond 262,144 visible tokens and combine small K-quant GEMM work into one masked pass. MiniMax H3 gains Windows support and its Windows archive packaging is fixed. These are publisher changes, not local speed or memory measurements. [Release notes](https://github.com/gufo-org/gufo/releases/tag/v0.27.0).

### Features we do not use or validate yet

| Feature | Current local handling | What remains |
|---|---|---|
| Gufo per-request disk opt-out | Pi does not send `cache_persist`; normal disk caching stays enabled. `supportsStore: false` in the profile concerns OpenAI `store`, not this flag. | Decide whether an opt-out belongs in a separate profile or per-request control, then check the transmitted flag and disk writes. |
| Gufo generated-token probabilities | Pi, `tests/live.py` and the dashboard neither request nor display them. | Use a direct API request or add client support when needed; verify streaming and buffered responses. |
| Halogen literal tool-tag arguments | The fix applies automatically to our Chat Completions route. The live test assembles strict JSON but uses only a simple `status` argument. | Exercise file/heredoc arguments containing closing tags, streamed and buffered, without executing the returned calls. |
| Halogen deferred tool-search cache reuse | Our documented client is Pi over Chat Completions, not Claude Code's deferred-tool Messages flow. No `ENABLE_TOOL_SEARCH=false` workaround is configured in this repo. | A Claude Code session that loads MCP tools incrementally must validate cache reuse separately. |
| Halogen pause/resume scheduling during long prefill | One slot, automatic reply keeps and upstream retry-grace defaults remain. The live test checks disconnect-to-idle within 30 seconds. | Retry resumption and short-request admission beside deep prefill are not covered by that test. |
| Halogen official GGUF loading | The launcher selects the existing native `.hgn` package; it exposes no GGUF selection. | An explicit alternative-model trial would need pinned files, a launcher change and validation. |
| Gufo YaRN and attention above native context | The launcher caps context at 262,144 and does not enable YaRN. | Extended-context quality, memory and MTP catch-up remain untested; the new beyond-native attention path is outside our configuration. |
| Other Gufo routes and controls | No MiniMax/Windows deployment, embedding service, image/audio embedding inputs, `/apply-template` client, or RAM-cache-off mode is configured. These include still-unused additions from earlier releases. | Provision and validate separately if needed; this update adds no new models, routes to Pi, or launcher controls. |

For direct Gufo Chat Completions requests, `"cache_persist": false` suppresses that request's disk checkpoints. It still allows RAM reuse and reading existing disk checkpoints; a later unflagged request with the same prefix can persist its own state. Omitted/null defaults to true, and the applied boolean is echoed in responses. This is not cache deletion or a private-session guarantee. The installed Pi 1.4.0 source forwards arbitrary `samplingParams` into Chat payloads, so the flag could be configured there, but that path was source-inspected only and the checked-in/live profiles were not changed. [Gufo prompt-cache contract](https://github.com/gufo-org/gufo/blob/v0.27.0/docs/SERVER.md#prompt-cache).

Gufo Chat requests accept `"logprobs": true` and optional `"top_logprobs": 0..20`; results appear in each choice's `logprobs.content`, including streamed chunks. They describe generated tokens using raw target-model probabilities before sampling controls, not prompt tokens, and add work when requested. Responses uses `include: ["message.output_text.logprobs"]` for visible output. [Gufo probability contract](https://github.com/gufo-org/gufo/blob/v0.27.0/docs/SERVER.md#generated-token-log-probabilities).

### Model, memory and cache implications

- **Existing quantization.** Header inspection of the selected Gufo GGUFs found all 168 trunk inject/alpha/beta tensors already F32, and two Q8_0 inject tensors in the MTP sidecar. The fix does not require replacing the trunk weights. It also changes the draft inject execution path, so unchanged output is not assumed. The upstream warning excludes the official MTP inject tensors. [Q8_0 fix](https://github.com/gufo-org/gufo/commit/7b94a6a3fc52de630c15a822a0659a3e25f46bf7).
- **Scratch memory.** Gufo's per-stream scratch starts at 16 MiB instead of 256 MiB and grows in blocks retained for stable graph addresses. That may reduce small draft-stream overhead; it is not a fixed total-memory saving or evidence that near-capacity workloads fit. [Allocation change](https://github.com/gufo-org/gufo/commit/1a6655fcb1c63f7e1e8aae7394e9c903b25ad91f).
- **Cache compatibility.** Neither release announces a cache-format migration. No cache files were removed or archived, and cross-version restoration remains untested. Halogen's build-specific namespaces can leave old directories consuming space outside the new namespace's 16 GiB limit.
- **Monitoring.** Existing allowlists and panels are unchanged. They do not collect Gufo's persistence acknowledgement or token probabilities. The new images' native metric endpoints and Prometheus scrapes still need checking.

### October 29 checks and remaining validation

All three configured digests are present locally with matching OCI versions and Linux AMD64 metadata. `bin/npu-manifest.sh` reran against the new Halogen image: all 166 selected file records are unchanged, so no NPU weight refresh is required. The offline `tests/update.sh` and `python tests/run.py` checks passed without warnings, covering update transactions and launcher policy rather than compatibility with the new binaries. `git diff --check` passed. The update leaves weights, live Pi files and host settings unchanged. The versioned Halogen fabric-clock helper has SHA-256 `0dbd47c15f1002e0a8997ec7070e96f3e009125068eab8eccbbd49424a594f5a`, identical to the installed helper; no host-script replacement is needed.

Live checks were deferred: before pulling, MemAvailable was about 80 GiB, falling to about 79 GiB during the pull. Previous native-262144 startup allocations were 78.3 GiB for Halogen and 89.10 GiB for Gufo, with roughly 108 GiB available before those rollouts. These are different accounting views, not an exact admission formula, but leave insufficient conservative headroom for this validation. No applications were closed or host memory settings changed to force the tests.

Once headroom is restored, start each updated engine alone at native context with MTP, check readiness and a real generation (`bin/run.sh ENGINE start --wait`, `bin/run.sh ENGINE smoke`), run `python tests/live.py ENGINE`, inspect startup warnings and the metric allowlist, then stop and verify memory release before switching. Halogen NPU requests also need a separate check if used. The last successful baseline checks remain Halogen 0.18.17 on October 27 and Gufo 0.26.0 on October 28. New-feature cases listed above, Pi sessions, cache restoration, deep-prefill cancellation and performance benchmarks were not exercised on the October 29 pins.

## October 28 update

`bin/update.py` pulled the new Gufo image by digest and atomically updated its image and version pins. Halogen 0.18.17 and Strixite 0.5.0 were already current. Model revisions, launch settings, live Pi files and host settings remain unchanged. The release notes are publisher claims; the [local checks](#october-28-local-checks) follow.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Gufo | 0.25.0 | 0.26.0 | `sha256:c0df630a7048fed5722e19d5f031464b0fb04156071a0a3191dff226c14cd91e` |

The image advertises revision `78d741856d0063825482660e1b1081184419c7a8`, not compared with public source.

### What changed upstream

**Gufo 0.26.0** removes a lossy chunked DeltaNet prefill for qwen-flash (#850) and adds a faster chunked prefill with stream overlap (#758). The notes do not say which earlier releases used the lossy path, so earlier Gufo results may or may not be affected. It keeps Qwen weights in device memory when the heap has room (#708), accepts more than 128 function tools, drains a request before the loading responder closes, and adds native audio embeddings, llama-server's `/apply-template`, a way to turn the RAM cache off through `--cache-ram-bytes` and EmbeddingGemma 2 prompt selection by name. None mentions a cache format change.

### Launch and model changes

- **No launcher change.** The existing Gufo flags were accepted. The new features are unused.
- **Updater output.** `bin/update.py` now prints release notes only for engines whose pin changes. `tests/update.sh` checks that a current pin prints none and that outdated pins print the right releases.

### October 28 local checks

Gufo was started alone at native 262144 context with MTP on, then stopped. MemAvailable was 108 GiB before the start; after the stop it was 114 GiB, Unevictable 0.1 MiB and kernel GTT 1.8 GiB.

| Check | Gufo 0.26.0 |
|---|---|
| Ready and a chat generation | Pass |
| `tests/live.py` | Pass, 4 fragments |
| Allowlisted names on `/metrics` | 15 of 15 |
| Startup GPU allocation | 89.10 GiB, against 89.09 GiB on 0.25.0 |

- **Weights in device memory.** The startup allocation and MemAvailable while serving, about 22 GiB, are unchanged from 0.25.0, so #708 changed nothing visible at this context.
- Gufo still logs `option_ignored` for `--cache-disk-staging-bytes`.

Not exercised: deep prefill, where #850 and #758 apply, and its speed or output against 0.25.0; Pi sessions; cache reuse across the upgrade; the new embedding, audio and template features.

### Image cleanup

The superseded Gufo 0.25.0 image was removed by digest without force. No container used it. Podman's image store fell from 17.25 GB to 11.89 GB. Rolling back requires pulling the previous digest in the October 27 table again.

Source: [Gufo 0.26.0](https://github.com/gufo-org/gufo/releases/tag/v0.26.0).

## October 27 update

`bin/update.sh` pulled all three new images by digest and atomically updated their image and version pins. Model revisions, live Pi files and host settings remain unchanged. The release notes were printed by the updater and are publisher claims; the [local checks](#october-27-local-checks) follow.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.14 | 0.18.17 | `sha256:e30d6bf9a325d75fb4904c108745df7d77dc8e25ae3b2ce9b9007e55d70757d7` |
| Gufo | 0.23.0 | 0.25.0 | `sha256:27552f26358eb6e245d8f8d060ff91793a34df0db8af708265e024abe79cba44` |
| Strixite | 0.4.0 | 0.5.0 | `sha256:f0d3211f05c65036673d00bcf9daa69e83fe7ea12018c9b4810cd57ba7568293` |

The images advertise revisions Halogen `8a87b980bf0d`, Gufo `16e8ed477710914481d65702acc1e67a86aede32` and Strixite `b175d27`; none was compared with public source.

### What changed upstream

- **Halogen 0.18.15** turns on the reply-end keep (`HALOGEN_FORK_MAP=auto`) and short NPU requests between a long NPU job's steps (`HALOGEN_NPU_SPLICE`) by default. It adds an answer guard that keeps long answers from ending inside a code block or on a heading (`HALOGEN_ANSWER_GUARD`), an out-of-memory score of 500 for its processes, a startup count of NPU model host memory and a 4 GiB host-memory floor for the NPU engine. A client that leaves while queued is no longer prefilled (#204), a speech request the NPU cannot fit no longer stops every NPU model, and `/detokenize` no longer stalls the server. **0.18.16** turns the automatic keep off by default again after a stall of up to ten minutes (#207) and a fault in sliding a conversation aside (#208). **0.18.17** stops a full KV pool from writing one conversation's turn over rows another kept, which with any keep in use could answer with another conversation's turn (#208), stops a resumed conversation waiting on its own kept reply (#207), accepts Claude Code's `tool_reference` blocks on `/v1/messages`, parses tool-call markup inside string arguments as written and reports input modalities on `/v1/models`. The Flash checkpoints are unchanged.
- **Gufo 0.24.0** accepts image inputs for embeddings and repeated `--served-model-name`, accepts neutral llama.cpp sampler fields and runs EmbeddingGemma 2 attention on matrix cores. **0.25.0** bounds Qwen image resolution for `detail: low`, truncates over-length embedding inputs on request, batches concurrent embeddings and fills Qwen's device-resident weights from the shard file (#794). A Qwen cache-boundary change was added and reverted in the same release. None mentions a cache format change.
- **Strixite 0.5.0** serves several conversations at once (`--total-slots`, default 2) with batched decode, maps K/V pages as conversations grow and never releases them before restart, and states 10 to 12% faster prefill and flat to 4% faster decode. It adds `--chunk-shared` and `--log-level` and states that prompt-cache entries from 0.4 stay valid.

### Launch and model changes

- **Strixite slots.** The launcher kept one conversation at a time by default. Offline checks covered the default and overrides up to eight slots.
- **Halogen keep.** The launcher still sets `HALOGEN_FORK=1` and `HALOGEN_FORK_MAP=auto`, so 0.18.15's and 0.18.16's default changes do not apply here, and 0.18.17's two keep fixes do. The log confirms at most four automatic keeps. The answer guard and NPU splice keep their new upstream defaults.
- **NPU models.** `bin/npu-manifest.sh` reran against the 0.18.17 image; `config/npu-files.tsv` is unchanged. The fabric-clock script at `v0.18.17` is byte-identical to the installed one.
- **Dashboard.** All allowlisted metric names are still exported. Strixite adds `strix_slots`, `strix_verify_batches_total` and `strix_verify_batch_runs_total`, which the allowlist drops.

### Cache compatibility

- **Halogen** 0.18.17 opened new cache directories. 0.18.14's two, about 0.2 GiB and fingerprinted with its engine build, were deleted.
- **Gufo** cache reuse across the upgrade was not checked.
- **Strixite** started with an empty cache directory, so the stated 0.4 compatibility was not exercised.

### October 27 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. MemAvailable was 108 GiB before the first start. After each stop it was 114 to 115 GiB, Unevictable at most 0.3 MiB and kernel GTT about 1.6 GiB, and the fabric clock was back on `auto`.

| Check | Halogen 0.18.17 | Gufo 0.25.0 | Strixite 0.5.0 |
|---|---|---|---|
| Ready and a chat generation | Pass | Pass | Pass |
| `tests/live.py` or `tests/strixite_live.py` | Pass, 4 fragments | Pass, 4 fragments | Pass, 22 fragments, release 0.252 s |
| Allowlisted names on `/metrics` | 31 of 31 | 15 of 15 | 33 of 33 |
| Startup allocation | 78.3 GiB | 89.09 GiB on the GPU | 79.3 GiB of GPU buffers |

- **Halogen NPU.** Halogen started with `qwen3-tts-1.7b-customvoice`, `decider-0.8b` and `d3-lite`, checked their files against the image's record and stated up to about 12.2 GiB of host memory for them, with no warning that the host could not hold them. The 1.7B spoke 7.7 s of 24 kHz audio with `instructions` in 7.0 s. A `decider-0.8b` choice through `/v1/chat/completions` took 0.88 s alone and 0.11 s while a 13 s speech request ran, so the splice let it in. It routed a cracked phone screen to `technical`, not `repairs`; the prompt differed from October 24's. A decision without a question in the system message or schema description gets a 400.
- **Strixite slots.** With `SLOTS=2` the server reported `strix_slots 2` and 80.2 GiB of GPU buffers, 0.9 GiB more than one slot, and MemAvailable after loading fell from 27.1 to 26.2 GiB. Two concurrent requests both completed in two batched verify runs.
- **Host memory.** Halogen warned that 14 to 17 GiB of host RAM was in use before it started and that only 237 to 274 contiguous 2 MiB blocks were free. Startup took about 28 s and the checks were unaffected.
- **Gufo** still logs `option_ignored` for `--cache-disk-staging-bytes`.

Not exercised: Strixite image input; Pi sessions on the new versions; prompt-cache restoration across the upgrade; Prometheus scrapes and the rendered dashboard, as monitoring was stopped; Halogen's answer guard reaching its case, the keep under a full KV pool and the out-of-memory path; Gufo's embedding changes; two Strixite slots at depth; prefill or decode benchmarks. Strixite is not in use, so further Strixite testing, including `SLOTS=2` in a Pi session, is deferred.

### Image cleanup

The superseded Halogen 0.18.14, Gufo 0.23.0 and Strixite 0.4.0 images were removed by digest without force. No container used them. Podman's image store fell from 19.3 GB to 15.34 GB. Rolling back requires pulling the previous digests in the October 24 table again.

Sources: [Halogen changelog at v0.18.17](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.17/CHANGELOG.md), [Gufo 0.24.0](https://github.com/gufo-org/gufo/releases/tag/v0.24.0) and [0.25.0](https://github.com/gufo-org/gufo/releases/tag/v0.25.0), [Strixite 0.5.0](https://github.com/shawnshekari/strixite/releases/tag/v0.5.0).

## October 24 update

`bin/update.sh` pulled the new Halogen and Gufo images by digest and atomically updated their image and version pins. Strixite `latest` still resolves to the pinned 0.4.0 digest. Model revisions, launch settings, live Pi files and host settings remain unchanged. The release notes were printed by the updater and are publisher claims; the [local checks](#october-24-local-checks) follow.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.13 | 0.18.14 | `sha256:e0c1d1b48e07c8acdd204fbdbafbb421a395a73cf704271845a1846ad1fd767f` |
| Gufo | 0.20.0 | 0.23.0 | `sha256:ec8c3f0bf06100304f5105590cfe98d62bf21ff133e8c2dea95955eb4028ddb2` |
| Strixite | 0.4.0 | 0.4.0 | `sha256:34c7fdd7253456aa39920f7bf074b87e08ab8663c8c6da5bac1f4a7813ebf191` |

The images advertise revisions Halogen `9a80df1a2e68` and Gufo `1fafd5ad633a2934d32a2c227aa8951fa5ab22bf`; neither was compared with public source.

### What changed upstream

- **Halogen 0.18.14** adds text to speech on the NPU with Qwen3-TTS-12Hz CustomVoice 0.6B and 1.7B on `/v1/audio/speech`; other NPU requests wait while one speaks. When the prompt cache lowered a request's `max_tokens`, the answer can now grow into free or idle cached memory (`HALOGEN_POOL_GROW`, on by default). Opt-in `HALOGEN_NPU_SPLICE=1` runs short NPU requests between a long one's steps. Generation is stated to be a little faster, the Flash checkpoints are unchanged and temperature 0 output is byte-identical to 0.18.13. The `decider-0.8b`, `d3-lite` and `d3-nano` sets were republished.
- **Gufo 0.21.0** adds opt-in YaRN context extension for qwen-flash and cheaper Flash-Next sampled decoding. **0.22.0** frees RAM before writing oversized cache checkpoints to disk, gives each HIP stream its own qfn_mmq scratch arena, fixes the BF16 indexer sum order and accepts standard image `detail` values. **0.23.0** serves EmbeddingGemma 2 on `/v1/embeddings`, maps weights through a new file layer and lets lone or constrained greedy requests use the small MTP draft head. None mentions a cache format change.

### Launch and model changes

- **No launcher change.** The launcher sets neither `HALOGEN_POOL_GROW` nor `HALOGEN_NPU_SPLICE`, keeping upstream defaults. Gufo's YaRN and embedding features are unused.
- **NPU models.** `bin/npu-manifest.sh` reran against the 0.18.14 image, dropping `d3-nano` and adding `qwen3-tts-0.6b-customvoice` and `qwen3-tts-1.7b-customvoice`, 26 files each. The `d3-lite`, `d3-nano` and `decider-0.8b` directories, 8.0 GiB, were deleted, then `bin/models.sh download npu` fetched and verified `d3-lite`, `decider-0.8b` and both speech models, 15.7 GiB together. The fabric-clock script at `v0.18.14` is byte-identical to the installed one.
- **Fabric-clock sudoers rule.** The rule now names the script without arguments, so `status` also runs without a password. The script accepts only `hold`, `release` and `status`.
- **Dashboard.** Neither engine exports a new metric name, so the allowlists and panels are unchanged.

### Cache compatibility

- **Halogen** 0.18.14 opened new cache directories. 0.18.13's held only its fingerprint and was deleted.
- **Gufo** cache reuse across the upgrade was not checked.

### October 24 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. After each stop MemAvailable was about 115 GiB and Unevictable 0.1 MiB, and the fabric clock was back on `auto`.

| Check | Halogen 0.18.14 | Gufo 0.23.0 |
|---|---|---|
| Ready and a chat generation | Pass | Pass |
| `tests/live.py` | Not run | Pass |
| Allowlisted names on `/metrics` | 31 of 31 | 15 of 15 |

- **NPU.** Halogen started with `qwen3-tts-1.7b-customvoice`, `decider-0.8b` and `d3-lite`, then again with `qwen3-tts-0.6b-customvoice` alone, and checked their files against the image's record. Both deciders routed a cracked-screen question to `repairs`, in 0.64 s and 0.36 s. The 1.7B spoke 9.4 s of 24 kHz audio with `instructions` in 8.6 s and streamed 3.0 s of `pcm` in 2.8 s; the 0.6B spoke 9.8 s in 6.5 s and refused `instructions` with a 400, as documented.
- **Host memory fragmentation.** Halogen warned at start that the host had only 327 contiguous 2 MiB blocks free (654 MiB). Start-up and the checks were unaffected.
- **Gufo** still logs `option_ignored` for `--cache-disk-staging-bytes`. Its readiness route is `/ready` on port 8080; a check polling Halogen's port mistook a healthy start for a hang.

Not exercised: Strixite, already current; Prometheus scrapes and the rendered dashboard, as monitoring was stopped; Pi sessions on the new versions; `HALOGEN_POOL_GROW` reaching its case; `HALOGEN_NPU_SPLICE`; speech beside a streaming guard; Gufo YaRN and embeddings; prefill or decode benchmarks.

### Image cleanup

The superseded Halogen 0.18.13 and Gufo 0.20.0 images were removed by ID without force. No container used them. Podman's image store fell from 18.86 GB to 15.34 GB. Rolling back requires pulling the previous digests in the October 21 table again.

Sources: [Halogen changelog at v0.18.14](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.14/CHANGELOG.md), [Halogen NPU documentation at v0.18.14](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.14/docs/NPU.md#text-to-speech), [Gufo 0.21.0](https://github.com/gufo-org/gufo/releases/tag/v0.21.0), [0.22.0](https://github.com/gufo-org/gufo/releases/tag/v0.22.0) and [0.23.0](https://github.com/gufo-org/gufo/releases/tag/v0.23.0).

## October 21 update

`bin/update.sh` pulled the new Halogen and Gufo images by digest and atomically updated their image and version pins. Strixite `latest` still resolves to the pinned 0.4.0 digest. Model revisions, launch settings, live Pi files and host settings remain unchanged. The release notes were printed by the updater and are publisher claims; the [local checks](#october-21-local-checks) follow.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.11 | 0.18.13 | `sha256:2e98dc53ed4a43b5600b11a80852eedfa573f4ffc3f10c64da01245f2a3217fc` |
| Gufo | 0.18.0 | 0.20.0 | `sha256:7d634b171e67dbe4377655b514aa4828dd36e137d187804e11a049bacd8bfd07` |
| Strixite | 0.4.0 | 0.4.0 | `sha256:34c7fdd7253456aa39920f7bf074b87e08ab8663c8c6da5bac1f4a7813ebf191` |

The images advertise revisions Halogen `a00875cbb6d1` and Gufo `0c03748a271eab895befc0d2343aa50ca4b6d836`; neither was compared with public source.

### What changed upstream

- **Halogen 0.18.12** states faster prefill on both checkpoints, cheaper multi-draft verification and read-ahead on hosts with the IOMMU off. It adds `/v1/images/edits` with up to four pictures, the `halogen:gpu_queues_evicted_seconds_total` metric and `evicted_ms` on each request log line, and copies prompt-cache data through a pinned staging buffer (`HALOGEN_CACHE_STAGE=2`, default), which upstream says halves the time lost when the driver evicts GPU queues.
- **Halogen 0.18.13** turns on `HALOGEN_ADMIT_SPLICE_MS=500`, so streaming replies keep moving while a long prompt is read in, and `HALOGEN_ADMIT_NEST=1`, so a request of up to 1,024 new tokens starts during another request's long prompt. Nesting holds about 0.33 GiB more pinned host memory and 32 MiB of GPU memory from start-up. An NPU fault now answers 503 and restarts the NPU engine, up to `HALOGEN_NPU_RESTARTS` times (default 3), instead of refusing later requests or stopping the container. Both releases state the Flash checkpoints are unchanged and temperature 0 output is byte-identical to the previous release.
- **Gufo 0.19.0** adds `/props` with model, build, context, sessions and vision, lets sampled requests use the small MTP draft head on multi-session servers and fixes the q8_1 block sum in qwen-flash (#667). **0.20.0** adds Qwen 27B AR and DFlash2 cache continuation, answers `Expect: 100-continue` before reading the body, no longer reports whitespace between parallel tool calls as content and speeds up cache lookups and Flash-Next projections. Neither mentions a cache format change.

### Launch and model changes

- **No launcher change.** The admission defaults suit this launcher's single slot and need no setting; `HALOGEN_ADMIT_SPLICE_MS=0` and `HALOGEN_ADMIT_NEST=0` would restore 0.18.11's behavior. Gufo's sampled MTP change applies to multi-session servers; this launcher runs one session.
- **NPU model sets republished.** `bin/npu-manifest.sh` reran against the 0.18.13 image with the same seven models. 103 files changed contents at unchanged paths, 4 were added (`consts.hnpb` files for `d3-lite`, `d3-nano`, `embeddinggemma-2` and `wemm-embedding-4b`) and 27 are unchanged. The 103 superseded files, 1.7 GB, were deleted after each matched its previous SHA-256, then `bin/models.sh download npu` fetched and verified the new ones. `HALOGEN_DOWNLOAD` stays unset. The fabric-clock script at `v0.18.13` is byte-identical to the installed one.
- **Dashboard.** `halogen:gpu_queues_evicted_seconds_total` joined the Halogen allowlist, with a stall-share chart and a since-start total; see [Halogen monitoring](halogen-monitoring.md#what-each-measurement-means). The other new or still-excluded Halogen names, including `halogen:build_info`, stay out. Gufo exports no new metric names.

### Cache compatibility

- **Halogen** 0.18.13 opened a new cache directory. 0.18.11's, 2.3 GiB, was then deleted with the engine stopped.
- **Gufo** cache reuse across the upgrade was not checked.

### October 21 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped. After Halogen stopped, MemAvailable was 115 GiB and Unevictable 0.1 GiB with the fabric clock released; after Gufo stopped, MemAvailable was 116 GiB and GTT 1.5 GiB with monitoring running.

| Check | Halogen 0.18.13 | Gufo 0.20.0 |
|---|---|---|
| Ready and `smoke` | Pass | Pass |
| `tests/live.py` | Pass | Pass |
| Allowlisted metrics stored by Prometheus | 31 of 31 | 15 of 15 |

- **GPU queue stalls.** The new counter read 30.9 s at the first scrape after start-up and 36.0 s after the live tests, so this host does evict the engine's GPU queues, mostly while loading.
- **NPU.** Halogen started with `decider-0.8b`, `embeddinggemma-2` and `qwen3guard-stream-0.6b`, checked their republished files and that of their `qwen3-embedding-0.6b` devices against the image's record and held and released the fabric clock. A two-input `embeddinggemma-2` request returned 768-dimension vectors in 0.25 s.
- **Gufo** still logs `option_ignored` for `--cache-disk-staging-bytes`. `/props` reported `0.20.0 (0c03748)`, one slot, 262144 context and no vision.

Not exercised: Strixite, already current; Pi sessions on the new versions; concurrent requests that would use splicing and nesting; the NPU restart path; multi-picture image edits; a decider request; the rendered dashboard; prefill or decode benchmarks.

### Image cleanup

The superseded Halogen 0.18.11 and Gufo 0.18.0 images were removed by ID without force. No container used them. Podman's image store fell from 16.38 GB to 12.86 GB, as the new images share most layers. Rolling back requires pulling the previous digests in the October 19 table again.

Sources: [Halogen changelog at v0.18.13](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.13/CHANGELOG.md), [Gufo 0.19.0](https://github.com/gufo-org/gufo/releases/tag/v0.19.0) and [0.20.0](https://github.com/gufo-org/gufo/releases/tag/v0.20.0), [Gufo server documentation at v0.20.0](https://github.com/gufo-org/gufo/blob/v0.20.0/docs/SERVER.md).

## October 19 update

`bin/update.sh` pulled all three new images by digest and atomically updated their image and version pins. The Strixite model revision moved to add its vision files. Halogen and Gufo model revisions and host settings remain unchanged. In the live Pi `models.json`, only the Strixite model's `input` changed, to text and image, with a backup beside it. The release notes were printed by the updater and are publisher claims; the [local checks](#october-19-local-checks) follow.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.3 | 0.18.11 | `sha256:a5797467d2bff173e0c661d9700292bd55eac305faff68c86261ae35385ad6ad` |
| Gufo | 0.15.0 | 0.18.0 | `sha256:4d784ef0043efe8ca07b8e7d519903a14345b068be2b4762c4896eb449704e81` |
| Strixite | 0.2.4 | 0.4.0 | `sha256:34c7fdd7253456aa39920f7bf074b87e08ab8663c8c6da5bac1f4a7813ebf191` |

The images advertise revisions Halogen `44d9515841f5`, Gufo `6c682a2b79109591bc57b1b951f1a2413a549723` and Strixite `62ef009`; none was compared with public source.

### Launch changes

- **8-bit KV cache by default.** Halogen gets `HALOGEN_KV8=1` (new in 0.18.9, opt-in upstream) and Strixite `--kv-cache q8` (its own default since 0.4.0). Both also supported a 16-bit cache. Halogen's notes state perplexity moved by -0.3% to +0.5%, planted-fact retrieval at 128k and 250k matched, and decode is 0.2 to 1.9% slower; with drafting on, greedy text can differ from the 16-bit cache's. It cannot be combined with `HALOGEN_COMPOSABLE_CONTEXT=1`, which the launcher does not set.
- **Strixite images on by default.** `STRIXITE_REVISION` moved from `e0be897` to `b64f3a6`, which adds `vision.strixw` (898,331,648 bytes) and `Qwen3.8-Flash-Next/preprocessor_config.json`. The hashes of the six existing files are unchanged. The Strixite Pi profile listed `image` input.
- **NPU models recorded.** `bin/npu-manifest.sh` reran against the 0.18.11 image. The five existing models' records are unchanged, and `d3-lite` and `d3-nano` (vLLM Semantic Router's Decision 3.0 models, 21 files each, 5.9 GB together) were added and downloaded. Neither is in the dashboard's NPU set; their use is undecided.
- **Not adopted.** Halogen's vision tower and Gufo's projector remain undownloaded. Halogen's grammar drafter, MTP gate, sampled-depth and cache-eviction changes are defaults and need no launcher setting. The `UD-Q4_K_XL` concurrency issue Halogen lists affects GGUF files on Halogen only; this launcher gives Halogen its native checkpoint and Gufo one slot. The fabric-clock script at `v0.18.11` is byte-identical to the installed one.

### Cache compatibility

- **Halogen** 0.18.4 changed the prompt computation order, so disk entries from 0.18.3 are not reused. 0.18.11 opened a new cache directory; four older configurations' directories, 34.0 GiB, were left in place. `HALOGEN_CACHE_PRUNE_OLD=1` would remove them at the next start.
- **Strixite** 0.4.0 dropped its 0.2.4 prompt-cache entries at startup, logging one `prompt cache: dropping` line each, because their fingerprint lacks `kv8`.
- **Gufo** 0.18.0 notes mention no cache format change. Reuse across the upgrade was not checked.

### October 19 local checks

Each engine was started alone at native 262144 context with MTP on, then stopped; afterward MemAvailable returned to about 119 GiB and GTT to 0.7 GiB.

| Check | Halogen 0.18.11 | Gufo 0.18.0 | Strixite 0.4.0 |
|---|---|---|---|
| Ready and `smoke` | Pass | Pass | Pass |
| `tests/live.py` or `tests/strixite_live.py` | Pass | Pass | Pass, disconnect release 0.253 s |
| Allowlisted metrics still exported | 30 of 30 | 14 of 14 | 33 of 33 |
| Image request | Not enabled | Not enabled | Pass: read a 640x200 card in 0.53 s, 147 prompt tokens, answering `Strix 4217` for `STRIX 4217` |

- **Halogen memory.** With the 8-bit cache, startup reported a 4.1 GiB KV pool and 78.3 GiB in all, against 7.2 and 81.4 GiB on 0.18.3 with the 16-bit cache, leaving 39.9 GiB of host memory instead of 30.6. The template check still reports 6 of 6 turn shapes and the model's own reply in 4.
- **Strixite memory.** 83.3 GiB of GPU buffers and 31.4 GiB MemAvailable after loading with vision on and the 8-bit cache, against 84.6 and 29.3 GiB on 0.2.3.
- **Gufo** still logs `option_ignored` for `--cache-disk-staging-bytes`, as on 0.15.0.
- **NPU.** Halogen started with `decider-0.8b`, `embeddinggemma-2`, `qwen3guard-stream-0.6b`, `d3-lite` and `d3-nano`, checked all their files and held and released the fabric clock; Unevictable fell back to 0.1 GiB after stop. A `/v1/systemone` choice from `d3-lite` took 0.66 s on its first call but routed a double-charge complaint to `technical` over `billing`, 0.47 against 0.45. `d3-nano` named a solid red picture red at 0.999 in 1.02 s.

Not exercised: Pi sessions on the new versions, images through Pi, larger or multi-image Strixite requests, `VISION=off` and `KV8=off` starts, long-context quality with the 8-bit caches, prefill or decode benchmarks, Halogen's new concurrent-request drafting and dashboard rendering.

### Image cleanup

The superseded Halogen 0.18.3, Gufo 0.15.0 and Strixite 0.2.4 images were removed by ID without force. No containers existed. Podman's image store fell from 21.28 GB to 12.25 GB. Rolling back requires pulling the previous digests in the October 14 table again.

Sources: [Halogen changelog at v0.18.11](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.11/CHANGELOG.md), [Halogen NPU guide](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.11/docs/NPU.md), [Gufo releases 0.15.1 to 0.18.0](https://github.com/gufo-org/gufo/releases), [Strixite 0.3.0](https://github.com/shawnshekari/strixite/releases/tag/v0.3.0), [0.3.1](https://github.com/shawnshekari/strixite/releases/tag/v0.3.1) and [0.4.0](https://github.com/shawnshekari/strixite/releases/tag/v0.4.0).

## October 14 update

`bin/update.sh` pulled the new Halogen and Gufo images by digest and atomically updated their image and version pins. Strixite `latest` still resolves to the pinned 0.2.4 digest. Model revisions, weight files, launch settings, live Pi files and host settings remain unchanged. The updater printed only the selected releases' notes during this run, so the Halogen 0.18.2 and Gufo 0.14.0 notes below were read from the publishers separately. The updater now prints the notes of every stable release after the pin, and a `--check` from the October 12 pins reproduced all four sections.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.1 | 0.18.3 | `sha256:b5c28a27c11af02fc907c9c263522f2fc9ad1bd27b470adceca081175952de32` |
| Gufo | 0.13.0 | 0.15.0 | `sha256:451341e2249d72c04f8ef159aebacbe3d14e0591888c19c77a26f3d183961936` |
| Strixite | 0.2.4 | 0.2.4 | `sha256:23411d0de807055c97ce885b0ac60cfe17609836bb0d5a5c39d3cbb891a34876` |

The release notes below are publisher claims. The [local checks](#october-14-local-checks) that follow them ran after the update, from a session not served by Halogen. The images advertise image revisions Halogen `293c940b140e` and Gufo `89d6185532ff6d5de0336000fc6ad62e869b82b6`; neither was compared with public source.

### Halogen 0.18.2 and 0.18.3

- **End-of-text handling (#173).** The model declares two end-of-text tokens and 0.18.1 stopped on one, so an affected reply ran on to `max_tokens` and returned empty or with text after the end. 0.18.3 stops on either. Nothing of that shape was seen in local sessions.
- **Queue visibility and abandoned requests.** A client that disconnects while its request is queued now leaves the queue instead of taking a slot when its turn arrives, and a request waiting more than 30 seconds logs what it waits for, again every five minutes. `/health` adds `longest_wait_s` beside `queued`, and `/metrics` adds `halogen:queue_waited_total`, `halogen:queue_wait_seconds_total`, `halogen:queue_wait_longest_seconds` and `halogen:queue_gave_up_total`, none of which the current relabel allowlist collects. The dashboard treats `/health` as a boolean only, so the added field changes nothing there.
- **Startup memory reading.** The budget now counts kernel `CmaFree` as unavailable on hosts that reserve it, so a post-restart `host memory left` figure may not be comparable with the October 12 check for that reason alone.
- **New startup line.** `HALOGEN_TEMPLATE_CHECK` defaults to `warn` and reports whether the loaded chat template re-renders a conversation the way the prompt cache needs to reuse earlier turns. The launcher sets nothing, so this line should be read after the first restart on 0.18.3.
- **Strict tool schemas (0.18.2, #147).** A tool declared `strict: true` gets a call that names one of the request's tools with arguments matching its schema, at any temperature; `HALOGEN_STRICT_TOOLS=0` accepts the field without enforcing it. Neither `bin/run.sh` nor the Pi profile sets that variable, and whether the Pi profile sends `strict` on its tools was not checked.
- **Structured output and template parsing (0.18.2).** A `response_format` schema with an open object or an array without `items` no longer stalls the server for about a minute the first time it is sent, a sampled request with a schema and tools starts its JSON as promptly as a greedy one, and chat-template markers typed inside a message, tool result or tool description now reach the model as characters rather than as the template's own markers (`HALOGEN_CLIENT_MARKERS=special` restores the previous behavior).
- **Old GPU firmware (0.18.2).** A host with GPU firmware predating 2026 no longer fails on prompts of about 70 to 2,000 tokens or on images: the server reads the firmware version and logs one line saying it runs as with `HALOGEN_QSA_FORCE_SEL=1`. This host's firmware state was not checked, so that line is worth looking for after the restart.
- **Checkpoints and cache format.** Both Halogen sections state the Flash checkpoints are unchanged and that temperature 0 output stays byte-identical to serial greedy decode. Neither mentions a prompt cache or snapshot format change, and whether the existing `/cache` contents are reused on 0.18.3 was not checked.
- **Not reachable from this launcher.** The NPU features added in 0.18.2 and 0.18.3, namely EmbeddingGemma 2 and WeMM-Embedding-4B on `/v1/embeddings`, `/v1/images/edits` and `/v1/images/variations`, the opt-in streaming guard and the longer decider texts, need NPU model names that `bin/run.sh` does not set. `max_tokens: -1`, the llama.cpp-shaped `/props`, `/slots`, `/tokenize` and `/detokenize` routes, Codex tool namespaces, opt-in `HALOGEN_FORK_MAP=auto` and the second-AMD-GPU selection including `HALOGEN_GPU_DEVICE` are likewise unused here, and the slower default NPU image generation is irrelevant without NPU image models.

### Gufo 0.14.0 and 0.15.0

- **0.14.0** wired Flash-Next serving to the component cache (#573) and added a ROCm managed-alloc fallback (#460).
- **0.15.0** pins Flash-Next cache pages without compacting host memory (#589), accepts response schemas without `additionalProperties`, accepts IPv6 listen addresses, which does not change the localhost-only endpoint used here, and speeds up wide prefill kernels for Qwen Flash (#571), a publisher performance claim that was not benchmarked locally.
- Neither release note mentions a cache or snapshot format change, so whether an existing prompt cache is reused or starts cold on 0.15.0 is unknown, as it already was for 0.13.0.

### October 14 local checks

All three engines were started one at a time at native 262144 context with `/dev/accel/accel0` newly passed in. Each passed the readiness check, `bin/run.sh ENGINE smoke` and its live API test, then released its memory on stop (GTT back to 1.5 GiB). The live tests cover a multi-turn conversation, a forced named tool, a streamed automatic tool, slot release after a short-decode disconnect and generation after that cancellation. No engine used the NPU.

- **Halogen 0.18.3.** Allocation 81.4 GiB: 62.1 GiB weights, 7.2 GiB KV pool, 12.1 GiB working memory, with 30.6 GiB host memory left. The new template check passed: "the history is reusable in 6 of 6 turn shapes and the model's own reply in 4". No old-firmware workaround line appeared. The startup also warned that 12.1 GiB of host RAM was in use before it started, which it says comes out of the file cache that serves the 47.7 GiB lookup table; prefill speed was not measured. Every previously allowlisted metric name is still exported, and the two queue metrics now collected were checked through a real scrape (see [Halogen dashboard](halogen-monitoring.md)). A request queued behind a running one, whose client hung up after six seconds, left the queue as 0.18.3 claims.
- **Halogen prompt cache.** 0.18.3 opened a new, empty cache directory under `/cache`. Earlier releases' directories, about 24 GB in four directories, are not reused and were left in place.
- **Gufo 0.15.0.** First start on this host, loading in 62 seconds. Metrics and readiness scrapes were up. 0.15.0's component cache ignores `--cache-disk-staging-bytes` and logs `option_ignored` with a 1 MiB staging capacity. The launcher still passes the flag.
- **Strixite 0.2.4.** Unchanged image, rechecked only because the launcher now passes the NPU device.

Not exercised: Pi sessions on the new versions, strict tool schemas, structured output, long-context quality, deep-prefill cancellation, prompt-cache reuse across a restart, dashboard rendering in a browser and any NPU workload.

Sources: [Halogen 0.18.2 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.2/CHANGELOG.md), [Halogen 0.18.3 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.3/CHANGELOG.md), [Gufo 0.14.0 release](https://github.com/gufo-org/gufo/releases/tag/v0.14.0) and [Gufo 0.15.0 release](https://github.com/gufo-org/gufo/releases/tag/v0.15.0).

### Reply-end reuse

After these checks, Halogen was switched to `HALOGEN_FORK=1` with `HALOGEN_FORK_MAP=auto`, new in 0.18.3. Without it, each turn reused the previous prompt from cache but processed the model's own previous reply again, reasoning included. In a recorded Pi session that was up to about 7,500 tokens per turn.

[`.scratch/fork-map/bench.py`](../.scratch/fork-map/bench.py) replays a Pi-shaped conversation at temperature 0, with tool calls, reasoning sent back and two follow-up questions, from an empty cache for each configuration. At `xhigh` effort, a follow-up question after a 1,396-token reply processed 1,430 tokens again and took 1.13 seconds to its first token without the setting. With it, a follow-up after a 1,970-token reply processed 35 tokens and took 0.23 seconds. Uncached tokens after the first request fell from 9,534 to 6,324; the remainder is new tool output. Greedy replies were not identical between the two configurations, so the turns differ in length. The two configurations were compared turn by turn rather than with a single throughput figure.

Startup allocation is unchanged at 81.4 GiB. Health, smoke, the live API test and stop passed with the setting, and `GET /halogen/handles` listed the kept `auto` states. Up to four states are kept, using about 0.9 GiB of host memory plus the pool positions they hold, at most half the pool. The startup template check reports the model's own reply as reusable in 4 of its 6 turn shapes, so some reply shapes may still be processed again. A real Pi session with the setting was not measured. Kept states are shared by every client of the port, which stays bound to localhost.

### NPU host setup

XRT was installed from the CachyOS repositories: `xrt 1:2.21.75-14.1` and `xrt-plugin-amdxdna 1:2.21.75-2.1`. Halogen names AMD's XRT 2.25 and Ubuntu's 2.21 as tested, not Arch builds. Checked before installing, the three libraries the container loads need at most `GLIBC_2.38` and `GLIBCXX_3.4.32`, within the image's glibc 2.41 and `GLIBCXX_3.4.33`, and their other dependencies are in the image. The image itself carries no XRT.

Halogen's `halogen-fabric-clock` script was taken from its `v0.18.3` tag (`deploy/host/halogen-fabric-clock`, SHA-256 `0dbd47c15f1002e0a8997ec7070e96f3e009125068eab8eccbbd49424a594f5a`). It only sets the GPU's `power_dpm_force_performance_level` to `manual` and `pp_dpm_fclk` to its top level, 2000 MHz here, or sets the level back to `auto`. Halogen says holding costs about a watt. Idle package power (`amdgpu` `PPT`, which includes the CPU), averaged over 60 seconds after 10 seconds of settling, measured 16.21 W held against 13.56 W on `auto`, then 15.35 W against 13.36 W: about 2.3 W. The boot unit was therefore not enabled; `bin/run.sh` holds the clock only while Halogen runs NPU models, through a sudoers rule for that script alone, which accepts only `hold`, `release` and `status`.

### First NPU run

The first start with NPU models exited because the container could lock only 8 MiB and the small set needs 5.2 GiB. The desktop session inherits `LimitMEMLOCK=8M` from `user@1000.service`, which also capped the launcher's `--ulimit memlock=-1:-1`. A drop-in at `/etc/systemd/system/user@1000.service.d/memlock.conf` raised it to 32 GiB, effective after a reboot. The launcher now refuses NPU models below 4 GiB, because `--rm` discards the container's own error.

Halogen 0.18.3 then started at native 262144 context with each set below, accepted the host XRT libraries and the held clock, checked every NPU file against its record and listed the NPU models in `/v1/models`. The Flash allocation stayed 81.4 GiB. `bin/run.sh halogen stop` released the clock, GTT returned to 0.5 GiB and locked memory to 0.1 GiB. A start without `NPU_MODELS` left the clock on `auto`. The kernel log showed no `amdxdna` errors. The request script is now [`tests/npu_live.py`](../tests/npu_live.py).

| Set | Host RAM used beyond Halogen without NPU | Route checks |
|---|---|---|
| `decider-0.8b`, `embeddinggemma-2`, `qwen3guard-stream-0.6b` | about 6.2 GiB, 3.4 GiB of it locked | Spam decision yes 0.992 in 0.58 s on the first call. `/v1/systemone` picked billing 0.994 in 0.11 s. Text embeddings, 768 dimensions, scored a related pair 0.87 and an unrelated one 0.60 in 0.15 s. A solid red image was closer to "a plain red picture" than to blue, 0.72 against 0.62. The streaming guard labelled the user message and six reply chunks and sent its end summary. |
| `decider-4b`, `wemm-embedding-4b` | about 8.9 GiB, 8.8 GiB of it locked | Spam decision yes 0.987 in 1.65 s. Text embeddings, 2560 dimensions, related 0.72 and unrelated 0.14. Red image closer to red, 0.44 against 0.31. Times are first calls. |

Host RAM was compared as `free` used after the route checks against a start without NPU models. Halogen's own "host memory left" figure barely changed with NPU models (37.6 and 38.1 against 38.7 GiB), so it does not show their cost.

[`.scratch/npu/slowdown.py`](../.scratch/npu/slowdown.py) alternates an uncached 26,150-token Flash prompt with a 1,024-token greedy reply, thinking off, with the NPU idle and while another client keeps it busy:

| NPU load | Rounds | NPU requests per Flash run | Flash prefill | Flash decode |
|---|---|---|---|---|
| idle | 9 | | 1,659 to 1,677 tok/s | 72.0 to 72.3 tok/s |
| `embeddinggemma-2`, 8 short texts per request | 3 | 97 to 101 | 1,624 to 1,631 (about -2%) | 68.5 to 68.8 (about -5%) |
| `decider-0.8b`, 1,500-token text | 3 | 103 to 104 | 1,609 to 1,612 (about -4%) | 67.4 to 67.5 (about -7%) |
| `decider-4b`, same text | 2 | 28 | 1,570 to 1,571 (about -6%) | 64.1 to 64.6 (about -11%) |
| `wemm-embedding-4b`, 8 short texts | 1 | 22 | 1,546 (about -7%) | 63.6 (about -12%) |

These are worst cases: the NPU never rested. Occasional helper requests cost proportionally less. Not exercised: loading both sets at once, audio embeddings, larger images, NPU memory contention between `embeddinggemma-2` and `wemm-embedding-4b`, the guard on a flagged reply, and agent or Pi workloads.

## October 12 update

`bin/update.sh` pulled the new Halogen and Gufo images by digest and atomically updated their image and version pins. Strixite `latest` still resolves to the pinned 0.2.4 digest. Model revisions, weight files, launch settings, live Pi files and host settings remain unchanged.

| Engine | Previous | Current | Current image digest |
|---|---|---|---|
| Halogen | 0.18.0 | 0.18.1 | `sha256:f0b39c8908f9897f27ab0a64e964c775e136a7cf7a1bafeb4de0c6d5d1e07e29` |
| Gufo | 0.12.0 | 0.13.0 | `sha256:e03e006da8485314e2440acbce5167c4659ef853af64ed339337f29fe43bd3b4` |
| Strixite | 0.2.4 | 0.2.4 | `sha256:23411d0de807055c97ce885b0ac60cfe17609836bb0d5a5c39d3cbb891a34876` |

Halogen 0.18.1 passed a short check at a reduced 32768 context, described below. Gufo 0.13.0 has not been started on this host: its health, generation, tools, cancellation, metrics, stop and memory release are all unexercised. Everything from the October 11 update onward describes the previous images and must not be read as results for these pins. Unless a point below says it was checked, it comes from the publishers' release notes only.

- **Halogen disconnect handling:** a reply now pauses for 20 seconds when its client disconnects, instead of stopping, and resumes if the same request is retried. `HALOGEN_RETRY_GRACE_S=0` restores the previous behavior. The launcher does not set it, keeping the upstream default. Checked locally: a paused reply keeps `/health` `in_flight` at 1 for the full 20.0 seconds when nothing else arrives, and a new request sent during the pause took the slot and answered in 0.15 seconds. The 20-second bound in `tests/live.py` therefore failed on this release and is now 30 seconds.
- **Halogen scheduling:** a short request now runs between pieces of a long prompt, and a request from a person goes ahead of queued agent turns. The Flash checkpoint is explicitly unchanged, and temperature 0 output is stated to stay byte-identical to serial greedy decode.
- **Halogen additions left off:** `prompt_cache_policy: "no_store"`, structured output above temperature 0 and the opt-in Claude Code sessions (`HALOGEN_FORK`, `HALOGEN_FORK_MAP`) are not used by the launcher or the Pi profile. The `/v1/messages` output-cap and `/v1/responses` history fixes do not touch the Chat Completions route Pi uses.
- **Gufo stall handling:** the server now exits as `device_lost` when generation stops making progress. A stall therefore ends the container instead of leaving it hung. How the launcher's status, logs and the dashboard present that exit is unverified.
- **Gufo fixes:** compatibility routes accept a boolean or null `stream`, and raw completion routes honor `cache_prompt`. The documented 128 n-gram readers for Qwen Flash are a publisher performance change, not benchmarked locally.
- **Cache compatibility:** neither release note mentions a cache or snapshot format change. Whether existing prompt caches are reused or start cold was not checked.
- **Image revisions:** Halogen advertises `b540030f8abf` and Gufo `fcf8bf706f31da3d5c79a3a7da402354cde308a7`. Neither was compared with public source.

### Halogen 0.18.1 check

Halogen was started alone with `CONTEXT=32768` rather than the native 262144, because other applications held about 25 GiB of host RAM. A fresh temporary cache kept synthetic requests out of the normal conversation cache and was removed afterward. Monitoring was not running.

| Check | Halogen 0.18.1, 32768 context |
|---|---|
| Ready, MTP on, API and engine both report 0.18.1 | Pass, engine listening after 34 seconds |
| Bounded non-thinking `ready` generation | Pass |
| Multi-turn recall | Pass |
| Forced named tool | Pass |
| Automatic streamed tool, strict assembled JSON | Pass, 4 fragments |
| Short decode disconnect and generation afterward | Pass with the 30-second bound; slot read idle at 20.0 seconds |
| Native metrics endpoint | Answers; all 28 allowlisted metric names are still exported |
| Stop and host memory release | Pass |

Halogen reported 27.4 GiB of host memory left at this context. After the stop, MemAvailable returned to about 103 GiB, above its pre-start reading, and kernel GTT to about 2.5 GiB, its level with the other applications open. About 3.9 GiB of other processes' memory was in swap afterward.

Not exercised on 0.18.1: native 262144 startup and its allocation, a Prometheus scrape through the monitoring stack, dashboard rendering, metric wire types and semantics, prompt-cache reuse from the normal cache, retry resumption of a paused reply, the new scheduling under concurrent load, and any Pi session. The endpoint also exports `halogen:build_info`, `halogen:structured_requests_total`, `halogen:draft_list_tokens_total` and `halogen:draft_list_misses_total`, which the allowlist drops; whether these are new in 0.18.1 was not checked.

### Image cleanup

The superseded Halogen 0.18.0 and Gufo 0.12.0 images were removed by ID without force. No containers existed. Rolling back requires pulling the previous digests in the October 11 table again.

Sources: [Halogen 0.18.1 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.1/CHANGELOG.md) and [Gufo 0.13.0 release](https://github.com/gufo-org/gufo/releases/tag/v0.13.0).

## October 11 update

All three upstream images were pulled by digest through `bin/update.sh`, and image and version pins were atomically updated. Model revisions, weight files, launch settings, live Pi files and host settings remain unchanged. Basic checks passed one engine at a time with native 262144 context and MTP enabled. All engines and monitoring are stopped afterward.

| Engine | Previous | Selected | Selected image digest |
|---|---|---|---|
| Halogen | 0.17.5 | 0.18.0 | `sha256:de3b47d2e5f24f98a38ba5fb66b0075b0cd8a3219c38917c78fb4bbeb42b88d9` |
| Gufo | 0.11.0 | 0.12.0 | `sha256:25c52218f494f9c35fab96184b813576d4f1e71cbe025631b106360a1d420206` |
| Strixite | 0.2.3 | 0.2.4 | `sha256:23411d0de807055c97ce885b0ac60cfe17609836bb0d5a5c39d3cbb891a34876` |

## Local adaptations

No launcher or Pi-profile migration was required. Existing localhost endpoints, supported thinking choices, sampling settings, read-only model mounts, separate caches and single-engine startup lock remain appropriate. New speech, vision, named-session and Messages features were not enabled.

`tests/live.py` now also checks an automatic streamed tool call for Halogen and Gufo, assembling argument deltas by tool index and requiring strict JSON, a successful tool-call finish and stream completion. It never executes returned calls. The existing named-tool requirement and 20-second decode-disconnect assertion remain intact. This covers Gufo's changed incremental argument delivery without a lengthy coding test. Dashboard version descriptions were refreshed; existing queries and metric allowlists remain unchanged.

### Halogen

The release fixes cache reuse when clients change or drop part of the newest message, including disk cut-back instead of writing another conversation copy. The Flash checkpoint is explicitly unchanged. Disk state uses separate engine-build namespaces, so an upgrade starts cold while previous namespaces remain on disk. The 16 GiB limit applies to the active namespace, not the whole cache directory. Normal caches were not pruned or rotated.

The new scalar counters `halogen:cache_last_message_rewrites_total` and `halogen:cache_disk_cut_back_total` were verified as counters on the real endpoint. They count resumed rewrite requests and disk cut-back events respectively, not bytes saved. Both were zero in this short check. Existing allowlists intentionally drop these optional additions; the current dashboard remains compatible without new panels.

The image advertises revision `c31448922f6e`, which was not resolvable in the public source repository during review. Public v0.18.0 resolves to `9b12eadaef73475aa77ec82122474690707c92b6`. Public release documentation and the actual image's version, health, metrics and generation were checked, but source equivalence to the advertised binary revision is not established.

### Gufo

Native tool arguments now stream incrementally. Pi already assembles OpenAI tool deltas, so no profile change was necessary. The new Flash-Next continuation adapter is not yet attached to HTTP serving; the legacy serving cache identity and snapshot payload version remain unchanged. Existing same-settings snapshots are structurally compatible, but cross-version restoration was not tested.

Snapshot capture now preserves HIP headroom and can fall back to already-budgeted host payloads. This is not a new memory-limit flag or a guarantee against host memory pressure. Retain the conservative 2 GiB RAM-cache and disk-staging limits. Upstream recommends 8 GiB staging for full-depth MTP snapshots if RAM permits. Larger budgets and full-depth restart persistence remain separate, deferred memory-policy work. Serving native context does not require changing those limits.

### Strixite

The release defaults to seven MTP drafts instead of five. Think-close-on-call is on independently of our disabled thinking nudge: it can inject a thinking closure before a tool call begun inside reasoning. This is a serving-policy change, not a replacement for strict tool-argument validation or the test sandbox. Historical coding comparisons used five drafts and no close-on-call intervention; they must not be relabeled as measurements of this release. Publisher speedup claims were not benchmarked locally.

Prefill progress is opt-in through `return_progress: true`. The Pi profile does not request it, and Pi progress rendering was not evaluated. Disk cache format and state fingerprints remain compatible with the unchanged model, MTP and YaRN baseline. Eviction writes release RAM progressively. No cache rotation is required by the source changes, and successful restoration remains unvalidated.

The real endpoint exports the additive scalar counter `strix_think_closed_for_call_total`, zero in this non-thinking API check. Existing metrics keep their accounting semantics. The current allowlist intentionally drops this optional counter. No dashboard query migration is needed.

## Basic runtime checks

Fresh temporary SSD caches kept synthetic requests out of the normal conversation caches. The model presence and size check ran at launch. The previously completed full weight hashes were not repeated. The optional existing monitoring stack ran during the checks.

| Check | Halogen 0.18.0 | Gufo 0.12.0 | Strixite 0.2.4 |
|---|---|---|---|
| Ready, native 262144, MTP on | Pass | Pass | Pass, YaRN 1 and no degradation |
| Bounded non-thinking `ready` generation | Pass | Pass | Pass |
| Multi-turn recall | Pass | Pass | Pass |
| Forced named tool | Pass | Pass | Unsupported, unchanged |
| Automatic streamed tool, strict assembled JSON | Pass, 4 fragments | Pass, 4 fragments | Pass, 22 literal-tag argument fragments |
| Short decode disconnect and generation afterward | Pass, within existing 20-second bound | Pass, within existing 20-second bound | Pass, 0.253 seconds |
| Native Prometheus scrape | Pass | Pass | Pass |
| Independent readiness probe | Not configured | Pass | Pass |
| Stop and host memory-release gate | Pass | Pass | Pass |

Strixite also passed its existing automatic tool-result follow-up and deliberate 12-token truncation inspection. The incomplete arguments were not repaired or executed. Halogen reported 81.4 GiB startup allocation, Gufo 88.48 GiB GPU allocation. These are historical startup reports, not workload peaks or additive host-memory measurements. After every stop, MemAvailable returned to approximately 119 GiB and kernel GTT to approximately 0.64 GiB before the next engine started.

At the user's request, no Pi coding loop, coding matrix, long-context request, benchmark, deep-prefill cancellation, cache-restoration test, GPU-fault test or new-feature exercise was run. The thinking-enabled Strixite close-on-call intervention was source-reviewed, not deliberately triggered. Older coding and monitoring-overhead results remain historical. Short successful operation does not establish near-capacity memory safety or unrestricted real-project tool safety.

## Podman cleanup

After successful checks and shutdown, removed the three superseded engine images, unused browser build branches and intermediates and the hello-world image. In total 23 image records were removed without force. Podman's reported shared image-store size fell from 17.62 GB to 13.66 GB, approximately 3.96 GB reclaimed. No stopped containers existed before the update, and test and monitoring containers were auto-removed on stop. Zero containers remain.

All seven current engine and monitoring pins remain locally available. The maintained Pi browser image and its required base/ancestor images remain, for 18 total image records including build ancestry. Named monitoring volumes, normal conversation caches and weights were retained. Do not blanket-prune untagged images. Digest-pinned current images also appear untagged and reclaimable. Rolling back now requires pulling the previous digest again.

## Sources

- [Halogen 0.18.0 changelog](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.0/CHANGELOG.md), [cache namespaces](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.0/README.md#L2183-L2228) and [new counters](https://github.com/peonist-ai/halogen-flash-server/blob/v0.18.0/README.md#L559-L576).
- [Gufo 0.12.0 release](https://github.com/gufo-org/gufo/releases/tag/v0.12.0), [continuation adapter scope](https://github.com/gufo-org/gufo/blob/v0.12.0/docs/models/qwen3.8-flash-next/CONTINUATION-ADAPTER.md) and [snapshot staging](https://github.com/gufo-org/gufo/blob/v0.12.0/docs/SERVER.md#L218-L233).
- [Strixite 0.2.4 release](https://github.com/shawnshekari/strixite/releases/tag/v0.2.4), [exact source comparison](https://github.com/shawnshekari/strixite/compare/dbe7b66ed620d392d0b3b6a8a6e836f9907ffea6...06e45551558b1d541c59c831041f7a52468d2c52) and [close-on-call implementation](https://github.com/shawnshekari/strixite/blob/06e45551558b1d541c59c831041f7a52468d2c52/serve/engine.cpp#L510-L539).
