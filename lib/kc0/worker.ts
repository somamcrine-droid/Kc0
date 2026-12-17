import { MCTSEngine, Position, SearchEngine, perft, runSelfTests, START_FEN, type Move, type SearchStats } from "./engine"
import { parseUciIdentity, parseUciInfo, parseUciMove, parseUciOption, parseUciPv, stockfishResourceCommands, type UciOption } from "./uci"

export type WorkerRequest =
  | { id: number; type: "search"; fen: string; moves: Move[]; depth: number; timeMs: number; evalMode?: "classical" | "neural" | "hybrid"; model?: import("./nnue").NnueModel | null }
  | { id: number; type: "mate-search"; fen: string; maxMateMoves: number; timeMs: number; nodeLimit: number }
  | { id: number; type: "mcts"; fen: string; moves: Move[]; sims: number; evalMode?: "classical" | "neural" | "hybrid"; model?: import("./nnue").NnueModel | null }
  | { id: number; type: "stockfish-load"; network: ArrayBuffer }
  | { id: number; type: "stockfish-search"; fen: string; depth: number; timeMs?: number }
  | { id: number; type: "mittens-load" }
  | { id: number; type: "mittens-search"; fen: string; depth: number; timeMs?: number }
  | { id: number; type: "selftest" }
  | { id: number; type: "benchmark"; depth: number }

export type WorkerResponse =
  | { id: number; type: "info"; depth: number; score: number; nodes: number; line: Move[]; seldepth?: number; nps?: number; stats?: SearchStats }
  | { id: number; type: "done"; move: Move | null; score: number; line: Move[]; nodes: number; ms: number; seldepth?: number; nps?: number; stats?: SearchStats }
  | { id: number; type: "worker-status"; status: "ready" | "error"; message?: string }
  | { id: number; type: "stockfish-status"; status: "loading" | "ready" | "error"; message?: string }
  | { id: number; type: "mittens-status"; status: "loading" | "ready" | "error"; message?: string }
  | { id: number; type: "stockfish-metadata"; engineName: string | null; author: string | null; options: UciOption[]; resourceSettings: string[] }
  | { id: number; type: "selftest"; results: { name: string; ok: boolean; detail: string }[] }
  | { id: number; type: "benchmark"; rows: { name: string; nodes: number; ms: number; nps: number }[] }
  | { id: number; type: "mate-search"; status: "verified" | "not-found" | "incomplete"; mateMoves: number | null; searchedMateMoves: number; line: Move[]; nodes: number; ms: number }
  | { id: number; type: "error"; message: string }

type StockfishInstance = {
  uci: (command: string) => void
  setNnueBuffer: (data: Uint8Array, index?: number) => void
  listen: (data: string) => void
  onError: (message: string) => void
}
type ActiveStockfishSearch = { id: number; fen: string; startedAt: number; score: number; nodes: number; seldepth?: number; nps?: number; line: Move[] }
type MittensModule = { default: () => Promise<unknown>; search: (fen: string, timeMs: number, depth: number) => string }

