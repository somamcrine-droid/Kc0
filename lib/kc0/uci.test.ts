import { describe, expect, it } from "vitest"
import { Position, moveUci } from "./engine"
import { parseUciIdentity, parseUciInfo, parseUciMove, parseUciOption, parseUciPv, stockfishResourceCommands } from "./uci"

describe("Stockfish UCI parsing", () => {
  it("parses legal PV moves by replaying each position", () => {
    const position = new Position()
    expect(parseUciPv(position, ["e2e4", "e7e5", "g1f3"]).map(moveUci)).toEqual(["e2e4", "e7e5", "g1f3"])
    expect(parseUciPv(position, ["e2e4", "e7e5", "e1g1"]).map(moveUci)).toEqual(["e2e4", "e7e5"])
  })

  it("validates castling, en passant, and promotion against legal moves", () => {
    const castlePosition = new Position("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
    expect(parseUciMove(castlePosition, "e1g1")?.castle).toBe(true)
    const epPosition = new Position("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2")
    expect(parseUciMove(epPosition, "e5d6")?.enPassant).toBe(true)
    const promotionPosition = new Position("4k3/P7/8/8/8/8/8/4K3 w - - 0 1")
    expect(parseUciMove(promotionPosition, "a7a8q")?.promotion).toBe("q")
    expect(parseUciMove(promotionPosition, "a7a8")).toBeNull()
  })

  it("detects the engine identity and supported options from the UCI handshake", () => {
    expect(parseUciIdentity("id name Stockfish 19 WASM")).toEqual({ kind: "name", value: "Stockfish 19 WASM" })
    expect(parseUciIdentity("id author The Stockfish developers")).toEqual({ kind: "author", value: "The Stockfish developers" })
    expect(parseUciIdentity("uciok")).toBeNull()
    expect(parseUciOption("option name Threads type spin default 1 min 1 max 32")).toEqual({
      name: "Threads", type: "spin", defaultValue: "1", min: 1, max: 32,
    })
    expect(parseUciOption("option name UCI_Chess960 type check default false")).toEqual({
      name: "UCI_Chess960", type: "check", defaultValue: "false", min: undefined, max: undefined,
    })
  })

  it("applies conservative resource caps only when the engine advertises the options", () => {
    const options = [
      { name: "Threads", type: "spin" as const, defaultValue: "4", min: 1, max: 32 },
      { name: "Hash", type: "spin" as const, defaultValue: "64", min: 1, max: 128 },
    ]
    expect(stockfishResourceCommands(options)).toEqual([
      "setoption name Threads value 1",
      "setoption name Hash value 16",
    ])
    expect(stockfishResourceCommands([])).toEqual([])
  })

  it("captures only metrics and score actually present in UCI output", () => {
    expect(parseUciInfo("info depth 12 seldepth 18 score cp -34 nodes 240000 nps 1800000 pv e2e4 e7e5")).toEqual({
      depth: 12,
      seldepth: 18,
      nodes: 240000,
      nps: 1800000,
      score: { kind: "cp", value: -34 },
      pv: ["e2e4", "e7e5"],
    })
    expect(parseUciInfo("info depth 8 score mate -3 pv e2e4")).toMatchObject({ score: { kind: "mate", value: -3 }, pv: ["e2e4"] })
    expect(parseUciInfo("info string NNUE loaded")).toMatchObject({ pv: [] })
  })
})
