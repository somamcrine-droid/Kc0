# KC0 V5.0 — Phase 2 Search Strength Evolution

**Date:** 2026-12-16  
**Baseline:** `df10f4d` (`v0/kc0-v41-search`, pre-phase search implementation)  
**Scope:** Search correctness, ordering/pruning behavior, TT safety, reproducible fixed-depth benchmarks, and a short fixed-time head-to-head sample.

## Executive summary

This phase hardens search behavior and adds repeatable search measurements. It does **not** establish an Elo or playing-strength gain. The fixed-depth suite produced the same best moves and scores on all five positions; the deeper start-position case searched 38,013 nodes after the change versus 32,806 at baseline (+15.9%), so the current evidence is a correctness/diagnostics improvement with a node-cost regression at depth 7—not proof of stronger play. A four-game, 40 ms/move baseline-vs-phase-two sample finished all draws (2–2 points). That sample is far too small to support a rating claim.

## Implemented

- **Abort safety:** Search checks the explicit stop flag at every node while retaining amortized clock checks. A mid-iteration interruption unwinds pushed positions and returns the last fully completed iteration/fallback.
- **TT principal variation safety:** Exact TT cutoffs only return a hash move if it matches a currently generated legal move. An invalid/corrupt hash move no longer leaks into the PV.
- **Null-move/repetition isolation:** Repetition checks now accept a history boundary. Null-move subtrees ignore positions from before the synthetic null move, do not nest further null moves, and do not probe/store path-dependent TT scores. Fifty-move and insufficient-material checks remain active. Null-move pruning cutoffs are exposed in `SearchStats`.
- **History-sensitive LMR:** Quiet-move reductions are adjusted by the existing main and continuation history scores: promising quiets are reduced less and poor-history quiets more, while keeping reductions bounded and preserving full-depth re-search when required.
- **TT replacement/retention:** Replacement now favors equal-or-deeper entries and lets a near-equal-depth exact entry replace a non-exact bound. Probe hits refresh Map insertion order, so capacity cleanup discards colder entries first rather than deleting an arbitrary old insertion sequence.
- **Regression coverage:** Added fail-high/fail-low window checks, positive/negative mate-score normalization, invalid hash-move PV validation, null-history boundary tests, interrupted-search restoration/fallback tests, history-sensitive LMR coverage, and a mate-in-one fixture.
- **Benchmark harness:** `lib/kc0/search-benchmark.test.ts` holds fixed FEN/depth fixtures, verifies PV legality by replay, and prints deterministic nodes, scores, best moves, aspiration re-searches, LMR reductions, TT hits, and null-move cutoffs.

## Search audit and correctness checks

- **Alpha-beta bounds:** Full-window score is used as the reference; fail-low and fail-high narrow windows return bounds on the expected side of that score.
- **Aspiration:** The start-position depth-4 and depth-7 cases each required 2 aspiration re-searches. Benchmark assertions verify the re-search path is exercised.
- **PV consistency:** Benchmark replays each returned PV move against legal moves from the corresponding position. Invalid exact-TT hash moves produce no invalid PV step.
- **Interrupted searches:** A stop between iterations preserves the completed depth; an injected stop within recursion returns the previous completed result and restores the input FEN.
- **Mate normalization:** Positive and negative mate scores round-trip at the same ply and shift correctly when loaded at a different ply.
- **Quiescence and pruning:** Existing tests cover checked-node evasions beyond the old horizon, repetition/fifty-move draws, SEE capture outcomes, and quiet promotions. The fixed-depth depth-7 benchmark observes 130 null-move cutoffs after the change.
- **TT bounds/collisions:** Bound behavior is covered through fail-window tests, and malformed hash-move use is simulated. A forced Zobrist key collision was not synthesized; the table still uses a finite hash key and the browser Map representation.

## Fixed-depth comparison

Same FEN suite, depth-only searches, baseline from a detached checkout of `df10f4d`; node counts are deterministic in this runner. Runtime milliseconds are intentionally omitted because they vary with host load.

| Position | Depth | Baseline nodes / score / move | Phase 2 nodes / score / move | Notes |
|---|---:|---|---|---|
| Start position | 4 | 4,523 / 0 cp / b1c3 | 4,523 / 0 cp / b1c3 | 2 aspiration re-searches each |
| Start position | 5 | 5,802 / +18 cp / b1c3 | 5,802 / +18 cp / b1c3 | 2 aspiration re-searches each |
| Start position | 7 | 32,806 / +18 cp / b1c3 | 38,013 / +18 cp / b1c3 | +5,207 nodes (+15.9%); LMR reductions 721 → 754 |
| Middlegame fixture | 3 | 2,131 / +17 cp / c1e3 | 2,131 / +17 cp / c1e3 | No measured difference |
| Tactical fixture | 3 | 2,166 / −89 cp / e2a6 | 2,166 / −89 cp / e2a6 | No measured difference |

TT hit counts stayed close (e.g. 2,023 → 2,070 at start depth 7). The fixed-depth sample shows no changed move or score; adaptive LMR can increase explored nodes on this fixture. The reduced search density may be a tradeoff worth evaluating at longer time controls, but current results do not establish that it is beneficial.

## Fixed-time match sample

Four games, baseline and phase two alternating colors, 40 ms per move, capped at 60 plies per game: **4 draws; baseline 2 points, phase two 2 points**. This is a plumbing/sanity sample only, not a tournament or rating estimate. No external engine match was run.

## Validation

- `pnpm test` — passed, 5 test files / 31 tests.
- `pnpm exec tsc --noEmit` — passed after the null-pruning diagnostics addition.
- Fixed-depth benchmark — passed with all PVs legal and aspiration/LMR/null-prune instrumentation exercised.
- Fixed-time baseline match — 4 games completed at 40 ms per move, capped at 60 plies; all drawn.
- Mobile browser smoke — passed at 440×808: e2-e4 accepted, KC0 replied Nc6, and the board returned to ready state. A short QA video and timeline report are attached.

## Deliberate limitations / next evidence needed

- No Elo claim: obtain a substantially larger, randomized/color-balanced match set with confidence intervals against the exact baseline and at multiple time controls.
- The tactical coverage here is a small local fixture set, not a curated tactical suite with externally validated expected scores.
- TT remains a JavaScript `Map` with the existing 500,000-entry cap; no heap profile or typed-array TT migration was attempted. LRU behavior improves retention policy but does not establish lower memory consumption.
- Capture ordering already uses SEE with MVV-LVA tie information; it was preserved rather than broadly rewritten without evidence.
- Null-move zugzwang behavior still needs a broader paired tactical/endgame suite against pruning-disabled search.
- Collision handling was tested through invalid hash-move injection, not an artificially forced same-key hash collision.
