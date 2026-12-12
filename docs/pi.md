# Use local Qwen3.8 models with Pi

Use Pi on the host with any engine's local OpenAI Chat Completions endpoint. No chat UI, proxy, provider extension or new Pi package is needed. The configs were checked with Pi 1.1.0, Halogen 0.17.5, Gufo 0.11.0 and Strixite 0.2.3. Strixite's remaining long-context and unrestricted real-project validation limits are in [the trial guide](strixite.md).

## Install the configs

The checked-in [models.json](../config/pi/models.json) registers Flash-Next on all three providers at 262,144 tokens, Halogen's Qwen3.8 27B, its Heretic adapter and Qwen4 35B-A3B at 262,144 tokens, image-capable `-vision` aliases for Halogen's Flash-Next, 27B and Qwen4 plus image input on its Heretic entry, Gufo's Qwen3.8 27B at 131,072 tokens, and Gufo's Inkling 2 Mini and Qwen4 35B-A3B at 262,144 tokens. [settings.json](../config/pi/settings.json) adds per-model thinking and compaction settings without changing your default provider, model, tools or other models' settings. These files are fragments to merge into Pi's agent directory, normally `~/.pi/agent`. Updating this repository does not modify that live directory. A project `.pi/models.json` is not a supported alternative.

Run the following from this checkout in Bash. If your shell is Fish, enter `bash` first. Existing files are backed up before changes. Matching Halogen, Gufo and Strixite entries are updated to the checked-in profile, while unrelated entries are preserved. Set `PI_CODING_AGENT_DIR` first if you use a different agent directory. On this host, apply the same fragments to both `~/.pi/agent` and `~/.pi-bolt-trial/agent` by repeating the merge with `PI_CODING_AGENT_DIR` set to the second directory.

```bash
python - <<'PY'
import json
import os
from datetime import datetime
from pathlib import Path

def merge(current, addition):
    for key, value in addition.items():
        if isinstance(value, dict) and isinstance(current.get(key), dict):
            merge(current[key], value)
        else:
            current[key] = value

agent = Path(os.environ.get("PI_CODING_AGENT_DIR", "~/.pi/agent")).expanduser()
agent.mkdir(parents=True, exist_ok=True)
stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
for name in ("models.json", "settings.json"):
    target = agent / name
    original = target.read_text() if target.exists() else None
    current = json.loads(original) if original is not None else {}
    addition = json.loads((Path("config/pi") / name).read_text())
    merge(current, addition)
    if original is not None:
        backup = agent / f"{name}.backup-{stamp}"
        with os.fdopen(os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as file:
            file.write(original)
        print(f"Backup: {backup}")
    target.write_text(json.dumps(current, indent=2) + "\n")
    print(f"Updated: {target}")
PY
```

The merge command accepts ordinary JSON. If your existing files contain comments, merge the fragments manually instead. Backups stay in your private agent directory, not this public repository. To undo the installation, restore the printed backups, or remove only the local providers and their matching per-model settings.

Check registration without starting an inference engine:

```bash
pi --offline --list-models qwen3.8
```

You should see `halogen/halogen-qwen3.8-flash-next`, `halogen/halogen-qwen3.8-27b`, `halogen/halogen-qwen3.8-27b:heretic`, the Halogen `-vision` variants of Flash-Next and 27B, `gufo/qwen3.8-flash-next`, `gufo/qwen3.8-27b`, their two Gufo `-vision` variants and `strixite/qwen3.8-flash-next`. The Halogen `:heretic` ID needs the `27b-heretic` profile. Both Halogen 27B IDs use the Flash-Next thinking levels because they share its chat template. The Heretic trial adapters are not registered. `pi --offline --list-models inkling` lists `gufo/inkling-2-mini` and `gufo/inkling-2-mini-vision`, which serve both the stock and AtomicChat Inkling profiles. `pi --offline --list-models qwen4` lists `halogen/halogen-qwen4-35b-a3b` and `halogen/halogen-qwen4-35b-a3b-vision`, for Halogen's `qwen4-35b-a3b` profile, and `gufo/qwen4-35b-a3b` and `gufo/qwen4-35b-a3b-vision`, which serve all four Gufo Qwen4 profiles: stock and SC117, at Q4 and Q8. The launcher selects DFlash2, MTP or autoregressive decoding before Pi connects. All three modes use the same Pi IDs. On both engines Qwen4's distinct reasoning efforts are `low`, `high` and `xhigh`, with `off` sending `none`; Pi's other levels are disabled for it. The literal API key `local` is a non-secret placeholder that makes these providers selectable. None of these endpoints requires authentication.

