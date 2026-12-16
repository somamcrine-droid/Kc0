# KC0 V4.6 — Initial Engine Audit

**Audit date:** 2026-12-16  
**Scope:** Existing browser engine, search, rules, NNUE, evaluation, worker, and available benchmark/test infrastructure.  
**Status:** Diagnostic snapshot and first targeted correctness fix; not a V4.6 release validation.

## Executive summary

KC0 already has a custom 0x88 legal-move engine, iterative-deepening negamax/PVS, aspiration windows, TT, null-move pruning, LMR, SEE-based ordering/pruning, quiescence, hand-built classical evaluation, an experimental KC0-specific NNUE, MCTS, browser workers, and an independent Stockfish 19 WASM engine. This is a substantial functional foundation, but no current evidence establishes a V4.6 strength gain over V4.5, Stockfish, or Lc0. The profile depth/time ceilings and existing same-build arena smoke tests are product/runtime limits, not rating measurements.

The highest-priority verified search issue was the quiescence hard stop at ply 12: when the side to move was in check, the search returned static evaluation without searching any legal evasion. That can value an illegal position and miss a forced mate or tactical defense. Quiescence also did not check repetition or the fifty-move counter. The initial fix removes the in-check shortcut and checks draw status on entry; regression tests cover evasions beyond the old horizon and draw detection.

## Findings by area

### Search and pruning

- **Critical — quiescence horizon in check:** Before this change, `quiescence` returned `evaluate(pos)` at ply 12 even in check. This skipped compulsory legal evasions. Fixed in the current change; the quiet/non-check safety cap remains.
- **High — contextual TT scores:** TT keys cover board, side, castling, en-passant file, and halfmove counter, but not repetition history. Repetition is detected before TT lookup, yet parent scores influenced by repetition can still be stored and reused in a different history context. Add repetition-aware TT safeguards and targeted cycle tests before treating TT semantics as fully proven.
- **Medium — null-move draw context:** Null-move search flips side and clears en passant without recording a synthetic-history boundary. Repetition checks in descendants can therefore consult the pre-null history. Verify and correct this interaction before claiming draw-search correctness.
- **Medium — pruning validation:** LMR and null-move pruning are present and use legal move generation, but there is no broad tactical-suite comparison against pruning-disabled search. The null-move eligibility check only asks whether a rook or queen exists; zugzwang sensitivity should be tested explicitly.
- **Performance:** Move ordering allocates mapped arrays and sorts at every node; SEE copies the board and scans attackers; evaluation rebuilds piece/pawn structures on every call. TT is a JavaScript `Map` capped by bulk deletion. These are concrete optimization targets, but should be profiled on a fixed suite before rewriting.

### Move generation and rules

- Legal moves are produced by generating pseudo-legal moves, pushing each move, and checking king safety. Castling, en passant, promotion, and standard perft fixtures exist.
- Existing perft/self-tests cover the start position, Kiwipete, and a rook/pawn endgame at limited depths; this is useful but not enough to establish complete move-generation correctness.
- `Position.isDraw()` treats the fifty-move threshold as an automatic draw and uses a four-field FEN key for threefold. FIDE claim/automatic-draw distinctions and whether a non-capturable en-passant square should affect repetition identity need explicit specification and tests.

### Evaluation and neural model

- The built-in classical evaluator is a hand-tuned material/PST/pawn-structure/king-safety evaluator. It is not neural evaluation.
- KC0's `kc0-nnue` format is a custom 1536-feature, 24-hidden-unit floating-point network. It is not Stockfish NNUE-compatible; the official Stockfish network is consumed only by the separate Stockfish WASM runtime.
- Inference re-extracts features and allocates a `Float64Array` for every evaluation. No accumulator updates, batching, policy head, neural cache, confidence estimate, or incremental-vs-full parity suite are present.
- Training uses a random position-level split after importing a PGN, so adjacent positions from the same game can land in both train and validation sets. Labels are game outcomes repeated across plies, not engine evaluations. This can overstate generalization and should not be used to promote a strength claim. A game-level train/validation split and independently sourced labels are needed.

### Benchmark and evidence

- The worker benchmark currently covers three fixed positions plus perft. It is a performance sample, not an Elo/tournament harness.
- Existing V3 validation documentation reports two same-build KC0-vs-KC0 draws as plumbing checks and explicitly does not claim Elo. No controlled V4.5-vs-V4.6, Stockfish, or Lc0 multi-game benchmark is available in this audit.
- No curated tactical suite with persisted expected best moves/results or measured solve accuracy was found in the audited test coverage.

## Implemented in this audit pass

1. Search draw detection now runs at quiescence nodes.
2. Quiescence no longer statically evaluates a checked position at the old ply-12 cutoff; it searches legal evasions instead.
3. Added regression tests for a checked position beyond the former horizon, repetition draws, and fifty-move draws.

## Validation after the fix

- `pnpm exec vitest run lib/kc0/engine.test.ts` — passed, 7 tests.
- `pnpm test` — passed, 4 test files / 19 tests.
- `pnpm exec tsc --noEmit` — passed.
- Browser smoke flow at 440×956 — White played e2–e4; KC0 made the legal reply Nb8–c6 and returned to ready state. The edited QA recording and timeline report accompany this change.

## Remaining release blockers

- Resolve and test TT/repetition and null-move/repetition interactions.
- Add deeper standard perft and tactical regression coverage.
- Fix the NNUE dataset split at the game level; verify parameter changes and validation on held-out games.
- Build a reproducible, balanced, controlled match benchmark against the actual V4.5 build and external engines. Report sample sizes and uncertainty; do not label search depth or short smoke tests as Elo.
- Verify Stockfish WASM/network load and actual NNUE inference independently; do not conflate it with KC0's custom NNUE.

**Conclusion:** This report identifies concrete work and records one correctness fix, but it does not certify a measurable playing-strength increase or satisfy the V4.6 release requirements.
