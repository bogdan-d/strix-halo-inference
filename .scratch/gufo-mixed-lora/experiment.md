# Gufo #2109 · Stage 1 on gfx1151

22 December 2026. Local experiment on 02cd2af920a660e79075b2dae7b1aa45efd7e433. [Reusable patch](../../../gufo-build/build/mix2109/stage1.patch) · [commands and evidence index](../../../gufo-build/build/mix2109/RUN.md) · [logs](../../../gufo-build/build/mix2109/logs/)

**Proceed with contiguous runs for this Q4 configuration.** Both stock/SC117 orders delivered about 53% higher concurrent throughput with exact outputs. The cost was about 85 ms longer to first content for the shorter prompt. Test delaying batch assembly until after the first token before expanding eligibility. These data give no reason to replace the rank-2 kernels.

## What ran

Two disposable Git archives, one unmodified. Podman/Nix release builds used GCC 16.2, HIP Clang 24, ROCm 10.1 and gfx1151. Both served Qwen4-35B-A3B UD-Q4_K_XL with the external Q8_0 MTP head, SC117 P3 F16 registered once, four sessions and context 8192 on balanced power. All four file SHA-256 values matched the manifests. The [driver](../../../gufo-build/build/mix2109/server.py) used two distinct synthetic chat prompts (70 and 67 tokens), temperature 0, seed 1, reasoning effort none, cache_prompt false, RAM checkpoints off and no disk cache. Each pair sent requests across a barrier on preconnected loopback sockets. Labels give scales by prompt, independent of scheduler order.

Only mixed passes slice adapted token runs, using each installed plan’s multipliers and eight routed slots per token. Packed base projections and all GPU kernels are unchanged. The scratch scheduler groups one explicitly named registration with stock for decoding only. The Qwen executor checks the uploaded sites, rank, dimensions, gate formats and handle. Cache keys and installation stay exact. Joint MTP planning and observation use a separate mixed controller. Mixed compositions share that controller. The path opt-in is only suitable for this controlled harness.

## Isolation and execution

- The [GPU test](../../../gufo-build/build/mix2109/logs/gpu-oracle-b.log) counted all 156 tensors, 20 recurrent outputs, 6 attention outputs, 26 shared downs and 26 routed downs, rank 2 and alpha 2. At both 1 and 0.5 all 496,640 effect-probe logits differed from stock.
- Zero bit mismatches in 42,462,720 FP32 comparisons, 248,320 logits per row. Tested 2+7 and 1+1 at [0,0], [1,1], [0,1], [1,0] and [1,0.5], plus 2+7+4 at [0,1,0.5] and each of the three homogeneous scales. Compared every proposed row to independent scalar Evaluate runs. Kept 1/2, 3/7 and 2/4, downloaded the kept frontiers and verified a different next token in another shared pass against scalar replay of each kept prefix.
- On both release builds the ten concurrent 64-token replies matched the corresponding five solo references in text, token strings and returned logprob data. The solo records also matched between builds. Fixed-chain raw logits and free-running API checks are separate.
- [rocprofv3](../../../gufo-build/build/mix2109/logs/trace3.summary) verified 43/43 shared target passes over three separate 32-token pairs. Each window had 30 fused GDN launches with a two-session grid, one status scan, one stream synchronization and no graph replay. The 18, 12 and 13 passes account for all cycles of the shorter-running lane in each pair (32 minus accepted drafts). In window 18, one stock row plus three adapted rows dispatched 733 kernels, including 52 dense grids of three blocks and 26 indexed grids of 24. Window 37 packed five half-scale rows and four unit-scale rows in 1,061 kernels, with 104 dense and 52 indexed updates and 80 stream waits. The other 42 windows used at most eight rows and no stream waits.

## Matched wall measurements

Five pairs of fresh release servers, alternating build order, three identical 48-token warmup pairs per server, cyclic case order and no profiling. The first two numeric columns show 1,024 completion tokens divided by time from first send to last stream completion. The issue metric sums each request’s 512 tokens divided by its own wall seconds minus its prefill seconds. Values are median [min–max] tokens/s. Change compares common-wall medians. Last column totals accepted/proposed MTP drafts over ten requests per build.

