# KC0 V6 — Phase 1: Verified Null-Move Cutoffs

**Date:** 2026-12-17  
**Scope:** Add a verification search before accepting deep null-move-pruning cutoffs, expose the new counter in the analysis and Neural Lab diagnostics, and extend the fixed-depth benchmark assertion.

## Implemented

- At search depths 6 and above, a null-move fail-high is now re-searched from the unchanged real position at reduced depth, with null-move pruning disabled for that verification search. The cutoff is accepted only if the verification also reaches beta; otherwise ordinary move search continues.
- Added `nullMoveVerifications` to `SearchStats`, reset and reported for each search, and displayed verification-search count alongside total accepted null-move cutoffs in Search and Neural Lab.
- Extended the deterministic benchmark to require that its depth-7 start-position fixture actually exercises the verification path.

This is a pruning-safety measure, not a neural-network, training, Elo, or general playing-strength claim.

## Validation and measured change

- `pnpm test` — passed: 6 test files, 43 tests, including a depth-7 verification-search test that checks root-position restoration and best-move legality.
- `pnpm exec tsc --noEmit` — passed.
- Fixed-depth benchmark, same local runner before/after this change:

| Fixture | Before: nodes / score / best move | After: nodes / score / best move | Observed |
|---|---|---|---|
| Start, depth 4 | 4,284 / 0 cp / b1c3 | 4,284 / 0 cp / b1c3 | unchanged |
| Start, depth 5 | 6,091 / +20 cp / b1c3 | 6,091 / +20 cp / b1c3 | unchanged |
| Start, depth 7 | 36,824 / +20 cp / g1f3 | 36,891 / +20 cp / g1f3 | +67 nodes (+0.18%); one verification |
| Middlegame, depth 3 | 2,077 / +12 cp / c1e3 | 2,077 / +12 cp / c1e3 | unchanged |
| Tactical, depth 3 | 1,557 / −24 cp / e2a6 | 1,557 / −24 cp / e2a6 | unchanged |

Node counts are deterministic for these fixed-depth fixtures. Runtime is not used as a performance comparison because host load varies. This small suite is a regression/sanity check only; it does not establish that playing strength improved.

## Tournament and strength claims

- No tournament was run in this phase; there are no new win/draw/loss results or confidence intervals.
- No Elo estimate or playing-strength improvement is claimed.

## Remaining V6 work

This phase does not complete the requested V6 scope. In particular, neural policy inference and a reproducible model-training/promotion pipeline, broader tactical/endgame validation, statistically meaningful color-balanced tournaments against identified engine versions, and performance profiling remain unverified or incomplete. Existing browser-local NNUE experiments, arena, Stockfish/Mittens support, persistence, positional evaluation, and search features remain separate capabilities and are not evidence of those missing results.
