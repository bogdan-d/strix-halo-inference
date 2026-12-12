# Flash-Next LoRA profile: first chat request takes ~15.6 s to first token

Status: resolved

## What happened

On December 11, during the LoRA profile checks on fork `f5423d67` (upstream `09ab80f1`), the first chat request on the `lora` profile (Qwen3.8 Flash-Next, DFlash2) took 15,568 ms to its first token for a 17-token prompt. The server log shows `prefill_tps=1.1`, `queue_ms=573.2`, `cache=miss`, and the cost estimate predicted `prefill_ms=9.7`. The next request (24 tokens) took 128 ms. The other four LoRA profiles took 88–348 ms on their first request.

At that request the server reported `host_available_mib=32115`, and host swap grew from 1.28 to 4.05 GiB during the run (3.95 GiB after stop). Desktop apps were open and the GPU was about 2% busy before launch, so the machine was not idle.

The evidence was in `/tmp/lora-check/lora/` (`server.log`, `probes.json`, `result.json`); `/tmp` may be cleared, so the key log lines are quoted above.

## Next check

- On an idle machine (memory 157), restart `lora` on the current fork image and send the same first request; record TTFT, swap before and after, and `host_available_mib`.
- Compare with the previous fork `9ce7c8bd` on `df5cd935`. Its image was removed on December 11; rebuild it with `GUFO_FORK_REVISION=9ce7c8bd39a2a9167465e18c333242463e915bef bin/gufo-fork.sh` (the engine build is cached, memory 214) or compare against the stock release image on the nearest base (memory 234).
- If the slow request follows swap-in or first-touch of expert weights rather than the fork, note it in `docs/weight-profiles.md` and close this as an environment effect.

## Comments

- December 12, upstream main `74c4e335` image (whole LoRA stack merged), launcher check with swap at 0.37 GiB before and after and no other GPU client: the first chat request (17 tokens, `cache=miss`) took 4,245 ms to its first token with `queue_ms=46.9` and `prefill_tps=4.0`, against a `prefill_ms=9.7` estimate. The next two requests took 124 and 121 ms. The other four LoRA profiles took 81–338 ms on their first request. So the slow first request reproduces without swap pressure, about 4 s rather than 15.6 s; it is not only an environment effect.
- 2026-12-12 · Follow-up on `74c4e335` after reboot. The historical 4,245 ms TTFT leaves 4,198.1 ms after admission. The rounded 4.0 TPS for 17 tokens puts essentially all of that in prefill. Across 12 fresh launches and 31 misses, the multi-second stall did not recur. First/second TTFT was 124/105 ms with cold weights, 146/107 ms with scale zero then one, and 135/107 ms with speculation off. The strongest lead is state-pool warmup overlapping service and GPU queue eviction during memory compaction. With the same prior file reads, 262K had 4,156 MiB of state outstanding at load completion, 79 ms of KFD eviction across the first request (about 44 ms by first token) and 182/106 ms TTFT. At 32K these became 0 MiB, 0 ms and 123/104 ms. This establishes a smaller overlap, leaving the historical trigger unconfirmed. A one-token warmup with `cache_prompt`, `cache_capture` and `cache_persist` all false took 196 ms end to end, captured nothing and preceded 116/122 ms misses. Treat it as an optional startup mitigation. On the next slow launch, capture KFD eviction and migration alongside prefill before changing defaults. Full measurements and probe are in `/var/mnt/xdata/code/strix-halo/gufo-build/notes/rf32/flash-next-first-request.md`.
- 2026-12-12 · Closed as resolved by the user. The stall did not recur in 12 fresh launches; the leading explanation is host memory compaction while the 262K state pool finishes allocating after readiness, which pauses GPU queues. No launcher warmup was added, because it would only hide an intermittent environment effect. If a slow first request returns, run the probe in `gufo-build/notes/rf32/flash-next-first-request.md` and reopen with its counters.
- 2026-12-12 · Gufo `74c4e335`, 262,144-token `lora`, DFlash2, balanced. Allowing only `io_uring_setup` and `io_uring_register` in addition to the Podman default let Gufo pin all 1,899,233,280 committed host bytes on four fresh starts. Both controls pinned zero. The effective OCI policies differed by exactly that allow rule, with `io_uring_enter` still blocked. First-request GPU queue eviction fell from 332 and 379 ms to zero in all four trials, even with 39–391 host compaction stalls. First-token latency fell from 363–442 to 145–151 ms. At similar migration counts (Default 2 and Pinned 4), eviction fell from 379 to 0 ms while 63 compaction stalls remained. This supports migration of Gufo’s movable cache pages as a cause of queue pauses. The original multi-second outliers did not recur, so their full cause remains unverified. No warmup was added.

  Each launch used a fresh prompt cache after reading both Qwen4 Q8 shards as in the earlier `q8` probe. The first POST arrived 51–86 ms after listening. Pairs are the first and second 17-token cache misses. KFD and host VM counters span the entire POST, including decode. About 227 and 314 ms of the controls’ eviction had accrued by first token. Gufo available is `host_available_mib` at load and after each request. Swap is used before launch, before the first POST and after stop. Desktop GPU time covers the preceding second and both requests. Only Pinned 1 and 3 exceeded 20 ms, both before launch.

  | Run | TTFT ms | KFD evicted ms | Compaction stalls | Pages migrated | Host free before launch MiB | Gufo available MiB | Swap MiB | Desktop GPU ms |
  | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
  | Default 1 | 363.1 / 239.7 | 332 / 158 | 23 / 4 | 2859 / 799 | 41929 | 36898 / 32218 / 31129 | 595 / 628 / 630 | 4.09 / 1.81 / 1.35 |
  | Pinned 1 | 148.9 / 115.7 | 0 / 0 | 391 / 127 | 212936 / 78317 | 51006 | 35454 / 32632 / 31518 | 630 / 802 / 797 | 25.45 / 1.14 / 14.11 |
  | Pinned 2 | 147.8 / 105.9 | 0 / 0 | 39 / 0 | 19104 / 0 | 56868 | 36056 / 31868 / 31839 | 781 / 985 / 891 | 6.59 / 0 / 0.89 |
  | Default 2 | 442.0 / 104.5 | 379 / 0 | 48 / 0 | 20973 / 0 | 52423 | 37013 / 32258 / 31590 | 837 / 824 / 823 | 8.8 / 0 / 0 |
  | Pinned 3 | 145.1 / 104.0 | 0 / 0 | 53 / 0 | 11016 / 0 | 54162 | 35208 / 31669 / 31637 | 820 / 929 / 882 | 23.18 / 0 / 0 |
  | Pinned 4 | 150.9 / 105.0 | 0 / 0 | 63 / 0 | 21136 / 0 | 60994 | 35803 / 31911 / 31884 | 853 / 1049 / 959 | 0 / 0.88 / 0.62 |

  The `27b-heretic` profile also passed readiness and generation at 131,072 tokens (343 and 309 ms TTFT). Its runner omits backing diagnostics, so the pin count is unavailable. Both profiles passed streaming disconnect, slot release and subsequent generation. All stops released Gufo’s KFD process and returned GTT below 500 MiB.