## Start coding with Halogen

Start the engine from this checkout, unless it is already running. Waited startup returns when ready:

```bash
bin/run.sh halogen start --wait
bin/run.sh halogen status
```

Then change to the project you want Pi to work on and launch it there:

```bash
cd /path/to/your/project
pi --provider halogen --model halogen-qwen3.8-flash-next --thinking xhigh
```

Pi now reads and edits that project using the local model. For example, ask it to inspect a function, fix a bug and run the relevant tests. The CLI thinking flag is explicit here, but the installed per-model settings also select `xhigh` for new sessions.

For a read-only first check in a project:

```bash
pi --provider halogen --model halogen-qwen3.8-flash-next --thinking xhigh \
  --no-extensions --no-skills --no-prompt-templates --no-context-files \
  --no-approve --no-mcp --tools read --no-session --print \
  "Read README.md and summarize what this project does. Do not modify files."
```

The limited tool selection above is for that check, not ordinary coding. Normal launches retain your existing Pi tools, skills and extensions. In an already running Pi session, `/model` reloads `models.json`. Select the engine's model, then use `/thinking` to select the level. Restart Pi after installing the settings fragment to load its startup and compaction settings reliably.

## Switch to Gufo

Finish or cancel the current Pi request before switching. Stop Halogen from this checkout, start Gufo and wait for readiness:

```bash
bin/run.sh halogen stop
bin/run.sh gufo start --wait
bin/run.sh gufo status
```

From the target project:

```bash
pi --provider gufo --model qwen3.8-flash-next --thinking xhigh
```

Choose weights in the dashboard before starting the engine, or pass `--weights PROFILE` to the launcher. For Qwen3.8 27B, start `bin/run.sh gufo start --weights 27b-heretic --wait` and select `gufo/qwen3.8-27b` in Pi or run `pi --provider gufo --model qwen3.8-27b --thinking xhigh`. Finish or cancel the current request before stopping the engine to change weights. See [weight profiles](weight-profiles.md) for the available variants and validation status.

Do not run the engines together. The launchers enforce this restriction. Each uses one active inference slot. Halogen drafts Flash-Next with its MTP head; Gufo drafts Flash-Next and 27B with DFlash2 by default. Do not launch parallel coding agents against the same engine for the initial comparison. Pi does not start or stop the containers for you.

## Select Strixite

The Strixite Pi profile accepts image attachments. Provision its vision files once with `bin/models.sh download strixite --projector`, then stop the active engine, verify memory release and start Strixite.

```bash
bin/run.sh gufo stop
bin/run.sh strixite start --wait
bin/run.sh strixite status
```

