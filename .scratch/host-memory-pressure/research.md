# Host memory pressure during Strix Halo launches

2026-12-20, Europe/Bucharest (UTC+02). Launcher `92b1896`. Research only. No host configuration, launcher or model changes.

**Keep the current settings.** Large GPU allocations often exhaust the supply of physically contiguous 2 MiB blocks while many GiB are still free. The AMD driver tries hard to get those blocks. File cache occupancy, the pages freed by the previous engine and other users of RAM change how much work that takes. Most stalls here obtained memory successfully. Reclaim also moved some anonymous pages into swap, mainly compressed in RAM. The practical cost is variable startup and occasional first-request latency. There is no evidence of sustained swap thrashing or a steady decode penalty.

**Best next step** is to reuse a loaded engine when practical and measure time to readiness and first token if a start feels slow. Keep other large jobs separate. There is no case here for privileged launcher actions, clearing caches, raising GPU limits or reducing context by default.

## Live host

Snapshot at 18:33:33–18:35:18, before these tests. No running Podman containers or KFD clients. Power profile balanced. The desktop remained in use as a normal session. User activity was not controlled.

| Area | Observed state |
|---|---|
| Host | Ryzen AI Max+ 395, Radeon 8060S, CachyOS `7.3.9-2-cachyos`, 4 KiB pages, one NUMA node, boot 09:02:57, uptime 9 h 30 min at first reading. `iommu=pt`, 512 MiB reported VRAM. |
| RAM | 125.08 GiB usable, 34.80 GiB free, 117.57 GiB available, 82.41 GiB cached, 80.79 GiB inactive file, 2.95 GiB anonymous. Largest individual RSS about 633 MiB (browser), then 401 MiB (T3). RSS can double-count shared pages. |
| GPU | `ttm.pages_limit=27648000 ttm.page_pool_size=27648000` on command line and in sysfs, `dma32_pages_limit=524288`. Effective GTT 113,246,208,000 bytes = 105.47 GiB, 1.09 GiB used on card1. No explicit `amdgpu.gttsize` on command line. Shell hard memlock 40 GiB. |
| VM | `vm.compaction_proactiveness=0`, `compact_unevictable_allowed=1`, `extfrag_threshold=500`, `defrag_mode=0`, `watermark_scale_factor=10`, `watermark_boost_factor=0`, `min_free_kbytes=67584`, `overcommit_memory=0`, `zone_reclaim_mode=0`. Normal min/low/high 16,665 / 48,990 / 81,315 pages. Multi-gen LRU `0x0007`, minimum TTL 100 ms. KSM off. |
| THP | Anonymous `always`, 2 MiB `inherit`, smaller sizes `never`, defrag `defer+madvise`, shmem `advise`, khugepaged defrag 1. About 646 MiB of anonymous THP initially. |
| Swap | Only `/swap/swapfile`, 64 GiB, priority −1. `systemd.zram=0`, no zram device. zswap enabled, LZ4, shrinker enabled, pool cap 30%, accept threshold 90%. `vm.swappiness=60`, `vm.page-cluster=1` from `/etc/sysctl.d/99-swap.conf`, overriding the packaged 100 and 0. Initially 1,703 MiB swap occupied, 1,464 MiB in zswap using 541 MiB RAM. |

Read from `/proc/{cmdline,meminfo,vmstat,buddyinfo,zoneinfo,swaps,pressure/memory}`, sysctls, `/sys/kernel/mm`, module parameters, DRM counters, process status and the boot journal. Unprivileged access denied for `/proc/pagetypeinfo`, TTM debugfs, kernel tracing and raw amdgpu `gttsize`/`gartsize`. Kernel task delay accounting was off. The usable GTT size is directly observable. Kernel source references below are upstream stable 7.3.9, not a reconstruction of every CachyOS patch.

## What varied on December 20

