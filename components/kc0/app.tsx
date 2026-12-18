"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { choosePolyglotMove } from "@/lib/kc0/polyglot"
import { Button } from "@/components/ui/button"
import { Board } from "@/components/kc0/board"
import { KC0Mark, KC0Wordmark } from "@/components/kc0/brand"
import {
  START_FEN, KC0_ENGINE_VERSION, ENGINE_PROFILES, Position, SearchEngine, exportPgn, moveUci, openingName, parsePgn, sameMove, sanForMove, squareName, type EngineProfile, type Move, type SearchStats,
} from "@/lib/kc0/engine"
import type { WorkerRequest, WorkerResponse } from "@/lib/kc0/worker"
import { NeuralLab } from "@/components/kc0/neural-lab"
import { MistakeReview } from "@/components/kc0/mistake-review"
import { OpponentProfilePanel } from "@/components/kc0/opponent-profile"
import { PositionalAnalysisPanel } from "@/components/kc0/positional-analysis"
import { analyzePosition } from "@/lib/kc0/positional"
import { Arena } from "@/components/kc0/arena"
import { runArena as runVerifiedArena, type ArenaMatchMode } from "@/lib/kc0/arena"
import { buildMistakeRecord } from "@/lib/kc0/learning"
import { loadPreference, replaceMistakesForGame, saveGame, savePreference, type GameRecord } from "@/lib/kc0/persistence"
import type { EvaluationMode } from "@/lib/kc0/engine"
import type { NnueModel } from "@/lib/kc0/nnue"
import type { UciOption } from "@/lib/kc0/uci"
import { allocateMoveTime, formatClock, TIME_CONTROLS } from "@/lib/kc0/time-control"
import { downloadTextFile } from "@/lib/kc0/download"

type Mode = "white" | "black" | "two" | "self"
type Algo = "alphabeta" | "mcts"
type UiTheme = "obsidian" | "midnight-purple" | "cyber-blue" | "emerald" | "classic-tournament" | "minimal-white"
type ThinkingMode = "fast" | "deep" | "maximum" | "tactical" | "strategic" | "endgame" | "neural" | "experimental"
type Req = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never

const staticEngine = new SearchEngine()
const MATE = SearchEngine.MATE

function formatScore(whiteScore: number): string {
  if (Math.abs(whiteScore) > MATE - 100) {
    const plies = MATE - Math.abs(whiteScore)
    return `${whiteScore > 0 ? "+" : "-"}M${Math.ceil(plies / 2)}`
  }
  return `${whiteScore >= 0 ? "+" : ""}${(whiteScore / 100).toFixed(2)}`
}

