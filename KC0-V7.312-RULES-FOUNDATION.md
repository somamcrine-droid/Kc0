# KC0 V7.312 — Rules Foundation

**Date:** 2026-12-17  
**Scope:** First verified correctness increment from the approved V7.312–V8.737 plan. This is an engineering milestone label, not a claim that later milestones or the full roadmap are complete. The application remains identified by its existing KC0 version.

## Changes

- Added `lib/kc0/position.test.ts` with reference perft checks for the initial position at depth 4 (197,281 nodes) and Kiwipete at depth 3 (97,862 nodes).
- Added legal-move fixtures for double check, pinned pieces, castling through an attacked square, en-passant discovered check, and all quiet and capture promotion choices.
- Added copy and make/undo state-restoration checks across castling, en passant, promotion, and capture.
- Made `Position.setFen` reject a board missing either king before assigning parsed values, preserving the existing position, move stack, and repetition history when validation fails.

## Verification

- Baseline before edits: `pnpm test` — 8 files, 50 tests passed; `pnpm exec tsc --noEmit` passed; `pnpm build:worker` passed.
- After edits: `pnpm test` — 9 files, 56 tests passed; `pnpm exec tsc --noEmit` passed; `pnpm build` passed, including regenerated worker and Next.js production build.
- Browser smoke check: the KC0 home page rendered at `http://localhost:3000` with the chessboard and ready state visible.

## Not established

No search behavior or playing strength was changed or measured in this increment. Full FEN legality validation, repetition/TT identity, draw-claim semantics, worker lifecycle coverage, and the remaining roadmap milestones are still open work. No Elo or tournament-strength claim is made.
