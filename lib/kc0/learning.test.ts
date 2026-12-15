import { describe, expect, it } from "vitest"
import { Position, moveUci, parsePgn } from "./engine"
import { buildMistakeRecord, mistakeSeverity } from "./learning"
import type { ReferenceMoveAnalysis } from "./learning"

const moves = parsePgn("1. e4 e5 2. Nf3 Nc6").moves
const position = new Position()

const fixture: ReferenceMoveAnalysis = {
  gameId: "game-test",
  ply: 1,
  position,
  chosenMove: position.legalMoves().find((move) => moveUci(move) !== moveUci(moves[0]))!,
  evaluationBeforeWhite: 20,
  evaluationAfterWhite: -150,
  bestMove: moves[0],
  bestContinuation: [moves[0]],
  bestEvaluationBeforeWhite: 180,
  referenceEngine: "Stockfish 19 · test network",
}

describe("reference mistake analysis", () => {
  it("uses explicit centipawn thresholds", () => {
    expect(mistakeSeverity(49)).toBeNull()
    expect(mistakeSeverity(50)).toBe("inaccuracy")
    expect(mistakeSeverity(100)).toBe("mistake")
    expect(mistakeSeverity(300)).toBe("blunder")
  })

  it("persists a record only when a reference move differs and loss meets threshold", () => {
    const record = buildMistakeRecord(fixture, new Date("2026-01-02T00:00:00.000Z"))
    expect(record).not.toBeNull()
    expect(record?.centipawnLoss).toBe(330)
    expect(record?.severity).toBe("blunder")
    expect(record?.referenceEngine).toContain("Stockfish")
    expect(record?.fen).toBe(position.fen())
    expect(buildMistakeRecord({ ...fixture, chosenMove: moves[0] })).toBeNull()
    expect(buildMistakeRecord({ ...fixture, evaluationAfterWhite: 150 })).toBeNull()
  })

  it("measures loss from the side that moved for black", () => {
    const blackPosition = new Position("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")
    const blackMoves = parsePgn("1. e4 e5").moves
    const black = buildMistakeRecord({
      ...fixture,
      position: blackPosition,
      chosenMove: blackPosition.legalMoves().find((move) => moveUci(move) !== moveUci(blackMoves[1]))!,
      bestMove: blackMoves[1],
      evaluationBeforeWhite: -10,
      bestEvaluationBeforeWhite: -120,
      evaluationAfterWhite: 220,
      ply: 2,
    })
    expect(black?.centipawnLoss).toBe(340)
  })
})
