import { describe, expect, it } from "vitest"
import { Position, moveUci, perft } from "./engine"

function legalUci(position: Position) {
  return position.legalMoves().map(moveUci)
}

function play(position: Position, uci: string) {
  const move = position.legalMoves().find((candidate) => moveUci(candidate) === uci)
  expect(move, `expected legal move ${uci}`).toBeDefined()
  position.push(move!)
}

describe("Position move rules and state invariants", () => {
  it("matches standard start and Kiwipete perft references", () => {
    expect(perft(new Position(), 4)).toBe(197281)
    expect(perft(new Position("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"), 3)).toBe(97862)
  })

  it("allows only king moves in double check and keeps pinned pieces on their ray", () => {
    const doubleCheck = new Position("k3r3/8/8/8/1b6/8/8/4K3 w - - 0 1")
    expect(doubleCheck.inCheck()).toBe(true)
    expect(legalUci(doubleCheck).every((uci) => uci.startsWith("e1"))).toBe(true)

    const pinned = new Position("4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1")
    expect(legalUci(pinned).filter((uci) => uci.startsWith("e2")).every((uci) => uci.startsWith("e2e"))).toBe(true)
  })

  it("rejects castling through check and en passant that exposes the king", () => {
    const castleThroughCheck = new Position("k4r2/8/8/8/8/8/8/4K2R w K - 0 1")
    expect(legalUci(castleThroughCheck)).not.toContain("e1g1")

    const discoveredCheck = new Position("k7/8/8/4KPpr/8/8/8/8 w - g6 0 1")
    expect(legalUci(discoveredCheck)).not.toContain("f5g6")
  })

  it("generates every promotion choice for quiet and capture promotions", () => {
    const quiet = new Position("7k/1P6/8/8/8/8/8/7K w - - 0 1")
    expect(legalUci(quiet).filter((uci) => uci.startsWith("b7b8")).sort()).toEqual([
      "b7b8b", "b7b8n", "b7b8q", "b7b8r",
    ])

    const capture = new Position("1r5k/P7/8/8/8/8/8/7K w - - 0 1")
    expect(legalUci(capture).filter((uci) => uci.startsWith("a7b8")).sort()).toEqual([
      "a7b8b", "a7b8n", "a7b8q", "a7b8r",
    ])
  })

  it("restores all FEN fields, move history, and repetition history after special moves", () => {
    const positionsAndMoves = [
      { position: new Position("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 7 12"), moves: ["e1g1", "e8c8"] },
      { position: new Position("4k3/8/8/3pP3/8/8/8/4K3 w - d6 17 24"), moves: ["e5d6"] },
      { position: new Position("7k/P7/8/8/8/8/8/7K w - - 0 1"), moves: ["a7a8q"] },
      { position: new Position("4k3/8/8/8/3p4/4P3/8/4K3 w - - 4 9"), moves: ["e3d4"] },
    ]

    for (const { position, moves } of positionsAndMoves) {
      const originalFen = position.fen()
      const originalHistory = position.positionHistory.slice()
      const originalStackLengths = [position.history.length, position.moveStack.length, position.capturedStack.length]
      const clone = position.copy()
      expect(clone.fen()).toBe(originalFen)

      for (const uci of moves) play(position, uci)
      while (position.moveStack.length) position.pop()

      expect(position.fen()).toBe(originalFen)
      expect(position.positionHistory).toEqual(originalHistory)
      expect([position.history.length, position.moveStack.length, position.capturedStack.length]).toEqual(originalStackLengths)
    }
  })

  it("leaves a position unchanged when FEN validation fails", () => {
    const position = new Position()
    play(position, "e2e4")
    const originalFen = position.fen()
    const originalHistory = position.positionHistory.slice()

    expect(() => position.setFen("8/8/8/8/8/8/8/4K3 w - - 0 1")).toThrow("FEN must contain both kings")
    expect(position.fen()).toBe(originalFen)
    expect(position.positionHistory).toEqual(originalHistory)
    expect(position.moveStack).toHaveLength(1)
  })
})
