import { describe, expect, it } from "vitest"
import { Position, START_FEN } from "./engine"
import { buildOpponentProfile, OPPONENT_PROFILE_MIN_GAMES } from "./opponent-model"
import type { GameRecord } from "./persistence"

function record(id: string, movesUci: string[], result = "1-0"): GameRecord {
  const position = new Position(START_FEN)
  const moves = movesUci.map((uci) => {
    const move = position.legalMoves().find((candidate) => `${String.fromCharCode(97 + (candidate.frm & 7))}${8 - (candidate.frm >> 4)}${String.fromCharCode(97 + (candidate.to & 7))}${8 - (candidate.to >> 4)}${candidate.promotion}` === uci)
    if (!move) throw new Error(`Illegal test move: ${uci}`)
    position.push(move)
    return move
  })
  return {
    id, createdAt: "2026-12-17T00:00:00.000Z", initialFen: START_FEN, moves, result,
    pgn: "", white: "Sample Opponent", black: "KC0", engineVersion: "test", reviewStatus: "pending-reference",
  }
}

describe("evidence-based opponent profiles", () => {
  it("withholds tendencies until the minimum saved-game sample exists", () => {
    const result = buildOpponentProfile([record("1", ["e2e4", "e7e5"])], "Sample Opponent")
    expect(result.available).toBe(false)
    expect(result.captureRate).toBeNull()
    expect(result.sampleMessage).toContain(String(OPPONENT_PROFILE_MIN_GAMES - 1))
  })

  it("reports directly observed frequencies from matching games only", () => {
    const games = Array.from({ length: OPPONENT_PROFILE_MIN_GAMES }, (_, index) => record(String(index), ["e2e4", "d7d5", "e4d5", "d8d5"], index % 2 ? "0-1" : "1-0"))
    games.push({ ...record("other", ["d2d4", "d7d5"]), white: "Someone Else" })
    const result = buildOpponentProfile(games, "sample opponent")
    expect(result.available).toBe(true)
    expect(result.games).toBe(OPPONENT_PROFILE_MIN_GAMES)
    expect(result.evidence.moves).toBe(10)
    expect(result.evidence.captures).toBe(5)
    expect(result.captureRate).toBe(0.5)
    expect(result.firstMovePreferences).toEqual([{ move: "e2e4", games: 5, share: 1 }])
    expect(result.wins + result.losses + result.draws).toBe(OPPONENT_PROFILE_MIN_GAMES)
  })

  it("ignores illegal move tails instead of treating them as evidence", () => {
    const games = Array.from({ length: OPPONENT_PROFILE_MIN_GAMES }, (_, index) => record(String(index), ["e2e4", "e7e5"]))
    games[0].moves.push({ ...games[0].moves[0], frm: 0, to: 0 })
    const result = buildOpponentProfile(games, "Sample Opponent")
    expect(result.evidence.moves).toBe(OPPONENT_PROFILE_MIN_GAMES)
  })
})