Use `bin/run.sh halogen stop` instead if Halogen is active. The installed provider is `strixite`, model `qwen3.8-flash-next`, at localhost:5300. Select it with `/model`, or use `pi --provider strixite --model qwen3.8-flash-next --thinking xhigh`. The per-model default is xhigh, with the same 256K context and compaction budgets as the existing engines. Ordinary Pi tools still have host user permissions. Installing this profile does not install the test-only strict JSON guard or Bubblewrap. Use [the guarded synthetic runner](strixite.md#api-tools-cancellation-and-guarded-pi-results) to verify coding tools without exposing real projects.

Strixite supports automatic tool selection but rejects named or required tool choice. It also rejects nonzero presence and frequency penalties and repetition penalties other than 1. Its off profile therefore uses presence penalty 0, unlike the Halogen/Gufo model-card preset. No other provider's sampling is changed.

## Model settings and their limits

This is the model publisher's recommended coding profile, not a locally benchmarked optimum. Qwen's coding evaluation uses temperature `1.0` and top-p `0.95`. Arbitrarily lowering the temperature for coding or forcing greedy decoding would depart from that recommendation.

| Setting | Thinking profile | `--thinking off` profile |
|---|---|---|
| Temperature | `1.0` | `0.7` |
| Top-p | `0.95` | `0.8` |
| Top-k | `20` | `20` |
| Min-p | `0.0` | `0.0` |
| Presence penalty | `0.0` | `1.5` for Halogen/Gufo, `0.0` for Strixite |
| Repetition penalty | `1.0` | `1.0` |
| Frequency penalty | `0.0`, neutral engine default | `0.0`, neutral engine default |
| Preserve thinking | `true` | `true` |
| Total completion limit | `32768` | `32768` |

`reasoning: true` lets Pi receive and replay the servers' `reasoning_content` as thinking blocks. `preserve_thinking: true` keeps that reasoning in subsequent rendered turns, which Qwen recommends for agent continuity and prompt-cache reuse. Thinking consumes context and completion tokens even when its display is hidden.

Pi sends `reasoning_effort` through the OpenAI compatibility configuration. The map explicitly sends `none` for Pi's `off` setting. Simply marking the model as nonreasoning would not reliably disable the engine's default thinking. The Qwen3.8 profiles expose only `off`, `low`, `medium` and `xhigh`, matching the engines' nonthinking mode and three distinct effort levels. The Qwen4 profiles follow Qwen4's chat template instead and expose `off`, `low`, `high` and `xhigh`. Inkling 2 Mini exposes every level. In the Qwen3.8 profiles, Pi's native `thinkingLevelMap` entries for `minimal`, `high` and `max` are `null`, which removes them from `/thinking` and thinking-level cycling instead of presenting duplicate aliases. Omitting those entries is insufficient because Pi enables some unspecified levels by default. Existing unsupported CLI or saved levels are clamped by Pi to a supported level. Defaults, sampling and completion limits are unchanged.

Keep `xhigh` for substantial coding tasks. Use `--thinking medium` (`high` on Qwen4) or `--thinking low` when you want to trade reasoning effort for responsiveness. Use `--thinking off` for direct, simple tasks. Pi automatically applies the corresponding sampling preset. Changing effort within a conversation can invalidate its cached prefix, so prefer a consistent level during an engine comparison.

In the [local routine-coding comparison](thinking-comparison.md), `medium` was faster in all eight pairs and both levels passed the fixed checks. Try it for small, well-specified edits with good checks. The sample covers only two short synthetic tasks, not difficult debugging or long-context coding. The defaults remain `xhigh`, and `low` was not tested.

The 32,768-token completion limit, raised from 16,384 on November 17, covers reasoning plus tool calls or final text. It is not 32K of reasoning followed by another 32K of output. Pi sets it per model, so the same limit applies at every thinking level, `xhigh` and `medium` alike. It matches Halogen's default per-request generation limit (`HALOGEN_MAX_TOK`, 32768); Gufo sets no default limit, and Strixite leaves its answer room of 15% of the limit inside it, so Strixite's 32,768-token thinking cap cannot trigger on Pi requests. Halogen reserves answer room when closing an overlong reasoning block. The [Gufo server](https://github.com/gufo-org/gufo/blob/v0.35.0/docs/server.md#reasoning-controls) accepts `reasoning_budget_tokens`. Pi leaves it unset, so an unusually long reasoning phase can reach the completion limit. These profiles do not impose a separate numeric thinking cap on either engine.

The Flash-Next profiles advertise 262,144 tokens. Gufo's 27B profile advertises 131,072, matching the launcher's initial 128K limit. The compaction overrides reserve 32,768 tokens, matching the completion limit, and retain approximately 32,768 recent tokens. Automatic compaction starts when estimated context exceeds 229,376 tokens for Flash-Next or 98,304 for 27B, leaving room for the configured completion. System instructions, tool declarations, tool results and preserved thinking count toward that context. The 32K completion cap limits one response, not the conversation's context capacity.

If you previously installed the 32K Flash-Next profiles, explicitly update both local providers' `contextWindow` to `262144` in your agent directory's `models.json`. Also update their `compaction.modelOverrides` entries to retain `32768` recent tokens in `settings.json`, or rerun the merge command above when you want to apply the complete checked-in profiles. Restart the engine to resize its context, open `/model` to reload model metadata and restart Pi to reload settings.

If you override the launcher with a smaller `CONTEXT`, reduce the matching installed model's `contextWindow` too and choose compaction budgets that fit that smaller capacity. Do not advertise more context in Pi than the server allocated. Near-capacity prompt processing, long-context quality and throughput remain unbenchmarked on this host. The Strixite profile lists `image` input, so Pi sends pasted or attached images to it; this needs the optional vision files and Strixite's default `VISION=on`. Use only text prompts when launching with `VISION=off`. Halogen's ordinary entries stay text only because its images need the optional tower and `VISION=on`; use its `-vision` entries for images.

Gufo's ordinary Pi entries advertise text. On a `VISION=on` launch, Gufo also serves a second model ID for image-capable Pi sessions. Choose `gufo/qwen3.8-flash-next-vision` for any of the four named Flash-Next profiles, or `gufo/qwen3.8-27b-vision` for `27b-heretic`. Both aliases advertise `["text", "image"]` and inherit the corresponding text entry's context, sampling, thinking and compaction settings. For example, after starting the 27B profile with its projector, run `pi --provider gufo --model qwen3.8-27b-vision --thinking xhigh` and attach an image. Text-only launches omit these aliases. On November 24, 2026, Pi 1.6.0 returned `Red` for a synthetic red PNG attached through each Gufo vision alias and the Strixite entry, using a disposable agent directory and the checked-in fragments. [Launcher setup](weight-profiles.md#gufo-image-input)

Halogen serves one model ID whether or not vision is on, but answers any model name it does not recognize with that model, logging the name once. Its Pi entries use that: `halogen/halogen-qwen3.8-flash-next-vision`, `halogen/halogen-qwen3.8-27b-vision` and `halogen/halogen-qwen4-35b-a3b-vision` advertise `["text", "image"]` and copy the text entry's context, sampling, thinking and compaction settings. Start the profile with `VISION=on`; the launcher then prints the `-vision` ID. Unlike Gufo's aliases, these names are also accepted on a text-only launch, where an attached image fails with HTTP 400 `this server does not accept images`. Responses report the plain model ID. The Heretic adapter cannot have a `-vision` alias, because Halogen reads any `halogen-qwen3.8-27b:` suffix as an adapter name, so `halogen/halogen-qwen3.8-27b:heretic` itself advertises `["text", "image"]`; `halogen-qwen3.8-27b-vision` on the `27b-heretic` profile is the stock model. Start `27b-heretic` with `VISION=on` before attaching images to the Heretic entry. On December 12, 2026, with Halogen 0.22.4 and the `qwen4-35b-a3b` profile at `VISION=on`, a synthetic 224×224 red and blue PNG sent to `halogen-qwen4-35b-a3b-vision` was described as red and blue by the API at temperature 0 and by Pi 1.8.0 in print mode from both `~/.pi/agent` and `~/.pi-bolt-trial/agent`. The same day, `27b-heretic` at `VISION=on` described the image through `halogen-qwen3.8-27b:heretic` by API and by Pi from both directories, with thinking off and at `xhigh`. With the image attached, the Heretic ID answered a temperature-zero pin-tumbler lock-picking prompt that `halogen-qwen3.8-27b-vision` refused, so the adapter stays applied on image requests. On a text-only `27b-heretic` launch, the image request returned the HTTP 400 above, Pi printed it and exited with status 1, and a text request still answered. The Flash-Next and 27B `-vision` aliases were not exercised separately; the alias handling is the same code path for every Halogen model.

## Engine features outside this profile

The October 29 engine update leaves these Pi profiles unchanged. Gufo 0.27.0 adds per-request `cache_persist: false`, but the profile does not send it: `supportsStore: false` refers to OpenAI `store` and does not disable Gufo disk caching. An opt-out must be sent on each applicable request; it neither clears existing checkpoints nor disables RAM reuse. Pi also does not request or display Gufo's new generated-token probabilities. Halogen 0.18.18's literal tool-tag parsing fix applies to this Chat Completions setup, while its Claude Code deferred-tool cache fix concerns a different client flow. The October 31 update to Halogen 0.18.22 and Gufo 0.28.0 also leaves them unchanged; 0.18.19 fixes two 0.18.18 tool-call regressions on this route. The November 4 update to Halogen 0.18.23 and Gufo 0.29.0 leaves them unchanged too. On this route, 0.18.23 no longer cuts tool arguments that quote closing tool tags (#227) and ends a reply where the model ends its turn inside reasoning, instead of writing an invented user turn (#232). Gufo 0.29.0 drops API-key auth, so the profile's placeholder `apiKey` is ignored. See the [feature gaps and validation status](engine-updates.md#features-we-do-not-use-or-validate-yet) before adopting those features. The November 17 update to Halogen 0.20.6, Gufo 0.35.0 and Strixite 0.7.1 also leaves them unchanged. Halogen's new draft head needs no client setting, and Strixite now ends a stream that fails after it started with an `event: error` frame instead of `[DONE]`, instead of looking like an empty successful reply; how Pi shows such a turn was not exercised.

## Troubleshooting

- **Connection refused:** the selected container is stopped, crashed or listening on the other engine's port. Check `bin/run.sh ENGINE status` and `bin/run.sh ENGINE logs` from this checkout.
- **Provider missing:** check the actual agent directory and the merge result. Open `/model` to reload providers, or restart Pi. There is no `/login` step for these local endpoints.
- **Empty answer or length limit:** reasoning may have consumed the completion budget. Try a fresh session with a lower effort, inspect server logs and check the requested completion limit.
- **Context overflow:** use `/compact` or a new session and verify Pi's context metadata matches the launcher. Switching from a much larger remote-model session can bring too much history into the local model.
- **Unexpected extensions or too much startup context:** first use the minimal read-only command above. Reintroduce your normal resources after confirming the provider connection.
- **Schema response fails on Halogen:** check the server log for the refusal reason. Halogen supports JSON-schema output under sampling since 0.18.1, and ordinary Pi function-tool requests work with the sampled coding profiles.

Only inference is containerized. Pi and its tools still run with your host user permissions. A local endpoint and a read-only weights mount do not sandbox model-generated shell commands or edits. Review changes and keep credentials out of the coding workspace where practical.

## Sources

- [Qwen3.8-Flash-Next model card and best practices](https://huggingface.co/Qwen/Qwen3.8-Flash-Next#best-practices), checked October 10, 2026.
- [Halogen 0.17.5 agent integration, sampling and reasoning controls](https://github.com/peonist-ai/halogen-flash-server/blob/v0.17.5/README.md).
- [Gufo 0.11.0 server contract](https://github.com/gufo-org/gufo/blob/v0.11.0/docs/SERVER.md).
- [Pi compatible endpoints and per-thinking-level sampling](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/models.md).
- [Pi settings and per-model compaction](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/settings.md).
