import { describe, expect, it } from "vitest"
import { Position, SearchEngine, moveUci, runSelfTests, staticExchangeScore, type Move } from "./engine"
import { createNnueModel } from "./nnue"

describe("KC0 V4.1 search", () => {
  it("keeps positional evaluation integrated without changing legal move validity", () => {
    const position = new Position("4k3/8/8/3N4/2P5/8/8/4K3 w - - 0 1")
    const engine = new SearchEngine()
    const before = position.fen()
    const result = engine.search(position, 2)

    expect(result.move).not.toBeNull()
    expect(position.fen()).toBe(before)
    expect(position.legalMoves().some((move) => moveUci(move) === moveUci(result.move!))).toBe(true)
  })

  it("keeps untrained NNUE weights out of move evaluation", () => {
    const position = new Position()
    const classical = new SearchEngine().evaluate(position)
    const model = createNnueModel()
    model.outputBias = 1

    const engine = new SearchEngine()
    engine.nnueModel = model
    engine.evaluationMode = "neural"
    expect(engine.evaluate(position)).toBe(classical)

    model.trainedExamples = 1
    expect(engine.evaluate(position)).not.toBe(classical)
    engine.evaluationMode = "hybrid"
    expect(engine.evaluate(position)).not.toBe(classical)
  })

  it("prioritizes a learned countermove reply during ordering", () => {
    const position = new Position()
    const response = position.legalMoves().find((move) => moveUci(move) === "e2e4")!
    const previousPosition = new Position()
    previousPosition.push(previousPosition.legalMoves().find((move) => moveUci(move) === "e2e4")!)
    const previous = previousPosition.legalMoves().find((move) => moveUci(move) === "e7e5")!
    const engine = new SearchEngine()
    const internals = engine as unknown as {
      previousMoves: (Move | null)[]
      counterMoves: Map<number, Move>
      hkey: (side: string, move: Move) => number
      ordered: (pos: Position, moves: Move[], tt: Move | null, ply: number) => Move[]
    }
    internals.previousMoves[0] = previous
    internals.counterMoves.set(internals.hkey("b", previous), response)

    expect(moveUci(internals.ordered(position, position.legalMoves(), null, 0)[0])).toBe("e2e4")
  })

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

  it("prioritizes checkmate over a fifty-move draw at root and inside search", () => {
    const checkmate = new Position("7k/6Q1/5K2/8/8/8/8/8 b - - 100 1")
    expect(checkmate.result()).toBe("1-0")

    const root = new SearchEngine().search(checkmate, 3)
    expect(root.move).toBeNull()
    expect(root.score).toBe(-SearchEngine.MATE)

    const engine = new SearchEngine()
    const internals = engine as unknown as {
      negamax: (pos: Position, depth: number, alpha: number, beta: number, ply: number) => [number, Move[]]
      quiescence: (pos: Position, alpha: number, beta: number, ply: number) => number
    }
    expect(internals.negamax(checkmate, 0, -SearchEngine.INF, SearchEngine.INF, 4)[0]).toBe(-SearchEngine.MATE + 4)
    expect(internals.quiescence(checkmate, -SearchEngine.INF, SearchEngine.INF, 4)).toBe(-SearchEngine.MATE + 4)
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

  it("keeps fail-high and fail-low alpha-beta bounds around the full-window score", () => {
    const position = new Position()
    const search = (engine: SearchEngine, alpha: number, beta: number) =>
      (engine as unknown as { negamax: (pos: Position, depth: number, alpha: number, beta: number, ply: number) => [number, Move[]] })
        .negamax(position, 3, alpha, beta, 0)[0]
    const exact = search(new SearchEngine(), -SearchEngine.INF, SearchEngine.INF)

    expect(search(new SearchEngine(), exact + 1, exact + 2)).toBeLessThanOrEqual(exact + 1)
    expect(search(new SearchEngine(), exact - 2, exact - 1)).toBeGreaterThanOrEqual(exact - 1)
  })

  it("isolates null-move search from pre-null repetition history", () => {
    const position = new Position()
    const current = position.fen().split(" ").slice(0, 4).join(" ")
    position.positionHistory = [current, current, current]
    const isRepetitionDraw = (new SearchEngine() as unknown as {
      isRepetitionDraw: (pos: Position, historyStart: number) => boolean
    }).isRepetitionDraw

    expect(isRepetitionDraw(position, 0)).toBe(true)
    expect(isRepetitionDraw(position, 2)).toBe(false)
  })

  it("reuses TT bounds only when the reversible repetition context matches", () => {
    const position = new Position()
    for (const uci of ["e2e4", "g8f6"]) {
      const move = position.legalMoves().find((candidate) => moveUci(candidate) === uci)
      expect(move).toBeDefined()
      position.push(move!)
    }

    const engine = new SearchEngine()
    engine.search(position, 2)
    const internals = engine as unknown as {
      ttHistoryContext: (pos: Position, historyStart?: number) => string
      negamax: (pos: Position, depth: number, alpha: number, beta: number, ply: number) => [number, Move[]]
    }
    const originalHistory = position.positionHistory.slice()
    const originalContext = internals.ttHistoryContext(position)
    const entry = [...engine.tt.entries()].find(([key]) => engine.ttHistoryContexts.get(key) === originalContext)
    expect(entry).toBeDefined()

    const [key] = entry!
    const legalMove = position.legalMoves()[0]
    engine.tt.set(key, [10_000, 10, 0, legalMove])
    expect(internals.negamax(position, 1, -1, 0, 1)[0]).toBe(10_000)

    const current = position.positionHistory.at(-1)!
    position.positionHistory = ["different reversible history", current]
    const contextMissesBefore = engine.ttContextMisses
    const score = internals.negamax(position, 1, -1, 0, 1)[0]

    expect(engine.ttContextMisses).toBeGreaterThan(contextMissesBefore)
    expect(score).not.toBe(10_000)
    expect(position.positionHistory).toEqual(["different reversible history", current])
    position.positionHistory = originalHistory
  })

  it("drops prior game history from TT context after an irreversible move", () => {
    const position = new Position()
    const engine = new SearchEngine() as unknown as {
      ttHistoryContext: (pos: Position, historyStart?: number) => string
    }
    const current = position.positionHistory.at(-1)!

    position.positionHistory = ["old history A", current]
    const firstContext = engine.ttHistoryContext(position)
    position.positionHistory = ["old history B", current]

    expect(engine.ttHistoryContext(position)).toBe(firstContext)
  })

  it("normalizes positive and negative mate scores across TT plies", () => {
    const engine = new SearchEngine() as unknown as {
      toTT: (score: number, ply: number) => number
      fromTT: (score: number, ply: number) => number
    }

    for (const score of [SearchEngine.MATE - 5, -SearchEngine.MATE + 5]) {
      const stored = engine.toTT(score, 7)
      expect(engine.fromTT(stored, 7)).toBe(score)
      expect(engine.fromTT(stored, 3)).toBe(score + (score > 0 ? 4 : -4))
    }
  })

  it("reduces LMR for moves with strong learned history", () => {
    const position = new Position()
    const ordinary = new SearchEngine().search(position, 4)
    const historyEngine = new SearchEngine()
    for (const move of position.legalMoves()) {
      if (!position.board[move.to] && !move.enPassant && !move.promotion) {
        historyEngine.history.set(move.frm * 128 + move.to, 8_000)
      }
    }
    const historyWeighted = historyEngine.search(position, 4)

    expect(historyWeighted.stats?.lmrReductions).toBeLessThan(ordinary.stats?.lmrReductions ?? 0)
  })

  it("re-searches PV nodes instead of returning a truncated TT cutoff", () => {
    const position = new Position()
    const engine = new SearchEngine()
    engine.search(position, 1)
    const [[key, entry]] = [...engine.tt.entries()]
    engine.tt.set(key, [entry[0], entry[1], 0, { frm: 0, to: 0, promotion: "", enPassant: false, castle: false }])
    const [, line] = (engine as unknown as {
      negamax: (pos: Position, depth: number, alpha: number, beta: number, ply: number) => [number, Move[]]
    }).negamax(position, 1, -SearchEngine.INF, SearchEngine.INF, 1)

    expect(line.length).toBeGreaterThan(0)
    expect(position.legalMoves().some((move) => moveUci(move) === moveUci(line[0]))).toBe(true)
  })

  it("refreshes recently used TT entries and preserves deeper bounds", () => {
    const position = new Position()
    const engine = new SearchEngine()
    engine.search(position, 2)
    const keys = [...engine.tt.keys()]
    expect(keys.length).toBeGreaterThan(1)
    const internals = engine as unknown as {
      negamax: (pos: Position, depth: number, alpha: number, beta: number, ply: number) => [number, Move[]]
    }
    const child = new Position(position.fen())
    child.push(position.legalMoves()[0])
    const hitsBefore = engine.ttHits

    internals.negamax(child, 1, -SearchEngine.INF, SearchEngine.INF, 1)
    expect(engine.ttHits).toBeGreaterThan(hitsBefore)
    const childKey = [...engine.tt.keys()].at(-1)!
    const deepBound = [0, 8, 1, null] as [number, number, number, Move | null]
    engine.tt.set(childKey, deepBound)
    internals.negamax(child, 1, -1, 1, 1)
    expect(engine.tt.get(childKey)).toEqual(deepBound)
  })

  it("evicts one cold TT entry at a time while enforcing the configured capacity", () => {
    const position = new Position()
    const engine = new SearchEngine()
    engine.maxTtEntries = 4
    const result = engine.search(position, 4)

    expect(result.move).not.toBeNull()
    expect(result.stats?.ttEvictions).toBeGreaterThan(0)
    expect(engine.tt.size).toBeLessThanOrEqual(4)
    expect(position.legalMoves().some((move) => moveUci(move) === moveUci(result.move!))).toBe(true)
  })

  it("verifies deep null-move cutoffs without mutating the root position", () => {
    const position = new Position()
    const originalFen = position.fen()
    const result = new SearchEngine().search(position, 7)

    expect(result.stats?.nullMoveVerifications).toBeGreaterThan(0)
    expect(position.fen()).toBe(originalFen)
    expect(result.move).not.toBeNull()
    expect(position.legalMoves().some((move) => moveUci(move) === moveUci(result.move!))).toBe(true)
  })

  it("keeps a legal completed result when interrupted between iterations", () => {
    const engine = new SearchEngine()
    const result = engine.search(new Position(), 8, null, () => { engine.stopped = true })

    expect(result.move).not.toBeNull()
    expect(new Position().legalMoves().some((move) => moveUci(move) === moveUci(result.move!))).toBe(true)
    expect(result.stats?.depth).toBe(1)
  })

  it("unwinds the board and retains a legal fallback when interrupted mid-search", () => {
    const engine = new SearchEngine()
    const internals = engine as unknown as {
      negamax: (pos: Position, depth: number, alpha: number, beta: number, ply: number, allowNullMove?: boolean, historyStart?: number) => [number, Move[]]
    }
    const originalNegamax = internals.negamax.bind(engine)
    let calls = 0
    internals.negamax = (...args) => {
      if (++calls === 30) engine.stopped = true
      return originalNegamax(...args)
    }
    const position = new Position()
    const originalFen = position.fen()
    const result = engine.search(position, 8)

    expect(result.stats?.depth).toBe(1)
    expect(result.move).not.toBeNull()
    expect(position.fen()).toBe(originalFen)
    expect(position.legalMoves().some((move) => moveUci(move) === moveUci(result.move!))).toBe(true)
  })

  it("solves a mate-in-one tactical fixture", () => {
    const result = new SearchEngine().search(new Position("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1"), 4)

    expect(result.move).not.toBeNull()
    expect(Math.abs(result.score)).toBeGreaterThanOrEqual(SearchEngine.MATE - 2)
  })

  it("verifies mate-in-one only after finding a complete legal variation", () => {
    const position = new Position("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1")
    const originalFen = position.fen()
    const result = new SearchEngine().searchForcedMate(position, 3, 5_000, 50_000)

    expect(result.status).toBe("verified")
    expect(result.mateMoves).toBe(1)
    expect(result.line.length).toBeGreaterThan(0)
    expect(position.fen()).toBe(originalFen)
    const replay = new Position(originalFen)
    for (const move of result.line) {
      const legalMove = replay.legalMoves().find((candidate) => moveUci(candidate) === moveUci(move))
      expect(legalMove).toBeDefined()
      replay.push(legalMove!)
    }
    expect(replay.result()).toBe(position.side === "w" ? "1-0" : "0-1")
  })

  it("reports an exhausted resource budget as incomplete, not as a mate claim", () => {
    const result = new SearchEngine().searchForcedMate(new Position(), 5, 5_000, 1)

    expect(result.status).toBe("incomplete")
    expect(result.mateMoves).toBeNull()
    expect(result.nodes).toBe(2)
  })

  it("reports no forced mate for drawn material without inventing a variation", () => {
    const result = new SearchEngine().searchForcedMate(new Position("4k3/8/8/8/8/8/8/4K3 w - - 0 1"), 3, 5_000, 50_000)

    expect(result.status).toBe("not-found")
    expect(result.mateMoves).toBeNull()
    expect(result.line).toEqual([])
    expect(result.searchedMateMoves).toBe(3)
  })

  it("records deterministic fixed-depth benchmark positions", () => {
    const fixtures = [
      { name: "start-depth-4", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", depth: 4 },
      { name: "middlegame-depth-3", fen: "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 8", depth: 3 },
      { name: "tactical-depth-3", fen: "r3k2r/p1ppqpb1/bn2pnp1/2pP4/1p2P3/2N2N2/PPQBBPPP/R3K2R w KQkq - 0 1", depth: 3 },
    ]
    const results = fixtures.map(({ name, fen, depth }) => {
      const position = new Position(fen)
      const result = new SearchEngine().search(position, depth)
      expect(result.stats?.depth).toBe(depth)
      expect(result.move).not.toBeNull()
      const pvPosition = new Position(fen)
      for (const move of result.line) {
        const legalMove = pvPosition.legalMoves().find((candidate) => moveUci(candidate) === moveUci(move))
        expect(legalMove).toBeDefined()
        pvPosition.push(legalMove!)
      }
      return {
        name,
        depth,
        nodes: result.nodes,
        scoreCp: result.score,
        bestMove: moveUci(result.move!),
        aspirationResearches: result.stats?.aspirationResearches ?? 0,
        lmrReductions: result.stats?.lmrReductions ?? 0,
      }
    })

    console.log("[KC0 search benchmark]", JSON.stringify(results))
    expect(results[0].aspirationResearches).toBeGreaterThan(0)
    expect(results[0].lmrReductions).toBeGreaterThan(0)
    expect(results).toHaveLength(fixtures.length)
  })

  it("passes the preserved legal/search self-test suite", () => {
    expect(runSelfTests().filter((test) => !test.ok)).toEqual([])
  })
})
