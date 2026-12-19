# 06: Strixite with ngkzngkz's abliterated weights

**Status:** wontfix

Strixite was removed on 2026-12-19 before this trial ran. The inspection below compared orcarouter’s abliteration converted with Strixite v0.2.4 to the stock files.

Source: [ngkzngkz/Qwen3.8-Flash-Next-Uncensored-strixw](https://huggingface.co/ngkzngkz/Qwen3.8-Flash-Next-Uncensored-strixw) at revision `b4b5a89317192fba5f09338e1ce954659e1aba6e`.

| File | Bytes | SHA-256 |
|---|---|---|
| `converted/Qwen3.8-Flash-Next.U-gdn_in-g128/weights.strixw` | 70,714,568,704 | `80622a7fa3b7bea816ff10ca9878a8d01f7ccaa8b3a4f8dbfc095dca77420893` |
| `converted/Qwen3.8-Flash-Next.U-gdn_in-g128/vision.strixw` | 898,331,648 | `585b32776286110b13037d8025ab72bad8aff0268531b2d85192a0fae70947e2` |
| `Qwen3.8-Flash-Next/tokenizer.json` | 12,809,320 | `0997f410c57a1f4e53b09e4be8f4a172d90edd9564368fb0847030937229b9f3` |
| `Qwen3.8-Flash-Next/config.json`, `generation_config.json`, `preprocessor_config.json`, `LICENSE` | 4,745; 202; 390; 3,235 | unverified |
| `converted/Qwen3.8-Flash-Next.ngram-q8/ngram.table` | 51,840,252,928 | `3ece8dcf599965c20080462c764381dc26068a8aef5222e695b6232bb1f80fc8` |

What is known: the weights file declares strixw format version 4 and Strixite 0.7.0 reads versions 1 to 4, so the format gate should pass. The n-gram table differs from the former `wemoh` table by SHA-256, but the headers differ only in the converter commit and six of seven sampled 1 MiB ranges are byte-identical; only the last range, at the end of the file, differs. The abliteration does not touch the table. Whether Strixite ties a table to its weights file is unknown.

## Comments

- November 15: ticket 01 also supplied shared CLI/dashboard weight profiles and alternative download manifests at the user's request.
