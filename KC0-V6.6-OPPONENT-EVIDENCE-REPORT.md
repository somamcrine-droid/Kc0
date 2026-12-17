# KC0 V6.6 — Opponent Evidence Slice

**Date:** 2026-12-17  
**Scope:** Add a saved-game-derived opponent summary with an explicit evidence threshold. This is a limited V6.6 implementation slice, not completion of the V6.6/V6.7–V6.91 specification.

## Implemented

- `lib/kc0/opponent-model.ts` builds a profile from locally persisted `GameRecord` entries that exactly match the entered White/Black player name (case-insensitive).
- The profile is withheld until five saved games match. Below that threshold, observed tendency fields remain unavailable.
- At/above the threshold, it reports the saved-game W/D/L record and literal recorded frequencies for captures, checking moves, castling, and the player's first move. Illegal move tails are excluded from move evidence.
- `components/kc0/opponent-profile.tsx` exposes the analysis beside existing game review, refreshes when the game history changes, and explains that the measurements are descriptive only. It does not characterize an opponent as aggressive, defensive, tactical, or weak, and it does not influence engine decisions.
- Added tests for minimum evidence, exact player matching, measured move frequencies, and illegal move handling.

## Architecture reused

This reuses the existing `Position` legal-move implementation, persisted browser-local IndexedDB game records, and the current KC0 analysis interface. No cloud service or new dependency was introduced.

## Validation

- `pnpm test` — passed: 8 test files, 50 tests.
- `pnpm exec tsc --noEmit` — passed.
- Existing fixed-depth search fixture output: start depth 4: 4,288 nodes, 0 cp, `b1c3`; start depth 5: 6,095 nodes, +20 cp, `b1c3`; start depth 7: 36,916 nodes, +20 cp, `g1f3`; middlegame depth 3: 2,077 nodes, +12 cp, `c1e3`; tactical depth 3: 1,557 nodes, −24 cp, `e2a6`.
- Browser flow verified the opponent name field and the empty-history threshold response. A short QA video and timed report were captured.

## Not established / remaining scope

- This slice does not adapt search, train a model, or predict opponent mistakes. No evidence supports a playing-strength or Elo claim.
- The existing NNUE is a small KC0-specific network, not an integrated LC0 network or pretrained policy/value architecture. No GPU/batched inference benchmark is claimed.
- No genuine self-play reinforcement-learning and validated model promotion pipeline, new prophylactic planning/search allocation, tablebase verification, or new controlled tournament/SPRT was implemented here.
- Existing engine and arena systems remain available, but this change did not run Stockfish/LC0 tournaments or produce new PGNs, Elo estimates, or confidence intervals.
- Further work is required to fulfill the full V6.6 and V6.7–V6.91 requests; this report records only this verifiable increment.
