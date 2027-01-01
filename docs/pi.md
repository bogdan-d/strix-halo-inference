# Use local models with Pi

Use Pi on the host with any engine's local OpenAI Chat Completions endpoint. No chat UI, proxy, provider extension or new Pi package is needed. The configs were checked with Pi 1.1.0, Halogen 0.17.5 and Gufo 0.11.0.

## How the launcher sets up Pi

`bin/run.sh ENGINE start`, which the dashboard also uses, registers the running profile’s model IDs and selects its default in `~/.pi/agent` and `~/.pi-bolt-trial/agent`. Pi uses `defaultProvider` and `defaultModel` in `settings.json` for new sessions, but the pi-stuff accounts extension restores its last-used model from `pi-accounts-selection.json` when the TUI starts, so the launcher also switches that file where it exists, under the extension's lock. Before changing either, it saves each directory's previous values in `~/.cache/strix-halo-inference/pi-profile.json`. `bin/run.sh ENGINE stop` removes the profile and restores the saved default, unless you selected another model in Pi while the engine ran; that choice is kept. A saved default whose provider left `models.json` meanwhile, such as FLM's after its dashboard stopped the server, is not restored, so Pi falls back to its own default instead of a model it cannot find. Other providers and settings are left alone. Set `PI_AGENT_DIRS` to a colon-separated list to manage other agent directories; missing directories are skipped. A project `.pi/models.json` is not supported.

The profile follows the launch: the served model ID, the launcher's `CONTEXT` as `contextWindow`, and image input only with `VISION=on`. A Gufo vision launch selects the `-vision` ID that Gufo serves for images. Halogen's `27b-heretic` profile selects `halogen-qwen3.8-27b:heretic`, set by `pi_model` in [weights.json](../config/weights.json); use the `27b` profile for the stock model. The Heretic trial adapters are not registered. Thinking, sampling and compaction settings come from the catalog in [models.json](../config/pi/models.json) and [settings.json](../config/pi/settings.json), one entry per model. A smaller `CONTEXT` also caps the completion limit and compaction budgets at a quarter of it. `GUFO_MODEL` trial weights have no catalog entry and get no Pi profile.

If an engine exits without `bin/run.sh ENGINE stop`, for example after a crash or reboot, its profile stays until the next `bin/run.sh` start or stop restores Pi. A stop does not restore while another managed engine is running. Open Pi sessions keep their model; new sessions use the new default, and `/model` reloads the list. Pi writes `settings.json` itself when you change model or thinking level, so avoid doing that at the moment an engine starts or stops. The helper, `bin/pi_profile.py`, reads ordinary JSON only: a file with comments makes the update fail with a message, and the engine keeps starting.

List the registered models while an engine runs:

```bash
pi --offline --list-models
```

