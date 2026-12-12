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