export function KC0App() {
  const [startFen, setStartFen] = useState(START_FEN)
  const [moves, setMoves] = useState<Move[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [pending, setPending] = useState<Move[] | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [mode, setMode] = useState<Mode>("white")
  const [algo, setAlgo] = useState<Algo>("alphabeta")
  const [engineProfile, setEngineProfile] = useState<EngineProfile>("standard")
  const [quickMoves, setQuickMoves] = useState(true)
  const [evaluationMode, setEvaluationMode] = useState<EvaluationMode>("classical")
  const [engineBackend, setEngineBackend] = useState<"kc0" | "stockfish" | "mittens">("kc0")
  const [workerStatus, setWorkerStatus] = useState<"loading" | "ready" | "error">("loading")
  const engineBackendRef = useRef<"kc0" | "stockfish" | "mittens">("kc0")
  const [stockfishStatus, setStockfishStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")
  const [mittensStatus, setMittensStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")
  const [stockfishNetworkName, setStockfishNetworkName] = useState<string | null>(null)
  const [stockfishMetadata, setStockfishMetadata] = useState<{ engineName: string | null; author: string | null; options: UciOption[]; resourceSettings: string[] } | null>(null)
  const [stockfishNetworkFingerprint, setStockfishNetworkFingerprint] = useState<string | null>(null)
  const fingerprintRequest = useRef(0)
  const [nnueModel, setNnueModel] = useState<NnueModel | null>(null)
  const [depth, setDepth] = useState(4)
  const [timeSec, setTimeSec] = useState(3)
  const [timeControlId, setTimeControlId] = useState("3+0")
  const timeControl = TIME_CONTROLS.find((control) => control.id === timeControlId) ?? TIME_CONTROLS[4]
  const [whiteClockMs, setWhiteClockMs] = useState(timeControl.initialMs)
  const [blackClockMs, setBlackClockMs] = useState(timeControl.initialMs)
  const [clockRunning, setClockRunning] = useState(false)
  const [flaggedSide, setFlaggedSide] = useState<"w" | "b" | null>(null)
  const clockedMoveCount = useRef(0)
  const clockLastTickMs = useRef<number | null>(null)
  const [busy, setBusy] = useState<null | "move" | "analyze">(null)
  const [info, setInfo] = useState<{ depth: number; score: number; nodes: number; line: string; ms?: number; nps?: number; seldepth?: number; iterationSwing?: number | null; stats?: SearchStats } | null>(null)
  const [candidateResults, setCandidateResults] = useState<{ move: Move; score: number; line: string; nodes: number }[]>([])
  const [mateDepth, setMateDepth] = useState(5)
  const [mateResult, setMateResult] = useState<{ status: "verified" | "not-found" | "incomplete"; mateMoves: number | null; searchedMateMoves: number; line: string; nodes: number; ms: number } | null>(null)
  const [hint, setHint] = useState<Move | null>(null)
  const [fenText, setFenText] = useState(START_FEN)
  const [pgnText, setPgnText] = useState("")
  const [message, setMessage] = useState("")
  const [report, setReport] = useState("")
  const [uiTheme, setUiTheme] = useState<UiTheme>("obsidian")
  const [thinkingMode, setThinkingMode] = useState<ThinkingMode>("deep")
  const [boardTheme, setBoardTheme] = useState<"sage" | "slate" | "sand">("sage")
  const [pieceSet, setPieceSet] = useState<"neo" | "classic" | "provided">("neo")
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [soundVolume, setSoundVolume] = useState(45)
  const [soundTheme, setSoundTheme] = useState<"soft" | "classic" | "arcade">("soft")
  const [soundCategory, setSoundCategory] = useState<"all" | "captures" | "alerts">("all")
  const [animationsEnabled, setAnimationsEnabled] = useState(true)
  const [polyglotBook, setPolyglotBook] = useState<{ name: string; data: ArrayBuffer } | null>(null)
  const [bookEnabled, setBookEnabled] = useState(true)
  const previousMoveCount = useRef(0)
  const savedResultKey = useRef<string | null>(null)
  const arenaCancelled = useRef(false)
  const [reviewRevision, setReviewRevision] = useState(0)

  const applyTheme = (next: UiTheme) => {
    setUiTheme(next)
    document.documentElement.dataset.theme = next
    void savePreference("kc0-theme", next)
  }

  const toggleTheme = () => applyTheme(uiTheme === "minimal-white" ? "obsidian" : "minimal-white")

  useEffect(() => {
    let active = true
    void Promise.all([
      loadPreference<UiTheme>("kc0-theme", "obsidian"),
      loadPreference("kc0-board-theme", "sage" as const),
      loadPreference<"neo" | "classic" | "provided">("kc0-piece-set", "neo"),
      loadPreference("kc0-sound-enabled", false),
      loadPreference("kc0-sound-volume", 45),
      loadPreference("kc0-sound-theme", "soft" as const),
      loadPreference("kc0-sound-category", "all" as const),
      loadPreference("kc0-animations-enabled", true),
    ]).then(([theme, board, pieces, sound, volume, soundStyle, category, animations]) => {
      if (!active) return
      setUiTheme(theme)
      document.documentElement.dataset.theme = theme
      setBoardTheme(board)
      const nextPieceSet = pieces === "provided" ? "neo" : pieces
      setPieceSet(nextPieceSet)
      if (pieces === "provided") void savePreference("kc0-piece-set", nextPieceSet)
      setSoundEnabled(sound)
      setSoundVolume(volume)
      setSoundTheme(soundStyle)
      setSoundCategory(category)
      setAnimationsEnabled(animations)
      document.documentElement.dataset.animations = animations ? "on" : "off"
    }).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not load saved KC0 preferences.")
    })
    return () => { active = false }
  }, [])

  const applyThinkingMode = (value: ThinkingMode) => {
    setThinkingMode(value)
    const presets: Record<ThinkingMode, { profile: EngineProfile; algo: Algo; depth: number; timeSec: number; evaluation: EvaluationMode }> = {
      fast: { profile: "lite", algo: "alphabeta", depth: 2, timeSec: 1, evaluation: "classical" },
      deep: { profile: "standard", algo: "alphabeta", depth: 5, timeSec: 6, evaluation: "classical" },
      maximum: { profile: "maximum", algo: "alphabeta", depth: 8, timeSec: 15, evaluation: "classical" },
      tactical: { profile: "maximum", algo: "alphabeta", depth: 7, timeSec: 10, evaluation: "classical" },
      strategic: { profile: "standard", algo: "mcts", depth: 5, timeSec: 4, evaluation: "classical" },
      endgame: { profile: "maximum", algo: "alphabeta", depth: 8, timeSec: 8, evaluation: "classical" },
      neural: { profile: "standard", algo: "alphabeta", depth: 4, timeSec: 5, evaluation: "neural" },
      experimental: { profile: "maximum", algo: "mcts", depth: 5, timeSec: 4, evaluation: "hybrid" },
    }
    const preset = presets[value]
    setEngineProfile(preset.profile)
    setAlgo(preset.algo)
    setDepth(preset.depth)
    setTimeSec(preset.timeSec)
    setEvaluationMode(preset.evaluation)
    engineBackendRef.current = "kc0"
    setEngineBackend("kc0")
  }

  const workerRef = useRef<Worker | null>(null)
  const nextId = useRef(1)
  const handlers = useRef(new Map<number, (r: WorkerResponse) => void>())
  const activeId = useRef(0)
  const stockfishNetworkRef = useRef<ArrayBuffer | null>(null)

  const createWorker = useCallback((network?: ArrayBuffer, initializeMittens = false) => {
    setWorkerStatus("loading")
    let worker: Worker
    try {
      worker = new Worker("/workers/kc0-worker.js", { type: "module" })
    } catch (error) {
      setWorkerStatus("error")
      setMessage(error instanceof Error ? `KC0 engine worker could not start: ${error.message}` : "KC0 engine worker could not start.")
      return null
    }
    const failWorker = (reason: string) => {
      worker.terminate()
      if (workerRef.current === worker) workerRef.current = null
      setWorkerStatus("error")
      setStockfishStatus("error")
      setMittensStatus("error")
      for (const [id, handler] of handlers.current) handler({ id, type: "error", message: reason })
      handlers.current.clear()
      setBusy(null)
      setMessage(reason)
    }
    worker.onerror = (event) => failWorker(event.message || "KC0 engine worker crashed during initialization or search.")
    worker.onmessageerror = () => failWorker("KC0 engine worker sent a message that the app could not read.")
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      if (event.data.type === "worker-status") {
        if (event.data.status === "error") failWorker(event.data.message ?? "KC0 engine worker could not initialize.")
        else setWorkerStatus("ready")
        return
      }
      if (event.data.type === "mittens-status") {
        setMittensStatus(event.data.status)
        if (event.data.status === "error") {
          const reason = event.data.message ?? "Mittens browser WASM could not load."
          if (engineBackendRef.current === "mittens") {
            engineBackendRef.current = "kc0"
            setEngineBackend("kc0")
            setMessage(`${reason} KC0 is active as the fallback.`)
          } else setMessage(reason)
        } else if (event.data.status === "ready") setMessage("")
        return
      }
      if (event.data.type === "stockfish-metadata") {
        setStockfishMetadata({ engineName: event.data.engineName, author: event.data.author, options: event.data.options, resourceSettings: event.data.resourceSettings })
        return
      }
      if (event.data.type === "stockfish-status") {
        setStockfishStatus(event.data.status)
        if (event.data.status === "error") {
          const reason = event.data.message ?? "Stockfish could not load this network."
          if (engineBackendRef.current === "stockfish") {
            engineBackendRef.current = "kc0"
            setEngineBackend("kc0")
            setInfo(null)
            setMessage(`${reason} KC0 is active as the fallback.`)
          } else setMessage(reason)
          handlers.current.get(event.data.id)?.(event.data)
        } else if (event.data.status === "ready") setMessage("")
        return
      }
      handlers.current.get(event.data.id)?.(event.data)
    }
    workerRef.current = worker
    setStockfishStatus(network ? "loading" : "idle")
    setMittensStatus(initializeMittens ? "loading" : "idle")
    if (network) {
      const copy = network.slice(0)
      worker.postMessage({ id: nextId.current++, type: "stockfish-load", network: copy }, [copy])
    }
    if (initializeMittens) worker.postMessage({ id: nextId.current++, type: "mittens-load" })
    return worker
  }, [])

  useEffect(() => {
    createWorker()
    return () => workerRef.current?.terminate()
  }, [createWorker])

  const loadMittensEngine = useCallback(() => {
    if (mittensStatus === "ready" || mittensStatus === "loading") return
    const id = nextId.current++
    setMittensStatus("loading")
    setMessage("Loading Mittens browser WASM and running its legal-move handshake…")
    workerRef.current?.postMessage({ id, type: "mittens-load" })
  }, [mittensStatus])

  const loadStockfishNetwork = useCallback((network: ArrayBuffer, fileName: string) => {
    stockfishNetworkRef.current = network.slice(0)
    setStockfishNetworkName(fileName)
    setStockfishMetadata(null)
    setStockfishNetworkFingerprint(null)
    const requestNumber = ++fingerprintRequest.current
    void crypto.subtle.digest("SHA-256", network).then((digest) => {
      if (fingerprintRequest.current !== requestNumber) return
      const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
      setStockfishNetworkFingerprint(fingerprint)
    }).catch(() => {
      if (fingerprintRequest.current === requestNumber) setMessage("Stockfish loaded, but SHA-256 network identification is unavailable; arena and challenge remain disabled.")
    })
    setMessage("")
    workerRef.current?.terminate()
    handlers.current.clear()
    createWorker(stockfishNetworkRef.current, engineBackendRef.current === "mittens")
  }, [createWorker])

  const pos = useMemo(() => {
    const p = new Position(startFen)
    for (const m of moves) p.push(m)
    return p
  }, [startFen, moves])

  const sanList = useMemo(() => {
    const p = new Position(startFen)
    return moves.map((m) => {
      const s = sanForMove(p, m)
      p.push(m)
      return s
    })
  }, [startFen, moves])

  const result = useMemo(() => pos.result(), [pos])
  const legal = useMemo(() => pos.legalMoves(), [pos])
  const targets = useMemo(() => (selected === null ? [] : legal.filter((m) => m.frm === selected)), [legal, selected])
  const staticEval = useMemo(() => staticEngine.evaluateWhite(pos), [pos])
  const positionalAnalysis = useMemo(() => analyzePosition(pos), [pos])
  const profileSettings = ENGINE_PROFILES[engineProfile]
  const searchDepth = Math.min(depth, profileSettings.maxDepth)
  const searchTimeMs = Math.min(timeSec * 1000, profileSettings.maxTimeMs)
  const lastMove = moves.length ? moves[moves.length - 1] : null
  const checkmatedSquare = pos.kingSquare(pos.side)
  const remainingClockMs = pos.side === "w" ? whiteClockMs : blackClockMs
  const moveTimeMs = allocateMoveTime({
    remainingMs: remainingClockMs,
    incrementMs: timeControl.incrementMs,
    legalMoveCount: legal.length,
    inCheck: pos.inCheck(),
    tacticalInstability: Math.min(1, Math.abs(info?.iterationSwing ?? 0) / 250),
    profileCapMs: Math.min(searchTimeMs, profileSettings.maxTimeMs),
  })

  useEffect(() => {
    const previousCount = clockedMoveCount.current
    clockedMoveCount.current = moves.length
    if (moves.length > previousCount) {
      setClockRunning(true)
      const increment = timeControl.incrementMs
      if (increment > 0) {
        if (pos.side === "b") setWhiteClockMs((clock) => clock + increment)
        else setBlackClockMs((clock) => clock + increment)
      }
    }
  }, [moves.length, pos.side, timeControl.incrementMs])

  useEffect(() => {
    if (!clockRunning || result || flaggedSide) {
      clockLastTickMs.current = null
      return
    }
    clockLastTickMs.current ??= Date.now()
    const timer = window.setInterval(() => {
      const now = Date.now()
      const elapsedMs = Math.max(1, now - (clockLastTickMs.current ?? now))
      clockLastTickMs.current = now
      if (pos.side === "w") {
        const next = Math.max(0, whiteClockMs - elapsedMs)
        setWhiteClockMs(next)
        if (next === 0) setFlaggedSide("w")
      } else {
        const next = Math.max(0, blackClockMs - elapsedMs)
        setBlackClockMs(next)
        if (next === 0) setFlaggedSide("b")
      }
    }, 200)
    return () => window.clearInterval(timer)
  }, [blackClockMs, clockRunning, flaggedSide, pos.side, result, whiteClockMs])

  useEffect(() => {
    const previousCount = previousMoveCount.current
    previousMoveCount.current = moves.length
    if (!soundEnabled || moves.length !== previousCount + 1 || !lastMove) return
    const captured = lastMove.enPassant || !!pos.capturedStack[pos.capturedStack.length - 1]
    const alertCue = lastMove.castle || lastMove.promotion || pos.inCheck()
    if (soundCategory === "captures" && !captured) return
    if (soundCategory === "alerts" && !alertCue) return
    const AudioContextConstructor = window.AudioContext
    if (!AudioContextConstructor) return
    const context = new AudioContextConstructor()
    void context.resume().catch(() => undefined)
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = soundTheme === "arcade" ? "square" : soundTheme === "classic" ? "sine" : "triangle"
    oscillator.frequency.value = lastMove.castle ? 440 : lastMove.promotion ? 760 : pos.inCheck() ? 640 : captured ? 350 : 500
    gain.gain.setValueAtTime(0.0001, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.045 * soundVolume / 100, context.currentTime + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + (captured ? 0.16 : 0.095))
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + (captured ? 0.16 : 0.095))
    oscillator.onended = () => void context.close()
  }, [lastMove, moves.length, pos, soundCategory, soundEnabled, soundTheme, soundVolume])

  useEffect(() => {
    if (!result) return
    const key = `${startFen}|${result}|${moves.map(moveUci).join(" ")}`
    if (savedResultKey.current === key) return
    savedResultKey.current = key
    const engineLabel = engineBackend === "stockfish" ? `Stockfish 19 · ${stockfishNetworkName ?? "loaded network"}` : engineBackend === "mittens" ? "Mittens 0.8 · browser WASM" : `KC0 V4.1 · core ${KC0_ENGINE_VERSION}`
    const players = mode === "self" ? { white: engineLabel, black: engineLabel } : mode === "two" ? { white: "White", black: "Black" } : mode === "white" ? { white: "Player", black: engineLabel } : { white: engineLabel, black: "Player" }
    const reviewPosition = new Position(startFen)
    const reviewPlies: number[] = []
    moves.forEach((move, index) => {
      if (mode === "two" || mode === "self" || (mode === "white" && reviewPosition.side === "b") || (mode === "black" && reviewPosition.side === "w")) reviewPlies.push(index + 1)
      reviewPosition.push(move)
    })
    const game: GameRecord = {
      id: `game-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      createdAt: new Date().toISOString(),
      initialFen: startFen,
      moves: [...moves],
      result,
      pgn: exportPgn(startFen, moves, result),
      white: players.white,
      black: players.black,
      engineVersion: `${engineLabel} · ${engineProfile} · depth ${searchDepth}${stockfishNetworkFingerprint ? ` · SHA-256 ${stockfishNetworkFingerprint}` : ""}`,
      reviewStatus: "pending-reference",
      source: "board",
      reviewPlies,
    }
    void saveGame(game).then(() => setReviewRevision((revision) => revision + 1)).catch((error) => setMessage(error instanceof Error ? `Game completed but could not be saved: ${error.message}` : "Game completed but could not be saved."))
  }, [engineBackend, engineProfile, mode, moves, result, searchDepth, startFen, stockfishNetworkFingerprint, stockfishNetworkName])

  const status = result
    ? result === "1/2-1/2"
      ? "Draw"
      : result === "1-0"
        ? "White wins by checkmate"
        : "Black wins by checkmate"
    : `${pos.side === "w" ? "White" : "Black"} to move${pos.inCheck() ? " — check" : ""}`

  const engineTurn =
    !result && !flaggedSide && ((mode === "white" && pos.side === "b") || (mode === "black" && pos.side === "w") || mode === "self")

  const request = useCallback((req: Req, onInfo?: (r: WorkerResponse) => void) => {
    return new Promise<WorkerResponse>((resolve) => {
      const id = nextId.current++
      const worker = workerRef.current
      if (!worker) {
        resolve({ id, type: "error", message: "KC0 engine worker is unavailable. Reload the app and try again." })
        return
      }
      activeId.current = id
      handlers.current.set(id, (r) => {
        if (r.type === "info") onInfo?.(r)
        else {
          handlers.current.delete(id)
          resolve(r)
        }
      })
      worker.postMessage({ ...req, id } as WorkerRequest)
    })
  }, [])

  const cancel = useCallback(() => {
    for (const [id, handler] of handlers.current) handler({ id, type: "error", message: "Search cancelled by the user." })
    handlers.current.clear()
    workerRef.current?.terminate()
    createWorker(stockfishNetworkRef.current ?? undefined, engineBackendRef.current === "mittens")
    activeId.current = 0
    setBusy(null)
  }, [createWorker])

  const lineToSan = useCallback(
    (line: Move[]) => {
      const p = pos.copy()
      const out: string[] = []
      for (const m of line) {
        if (!p.legalMoves().some((x) => sameMove(x, m))) break
        out.push(sanForMove(p, m))
        p.push(m)
      }
      return out.join(" ")
    },
    [pos],
  )

  const search = useCallback(
    async (purpose: "move" | "analyze") => {
      if (busy || (purpose === "move" && flaggedSide)) return
      if (purpose === "move") setClockRunning(true)
      if (purpose === "move" && bookEnabled && polyglotBook) {
        try {
          const bookMove = choosePolyglotMove(pos.fen(), polyglotBook.data, pos.legalMoves())
          if (bookMove) {
            setHint(null)
            setInfo({ depth: 0, score: staticEval, nodes: 0, line: `Polyglot book · ${moveUci(bookMove)}` })
            setMoves((previous) => [...previous, bookMove])
            setMessage(`Book move: ${moveUci(bookMove)} · ${polyglotBook.name}`)
            return
          }
        } catch (error) {
          setMessage(error instanceof Error ? `Opening book error: ${error.message}` : "Opening book could not be read.")
        }
      }
      if (engineBackend === "stockfish" && stockfishStatus !== "ready") {
        setMessage("Load a Stockfish .nnue network in Neural Lab before searching.")
        return
      }
      if (engineBackend === "mittens" && mittensStatus !== "ready") {
        loadMittensEngine()
        setMessage("Wait for Mittens browser WASM to finish its legal-move handshake.")
        return
      }
      setBusy(purpose)
      setHint(null)
      setInfo(null)
      const side = pos.side
      const toWhite = (s: number) => (side === "w" ? s : -s)
      let completedDepth = 0
      const req: Req = engineBackend === "stockfish"
        ? { type: "stockfish-search", fen: pos.fen(), depth: searchDepth, timeMs: purpose === "move" ? moveTimeMs : searchTimeMs }
        : engineBackend === "mittens"
          ? { type: "mittens-search", fen: pos.fen(), depth: searchDepth, timeMs: purpose === "move" ? moveTimeMs : searchTimeMs }
          : algo === "mcts"
          ? { type: "mcts", fen: startFen, moves, sims: purpose === "move" && quickMoves ? 24 : Math.max(60, searchDepth * profileSettings.mctsSimulationsPerDepth), evalMode: evaluationMode, model: nnueModel }
          : { type: "search", fen: startFen, moves, depth: searchDepth, timeMs: purpose === "move" ? moveTimeMs : searchTimeMs, evalMode: evaluationMode, model: nnueModel }
      let previousIterationScore: number | null = null
      let iterationSwing: number | null = null
      const res = await request(req, (r) => {
        if (r.type === "info") {
          completedDepth = r.depth
          const whiteScore = toWhite(r.score)
          iterationSwing = previousIterationScore === null ? null : Math.abs(whiteScore - previousIterationScore)
          previousIterationScore = whiteScore
          setInfo({ depth: r.depth, score: whiteScore, nodes: r.nodes, line: lineToSan(r.line), nps: r.nps, seldepth: r.seldepth, iterationSwing, stats: r.stats })
        }
      })
      setBusy(null)
      if (res.type !== "done") {
        if (res.type === "error") setMessage(res.message)
        return
      }
      setInfo({
        depth: engineBackend === "kc0" ? (algo === "mcts" ? 0 : res.stats?.depth ?? 0) : completedDepth,
        score: toWhite(res.score),
        nodes: res.nodes,
        line: lineToSan(res.line),
        ms: res.ms,
        nps: res.nps ?? res.stats?.nps,
        seldepth: res.seldepth ?? res.stats?.seldepth,
        iterationSwing,
        stats: res.stats,
      })
      if (!res.move) return
      if (purpose === "analyze") setHint(res.move)
      else {
        setSelected(null)
        setMoves((prev) => [...prev, res.move as Move])
      }
    },
    [algo, bookEnabled, busy, depth, engineBackend, engineProfile, evaluationMode, flaggedSide, lineToSan, loadMittensEngine, mittensStatus, moves, nnueModel, polyglotBook, pos, profileSettings, quickMoves, request, searchDepth, searchTimeMs, moveTimeMs, startFen, staticEval, stockfishStatus, timeSec],
  )

  useEffect(() => {
    setCandidateResults([])
    setMateResult(null)
  }, [moves, startFen])

  const verifyMate = useCallback(async () => {
    if (busy || result) return
    setBusy("analyze")
    setMateResult(null)
    try {
      const response = await request({ type: "mate-search", fen: pos.fen(), maxMateMoves: mateDepth, timeMs: 5_000, nodeLimit: 500_000 })
      if (response.type !== "mate-search") throw new Error(response.type === "error" ? response.message : "Mate verification ended unexpectedly.")
      setMateResult({ ...response, line: lineToSan(response.line) })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mate verification could not be completed.")
    } finally {
      setBusy(null)
    }
  }, [busy, lineToSan, mateDepth, pos, request, result])

  const compareCandidates = useCallback(async () => {
    if (busy || result || !legal.length) return
    if (engineBackend === "stockfish" && stockfishStatus !== "ready") {
      setMessage("Load a compatible Stockfish network before candidate analysis.")
      return
    }
    if (engineBackend === "mittens" && mittensStatus !== "ready") {
      loadMittensEngine()
      setMessage("Wait for Mittens browser WASM to finish its legal-move handshake.")
      return
    }
    setBusy("analyze")
    setCandidateResults([])
    const results: { move: Move; score: number; line: string; nodes: number }[] = []
    const rootSide = pos.side
      const candidateDepth = Math.min(searchDepth, 5)
      const candidateMoves = legal.map((move) => {
        const child = pos.copy()
        child.push(move)
        const whiteStatic = staticEngine.evaluateWhite(child)
        return { move, orderingScore: rootSide === "w" ? whiteStatic : -whiteStatic }
      }).sort((a, b) => b.orderingScore - a.orderingScore).slice(0, 6).map(({ move }) => move)
      try {
        for (const move of candidateMoves) {

        const child = pos.copy()
        child.push(move)
        let whiteScore: number
        let nodes = 0
        let continuation: Move[] = []
        const terminal = child.result()
        if (terminal) whiteScore = terminal === "1-0" ? SearchEngine.MATE : terminal === "0-1" ? -SearchEngine.MATE : 0
        else {
          const req: Req = engineBackend === "stockfish"
            ? { type: "stockfish-search", fen: child.fen(), depth: candidateDepth, timeMs: 350 }
            : engineBackend === "mittens"
              ? { type: "mittens-search", fen: child.fen(), depth: candidateDepth, timeMs: 350 }
              : { type: "search", fen: child.fen(), moves: [], depth: candidateDepth, timeMs: 350, evalMode: evaluationMode, model: nnueModel }
          const response = await request(req)
          if (response.type !== "done") throw new Error(response.type === "error" ? response.message : "Candidate search ended unexpectedly.")
          whiteScore = child.side === "w" ? response.score : -response.score
          nodes = response.nodes
          continuation = response.line
        }
        const score = rootSide === "w" ? whiteScore : -whiteScore
        results.push({ move, score, nodes, line: lineToSan([move, ...continuation]) })
        results.sort((a, b) => rootSide === "w" ? b.score - a.score : a.score - b.score)
        setCandidateResults([...results])
        setMessage(`Candidate analysis ${results.length}/6 · ${sanForMove(pos, move)} · ${formatScore(whiteScore)} white perspective`)
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Candidate analysis could not be completed.")
    } finally {
      setBusy(null)
    }
  }, [busy, engineBackend, evaluationMode, legal, lineToSan, loadMittensEngine, mittensStatus, nnueModel, pos, request, result, searchDepth, stockfishStatus])

  useEffect(() => {
    if (engineTurn && !busy && !pending) {
      const t = setTimeout(() => search("move"), 0)
      return () => clearTimeout(t)
    }
  }, [engineTurn, busy, pending, search])

  const onSquare = (sq: number) => {
    if (result || flaggedSide || busy === "move" || engineTurn) return
    setClockRunning(true)
    const mv = targets.filter((m) => m.to === sq)
    if (mv.length) {
      if (mv.length > 1) setPending(mv)
      else {
        setMoves((p) => [...p, mv[0]])
        setSelected(null)
        setHint(null)
      }
      return
    }
    const piece = pos.board[sq]
    const own = piece && (pos.side === "w" ? piece === piece.toUpperCase() : piece === piece.toLowerCase())
    setSelected(own && sq !== selected ? sq : null)
  }

  const choosePromotion = (m: Move) => {
    setMoves((p) => [...p, m])
    setPending(null)
    setSelected(null)
    setHint(null)
  }

  const reset = (fen = START_FEN, ms: Move[] = []) => {
    savedResultKey.current = null
    cancel()
    setStartFen(fen)
    setFenText(fen)
    clockedMoveCount.current = ms.length
    setMoves(ms)
    setWhiteClockMs(timeControl.initialMs)
    setBlackClockMs(timeControl.initialMs)
    setClockRunning(false)
    setFlaggedSide(null)
    setSelected(null)
    setPending(null)
    setHint(null)
    setInfo(null)
    setMessage("")
  }

  const undo = () => {
    cancel()
    setPending(null)
    setHint(null)
    setSelected(null)
    // In engine modes undo both the engine reply and the human move.
    const n = (mode === "white" || mode === "black") && !engineTurn && moves.length >= 2 ? 2 : 1
    setMoves((p) => p.slice(0, Math.max(0, p.length - n)))
  }

  const loadFen = () => {
    try {
      new Position(fenText)
      reset(fenText.trim())
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Invalid FEN")
    }
  }

  const loadPgn = () => {
    try {
      const parsed = parsePgn(pgnText)
      setMode("two")
      reset(parsed.fen, parsed.moves)
      setMessage(`Loaded ${parsed.moves.length} plies`)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Invalid PGN")
    }
  }

  const loadPolyglotBook = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ""
    if (!file) return
    if (file.size === 0 || file.size > 32 * 1024 * 1024 || file.size % 16 !== 0) {
      setMessage("Polyglot books must be non-empty .bin files of 16-byte records, up to 32 MB.")
      return
    }
    try {
      const data = await file.arrayBuffer()
      setPolyglotBook({ name: file.name, data })
      setBookEnabled(true)
      setMessage(`Loaded Polyglot book: ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`)
    } catch {
      setMessage("Could not read the selected opening book.")
    }
  }

  const analyzeGame = useCallback(async (game: GameRecord) => {
    if (stockfishStatus !== "ready" || !stockfishNetworkFingerprint) throw new Error("Load a compatible Stockfish .nnue network and wait for its SHA-256 fingerprint before requesting reference analysis.")
    if (busy) throw new Error("Wait for the current engine search to finish first.")
    setBusy("analyze")
    const referenceEngine = `Stockfish 19 WASM · ${stockfishNetworkName ?? "loaded network"} · SHA-256 ${stockfishNetworkFingerprint} · depth 8 / 350 ms`
    const position = new Position(game.initialFen)
    const mistakes = []
    try {
      const reviewPlies = new Set(game.reviewPlies ?? game.moves.map((_, index) => index + 1))
      if (!reviewPlies.size) throw new Error("This game has no KC0-controlled moves to analyze.")
      let reviewedPlies = 0
      for (let index = 0; index < game.moves.length; index++) {
        const chosenMove = game.moves[index]
        const legalMove = position.legalMoves().find((move) => sameMove(move, chosenMove))
        if (!legalMove) throw new Error(`Stored move ${index + 1} is illegal; this game cannot be analyzed safely.`)
        if (!reviewPlies.has(index + 1)) { position.push(legalMove); continue }
        reviewedPlies++
        const mover = position.side
        const before = await request({ type: "stockfish-search", fen: position.fen(), depth: 8, timeMs: 350 })
        if (before.type !== "done") throw new Error(before.type === "error" ? before.message : "Stockfish reference search stopped unexpectedly.")
        if (!before.move) throw new Error(`Stockfish returned no legal candidate on ply ${index + 1}.`)
        const bestEvaluationBeforeWhite = mover === "w" ? before.score : -before.score
        const after = position.copy()
        after.push(legalMove)
        let evaluationAfterWhite: number
        const terminal = after.result()
        if (terminal) evaluationAfterWhite = terminal === "1-0" ? SearchEngine.MATE : terminal === "0-1" ? -SearchEngine.MATE : 0
        else {
          const afterSearch = await request({ type: "stockfish-search", fen: after.fen(), depth: 8, timeMs: 350 })
          if (afterSearch.type !== "done") throw new Error(afterSearch.type === "error" ? afterSearch.message : "Stockfish continuation search stopped unexpectedly.")
          evaluationAfterWhite = after.side === "w" ? afterSearch.score : -afterSearch.score
        }
        const record = buildMistakeRecord({
          gameId: game.id,
          ply: index + 1,
          position: position.copy(),
          chosenMove: legalMove,
          evaluationBeforeWhite: bestEvaluationBeforeWhite,
          evaluationAfterWhite,
          bestMove: before.move,
          bestContinuation: before.line.length ? before.line : [before.move],
          bestEvaluationBeforeWhite,
          referenceEngine,
        })
        if (record) mistakes.push(record)
        position.push(legalMove)
        setMessage(`Reference analysis ${reviewedPlies}/${reviewPlies.size} KC0 plies · ${mistakes.length} qualifying positions`)
      }
      await replaceMistakesForGame(game.id, mistakes)
      await saveGame({ ...game, reviewStatus: "reviewed", referenceEngine })
      setReviewRevision((revision) => revision + 1)
      return mistakes.length
    } finally {
      setBusy(null)
    }
  }, [busy, request, stockfishNetworkFingerprint, stockfishNetworkName, stockfishStatus])

  const runArenaTournament = useCallback(async (options: { games: number; mode: ArenaMatchMode; challenge: boolean; challengeStartIndex: number; challengeSeriesId: string; tournamentId: string; depth: number; timeMs: number; openingSet: "balanced" | "open-game"; networkFingerprint: string }) => {
    if (busy) throw new Error("Wait for the current search to finish before starting an arena match.")
    const requiresStockfish = options.mode === "kc0-stockfish" || options.mode === "stockfish-stockfish"
    const requiresMittens = options.mode === "kc0-mittens" || options.mode === "mittens-mittens"
    if (requiresStockfish && (stockfishStatus !== "ready" || !options.networkFingerprint)) throw new Error("Load a compatible Stockfish network and wait for its SHA-256 fingerprint before running this match format.")
    if (requiresMittens && mittensStatus !== "ready") throw new Error("Load Mittens browser WASM and complete its legal-move handshake before running this match format.")
    arenaCancelled.current = false
    setBusy("analyze")
    try {
      return await runVerifiedArena({
        ...options,
        networkName: stockfishNetworkName ?? "loaded network",
        networkFingerprint: options.networkFingerprint,
        cancelled: () => arenaCancelled.current,
        onProgress: setMessage,
      }, async (fen, engine, searchDepth, timeMs) => {
        let actualDepth = 0
        const requestData: Req = engine === "stockfish"
          ? { type: "stockfish-search", fen, depth: searchDepth, timeMs }
          : engine === "mittens"
            ? { type: "mittens-search", fen, depth: searchDepth, timeMs }
            : { type: "search", fen, moves: [], depth: searchDepth, timeMs, evalMode: "classical", model: null }
        const response = await request(requestData, (item) => {
          if (item.type === "info") actualDepth = item.depth
        })
        if (response.type !== "done") throw new Error(response.type === "error" ? response.message : "Engine search ended unexpectedly.")
        return { move: response.move, score: response.score, line: response.line, nodes: response.nodes, ms: response.ms, depth: actualDepth || searchDepth }
      })
    } finally {
      setBusy(null)
    }
  }, [busy, mittensStatus, request, stockfishNetworkName, stockfishStatus])

  const stopArena = useCallback(() => {
    arenaCancelled.current = true
    cancel()
  }, [cancel])

  const downloadPgn = async () => {
    const text = exportPgn(startFen, moves, result ?? "*")
    setPgnText(text)
    try {
      await downloadTextFile("kaochesszero-game.pgn", text, "application/x-chess-pgn")
      setMessage("PGN exported.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export this PGN.")
    }
  }

  const runTests = async () => {
    if (busy) return
    setReport("Running self-tests…")
    const res = await request({ type: "selftest" })
    if (res.type === "selftest")
      setReport(res.results.map((r) => `${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : ` (${r.detail})`}`).join("\n"))
  }

  const runBenchmark = async () => {
    if (busy) return
    setReport("Benchmarking…")
    const res = await request({ type: "benchmark", depth: Math.min(depth, 5) })
    if (res.type === "benchmark")
      setReport(res.rows.map((r) => `${r.name.padEnd(16)} ${String(r.nodes).padStart(9)} nodes  ${(r.ms / 1000).toFixed(2)}s  ${r.nps} nps`).join("\n"))
  }

  const pairs: [string, string | undefined][] = []
  for (let i = 0; i < sanList.length; i += 2) pairs.push([sanList[i], sanList[i + 1]])
  const opening = openingName(sanList)
  const barPct = Math.max(2, Math.min(98, 50 + 50 * Math.tanh((info?.score ?? staticEval) / 600)))
  const selectedEngineName = engineBackend === "stockfish" ? "Stockfish 19" : engineBackend === "mittens" ? "Mittens" : "KC0"
  const engineStatusTitle = workerStatus === "error"
    ? "Engine worker unavailable"
    : workerStatus === "loading"
      ? "Engine worker loading"
      : busy
        ? `${selectedEngineName} searching`
        : engineBackend === "stockfish"
          ? stockfishStatus === "ready" ? "Stockfish ready" : stockfishStatus === "loading" ? "Stockfish loading" : "Stockfish unavailable"
          : engineBackend === "mittens"
            ? mittensStatus === "ready" ? "Mittens ready" : mittensStatus === "loading" ? "Mittens loading" : mittensStatus === "error" ? "Mittens unavailable" : "Mittens not loaded"
            : "KC0 ready"
  const engineStatusDetail = workerStatus !== "ready"
    ? workerStatus === "error" ? "The engine worker failed to initialize. Reload the app to retry." : "Initializing the KC0 engine worker…"
    : engineBackend === "stockfish"
      ? stockfishNetworkName ? `${stockfishNetworkName} · browser WASM` : "Load a .nnue network to enable Stockfish"
      : engineBackend === "mittens"
        ? "Mittens 0.8.0 · embedded NNUE · browser WASM"
        : nnueModel ? `KC0 NNUE v${nnueModel.version} loaded` : "KC0 classical evaluator · NNUE optional"

  const select = "h-11 w-full rounded-md border border-input bg-card px-2 text-base text-card-foreground"
  const label = "flex flex-col gap-1 text-xs font-medium text-muted-foreground"

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col gap-6 px-4 py-5 sm:px-6 lg:px-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5">
        <KC0Wordmark />
        <div className="flex items-center gap-3">
          <span className="hidden rounded-full border border-border bg-card px-3 py-2 font-mono text-[11px] text-muted-foreground sm:inline-flex">KC0 V6.1 <span className="mx-2 text-primary">/</span> core {KC0_ENGINE_VERSION}</span>
          <Button variant="outline" className="h-11 border-border bg-card px-3" onClick={toggleTheme} aria-label={`Switch theme from ${uiTheme} to ${uiTheme === "minimal-white" ? "obsidian" : "minimal white"}`}>
            <span className="mr-2 text-primary" aria-hidden="true">◑</span>{uiTheme === "minimal-white" ? "Minimal" : "Palette"}
          </Button>
        </div>
      </header>
      <div className="grid w-full flex-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(330px,.75fr)] lg:items-start xl:gap-8">
      <section className="flex w-full min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card/70 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className={`size-2 rounded-full ${busy ? "animate-pulse bg-primary" : "bg-primary/70"}`} />
            <div><h1 className="text-sm font-semibold tracking-tight">{engineStatusTitle}</h1><p className="mt-1 text-xs text-muted-foreground">{engineStatusDetail}</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
            <span>DEPTH <b className="ml-1 text-foreground">{info?.depth ?? "—"}</b></span>
            <span>SEL <b className="ml-1 text-foreground">{info?.seldepth ?? "—"}</b></span>
            <span>NPS <b className="ml-1 text-foreground">{info?.nps?.toLocaleString() ?? (info?.ms ? Math.round(info.nodes * 1000 / info.ms).toLocaleString() : "—")}</b></span>
            <span>TT <b className="ml-1 text-foreground">{info?.stats ? `${info.stats.ttHits.toLocaleString()}/${info.stats.hashEntries.toLocaleString()}` : "—"}</b></span>
          </div>
        </div>
        <div className="flex items-stretch gap-2">
          <div
            className="relative w-3 shrink-0 overflow-hidden rounded-full border border-border bg-muted"
            role="img"
            aria-label={`Evaluation ${formatScore(info?.score ?? staticEval)}`}
          >
            <div
              className={`absolute inset-x-0 bg-primary transition-[height] duration-300 ${flipped ? "top-0" : "bottom-0"}`}
              style={{ height: `${barPct}%` }}
            />
          </div>
          <div className="relative flex-1">
            <Board
              pos={pos}
              flipped={flipped}
              selected={selected}
              targets={targets}
              lastMove={lastMove}
              hint={hint}
              boardTheme={boardTheme}
              pieceSet={pieceSet}
              animationsEnabled={animationsEnabled}
              onSquare={onSquare}
            />
            {pending && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/80 backdrop-blur-sm">
                <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card p-4">
                  <p className="text-sm font-medium">Promote to</p>
                  <div className="flex gap-2">
                    {pending.map((m) => (
                      <Button key={m.promotion} variant="outline" className="h-11 min-w-11" onClick={() => choosePromotion(m)}>
                        {{ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[m.promotion]}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {result && (
              <div className="mt-3 flex justify-center" role="status" aria-live="assertive">
                <div className="flex w-full max-w-sm flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 text-center shadow-xl sm:p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
                    {result === "1/2-1/2" ? "Game over · Draw" : `Checkmate${checkmatedSquare === null ? "" : ` · ${squareName(checkmatedSquare)}`}`}
                  </p>
                  <h2 className="text-2xl font-semibold text-balance">
                    {result === "1/2-1/2" ? "Draw" : `${result === "1-0" ? "White" : "Black"} wins`}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {result === "1/2-1/2"
                      ? "The game ended in a draw."
                      : `${pos.side === "w" ? "White" : "Black"} king is checkmated${checkmatedSquare === null ? "." : ` on ${squareName(checkmatedSquare)}.`}`}
                  </p>
                  <Button className="mt-1 h-11 w-full" onClick={() => reset()}>New game</Button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm" aria-live="polite">
          <span className="font-medium">{status}</span>
          <span className="text-muted-foreground">
            {busy ? (busy === "analyze" ? "Analyzing…" : "Engine thinking…") : `Eval ${formatScore(info?.score ?? staticEval)}`}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4 xl:grid-cols-7">
          <Button className="h-11" onClick={() => reset()}>New</Button>
          <Button className="h-11" variant="secondary" onClick={undo} disabled={!moves.length}>Undo</Button>
          <Button className="h-11" variant="secondary" onClick={() => setFlipped((f) => !f)}>Flip</Button>
          <Button className="h-11" variant="secondary" onClick={() => search("move")} disabled={!!busy || !!result}>Engine move</Button>
          <Button className="h-11" variant="secondary" onClick={() => search("analyze")} disabled={!!busy || !!result}>Analyze</Button>
          <Button className="h-11" variant="secondary" onClick={() => void compareCandidates()} disabled={!!busy || !!result}>Compare lines</Button>
          <Button className="h-11" variant="outline" onClick={() => { if (busy === "move") setMode("two"); cancel() }} disabled={!busy}>Stop</Button>
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-3">
          <label className={label}>
            Board theme
            <select className={select} value={boardTheme} onChange={(event) => { const next = event.target.value as typeof boardTheme; setBoardTheme(next); void savePreference("kc0-board-theme", next) }}>
              <option value="sage">Sage</option>
              <option value="slate">Slate</option>
              <option value="sand">Sand</option>
            </select>
          </label>
          <label className={label}>
            Piece set
            <select className={select} value={pieceSet} onChange={(event) => { const next = event.target.value as typeof pieceSet; setPieceSet(next); void savePreference("kc0-piece-set", next) }}>
              <option value="provided">Provided set</option>
              <option value="neo">Neo</option>
              <option value="classic">Classic</option>
            </select>
          </label>
          <label className={label}>
            Interface theme
            <select className={select} value={uiTheme} onChange={(event) => applyTheme(event.target.value as UiTheme)}>
              <option value="obsidian">Obsidian</option>
              <option value="midnight-purple">Midnight Purple</option>
              <option value="cyber-blue">Cyber Blue</option>
              <option value="emerald">Emerald</option>
              <option value="classic-tournament">Classic Tournament</option>
              <option value="minimal-white">Minimal White</option>
            </select>
          </label>
          <Button
            className="h-11 self-end text-sm sm:col-span-1"
            variant="outline"
            aria-pressed={soundEnabled}
            onClick={() => { const next = !soundEnabled; setSoundEnabled(next); void savePreference("kc0-sound-enabled", next) }}
          >
            Sound {soundEnabled ? "on" : "off"}
          </Button>
          <label className={label}>
            Sound cues
            <select className={select} value={soundCategory} onChange={(event) => { const next = event.target.value as typeof soundCategory; setSoundCategory(next); void savePreference("kc0-sound-category", next) }}>
              <option value="all">All move cues</option>
              <option value="captures">Captures only</option>
              <option value="alerts">Checks, castling, promotions</option>
            </select>
          </label>
          <label className={label}>
            Sound style
            <select className={select} value={soundTheme} onChange={(event) => { const next = event.target.value as typeof soundTheme; setSoundTheme(next); void savePreference("kc0-sound-theme", next) }}>
              <option value="soft">Soft</option>
              <option value="classic">Classic</option>
              <option value="arcade">Arcade</option>
            </select>
          </label>
          <label className={label}>
            Volume: {soundVolume}%
            <input type="range" min={0} max={100} value={soundVolume} onChange={(event) => { const next = Number(event.target.value); setSoundVolume(next); void savePreference("kc0-sound-volume", next) }} className="h-11 w-full accent-primary" />
          </label>
          <label className="flex h-11 items-center gap-2 self-end text-xs font-medium text-muted-foreground">
            <input type="checkbox" checked={animationsEnabled} onChange={(event) => { const next = event.target.checked; setAnimationsEnabled(next); document.documentElement.dataset.animations = next ? "on" : "off"; void savePreference("kc0-animations-enabled", next) }} className="size-4 accent-primary" />
            Animations
          </label>
        </div>
      </section>

      <aside className="flex w-full min-w-0 flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card p-3">
          <div className="col-span-2 grid grid-cols-2 gap-3" aria-label="Game clocks">
            <div className={`rounded-md border border-border px-3 py-3 font-mono text-2xl tabular-nums ${pos.side === "w" && clockRunning && !flaggedSide ? "bg-primary/10 text-foreground" : "bg-background text-muted-foreground"}`} aria-label={`White clock ${formatClock(whiteClockMs)}`}>
              <span className="mb-1 block font-sans text-xs uppercase tracking-wide">White</span>{formatClock(whiteClockMs)}
            </div>
            <div className={`rounded-md border border-border px-3 py-3 font-mono text-2xl tabular-nums ${pos.side === "b" && clockRunning && !flaggedSide ? "bg-primary/10 text-foreground" : "bg-background text-muted-foreground"}`} aria-label={`Black clock ${formatClock(blackClockMs)}`}>
              <span className="mb-1 block font-sans text-xs uppercase tracking-wide">Black</span>{formatClock(blackClockMs)}
            </div>
          </div>
          {flaggedSide && <p className="col-span-2 text-sm font-medium text-destructive" role="status">{flaggedSide === "w" ? "White" : "Black"} flagged — time expired.</p>}
          <label className={`${label} col-span-2`}>
            Time control
            <select className={select} value={timeControlId} onChange={(event) => {
              const next = TIME_CONTROLS.find((control) => control.id === event.target.value) ?? TIME_CONTROLS[4]
              setTimeControlId(next.id)
              setWhiteClockMs(next.initialMs)
              setBlackClockMs(next.initialMs)
              setClockRunning(false)
              setFlaggedSide(null)
            }}>
              {(["bullet", "blitz", "rapid", "classical"] as const).map((category) => <optgroup key={category} label={category[0].toUpperCase() + category.slice(1)}>
                {TIME_CONTROLS.filter((control) => control.category === category).map((control) => <option key={control.id} value={control.id}>{control.label}</option>)}
              </optgroup>)}
            </select>
          </label>
          <label className={label}>
            Mode
            <select className={select} value={mode} onChange={(e) => { setMode(e.target.value as Mode); if (e.target.value === "black") setFlipped(true); if (e.target.value === "white") setFlipped(false) }}>
              <option value="white">Play White vs {selectedEngineName}</option>
              <option value="black">Play Black vs {selectedEngineName}</option>
              <option value="two">Two players</option>
              <option value="self">{selectedEngineName} vs {selectedEngineName}</option>
            </select>
          </label>
          <label className={label}>
            KC0 search algorithm
            <select className={select} value={algo} onChange={(e) => setAlgo(e.target.value as Algo)} disabled={engineBackend !== "kc0"}>
              <option value="alphabeta">Alpha-beta (PVS)</option>
              <option value="mcts">MCTS (PUCT)</option>
            </select>
          </label>
          <label className={`${label} col-span-2`}>
            Thinking mode
            <select className={select} value={thinkingMode} onChange={(event) => applyThinkingMode(event.target.value as ThinkingMode)} disabled={engineBackend !== "kc0"}>
              <option value="fast">Fast Thinking</option>
              <option value="deep">Deep Thinking</option>
              <option value="maximum">Maximum Strength · maximum configured resources</option>
              <option value="tactical">Tactical Thinking · deeper alpha-beta</option>
              <option value="strategic">Strategic Thinking · MCTS / PUCT</option>
              <option value="endgame">Endgame Thinking · deeper search cap</option>
              <option value="neural" disabled={!nnueModel}>Neural Thinking{nnueModel ? "" : " · load a model first"}</option>
              <option value="experimental">Experimental Thinking · MCTS + hybrid</option>
            </select>
          </label>
          <label className={`${label} col-span-2`}>
            Engine profile
            <select className={select} value={engineProfile} onChange={(event) => {
              const next = event.target.value as EngineProfile
              setEngineProfile(next)
              setDepth(ENGINE_PROFILES[next].defaultDepth)
              setTimeSec(ENGINE_PROFILES[next].defaultTimeSec)
              setEvaluationMode(ENGINE_PROFILES[next].defaultEvaluationMode)
            }}>
              <option value="lite">KC0 Lite · low resource</option>
              <option value="standard">KC0 Standard · balanced</option>
              <option value="maximum">KC0 Maximum · deepest search</option>
            </select>
          </label>
          <label className="col-span-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <input
              type="checkbox"
              checked={quickMoves}
              onChange={(event) => setQuickMoves(event.target.checked)}
              className="size-4 accent-primary"
            />
            Fast MCTS move search; timed engine moves use adaptive clock budgeting
          </label>
          <label className={`${label} col-span-2`}>
            Engine backend
            <select className={select} value={engineBackend} disabled={workerStatus !== "ready"} onChange={(event) => {
              const backend = event.target.value as "kc0" | "stockfish" | "mittens"
              engineBackendRef.current = backend
              setEngineBackend(backend)
              if (backend === "mittens") loadMittensEngine()
            }}>
              <option value="kc0">KC0 browser engine</option>
              <option value="stockfish" disabled={stockfishStatus !== "ready"}>Stockfish 19 · WASM{stockfishStatus !== "ready" ? " · load .nnue first" : ""}</option>
              <option value="mittens">Mittens 0.8 · browser WASM{mittensStatus === "ready" ? " · ready" : mittensStatus === "loading" ? " · loading" : mittensStatus === "error" ? " · retry on select" : " · load on select"}</option>
            </select>

          </label>
          <div className="col-span-2 flex flex-col gap-2 rounded-md border border-border/70 bg-background/60 p-3">
            <label className={label} htmlFor="polyglot-book">Polyglot opening book (.bin)</label>
            <input id="polyglot-book" type="file" accept=".bin,application/octet-stream" onChange={loadPolyglotBook} className="w-full text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-secondary-foreground" aria-describedby="polyglot-book-help" />
            <p id="polyglot-book-help" className="text-xs leading-relaxed text-muted-foreground">{polyglotBook ? `${polyglotBook.name} loaded · matching legal moves are selected by book weight.` : "Load a Polyglot .bin file (16-byte records, up to 32 MB). KC0 uses it for book moves, then falls back to search."}</p>
            {polyglotBook && <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={bookEnabled} onChange={(event) => setBookEnabled(event.target.checked)} className="size-4 accent-primary" />
                Use book for engine moves
              </label>
              <Button type="button" variant="outline" className="h-9" onClick={() => { setPolyglotBook(null); setMessage("Opening book unloaded.") }}>Unload book</Button>
            </div>}
          </div>
          <label className={`${label} col-span-2`}>
            Evaluation mode
            <select id="evaluation-mode" className={select} value={evaluationMode} onChange={(e) => setEvaluationMode(e.target.value as EvaluationMode)} disabled={engineBackend !== "kc0"}>
              <option value="classical">Classical evaluation</option>
              <option value="neural" disabled={!nnueModel}>{nnueModel ? "NNUE evaluation" : "NNUE (load a KC0 model first)"}</option>
              <option value="hybrid">Hybrid classical + NNUE</option>
            </select>
          </label>
          <label className={label}>
            {engineBackend === "stockfish" ? `Stockfish depth: ${searchDepth}` : engineBackend === "mittens" ? `Mittens depth cap: ${searchDepth}` : algo === "mcts" ? `Simulations: ${Math.max(60, searchDepth * profileSettings.mctsSimulationsPerDepth)}` : `Depth: ${searchDepth}`}
            <input type="range" min={1} max={profileSettings.maxDepth} value={Math.min(depth, profileSettings.maxDepth)} onChange={(e) => setDepth(Number(e.target.value))} className="h-11 w-full accent-primary" />
          </label>
          <label className={label}>
            Time limit: {Math.min(timeSec, Math.floor(profileSettings.maxTimeMs / 1000))}s
            <input type="range" min={1} max={Math.floor(profileSettings.maxTimeMs / 1000)} value={Math.min(timeSec, Math.floor(profileSettings.maxTimeMs / 1000))} onChange={(e) => setTimeSec(Number(e.target.value))} className="h-11 w-full accent-primary" disabled={algo === "mcts"} />
          </label>
          <p className="col-span-2 text-xs leading-relaxed text-muted-foreground">{profileSettings.label} caps depth at {profileSettings.maxDepth}, search time at {Math.floor(profileSettings.maxTimeMs / 1000)}s, and selects {profileSettings.defaultEvaluationMode} as its evaluation default. Thinking modes map to real search depth, time, algorithm or evaluator settings; Maximum Strength means the highest configured resource cap, not a verified strength ranking. Search uses one browser worker; multi-threading is unavailable in this build.</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-3 text-sm">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Search</h2>
          {info ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Score</dt><dd>{formatScore(info.score)}</dd>
              {info.depth > 0 && (<><dt className="text-muted-foreground">Depth</dt><dd>{info.depth}</dd></>)}
              <dt className="text-muted-foreground">Nodes</dt><dd>{info.nodes.toLocaleString()}</dd>
              {info.ms !== undefined && (<><dt className="text-muted-foreground">Time</dt><dd>{(info.ms / 1000).toFixed(2)}s</dd></>)}
              {info.stats && (<>
                <dt className="text-muted-foreground">TT hits / entries</dt><dd>{info.stats.ttHits.toLocaleString()} / {info.stats.hashEntries.toLocaleString()}</dd>
                <dt className="text-muted-foreground">TT cutoffs / evictions</dt><dd>{info.stats.ttCutoffs.toLocaleString()} / {(info.stats.ttEvictions ?? 0).toLocaleString()}</dd>
                <dt className="text-muted-foreground">TT history mismatches</dt><dd>{info.stats.ttContextMisses.toLocaleString()}</dd>
                <dt className="text-muted-foreground">Aspiration retries</dt><dd>{info.stats.aspirationResearches.toLocaleString()}</dd>
                <dt className="text-muted-foreground">LMR reductions</dt><dd>{info.stats.lmrReductions.toLocaleString()}</dd>
                <dt className="text-muted-foreground">SEE prunes</dt><dd>{info.stats.seePrunes.toLocaleString()}</dd>
                <dt className="text-muted-foreground">Verification searches / total NMP cutoffs</dt><dd>{info.stats.nullMoveVerifications.toLocaleString()} / {info.stats.nullMovePrunes.toLocaleString()}</dd>
              </>)}
              <dt className="text-muted-foreground">PV</dt><dd className="break-words font-mono text-xs">{info.line || "—"}</dd>
              {info.depth > 1 && info.iterationSwing !== null && info.iterationSwing !== undefined && (<><dt className="text-muted-foreground">Last-depth change</dt><dd>{info.iterationSwing} cp</dd></>)}
            </dl>
          ) : (
            <p className="text-muted-foreground">No search yet. Static eval {formatScore(staticEval)}.</p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Eval is a centipawn engine score, not win probability. Last-depth change is a search-stability signal, not calibrated confidence. W/D/L and uncertainty estimates are hidden until calibrated against suitable data.</p>
          <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Deep mate verification</h3>
            <div className="flex items-end gap-2">
              <label className={`${label} flex-1`}>Search up to
                <select value={mateDepth} onChange={(event) => setMateDepth(Number(event.target.value))} className="h-11 w-full rounded-md border border-input bg-background px-2 text-base">
                  {[3, 5, 7, 10, 15, 20].map((limit) => <option key={limit} value={limit}>Mate in {limit}</option>)}
                </select>
              </label>
              <Button className="h-11 flex-1" variant="secondary" onClick={verifyMate} disabled={!!busy || !!result}>Verify</Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">Exhaustively checks legal defenses to the configured limit with a 5-second / 500,000-node cap. Larger searches may stop incomplete; no-mate means none found within the fully searched limit.</p>
            {mateResult && <div className="rounded-md border border-border bg-background/60 p-2 text-xs" role="status" aria-live="polite">
              <p className="font-medium">{mateResult.status === "verified" ? `Verified forced mate in ${mateResult.mateMoves}` : mateResult.status === "incomplete" ? `Incomplete — fully searched through mate in ${mateResult.searchedMateMoves}` : `No forced mate found through mate in ${mateResult.searchedMateMoves}`}</p>
              <p className="mt-1 text-muted-foreground">{mateResult.nodes.toLocaleString()} nodes · {(mateResult.ms / 1000).toFixed(2)}s</p>
              {mateResult.line && <p className="mt-1 break-words font-mono leading-relaxed">{mateResult.line}</p>}
            </div>}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Opening: {opening}</p>
        </div>
        <PositionalAnalysisPanel analysis={positionalAnalysis} />
        <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3" aria-labelledby="candidate-lines-title">
          <div className="flex items-start justify-between gap-3"><div><h2 id="candidate-lines-title" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Candidate line comparison</h2><p className="mt-1 text-xs text-muted-foreground">Up to six promising legal moves are independently searched; scores are comparable only at the shown depth.</p></div>{candidateResults.length >= 2 && Math.abs(candidateResults[0].score - candidateResults[1].score) <= 25 && <span className="shrink-0 rounded-md bg-secondary px-2 py-1 text-[11px] text-secondary-foreground">Comparable</span>}</div>
          {candidateResults.length ? <ol role="tree" className="flex flex-col gap-2">
            {candidateResults.map((candidate, index) => <li key={moveUci(candidate.move)} role="treeitem" aria-level={1} className="rounded-md border border-border/70 bg-background/60 p-2">
              <details>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium"><span>{index + 1}. {sanForMove(pos, candidate.move)} · {formatScore(candidate.score * (pos.side === "w" ? 1 : -1))} White POV</span><span className="font-mono text-muted-foreground">{candidate.nodes.toLocaleString()} nodes</span></summary>
                <p className="mt-2 break-words font-mono text-xs">{candidate.line}</p>
                <Button className="mt-2 h-8" variant="outline" onClick={() => { setMoves((previous) => [...previous, candidate.move]); setHint(null) }}>Play this candidate</Button>
              </details>
            </li>)}
          </ol> : <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">No candidate lines yet. Compare lines to search the first six legal moves in this position.</p>}
        </section>

        <div className="rounded-lg border border-border bg-card p-3">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Moves</h2>
          <ol className="max-h-48 overflow-y-auto font-mono text-sm">
            {pairs.length === 0 && <li className="text-muted-foreground">No moves yet</li>}
            {pairs.map(([w, b], i) => (
              <li key={i} className="grid grid-cols-[2.5rem_1fr_1fr] py-0.5">
                <span className="text-muted-foreground">{i + 1}.</span>
                <span>{w}</span>
                <span>{b}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <label className={label}>
            FEN
            <input value={fenText} onChange={(e) => setFenText(e.target.value)} className="h-11 w-full rounded-md border border-input bg-background px-2 font-mono text-base" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-11" variant="secondary" onClick={loadFen}>Load FEN</Button>
            <Button className="h-11" variant="secondary" onClick={() => { setFenText(pos.fen()); navigator.clipboard?.writeText(pos.fen()) }}>Copy FEN</Button>
          </div>
          <label className={label}>
            PGN
            <textarea value={pgnText} onChange={(e) => setPgnText(e.target.value)} rows={4} placeholder="Paste a PGN here…" className="w-full rounded-md border border-input bg-background p-2 font-mono text-base" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-11" variant="secondary" onClick={loadPgn} disabled={!pgnText.trim()}>Load PGN</Button>
            <Button className="h-11" variant="secondary" onClick={downloadPgn}>Export PGN</Button>
          </div>
          {message && <p className="text-sm text-destructive" role="status">{message}</p>}
        </div>

        <Arena stockfishReady={stockfishStatus === "ready"} mittensReady={mittensStatus === "ready"} onLoadMittens={loadMittensEngine} networkName={stockfishNetworkName} networkFingerprint={stockfishNetworkFingerprint} progress={message} refreshKey={reviewRevision} onRecordSaved={() => setReviewRevision((revision) => revision + 1)} onRun={runArenaTournament} onStop={stopArena} />
        <MistakeReview onAnalyzeGame={analyzeGame} stockfishReady={stockfishStatus === "ready" && !!stockfishNetworkFingerprint} refreshKey={reviewRevision} />
        <OpponentProfilePanel refreshKey={reviewRevision} />
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Diagnostics</h2>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-11" variant="outline" onClick={runTests}>Self-tests</Button>
            <Button className="h-11" variant="outline" onClick={runBenchmark}>Benchmark</Button>
          </div>
          {report && <pre className="overflow-x-auto whitespace-pre rounded-md bg-muted p-2 font-mono text-xs">{report}</pre>}
        </div>
        <NeuralLab fen={pos.fen()} onModelChange={setNnueModel} onStockfishNetworkChange={loadStockfishNetwork} stockfishStatus={stockfishStatus} stockfishNetworkName={stockfishNetworkName} stockfishMetadata={stockfishMetadata} onTests={() => void runTests()} onBenchmark={() => void runBenchmark()} report={report} searchStats={engineBackend === "kc0" && algo === "alphabeta" ? info?.stats ?? null : null} searchPv={engineBackend === "kc0" && algo === "alphabeta" ? info?.line ?? "" : ""} />
        <p className="text-xs leading-relaxed text-muted-foreground">
          KC0&apos;s educational engine remains separate from the optional Stockfish 19 WASM backend.
          Last UCI move: {lastMove ? moveUci(lastMove) : "—"}.
        </p>
      </aside>
      </div>
      <footer className="mx-auto mt-8 flex w-full max-w-6xl flex-wrap justify-center gap-x-5 gap-y-2 border-t border-border py-5 text-sm text-muted-foreground">
        <a className="underline underline-offset-4 hover:text-foreground" href="/support">Support</a>
        <a className="underline underline-offset-4 hover:text-foreground" href="/privacy">Privacy policy</a>
      </footer>
    </main>
  )
}
