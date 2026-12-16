import { describe, expect, it } from "vitest"
import { Position, SearchEngine } from "./engine"
import { analyzePosition } from "./positional"

describe("context-aware positional evaluation", () => {
  it("returns a color-reversed positional score for color-swapped positions", () => {
    const white = new Position("4k3/8/8/3p4/4P3/2N5/8/4K3 w - - 0 1")
    const black = new Position("4k3/8/2n5/4p3/3P4/8/8/4K3 b - - 0 1")
    const whiteScore = analyzePosition(white).score
    const blackScore = analyzePosition(black).score

    expect(Math.abs(whiteScore + blackScore)).toBeLessThanOrEqual(1)
  })

  it("identifies pawn-supported outposts contextually", () => {
    const position = new Position("4k3/8/8/3N4/2P5/8/8/4K3 w - - 0 1")
    const analysis = analyzePosition(position)

    expect(analysis.white.outposts).toContain("d5")
    expect(analysis.white.plans.some((plan) => plan.includes("outpost"))).toBe(true)
  })

  it("makes positional features part of the search evaluation", () => {
    const position = new Position("4k3/8/8/3N4/2P5/8/8/4K3 w - - 0 1")
    const report = analyzePosition(position)
    const evaluator = new SearchEngine()

    expect(evaluator.evaluateWhite(position)).toBeGreaterThan(report.score)
    expect(report.phase).toBe("endgame")
    expect(report.white.mobility).toBeGreaterThan(0)
  })

  it("reports weak pawn squares and a worst-placed piece for the current board", () => {
    const position = new Position("4k3/8/8/8/8/8/1P6/4K1N1 w - - 0 1")
    const report = analyzePosition(position)

    expect(report.white.worstPlacedPiece).toContain("on")
    expect(report.white.weakSquares).toContain("b2")
  })
})