| Scales | Base | Prototype | Change | Issue base | Issue prototype | Drafts, base → prototype |
|---|---:|---:|---:|---:|---:|---:|
| [0,0] | 117.3 [117.1–117.4] | 117.4 [117.0–117.5] | +0.1% | 122.0 [121.8–122.1] | 122.1 [121.7–122.2] | 1940/3464 → 1940/3462 |
| [1,1] | 121.5 [121.3–121.6] | 121.5 [121.1–121.7] | +0.0% | 124.9 [124.7–125.1] | 125.0 [124.6–125.2] | 2140/3527 → 2140/3525 |
| [0,1] | 76.6 [76.5–76.6] | 117.0 [117.0–118.0] | +52.8% | 82.6 [82.5–82.6] | 123.9 [123.7–125.2] | 1800/3860 → 2047/3504 |
| [1,0] | 78.5 [78.4–78.6] | 120.4 [119.7–121.1] | +53.4% | 79.6 [79.5–79.7] | 122.8 [122.1–123.6] | 1975/4405 → 2073/3537 |
| [1,0.5] | 76.9 [76.8–76.9] | 120.0 [119.7–121.1] | +56.1% | 77.9 [77.8–77.9] | 123.9 [123.5–124.5] | 1945/4410 → 2133/3547 |

[All 100 timed requests](../../../gufo-build/build/mix2109/logs/trials.csv) completed 512 tokens, matched their independent baseline solo text hashes and recorded 312–460 drafts apiece, zero lookup, zero reasoning tokens and no cache reuse or capture. Maximum send skew was 0.19 ms. Finishes differed by 0.04–1.58 s. Mixed requests reached physical width two only on the prototype. Gains held in every paired comparison. [0,1] and [1,0] reached 99.7% and 102.6% of prototype stock throughput and 96.3% and 99.1% of fully adapted throughput. Different prompts and draft acceptance limit cross-case comparisons.

[Phase checks](../../../gufo-build/build/mix2109/logs/flags.csv) flagged 45 increases above both 5% and 10 ms. All 15 mixed pairs delayed the shorter prompt’s first content by 83–86 ms (median 135 → 219 ms) and advanced the longer prompt’s first content by 37–52 ms. This matches the scheduler’s initial one-chunk batch assembly rule in src/runtime/sched/policy.cpp. All 30 mixed requests had 1.39–2.00 s higher server decode accounting, which charges each lane for shared work and excludes waiting behind a peer. Actual request walls fell by 3.70–5.08 s. No homogeneous, prefill or end-to-end regression flags. [Per-lane timings](../../../gufo-build/build/mix2109/logs/phases.txt) · [summary](../../../gufo-build/build/mix2109/logs/summary.txt)

## Failures and limits

- Corrected two prototype compile failures (a Run name collision and two misplaced exception guards). Both full release compilations emitted the same 1,163 warnings, including 352 signed comparisons, 315 missing initializers, two DeepSeek bounds diagnostics and three possible dangling references in the artifact validator. Seven warnings repeated on the clean relink. No new release warning or Gufo server warning. The [grouped diagnostics](../../../gufo-build/build/mix2109/logs/diagnostics.txt) retain every category and failed build. Investigate unrelated bounds and lifetime warnings separately.
- Two profiler runs wrote complete traces but intercepted SIGINT and exited −2. The third used --disable-signal-handlers true and exited zero. Two queue fallbacks to system-memory rings per trace affected profiling only. [Resource log](../../../gufo-build/build/mix2109/logs/resources.txt) shows no thermal holds, timed GPU peak 64 °C, Samsung composite peak 50.85 °C and sensor 2 peak 72.85 °C. All timed launches returned to 961,904,640 GTT bytes before switching. No server or container left running.
- This measures the combined scheduler, MTP policy and projection changes for two short synthetic prompts. The exact issue prompts and its resident second server were not reproduced. Free generation used greedy decoding only. Cache-on isolation, cancellation and fault recovery remain unqualified. The 512-token check covers returned bytes, with token and logprob comparisons in the separate 64-token runs. Keep other configurations outside this result.
