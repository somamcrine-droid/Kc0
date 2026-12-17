# KC0 V6.4 — Principal-Variation Integrity

**Date:** 2026-12-17  
**Scope:** Restrict transposition-table cutoffs to null-window search nodes so principal-variation nodes are searched to produce a usable continuation instead of returning a single cached move.

## Implemented

- TT entries continue to guide move ordering at all nodes, but score cutoffs are now accepted only when the alpha-beta window is null-width (`alpha === beta - 1`).
- Added a regression test that plants an invalid hash move in an exact TT entry, searches a full-window PV node, and verifies the returned continuation begins with a legal move rather than ending at the TT hit.

## Validation and fixed-depth measurements

- `pnpm test` — passed: 6 test files, 44 tests.
- `pnpm exec tsc --noEmit` — passed.
- `git diff --check` — passed.
- Browser smoke check at `http://localhost:3000/` — KC0 page rendered, engine status and chessboard were present.
- Fixed-depth fixture results compared with the V6.3 TT-capacity report:

| Fixture | V6.3 nodes / score / best move | V6.4 nodes / score / best move |
|---|---|---|
| Start, depth 4 | 4,284 / 0 cp / b1c3 | 4,288 / 0 cp / b1c3 |
| Start, depth 5 | 6,091 / +20 cp / b1c3 | 6,095 / +20 cp / b1c3 |
| Start, depth 7 | 36,891 / +20 cp / g1f3 | 36,916 / +20 cp / g1f3 |
| Middlegame, depth 3 | 2,077 / +12 cp / c1e3 | 2,077 / +12 cp / c1e3 |
| Tactical, depth 3 | 1,557 / −24 cp / e2a6 | 1,557 / −24 cp / e2a6 |

Scores and root moves are unchanged on these fixtures; a small number of extra nodes are searched because PV nodes no longer use TT score shortcuts. Node counts are deterministic for these fixtures. Wall-clock speed and tournament playing strength were not measured, and no improvement in either is claimed.

## Not established / remaining V6.4 scope

This focused fix does not complete the requested engine-strength program. No new policy network, neural inference/training pipeline, calibrated evaluation, Syzygy integration, tactical/endgame suite, automated tournament, SPRT, Elo estimate, or self-optimization pipeline was built or validated in this phase. The existing NNUE and Rust/WASM engine capabilities remain independent of this change. No claim is made that KC0 is stronger than Stockfish or LC0.
