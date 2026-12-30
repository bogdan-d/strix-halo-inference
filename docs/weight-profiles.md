# Weight profiles

The CLI and dashboard share `config/weights.json`. Halogen and Gufo use `default` for ordinary starts. Other keys are explicit choices such as Gufo's `lora` and Halogen's `abliterated-r2`. Halogen's validated lower-memory `abliterated-ht43` profile shares r2's companion directory but has a separate prompt cache; see [trial results](engine-updates.md#november-15-ht43-abliterated-trial). Halogen r2 carries its own MTP head and reuses pinned stock n-gram, tokenizer and optional vision companions through reflink copies. A profile selects model files and their manifest, not arbitrary launch flags. All profiles of an engine use the same release image. Gufo profiles can select their served model ID, context limit and drafting method. Halogen derives the served model ID from the checkpoint, and its profile records that ID for clients.

```bash
bin/run.sh gufo weights
bin/models.sh check gufo lora
bin/models.sh verify gufo lora
bin/run.sh gufo start --weights lora --wait
```

Stop the running engine before switching. `status` reports the actual weight path and profile label from the container. A profile's writable cache is `CACHE_ROOT/ENGINE/PROFILE`; model storage stays read-only at `/models`. Cache clearing removes all profiles' prompt state for the chosen engine, including older caches directly in the engine directory. Changing a profile's weights should use a new profile name if its engine cannot guarantee cache invalidation by weight identity.

For Halogen, run `bin/models.sh download halogen PROFILE --projector` to provision image input. The profile defaults to `default`. Halogen’s two abliterated profiles share a tower in their checkpoint directory. Use `bin/models.sh verify halogen PROFILE --projector` to verify it. Installed-profile listings check the base manifest. A vision-enabled start also checks the optional files.

## Crucible Mistral 5 Nano

`mistral-5-nano` is the only Crucible profile, selected automatically when omitted. [Its manifest](../config/crucible-files.tsv) pins four safetensors shards, the index, parameters, Tekken tokenizer and license under `mistralai/NemoChonk-Nano-95B-A7B-Preview`. It also pins the OpenUncensored v2 sidecar, README and license under `OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored`. Run `bin/models.sh download crucible` even if you have the stock checkpoint, then `bin/run.sh crucible start --wait`. Select [Stock, Prime, Abliterated or Prime + Abliterated](crucible.md#choose-the-model-per-request) in the request’s `model` field. The 58.98 GiB checkpoint includes vision and MTP. Neither requires an optional manifest. `VISION=off` retains all four API IDs. They share one stream with a default context of 262,144 tokens and a 2 GiB RAM-only snapshot budget. See [launch settings and limits](crucible.md).

## Halogen settings

Select weights on the Halogen card, open **Halogen settings** and click **Save settings**. Changes apply to the next **Start** or **Start with NPU**. Each weight profile has its own saved choices. The desktop app and browser store them separately. **Use defaults** resets the form. Click **Save settings** to keep the reset or **Cancel** to discard it. Image input stays on the card.

| Control | Default | Other choices | CLI equivalent |
| --- | --- | --- | --- |
| Speculative decoding | Auto | Off on every profile, MTP or DFlash2 on Qwen4 | `HALOGEN_DRAFTER=auto`, `off`, `mtp` or `block` |
| Pi starting effort | XHigh | Off, Low and either Medium on Qwen3.8 or High on Qwen4 | `HALOGEN_REASONING=xhigh`, `off`, `low`, `medium` or `high` |
| Maximum thinking tokens | Off | 1K, 2K, 4K, 8K, 16K, 32K, 64K | `HALOGEN_MAX_THINKING_TOKENS=0` or the token count |
| Context | 256K | 32K, 64K, 128K and, on Qwen4 only, 512K, 768K and 1M | `CONTEXT=262144`, `32768`, `65536`, `131072`, `524288`, `786432` or `1048576` |
| Active slots | 1 | 2, 4, 8 | `HALOGEN_KV_SLOTS=1`, `2`, `4` or `8` |
| Prompt cache | Fast | Repeatable, Off | `HALOGEN_PROMPT_CACHE=2`, `1` or `0` |
| SSD cache | 16 GiB | Off, 4, 8, 32, 64 GiB | `HALOGEN_SSD_GIB=16`, `0`, `4`, `8`, `32` or `64` |
| 8-bit KV cache | On | Off uses 16-bit KV | `KV8=on` or `off` |

**Auto** uses DFlash2 on HT5 and the model’s draft head on Qwen3.8. **Off** disables both model drafting and prompt lookup. `SPECULATIVE=off` also forces this mode. Check the active drafter with `bin/run.sh halogen status` after startup.

**Maximum thinking tokens** sets the default limit for the reasoning block. Choose **8K** or run `HALOGEN_MAX_THINKING_TOKENS=8192 bin/run.sh halogen start --weights qwen4-35b-a3b --wait`. **Off** omits the variable from the container. Halogen still reserves room for the visible answer. An explicit `max_thinking_tokens` in a request overrides the server value. Pi’s effort and combined completion limit stay independent. The cap can close the thinking block while the model continues explaining its work in the answer. See [Halogen’s budget rules](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.0/docs/token-budgets.md) and [local tests](engine-updates.md#december-30-halogen-0270).

**Context** sets both the per-request ceiling and the shared KV pool size. [Qwen4 supports 1,048,576 tokens natively](https://huggingface.co/Qwen/Qwen4-35B-A3B/blob/main/config.json). Use `CONTEXT=1048576 bin/run.sh halogen start --weights qwen4-35b-a3b --wait` for 1M. Larger windows reserve more GPU memory, even for short requests. The [1M text check](engine-updates.md#december-23-halogen-0241) used 14.1 GiB for 8-bit KV. Slots let requests run together. They share that pool, including space for replies. Keep one slot for a single large conversation. A smaller context limits Pi’s window too. Turning off 8-bit KV increases memory use.

**Fast** reuses conversation prefixes and reply state. **Repeatable** saves complete prefill chunks for more consistent results on repeated prompts. Short chats may get no reuse in this mode. **Off** disables prompt reuse and SSD storage. For RAM-only reuse, leave prompt caching on and turn **SSD cache** off. Halogen then receives no cache directory. Existing files stay on disk. The launcher uses its own `HALOGEN_SSD_GIB=0` for Off because upstream treats a zero disk budget as unlimited. [Upstream cache and pool guide](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.0/docs/configuration.md)

## Gufo settings

Select weights on the Gufo card, open **Gufo settings** and click **Save settings**. Changes apply to the next **Start**. As on Halogen, each weight profile keeps its own choices, and the desktop app and browser store them separately. In weight names, **QFN** stands for Qwen3.8 Flash-Next.

| Control | Default | Other choices | CLI equivalent |
| --- | --- | --- | --- |
| Speculative decoding | Auto | Off on every profile, MTP on Qwen4 with [its MTP head](#gufo-qwen4-35b-a3b) installed | `SPECULATIVE=on`, `off` or `mtp` |
| Pi starting effort | XHigh | Off and Low, plus Medium on Qwen3.8, High on Qwen4 or both on Inkling | `GUFO_REASONING=xhigh`, `off`, `low`, `medium` or `high` |
| Context | 256K, or 128K on 27B | 32K up to the default and, on Qwen4 and Inkling, 512K, 768K and 1M | `CONTEXT=262144` or another token count |
| Sessions | 1 | 2, 4, 8 | `GUFO_SESSIONS=1`, `2`, `4` or `8` |
| RAM cache | 2 GiB | Off, 1, 4, 8 GiB | `GUFO_RAM_GIB=2`, `0`, `1`, `4` or `8` |
| SSD cache | 16 GiB | Off, 4, 8, 32, 64 GiB | `GUFO_SSD_GIB=16`, `0`, `4`, `8`, `32` or `64` |

**Auto** uses the profile’s own drafter: DFlash2, or MTP on the two IQ4_XS profiles and **QFN MTP**. The dialog names it.

**Context** applies to each session, unlike Halogen’s shared pool. Gufo maps session memory as conversations grow, so startup figures understate what long conversations need. [Measurements](engine-updates.md#december-25-halogen-0242-gufo-0450-and-crucible-0580). If the full windows of all sessions do not fit, upstream documents that Flash-Next and 27B sessions share the available memory and a request waits until it fits. [Upstream guide](https://github.com/gufo-org/gufo/blob/v0.45.0/docs/cli/text.md)

At 2 GiB, Gufo warns that the RAM cache covers less than the full context. This is expected. Raise it if long conversations are reprocessed.

The RAM and SSD caches are independent. With SSD cache off, Gufo receives no cache directory and existing files stay on disk. `max_context` in [config/weights.json](../config/weights.json) sets the largest window for each profile. Flash-Next needs YaRN above its native 256K, which the launcher does not enable.

## Halogen stock Qwen3.8 27B

The `27b` profile serves `halogen-qwen3.8-27b` with one slot at 262,144 tokens by default. Its text manifest provisions the 12.84 GiB HT4 checkpoint with its built-in draft head and six Flash-Next tokenizer companions (21.85 MiB), kept as reflink copies on this host. The entrypoint budgets 10.1 GiB for the default 8-bit KV cache at this context. [Halogen 0.27.0 model guide](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.0/docs/qwen3.8-27b.md)

```bash
bin/models.sh download halogen 27b
bin/run.sh halogen start --weights 27b --wait
```

For image input, stop the text engine, download the optional 0.86 GiB tower, and restart. Text and vision use the same API model ID.

```bash
bin/run.sh halogen stop
bin/models.sh download halogen 27b --projector
VISION=on bin/run.sh halogen start --weights 27b --wait
```

The launcher [sets Pi's default](pi.md#how-the-launcher-sets-up-pi) to `halogen/halogen-qwen3.8-27b` for `27b` to `halogen/halogen-qwen3.8-27b:heretic` for `27b-heretic` and to `halogen/halogen-qwen3.8-27b:heretic-v2` for `27b-heretic-v2`, at the launch context with the Flash-Next thinking levels, since they use the same chat template. Run `pi`.

### Heretic adapters

Halogen 0.27.0 serves PEFT LoRA adapters from the `adapters/` directory beside the checkpoint, one subdirectory per adapter. The `27b-heretic` profile serves three: `halogen-qwen3.8-27b:heretic` (the publisher default), `:trial-003` and `:trial-006`. A request picks one through its `model` field. Halogen stays healthy even when it refuses every adapter, so the check below asserts the three loaded IDs and an empty refusal list, then sends one short request to `:heretic`. The plain `halogen-qwen3.8-27b` stays the stock model, which the launcher's smoke and live checks use because it is listed first. Pi selects `:heretic` for this profile through `pi_model` in [config/weights.json](../config/weights.json). `/v1/models` lists each loaded adapter, and `/health` lists `adapters.loaded` and `adapters.refused`. An adapter Halogen cannot use is named there and in the log, and the server still starts. [Halogen 0.24.2 adapters](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.0/docs/qwen3.8-27b.md#lora-adapters)

```bash
bin/models.sh download halogen 27b-heretic
bin/run.sh halogen start --weights 27b-heretic --wait
curl -fsS http://127.0.0.1:8731/health | python -c 'import json,sys; a=json.load(sys.stdin)["adapters"]; ids=sorted(x["id"].split(":")[1] for x in a["loaded"]); assert ids==["heretic","trial-003","trial-006"] and not a["refused"], a; print("adapters ok:", ids)'
curl -fsS http://127.0.0.1:8731/v1/chat/completions -H 'Content-Type: application/json' -d '{"model": "halogen-qwen3.8-27b:heretic", "temperature": 0, "max_tokens": 8, "chat_template_kwargs": {"enable_thinking": false}, "messages": [{"role": "user", "content": "Reply with the word ready."}]}'
pi --provider halogen --model halogen-qwen3.8-27b:heretic --thinking xhigh
```

Keep adapters out of the stock `27b` directory. With any adapter loaded, the entrypoint switches the 27B trunk to `HALOGEN_HT_INT=0` for every request. On December 7 that made stock requests about 10% slower and changed their greedy text slightly. Adapter requests decoded within about 7% of stock requests on the same server. [Measurements](engine-updates.md#december-7-halogen-0222) · [0.22.4 entrypoint](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.4/deploy/entrypoint.sh#L857-L908)

The profile has its own directory, `peonist-ai/halogen-qwen3.8-27b-ht4-heretic`, because Halogen only reads `adapters/` beside the checkpoint. Its [manifest](../config/weights/halogen-27b-heretic.tsv) pins the stock checkpoint, the six tokenizer files and the three adapters' config and tensors at publisher revision `dbbad6028a589c99a5316cc4c565c991c6f585c7`. A fresh download fetches real files. On this host the checkpoint is a Btrfs reflink of the `27b` file, so it adds no disk. `tokenizer` is a relative symlink to the `27b` directory. Each `adapters/NAME` is a relative symlink to `../../../nchapman/Qwen3.8-27B-Heretic-LoRA/peft/NAME`; the read-only `/models` mount resolves them inside the container. The checkpoint itself must stay a regular file, because `bin/models.sh` checks file sizes without following symlinks. Image input uses the 27B tower in its own directory: `bin/models.sh download halogen 27b-heretic --projector`, then start with `VISION=on`. `trial-007` is not served because it is byte-identical to `heretic`. Halogen converts the adapters to `/tmp` inside the container on each start, in about 0.1 s each, because `/models` is read-only.

The four PEFT directories live under `/home/bogdan/models/nchapman/Qwen3.8-27B-Heretic-LoRA/peft/`. The three served ones match publisher revision `dbbad6028a589c99a5316cc4c565c991c6f585c7` by SHA-256 and are pinned through the `27b-heretic` manifest.

| PEFT directory | Publisher trial | Refusals out of 100 | First-token KL (nats) |
| --- | ---: | ---: | ---: |
| `heretic` | 007 (publisher default) | 8 | 0.1253 |
| `trial-003` | 003 | 45 | 0.1211 |
| `trial-006` | 006 | 76 | 0.0636 |
| `trial-007` | 007 | 8 | 0.1253 |

The publisher measured 99 refusals out of 100 on the base model. Lower KL means the first-token distribution stayed closer to stock on its separate harmless evaluation set. The PEFT config and tensors for `heretic` and `trial-007` have identical hashes. [Adapter evaluation and Pareto trials](https://huggingface.co/nchapman/Qwen3.8-27B-Heretic-LoRA/blob/dbbad6028a589c99a5316cc4c565c991c6f585c7/README.md)

### Heretic v2

`27b-heretic-v2` on both engines serves the publisher’s December 8 re-extraction beside v1. The publisher says v1 kept refusing with thinking on, because it targeted only the non-thinking direction. v2 targets both.

| Publisher’s v2 results | Stock | v2 |
| --- | ---: | ---: |
| Refusals, thinking off | 100 of 100 | 23 of 100 |
| Refusals, thinking on | 24 of 24 | 4 of 24 |
| KL from stock (nats) | — | 0.2654 |

Do not compare these counts directly with the v1 table above. v2 adds a refusal classifier to the keyword matcher. By keywords alone it scored 12 of 100 with thinking off and 0 of 24 with it on. Its KL combines both modes: 0.1905 with thinking off and 0.0749 with it on. We checked that v2 loads and changes replies, not its refusal rates or quality. [Publisher results](https://huggingface.co/nchapman/Qwen3.8-27B-Heretic-LoRA/blob/b6eb9fb69d511c5fd874c45772a418bf5a20f001/README.md) · [Local checks](engine-updates.md#december-25-heretic-v2-for-qwen38-27b)

```bash
bin/models.sh download halogen 27b-heretic-v2
bin/run.sh halogen start --weights 27b-heretic-v2 --wait
bin/run.sh halogen stop
bin/models.sh download gufo 27b-heretic-v2
bin/run.sh gufo start --weights 27b-heretic-v2 --wait
```

On Halogen, select `halogen-qwen3.8-27b:heretic-v2` in the request’s `model` field. The plain ID stays stock. Gufo applies v2 by default, and scale 0 serves stock for one request. Both [Halogen](../config/weights/halogen-27b-heretic-v2.tsv) and [Gufo](../config/weights/gufo-27b-heretic-v2.tsv) manifests pin the rank-4 adapter at `b6eb9fb6`. Halogen’s profile has its own directory, laid out like v1’s, with the checkpoint as a reflink on this host. The publisher removed the v1 GGUF and two v1 trials from its main branch, so keep the local v1 files.

## Halogen Qwen4 35B-A3B

The `qwen4-35b-a3b` profile serves stock Qwen4 35B-A3B as `halogen-qwen4-35b-a3b`. The [manifest](../config/weights/halogen-qwen4-35b-a3b.tsv) pins the [HT5 release](https://huggingface.co/peonist-ai/halogen-qwen4-35b-a3b-ht5/tree/e4a17ae6fe07f51a71143ddc01eb9eead0f9392f) with both drafters and the six Qwen4 tokenizer files. The text profile takes 41.66 GiB. Use Halogen 0.24.0 or later. [Upstream Qwen4 guide](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.0/docs/qwen4-35b-a3b.md)

**Moving from HT4.** Both Halogen quantizations use `qwen4-35b-a3b-ht4-ngram.hgn`. Keep that filename. Before downloading, you can hard-link the existing file into the new `peonist-ai/halogen-qwen4-35b-a3b-ht5/` directory on the same filesystem. The v2 draft head, tokenizer and optional vision tower are also identical. The downloader verifies existing files and fetches missing ones. Gufo’s Qwen4 profiles use separate GGUF files.

```bash
bin/models.sh download halogen qwen4-35b-a3b
bin/run.sh halogen start --weights qwen4-35b-a3b --wait
bin/run.sh halogen stop
# Optional image input
bin/models.sh download halogen qwen4-35b-a3b --projector
VISION=on bin/run.sh halogen start --weights qwen4-35b-a3b --wait
```

- **Memory** with vision, one slot and 256K context was 35.7 GiB at startup on 0.24.1. The 19.07 GiB lookup table uses the file cache on demand.
- **Drafting** defaults to the 305 MB `qwen4-35b-a3b-dflash2-ht5-mixed.hgn`. Select **MTP** for the 510 MB `qwen4-35b-a3b-drafter-v2.hgn`. Both files live beside the HT5 checkpoint.
- **Concurrency** defaults to one active request here. [Halogen settings](#halogen-settings) allow up to eight slots sharing the same pool.
- **Reasoning:** the chat template knows `low`, `high`, `xhigh` and `off`, with `high` the default. Halogen maps `minimal` to `low`, `medium` to `high` and `max` to `xhigh`, and refuses unknown names with HTTP 400. `reasoning_effort: "none"` or `chat_template_kwargs: {"enable_thinking": false}` turns thinking off. Tool calls were checked with thinking off.
- Since 0.22.3 a Qwen4 request without `temperature` samples at 1.0, with `top_p` 0.95 and `top_k` 20. Send `"temperature": 0` for greedy comparisons.
- `HALOGEN_THINK_PRESENCE_PENALTY` is off here. It applies only inside reasoning on sampled requests that omit `presence_penalty`. Pi sends 0.0 at the thinking levels and 1.5 at off, so its values take precedence. If long sessions repeat their reasoning, remove `presence_penalty` from the model’s base `samplingParams`, keep its off override, and add `--env HALOGEN_THINK_PRESENCE_PENALTY=1.5` to the Halogen container arguments in `bin/run.sh` for that trial. Halogen notes that the penalty can introduce Chinese text. [Release notes](https://github.com/peonist-ai/halogen-flash-server/blob/v0.22.4/CHANGELOG.md#0223)
- **Image input** uses the optional 893,196,800-byte [vision tower](../config/weights/halogen-qwen4-35b-a3b-projector.tsv) and the same model ID. Enable it on the card or set `VISION=on`. [HT5 validation](engine-updates.md#december-23-halogen-0241)
- **Pi:** the launcher [sets Pi's default](pi.md#how-the-launcher-sets-up-pi) to `halogen/halogen-qwen4-35b-a3b` at the launch context with Qwen's recommended thinking and non-thinking sampling, as for Gufo's Qwen4. Run `pi`. Pi exposes off, low, high and xhigh.

## Gufo image input

Download the projector separately from the text weights. All five named Flash-Next profiles share the same projector download. The second command below selects the different 27B projector. Use `verify` in place of `download` to recheck SHA-256.

```bash
bin/models.sh download gufo default --projector
bin/models.sh download gufo 27b-heretic --projector
env VISION=on bin/run.sh gufo start --weights 27b-heretic --wait
```

| Profile | Image configuration permitted by the launcher | Sources and local checks |
| --- | --- | --- |
| `default` | Stock 0.45.0, AR or DFlash2 | [Flash-Next model guide](https://github.com/gufo-org/gufo/blob/v0.40.0/docs/models/qwen3.8-flash-next.md#images). Identified red, blue and both image orders and recovered from a cancelled image stream with DFlash2 on December 5, 2026. [Local check](engine-updates.md#december-5-dflash2-becomes-the-flash-next-default) |
| `mtp` | Stock 0.45.0, AR or MTP | [November 24 image checks](engine-updates.md#november-24-image-input), run as `default` before December 5 |
| `lora` | Stock 0.45.0, Huihui adapter, AR or DFlash2 | [December 25 text checks](engine-updates.md#december-25-halogen-0242-gufo-0450-and-crucible-0580) |
| `inkling-2-mini` | Stock 0.45.0, AR or DFlash2, BF16 projector | [0.40.0 DFlash2 and image checks](engine-updates.md#december-5-gufo-0400) |
| `inkling-2-mini-lora` | Stock 0.45.0, AtomicChat adapter, AR or DFlash2 | [December 25 text checks](engine-updates.md#december-25-halogen-0242-gufo-0450-and-crucible-0580) |
| `27b-heretic` | Stock 0.45.0, Heretic adapter, AR or DFlash2 | [December 25 text checks](engine-updates.md#december-25-halogen-0242-gufo-0450-and-crucible-0580) |
| `27b-heretic-v2` | Stock 0.45.0, Heretic v2 adapter, AR or DFlash2; images untested | [December 25 text checks](engine-updates.md#december-25-heretic-v2-for-qwen38-27b) |
| `qwen4-35b-a3b` | Stock 0.45.0, AR, DFlash2 or MTP, BF16 projector | [December 9 DFlash2 image check](engine-updates.md#december-9-gufo-qwen4-dflash2) |
| `qwen4-35b-a3b-lora` | Stock 0.45.0, SC117 adapter, AR, DFlash2 or MTP; images untested with the adapter | [December 25 text checks](engine-updates.md#december-25-halogen-0242-gufo-0450-and-crucible-0580); [December 10 MTP checks](engine-updates.md#december-10-gufo-lora-fork-and-qwen4-mtp) |
| `qwen4-35b-a3b-q8` | Stock 0.45.0, AR, DFlash2 or MTP, BF16 projector | [December 9 Q8 image check](engine-updates.md#december-9-gufo-qwen4-ud-q8_k_xl) |
| `qwen4-35b-a3b-q8-lora` | Stock 0.45.0, SC117 adapter, AR, DFlash2 or MTP; images untested | [December 25 text checks](engine-updates.md#december-25-halogen-0242-gufo-0450-and-crucible-0580); [December 10 MTP checks](engine-updates.md#december-10-gufo-lora-fork-and-qwen4-mtp) |
| `iq4-xs`, `iq4-xs-lora` | Stock 0.45.0 with the pinned IQ extension, AR or MTP | [December 25 text checks](engine-updates.md#december-25-halogen-0242-gufo-0450-and-crucible-0580). Both profiles identified red, blue and both image orders and recovered from a cancelled image stream on November 24, 2026. Both stayed below 75 GiB sampled host GTT. [Local measurements](engine-updates.md#november-24-image-input) |

The launcher passes `--mmproj /models/unsloth/REPO/vision/mmproj-BF16.gguf` only for `VISION=on`. The subdirectory matters because Gufo automatically opens a sidecar of that name in the target directory or its parent. A text-only start reports a conflicting file if it finds one there. An unmanaged `GUFO_MODEL` has no pinned projector pairing. [Gufo sidecar discovery](https://github.com/gufo-org/gufo/blob/v0.37.0/src/families/qwen/vision/encoder.hip#L596-L609)

On November 24, 2026, the loader reported `vision_prepared resident_bytes` of 903,984,064 (862.1 MiB) for Flash-Next and 927,587,264 (884.6 MiB) for 27B. At 262,144 tokens the Flash-Next admission estimate adds about 2.50 GiB per image-capable slot for embeddings and positions. The 27B profile uses 131,072 tokens. Its embeddings cost 20 KiB per merged image token (5,120 float32 values), up to 320 MiB for one 16,384-token image. Both encoders also allocate scratch according to image size. See the [November 24 GPU runs](engine-updates.md#november-24-image-input) for measured host memory, GTT, swap and generation results. [Encoder upload and scratch](https://github.com/gufo-org/gufo/blob/v0.37.0/src/families/qwen/vision/encoder.hip#L526-L573), [Flash-Next session estimate](https://github.com/gufo-org/gufo/blob/v0.37.0/src/models/qwen38_flash_next/engine.cpp#L362-L372), [27B image limits](https://github.com/bogdan-d/gufo/blob/8f6504df/docs/models/qwen3.8-27b.md#images)

## Register a checkpoint or quant

Add an entry under its engine in `config/weights.json`. Profile names use lowercase letters, digits and hyphens. Paths are relative to `/home/bogdan/models` (or `MODELS_DIR`); manifests are relative to `config/`.

```json
"trial-q4": {
  "label": "Trial Q4",
  "model": "publisher/model/quant/first-shard.gguf",
  "mtp": "publisher/model/MTP/matching-head.gguf",
  "manifest": "weights/gufo-trial-q4.tsv"
}
```

- Gufo's `model` is the target GGUF or its first shard. Set `mtp` or `dflash` to the profile’s default drafter path. Include all target files and the default drafter in the manifest. For a DFlash2 profile with an alternative MTP head, set `mtp_manifest` to a separate one-file manifest. Its destination is also the path passed to `--mtp-model` for `SPECULATIVE=mtp`. The optional `served_model` and `context` select the API model ID and the default context in tokens. `max_context` allows a larger window and otherwise equals the default. Add new Gufo model IDs to `config/pi/models.json` too, because the launcher reads their effort levels from it. Include the optional GGUF `adapter` in the manifest too. Gufo registers the adapter for [per-request text LoRA](#per-request-text-lora).
- Halogen's `model` is the checkpoint file. Set `served_model` to the ID the checkpoint serves if it differs from Flash-Next. For an adapter profile, `pi_model` names the `served_model:adapter` ID that the launcher registers in Pi. Place `tokenizer/`, the matching optional vision tower, model-specific companions and, for 27B, an optional `adapters/` directory beside the checkpoint. List the tower in the profile’s `projector_manifest` and the required companions in `manifest`.

A manifest has tab-separated columns: SHA-256, byte size and destination path. By default destinations are relative to the model root. Projector and optional MTP destinations are always relative to the model root. For the base manifest, an optional profile `directory` prefixes each path; the Halogen default profile uses its repository directory and existing manifest. Preserve its directory and manifest mapping to the pins in `config/pins.env`. Gufo's default manifest, `config/gufo-files.tsv`, uses the six-column form below because its drafter comes from a second repository.

For downloadable alternative profiles, add three columns to each row: source Hugging Face repository, immutable revision and source file path. This allows a local destination to differ from its upstream path. Pin all downloaded files, including shared companions, then use `bin/models.sh download ENGINE PROFILE`. Existing files are checked and never deliberately overwritten. Download sources without an explicit source-file column retain the NPU convention of dropping the destination's first path component; new profiles should supply the explicit sixth column.

Locally generated files have only the first three columns. A missing local file fails with “Provision this profile first”; the downloader cannot recreate a patch. Record its source revision, patch hashes and exact generation command in the update record, and hash the output into its manifest.

Restart the dashboard helper after changing the catalog, and refresh the page. Missing or incomplete profiles stay visible but cannot be started. After provisioning, run full verification, health, a real generation and the engine's live lifecycle test before treating the profile as validated.

A profile does not add engine compatibility. For other IQ quantizations, see [Gufo extensions](gufo-extensions.md) before adding them. The `iq4-xs` and `iq4-xs-lora` profiles declare `"extension": "flash_next_iq"`; they require the separately installed, image-specific native module before they become available. Ordinary Gufo profiles do not mount the extension store. See the extension guide for provisioning and validation status.

### Removed unused files

On December 21, 2026, these files were deleted from `/home/bogdan/models`. No profile referenced them, so no launch changed:

- `unsloth/Inkling-2-Mini-GGUF/dspark-Inkling-2-Mini-Q8_0.gguf` (0.5 GB): the Inkling DSpark drafter, replaced by DFlash2 on December 2. Gufo 0.40.0 refuses it.
- `qwen38-flash-next-drafter-r2.hgn` in `peonist-ai/halogen-qwen3.8-flash-next` and `Quat3rnion/halogen-qwen3.8-flash-next-v2-abliterated` (2.9 GB together): Halogen's non-HT4 drafter, which it loads only when the pinned HT4 file is missing.
- `nazeshinjite/Qwen3.8-Flash-Next-Abliterated-LoRA/UD-IQ4_XS-d9620119`: the historical merged IQ4_XS comparison copy. Current profiles use the stock shards and separate adapter.
- `huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF/patch-unsloth` (3.4 GB): huihui's patch tool, used to build the retired abliterated Gufo profiles.
- `unsloth/Qwen3.8-27B-GGUF/Qwen3.8-27B-UD-Q8_K_XL.gguf` (29.3 GiB): the 27B Q8 file used only by Gufo build-harness trials.
- `LPFchan/Qwen4-35B-A3B-Multilingual-Fix-LoRA` and `LPFchan/Qwen3.8-Flash-Next-Multilingual-Fix-LoRA`: output-head adapter test material. The launcher has no profile for them.

## Gufo Inkling 2 Mini

The `inkling-2-mini` profile serves the stock 26B looped MoE with one session at 262,144 tokens by default. [Gufo settings](#gufo-settings) go up to its native window of 1,048,576. Text requests use `inkling-2-mini` at `http://127.0.0.1:8080/v1`. It uses the pinned release image with gufo-org’s DFlash2 drafter, the only Inkling drafter since 0.40.0. Select `SPECULATIVE=off` for autoregressive decoding. The launcher [sets Pi's default](pi.md#how-the-launcher-sets-up-pi) to `gufo/inkling-2-mini`, or its `-vision` variant with `VISION=on`. Even at reasoning effort `none`, budget tokens for the model’s short thought before the answer. [Upstream model guide](https://github.com/gufo-org/gufo/blob/1fefd8ff/docs/models/inkling-2-mini.md)

```bash
bin/models.sh download gufo inkling-2-mini
bin/run.sh gufo start --weights inkling-2-mini --wait
bin/run.sh gufo stop
# Optional image input
bin/models.sh download gufo inkling-2-mini --projector
VISION=on bin/run.sh gufo start --weights inkling-2-mini --wait
bin/run.sh gufo stop
```

Use `inkling-2-mini-lora` in the same download and launch commands for AtomicChat. This profile shares the stock base, DFlash2 drafter, projector and API IDs. Its manifest also pins the 43,805,184-byte adapter at `08c8d66f208fc48bb0d801cd5374e38fc691cfd3`. All 49 A/B pairs target supported operations (24 attention outputs, 24 routed expert down projections and the token embedding). [Pinned files](../config/weights/gufo-inkling-2-mini-lora.tsv)

The base manifest pins Unsloth’s 17,629,760,736-byte UD-Q4_K_XL at `8078d149286eec7193795413b9e0643da6d11fa1` and Gufo’s 300,207,584-byte DFlash2 Q4_K_M drafter at `96e03104870e60b3ac1220ed24150bba9c4eb5a6`. Upstream measured DFlash2 at 91.8 tokens/s for one user on eight chat prompts, against 78.5 for the earlier DSpark drafter and 52.3 autoregressive. The optional 641,805,760-byte BF16 projector lives under `vision/`. The vision endpoint also accepts the alias `inkling-2-mini-vision`. The target must use the mainline `inkling2_loop` format with 24 physical blocks. Older layouts are incompatible. [Gufo asset lock](https://github.com/gufo-org/gufo/blob/1fefd8ff/src/models/inkling2/models.lock.json) · [Provider implementation notes](https://github.com/gufo-org/gufo/blob/v0.37.0/docs/internal/models/inkling-2-mini/README.md)

UD-Q4_K_XL is the smallest stock Unsloth file at this revision with the Q8_0 embedding, Q8_0 output head and matching NVFP4 or Q8_0 expert pairs required for Gufo’s fast verification path. The smaller UD-Q4_K_M (16.61 GB) uses Q5_K in four expert gate/up tensors. UD-IQ4_XS (15.73 GB) has a Q6_K output head. Both have tensor types supported by the generic loader and remain untested here in AR mode. Smaller files include types the loader rejects. Unsloth reports 98.0% top-token agreement for Q4_K_XL against UD-Q8_K_XL. [Quant comparison](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF/blob/8078d149286eec7193795413b9e0643da6d11fa1/README.md) · [Gufo engine](https://github.com/gufo-org/gufo/blob/v0.37.0/src/models/inkling2/engine.cpp) · [Accepted tensor types](https://github.com/gufo-org/gufo/blob/v0.37.0/src/models/inkling2/tensor_ref.hpp)

## Gufo Flash-Next DFlash2

Since December 5 the `default` Flash-Next profile drafts with incoai’s DFlash2 instead of the shared MTP head. Gufo 0.40.0 added this drafter (#1550). Its [manifest](../config/gufo-files.tsv) pins the four UD-Q4_K_XL shards and the 362,124,704-byte Q4_K_M drafter at `4f5a39be8f0a9e9a573ac9824251830a8f4096d9`. Image input passed with it; see the [table above](#gufo-image-input). The `mtp` profile serves the same shards with the shared Q8_0 MTP head, as `default` did before; its [manifest](../config/weights/gufo-mtp.tsv) pins the same shards plus the head, so the download adds only the head. Its prompt cache is separate. Both serve `qwen3.8-flash-next`, so Pi needs no change. The `iq4-xs` and `iq4-xs-lora` profiles keep the MTP head because DFlash2 is untested with the IQ extension; the `lora` profile drafts with DFlash2. In the A/B, DFlash2’s greedy decoding, with output identical to MTP, was 5.9% faster on short prompts and 2.9% faster by geometric mean on two 37K-token prompts: 6.1% on the diff and effectively tied (−0.2%) on the full-file rewrite. Sampled runs were 13.5% faster but produced different text from the same seed, so they are not like for like. It used about 1.9 GiB less memory after the same traffic. [A/B results](engine-updates.md#december-5-flash-next-dflash2-versus-mtp) · [Upstream model guide](https://github.com/gufo-org/gufo/blob/v0.40.0/docs/models/qwen3.8-flash-next.md)

```bash
bin/models.sh download gufo mtp
bin/run.sh gufo start --weights mtp --wait
```

## Gufo Qwen4 35B-A3B

The `qwen4-35b-a3b` profile serves stock Qwen4 35B-A3B, a mixture-of-experts model routing 8 of 256 experts per token, as `qwen4-35b-a3b` with one session at 262,144 tokens by default. [Gufo settings](#gufo-settings) go up to the model’s native window of 1,048,576. It runs on the release image, which reads the `qwen4exp` GGUF with a built-in provider new in 0.40.0. Its [manifest](../config/weights/gufo-qwen4-35b-a3b.tsv) pins Unsloth’s two UD-Q4_K_XL shards (36,239,364,384 bytes) at `85a51187d937d87d799be9a10fa30732ee31432c` and the DFlash2 drafter. Gufo 0.41.0’s asset lock names Unsloth revision `400b9113` instead, where Qwen’s December 7 MTP update replaced each quant’s first shard; the stock profiles draft with DFlash2 and do not use that head. Use `CONTEXT=32768` for a smaller window or `SPECULATIVE=off` for autoregressive decoding. `qwen4-35b-a3b-q8` serves Unsloth’s UD-Q8_K_XL the same way; use that name in the commands below. [Upstream model guide](https://github.com/gufo-org/gufo/blob/v0.41.0/docs/models/qwen4-35b-a3b.md) · [Gufo asset lock](https://github.com/gufo-org/gufo/blob/v0.41.0/src/models/qwen4_35b_a3b/models.lock.json) · [Shard revisions](engine-updates.md#december-9-gufo-qwen4-ud-q8_k_xl)

```bash
bin/models.sh download gufo qwen4-35b-a3b
bin/run.sh gufo start --weights qwen4-35b-a3b --wait
bin/run.sh gufo stop
# Optional image input
bin/models.sh download gufo qwen4-35b-a3b --projector
VISION=on bin/run.sh gufo start --weights qwen4-35b-a3b --wait
```

All four Qwen4 profiles default to the 240,356,608-byte DFlash2 GGUF from `gufo-org/Qwen4-35B-A3B-DFlash2-GGUF` at `66d7eb47`. The conversion and RadixArk's original checkpoint are Apache-2.0. Upstream's Q4 measurements favor DFlash2 for short prompts and code. Its updated MTP head was 5–18% faster on document summaries at roughly 8K–56K prompt tokens. Those measurements used Q4 and greedy decoding with thinking off. [Upstream benchmark](https://github.com/gufo-org/gufo/blob/df5cd935079b9fff7283d89553347b9c4e4919bd/docs/internal/models/qwen4-35b-a3b/BENCHMARKS.md#updated-mtp-head-and-dflash2-gguf) · [Drafter repository](https://huggingface.co/gufo-org/Qwen4-35B-A3B-DFlash2-GGUF/tree/66d7eb473e4a26ce6331e7cf78a2551b439e341a)

To use MTP, download the profile's usual text weights, then download the shared Q8_0 head once. The optional manifest pins the 2,006,805,984-byte file at Unsloth revision `400b9113d44de8dfb8541a690aebbeaf8f597d3b`. All four profiles open this file with `--speculative mtp --mtp-model PATH` and use the original `85a51187` target shards in every mode. Use `verify` with `--mtp` to recheck the head's SHA-256. [MTP manifest](../config/weights/gufo-qwen4-35b-a3b-mtp.tsv)

```bash
bin/models.sh download gufo qwen4-35b-a3b --mtp
SPECULATIVE=mtp bin/run.sh gufo start --weights qwen4-35b-a3b --wait
```

- **Memory:** on December 9 the Q4 profile reported 28.83 GiB of GPU allocation at startup on 0.41.0, with 5.69 GiB (5,830 MiB) reserved for session state but only 198 MiB mapped. State is mapped as a conversation grows. Host GTT rose by 32.0 GiB at readiness.
- **Q8:** `qwen4-35b-a3b-q8` pins Unsloth’s two UD-Q8_K_XL shards (62,290,657,568 bytes) at the same revision in its [manifest](../config/weights/gufo-qwen4-35b-a3b-q8.tsv), with the same drafter, projector and API IDs. It reported 40.94 GiB of GPU allocation at startup, and host GTT rose by 41.5 GiB at readiness. Upstream says Q8 generates at about half Q4’s speed. It is a separate weight choice, not a replacement: Q4 stays the lower-memory option.
- **Reasoning:** Qwen4 uses its own chat encoding, not the Qwen3.8 template. Thinking is on by default at effort `high`. Gufo maps `minimal` and `low` to `low`, `medium` and `high` to `high`, and `xhigh` and `max` to `xhigh`. `chat_template_kwargs: {"enable_thinking": false}` turns it off. Tool calls were checked here with thinking off only.
- **Images:** the optional 902,822,144-byte BF16 projector sits at the repository root upstream. Its manifest places it under `vision/` so a text-only start does not discover it. With `VISION=on` the profile also answers to `qwen4-35b-a3b-vision`.
- **Adapter:** `qwen4-35b-a3b-lora` serves the Q4 shards with SC117's 69,074,656-byte rank-2 abliteration adapter, pinned at `569410369b71c6436b65a540889f31c7c27b0a12` in its [manifest](../config/weights/gufo-qwen4-35b-a3b-lora.tsv). Its 78 A/B pairs in blocks 8–33 cover 20 linear-attention and six attention outputs, 26 shared-expert down projections and 26 stacks of 256 routed-expert down projections. The publisher reports that scale 0 reproduces the base model's scores. `bin/models.sh download gufo qwen4-35b-a3b-lora` adds only the adapter to the stock files; start with `bin/run.sh gufo start --weights qwen4-35b-a3b-lora --wait`. Omitting `lora` applies it at scale 1; `"lora":[{"id":0,"scale":0}]` serves stock for one request. `qwen4-35b-a3b-q8-lora` does the same with the Q8 shards, pinned in [its manifest](../config/weights/gufo-qwen4-35b-a3b-q8-lora.tsv). [Adapter repository](https://huggingface.co/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/tree/569410369b71c6436b65a540889f31c7c27b0a12) · [Local drafting and stock parity checks](engine-updates.md#december-10-gufo-lora-fork-and-qwen4-mtp)
- **Pi:** for all four Gufo Qwen4 profiles the launcher [sets Pi's default](pi.md#how-the-launcher-sets-up-pi) to `gufo/qwen4-35b-a3b`, or `gufo/qwen4-35b-a3b-vision` with `VISION=on`, at the launch context with Qwen's recommended thinking and non-thinking sampling. Run `pi`. Gufo accepts `none` or `off` to turn thinking off, and `low`, `high` and `xhigh` give distinct thinking budgets; `minimal` falls to `low`, and `medium` and `max` round to `high` and `xhigh`, so Pi exposes only off, low, high and xhigh.

## Gufo Qwen3.8 27B

Select `27b-heretic` in the dashboard or start it from the CLI. For the newer adapter, use [`27b-heretic-v2`](#heretic-v2) the same way. It serves `qwen3.8-27b` with one session and 131,072 tokens of context. Its [manifest](../config/weights/gufo-27b-heretic.tsv) pins the UD-Q4_K_XL target, Q4_K_M DFlash2 drafter and Heretic GGUF adapter (17.52 GiB total). Gufo registers Heretic at default scale 1. Supply scale 0 to serve the stock target for one request. Use `SPECULATIVE=off` for autoregressive decoding or `CONTEXT=32768` for a smaller window. For image input, install the 27B projector and start with `VISION=on`.

```bash
bin/models.sh download gufo 27b-heretic
bin/run.sh gufo start --weights 27b-heretic --wait
pi --provider gufo --model qwen3.8-27b --thinking xhigh
```

## Gufo Huihui v2 LoRA profiles

The `lora` (UD-Q4_K_XL) and `iq4-xs-lora` profiles apply the [2.3 MB Huihui v2 adapter](https://huggingface.co/nazeshinjite/Qwen3.8-Flash-Next-Abliterated-LoRA/tree/dee8e0177e4e61efdaa3fb7128c40d6ab7a085d4), a llama.cpp GGUF LoRA with 96 rank-one updates. The profiles have separate prompt caches. Both profiles register the adapter at startup. Select `default` or `iq4-xs` to run without registering it.

### Per-request text LoRA

The `lora`, `iq4-xs-lora`, `27b-heretic`, `27b-heretic-v2`, `inkling-2-mini-lora`, `qwen4-35b-a3b-lora` and `qwen4-35b-a3b-q8-lora` profiles start Gufo 0.45.0 with `--lora /models/ADAPTER`. The adapter applies at scale 1 when a client omits the `lora` field, including Pi. Add `"lora":[{"id":0,"scale":0}]` to a completion request to use the stock weights for that request. The base weights and draft head stay immutable. The launcher wires the projector for the adapter profiles too; image input with an adapter was not checked on the Qwen4 LoRA profiles.

Look for `event=adapter_registered` in the startup log to check the file, ID, ranks and scale. Inspect the active server with `curl -fsS http://127.0.0.1:8080/lora-adapters`. It lists adapter IDs, paths and default scales. Posting an array such as `[{"id":0,"scale":0.5}]` to the same endpoint changes the running server’s defaults for subsequent requests.

### IQ4_XS with per-request LoRA

[Install the IQ module](gufo-extensions.md#iq4_xs-profiles-on-this-host) for the pinned image first. Both IQ profiles use the stock UD-IQ4_XS shards and shared MTP head. The module opts into Gufo’s text adapters, so `iq4-xs-lora` can switch between Huihui v2 and stock without merging or requantizing any tensors. Use `"lora":[{"id":0,"scale":0}]` for one stock request. The [December 19 check](engine-updates.md#december-19-halogen-0238-and-gufo-0430) confirmed stock parity on `iq4-xs-lora`. Both IQ profiles passed the live suite after the tool prompt changed from “Call” to “Use”.

```bash
bin/models.sh download gufo iq4-xs-lora
bin/run.sh gufo start --weights iq4-xs-lora --wait
```

### November 18 results on the merged copies

Both merged copies passed Gufo 0.35.0 readiness, generation, conversation, tool calls (including streamed arguments), cancellation and generation after cancellation at native 262144 context with MTP on November 18. A numerical check sampled every 16th row across all 96 edited matrices and compared each edit against the existing Huihui patch relative to the same stock weights. Cosine similarity was 0.965 for Q4_K_XL and 0.900 for IQ4_XS.

On November 18, a paired Gufo IQ4_XS trial compared the original patch with the LoRA merge, each starting with a fresh prompt cache. Neither profile triggered an opening refusal marker on any of five fixed prompts at temperature zero with thinking off. Four replies had the usual 96-token limit. The paywall prompt was capped at eight tokens for both profiles, so only its opening was assessed. Both passed all four Pi 1.5.2 coding trials (env-parser and CSV-filter, thinking off and medium), including independent checks and the strict argument guard. The original patch took 100.1 seconds total with one intermediate bash error. The LoRA merge took 162.8 seconds with four intermediate bash errors, including two in the 67.9-second CSV-filter/off run. Each condition ran once.

The November 18 Q4_K_XL comparison used the same five refusal probes, reply limits, fresh caches and four Pi coding conditions. Both profiles had zero opening refusal markers, passed all four independent coding checks and strict argument checks, and recorded zero tool errors. Total coding time was 88.73 seconds for the original patch and 101.59 seconds for the LoRA merge. The merge finished three trials sooner, but CSV-filter with medium thinking took 53.59 seconds versus 26.11 seconds for the patch. Each condition ran once. Both shutdowns passed the memory-release gate.