[Halogen settings](weight-profiles.md#halogen-settings) select the Pi starting effort for the chosen weight profile. The launcher defaults to `xhigh`. **Maximum thinking tokens** separately limits the reasoning block for that profile. It starts off. Use `HALOGEN_REASONING=off`, `low`, `medium` or `xhigh` for Qwen3.8. Qwen4 uses `high` in place of `medium`. The app and CLI keep the same `halogen-qwen4-35b-a3b` ID after the HT5 upgrade.

[Gufo settings](weight-profiles.md#gufo-settings) do the same for Gufo through `GUFO_REASONING`, also `xhigh` by default. The launcher takes the accepted levels for each model from [the Pi catalog](../config/pi/models.json). Inkling’s extra `minimal` and `max` levels stay available through `/thinking`.

Both Halogen 27B IDs use the Flash-Next thinking levels because they share its chat template. The Gufo `inkling-2-mini` entry serves both the stock and AtomicChat Inkling profiles, and `gufo/qwen4-35b-a3b` serves all four Gufo Qwen4 profiles: stock and SC117, at Q4 and Q8. The launcher selects DFlash2, MTP or autoregressive decoding before Pi connects. All three modes use the same Pi IDs. On both engines Qwen4's distinct reasoning efforts are `low`, `high` and `xhigh`, with `off` sending `none`; Pi's other levels are disabled for it. The literal API key `local` is a non-secret placeholder that makes these providers selectable. None of these endpoints requires authentication.

## Start coding with Crucible

Run `bin/run.sh crucible start --wait`, then open Pi in the project. The default is `crucible/mistral-5-nano` at `http://127.0.0.1:8790/v1` with text and image input. Choose **Pi starting model** in [Nano settings](crucible.md#launch-choices) or set `CRUCIBLE_PI_MODEL=mistral-5-nano-prime` before launch. Use `/model` to switch between [all four variants](crucible.md#choose-the-model-per-request) without restarting. Prime adds four experts per reasoning token. The `-ablit` suffix enables the edit on either Stock or Prime. All four share the same token budgets and input mode. **Crucible → Nano settings → Context** sets the window for the next launch, from 32K to 1M in the app. At 1M the completion cap stays at 32,768 tokens. Set `VISION=off` for text only. Stop with `bin/run.sh crucible stop` to restore the prior selection.

The [upstream Pi configuration](https://github.com/jaedync/crucible-strix-halo/blob/v0.63.0/docs/OPENAI_CLIENTS.md#pi-coding-agent) uses the Qwen-compatible reasoning field format and `max_completion_tokens`. Nano defaults here to low effort with 32,768 tokens for reasoning and output combined at 256K. Choose **Pi reasoning** in [Nano settings](crucible.md#launch-choices) or set `CRUCIBLE_REASONING=max` before launch to change the starting effort for all four IDs. Use `/thinking high` or `/thinking max` for harder tasks and `/thinking low` to switch back. You can also start Pi with `pi --thinking max`. Pi’s `off` maps to `none`, which still encodes low effort in Nano’s template. Reasoning effort is independent of [precision](crucible.md#launch-choices) and [reply reuse](crucible.md#reply-reuse). Even low effort exhausted 256 tokens without a visible answer on the [long-form probe](crucible.md#local-trials). At the 256K default, Pi starts compaction above 229,376 estimated tokens. It reserves 32,768 tokens for completion and keeps about 32,768 recent tokens. [Answer room](crucible.md#answer-room-and-tool-retries) can set aside part of that completion for the visible answer.

For a separate reasoning budget, set [Maximum thinking tokens](crucible.md#maximum-thinking-tokens) in Nano settings. It defaults to **Off**. A limit of **8K** can end reasoning after 8,192 tokens even at Max effort. The usual combined completion limit still applies.

## Start coding with Halogen

Start the engine from this checkout, unless it is already running. Waited startup returns when ready:

```bash
bin/run.sh halogen start --wait
bin/run.sh halogen status
```

Pi now defaults to `halogen/halogen-qwen3.8-flash-next`. Change to the project you want Pi to work on and launch it there:

```bash
cd /path/to/your/project
pi
```

Pi reads and edits that project using the local model. For example, ask it to inspect a function, fix a bug and run the relevant tests. The per-model settings select `xhigh` thinking for new sessions.

For a read-only first check in a project:

```bash
pi --no-extensions --no-skills --no-prompt-templates --no-context-files \
  --no-approve --no-mcp --tools read --no-session --print \
  "Read README.md and summarize what this project does. Do not modify files."
```

The limited tool selection above is for that check, not ordinary coding. Normal launches retain your existing Pi tools, skills and extensions. In a Pi session opened before the engine started, `/model` reloads `models.json`. Select the engine's model, then use `/thinking` to select the level.

## Switch to Gufo

Finish or cancel the current Pi request before switching. Stop Halogen from this checkout, start Gufo and wait for readiness:

```bash
bin/run.sh halogen stop
bin/run.sh gufo start --wait
bin/run.sh gufo status
```

Pi now defaults to `gufo/qwen3.8-flash-next`; run `pi` from the target project.

Choose weights in the dashboard before starting the engine, or pass `--weights PROFILE` to the launcher. For Qwen3.8 27B, start `bin/run.sh gufo start --weights 27b-heretic --wait`; Pi then defaults to `gufo/qwen3.8-27b`. Finish or cancel the current request before stopping the engine to change weights. See [weight profiles](weight-profiles.md) for the available variants and validation status.

Do not run the engines together. The launchers enforce this restriction. Each defaults to one active inference slot. Halogen drafts Flash-Next with its MTP head; Gufo drafts Flash-Next and 27B with DFlash2 by default. Do not launch parallel coding agents against the same engine for the initial comparison. Pi does not start or stop the containers for you.

## Model settings and their limits

This is the model publisher's recommended coding profile, not a locally benchmarked optimum. Qwen's coding evaluation uses temperature `1.0` and top-p `0.95`. Arbitrarily lowering the temperature for coding or forcing greedy decoding would depart from that recommendation.

| Setting | Thinking profile | `--thinking off` profile |
|---|---|---|
| Temperature | `1.0` | `0.7` |
| Top-p | `0.95` | `0.8` |
| Top-k | `20` | `20` |
| Min-p | `0.0` | `0.0` |
| Presence penalty | `0.0` | `1.5` |
| Repetition penalty | `1.0` | `1.0` |
| Frequency penalty | `0.0`, neutral engine default | `0.0`, neutral engine default |
| Preserve thinking | `true` | `true` |
| Total completion limit | `32768` | `32768` |

`reasoning: true` lets Pi receive and replay the servers' `reasoning_content` as thinking blocks. `preserve_thinking: true` keeps that reasoning in subsequent rendered turns, which Qwen recommends for agent continuity and prompt-cache reuse. Thinking consumes context and completion tokens even when its display is hidden.

Pi sends `reasoning_effort` through the OpenAI compatibility configuration. The map explicitly sends `none` for Pi's `off` setting. Simply marking the model as nonreasoning would not reliably disable the engine's default thinking. The Qwen3.8 profiles expose only `off`, `low`, `medium` and `xhigh`, matching the engines' nonthinking mode and three distinct effort levels. The Qwen4 profiles follow Qwen4's chat template instead and expose `off`, `low`, `high` and `xhigh`. Inkling 2 Mini exposes every level. In the Qwen3.8 profiles, Pi's native `thinkingLevelMap` entries for `minimal`, `high` and `max` are `null`, which removes them from `/thinking` and thinking-level cycling instead of presenting duplicate aliases. Omitting those entries is insufficient because Pi enables some unspecified levels by default. Existing unsupported CLI or saved levels are clamped by Pi to a supported level. Defaults, sampling and completion limits are unchanged.

Keep `xhigh` for substantial coding tasks. Use `--thinking medium` (`high` on Qwen4) or `--thinking low` when you want to trade reasoning effort for responsiveness. Use `--thinking off` for direct, simple tasks. Pi automatically applies the corresponding sampling preset. Changing effort within a conversation can invalidate its cached prefix, so prefer a consistent level during an engine comparison.

In the [local routine-coding comparison](thinking-comparison.md), `medium` was faster in all eight pairs and both levels passed the fixed checks. Try it for small, well-specified edits with good checks. The sample covers only two short synthetic tasks, not difficult debugging or long-context coding. The defaults remain `xhigh`, and `low` was not tested.

The 32,768-token completion limit, raised from 16,384 on November 17, covers reasoning plus tool calls or final text. It is not 32K of reasoning followed by another 32K of output. Pi sets it per model, so the same limit applies at every thinking level, `xhigh` and `medium` alike. Pi supplies this limit explicitly. [Halogen 0.27.1](https://github.com/peonist-ai/halogen-flash-server/blob/v0.27.1/docs/token-budgets.md) defaults to 8,192 tokens on chat requests without a budget, accepts up to 65,536 and reserves room for the answer. The 64K thinking option therefore only matters to clients with a larger output budget. The [Gufo server](https://github.com/gufo-org/gufo/blob/v0.35.0/docs/server.md#reasoning-controls) accepts `reasoning_budget_tokens`. Pi leaves it unset, so an unusually long reasoning phase can reach the completion limit. Pi leaves the separate thinking cap unset on both engines.

Pi's context window follows the launcher's `CONTEXT`: by default 262,144 tokens for Crucible Nano, Flash-Next, Halogen 27B, Inkling and Qwen4, and 131,072 for Gufo's 27B. Halogen Qwen4 also offers 512K, 768K and 1M in [Halogen settings](weight-profiles.md#halogen-settings). At 1M the launcher registers 1,048,576 tokens with Pi. The compaction overrides reserve 32,768 tokens, matching the completion limit, and retain approximately 32,768 recent tokens. Automatic compaction starts when estimated context exceeds 229,376 tokens at 256K or 98,304 at 128K, leaving room for the configured completion. System instructions, tool declarations, tool results and preserved thinking count toward that context. The 32K completion cap limits one response, not the conversation's context capacity. The [Nano retrieval trial](engine-updates.md#december-19-crucible-nano-at-256k) used the API directly. We have yet to test Pi near capacity.

A `VISION=on` launch adds `image` input, so Pi sends pasted or attached images; a text-only launch registers text input only. Gufo serves images under a second model ID, which the profile then uses: `gufo/qwen3.8-flash-next-vision` for any of the five named Flash-Next profiles, `gufo/qwen3.8-27b-vision` for `27b-heretic`, and likewise for Inkling and Qwen4. On November 24, 2026, Pi 1.6.0 returned `Red` for a synthetic red PNG attached through each Gufo vision ID, using a disposable agent directory and the checked-in profiles. [Launcher setup](weight-profiles.md#gufo-image-input)

Halogen serves one model ID whether or not vision is on, so its vision profile keeps the plain ID. Since 0.23.5 a request naming a different known Halogen GPU model returns HTTP 404 `model_not_found`. The current catalog uses the loaded model’s plain ID or the registered `:heretic` adapter ID. All four IDs answered text requests on their corresponding profiles in the [December 19 checks](engine-updates.md#december-19-halogen-0238-and-gufo-0430). On December 12, 2026, with Halogen 0.22.4 and Pi 1.8.0, a synthetic 224×224 red and blue PNG was described as red and blue on `qwen4-35b-a3b` at `VISION=on`, sent to `halogen-qwen4-35b-a3b-vision`, by the API at temperature 0 and by Pi from both agent directories. On `27b-heretic` at `VISION=on`, `halogen-qwen3.8-27b:heretic` described it by API and by Pi with thinking off and at `xhigh`. With the image attached, the Heretic ID answered a temperature-zero pin-tumbler lock-picking prompt that the stock model refused, so the adapter stays applied on image requests. On a text-only `27b-heretic` launch, an image request returned HTTP 400 `this server does not accept images`, Pi printed it and exited with status 1, and a text request still answered.

On December 13, 2026, the launcher-managed profile was checked live: starting Halogen `qwen4-35b-a3b` registered only `halogen/halogen-qwen4-35b-a3b` at 262,144 tokens as the default in both agent directories, `pi --print` without a model flag answered from Halogen in each, and the stop restored the previous default and removed the profile. The same day, with Halogen `qwen4-35b-a3b` running from the dashboard at `VISION=on`, the Pi TUI in both directories showed `Restored halogen/halogen-qwen4-35b-a3b with xhigh reasoning.` once the selection file was switched. `tests/run.py` covers stale-entry cleanup, the selection file, a kept user choice, a stop while another engine runs, a previous default whose provider disappeared, the Heretic mapping and Gufo's vision ID with stubbed containers. Gufo starts and the dashboard, which calls the same launcher commands, were not exercised live.

## Engine features outside this profile

The October 29 engine update leaves these Pi profiles unchanged. Gufo 0.27.0 adds per-request `cache_persist: false`, but the profile does not send it: `supportsStore: false` refers to OpenAI `store` and does not disable Gufo disk caching. An opt-out must be sent on each applicable request; it neither clears existing checkpoints nor disables RAM reuse. Pi also does not request or display Gufo's new generated-token probabilities. Halogen 0.18.18's literal tool-tag parsing fix applies to this Chat Completions setup, while its Claude Code deferred-tool cache fix concerns a different client flow. The October 31 update to Halogen 0.18.22 and Gufo 0.28.0 also leaves them unchanged; 0.18.19 fixes two 0.18.18 tool-call regressions on this route. The November 4 update to Halogen 0.18.23 and Gufo 0.29.0 leaves them unchanged too. On this route, 0.18.23 no longer cuts tool arguments that quote closing tool tags (#227) and ends a reply where the model ends its turn inside reasoning, instead of writing an invented user turn (#232). Gufo 0.29.0 drops API-key auth, so the profile's placeholder `apiKey` is ignored. See the [feature gaps and validation status](engine-updates.md#features-we-do-not-use-or-validate-yet) before adopting those features. The November 17 update to Halogen 0.20.6 and Gufo 0.35.0 also left them unchanged. Halogen’s new draft head needs no client setting.

## Troubleshooting

- **Connection refused:** the selected container is stopped, crashed or listening on the other engine's port. Check `bin/run.sh ENGINE status` and `bin/run.sh ENGINE logs` from this checkout.
- **Provider missing:** start the engine with `bin/run.sh` or the dashboard, check that the agent directory is listed in `PI_AGENT_DIRS` if you set it, and check `~/.cache/strix-halo-inference/pi-profile.json` for the active profile. Open `/model` to reload providers, or restart Pi. There is no `/login` step for these local endpoints.
- **Empty answer or length limit:** reasoning may have consumed the completion budget. Try a fresh session with a lower effort, inspect server logs and check the requested completion limit.
- **Context overflow:** since 0.25.0 Halogen answers with `prompt is too long`, the wording Pi matches to compact and retry. If Pi still stops, use `/compact` or a new session and verify Pi's context metadata matches the launcher. Switching from a much larger remote-model session can bring too much history into the local model.
- **Unexpected extensions or too much startup context:** first use the minimal read-only command above. Reintroduce your normal resources after confirming the provider connection.
- **Schema response fails on Halogen:** check the server log for the refusal reason. Halogen supports JSON-schema output under sampling since 0.18.1, and ordinary Pi function-tool requests work with the sampled coding profiles.

Only inference is containerized. Pi and its tools still run with your host user permissions. A local endpoint and a read-only weights mount do not sandbox model-generated shell commands or edits. Review changes and keep credentials out of the coding workspace where practical.

## Sources

- [Qwen3.8-Flash-Next model card and best practices](https://huggingface.co/Qwen/Qwen3.8-Flash-Next#best-practices), checked October 10, 2026.
- [Halogen 0.17.5 agent integration, sampling and reasoning controls](https://github.com/peonist-ai/halogen-flash-server/blob/v0.17.5/README.md).
- [Gufo 0.11.0 server contract](https://github.com/gufo-org/gufo/blob/v0.11.0/docs/SERVER.md).
- [Pi compatible endpoints and per-thinking-level sampling](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/models.md).
- [Pi settings and per-model compaction](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/settings.md).
