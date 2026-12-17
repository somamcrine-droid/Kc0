# KC0 V6.3 — Bounded Transposition-Table Eviction

**Date:** 2026-12-17  
**Scope:** Remove the 50,000-entry cleanup burst from the JavaScript transposition table, make capacity configurable for regression coverage, and expose actual eviction counts.

## Implemented

- Preserved the default transposition-table cap of 500,000 entries.
- Replaced one-time deletion of 50,000 oldest entries with a single oldest-entry eviction when a new key is inserted at capacity. This avoids a large synchronous cleanup loop in one search node and maintains the existing insertion-order/recency policy.
- Added a configurable per-engine `maxTtEntries` value and an observed `ttEvictions` search counter.
- Added the counter to Search and Neural Lab diagnostics.
- Added a constrained-capacity regression test that forces repeated eviction, checks the cap is respected, and verifies the returned best move is legal.

## Fixed-depth benchmark

The default fixtures never reached the configured cap, so the implementation takes the non-eviction path on these positions. Before and after node counts, scores, and best moves were identical:

| Fixture | Nodes | Score | Best move | TT evictions |
|---|---:|---:|---|---:|
| Start, depth 4 | 4,284 | 0 cp | b1c3 | 0 |
| Start, depth 5 | 6,091 | +20 cp | b1c3 | 0 |
| Start, depth 7 | 36,891 | +20 cp | g1f3 | 0 |
| Middlegame, depth 3 | 2,077 | +12 cp | c1e3 | 0 |
| Tactical, depth 3 | 1,557 | −24 cp | e2a6 | 0 |

This demonstrates no default-fixture search-result regression, not a speedup. Wall-clock throughput was not compared because the eviction condition is intentionally not triggered by these fixtures and host timing is noisy. The low-cap test verifies bounded eviction behavior, but does not establish a throughput or playing-strength improvement.

## Validation

- `pnpm test` — passed, 6 files / 44 tests.
- `pnpm exec tsc --noEmit` — passed.
- The fixed-depth harness replayed all returned PVs as legal moves and retained the same deterministic nodes, scores, and best moves as the pre-change baseline.

## Not established / remaining V6.3 scope

No tournament, tactical accuracy study, perft extension, mobile profiling, neural policy model, GPU inference, multithreaded search, or Elo estimate was run. This phase addresses a specific transposition-table cleanup pause; it does not achieve or claim a 100× improvement, deeper effective search, or stronger play. The current TT remains a JavaScript `Map`, and memory-per-entry has not been profiled.
