import { exportPgn, moveUci, parsePgn, Position, START_FEN, type Move } from "./engine"
import type { MatchRecord } from "./persistence"

export type ArenaSideEngine = "kc0" | "stockfish" | "mittens"
export type ArenaMatchMode = "kc0-stockfish" | "stockfish-stockfish" | "kc0-kc0" | "kc0-mittens" | "mittens-mittens"
export type ArenaSearchResult = { move: Move | null; score: number; line: Move[]; nodes: number; ms: number; depth: number }
export type ArenaSearch = (fen: string, engine: ArenaSideEngine, depth: number, timeMs: number) => Promise<ArenaSearchResult>

export const ARENA_DEFAULT_DEPTH = 5
export const ARENA_DEFAULT_MOVE_TIME_MS = 250
export const ARENA_MAX_PLIES = 160

export function challengeProgress(records: MatchRecord[]) {
  let streak = 0
  let best = 0
  let wins = 0
  let draws = 0
  let losses = 0
  const seriesId = records.find((record) => record.challengeAttempt)?.challengeSeriesId
  for (const match of [...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (!match.challengeAttempt || match.challengeSeriesId !== seriesId || !match.verified || !match.completed || !match.kc0Color || match.result === "*") continue
    if (match.result === "1/2-1/2") { draws++; continue }
    const kc0Won = (match.kc0Color === "w") === (match.result === "1-0")
    if (kc0Won) { streak++; wins++; best = Math.max(best, streak) }
    else { streak = 0; losses++ }
  }
  return { streak, best, wins, draws, losses }
}

function arenaEngineName(engine: ArenaSideEngine, depth: number) {
  if (engine === "stockfish") return "Stockfish 19 WASM"
  if (engine === "mittens") return "Mittens 0.8 WASM"
  return `KC0 V4.1 · depth ${depth}`
}

const OPENINGS = [
  { name: "Open game", pgn: "1. e4 e5" },
  { name: "Queen's pawn", pgn: "1. d4 d5" },
  { name: "English opening", pgn: "1. c4 e5" },
  { name: "Réti setup", pgn: "1. Nf3 d5" },
]

export type ArenaRunOptions = {
  games: number
  mode: ArenaMatchMode
  challenge: boolean
  challengeStartIndex: number
  challengeSeriesId: string
  tournamentId: string
  depth: number
  timeMs: number
  openingSet: "balanced" | "open-game"
  networkName: string
  networkFingerprint: string
  onProgress: (message: string) => void
  cancelled: () => boolean
}

function openingPosition(openingIndex: number, openingSet: "balanced" | "open-game") {
  const choices = openingSet === "open-game" ? [OPENINGS[0]] : OPENINGS
  const opening = choices[openingIndex % choices.length]
  const parsed = parsePgn(opening.pgn)
  const position = new Position(START_FEN)
  for (const move of parsed.moves) position.push(move)
  return { opening, moves: parsed.moves, position }
}

export async function runArena(options: ArenaRunOptions, search: ArenaSearch): Promise<MatchRecord[]> {
  const gameCount = Math.max(1, Math.min(options.challenge ? 1 : 8, Math.floor(options.games)))
  const depth = Math.max(1, Math.min(10, Math.floor(options.depth)))
  const timeMs = Math.max(50, Math.min(30_000, Math.floor(options.timeMs)))
  const openingSet = options.challenge ? "balanced" : options.openingSet
  const records: MatchRecord[] = []
  for (let gameIndex = 0; gameIndex < gameCount; gameIndex++) {
    const sequenceIndex = options.challenge ? options.challengeStartIndex : gameIndex
    const openingIndex = openingSet === "open-game" ? 0 : sequenceIndex % OPENINGS.length
    const { opening, moves: openingMoves, position } = openingPosition(openingIndex, openingSet)
    const kc0Color = options.mode === "kc0-stockfish" || options.mode === "kc0-mittens" ? (sequenceIndex % 2 === 0 ? "w" : "b") : null
    const engines: Record<"w" | "b", ArenaSideEngine> = options.mode === "kc0-stockfish"
      ? { w: kc0Color === "w" ? "kc0" : "stockfish", b: kc0Color === "b" ? "kc0" : "stockfish" }
      : options.mode === "kc0-mittens"
        ? { w: kc0Color === "w" ? "kc0" : "mittens", b: kc0Color === "b" ? "kc0" : "mittens" }
        : options.mode === "stockfish-stockfish"
          ? { w: "stockfish", b: "stockfish" }
          : options.mode === "mittens-mittens"
            ? { w: "mittens", b: "mittens" }
            : { w: "kc0", b: "kc0" }
    const fullMoves = [...openingMoves]
    const searchLog: MatchRecord["searchLog"] = []
    let errorMessage: string | undefined
    options.onProgress(`Game ${gameIndex + 1}/${gameCount} · ${opening.name} · depth ${depth} · ${timeMs} ms/move`)

    while (!position.result() && fullMoves.length < ARENA_MAX_PLIES) {
      if (options.cancelled()) {
        errorMessage = "Stopped by user; partial game retained and excluded from verified statistics."
        break
      }
      const side = position.side as "w" | "b"
      const engine = engines[side]
      const beforeFen = position.fen()
      try {
        const result = await search(beforeFen, engine, depth, timeMs)
        if (!result.move) {
          if (!position.result()) errorMessage = `${arenaEngineName(engine, depth)} returned no move in a non-terminal position.`
          break
        }
        const move = position.legalMoves().find((candidate) => moveUci(candidate) === moveUci(result.move!))
        if (!move) {
          errorMessage = `${arenaEngineName(engine, depth)} returned an illegal move; game rejected.`
          break
        }
        searchLog.push({ ply: fullMoves.length + 1, side, engine, move: moveUci(move), score: result.score, depth: result.depth, nodes: result.nodes, ms: result.ms })
        position.push(move)
        fullMoves.push(move)
        options.onProgress(`Game ${gameIndex + 1}/${gameCount} · ply ${fullMoves.length} · ${arenaEngineName(engine, depth)} ${moveUci(move)}`)
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : "Engine search failed."
        break
      }
    }

    const result = (position.result() ?? "*") as MatchRecord["result"]
    const completed = result !== "*" && !errorMessage
    const whiteEngine = arenaEngineName(engines.w, depth)
    const blackEngine = arenaEngineName(engines.b, depth)
    const challengeSeriesId = options.challenge ? options.challengeSeriesId : undefined
    records.push({
      id: `match-${Date.now()}-${gameIndex}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      tournamentId: options.tournamentId,
      tournamentSize: gameCount,
      pgn: exportPgn(START_FEN, fullMoves, result),
      initialFen: START_FEN,
      moves: fullMoves,
      result,
      whiteEngine,
      blackEngine,
      engineVersion: "KC0 V4.1 browser search · configured depth and per-move deadline",
      stockfishVersion: engines.w === "stockfish" || engines.b === "stockfish" ? "Stockfish 19 · source edb0d9db · WASM build f62acc0" : undefined,
      mittensVersion: engines.w === "mittens" || engines.b === "mittens" ? "Mittens 0.8.0 · browser WASM" : undefined,
      networkName: engines.w === "stockfish" || engines.b === "stockfish" ? options.networkName : undefined,
      networkFingerprint: engines.w === "stockfish" || engines.b === "stockfish" ? options.networkFingerprint : undefined,
      depth,
      timeMs,
      openingIndex,
      openingSet,
      openingName: opening.name,
      mode: options.mode,
      kc0Color,
      challengeSeriesId,
      challengeAttempt: options.challenge,
      completed,
      verified: completed && searchLog.length === fullMoves.length - openingMoves.length,
      searchLog,
      errorMessage,
    })
    if (options.cancelled()) break
  }
  return records
}
