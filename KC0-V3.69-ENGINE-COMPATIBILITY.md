# KC0 V3.69 Engine Compatibility Report

**Checked:** 2026-12-15  
**Scope:** First Stockfish integration phase; browser-hosted KC0

## Summary

KC0 includes a genuine Stockfish 19 WebAssembly build from `@lichess-org/stockfish-web` 0.6.1 (source commit `f62acc0cea4da9635fcb27534c0a9cfac98862ff`; upstream Stockfish source based on `edb0d9db`). Its existing UCI worker validates engine moves against KC0's legal move generator and records legal arena games and PGNs. This phase adds detection of the UCI-reported engine identity, author and supported options, and applies conservative `Threads=1` and `Hash=16` limits only when the engine advertises those options.

The bundled WASM build does **not** include a default `.nnue` file. It requires a compatible network selected by the user. Network files are checked for basic format and a 64 MB size limit, loaded in memory, and fingerprinted with SHA-256 for match provenance. A successful `uciok`/`readyok` handshake is required before Stockfish is marked ready.

## Compatibility matrix

| Engine | Status | Notes |
|---|---|---|
| Stockfish 19 WASM | Bundled; network required | Real UCI runtime. Can play KC0/Stockfish matches after a compatible `.nnue` is loaded. Browser-only; no native executable import. |
| Stockfish native | Not integrated | Requires a trusted local runner or controlled server worker. |
| Lc0 | Not integrated | Requires an executable, compatible network weights, and a supported CPU/GPU backend. |
| Berserk | Not integrated | Native UCI engine; release and license must be checked before runner integration. |
| Ethereal | Not integrated | Native UCI engine; release and license must be checked before runner integration. |
| RubiChess | Not integrated | Native UCI engine; release and license must be checked before runner integration. |
| Koivisto | Not integrated | Native UCI engine; release and license must be checked before runner integration. |
| Community Mittens | Not integrated | The community Rust project is distinct from Chess.com's Mittens. |
| Torch | Excluded | No authorized standalone integration is available in this implementation. No browser assets are scraped or bundled. |

## Security and runtime boundary

The deployed browser app does not and cannot launch arbitrary user-selected native executables. No executable paths are guessed, imported binaries are not marked installed, and no engine results are simulated. Adding native engines requires a separately designed trusted local runner with explicit user consent, process/resource limits, authenticated local communication, and per-engine provenance. It must not expose arbitrary process launch to an untrusted public browser session.

## Verification

- Automated test suite: **11 tests passed** across UCI parsing, legal PV/castling/en-passant/promotion validation, arena logic, and learning utilities.
- TypeScript check (`pnpm exec tsc --noEmit`): **passed**.
- Browser preview at 422×549: **passed**; the compatibility panel rendered and a clean browser session reported no app runtime errors.
- Complete real Stockfish UCI game: **not run in this workspace**. No `.nnue` network file was present in the project, so the engine cannot pass its network-load handshake here. A real compatible network is required; this report does not claim a completed game.
- Additional native engines: **not run or claimed compatible**.

## License and source

The bundled Stockfish WebAssembly component is AGPL-3.0-or-later. The project includes its license and corresponding source reference in `public/stockfish/NOTICE.txt`. This report does not grant rights to redistribute third-party executables or network weights.
