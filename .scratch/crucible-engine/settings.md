# Crucible v0.51.2 settings for Mistral 5 Nano on Strix Halo

Checked 20 December 2026 against the [tagged release](https://github.com/jaedync/crucible-strix-halo/releases/tag/v0.51.2), the installed image’s `crucible serve --help` and [this launcher](../../bin/run.sh#L226-L239). The recommendations assume a 128 GiB Ryzen AI Max+ 395 desktop running one interactive coding agent. Measurements quoted here come from earlier runs. The reference accounts for 91 long options in serve help, four additional launcher switches and 51 top-level Chat and Completions fields, including ones Nano refuses.

[Daily settings](#daily-settings) · [Capabilities](#what-crucible-can-do) · [Request options](#request-options) · [Server options](#server-options) · [Options to skip](#options-to-skip-on-nano) · [Measurement](#how-to-tell-whether-a-change-helped)

The upstream option inventory below is a 0.51.2 snapshot. The [0.51.5 launcher](../../docs/engine-updates.md#december-21-crucible-0515) offers optional EXL3 and [reply reuse](../../docs/crucible.md#reply-reuse). It defaults to Packed with reply reuse off and passes `--state-disk-max-temp-c 73` when SSD caching is enabled. See [current launch choices](../../docs/crucible.md#launch-choices) and [EXL3 availability](../../docs/crucible.md#exl3-availability).

## Daily settings

**Keep one stream, a 262,144-token context, a 12 GiB reserve and a 2 GiB RAM cache. Leave embedded MTP on and prompt lookup off.** Use vision if you work with screenshots. Start with the stock model. For better answers, change effort first. For faster turns, check prefix reuse and the number of reasoning tokens before tuning decode.

| Goal | What I would use | Reason |
|---|---|---|
| Quick edits, routine tools | `reasoning_effort: "low"` | The local Pi default. It still allows reasoning. |
| General coding and debugging | `"high"` | Mistral’s default. A good first change for a task the low setting struggles with. |
| Difficult planning or multi-step debugging | `"max"` via API or `/thinking max` in Pi | Budget more time and tokens. |
| Normal sampling | `temperature: 1`, `top_p: 1`, `min_p: 0.005`, `top_k: 0`, neutral penalties | The first three are Mistral’s recommendation. Crucible already supplies all of these for this checkpoint. Check whether your client overrides them. |
| Completion allowance | 8,192 as a starting point for ordinary API calls, 32,768 for coding or long reasoning | My suggested budgets. Pi uses 32,768. The limit covers reasoning, visible output and calls together. |
| Controlled comparisons | `temperature: 0`, fixed prompt, same effort, `cache_control: "bypass"` | Greedy next-token selection, without a warm prefix. For sampling comparisons use a fixed `seed` and keep temperature unchanged. |
| Text only | `VISION=off` | Saves about 3.63 GiB. Lowering the context from 256K to 128K saved only about 0.79 GiB in the earlier startup estimate. |
| Rewriting large files with lots of unchanged text | Trial `--lookup 7` against `0` | Lookup can reuse matching token runs. A copy benchmark says little about original writing. |
| Several users or parallel agents | Start a separate trial at `--streams 2`, then `4` | More throughput can come at the cost of each user’s latency. The current launcher and readiness check expect one stream. |

Sources include [Mistral’s usage guidelines](https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview#usage-guidelines), [Crucible’s sampler](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/defaults.rs#L96-L159), [Nano design](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/NEMOCHONK_DESIGN.md), [Pi profiles](../../config/pi/models.json#L3-L66), [Pi defaults](../../config/pi/settings.json) and [local tests](../../docs/crucible.md).

### What the launcher exposes

Choose one command with the other engines stopped. The default profile is `mistral-5-nano`. The second command illustrates a smaller text-only configuration.

```bash
bin/run.sh crucible start --wait
# Or, for a text-only session with 128K context
VISION=off CONTEXT=131072 bin/run.sh crucible start --wait
```

Open **Crucible → Nano settings** for precision, context, Pi effort, RAM snapshots, optional SSD cache, embedded MTP and lookup. See the [app controls and matching environment variables](../../docs/crucible.md#launch-choices). `--weights` or `WEIGHTS` selects the [only configured Crucible checkpoint](../../config/weights.json#L156-L164). `SPECULATIVE=off` disables MTP and requires `CRUCIBLE_LOOKUP=0`. `KV8` has no effect on Crucible. `--wait` and `START_TIMEOUT` (300 seconds by default) control readiness. The launcher passes a fixed set of arguments and environment variables to Podman. Appending a raw server option to `bin/run.sh` or exporting an arbitrary `CRUCIBLE_*` variable on the host will not forward it.

The [Pi integration](../../docs/pi.md#start-coding-with-crucible) offers `off`, `low`, `high` and `max` on both model IDs. Use `/thinking` to switch. Pi maps `off` to `none`. Its 32,768-token completion limit, compaction reserve and recent-token allowance are separate client settings. [Smaller contexts](../../bin/pi_profile.py#L125-L169) cap these at one quarter of context.

### Example request

With the default profile running, this uses Mistral’s sampling defaults. Change `high` to `max` for the strongest native effort.

```bash
curl -sS http://127.0.0.1:8790/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "mistral-5-nano",
    "messages": [{"role": "user", "content": "Explain why a cache hit can still require prefill."}],
    "reasoning_effort": "high",
    "max_completion_tokens": 8192,
    "crucible_metrics": true
  }'
```

For an agent that already sends function definitions, my first experiment would be to merge these fields into its Chat request. This keeps the normal reasoning and answer sampler, makes tool arguments greedy and limits each response to one call.

```json
{
  "reasoning_effort": "high",
  "max_completion_tokens": 32768,
  "tool_sampling": {"temperature": 0},
  "parallel_tool_calls": false
}
```

## What Crucible can do

Crucible runs a Rust HTTP server with native C++/HIP model plugins for AMD gfx1151. The [release overview](https://github.com/jaedync/crucible-strix-halo/tree/v0.51.2#features) and [model catalog](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/QUICKSTART.md) cover Mistral 5 Nano, Qwen4, Qwen3.8 Flash-Next, GLM-5.3 Flash, DeepSeek V4.1 Flash and Inkling 2 Mini. It serves one checkpoint per process. The optional Kiln gateway handles multiple models. Model support varies by plugin. The quick start’s 4.05 bpw, SSD n-gram table and four-session recipe is for Flash-Next.

[Nano Preview](https://huggingface.co/mistralai/NemoChonk-Nano-95B-A7B-Preview) is a 95.2B mixture-of-experts model with 6.7B active parameters. Crucible loads Mistral’s original safetensors directory, keeps the MXFP4 expert codes and packs other projections at load time. The default is about 4.41 bits per weight. The Tekken tokenizer, Pixtral image encoder and MTP draft layer come with this checkpoint. It takes text and images and produces text and tool calls. The client executes the tools.

| Endpoint | How to use it |
|---|---|
| `POST /v1/chat/completions` | Best route for tuning. Messages, streaming, separate `reasoning_content` and `content`, tools, images and structured output. |
| `POST /v1/completions` | Plain `prompt` string or token IDs. Supports one-token scoring. |
| `POST /v1/responses` | Stateless OpenAI Responses, including function namespaces for Codex. Send history again in `input`. Use `instructions`, `reasoning.effort`, `max_output_tokens` and `text.format`. No stored conversation, `previous_response_id`, background jobs or automatic truncation. |
| `POST /v1/messages` | Anthropic Messages with `system`, required `max_tokens`, `stop_sequences`, `tool_use`, `tool_result` and `output_config.format`. Use `thinking.type: "adaptive"` or specify effort without a token budget. `display: "omitted"` hides returned thinking. |
| `POST /tokenize`, `/v1/tokenize`, `/apply-template`, `/v1/messages/count_tokens` | Inspect tokens, rendered prompts or Anthropic input counts before generation. |
| `GET /health`, `/v1/models`, `/v1/crucible/kv-pool` | Inspect actual context, sessions, load, model capabilities, sampler and KV pool. |

The [client guide](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/OPENAI_CLIENTS.md) and [server guide](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/SERVER.md) document the wire formats. The [Responses](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/responses_api.rs) and [Messages](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/messages_api.rs) adapters share sampling and thinking controls. Use Chat for `spec`, `cache_control` and debug extensions. Anthropic cache hints do not set Crucible’s cache policy.

## Request options

Names below are JSON fields for Chat Completions unless a row specifies a different route. The [request parser](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/api.rs#L34-L86) lists the available inputs. [Normalization](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/api/sampling.rs) handles aliases. A non-null request value overrides the matching server setting. Server flags override checkpoint and family values.

### Reasoning

**Nano has three native efforts.** `low` prioritizes latency, `high` is the default, and `max` is for hard tasks. It can start with an answer or a tool call on its own. Its tokenizer lets the model emit its own reasoning markers. The generic server’s 1,280-token shortcut and forced answer reserve do not apply. If the reply has `finish_reason: "length"` and empty `content`, inspect `reasoning_content` and `usage.completion_tokens_details.reasoning_tokens`. Raise the completion budget or lower effort.

| Input | Effect on Nano |
|---|---|
| `reasoning_effort` | `minimal` and `low` encode low, `medium` and `high` encode high, `xhigh` and `max` encode max. `off` and `none` switch the server’s thinking flag off but encode low. They cannot guarantee zero reasoning. |
| `enable_thinking` | Boolean server switch. With no effort, true selects high and false selects low. Avoid contradictory settings. |
| `reasoning.effort`, `chat_template_kwargs.reasoning_effort`, `chat_template_kwargs.enable_thinking` | Alternative spellings. Supply a single source for each value. Mismatched duplicates can produce HTTP 400. |
| `chat_template_kwargs.preserve_thinking` | Defaults true. Includes prior assistant reasoning supplied as `reasoning_content` or `reasoning` in the next prompt. False omits this history, changing the prefix and context use. |
| `think`, `thinking` | Compatibility forms. `think` accepts a Boolean or `low/medium/high`. A stray `think: false` can be ignored when effort is supplied. `thinking.type` accepts `enabled/adaptive/disabled`. `thinking.clear_thinking` in Chat inverts preservation. |
| `max_thinking_tokens`, `thinking_budget_tokens`, `thinking_budget`, `thinking_token_budget` | Rejected on Nano, including in template settings. Avoid `thinking.budget_tokens` as well. Choose effort and a combined completion limit. |

See the [Nano effort mapping](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/api.rs#L865-L889), [template](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-chat/src/nemochonk/prompt.rs#L140-L192), [tokenizer capabilities](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/native_tokenizer.rs#L727-L741) and [answer reserve conditions](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/service.rs#L532-L587). Earlier [local trials](../../docs/crucible.md#local-retest-on-0512) used all 384 tokens on reasoning even at low effort.

### Sampling and routing

| Request field | Server flag | Nano default and range | What changes |
|---|---|---|---|
| `temperature` | `--temperature` | 1, range 0–2 | Lower values favor likely tokens. Zero is greedy and skips probability filters. |
| `top_p` | `--top-p` | 1, range 0–1 | Keep a cumulative probability mass. 1 disables this filter. |
| `min_p` | `--min-p` | 0.005, range 0–1 | Drop tokens below a fraction of the most probable token’s probability. Zero disables. |
| `top_k` | `--top-k` | 0, range 0–262,144 | Keep the K most likely vocabulary entries. Zero disables. This is separate from expert routing. |
| `presence_penalty` | `--presence-penalty` | 0, range −2 to 2 | Penalize a token once it appears in the reply. |
| `frequency_penalty` | `--frequency-penalty` | 0, range −2 to 2 | Scale the penalty by occurrences in the reply. |
| `repetition_penalty` or `repeat_penalty` | `--repetition-penalty` | 1, range 0.01–2 | Applies across the entire prompt and output. Values above 1 discourage repetition, including identifiers in code. |
| `seed` | Per request | Random if omitted, unsigned 64-bit integer | Fix for repeatable sampling comparisons. Explicit penalties also apply at temperature zero. |
| `output_sampling` | `--output-sampling-preset` | Omitted, preset `none` | Override any of the seven sampler fields for the answer. The optional `vendor-non-thinking` preset uses Qwen settings. Leave it off for Nano. |
| `tool_sampling` | Per request | Inherits answer settings | Override any of the same seven fields inside tool calls. `{"temperature":0}` makes argument generation greedy once the model starts a call. It does not force tool selection. |
| `think_moe_top_k` | Per request | Native 10, override 1–32 | Changes how many of the 512 routed experts process the prompt and reasoning with thinking enabled. Native routing resumes at the reasoning close. May change answers and speed. |
| `think_moe_alpha_norm` | Per request | Boolean, off, requires `think_moe_top_k` | Normalize using the native expert set’s denominator when changing the count. Leave both fields absent for stock behavior. |

The initial sampler applies to reasoning. Answer settings inherit its omitted values, then tool settings inherit from the answer. All phases share the seed and penalty history. This lets you keep the recommended randomness for reasoning while testing more predictable tool arguments. [Phase controls](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/SERVER.md#sampling-and-expert-counts-by-phase) · [Nano native routing](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/NEMOCHONK_DESIGN.md#dense-ffn-shortcut-moe-and-mtp) · [Phase defaults and inheritance](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/api.rs#L426-L452)

### Generation, caching and tools

| Field | Values and practical limits |
|---|---|
| `model` | `mistral-5-nano` for stock. `mistral-5-nano-ablit` or `mistral-5-nano-abliterated` selects the local edit, sharing weights with isolated prefix reuse. `crucible_ablate: true` also selects it on stock. False conflicts with an edited ID. The edit can affect ordinary answers and drafting efficiency. |
| `messages` | Send complete history. Keep system instructions, tool definitions and order stable for cache hits. For images use `image_url` with an inline base64 data URL in user or tool content. Remote URLs are refused. |
| `max_completion_tokens` or `max_tokens` | Specify one, 1–262,144. If both are omitted the standard server fills the remaining context. The prompt, images and reply must fit. `n` is always 1. |
| `stop` | One string or up to four strings of 1–4,096 UTF-8 bytes each. A matching stop string is excluded from returned text. |
| `stream`, `stream_options` | `stream` defaults false. Set true for server-sent events and `stream_options.include_usage: true` for final counts. Only false is accepted for `include_obfuscation`. HTTP streaming is independent of the number of GPU slots. |
| `spec` | 0 disables drafting for this request. Values 1–5 cap MTP depth. Defaults to 5 for greedy one-slot requests, 3 for sampled or multi-slot. Packed single-slot sampling can explicitly try 4 or 5. Multi-slot and exact paths cap actual depth at 3. Packed mode can suspend MTP at six active requests. |
| `draft_q`, `draft_head`, `mtp_prefix`, `draft_adapt` | Generic validation accepts 0–1, `64k/full` and 0–262,144 for the first three. The Nano bridge validates them without forwarding those three controls to the model. `draft_adapt: 1` is refused. Use `spec` for Nano. |
| `cache_control` | `auto` reads and writes. `bypass` skips both. `refresh` recomputes and updates without reading. `cache_prompt`, `prompt_cache_key` and `prompt_cache_retention` are ignored in lenient mode. |
| `tools`, `tool_choice`, `parallel_tool_calls` | Function schemas. Choice defaults to `auto`, with `none`, `required` or a named function available. Parallel calls default true. Set false for a client that executes one at a time. Return one matching tool result per call ID. |
| `response_format`, function `strict` | Types `text`, `json_object` or `json_schema`. Use a schema for an exact shape and `strict: true` on functions for constrained arguments. XGrammar supports a subset of JSON Schema. Handle incomplete replies when the token budget runs out. |
| `crucible_metrics`, `return_token_ids` | Both default false. Enable detailed usage metrics or raw IDs for diagnostics. With token IDs enabled the response can include stop IDs that are hidden from text. |
| `prompt`, `logprobs`, `top_logprobs` | Use plain Completions for next-token scoring. Send `max_tokens: 1`, `temperature: 0`, `stream: false`, no constraint, and `logprobs: true` or `top_logprobs` from 0 to 20. |
| `extra_body`, `client_metadata` | SDKs can flatten extensions into top-level fields. The literal nested `extra_body` object accepts sampling and thinking controls only. `client_metadata` takes up to 16 strings and does not change the prompt. |

Sources include [Nano decoding and lookup](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/NEMOCHONK_DESIGN.md#prompt-lookup), [request limits](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/api.rs#L914-L998), [bridge](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/ffi/nemochonk_serve.cc#L230-L284), [structured output and cache](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/NEMOCHONK_DESIGN.md#structured-output-and-logprobs), [abliteration measurements](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/ABLITERATED.md#mistral-5-nano-nemochonk) and [local ID selection](../../docs/crucible.md#choose-the-model-per-request).

## Server options

These apply at startup to `crucible serve CHECKPOINT`. The following tables, the sampling table and the exclusions below cover the long options in the pinned image and the four [outer command switches](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/zero_config.rs#L101-L146). The image entrypoint already supplies `serve`. Changing fixed arguments needs a different launch command or a launcher change.

The [local v0.51.2 launch](../../docs/engine-updates.md#crucible-0512) estimated 55.60 GiB before cache and reserve with vision enabled. This estimate excludes dynamic growth and does not measure peak use. The settings that produced it include the following arguments.

```text
--streams 1 --ctx 262144 --fit off --vision
--memory-reserve-gib 12 --conversation-cache-mib 2048 --no-state-dir
--lookup 0 --offline --no-auto-mtp
--ablate /models/OpenUncensored/NemoChonk-Nano-95B-A7B-Uncensored/abliteration_edit.safetensors --ablate-mode request
```

### Memory and concurrency

| Setting | Upstream Nano behavior | Local advice |
|---|---|---|
| `--ctx` | 1–1,048,576 positions per stream, defaults to 1,048,576 for this model. Native context without YaRN. | 262,144. A local 224,098-token synthetic recall succeeded on 0.49.0. Full 1M recall has not been tested here. |
| `--streams` | 1–16 equal slots sharing KV pages. Omitted on 128 GB targets 8, 96 GB targets 4, smaller hosts target 2. Can fall back to fewer when omitted. | One for latency. Multiple slots are for independent simultaneous requests. Memory for 16 full 1M conversations is not guaranteed. |
| `--fit auto/off` | Auto allows the shared page pool to grow within measured memory headroom. Off uses a lower ceiling based on context, slots and cache. Explicit stream count still needs to fit. | Keep `off` for a predictable ceiling. The pool still grows and shrinks dynamically. |
| `--memory-reserve-gib` | 1–128 GiB. Sets headroom for startup and host uses. Nano’s 128 GB default reserve is 11,264 MiB. | Keep 12 GiB. Increase for concurrent desktop workloads if memory pressure is real. |
| `--host-reserve-mib`, `--admission-reserve-mib` | Nano accepts 1,024–131,072 MiB for either. The model resolves these into a common reserve. When both are given it uses the larger. | Prefer one `--memory-reserve-gib` value. |
| `--kv-idle-shrink-seconds` | Default 45. Any finite nonnegative delay. Zero stops timed contraction. Pressure can still trigger contraction. | Try a longer delay only for repeated bursts of long prompts. The release protects cold prefixes during idle contraction. |
| `--kv-min-segments` | 0–256. Zero selects the model default, usually 2. One segment is 1,024 pages × 64 positions, about 402 MiB of KV payload. | Higher floors retain allocated capacity and cost memory. Check eviction counters first. |
| `--prefill` | Omit, 0 or 16. The Nano path normalizes it to 16. Internal prompt chunks can reach 4,096 rows when uncontended. | Leave alone. This is not a general prompt batch-size slider. |
| `--packed-op` | `verify_step` by default, alternative `step` for multi-session batch decoding. | Keep verification for speculative decoding. |
| `--prefill-interleave`, `--interleave-min-rows` | Scheduler defaults 10 and 300, ranges 0–47 and 0–4,096. Zero for the former disables interleaving. Zero for the latter admits all bulk chunks. | Only relevant with multiple streams. Nano can run decode before another request’s prompt chunk, limiting pauses. |

**Which defaults to trust.** The shared `serve --help` text quotes 262,144 positions and one stream. The older concurrency paragraph in the Nano design describes dividing the window. The [v0.51.2 Nano planner](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/nemochonk.rs#L302-L408), [actual launcher defaults](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/run.rs#L307-L334), [KV pool guide](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/UNIFIED_KV_POOL.md#phase-2b-gpu-integration-for-mistral-5-nano) and [GPU allocation code](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/ffi/nemochonk_backend.h#L1874-L1917) explain the newer behavior. The pool can pause the newest session when space runs short. A lone session at the hard limit can finish with `length` and `pool_limit: true`. See also [scheduler limits](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/sched/batch_backend.rs#L172-L186).

### Precision, drafting and variants

| Setting | Effect |
|---|---|
| `CRUCIBLE_EXACT=0/1` | Default 0 packs projections. 1 uses the reference weights and raw scales. The text and MTP weights cost about 6.76 GiB more. Exact mode limits prefill to 256 rows and MTP depth to 3. Use for numerical checks. Ordinary speculative verification already checks drafts against the selected target. |
| `--mtp-window` | Default 4,096. Accepts 0–262,144. Zero disables Nano MTP at startup. The Nano backend uses a positive value as an enable switch. This does not select depth or remove the embedded tensors. |
| `--lookup` | 0–7, Nano default 0. Propose matching runs from the prompt or prior output before MTP. Needs a match of at least eight tokens and speculation enabled over HTTP. The target verifies proposals. |
| `--draft-overlay`, `--draft-overlay-sha256` | Optional Nano draft-only safetensors replacement with a 64-hex digest check. Replaces 17 BF16 draft tensors and optionally router biases. Incompatible with exact mode. No overlay needed for the built-in drafter. |
| `--ablate`, `--ablate-mode request/all` | Upstream has no edit enabled by default. Local setup loads a pinned sidecar with `request`, exposing both IDs. `all` applies the edit to every request. Raw plugin settings are `CRUCIBLE_ABLATE` and `CRUCIBLE_ABLATE_MODE`. Prefer the CLI to avoid different defaults. |
| `-DNEMOCHONK_REUSE_REPLY=ON` | Experimental source-build option, off by default. Reuses longer packed decode state on follow-ups. Can change subsequent logits versus a cold prompt. Since 0.51.5 the release image also supports `CRUCIBLE_NEMO_REUSE_REPLY=1` at launch. |

Sources include [packing and MTP](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/NEMOCHONK_DESIGN.md), [draft enablement](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/ffi/nemochonk_backend.h#L1840-L1848), [overlay loader](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/model/nemochonk/draft_loader.h), [release history](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/CHANGELOG.md) and [sidecar handling](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/model/nemochonk/ablation.h#L308-L338). Keep the measurement-only `CRUCIBLE_ABLATE_ANY_CHECKPOINT` override unset to retain verification.

### Conversation reuse and storage

| Setting | Effect |
|---|---|
| `--conversation-cache-mib` | 0–131,072 MiB, Nano default 2,048 shared by all slots. Zero turns off host snapshots. This budget is separate from the dynamic KV pool, weights and reserve. |
| `--session-replay 0/1` | On with a nonzero cache. Reuses previous turn state where prefixes match. For truly cold tests use request `cache_control: "bypass"`. |
| `--slot-resume 0/1` | Defaults to the replay setting. Reuse state on the same slot instead of restoring it. Packed mode can recompute reply tails for consistency. |
| `--extend-tool-tails 0/1` | Server setting on with replay for Nano. Tries to prepare the rendered tool-call history during tool execution. Actual reuse depends on matching the next rendered prompt. |
| `--no-state-dir`, `--state-dir DIR` | The default is RAM only. A nonzero `CRUCIBLE_SSD_GIB` enables persistence in a private directory with mode 0700 and requires a nonzero RAM cache. The automatic SSD rule in the quick start is for Qwen4 MoE and Flash-Next. Treat saved conversation state as sensitive. |
| `--state-disk-gib` | 1–65,536, default 64 with an explicit directory. Limits stored data. Local trial used 16 GiB. |
| `--state-disk-write-gib-per-day` | 0–65,536, default 300. Limits daily writes across restarts. Zero permits reads only. Thermal, queue and rate guards can also drop writes. |
| `--state-disk-write-delay-ms` | 0–60,000, default 0. Artificial delay for tests only. |

**Keep RAM only for this machine.** In the [local v0.51.2 trial](../../docs/crucible.md#local-retest-on-0512), SSD state restored 4,032 tokens after restart. Its median short-prompt decode rate was about 2% lower. Persistence is useful if it saves enough repeated prefill to justify the cost. The RAM-only trial reached about 68 generated tokens/s on balanced power, all reasoning on that prompt. See [prefix reuse](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/NEMOCHONK_DESIGN.md#prefix-reuse), [state validation](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/run.rs#L880-L926) and [disk defaults](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/ffi/nemochonk_backend.h#L45-L56).

### Images and request defaults

| Setting | Effect |
|---|---|
| `--vision`, `--no-vision` | Omit for automatic detection and memory fallback. Explicit on requires the tower and enough memory. Explicit off frees about 3.63 GiB. Applies to both IDs. |
| `--vision-max-pixels` | 65,536–4,194,304. Nano uses up to 1,540 × 1,540 by default, in 28-pixel units. A 55 × 55 grid uses 3,080 prompt positions including row delimiters. Lower this to shrink screenshots at a potential cost to small-text legibility. |
| `--vision-max-images`, `--vision-max-image-mib` | Defaults 256 images and 16 MiB per encoded image. Ranges 1–256 and 1–64 MiB respectively. Aggregate context, body size and available shared memory also matter. |
| `--max-body-mib` | With vision, 1–1,024 MiB, default 256. Text only, 1–64 MiB with a context-dependent default of at least 16. Base64 increases request size. |
| `image_url.detail` | Accepted in the [request parser](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/vision/mod.rs#L817-L835) but ignored for resizing. To control detail on one request, resize the image before sending it. Video input is unsupported. |
| `--default-thinking on/off` | On for Nano. Controls unspecified requests, subject to the native effort behavior above. |
| `--default-max-tokens` | `max` by default for remaining context, or set 1–262,144. A client-supplied limit takes priority. |
| `--clamp-max-tokens`, `--no-clamp-max-tokens` | Clamping is on. The server reduces a reply limit that exceeds available space. Disable for an explicit HTTP 400 instead. |
| `--stream-tool-calls on/off` | On by default. Nano’s native parser assembles and validates calls at completion. Streaming a request does not guarantee incremental function arguments. |
| `--end-of-turn-guard on/off` | On by default. Generic protection against premature end tokens in reasoning or calls. Nano’s native marker handling differs from Qwen. Leave unchanged. |
| `--content-special-tokens text/parse` | Nano requires `text`. Literal special-token strings in message data stay text. |

Sources include [Nano vision](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/NEMOCHONK_DESIGN.md#vision), [image validation](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/run.rs#L1000-L1064), [response parser](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/response.rs#L485-L545) and [server defaults](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/SERVER.md#server-defaults).

### Provisioning, network and diagnostics

| Setting | Effect |
|---|---|
| `--help`, `--version`, `--engine` | Show help or version, or specify an engine path. Let Crucible detect Nano’s plugin. `CRUCIBLE_PLUGIN_DIR` changes plugin lookup. |
| `--model-id`, `--model-name` | Published API ID and model name. Upstream detects `nemochonk-nano-95b-a7b-preview`. The launcher publishes `mistral-5-nano`. |
| `--offline`, `--no-update-check` | Keep loading offline or suppress the GitHub version probe. `CRUCIBLE_NO_UPDATE_CHECK=1` disables the probe too. |
| `--no-auto-mtp`, `--no-auto-fit` | Skip automatic sidecar provisioning or automatic layout argument injection. Nano’s embedded MTP remains available. The Nano memory check remains mandatory. |
| `--host`, `--port` | Native default `127.0.0.1:8790`. The image allows an internal wildcard bind via `CRUCIBLE_CONTAINER_OPEN_BIND=1`. Keep the Podman publication loopback-only. |
| `--allowed-host` | Repeat or use commas. Overrides `CRUCIBLE_ALLOWED_HOSTS`. Keep `127.0.0.1,localhost,[::1]` locally. Host filtering does not authenticate clients. |
| `--api-key-file` | Optional locally. Absolute private file, mode 0600, one 32–256 character key read at startup. Bearer or `x-api-key` for requests other than health. No native TLS. |
| `--max-requests-per-client` | 0–64 concurrent completions per address, default 0 unlimited. Loopback clients share one address. |
| `--client-request-id-header` | Defaults to `X-Client-Request-Id`. Overrides `CRUCIBLE_CLIENT_REQUEST_ID_HEADER` for correlating gateway logs. |
| `--lenient-fields on/off` | On unless disabled by `CRUCIBLE_LENIENT_FIELDS=0`. Ignores selected compatibility hints and neutral values. Unknown controls still fail. Strict mode is useful for client debugging. |
| `--log-prefix-cache`, `--log-engine-errors` | Both off. The first logs per-request reuse counts, also available via `CRUCIBLE_LOG_PREFIX_CACHE=1`. Raw engine error text can expose input. |
| `--systemd`, `--watchdog-stall-seconds` | Optional systemd notification and watchdog, 10–600 seconds, default 50. Unneeded for this Podman launcher. |

Sources include [CLI definitions](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/options.rs), [container setup](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/DOCKER.md), [network controls](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/SERVER.md#bind-address) and [client compatibility rules](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/OPENAI_CLIENTS.md#lenient-request-fields---lenient-fields-on-by-default).

## Options to skip on Nano

| Generic option | Why |
|---|---|
| `--serial`, `--short-streams`, `--short-ctx`, `--slot-checkpoints` | Nano uses uniform batch slots. Serial and nonzero short-slot or checkpoint settings are rejected. Use `--streams 1` for a single client. |
| `--kv-cache-dtype` | `fp16/q8/q8-q4_1` are QSA controls. Nano has its own FP8 target KV, BF16 draft KV and FP8 index. Even an explicit `fp16` is rejected. |
| `--moe-top-k`, `--moe-alpha-norm` | Global overrides are rejected. Only the request’s thinking-phase routing controls apply. |
| `--thinking-answer-room`, `--min-thinking-tokens`, `--max-thinking-tokens` | The first two need a tokenizer with server-driven thinking closure. Nano lacks it. The last is explicitly refused. |
| `--cache-probation`, `--cache-idle-minutes` | Generic host-cache controls. The scheduler forwards explicit values but Nano’s plugin argument parser has no matching case. Avoid passing either. Use the KV controls above for contraction. |
| `--lora`, `--dflash`, `--draft-blocks`, `--draft-capture`, `--draft-capture-mode`, `--draft-capture-max-gib`, `--draft-stats` | The Nano preflight rejects the adapter, external DFlash, block, capture and statistics options. The capture modifiers have no useful standalone role. A Nano draft overlay is separate. |
| `--hy4-engram`, `--hy4-view`, `--dsv41-expert-cache`, `--dsv41-expert-store`, `--dsv41-expert-trace` | Hy4 pack and DeepSeek NVMe expert-streaming controls respectively. |
| `--prompt-cache-ram-margin-gib`, `--yarn-reply-reserve`, `--pd-config` | SSD-backed PLE, YaRN and experimental remote prefill for other models. |
| `crucible_loop`, `crucible_loop_passes`, `-loop`, `-canon` | Other model or adapter modes. See the loaded model’s `capabilities` before using any modifier. |
| Mirostat, typical sampling, DRY, XTC, dynamic temperature, `logit_bias`, `repeat_last_n` | No active versions of these samplers or penalty windows. The lenient parser accepts some disabled values only. |

See [Nano validation](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/cli/nemochonk.rs#L338-L371), [scheduler forwarding](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/rust/crucible-server/src/sched/batch_backend.rs#L211-L235), [plugin argument handling](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/engine/ffi/nemochonk_serve.cc#L34-L125), [remote prefill scope](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/PREFILL_DECODE.md) and [capabilities](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/SERVER.md#model-discovery).

## How to tell whether a change helped

```bash
curl -sS http://127.0.0.1:8790/health
curl -sS http://127.0.0.1:8790/v1/models
curl -sS http://127.0.0.1:8790/v1/crucible/kv-pool
```

1. Confirm `context`, `sessions`, `sampling_defaults` and `capabilities`. The client can still override the defaults.
2. Measure time to a usable answer or valid tool call. Count reasoning as part of the wait. Check `finish_reason` before comparing two runs.
3. For prompt reuse look at `timings.cache_n`, `prompt_n` and `prompt_ms`. For drafting use `predicted_per_second`, `draft_n`, `draft_n_accepted` and `draft_rounds`. A high acceptance rate alone does not establish a speedup.
4. Test cold and warm prompts separately, changing one setting at a time. For a first speed check compare automatic drafting with `"spec": 0`. For large edits, then try lookup. For cache pressure inspect `idle_shrink_evicted_pages`, `pressure_shrink_evicted_pages` and `spill`. Files on disk or reloaded pages alone do not prove a cache hit.

[Upstream’s v0.50.0 benchmark](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/BENCHMARKS.md#unified-v0500-sweep-five-families) used the performance power profile, a disabled host cache and no state directory. It measured about 2,515 tokens/s on 16K cold prefill, 76.5 sampled tokens/s for one stream and 187.2 sampled tokens/s **total** for eight. Its 155.9 tokens/s copy figure came from a different release and workload. Use the [timing definitions](https://github.com/jaedync/crucible-strix-halo/blob/v0.51.2/docs/OPENAI_CLIENTS.md#speed-numbers-timings) and [local baseline](../../docs/crucible.md) when comparing results.

**Version caveat.** A [post-release fix](https://github.com/jaedync/crucible-strix-halo/commit/d11bf196841288afb9f7ec375dd3c353786491e1) preserves the original prompt boundary when resuming Nano phase-specific generation. Crucible 0.51.3 and later include this fix. Phase sampling and expert overrides still need separate testing.