The [update record](../../docs/engine-updates.md#december-20-halogen-02310-and-crucible-0512) and the two update runs' captured launcher output give the following breakdown. Times are approximate launch gates reconstructed from the thermal samples' monotonic timestamps and boot time. Halogen reports the internal engine listener, Crucible the container-to-ready log. Halogen stalls cover two startup intervals. Nano counts are host-wide through the ready sample. These windows differ.

| Start | Profile | Stalls (failed) | Seconds | Swap MiB before → after stop |
|---|---|---:|---:|---:|
| 09:13:19 | Halogen 0.23.9 Flash-Next | 352 (8) | 26 | 3 → 405 |
| 18:19:20 | Crucible 0.51.2 Nano RAM | 19,036 (630) | 27.20 | 230 → 541 |
| 18:21:20 | Nano SSD | 784 (40) | 16.30 | 541 → 540 |
| 18:22:27 | Nano SSD restart | 228 (31) | 15.62 | 540 → 540 |
| 18:23:28 | Nano RAM | 1,539 (89) | 15.91 | 540 → 994 |
| 18:24:35 | Halogen 0.23.10 Flash-Next | 6,137 (98) | 30 | 994 → 1,762 |
| 18:25:54 | Halogen 0.23.10 Qwen4 vision | 4,077 (93) | 8 | 1,761 → 1,788 |

The 19,036 stalls and 764 MiB swap increase cover different periods. The first Nano start added 311 MiB and the fourth run added about 454 MiB despite far fewer stalls. Qwen4 peaked at 2,404 MiB, then gave back about 616 MiB. Full launch-through-stop Halogen totals were 6,194 (99 failed) and 4,251 (95 failed).

**The expensive Halogen interval follows weight pinning.** The count at “KV pool reserved” is a delta since the preceding checkpoint and can include weight preparation, workspace and other host allocations. Assigning every stall to the 4.1 GiB KV buffer would be misleading.

| Flash-Next, 78.4 GiB each | Free 2 MiB blocks initially → after pin → after reservation | Pin time / stalls | Time after pin through reservation / stalls | Explicit KV interval |
|---|---:|---:|---:|---:|
| Morning 0.23.9 | 27,831 → 312 → 322 | 17.7 s / 2 | 5.8 s / 350 | 20.9–23.5 s |
| Evening 0.23.10 | 28,546 → 308 → 15 | 10.2 s / 1 | 18.9 s / 6,136 | 18.5–29.1 s |
| Warm 0.23.10 below | 7,503 → 7,431 → 158 | 1.3 s / 0 | 3.6 s / 300 | 2.0–4.9 s |

The morning and evening starts had almost identical block counts after pinning but very different subsequent costs. A block count cannot show how easily the kernel can reclaim or move the surrounding pages. The morning log estimated 41.4 GiB left after loading versus 37.2 GiB that evening. Qwen4 went from 8,978 to 1,582 to 74 blocks, with zero stalls during pinning and 4,077 in the following interval. The 352 versus 19,036 comparison also spans different allocation paths and observation windows.

## Five short local checks

One engine at a time with the pinned images, 262,144 tokens, one slot, stock defaults, separate empty prompt caches and isolated Pi paths. Before each launch I checked Podman, KFD, balanced power and the Samsung 990 PRO thermal gate, held both GPU and quiet locks, then used [the launcher](../../bin/run.sh) for waited start, status, one smoke generation and stop. All five health checks passed and all five replies were `ready`. Each ended with no container or KFD client and about 1 GiB of GTT. Temporary test directories were removed. No cache drop or manual compaction.

I sampled host counters about every 200 ms, with separate snapshots before start, after waited start, after status plus generation and two seconds after stop. Peaks may be missed. Blocks below count Normal-zone order 9 plus twice order 10 in `/proc/buddyinfo`, in units of 2 MiB. Halogen's own counts above have different timing and scope. File residency from `fincore` covers the main Flash checkpoint, four Nano shards or four Gufo target shards. Times below include the launcher and polling.

| Start → ready → stopped check | Main files resident before | Free / cached GiB before | Blocks before → ready | Wait s | Host stalls to ready (failed) | GTT GiB ready → stopped |
|---|---:|---:|---:|---:|---:|---:|
| 18:35:57 → 18:36:14 → 18:36:24 Halogen Flash | 59.71 GiB | 33.65 / 83.03 | 7,026 → 2 | 16.85 | 313 (6) | 17.59 → 1.05 |
| 18:36:28 → 18:36:48 → 18:36:51 Nano | 324 KiB | 37.52 / 79.34 | 8,845 → 47 | 19.78 | 2,032 (19) | 56.16 → 1.05 |
| 18:36:57 → 18:37:13 → 18:37:16 Nano repeat | 24.80 GiB | 71.38 / 45.65 | 27,985 → 34 | 15.68 | 104 (7) | 56.11 → 1.00 |
| 18:37:31 → 18:38:32 → 18:38:36 Gufo Flash | 0 | 78.81 / 39.16 | 27,990 → 0 | 60.49 | 3,442 (351) | 83.29 → 0.98 |
| 18:38:59 → 18:40:00 → 18:40:03 Gufo repeat | 4.41 MiB | 115.85 / 2.77 | 53,778 → 8,814 | 60.60 | 0 (0) | 88.13 → 1.00 |

All deltas in the next table end at readiness except the last column. Reclaimed volumes use `pgsteal_file` and `pgsteal_anon`, cumulative turnover rather than unique bytes. [Memory PSI](https://docs.kernel.org/accounting/psi.html) is the change in `some total` in milliseconds, a host-wide pressure signal that includes reclaim and other waits. It cannot assign elapsed time to a particular process. Backing I/O uses `pswpout` and `pswpin` in 4 KiB pages. The same page can enter zswap and subsequently be written back.

| Launch | File reclaimed GiB / anon MiB | Migrated GiB | PSI ms | zswap stores MiB | Backing out / in MiB | Swap MiB before → peak → stopped |
|---|---:|---:|---:|---:|---:|---:|
| Halogen | 5.44 / 19 | 0.46 | 74 | 1.39 | 5.93 / 0 | 1,573 → 1,574 → 1,574 |
| Nano | 92.76 / 70 | 3.77 | 571 | 4.63 | 49.59 / 0 | 1,574 → 1,579 → 1,579 |
| Nano repeat | 40.92 / 4 | 0.25 | 177 | 3.66 | 0 / 0 | 1,579 → 1,582 → 1,582 |
| Gufo | 35.89 / 332 | 8.89 | 692 | 169.52 | 140.31 / 0.56 | 1,582 → 1,795 → 1,784 |
| Gufo repeat | 0 / 0 | 0 | 5 | 0 | 0 / 0.24 | 1,781 → 1,781 → 1,775 |

The runs printed five non-crun notices with working direct GPU access. Nano twice warned about its unauthenticated in-container wildcard listener and twice reported lenient request fields. Podman published only to loopback. Both Gufo launches warned that 2 GiB of RAM snapshots cover 72,522 tokens, a reuse limit separate from live context. Gufo drive maxima were 57.85 / 60.85 °C composite and 80.85 / 83.85 °C Sensor 2. The launch gate uses composite. The three shorter runs had start/end composite readings of 48.85–52.85 °C. These measurements do not rule out drive or other timing variation.

## Causes ranked by evidence

1. **High confidence — demand for large physical blocks on the GPU allocation path.** [AMDGPU requests a preferred 2 MiB order](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/amd/amdgpu/amdgpu_ttm.c#L2123-L2130). [TTM permits reclaim and retries at that order](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/ttm/ttm_pool.c#L163-L195), [tries suitable pools and falls back to smaller orders](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/ttm/ttm_pool.c#L813-L849). A large buffer need not be physically contiguous end to end. [Linux counts a stall](https://github.com/gregkh/linux/blob/v7.3.9/mm/page_alloc.c#L4212-L4270) when direct compaction was attempted, excluding deferred/skipped cases. Failure means that attempt did not deliver a page. A retry or lower order may still work. Counts measure neither seconds nor failed application requests.
2. **High confidence — cache state and the preceding allocation/free cycle amplify or suppress stalls.** On the cold Nano run, from 4.01 to 7.02 s, GTT grew from 3,781 to 53,661 MiB, Normal blocks fell from 7,425 to 13, and 1,966 of 2,032 stalls occurred. Over that interval only 52 new THP faults succeeded. A further 53.5 GiB of file reclaim followed through readiness with just 66 more stalls. Stop returned 28,021 large blocks. On restart GTT reached 53,660 MiB with zero stalls at 5.62 s. File reads can consume large blocks and compete with GPU backing, but free blocks from a previous stop and cached weights can also accelerate the next start. Gufo read essentially cold shards twice, yet the second run needed no reclaim or compaction. File cache alone does not predict pressure.
3. **High confidence — ordinary reclaim explains the swap pattern.** Under [multi-gen LRU](https://docs.kernel.org/admin-guide/mm/multigen_lru.html), file and anonymous pages compete for retention. [Swappiness](https://docs.kernel.org/admin-guide/sysctl/vm.html#swappiness) weights relative costs. It is not a percentage of RAM to fill. Most reclaimed pages were file-backed. Some cold anonymous pages acquired swap slots. [zswap](https://docs.kernel.org/admin-guide/mm/zswap.html) compresses pages in RAM and its [pressure shrinker](https://github.com/gregkh/linux/blob/v7.3.9/mm/zswap.c#L1174-L1218) can send old entries to backing storage below the pool cap. The first Gufo start had 35,920 pages each of `zswpwb` and `pswpout`. These overlap. The cold Nano start wrote 49.6 MiB while net swap grew only 5 MiB. [Swap I/O path](https://github.com/gregkh/linux/blob/v7.3.9/mm/page_io.c#L226-L252) and [counter definitions](https://github.com/gregkh/linux/blob/v7.3.9/Documentation/filesystems/proc.rst#L1127-L1178).
4. **Medium confidence — desktop load and THP contribute to variability.** The desktop occupies and sometimes pins pages. Its exact earlier working set and page mobility are unknown. THP `always` affects eligibility. [Defrag `defer+madvise`](https://docs.kernel.org/admin-guide/mm/transhuge.html) normally leaves direct efforts to advised mappings. Changing it cannot remove TTM's separate allocation policy. Gufo's launches saw 1,000 and 1,061 successful THP faults but 3,442 and zero direct compactions. No THP collapses occurred in any start. Uptime allows more churn, yet all five new tests shared one boot and the last had zero stalls. Age alone is a poor predictor.
5. **Low confidence as primary causes — exhausted GTT, a stranded TTM pool, or insufficient swap capacity.** [TTM's page limit](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/ttm/ttm_tt.c#L378-L401) can trigger TTM swapout and feeds [GTT sizing](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/amd/amdgpu/amdgpu_ttm.c#L2185-L2227) and [KFD limits](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/amd/amdgpu/amdgpu_amdkfd_gpuvm.c#L109-L131). The [pool size](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/ttm/ttm_pool.c#L1495-L1505) caps reuse of [eligible allocations](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/ttm/ttm_pool.c#L428-L454). Neither setting reserves 105 GiB up front. [GPUReclaim](https://github.com/gregkh/linux/blob/v7.3.9/Documentation/filesystems/proc.rst#L1292-L1297) peaked at 254 MiB across the sampled runs. GTT returned to baseline and swap never approached 64 GiB.

The [README fragmentation section](../../README.md#host-memory-fragmentation) overstates the diagnosis and safety of the remedy. Zero proactiveness disables periodic proactive work. [Demand-driven kcompactd still runs](https://github.com/gregkh/linux/blob/v7.3.9/mm/compaction.c#L3208-L3233), with 206 wakes during the first Gufo start alone. Manual compaction can move mapped pages and disrupt other applications. The README section was corrected afterwards.

### Allocation differences

- **Halogen 0.23.10** registered 60.69 and 1.39 GiB ranges of file-backed weights, with a separate 47.7 GiB lookup table read on demand. Only the working set and KV allocations largely show up in GTT. On the warm run the server estimated 38.0 GiB left while the kernel reported about 98 GiB available. Treat registered weights as committed for planning. [GPU registration differs from mlock](https://github.com/peonist-ai/halogen-flash-server/blob/v0.23.10/docs/FLAGS.md#L187-L191) and [AMDGPU handles user pointers separately](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/amd/amdgpu/amdgpu_ttm.c#L1241-L1257). The binary's exact HIP call sequence is unknown.
- **Crucible 0.51.2 Nano** [reserves four large weight arenas](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/model/nemochonk/weights.h#L420-L463) with [hipMalloc and device copies](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/model/nemochonk/weights.h#L20-L72), packs scales in slabs, [streams files through reusable staging](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/model/nemochonk/loader.h#L144-L168) and [grows KV by segment](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/model/nemochonk/gpu_forward.h#L435-L456). No evidence that thousands of independent pinned host allocations caused the 19,036 count.
- **Gufo 0.43.0 Flash-Next** uses the [shared uploader](https://github.com/gufo-org/gufo/blob/v0.43.0/src/families/qwen/qwen4exp_engine/rocm/device_model.cpp#L1718-L1747), [device or managed weights](https://github.com/gufo-org/gufo/blob/v0.43.0/src/runtime/hip/managed_alloc.hpp#L66-L97) and [unbuffered reads with a buffered fallback](https://github.com/gufo-org/gufo/blob/v0.43.0/src/runtime/hip/weight_upload.cpp#L191-L233). [Host staging](https://github.com/gufo-org/gufo/blob/v0.43.0/src/runtime/hip/host_allocations.cpp#L13-L45) tries anonymous pinning and registration, with `hipHostMalloc` fallback. Both runs reported all 1,899,233,280 committed snapshot bytes [long-term pinned](https://github.com/gufo-org/gufo/blob/v0.43.0/docs/internal/cache.md#L828-L849). A [separate background GPU state pool](https://github.com/gufo-org/gufo/blob/v0.43.0/src/runtime/hip/state_page_pool.hpp#L75-L104) creates 2 MiB pages and can still grow after readiness.

## What it costs

- **Startup can cost seconds.** Nano's own ready time was 17.96 versus 14.23 s in the pair. Halogen listened after 30 versus 6 s at the same pin. Both cache warmth and allocation work changed. Gufo's loader took 58.00 versus 57.76 s even with thousands fewer stalls. No fixed cost per stall can be inferred.
- **First-token spikes matter.** Gufo's identical 17-token, uncached smoke prompts reached first token in 1,157 versus 130 ms. Status plus request added 160 stalls (67 failed), 677 ms of memory PSI and 1,005 MiB of GTT on the first run, versus zero stalls, zero PSI and 290 MiB on the second. Its state pool had prepared 1,296 versus 2,994 MiB at load completion. This is one pair with different background allocation progress. It does not isolate a causal millisecond cost or measure sustained decode. A 15–57 s plateau at 2,879 stalls in the first load also argues against blaming compaction for the entire wait.
- **Steady slowdown is unproven.** [Nano's earlier two RAM runs](../../docs/crucible.md#ssd-conversation-state) produced medians of 67.98 and 67.99 tokens/s over five 384-token replies despite 19,036 versus 1,539 startup stalls. In these new Nano checks, 20-token prefill took 197 and 193 ms and 22-token decode took 404 and 401 ms, without additional stalls in either request window. Halogen Qwen4 reached 3,986 tokens/s over 32,750 uncached tokens in the update test. [KFD queue eviction time](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/amd/amdkfd/kfd_process.c#L439-L452) reached 163 ms on that request and 189 ms on a shorter one. [Mapping invalidation can pause queues](https://github.com/gregkh/linux/blob/v7.3.9/drivers/gpu/drm/amd/amdgpu/amdgpu_amdkfd_gpuvm.c#L2541-L2572). This counter does not specify the cause or the fraction that delayed the response.
- **Residual swap looks mostly cold.** At 18:41:37, about 1,774 MiB remained occupied, including 1,294 MiB compressed into 468 MiB of RAM. Process `VmSwap` included KRunner, browser processes and T3. From 18:40:17 to 18:42:53, only 19 backing pages were read (76 KiB), zero written, and memory PSI `some` grew by 35 µs. Individual desktop apps can still pay refault latency. Watch sustained swap-ins, writeback and PSI together, not occupied slots alone.
- **No immediate OOM signal in these conditions.** No new OOM kills, allocation-failure or GPU-reset messages in the accessible journal. Peak sampled GTT was 88.41 of 105.47 GiB and minimum reported available RAM 28.07 GiB on the second Gufo launch. These margins are not additive. It still reported 3,662 MiB of outstanding state at load completion. The first Gufo run had more nominal headroom but far fewer large blocks. Additional workloads, vision scratch, a longer context filling out state or an allocation burst could still cause stalls, allocation failure or OOM. No near-limit stress test was attempted.

## Options and recommendation

No change is justified by these runs. If a repeatable problem appears, start by reporting allocation phases, block counts, pressure and timing. A warning at one fixed block count is insufficient to predict a bad start. The riskier alternatives below are for diagnosis or a confirmed capacity problem only.

| Choice | Expected benefit | Cost or risk | Scope and reversal |
|---|---|---|---|
| Report only, reuse the engine and avoid overlapping heavy jobs | Preserves warm state and removes repeated allocations | Leaves RAM occupied during reuse | Operational. Stop normally. Any new launcher check should be optional, read-only and advisory. |
| Smaller per-run context | Less KV and future state demand. Halogen roughly saves 2 GiB of its 4.1 GiB pool at 128K. Nano's dynamic pool limits initial savings. | Shorter usable context. Weight allocation stays large. | Runtime. Restart without the override. |
| Halogen [pool, reserve](https://github.com/peonist-ai/halogen-flash-server/blob/v0.23.10/docs/FLAGS.md#L110-L117) and [host flags](https://github.com/peonist-ai/halogen-flash-server/blob/v0.23.10/docs/FLAGS.md#L187-L191) | Keep KV8, one pool equal to context, automatic fit and default 20 GiB host reserve. `HALOGEN_DMALLOC_LOG=1` would identify large device allocations. | Fit cannot shrink below context. `HALOGEN_FLASH_PIN_TRUNK=0` is refused on v2. `HALOGEN_WEIGHTS_LOCK=1` needs more than the current 40 GiB hard memlock on Flash and can increase pressure on others. | Container only. Extra variables require explicit launcher forwarding, then removal and restart. Avoid mlock and host limit changes. |
| Crucible [admission](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/nemochonk.rs#L124-L196) and [Gufo snapshots](https://github.com/gufo-org/gufo/blob/v0.43.0/docs/cache.md#L68-L89) | Keep Nano `--memory-reserve-gib 12 --conversation-cache-mib 2048` and Gufo `--cache-ram-bytes 2147483648`. Lowering a cache could free at most part of that budget. | Less prefix reuse. Reserve is planning headroom. Gufo `0` selects automatic sizing and may grow the cache. Avoid speculative HIP overrides. | Explicit container flags in the launcher. Restore original flags and restart. |
| [THP](https://docs.kernel.org/admin-guide/mm/transhuge.html) defrag `defer` or enabled `madvise` | Could reduce synchronous work for advised faults or competition for large blocks from other tasks | Less THP coverage may hurt translation performance. TTM still requests 2 MiB. | Runtime sysfs, restore `defer+madvise` and `always`. Persistent only with boot policy or startup configuration. |
| [Proactiveness](https://docs.kernel.org/admin-guide/sysctl/vm.html#compaction-proactiveness) 0 → 20 | May shift some work ahead of bursts if enough movable pages and free space exist | Host-wide CPU and migration, possible queue stalls during serving. Cannot free pinned pages. | Runtime sysctl. Restore 0. Persistence would need sysctl.d. |
| [Watermark scale](https://docs.kernel.org/admin-guide/sysctl/vm.html#watermark-scale-factor) 10 → 20 | Earlier kswapd wake, roughly 126 MiB more spacing on Normal | More background reclaim and possible swap/cache churn. Small next to a 50 GiB burst and no guarantee of larger blocks. | Runtime sysctl, restore 10. Persistent via sysctl.d. |
| Swappiness, [zswap](https://docs.kernel.org/admin-guide/mm/zswap.html) or [zram](https://docs.kernel.org/admin-guide/blockdev/zram.html) | Lower swappiness may spare anonymous pages at the expense of file cache. A larger compressed pool helps only if constrained. | More model rereads. Existing zswap far below cap. Adding zram also spends shared RAM and CPU. No zram device here to resize. | Swappiness runtime or sysctl.d, restore 60. zswap parameters runtime or boot, zram would require new device policy and changing `systemd.zram=0` for generator use. Avoid live swap changes. |
| One-shot [manual compaction](https://docs.kernel.org/admin-guide/sysctl/vm.html#compact-memory) | May increase free high-order blocks before a reproducibly slow start | Global stalls and migration, no guarantee of useful blocks. Include the operation in elapsed time. | Manual privileged write only. No persistent setting or immediate undo of page movement. |
| [Drop clean caches](https://docs.kernel.org/admin-guide/sysctl/vm.html#drop-caches) | Can free file pages and sometimes yield larger blocks | Loses warm weights and lookup data across the host, increases I/O and SSD heat. Cannot release active pins. | One-shot privileged write. Rewarming costs time. Do not automate. |
| TTM limits, `amdgpu.gttsize`, BIOS UMA | More device addressable capacity only if the heap ceiling binds | More physical overcommit risk. A larger pool cap creates no free blocks. A larger firmware carve-out reduces OS RAM. | Treat limits as module/boot policy. KFD, GTT and pool limits are initialized separately. `gttsize` is deprecated. Restore current command line and reboot to reverse. BIOS changes require firmware reversal. Leave IOMMU alone. |

### Possible follow-up only with the user's approval

No commands below were applied. For capacity pressure, the least disruptive trial is a single smaller launch using the existing [launcher controls](../../bin/run.sh#L169-L176), with the usual GPU locks, idle checks and balanced power. Choose one engine. The next ordinary start restores its default.

```bash
env CONTEXT=131072 bin/run.sh halogen start --wait
bin/run.sh halogen smoke
bin/run.sh halogen stop
```

For reproducible multi-minute allocation delays with adequate RAM, compare an untreated launch to a separate launch after **one manual compaction** with engines stopped. This is a proposed operator action in an authorized root shell only. Never invoke it from the launcher. No cache drop.

```bash
time sh -c 'echo 1 > /proc/sys/vm/compact_memory'
```

Only if that improves total time and the problem recurs, consider a separate, reversible runtime experiment. Writing a nonzero value triggers a proactive pass. Record the original value first and restore it immediately after testing. No persistent config is proposed.

```bash
original=$(sysctl -n vm.compaction_proactiveness) && sysctl -w vm.compaction_proactiveness=20
# After the trial, in the same authorized shell
sysctl -w "vm.compaction_proactiveness=$original"
```

Match profile, cache residency, RAM usage, free block distribution, temperature and desktop activity across repeats. Compare total wait including preparation, first-token latency, sustained decode, memory PSI, swap reads/writeback and queue evictions. Keep a change only if it improves user-visible time without worsening serving or desktop responsiveness. To identify exact callers, a separately authorized kernel trace would need allocation orders, direct compaction, reclaim and AMD queue events correlated with engine timestamps. The original 19,036-event run has no such trace or pre-launch buddy breakdown. A later trace can test the mechanism but cannot recover that missing history.
