import { describe, expect, it } from "vitest"
import { Position, SearchEngine, moveUci } from "./engine"

const fixtures = [
  { name: "start-depth-4", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", depth: 4 },
  { name: "start-depth-5", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", depth: 5 },
  { name: "start-depth-7", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", depth: 7 },
  { name: "middlegame-depth-3", fen: "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 8", depth: 3 },
  { name: "tactical-depth-3", fen: "r3k2r/p1ppqpb1/bn2pnp1/2pP4/1p2P3/2N2N2/PPQBBPPP/R3K2R w KQkq - 0 1", depth: 3 },
]

describe("KC0 fixed-depth search benchmark", () => {
  it("records deterministic node counts, scores, and legal principal variations", () => {
    const results = fixtures.map(({ name, fen, depth }) => {
      const result = new SearchEngine().search(new Position(fen), depth)
      expect(result.stats?.depth).toBe(depth)
      expect(result.move).not.toBeNull()

      const replay = new Position(fen)
      for (const move of result.line) {
        const legalMove = replay.legalMoves().find((candidate) => moveUci(candidate) === moveUci(move))
        expect(legalMove).toBeDefined()
        replay.push(legalMove!)
      }

      return {
        name,
        depth,
        nodes: result.nodes,
        scoreCp: result.score,
        bestMove: moveUci(result.move!),
        aspirationResearches: result.stats?.aspirationResearches ?? 0,
        lmrReductions: result.stats?.lmrReductions ?? 0,
        ttHits: result.stats?.ttHits ?? 0,
        ttEvictions: result.stats?.ttEvictions ?? 0,
        nullMovePrunes: result.stats?.nullMovePrunes ?? 0,
        nullMoveVerifications: result.stats?.nullMoveVerifications ?? 0,
      }
    })

    console.log("[KC0 search benchmark]", JSON.stringify(results))
    expect(results).toHaveLength(fixtures.length)
    expect(results[0].aspirationResearches).toBeGreaterThan(0)
    expect(results[0].lmrReductions).toBeGreaterThan(0)
    expect(results[2].nullMovePrunes).toBeGreaterThan(0)
    expect(results[2].nullMoveVerifications).toBeGreaterThan(0)
  })
})
