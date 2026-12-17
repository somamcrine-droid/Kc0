import { describe, expect, it } from "vitest"
import { Position } from "./engine"
import { challengeProgress, runArena } from "./arena"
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

describe("browser WASM arena routing", () => {
  it("assigns KC0 and Mittens to the selected sides and records engine provenance", async () => {
    const engines: string[] = []
    const [record] = await runArena({
      games: 1,
      mode: "kc0-mittens",
      challenge: false,
      challengeStartIndex: 0,
      challengeSeriesId: "",
      tournamentId: "mittens-test",
      depth: 1,
      timeMs: 100,
      openingSet: "open-game",
      networkName: "",
      networkFingerprint: "",
      onProgress: () => undefined,
      cancelled: () => false,
    }, async (fen, engine) => {
      engines.push(engine)
      if (engine === "mittens") throw new Error("Stop after verifying the first external turn")
      const move = new Position(fen).legalMoves()[0]
      return { move, score: 0, line: [move], nodes: 1, ms: 1, depth: 1 }
    })

    expect(engines).toEqual(["kc0", "mittens"])
    expect(record.mode).toBe("kc0-mittens")
    expect(record.whiteEngine).toContain("KC0 V4.1")
    expect(record.blackEngine).toBe("Mittens 0.8 WASM")
    expect(record.mittensVersion).toBe("Mittens 0.8.0 · browser WASM")
    expect(record.searchLog.map((entry) => entry.engine)).toEqual(["kc0"])
    expect(record.verified).toBe(false)
  })
})