const engine = new SearchEngine()
const mcts = new MCTSEngine()
let stockfish: StockfishInstance | null = null
let stockfishLoadId = 0
let stockfishFailed = false
let activeStockfishSearch: ActiveStockfishSearch | null = null
let stockfishEngineName: string | null = null
let stockfishAuthor: string | null = null
let stockfishOptions: UciOption[] = []
let mittens: MittensModule | null = null
let mittensLoadPromise: Promise<MittensModule> | null = null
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
  const identity = parseUciIdentity(line)
  if (identity) {
    if (identity.kind === "name") stockfishEngineName = identity.value
    else stockfishAuthor = identity.value
    return
  }
  const option = parseUciOption(line)
  if (option) {
    stockfishOptions = [...stockfishOptions.filter((current) => current.name !== option.name), option]
    return
  }
  if (line === "uciok") {
    const resourceSettings = stockfishResourceCommands(stockfishOptions)
    post({ id: stockfishLoadId, type: "stockfish-metadata", engineName: stockfishEngineName, author: stockfishAuthor, options: stockfishOptions, resourceSettings: resourceSettings.map((command) => command.replace("setoption name ", "").replace(" value ", " = ")) })
    resourceSettings.forEach((command) => stockfish?.uci(command))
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
    const parsed = parseUciInfo(line)
    if (!parsed) return
    if (parsed.nodes !== undefined) active.nodes = parsed.nodes
    if (parsed.nps !== undefined) active.nps = parsed.nps
    if (parsed.seldepth !== undefined) active.seldepth = parsed.seldepth
    if (parsed.pv.length) active.line = parseUciPv(new Position(active.fen), parsed.pv)
    if (parsed.score) {
      active.score = parsed.score.kind === "mate" ? Math.sign(parsed.score.value) * (SearchEngine.MATE - Math.abs(parsed.score.value) * 2) : parsed.score.value
      if (parsed.depth !== undefined) {
        post({ id: active.id, type: "info", depth: parsed.depth, score: active.score, nodes: active.nodes, line: active.line, seldepth: active.seldepth, nps: active.nps })
      }
    }
    return
  }
  if (line.startsWith("bestmove ")) {
    const uci = line.split(/\s+/)[1]
    const position = new Position(active.fen)
    let move: Move | null = null
    if (uci && uci !== "(none)" && uci !== "0000" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
      move = parseUciMove(position, uci)
    }
    activeStockfishSearch = null
    post({ id: active.id, type: "done", move, score: active.score, line: active.line.length ? active.line : move ? [move] : [], nodes: active.nodes, ms: performance.now() - active.startedAt, seldepth: active.seldepth, nps: active.nps })
  }
}

async function loadStockfish(request: Extract<WorkerRequest, { type: "stockfish-load" }>) {
  stockfishLoadId = request.id
  stockfishFailed = false
  activeStockfishSearch = null
  stockfishEngineName = null
  stockfishAuthor = null
  stockfishOptions = []
  post({ id: request.id, type: "stockfish-status", status: "loading" })
  try {
    if (!self.crossOriginIsolated || typeof SharedArrayBuffer === "undefined") {
      failStockfish("Stockfish 19's threaded WASM build requires cross-origin isolation and SharedArrayBuffer. Use KC0 or Mittens in this app container.")
      return
    }
    const moduleUrl = new URL("/stockfish/sf_19_smallnet.js", self.location.origin).href
    const module = await import(/* webpackIgnore: true */ moduleUrl) as { default: (options: Partial<StockfishInstance>) => Promise<StockfishInstance> }
    stockfish = await module.default({ listen: onStockfishOutput, onError: failStockfish })
    stockfish.setNnueBuffer(new Uint8Array(request.network), 0)
    stockfish.uci("uci")
  } catch (error) {
    failStockfish(error instanceof Error ? error.message : "Could not start the Stockfish WASM runtime.")
  }
}

