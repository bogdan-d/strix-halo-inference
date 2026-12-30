# Crucible and Mistral 5 Nano

[Crucible v0.63.0](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.63.0) ships a gfx1151 HIP backend for [Mistral 5 Nano Preview](https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview/tree/9cd610c3f4de49ebdaed5ca745acee74757713d6). It loads the official mixed-precision checkpoint directly and includes a GPU vision path. The local trial used less GTT than Gufo with the experimental Nano module and required no separate extension build. One Nano checkpoint serves four model IDs. The default is stock Nano with Packed precision.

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

### Stop one request

Use `curl -fsS http://127.0.0.1:8790/v1/requests` to see active request IDs, states and token counts. Find your request, then substitute its numeric `id` for `12` in `curl -fsS -X POST http://127.0.0.1:8790/v1/requests/12/cancel`. The [server](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/SERVER.md) stops that request and keeps Nano loaded. Check the list again after a restart because IDs start over. Any local client with API access can cancel requests.

## Choose the model per request

Use `http://127.0.0.1:8790/v1` for Chat Completions. Choose the starting model in **Nano settings**. Switch with `/model` in Pi or set `model` on each request. All four IDs share the same weights and stream. Switching needs no restart or additional download.

| Pi starting model | API model ID | Experts per reasoning token | [Abliteration](abliterated-models.md#mistral-5-nano-on-crucible) |
|---|---|---|---|
| Stock (default) | `mistral-5-nano` | 10 | Off |
| Prime | `mistral-5-nano-prime` | 14 | Off |
| Abliterated | `mistral-5-nano-ablit` | 10 | On |
| Prime + Abliterated | `mistral-5-nano-prime-ablit` | 14 | On |

[Prime](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/PRIME.md) spends more computation on each generated reasoning token. Prompt processing and the visible answer still use 10 experts. Nano keeps your sampling settings. **Pi reasoning** separately controls effort. The `X-Crucible-Adapted` response header identifies the applied rules.

Crucible also accepts the alias `mistral-5-nano-abliterated`. You can enable the edit on the stock ID with `"crucible_ablate": true`. Crucible rejects `"crucible_ablate": false` on edited IDs.

The launcher passes `--ablate /models/OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored/abliteration_edit.safetensors --ablate-mode request`. The anonymous download adds only the 1,036,800-byte [v2 edit](https://huggingface.co/OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored/tree/ebe02149e9b716be26b00563031bbeed35c69ba2), README and license in that separate directory. Crucible checks the edit hash and isolates prefix reuse by mode. Any local client can select the edit.

All four IDs support vision. Send inline base64 image data URLs. Discovery at `/v1/models` reports `capabilities.vision`. For text only, use `VISION=off bin/run.sh crucible start --wait`. All four remain available. [Pi](pi.md#start-coding-with-crucible) follows the selected mode and context. All start at `low` effort by default. Use `/thinking max` to raise effort without restarting. Leave room for reasoning even at low effort. The smoke and live checks use 1,024 completion tokens for short answers.

## Launch choices

With the engines stopped, open **Crucible → Nano settings** in the [desktop app](desktop.md) or browser dashboard. **Save settings** remembers these options locally for subsequent starts. **Use defaults** resets the form. Save to keep the reset or cancel to discard it. Use the separate **Image input** checkbox on the card for vision. Click **Start** when ready. The running card reports the launch settings from the container, including for CLI starts.

| Control | Default | Other app choices | CLI equivalent |
|---|---|---|---|
| [Pi starting model](#choose-the-model-per-request) | Stock | Prime, Abliterated, Prime + Abliterated | `CRUCIBLE_PI_MODEL=mistral-5-nano` |
| Pi reasoning | Low | Off, High, Max | `CRUCIBLE_REASONING=low` |
| [Maximum thinking tokens](#maximum-thinking-tokens) | Off | 1K, 2K, 4K, 8K, 16K, 32K, 64K | `CRUCIBLE_MAX_THINKING_TOKENS=0` or the token count |
| [Answer room](#answer-room-and-tool-retries) | Off | Auto, Custom (1–262,144 tokens) | `CRUCIBLE_THINKING_ANSWER_ROOM=0`, `auto` or a token count |
| [Retry malformed tool calls](#answer-room-and-tool-retries) | Off | On | `CRUCIBLE_TOOL_CALL_RETRY=0` or `1` |
| [Precision](#packed-and-exact-precision) | Packed | [EXL3](#exl3-availability), Exact | `CRUCIBLE_PRECISION=packed`, `exl3` or `exact` |
| [Reply reuse](#reply-reuse) | Off | On for Packed or EXL3 | `CRUCIBLE_NEMO_REUSE_REPLY=0` or `1` |
| Context | 256K | 32K, 64K, 128K, 512K, 768K, 1M | `CONTEXT=262144` |
| RAM cache | 2 GiB | Off, 1, 4, 8 GiB | `CRUCIBLE_CACHE_MIB=2048` |
| [SSD cache](#ssd-conversation-state) | Off | 4, 8, 16, 32, 64 GiB | `CRUCIBLE_SSD_GIB=0` through `65536` |
| [Automatic KV cleanup](#release-idle-kv-memory) | Off | 1, 5, 15, 30 minutes | `CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS=0`, `60`, `300`, `900` or `1800` |
| Embedded MTP | On | Off | `SPECULATIVE=on` or `off` |
| Prompt lookup | Off | On, up to 7 tokens | `CRUCIBLE_LOOKUP=0` through `7` |
| Image input | On | Off | `VISION=on` or `off` |

The CLI uses its own defaults. For example, `CRUCIBLE_PI_MODEL=mistral-5-nano-prime CRUCIBLE_REASONING=max bin/run.sh crucible start --wait` keeps Packed precision and starts Pi on Prime at maximum effort. All four IDs inherit the effort. Change it in an open Pi session with `/thinking`. Other clients choose their own reasoning level.

- **Context** sets one shared window for all four IDs. For the [maximum Nano window](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/models/nemochonk.md), select **1M** or run `CONTEXT=1048576 bin/run.sh crucible start --wait`. The launcher passes `--streams 1 --ctx 1048576 --fit off` so Crucible keeps the requested size. Pi inherits it on launch. Larger prompts take longer to process and can grow the KV pool. A full 1M prompt remains untested.
- `SPECULATIVE=off` passes `--mtp-window 0` to disable drafting. Turning MTP off in the app also clears [prompt lookup](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/NEMOCHONK_DESIGN.md#prompt-lookup), which requires speculative requests over HTTP. With MTP on, send `"spec": 0` to disable drafting for one request.
- `CRUCIBLE_CACHE_MIB=0` disables host snapshots. The active GPU KV pool still holds context. SSD caching requires session replay, so turning off RAM cache also turns off SSD cache in the app. The CLI rejects a nonzero SSD limit with RAM cache disabled.
- `--memory-reserve-gib 12` leaves headroom in admission planning. Smaller contexts also reduce Pi’s completion and compaction allowances to at most one quarter of the window.
- `--offline --no-auto-mtp` and `CRUCIBLE_NO_UPDATE_CHECK=1` keep provisioning outside serve. The read-only model tree is mounted at `/models`. Podman uses default seccomp, private IPC and 1 GiB shared memory. The unauthenticated listener binds all interfaces inside the container. Publish only to `127.0.0.1:8790` and keep `CRUCIBLE_ALLOWED_HOSTS=127.0.0.1,localhost,[::1]`. Local clients can access the API.
- Readiness uses `/health`, status `ok`, one session and the requested context. The [dashboard](monitoring.md) reads native `/metrics` counters and probes health separately. `status` derives start-to-ready time from Podman timestamps and reports planned resident bytes before cache and reserve while startup lines are available. For observed memory use, read host GTT and RAM separately. Stop allows 130 seconds for graceful exit.

## Maximum thinking tokens

Choose **Nano settings → Maximum thinking tokens** to set a default reasoning budget for all four Nano IDs on the next launch. **Off** omits the flag and leaves reasoning enabled. For **8K**, the CLI equivalent is `CRUCIBLE_MAX_THINKING_TOKENS=8192 bin/run.sh crucible start --wait`. The launcher passes `--max-thinking-tokens 8192`. Use `bin/run.sh crucible status` to check the running value.

Pi’s **reasoning** setting still selects effort. The cap tells Nano when to finish thinking. **Answer room** can end reasoning earlier to reserve part of the completion for the answer. Neither setting raises the client’s output limit. Pi allows at most 32,768 tokens for reasoning and output combined, so 64K only matters for clients requesting longer completions.

An explicit `max_thinking_tokens` in a request replaces the server budget. With `ignore_eos: true`, Crucible skips the server budget and answer reserve but honors an explicit request budget. See the [server rules](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/SERVER.md).

Check `usage.completion_tokens_details.reasoning_closed_at` to see when the cap took effect. The closing text also uses tokens. In the [local 1K test](engine-updates.md#december-30-crucible-0630), Nano began closing at 1,024 and reported 1,046 reasoning tokens in total.

## Answer room and tool retries

**Answer room** applies to all clients at every reasoning effort. Leave it off when requests have small output limits or you want the model to decide when to finish thinking. Enable it if reasoning regularly consumes the entire completion and leaves an empty answer. It divides the existing completion budget. It cannot extend it.

- **Auto** reserves the larger of 1,024 tokens and 15% of the effective completion limit after clamping. At a 1,024-token limit we saw reasoning close after one token.
- **Custom** reserves a fixed number of tokens. A reserve of 1 becomes 2 on Nano. Closing the thinking block also uses tokens. A large reserve can leave too little time to solve the problem, as in the [short-request test](engine-updates.md#december-23-crucible-0550).

**Tool calls.** Since 0.60.0 Nano checks tool call syntax by default, including when the model chooses whether to call a tool. Non-strict tools require a JSON object. Strict tools also enforce the declared schema. These checks leave ordinary prose and reasoning free. If an automatic grammar blocks every possible next token, Crucible retries once without it. Explicit client grammars stay in force.

**Tool call loops.** Since 0.61.0 Crucible stops long, exact repetitions in tool arguments it is still holding. This can also catch legitimate repeated lines. If the call cannot be recovered, the client gets the call as text with `tool_call_invalid: "tool_call_loop"`. Exact mode and requests with `ignore_eos` disable this guard.

**Retry malformed tool calls** enables `--tool-call-retry`. If a reply begins with a malformed or looping call, Crucible can keep the reasoning and generate the call again once with a grammar. It needs at least 64 tokens left after reasoning and cannot retry a call already sent to the client or cut short by an output limit. This adds latency on retries. The server regenerates the proposed call without executing a tool. See the [server rules](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/SERVER.md) for all conditions.

**Reasoning loops.** Since 0.57.0 Crucible watches Nano’s reasoning for repetition in Packed and EXL3. It first lowers the odds of repeating long passages. If a passage still cycles, it closes the reasoning so the model can answer, and logs `crucible_thinking_loop_guard`. Text you ask Nano to repeat several times while thinking can trigger it. We keep the upstream default. Exact turns it off. [Limits and measured rates](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/THINKING_GUARDS.md)

## Release idle KV memory

**Automatic KV cleanup** defaults to **Off**. To let Crucible reclaim GPU memory between tasks, choose a delay in **Nano settings** and save before starting the engine. For example, **5 minutes** passes `--kv-cold-max-idle-seconds 300`. The CLI equivalent is `CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS=300 bin/run.sh crucible start --wait`.

The [KV pool](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/UNIFIED_KV_POOL.md) tracks how long each cached page has gone unused. Reusing the page resets its timer. After the selected delay, a page becomes eligible for eviction. Maintenance runs periodically and the pool has a separate 45-second delay before shrinking. The pool keeps its minimum allocation. Off disables the age limit. The engine can still release empty segments or reclaim memory under pressure. This setting works independently of RAM snapshots and SSD cache.

When Crucible is ready, click **Release idle KV** on its card or run `bin/run.sh crucible release-kv`. This sends `POST /v1/crucible/kv-pool/release` with `{}` to the local engine. Crucible can evict cached prefixes and return idle segments to the GPU memory allocator while keeping the model, active context and minimum pool resident. A later turn may need to process evicted prefixes again. SSD files stay intact. The result reports MiB freed and pages evicted. Zero is normal when there is no releasable segment.

## Packed and exact precision

Keep packed mode for interactive work. Use `CRUCIBLE_PRECISION=exact` or the original `CRUCIBLE_EXACT=1` to check the original MXFP8 and BF16 projections with raw scales. Both modes retain the checkpoint’s MXFP4 expert codes. The [Nano backend](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/NEMOCHONK_DESIGN.md) processes up to 256 prompt rows per pass in exact mode and, since 0.58.2, up to 16,384 in the default single-stream path. Longer passes read prompts faster but hold the GPU longer: on a 266,047-token prompt the engine was busy for up to 7.2 s at a time, and stopping a long prompt took up to 5.6 s to free the server, against about 1.3 s on 0.58.0. Upstream sets this at build time, so the launcher cannot shorten it. This choice affects all four Nano IDs and is independent of Pi’s reasoning level.

With the engines stopped, run the following for an exact session. To return to Packed, start again with both precision variables unset. The launcher rejects `CRUCIBLE_EXACT=1` combined with another precision. Status reads the running container.

```bash
CRUCIBLE_EXACT=1 bin/run.sh crucible start --wait
bin/run.sh crucible status
bin/run.sh crucible stop
```

### Local comparison on 0.51.3

On December 20 we tested stock Nano on balanced power, packed first and exact second, with vision, one 262,144-token stream, embedded MTP and 2 GiB of RAM cache. After one warm-up, we alternated a 3,292-token parcel lookup and a 55-token Python coding prompt three times per mode. Each request used low effort, temperature zero, seed 123 and `cache_control: "bypass"`. The server reported zero cached tokens. Rates and prompt times are medians.

| Measurement | Packed | Exact |
|---|---:|---:|
| Parcel prompt processing | 1.54 s | 36.21 s |
| Prompt tokens/s | 2,135 | 90.92 |
| Generation tokens/s over 256 tokens | 76.98 | 28.74 |
| Planned resident memory before cache and reserve | 55.60 GiB | 62.36 GiB |
| Host GTT at readiness | 56.21 GiB | 60.29 GiB |
| Host available RAM at readiness | 62.81 GiB | 58.51 GiB |

Both modes retrieved `MAPLE-486` on all three attempts. Every coding response reached the 256-token limit with 255 reasoning tokens. That probe measures generation speed only. Separate [Pi, tool and vision checks](engine-updates.md#december-20-crucible-0513) passed in both modes. These checks cannot establish whether exact mode improves coding quality.

The planner charged an extra 6.76 GiB for exact precision. Observed GTT rose by 4.08 GiB relative to packed at readiness. These are different accounting views. GTT includes other GPU users and started near 1.1 GiB before each launch. Host swap stayed within 0.02 GiB of the initial reading. During launch the Samsung 990 PRO peaked at 52.85 °C composite and 70.85 °C on sensor 2 for packed, then 50.85 °C and 66.85 °C for exact.

### Memory since 0.58.2

Packed and EXL3 also load a lossless copy of the prompt weights by default. Upstream reserves 4.4 GiB for it. On December 27 host GTT at readiness rose by about 2.1 GiB over 0.58.0, to 57.2 GiB above idle, and at least 55 GiB of RAM stayed available in every Packed and EXL3 launch, including 1M with an 8 GiB RAM cache. The launcher therefore keeps the default. [Upstream can turn it off](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/models/nemochonk.md#lossless-native_prefill-and-16384-row-prompt-passes-default-on) through `CRUCIBLE_NEMO_TRUNK`, which `bin/run.sh` does not set. [Measurements](engine-updates.md#december-27-halogen-0250-crucible-0591-and-monitoring)

## EXL3 availability

The optional [full-k54 EXL3 pack](https://huggingface.co/jaedynch/NemoChonk-Nano-95B-A7B-EXL3-full-k54/tree/5ee92c6adbe501a6d158f3af1b174dc5d4ad2442) replaces the default packing of Nano’s attention and feed-forward projections with calibrated 4-bit and 5-bit weights. Keep the existing Nano checkpoint for the rest of the model, including its routed experts, vision encoder and draft head. The OpenUncensored edit remains independently selectable per request.

After the base download, run the following to install the additional 1.88 GB, check it and start EXL3. The [optional manifest](../config/weights/crucible-nano-exl3.tsv) pins the weights, index, license and README. The download is anonymous and checks SHA-256 before installing each file. The separate verify command can recheck them at any time.

```bash
bin/models.sh download crucible --exl3
bin/models.sh verify crucible --exl3
CRUCIBLE_PRECISION=exl3 bin/run.sh crucible start --wait
bin/run.sh crucible status
bin/run.sh crucible stop
```

In **Nano settings**, select **EXL3** and save. If any file is missing or the wrong size, the app shows the install command and blocks that start. Choose **Packed** or **Exact** to use the base download alone. For EXL3, the launcher passes `--trunk` with the pinned directory under the read-only `/models` mount. The [loader](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/engine/model/nemochonk/trunk_pack.h) checks the base checkpoint and EXL3 pack at startup, which adds time to each launch.

### Local comparison on 0.51.5

On December 21, 2026 we ran stock Nano on balanced power with one 262,144-token stream, vision, embedded MTP, 2 GiB of RAM cache, SSD off, reply reuse off and prompt lookup off. Requests used low effort, temperature zero, seed 123 and `cache_control: "bypass"`. All timed prompts reported zero cached tokens. We ran four batches in Packed, EXL3, EXL3, Packed order, keeping the EXL3 process warm between its batches. Each batch alternated a parcel lookup with a coding request. The table gives medians over six samples per mode after dropping each batch’s warm-up pair.

| Measurement | Packed | EXL3 |
|---|---:|---:|
| Process 2,898 parcel tokens | 1.269 s | 1.585 s |
| Parcel prompt tokens/s | 2,284 | 1,828 |
| Process 63 coding prompt tokens | 169 ms | 144 ms |
| Generate 384 tokens on the coding request, tokens/s | 83.36 | 83.29 |

Both modes retrieved the correct code every time. The long coding request reached its cap with 383 reasoning tokens and no visible answer in both modes. A separate short task produced the same correct Python function for removing duplicates while preserving order on three attempts per mode. EXL3 decoded faster on that task (110.68 versus 103.74 tokens/s) but generated ten more reasoning tokens. Median combined prompt and generation times were about 1.23 s in both modes.

The RAM-only Packed launches took 13.09 and 15.95 seconds to become ready. EXL3 took 26.85 seconds. The first pair showed 56.97 and 56.67 GiB of total host GTT at readiness, respectively. The planner reported 55.60 GiB for each before cache and reserve. Startup times depend on the file cache and host activity. [Upstream](https://github.com/jaedync/crucible-strix-halo/pull/258) measured better agreement with reference token probabilities. These local tests measure speed and basic functionality and cannot establish a coding quality advantage.

## Reply reuse

Enable **Reply reuse** or set `CRUCIBLE_NEMO_REUSE_REPLY=1` to carry the model state from a generated reply straight into the next matching turn. This can save work at the end of a reply. It works with RAM alone. [SSD cache](#ssd-conversation-state) separately controls whether conversation state survives a restart. Your client must still send the matching conversation history.

The launcher explicitly passes `CRUCIBLE_NEMO_REUSE_REPLY=0` to keep reuse off despite the upstream default. With this setting, Packed and EXL3 recompute the end of the reply using the prompt processing path. Reusing the generated state directly can change later token probabilities, as described in the [Nano design](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/NEMOCHONK_DESIGN.md). Exact manages reuse automatically, so the app clears and disables this switch for Exact. With Prime and either Exact or reuse off, Crucible can reuse the normally processed prompt and must reprocess the routed reply. The CLI rejects combining Exact with an explicit request to enable the switch.

## SSD conversation state

By default, `--conversation-cache-mib 2048 --no-state-dir` keeps conversation snapshots in RAM until you stop Crucible. To reuse matching prompt prefixes after a restart, open **Crucible → Nano settings**, keep **RAM cache** enabled, choose a size under **SSD cache** and click **Save settings**. The next launch uses that disk limit. A 16 GiB selection is equivalent to `CRUCIBLE_SSD_GIB=16 bin/run.sh crucible start --wait`.

The launcher passes `--state-dir /cache/states --state-disk-gib 16 --state-disk-max-temp-c 73` for that selection. Crucible stores private conversation state under `$CACHE_ROOT/crucible/mistral-5-nano/states` (mode `0700`). Precision and reply reuse each create their own cache identity. Since 0.57.0 [the limit covers all identities together](https://github.com/jaedync/crucible-strix-halo/pull/351). Crucible separately limits writes to 300 GiB per day by default.

[Upstream made thermal protection optional in 0.51.4](https://github.com/jaedync/crucible-strix-halo/pull/247). Every SSD-enabled launch here pauses new cache writes at 73°C. Inference and RAM caching can continue. The running card and `bin/run.sh crucible status` show the configured cutoff. Check `spill.nvme_temp_c`, `spill.nvme_throttle_c` and `spill.dropped_thermal` at `/v1/crucible/kv-pool` for [live verification](engine-updates.md#december-21-crucible-0514).

Choosing **Off** or starting with `CRUCIBLE_SSD_GIB=0` leaves saved files untouched. They still count toward **Prompt caches** and `bin/cache.sh crucible status`. To delete them, stop Crucible and use **Prompt caches → Crucible** or `bin/cache.sh crucible clear`.

### Desktop restart check on 0.51.3

On December 21, 2026, we used packed Nano with the default 256K context, vision, MTP, 2 GiB RAM cache and a 16 GiB SSD limit in an isolated profile. After a clean stop, the first request repeated a synthetic follow-up. It reloaded 57 pages, reused 3,648 of 3,690 prompt tokens, processed 42 and returned the correct code. After another restart with SSD cache off, the same request reused zero tokens and all saved files remained byte-identical. Both launches passed readiness and generation. With SSD enabled, tools, cancellation and generation after cancellation also passed.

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

On December 23, 2026 we selected **1M** in the desktop app and launched 0.55.0 with Packed precision, stock Nano, vision, MTP and RAM-only caching. The server was ready in 14.95 seconds. Health, all four model IDs and the two isolated Pi profiles reported 1,048,576 tokens. The short smoke request passed. On a synthetic 272,075-token prompt, Nano returned both codes from opposite ends of the log in 141.4 seconds. Nine watchdog notices reported gaps of 1.7–2.5 seconds during prompt processing. Host GTT was 56.37 GiB at readiness and about 1.3 GiB after stop. This checks retrieval above 256K. We did not fill the 1M window.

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
