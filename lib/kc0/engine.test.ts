import { describe, expect, it } from "vitest"
import { Position, SearchEngine, moveUci, runSelfTests, staticExchangeScore } from "./engine"

describe("KC0 V4.1 search", () => {
  it("recognizes a winning exchange instead of sorting only by MVV-LVA", () => {
    const position = new Position("4k3/8/2p5/3r4/4P3/8/8/4K3 w - - 0 1")
    const capture = position.legalMoves().find((move) => moveUci(move) === "e4d5")

    expect(capture).toBeDefined()
    expect(staticExchangeScore(position, capture!)).toBe(400)
  })

  it("scores a defended pawn capture as a losing exchange", () => {
    const position = new Position("3qk3/8/8/3p4/3R4/8/8/4K3 w - - 0 1")
    const capture = position.legalMoves().find((move) => moveUci(move) === "d4d5")

    expect(capture).toBeDefined()
    expect(staticExchangeScore(position, capture!)).toBe(-400)
  })

  it("includes quiet promotions in tactical search candidates", () => {
    const position = new Position("7k/1P6/8/8/8/8/8/7K w - - 0 1")
    const promotions = position.legalMoves(true).filter((move) => moveUci(move).startsWith("b7b8"))

    expect(promotions.map((move) => move.promotion).sort()).toEqual(["b", "n", "q", "r"])
  })

  it("searches legal check evasions beyond the quiet quiescence horizon", () => {
    const position = new Position("4k3/8/8/8/8/8/4r3/4K3 w - - 0 1")
    const engine = new SearchEngine()
    const quiescence = (engine as unknown as { quiescence: (pos: Position, alpha: number, beta: number, ply: number) => number }).quiescence

    expect(position.inCheck()).toBe(true)
    expect(position.legalMoves().length).toBeGreaterThan(0)
    expect(quiescence.call(engine, position, -SearchEngine.INF, SearchEngine.INF, 12)).not.toBe(engine.evaluate(position))
  })

  it("recognizes repetition and fifty-move draws in quiescence", () => {
    const repeated = new Position("4k3/8/8/8/8/8/4r3/4K3 w - - 0 1")
    const current = repeated.fen().split(" ").slice(0, 4).join(" ")
    repeated.positionHistory = [current, current, current]
    const engine = new SearchEngine()
    const quiescence = (engine as unknown as { quiescence: (pos: Position, alpha: number, beta: number, ply: number) => number }).quiescence

    expect(quiescence.call(engine, repeated, -SearchEngine.INF, SearchEngine.INF, 0)).toBe(0)
    const fiftyMove = new Position("4k3/8/8/8/8/8/4r3/4K3 w - - 100 1")
    expect(quiescence.call(engine, fiftyMove, -SearchEngine.INF, SearchEngine.INF, 0)).toBe(0)
  })

  it("returns mate and stalemate scores at terminal roots", () => {
    const checkmate = new SearchEngine().search(new Position("7k/6Q1/5K2/8/8/8/8/8 b - - 0 1"), 4)
    expect(checkmate.move).toBeNull()
    expect(checkmate.score).toBe(-SearchEngine.MATE)
    expect(checkmate.nodes).toBe(0)

    const stalemate = new SearchEngine().search(new Position("7k/5Q2/5K2/8/8/8/8/8 b - - 0 1"), 4)
    expect(stalemate.move).toBeNull()
    expect(stalemate.score).toBe(0)
    expect(stalemate.nodes).toBe(0)
  })

  it("reports completed depth and measured search diagnostics", () => {
    const result = new SearchEngine().search(new Position(), 3, 10_000)

    expect(result.move).not.toBeNull()
    expect(result.stats?.depth).toBe(3)
    expect(result.stats?.seldepth).toBeGreaterThanOrEqual(3)
    expect(result.stats?.ms).toBeGreaterThan(0)
    expect(result.stats?.nps).toBeGreaterThan(0)
    expect(result.stats?.hashEntries).toBeGreaterThan(0)
  })

  it("passes the preserved legal/search self-test suite", () => {
    expect(runSelfTests().filter((test) => !test.ok)).toEqual([])
  })
})
