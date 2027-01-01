# Models each engine supports

Halogen and Gufo serve Qwen3.8 Flash-Next. Halogen’s `27b` profile serves stock Qwen3.8 27B, its `27b-heretic` profile adds three Heretic PEFT adapters selected per request, [`27b-heretic-v2`](weight-profiles.md#heretic-v2) on both engines serves the newer adapter, and its `qwen4-35b-a3b` profile serves stock Qwen4 35B-A3B. Gufo’s `27b-heretic` profile serves the Heretic adapter, the two Inkling profiles serve stock or the AtomicChat adapter by default, and `qwen4-35b-a3b` and `qwen4-35b-a3b-q8` serve stock Qwen4 35B-A3B at Q4 and Q8, with `qwen4-35b-a3b-lora` and `qwen4-35b-a3b-q8-lora` adding SC117's adapter on the release image. This page lists selected models each engine can serve, from upstream documentation checked November 9, 2026, with launcher updates through January 1, 2027, and marks which ones this repo provisions. Upstream support is a publisher claim; models marked as provisioned have their required model files listed in the model manifests under `config/`, and only those the [update record](engine-updates.md) names have been run here.

Abliterated Flash-Next builds for Halogen and Gufo, with picks and compatibility notes, are collected in [abliterated builds](abliterated-models.md).

## Crucible 0.63.0

The launcher provisions only [Mistral 5 Nano Preview](crucible.md) on Crucible. Use [Stock, Prime, Abliterated or Prime + Abliterated](crucible.md#choose-the-model-per-request) per request. The official NemoChonk 95B-A7B checkpoint includes the vision encoder and MTP weights. Packed and Exact use that checkpoint directly. [EXL3](crucible.md#exl3-availability) adds a 1.88 GB pack for the attention and feed-forward layers. It accepts text and still images and generates text. Our single stream defaults to 262,144 positions. The [local qualification](crucible.md#local-trials) covers tools, cancellation, OCR, spatial layout and retrieval from a 224,098-token prompt, measured on Crucible 0.49.0.

## Halogen 0.27.1

Halogen runs Flash-Next, Qwen3.8 27B or, since 0.22.0, Qwen4 35B-A3B on the GPU, one at a time. The [Qwen4 profile](weight-profiles.md#halogen-qwen4-35b-a3b) pins HT5 weights, the shared Halogen lookup table, DFlash2, the v2 MTP head and an optional vision tower. [Halogen settings](weight-profiles.md#halogen-settings) default to DFlash2 on HT5. The [27B profile](weight-profiles.md#halogen-stock-qwen38-27b) pins HT4 weights and an optional vision tower. Since 0.22.0 Halogen serves PEFT LoRA adapters on 27B, including the Heretic adapters' `linear_attn.out_proj` targets; the `27b-heretic` profile serves three of them. Flash-Next can also serve small models on the NPU on the same port. The launcher passes NPU models with `NPU_MODELS`; see the [README](../README.md#npu-models).

### Flash-Next variants on the GPU

| Variant | Status here |
|---|---|
| Native v2 `.hgn` checkpoint, 62.1 GiB, plus the FP8 n-gram table, 47.7 GiB | Provisioned and used |
| Draft head `qwen38-flash-next-drafter-r2.hgn`, 1.42 GiB, new in 0.20.6 | Fallback overlay if the HT4 file is absent |
| Draft head `qwen38-flash-next-drafter-r2-ht4.hgn`, 4-bit projections | Pinned and provisioned beside all three checkpoints. Halogen 0.20.7 selects this 1.39 GiB overlay automatically with MTP on |
| Vision tower `qwen38-flash-next-vision.hgn` | Optional download, provisioned here. Enable with `VISION=on` |
| GGUF of the same model, read directly: unsloth `UD-IQ4_XS` and `UD-Q4_K_XL`, bartowski `IQ4_XS`, mradermacher `i1-IQ4_XS`, `Q4_K_M`/`Q4_K_S`, ggml-org `IQ4_NL` | Not configured; the launcher selects only the `.hgn` package. Gufo's `UD-Q4_K_XL` shards are already on disk. [GGUF guide](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.7/docs/gguf.md) |

A separate preview image, `0.18.14-flint-preview`, serves RecursiveSI's Flint, a 40B mixture-of-experts model, instead of Flash-Next. It is not pinned or used here. [Flint preview](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.7/README.md#flint-preview).

### NPU models

Each named model is fetched from its own `peonist-ai/halogen-npu-*` repository. `HALOGEN_DOWNLOAD` stays unset here, so only models whose files are in `config/npu-files.tsv` can start. [NPU guide](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.7/docs/NPU.md).

| Model | Base model | Use, route | Provisioned |
|---|---|---|---|
| `decider-0.8b` | Qwen3.5-0.8B classifier | Probabilities over 2 to 10 options | Yes |
| `decider-4b` | Qwen3.5-4B classifier | Same, better on harder questions | Yes |
| `d3-lite` | Decision 3.0, 0.8B (vLLM Semantic Router) | Decisions over text and pictures, up to 255 options | Yes |
| `d3-nano` | Decision 3.0, 2B | Same | No, removed October 24 |
| `qwen3-embedding-0.6b` | Qwen3-Embedding-0.6B | `/v1/embeddings` | No. The manifest lists only device dependencies. Standalone loading requires `qwen3-embedding-0.6b.hnpw`. |
| `qwen3-embedding-4b` | Qwen3-Embedding-4B | `/v1/embeddings` | No |
| `embeddinggemma-2` | EmbeddingGemma 2 | Text, picture and sound embeddings in one space | Yes |
| `wemm-embedding-4b` | WEMM embedding, 4B | Embeddings, pictures included | Yes |
| `qwen3-reranker-0.6b` | Qwen3-Reranker-0.6B | `/v1/rerank` | No |
| `qwen3-reranker-4b` | Qwen3-Reranker-4B | `/v1/rerank`, shares the 4B embedder's files | No |
| `qwen3guard-gen-0.6b` | Qwen3Guard-Gen-0.6B | `/v1/moderations` | No |
| `qwen3guard-stream-0.6b` | Qwen3Guard-Stream-0.6B | Labels a Flash reply while it streams | Yes |
| `halogen-spotter-0.6b`, new in 0.19.0 | Halogen Spotter | Reads tool results for the opt-in agent guard (`HALOGEN_AGENT_GUARD`), a preview | No |
| `qwen3.5-2b` | Qwen3.5-2B, thinking off | Short text generation beside Flash | No |
| `flux2-klein-4b` | FLUX.2-klein-4B | `/v1/images/generations` and `/v1/images/edits`, 256 to 1024 pixels | No |
| `qwen3-asr-0.6b`, `qwen3-asr-1.7b` | Qwen3-ASR | `/v1/audio/transcriptions`, up to 20 minutes | No |
| `qwen3-tts-0.6b-customvoice`, `qwen3-tts-1.7b-customvoice` | Qwen3-TTS CustomVoice | `/v1/audio/speech`, nine preset voices | Yes |

### Checkpoints you supply on the NPU

These load from a path under `/models`, converted at first start. On our read-only models volume the conversion runs at every start. None is provisioned.

| Checkpoint | Use |
|---|---|
| Fine-tunes of Qwen3.5-0.8B, Qwen3-Embedding-0.6B, Qwen3-Reranker-0.6B or Qwen3Guard-Gen-0.6B, and Qwen3-0.6B sequence classifiers | Decisions, embeddings, reranking, moderation, `/classify` |
| LiquidAI LFM3-1.7B or a fine-tune | Chat completions; 0.20.6 adds a `:qad` format for Liquid's `LFM3-1.7B-QAD-Q4_0.gguf`, about 48 tokens a second after a 1,024-token prompt |
| LiquidAI d1-2B | Decisions over text, pictures and video, on `/v1/systemone` |
| LiquidAI LFM3-VL-2B or a fine-tune, new in 0.18.23 | Chat with pictures and video |
| LiquidAI LFM3-Audio-2B or a fine-tune, new in 0.18.23 | Speech in, speech out, `/v1/audio/transcriptions` and `/v1/audio/speech` |
| LiquidAI LFM3-Omni-2B, new in 0.18.23 | Pictures, video with sound, speech in, and text or speech out, on one model id |
| `ATH-MaaS/OvisOCR3`, Apache 2.0, new in 0.20.0 | Document pages to Markdown, with tables as HTML and formulas as LaTeX, served as `OvisOCR3` on the chat routes; one or two pictures a request, about 20 seconds a typical page. The image ships only its NPU programs, and the launcher's `NPU_MODELS` takes model ids, not the `/models/OvisOCR3` path it needs. [Guide](https://github.com/peonist-ai/halogen-flash-server/blob/v0.20.7/docs/NPU.md#your-own-ovisocr3) |

## Gufo 0.46.0

Gufo identified single images and their order on this host on November 24, 2026. See [projector support by profile](weight-profiles.md#gufo-image-input). Gufo serves one model per process. [`gufo serve`](https://github.com/gufo-org/gufo/blob/v0.46.0/docs/cli/serve.md) takes a modality, and the launcher here starts `serve llm` with Flash-Next, Qwen3.8 27B, Inkling 2 Mini or Qwen4 35B-A3B. [Model index](https://github.com/gufo-org/gufo/blob/v0.46.0/docs/models/README.md). Smaller Flash-Next quants, measured memory by context and MTP, and community extensions are collected in [Gufo memory, smaller quants and extensions](gufo-extensions.md).

| Model | Weights | Use | Provisioned |
|---|---|---|---|
| Inkling 2 Mini | Unsloth UD-Q4_K_XL, DFlash2 Q4_K_M drafter (the only Inkling drafter since 0.40.0), optional BF16 vision projector | Text and images | `inkling-2-mini` and `inkling-2-mini-lora` (AtomicChat), both at 262,144 tokens by default and [up to 1M](weight-profiles.md#gufo-settings). [Provisioning](weight-profiles.md#gufo-inkling-2-mini) |
| Qwen3.8 Flash-Next | Unsloth Dynamic 3.1 `UD-Q4_K_XL` GGUF, four shards and incoai DFlash2 Q4_K_M drafter (new in 0.40.0); optional shared Q8_0 MTP head and BF16 vision projector | Text and images | The `default` profile drafts with [DFlash2](weight-profiles.md#gufo-flash-next-dflash2) since December 5 and passed image checks with it. The `mtp` profile serves the same shards with the MTP head, the pairing that passed the earlier image checks. The LoRA profile drafts with DFlash2. Both IQ4_XS profiles use MTP and the [per-request LoRA module](gufo-extensions.md#iq4_xs-profiles-on-this-host). |
| Qwen4 35B-A3B, new in 0.40.0 | Unsloth Dynamic 3.5 `UD-Q4_K_XL` (34.10 GiB) or `UD-Q8_K_XL` (59.06 GiB) GGUF, two shards each with a built-in MTP head; gufo-org's DFlash2 Q4_K_M conversion of RadixArk's drafter (new in 0.41.0); optional separate Q8_0 MTP head and BF16 vision projector | Text and images; AR, MTP or DFlash2 | Stock and SC117 LoRA profiles at Q4 and Q8, all at 262,144 tokens by default and [up to 1M](weight-profiles.md#gufo-settings). DFlash2 is the default. `SPECULATIVE=mtp` selects the optional shared Q8_0 head. [Provisioning](weight-profiles.md#gufo-qwen4-35b-a3b) |
| Qwen3.8 27B | unsloth `UD-Q4_K_XL` (16.45 GiB) or `UD-Q8_K_XL` (29.30 GiB) GGUF; optional z-lab DFlash2 draft | Dense text and images | `27b-heretic` serves text with UD-Q4_K_XL, the Heretic adapter and DFlash2 at 128K. Optional BF16 projector for images |
| [NemoChonk Nano 95B-A7B](https://github.com/gufo-org/gufo/blob/v0.46.0/docs/models/nemochonk-nano.md), native extension in 0.44.0 | Unsloth `UD-Q4_K_XL` GGUF with MTP and vision projector | Text and images | [Crucible only](crucible.md) |
| DeepSeek V4.1 Flash, new in 0.41.0, replacing V4 Flash | 1214 release with Unsloth `UD-Q2_K_XL` GGUF and SSD expert streaming; optional Lucebox DSpark drafter and BF16 projector | Text and images. [Gufo model guide](https://github.com/gufo-org/gufo/blob/v0.46.0/docs/models/deepseek-v4.1-flash.md) | No |
| EmbeddingGemma 2 | `google/embeddinggemma-2`, BF16 | Text, image, video and audio embeddings on `/v1/embeddings`; `--npu` embeds text on the NPU, new in 0.35.0 | No |
| Qwen3-Reranker 0.6B | Official BF16 safetensors | Scores query–document relevance via `/v1/rerank`. [Gufo model guide](https://github.com/gufo-org/gufo/blob/v0.41.0/docs/models/qwen3-reranker-0.6b.md) | No |
| Qwen-Image-2.1 and 2.1 Turbo | BF16 safetensors, about 33 GB | Image generation and editing, with true CFG, image to image and an A1111 (`sdapi`) route since 0.35.0; non-commercial Qwen Research License | No |
| Qwen3-ASR 1.7B | BF16 safetensors | Speech to text; 0.6B unsupported. `--npu`, new in 0.35.0, runs it on the NPU with the GPU off at about half the GPU's speed, about 1.3 s for 10 s of audio | No |
| Qwen3-TTS 12Hz 1.7B, CustomVoice, VoiceDesign or Base | BF16 safetensors | Speech from preset voices, a voice description or reference audio; 0.6B unsupported. `--npu`, new in 0.35.0, runs every variant on the NPU and CPU with the GPU off at about 1.4x real time | No |
| MiniMax H3 FL2VA | `MiniMaxAI/MiniMax-H3` safetensors | Text to video with sound, as MP4 | No |

Gufo's NPU modes load XRT on first use from `/dev/accel/accel0`, which the launcher already passes to every engine; only `serve llm` is wired up here. Upstream recommends keeping the NPU out of runtime suspend and warns that heavy GPU and NPU work at once can hang some Strix Halo hosts ([amd/xdna-driver#1605](https://github.com/amd/xdna-driver/issues/1605)). [Install notes](https://github.com/gufo-org/gufo/blob/v0.35.0/docs/install.md).
