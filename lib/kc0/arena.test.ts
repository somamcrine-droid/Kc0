import { describe, expect, it } from "vitest"
import { challengeProgress } from "./arena"
import type { MatchRecord } from "./persistence"

function record(id: string, result: MatchRecord["result"], color: "w" | "b" = "w", verified = true): MatchRecord {
  return {
    id,
    createdAt: `2026-01-0${id}T00:00:00.000Z`,
    tournamentId: "fixture-tournament",
    tournamentSize: 1,
    pgn: "",
    initialFen: "",
    moves: [],
    result,
    whiteEngine: "KC0 5",
    blackEngine: "Stockfish 19 WASM",
    engineVersion: "test fixture",
    stockfishVersion: "Stockfish 19 WASM",
    networkName: "fixture network",
    depth: 5,
    timeMs: 250,
    openingIndex: 0,
    openingSet: "balanced",
    openingName: "fixture opening",
    mode: "kc0-stockfish",
    kc0Color: color,
    challengeSeriesId: "fixture",
    challengeAttempt: true,
    completed: verified && result !== "*",
    verified,
    searchLog: [],
  }
}

describe("verified challenge ledger", () => {
  it("alternates result perspective by KC0 color", () => {
    expect(challengeProgress([record("1", "1-0", "w"), record("2", "0-1", "b")])).toEqual({ streak: 2, best: 2, wins: 2, draws: 0, losses: 0 })
  })

  it("pauses on draws and resets on a verified loss", () => {
    const progress = challengeProgress([
      record("1", "1-0", "w"),
      record("2", "1/2-1/2", "b"),
      record("3", "0-1", "w"),
      record("4", "0-1", "b"),
    ])
    expect(progress).toEqual({ streak: 1, best: 1, wins: 2, draws: 1, losses: 1 })
  })

  it("excludes incomplete, unverified and non-challenge records", () => {
    const incomplete = { ...record("2", "*", "b", false), challengeSeriesId: "fixture" }
    const unrelated = { ...record("3", "1-0", "w"), challengeSeriesId: "other" }
    expect(challengeProgress([record("1", "1-0"), incomplete, unrelated]).streak).toBe(1)
  })
})
