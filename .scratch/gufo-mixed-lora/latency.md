# Gufo mixed LoRA · first content on gfx1151

22 December 2026 · [Commands and source map](../../../gufo-build/build/lat2109/RUN.md) · [One-line patch over Stage 1](../../../gufo-build/build/lat2109/strict.patch) · [Raw runs](../../../gufo-build/build/lat2109/logs/)

**Require equal LoRA selections to wait for a peer. Still batch mixed decoders when ready.** This restores first content for the 67-token prompt and keeps the throughput gain. The 70-token prompt starts 19 ms later than on Stage 1, still 30 ms ahead of upstream. Prefer Stage 1 if minimizing time until both streams start matters more than mean latency.

## What moved

- In the [Stage 1 trace](../../../gufo-build/build/lat2109/logs/mix.trace) for [0,1] both prompts were resident by 2.2 ms. Shortest remaining went first. At 136.0 ms, after 60+7 prefill tokens, PrepareDecodeBatch reported a compatible peer. Policy::Next (src/runtime/sched/policy.cpp 96–113) granted it one chunk. **That 64-token prefill took 84.4 ms and left six tokens, so the first decode still ran alone.**
- PrepareFirstSnapshot published `#` at 220.5 ms before a 24.9 ms solo MTP step accepted zero of three drafts. The peer finished prefill and published at 292.8 ms. Shared decode returned ` Coastal` at 320.8 ms. [Upstream](../../../gufo-build/build/lat2109/logs/base.trace) previews immediately, then runs solo before, between and after the peer’s chunks before that peer previews. [Changing only the due-peer test](../../../gufo-build/build/lat2109/strict.patch) at text_generation_scheduler.cpp 2588 restores the first two solo steps and lets the peer preview before the [shared third step](../../../gufo-build/build/lat2109/logs/strict.trace).
- Reversing submission with both resident kept 67 first. Giving 70 a 20 ms lead shifted the penalty to 70. Its [0,1] first content took 135 / 219 / 135 ms upstream / Stage 1 / patched. The 67-token prompt took 331 / 272 / 301 ms from its own send, including ~66 ms queued.
- `cache_prompt:false` disables reuse but leaves capture planning enabled. Prefixes 62/65 align to 60/64 and split prefill despite zero captures (text_model_runner.cpp 628–664, 1336–1418). Adding `cache_capture:false` in one 32-token [0,1] probe eliminated the split. Stage 1 batched immediately at ~180 ms each. Patched reached 91/205 ms in 67/70 order. This changes prefill work and has only short-prefix evidence.

## Clean release results

Five alternating blocks on 02cd2af920a660e79075b2dae7b1aa45efd7e433, Qwen4 UD-Q4_K_XL, SC117 P3 F16 rank 2, Q8_0 MTP, four sessions, context 8192, three warmup pairs per fresh server, cyclic cases, two simultaneous 512-token greedy streams, cache off. [Medians and ranges](../../../gufo-build/build/lat2109/logs/table.txt) use [70,67] order, send to content or DONE and 1,024 tokens over common wall.

| Scales | Build | First ms 70 / 67 | Second ms 70 / 67 | Finish s 70 / 67 | tok/s |
|---|---|---:|---:|---:|---:|
| [0,1] | Upstream | 342 / 135 | 414 / 263 | 13.37 / 11.80 | 76.6 |
| | Stage 1 | 292 / 220 | 349 / 320 | 8.75 / 8.08 | 117.1 |
| | Patched | 312 / 134 | 371 / 263 | 8.73 / 8.05 | 117.3 |
| [1,0] | Upstream | 341 / 134 | 419 / 263 | 13.05 / 12.95 | 78.5 |
| | Stage 1 | 291 / 218 | 351 / 318 | 8.42 / 8.49 | 120.7 |
| | Patched | 310 / 133 | 377 / 262 | 8.49 / 8.53 | 120.1 |
| [1,0.5] | Upstream | 333 / 135 | 420 / 266 | 13.25 / 13.32 | 76.9 |
| | Stage 1 | 293 / 220 | 354 / 320 | 8.54 / 8.28 | 119.9 |
| | Patched | 313 / 135 | 379 / 265 | 8.55 / 8.29 | 119.7 |

- [Mixed pairs](../../../gufo-build/build/lat2109/logs/pairs.csv), upstream / Stage 1 / patched, median ms for mean first content 238 / 256 / 223, worst 341 / 292 / 312, start gap 207 / 73 / 177. Patched vs Stage 1, 67 gains 85.1 ms [83.9–86.1] then 55.7 ms [53.0–57.1], despite the gap between pieces growing from 100 to 129 ms. The peer loses 18.7 then 25.4 ms. Against upstream, 67’s second piece stays within 2.2 ms and 70’s arrives 31.5–59.5 ms sooner. Piece eight on 67 still [flagged](../../../gufo-build/build/lat2109/logs/flags.csv) in 8/15 pairs, up to 36.5 ms slower. Piece 16 was earlier in all 15.
- [Request timings](../../../gufo-build/build/lat2109/logs/trials.csv) show ≤0.184 ms skew, 0.6–1.9 ms server queue through admission, 131–134 ms own prefill, first SSE event at 1.1–3.6 ms and first text 0.2–2.1 ms above server TTFT. All 30 mixed decode flags persisted because each lane counts shared work and excludes waiting. Patched walls fell 3.74–5.07 s vs upstream. Finish gaps varied, rising from 70 to 262 ms for [1,0.5]. [Paired throughput](../../../gufo-build/build/lat2109/logs/summary.txt) gained 51.6–56.5% vs upstream and varied −2.1% to +0.5% vs Stage 1. [0,0] stayed at 117.3–117.4 tok/s and 291 / 218–219 ms, [1,1] at 121.5 and 292–293 / 220 ms. No homogeneous flags.
- [All 150 replies](../../../gufo-build/build/lat2109/logs/verification.txt) matched five fresh solo texts and the first 24 pieces matched prior logprob token strings. Mixed MTP accepted/proposed totals were 5720/12675, 6246/10585 and 6231/10552, zero lookup. Synchronized target markers in separate probes accounted for every eligible shared step. Two synthetic prompts leave longer prompts, other arrivals and cache-on use unqualified.
- [Full builds](../../../gufo-build/build/lat2109/logs/diagnostics.txt) matched at 1,163 warnings each including two DeepSeek bounds and three artifact-validator lifetime warnings for separate review. Relinks repeated initializer warnings only. A stale partially instrumented relink was discarded before use and [timed binaries checked clean](../../../gufo-build/build/lat2109/logs/markers.txt). No server warnings. [All 19 launches](../../../gufo-build/build/lat2109/logs/resources.txt) returned to 982,880,256 GTT bytes without thermal holds or leftover containers.
