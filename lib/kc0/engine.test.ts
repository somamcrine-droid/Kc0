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
