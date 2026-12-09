# Upstream issue for gufo-org/gufo

Status: filed December 10 as https://github.com/gufo-org/gufo/issues/1843. Reproduced on December 9 on a clean upstream `main` 6a261efb (gfx1151, ROCm 10.1, the package's Nix build environment) and with the v0.41.0 runtime image, on unsloth/Qwen4-35B-A3B-GGUF 85a51187. The server snippet was run verbatim on a fresh v0.41.0 server; the probe output and tables are from the same day's runs. The one-line change under "Possible fixes" was tested with the same probe and a scripted server check on a `main` build. Duplicate check: no open or closed issue or PR covers this; #1392 (closed, Flash-Next draft head width invariance) and #1776 (open, shared prefill pass) are the nearest.

---

**Title:** qwen4exp: Qwen4 35B-A3B prefill passes of 8 rows or fewer round differently, so greedy replies depend on cache reuse

## Summary

On Qwen4 35B-A3B, prefilling a prompt in two pieces gives different final logits from one whole-prompt pass whenever either piece is 8 rows or fewer. Pieces of 9 rows or more are bit-identical. The server makes such a split whenever it resumes from a checkpoint fewer than 9 tokens before the end of the prompt, so a temperature-0 reply depends on what the cache holds. For example, a completion that extends a cached prompt by a few tokens gives a different reply from the same prompt sent with `cache_prompt: false`, and a repeated chat request can change its reply when the cache has to resume a few tokens before the end.

I'm reporting this as a reproducibility issue, not a quality one. I have nothing showing that either arithmetic is worse.

## Repro

### Server

`unsloth/Qwen4-35B-A3B-GGUF` UD-Q4_K_XL, v0.41.0 or `main` 6a261efb, a fresh server:

```sh
gufo serve --port 8080 --sessions 1 llm --model Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf --context 8192 --speculative off
```

Prime a prompt, extend it by three tokens, then send the extended prompt again without cache reuse:

```sh
P='The lighthouse keeper climbed the spiral stairs every evening at dusk, and on the night the storm arrived'
req() {
  curl -s http://127.0.0.1:8080/v1/completions -H 'Content-Type: application/json' -d "$1" \
    | jq -c '{cache_n: .timings.cache_n, prompt_tokens: .usage.prompt_tokens, text: .choices[0].text}'
}
req "$(jq -nc --arg p "$P" '{prompt: $p, temperature: 0, max_tokens: 1}')"
req "$(jq -nc --arg p "$P She saw a" '{prompt: $p, temperature: 0, max_tokens: 32}')"
req "$(jq -nc --arg p "$P She saw a" '{prompt: $p, temperature: 0, max_tokens: 32, cache_prompt: false}')"
```

Observed:

```text
{"cache_n":0,"prompt_tokens":20,"text":","}
{"cache_n":20,"prompt_tokens":23,"text":" ship wrecked on the rocks below.\nA. 错 B. 对\n\nB"}
{"cache_n":0,"prompt_tokens":23,"text":" ship wrecked on the rocks below.\nA. 错误 B. 正确\n\nB"}
```

The second request resumes at 20 and prefills the last 3 rows alone; the third prefills all 23 in one pass. Both are greedy over the same tokens.

Chat requests hit the same split when a request resumes from the checkpoint a few tokens before the end of its prompt. I saw it with `--cache-ram-bytes 2147483648` once the cache was full: the first request's prompt-end capture was refused (`capture_refused reason=byte_capacity tokens=34`), the same request sent again resumed at 28 and prefilled 6 rows, and its reply differed from the first. On a fresh server with the default budget, the prompt-end snapshot is kept and a repeated request reuses all of it, so the replies match.

### Logits

This probe syncs each prompt whole, then in two pieces at every split point, and compares the final logits. It uses only the engine's public session API. I added it next to `gpu_probe.cpp`:

```cmake
# tests/families/qwen/qwen4exp/CMakeLists.txt
if (TARGET gufo_qwen4_35b_a3b_hip)
  add_executable(qwen4_35b_a3b_split_prefill_probe EXCLUDE_FROM_ALL split_prefill_probe.cpp)
  target_link_libraries(qwen4_35b_a3b_split_prefill_probe PRIVATE gufo_qwen4_35b_a3b_hip qwen4exp_test_hip)
endif()
```

<details>
<summary><code>tests/families/qwen/qwen4exp/split_prefill_probe.cpp</code></summary>

