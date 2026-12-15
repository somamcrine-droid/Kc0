# KC0 V3 validation report

**Validation date:** 2026-12-15

**Build state:** Local preview implementation; not a production release

**Browser setup:** Chromium in the Vercel Sandbox, Next.js development server, 422 × 549 light-mode viewport

## Implemented

- Added versioned browser-local records for games, mistakes, models, matches, and preferences, plus JSON archive import/export.
- Added reference-backed mistake review. Positions without a completed Stockfish review remain pending; KC0-only evaluations are not presented as ground truth.
- Added separate stable and experimental model lifecycle controls, candidate line analysis, eight engine presets, theme/audio settings, and record-derived achievements.
- Added a legal-move-checked arena, append-only challenge ledger, balanced color/opening rotation, per-ply match logs, and PGN/final-FEN exports.
- Added baseline response headers and restored browser zoom by removing the restrictive maximum viewport scale.

## Automated checks

- `pnpm test` — **passed:** 3 test files, 9 tests. Coverage includes challenge-ledger streak rules, learning/model lifecycle, legal UCI move parsing for castling/en passant/promotion, PV parsing, and UCI score/metric parsing.
- KC0 in-app self-tests — **passed:** 14 checks, including three perft positions, mate/draw handling, legal fallback moves, profile caps, and a PGN round trip.
- `pnpm exec tsc --noEmit` — **passed**.
- `pnpm build` — **passed:** optimized Next.js production build; `/` prerendered.

## Browser and arena checks

- Switched to Minimal White and confirmed the palette token updated.
- Played `e2–e4`; KC0 replied `…Nc6` and returned the turn to White.
- Candidate analysis returned six legal candidate lines with scores and node counts.
- Loaded a checkmate FEN, confirmed the terminal result, and confirmed its saved-game entry remained after reload.
- Ran two same-build KC0-vs-KC0 games at depth 3 and 100 ms per move with balanced openings. Both reached legal terminal results and were recorded as draws: Queen's pawn, 101 plies; Open game, 60 plies. Match records and associated game records remained available after reload.
- Confirmed the Stockfish challenge remains disabled when no compatible network is loaded.

## Limits and interpretation

- No compatible `.nnue` network was available in the checkout or loaded in the browser. Stockfish-vs-KC0 matches, Stockfish-backed mistake reviews, and the five-win Stockfish challenge were therefore **not run**. The UI correctly gates those operations instead of substituting simulated results.
- The two same-build draws are arena plumbing checks only. They do not measure playing strength, Elo, or performance against Stockfish.
- The browser automation console reported a hydration warning for its injected `data-__ab-ci` attributes; no uncaught application exception was observed.
