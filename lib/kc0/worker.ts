import { MCTSEngine, Position, SearchEngine, parseSquare, perft, runSelfTests, START_FEN, type Move } from "./engine"

export type WorkerRequest =
  | { id: number; type: "search"; fen: string; moves: Move[]; depth: number; timeMs: number; evalMode?: "classical" | "neural" | "hybrid"; model?: import("./nnue").NnueModel | null }
  | { id: number; type: "mcts"; fen: string; moves: Move[]; sims: number; evalMode?: "classical" | "neural" | "hybrid"; model?: import("./nnue").NnueModel | null }
  | { id: number; type: "stockfish-load"; network: ArrayBuffer }
  | { id: number; type: "stockfish-search"; fen: string; depth: number; timeMs?: number }
  | { id: number; type: "selftest" }
  | { id: number; type: "benchmark"; depth: number }

export type WorkerResponse =
  | { id: number; type: "info"; depth: number; score: number; nodes: number; line: Move[] }
  | { id: number; type: "done"; move: Move | null; score: number; line: Move[]; nodes: number; ms: number }
  | { id: number; type: "stockfish-status"; status: "loading" | "ready" | "error"; message?: string }
  | { id: number; type: "selftest"; results: { name: string; ok: boolean; detail: string }[] }
  | { id: number; type: "benchmark"; rows: { name: string; nodes: number; ms: number; nps: number }[] }
  | { id: number; type: "error"; message: string }

type StockfishInstance = {
  uci: (command: string) => void
  setNnueBuffer: (data: Uint8Array, index?: number) => void
  listen: (data: string) => void
  onError: (message: string) => void
}
type ActiveStockfishSearch = { id: number; fen: string; startedAt: number; score: number; nodes: number }

const engine = new SearchEngine()
const mcts = new MCTSEngine()
let stockfish: StockfishInstance | null = null
let stockfishLoadId = 0
let stockfishFailed = false
let activeStockfishSearch: ActiveStockfishSearch | null = null
const post = (message: WorkerResponse) => (self as unknown as Worker).postMessage(message)

function rebuild(fen: string, moves: Move[]) {
  const pos = new Position(fen)
  for (const move of moves) pos.push(move)
  return pos
}

function failStockfish(message: string) {
  stockfishFailed = true
  const id = activeStockfishSearch?.id ?? stockfishLoadId
  activeStockfishSearch = null
  post({ id, type: "stockfish-status", status: "error", message })
}

function onStockfishOutput(raw: string) {
  const line = raw.trim()
  if (!line) return
  if (/^(?:info string )?.*(?:failed to load|unable to load|invalid.*network|network.*(?:error|mismatch)|nnue.*(?:error|mismatch))/i.test(line)) {
    failStockfish(line)
    return
  }
  if (line === "uciok") {
    stockfish?.uci("isready")
    return
  }
  if (line === "readyok") {
    if (!stockfishFailed) post({ id: stockfishLoadId, type: "stockfish-status", status: "ready" })
    return
  }

  const active = activeStockfishSearch
  if (!active) return
  if (line.startsWith("info ")) {
    const depth = Number(line.match(/(?:^|\s)depth (\d+)/)?.[1])
    const nodes = Number(line.match(/(?:^|\s)nodes (\d+)/)?.[1])
    const scoreMatch = line.match(/(?:^|\s)score (cp|mate) (-?\d+)/)
    if (Number.isFinite(nodes)) active.nodes = nodes
    if (scoreMatch) {
      const value = Number(scoreMatch[2])
      active.score = scoreMatch[1] === "mate" ? Math.sign(value) * (SearchEngine.MATE - Math.abs(value) * 2) : value
      if (Number.isFinite(depth)) {
        post({ id: active.id, type: "info", depth, score: active.score, nodes: active.nodes, line: [] })
      }
    }
    return
  }
  if (line.startsWith("bestmove ")) {
    const uci = line.split(/\s+/)[1]
    const position = new Position(active.fen)
    let move: Move | null = null
    if (uci && uci !== "(none)" && uci !== "0000" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
      const from = parseSquare(uci.slice(0, 2))
      const to = parseSquare(uci.slice(2, 4))
      const promotion = uci[4] ?? ""
      move = position.legalMoves().find((candidate) => candidate.frm === from && candidate.to === to && candidate.promotion === promotion) ?? null
    }
    activeStockfishSearch = null
    post({ id: active.id, type: "done", move, score: active.score, line: move ? [move] : [], nodes: active.nodes, ms: performance.now() - active.startedAt })
  }
}