```cpp
// Prefill split probe: syncs each prompt whole, then in two pieces at every
// split point, and compares the final logits with the whole-prompt pass.
//   qwen4_35b_a3b_split_prefill_probe MODEL.gguf
// Prints, per split a+b: "eq" when the logits are bit-identical, else the
// largest absolute difference, with "*" when the argmax token changed.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <span>
#include <string>
#include <vector>

#include "src/families/qwen/qwen4exp_engine/engine.hpp"
#include "src/models/qwen4_35b_a3b/kernels/rocm/model_ops.hpp"
#include "src/models/qwen4_35b_a3b/traits.hpp"

namespace q = gufo::models::qwen4exp;

int main(int argc, char** argv) {
  if (argc != 2)
    return std::fprintf(stderr, "usage: %s MODEL.gguf\n", argv[0]), 2;
  q::ModelOptions options;
  options.max_context = 1024;
  options.traits = &gufo::models::qwen4_35b_a3b::Traits();
  options.ops = &gufo::models::qwen4_35b_a3b::rocm::Ops();
  std::string error;
  auto model = q::Model::Load(argv[1], options, &error);
  if (!model)
    return std::fprintf(stderr, "load: %s\n", error.c_str()), 1;
  const auto argmax = [](std::span<const float> v) {
    return std::max_element(v.begin(), v.end()) - v.begin();
  };
  for (const char* text :
       {"Describe a lighthouse at night in two short sentences.",
        "You are reviewing a short story about a lighthouse keeper who finds "
        "a message in a bottle. Summarize the plot in three sentences."}) {
    const auto prompt = model->Tokenize(text);
    auto whole = model->CreateSession(gufo::core::SessionMode::kAutoregressive,
                                      1024, &error);
    if (!whole || !whole->Sync(prompt, &error))
      return std::fprintf(stderr, "sync: %s\n", error.c_str()), 1;
    const std::vector<float> ref(whole->Logits().begin(),
                                 whole->Logits().end());
    std::size_t equal = 0;
    double worst = 0;
    std::printf("prompt %zu tokens:", prompt.size());
    for (std::size_t split = 1; split < prompt.size(); ++split) {
      auto s = model->CreateSession(gufo::core::SessionMode::kAutoregressive,
                                    1024, &error);
      if (!s || !s->Sync(std::span(prompt).first(split), &error) ||
          !s->Sync(prompt, &error))
        return std::fprintf(stderr, "split: %s\n", error.c_str()), 1;
      const auto got = s->Logits();
      double diff = 0;
      for (std::size_t k = 0; k < got.size(); ++k)
        diff = std::max(diff, std::abs(double(got[k]) - double(ref[k])));
      worst = std::max(worst, diff);
      equal += diff == 0;
      std::printf(" %zu+%zu:%s%s", split, prompt.size() - split,
                  diff == 0 ? "eq" : std::to_string(diff).c_str(),
                  argmax(got) != argmax(ref) ? "*" : "");
    }
    std::printf("\n  bit-identical %zu/%zu, largest difference %f\n", equal,
                prompt.size() - 1, worst);
  }
  return 0;
}
```

</details>

```sh
cmake --preset gpu-test
cmake --build build/gpu-test --target qwen4_35b_a3b_split_prefill_probe
build/gpu-test/tests/families/qwen/qwen4exp/qwen4_35b_a3b_split_prefill_probe Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf
```

UD-Q4_K_XL on `main`:

```text
prompt 11 tokens: 1+10:1.129922 2+9:1.103590 3+8:1.017090 4+7:1.017090 5+6:1.017090 6+5:1.017090 7+4:1.017090 8+3:1.017090 9+2:0.944668 10+1:0.609599
  bit-identical 0/10, largest difference 1.129922
prompt 28 tokens: 1+27:1.741553 2+26:1.683693 3+25:1.712413 4+24:1.925028 5+23:1.708644 6+22:1.573117 7+21:1.618963 8+20:1.672741 9+19:eq 10+18:eq 11+17:eq 12+16:eq 13+15:eq 14+14:eq 15+13:eq 16+12:eq 17+11:eq 18+10:eq 19+9:eq 20+8:0.928188 21+7:0.317833 22+6:1.682680 23+5:0.312120 24+4:0.715631 25+3:0.916708 26+2:0.312872 27+1:0.707884
  bit-identical 11/27, largest difference 1.925028
```

## Observed

Probe, `main` 6a261efb, bit-identical splits and the largest absolute logit difference:

| Build | Quant | 11-token prompt | 28-token prompt |
| --- | --- | --- | --- |
| `main` | UD-Q4_K_XL | 0/10, 1.130 | 11/27, 1.925 |
| `main` | UD-Q8_K_XL | 0/10, 1.221 | 11/27, 2.847 |
| `bf16_prefill_residual()` false | UD-Q4_K_XL | 10/10 | 27/27 |
| `bf16_prefill_residual()` false | UD-Q8_K_XL | 0/10, 0.873 | 11/27, 1.968 |
| `WidePrefill` = `prefill_phase` | both | 10/10 | 27/27 |

On `main`, exactly the splits with both pieces of 9 rows or more (9+19 through 19+9) are bit-identical. No split changed the argmax of the final row, but the earlier rows' cache state differs too, and the server results show greedy text diverging within a few tokens.

Server, with a scripted version of the repro (UD-Q4_K_XL unless noted, `--speculative off`, greedy, 256 tokens; v0.41.0 and a `main` build gave identical texts):

- **Completion continuation** (`/v1/completions`, four prompts × four suffixes): prime P with `max_tokens: 1`, send P+S, then P+S again with `cache_prompt: false`. Where the second request resumed at or before P and prefilled 1–8 rows, its reply differed from the uncached one in 9 of 10 cases; the one case that prefilled 10 rows matched. With `--speculative dflash2` and the gufo-org DFlash2 drafter, the texts were the same as AR.
- **Same chat request three times**, with a full 2 GiB RAM cache (four prompts of 30–35 tokens): the second request resumed 6 rows before the end and its reply differed from the first on 4/4 prompts on UD-Q4_K_XL and 3/4 on UD-Q8_K_XL; the third reused the second's prompt-end snapshot and repeated its reply.

## Cause, as far as I can read it

`WidePrefill(rows)` is `prefill_phase && rows > kVecBatch` with `kVecBatch = 8` (`src/families/qwen/qwen4exp_engine/rocm/executor_internal.hpp:124`). It was added for Flash-Next in #690, which measured its wide routes byte-identical to the narrow ones. Two later wide-only routes round differently:

1. **BF16 residual (#1754).** `res16_pass` requires `WidePrefill(n)` (`executor_passes.cpp:625`), and Qwen4 turns `bf16_prefill_residual()` on (`src/models/qwen4_35b_a3b/traits.cpp:135`). A pass of 9+ rows keeps the hyper-connection residual in BF16 between combines; a pass of 8 or fewer keeps it in F32. With the trait off, UD-Q4_K_XL is split-invariant again, so this is the whole cause for Q4. On 9594b1cc, before #1754, Q4 was split-invariant.
2. **Q8_0 routed experts (#1679, then #1712).** `WmmaExperts()` admits Q8_0 gate/up only when `WidePrefill(n_tokens)` (`executor_layers.cpp:1814`), since #1712 through `RoutedPairQ8F16Kernel`; a prefill pass of 8 rows or fewer takes the separate `GatedExperts`/`Experts` projections. UD-Q8_K_XL was already split-sensitive on 9594b1cc and stays so with the BF16 residual off.

The comment above `prefill_phase` says "Keep prompt arithmetic independent of chunk width", and `MatrixRows`/`ExpertMatrixRows` already return true for every prefill pass. The server reaches the narrow routes through its own checkpoints. In the repeated chat requests above, the restore point was 6 tokens before the end of the prompt (I assume the boundary before the generation prompt), so a request that resumes there prefills 8 rows or fewer.

## Possible fixes

1. Take the wide routes for every prefill pass: `inline bool WidePrefill(std::uint32_t) { return prefill_phase; }`. I tested this one line: the probe gives 10/10 and 27/27 on both quants, and on the server all ten short continuations and all four repeated chat requests above match. I haven't measured the speed of short prefill passes with it, or run it on Flash-Next or through `ctest`.
2. If the narrow kernels matter for short passes, gate only the two routes that round differently on `prefill_phase`: `res16_pass` and the Q8_0 branch of `WmmaExperts()`, with `RouteHints()` building the 128-row tile map for those passes. Untested.

Either way, the probe above could become a regression test.

I've only tested Qwen4 35B-A3B (UD-Q4_K_XL and UD-Q8_K_XL) on gfx1151, with one session, AR and DFlash2. Flash-Next shares `WidePrefill` but has no BF16 residual and uses K-quant experts, so it may not be affected; I didn't check it. In five more continuation cases the server resumed past P (more tokens than the prime request's prompt); those replies differed from the uncached ones with and without the change, and I didn't look into them. The model revision was 85a51187; `models.lock.json` pins 400b9113, which differs only in the MTP head that these runs don't load.
