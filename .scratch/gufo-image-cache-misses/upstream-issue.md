# Upstream issue for gufo-org/gufo

Status: filed December 7 as https://github.com/gufo-org/gufo/issues/1725. The exact snippet below, built on a clean upstream `main` 9594b1cc (CPU `component_text_cache_test`), gave 5 → 0 and 6 → 0 reuse with the image, with the no-image controls passing; it adds no compiler warnings. Both cases also reproduce on our LoRA stack tip 039cbb83. Checked for duplicates first: none open or closed; #1539 (closed by #1610) is the nearest.

---

**Title:** cache: two image-identity reuse misses left after #1610 (prefill stopped before an image; branch before a later image)

## Summary

After #1610 the live frontier carries one input identity, taken at its end. Two cases still lose reuse that the same conversation without the image keeps. Neither changes output; each re-prefills the shared prefix.

1. **Prefill stopped before an image.** A frontier committed partway through prefill, before the request's first image, carries the identity of that image anyway. A text-only follow-up with the same prefix then reuses 0 tokens instead of 5.
2. **Branch before a later image.** When the prompt ends inside a live frontier, `AlignToLiveFrontier` shortens the frontier but still compares the prompt's inputs with the frontier's end identity. A later image makes that comparison fail, so a #1154 re-tokenized prompt that stops before the image reuses 0 tokens instead of 6, even though a checkpoint with the right inputs sits at the shortened length.

## Repro

Both on `main` 9594b1cc, CPU preset, as additions to `RetokenizedAnswerMovesLaterImages` in `tests/serving/text/component_text_cache_test.cpp` (they use its `runner`, `State`, `Context` and `MovableImages`). Each loop runs once without the image as a control and once with it.

```cpp
  // 1. Prefill stops at 5, before the image at 6; a text-only follow-up.
  for (const bool image : {false, true}) {
    ComponentTextCache cache(runner, 1, 0, {}, false, 0, false);
    const Tokens prefix{1, 2, 20, 21, 50};
    Tokens full = prefix;
    full.insert(full.end(), {6, 60, 60, 7});
    auto lease = cache.Acquire(full, {}, image ? MovableImages::Make({{6, 2, 9}}) : nullptr, true, 0, true);
    auto& state = dynamic_cast<State&>(lease->state());
    lease->PreparePrefill(prefix.size());
    runner->adapter->Append(state.slot, prefix, prefix);
    (void)lease->Commit({}, {}, prefix);
    Tokens follow = prefix;
    follow.push_back(8);
    auto resumed = cache.Acquire(follow, {}, nullptr, true, 0, true);
    assert(resumed->cached_tokens() == prefix.size());  // fails with the image: 0
    resumed->Invalidate();
  }
  // 2. A frontier with a retry checkpoint at 6 and an image at 6; a
  // re-tokenized prompt (22 for 20 21) that stops where the image turn began.
  for (const bool image : {false, true}) {
    ComponentTextCache cache(runner, 1, 1 << 22, {});
    const Tokens split{1, 2, 20, 21, 50, 6}, rest{60, 60, 7};
    Tokens extended = split;
    extended.insert(extended.end(), rest.begin(), rest.end());
    auto lease = cache.Acquire(extended, {}, image ? MovableImages::Make({{6, 2, 9}}) : nullptr, true, 0, true);
    auto& state = dynamic_cast<State&>(lease->state());
    lease->PreparePrefill(split.size());
    runner->adapter->Append(state.slot, split, split);
    assert(lease->TryReserveSnapshot(lease->CaptureBytes(), split.size(), false, SnapshotPurpose::kRetry, split));
    assert(lease->PublishSnapshot(split, lease->Capture(), false));
    lease->PreparePrefill(extended.size());
    runner->adapter->Append(state.slot, rest, rest);
    runner->adapter->Append(state.slot, Tokens{8}, Tokens{8});
    extended.push_back(8);
    (void)lease->Commit({}, {}, extended);
    assert(cache.CachedPrefixTokens(split, nullptr) == split.size());  // holds in both
    Tokens retry{1, 2, 22, 50, 6};
    Context context;
    std::size_t stable = 0;
    assert(cache.AlignToLiveFrontier(retry, context, stable, 4096, true));  // fails with the image
    auto resumed = cache.Acquire(retry, {}, context, true, 0, true);
    assert(resumed->cached_tokens() == split.size());  // 0 with the image
    resumed->Invalidate();
  }
```

Observed: case 1 reuses 5 tokens without the image and 0 with it. In case 2, without the image the prompt aligns to `1 2 20 21 50 6` and reuses 6 tokens; with it, `AlignToLiveFrontier` returns false and reuse is 0.

## Cause, as far as I can read it

1. `Lease::Commit` sets `live_input = At(impl_->input, impl_->prompt.size())` (`src/serving/text/component_text_cache.cpp:4026`), the request's whole prompt, even when the committed frontier `live` is shorter, as after a cancel with partial prefill retention (`text_model_runner.cpp`, `Cancel`). The 5-token frontier is then indexed under the identity of an image at 6 it never ran.
2. In `AlignToLiveFrontier`'s `consider`, an `inside` frontier is cut to `end->frontier` (line 3412), but line 3460 still compares `inputs.At(frontier.size())` with `frontier_input`, the identity at the uncut end. The `inside` branch's `PrefixQuery` right after it (lines 3462-3466) already checks the inputs through the cut length against an indexed checkpoint.

## Possible fixes

1. Take the identity at the committed length: `At(impl_->input, std::min(live.size(), impl_->prompt.size()))`.
2. For an `inside` frontier, skip the end-identity comparison and rely on the `PrefixQuery` check, which compares the inputs at the length actually reused.

I've only tested the shapes above: the follow-up in case 1 is text-only, and the prompt in case 2 ends exactly where the image turn began.