async function loadMittens(id: number) {
  if (mittens) {
    post({ id, type: "mittens-status", status: "ready" })
    return mittens
  }

  post({ id, type: "mittens-status", status: "loading" })
  try {
    if (!mittensLoadPromise) {
      mittensLoadPromise = (async () => {
        const moduleUrl = new URL("/mittens/mittens.js", self.location.origin).href
        const module = await import(/* webpackIgnore: true */ moduleUrl) as MittensModule
        await module.default()
        const probe = module.search(START_FEN, 80, 1)
        const probeMove = probe.split("|")[0]
        if (!parseUciMove(new Position(START_FEN), probeMove)) {
          throw new Error("Mittens WASM probe did not return a legal opening move.")
        }
        mittens = module
        return module
      })().finally(() => { mittensLoadPromise = null })
    }
    const module = await mittensLoadPromise
    post({ id, type: "mittens-status", status: "ready" })
    return module
  } catch (error) {
    post({ id, type: "mittens-status", status: "error", message: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

async function searchMittens(request: Extract<WorkerRequest, { type: "mittens-search" }>) {
  const startedAt = performance.now()
  try {
    const module = await loadMittens(request.id)
    const raw = module.search(request.fen, request.timeMs ?? 250, request.depth)
    const [uci, rawScore, rawDepth, rawNodes, rawMs, rawPv = ""] = raw.split("|")
    const score = Number(rawScore)
    const depth = Number(rawDepth)
    const nodes = Number(rawNodes)
    if (![score, depth, nodes].every(Number.isFinite)) throw new Error("Mittens returned malformed search statistics.")

    const position = new Position(request.fen)
    const move = uci && uci !== "0000" ? parseUciMove(position, uci) : null
    if (uci !== "0000" && !move) throw new Error(`Mittens returned an illegal UCI move: ${uci || "empty"}.`)
    const line = rawPv.trim() ? parseUciPv(new Position(request.fen), rawPv.trim().split(/\\s+/)) : move ? [move] : []
    const ms = Math.max(0, Number(rawMs) || performance.now() - startedAt)
    const nps = ms > 0 ? Math.round(nodes * 1000 / ms) : undefined
    if (depth > 0) post({ id: request.id, type: "info", depth, score, nodes, line, nps })
    post({ id: request.id, type: "done", move, score, line, nodes, ms, nps })
  } catch (error) {
    post({ id: request.id, type: "error", message: error instanceof Error ? error.message : String(error) })
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data
  if (request.type === "stockfish-load") {
    void loadStockfish(request)
    return
  }
  if (request.type === "mittens-load") {
    void loadMittens(request.id).catch(() => undefined)
    return
  }
  if (request.type === "mittens-search") {
    void searchMittens(request)
    return
  }

  try {
    const startedAt = performance.now()
    if (request.type === "stockfish-search") {
      if (!stockfish) throw new Error("Load a compatible .nnue network before choosing Stockfish.")
      activeStockfishSearch = { id: request.id, fen: request.fen, startedAt, score: 0, nodes: 0, line: [] }
      stockfish.uci(`position fen ${request.fen}`)
      const depth = Math.max(1, Math.min(30, Math.floor(request.depth)))
      const timeMs = Number.isFinite(request.timeMs) ? Math.max(1, Math.min(120000, Math.floor(request.timeMs!))) : null
      stockfish.uci(`go depth ${depth}${timeMs === null ? "" : ` movetime ${timeMs}`}`)
    } else if (request.type === "search") {
      engine.evaluationMode = request.evalMode ?? "classical"
      engine.nnueModel = request.model ?? null
      const position = rebuild(request.fen, request.moves)
      const result = engine.search(position, request.depth, request.timeMs, (depth, score, nodes, line, stats) =>
        post({ id: request.id, type: "info", depth, score, nodes, line, seldepth: stats.seldepth, nps: stats.nps, stats }),
      )
      post({ id: request.id, type: "done", move: result.move, score: result.score, line: result.line, nodes: result.nodes, ms: result.stats?.ms ?? performance.now() - startedAt, seldepth: result.stats?.seldepth, nps: result.stats?.nps, stats: result.stats })
    } else if (request.type === "mate-search") {
      const position = new Position(request.fen)
      const result = engine.searchForcedMate(position, request.maxMateMoves, request.timeMs, request.nodeLimit)
      post({ id: request.id, type: "mate-search", ...result })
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

post({ id: 0, type: "worker-status", status: "ready" })

if (!self.crossOriginIsolated || typeof SharedArrayBuffer === "undefined") {
  post({
    id: 0,
    type: "stockfish-status",
    status: "error",
    message: "Stockfish 19's threaded WASM build requires cross-origin isolation and SharedArrayBuffer. KC0 and Mittens remain available in this app container.",
  })
}