async function loadStockfish(request: Extract<WorkerRequest, { type: "stockfish-load" }>) {
  stockfishLoadId = request.id
  stockfishFailed = false
  activeStockfishSearch = null
  post({ id: request.id, type: "stockfish-status", status: "loading" })
  try {
    const moduleUrl = new URL("/stockfish/sf_19_smallnet.js", self.location.origin).href
    const module = await import(/* webpackIgnore: true */ moduleUrl) as { default: (options: Partial<StockfishInstance>) => Promise<StockfishInstance> }
    stockfish = await module.default({ listen: onStockfishOutput, onError: failStockfish })
    stockfish.setNnueBuffer(new Uint8Array(request.network), 0)
    stockfish.uci("uci")
  } catch (error) {
    failStockfish(error instanceof Error ? error.message : "Could not start the Stockfish WASM runtime.")
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data
  if (request.type === "stockfish-load") {
    void loadStockfish(request)
    return
  }

  try {
    const startedAt = performance.now()
    if (request.type === "stockfish-search") {
      if (!stockfish) throw new Error("Load a compatible .nnue network before choosing Stockfish.")
      activeStockfishSearch = { id: request.id, fen: request.fen, startedAt, score: 0, nodes: 0 }
      stockfish.uci(`position fen ${request.fen}`)
      const depth = Math.max(1, Math.min(30, Math.floor(request.depth)))
      const timeMs = Number.isFinite(request.timeMs) ? Math.max(1, Math.min(120000, Math.floor(request.timeMs!))) : null
      stockfish.uci(`go depth ${depth}${timeMs === null ? "" : ` movetime ${timeMs}`}`)
    } else if (request.type === "search") {
      engine.evaluationMode = request.evalMode ?? "classical"
      engine.nnueModel = request.model ?? null
      const position = rebuild(request.fen, request.moves)
      const result = engine.search(position, request.depth, request.timeMs, (depth, score, nodes, line) =>
        post({ id: request.id, type: "info", depth, score, nodes, line }),
      )
      post({ id: request.id, type: "done", move: result.move, score: result.score, line: result.line, nodes: result.nodes, ms: performance.now() - startedAt })
    } else if (request.type === "mcts") {
      mcts.evaluator.evaluationMode = request.evalMode ?? "classical"
      mcts.evaluator.nnueModel = request.model ?? null
      const position = rebuild(request.fen, request.moves)
      const result = mcts.search(position, request.sims)
      post({ id: request.id, type: "done", move: result.move, score: result.score, line: result.line, nodes: result.nodes, ms: performance.now() - startedAt })
    } else if (request.type === "selftest") {
      post({ id: request.id, type: "selftest", results: runSelfTests() })
    } else if (request.type === "benchmark") {
      const fens = [
        ["Start position", START_FEN],
        ["Kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"],
        ["Endgame", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1"],
      ]
      const rows = fens.map(([name, fen]) => {
        const search = new SearchEngine()
        const started = performance.now()
        const result = search.search(new Position(fen), request.depth, 8000)
        const ms = performance.now() - started
        return { name, nodes: result.nodes, ms, nps: Math.round(result.nodes / Math.max(0.001, ms / 1000)) }
      })
      const started = performance.now()
      const nodes = perft(new Position(), 4)
      const ms = performance.now() - started
      rows.push({ name: "Perft(4) start", nodes, ms, nps: Math.round(nodes / Math.max(0.001, ms / 1000)) })
      post({ id: request.id, type: "benchmark", rows })
    }
  } catch (error) {
    post({ id: request.id, type: "error", message: error instanceof Error ? error.message : String(error) })
  }
}
