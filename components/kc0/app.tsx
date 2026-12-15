"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { choosePolyglotMove } from "@/lib/kc0/polyglot"
import { Button } from "@/components/ui/button"
import { Board } from "@/components/kc0/board"
import { KC0Mark, KC0Wordmark } from "@/components/kc0/brand"
import {
  START_FEN, KC0_ENGINE_VERSION, ENGINE_PROFILES, Position, SearchEngine, exportPgn, moveUci, openingName, parsePgn, sameMove, sanForMove, type EngineProfile, type Move,
} from "@/lib/kc0/engine"
import type { WorkerRequest, WorkerResponse } from "@/lib/kc0/worker"
import { NeuralLab } from "@/components/kc0/neural-lab"
import type { EvaluationMode } from "@/lib/kc0/engine"
import type { NnueModel } from "@/lib/kc0/nnue"

type Mode = "white" | "black" | "two" | "self"
type Algo = "alphabeta" | "mcts"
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
  const [engineBackend, setEngineBackend] = useState<"kc0" | "stockfish">("kc0")
  const [stockfishStatus, setStockfishStatus] = useState<"idle" | "loading" | "ready" | "error">("idle")
  const [stockfishNetworkName, setStockfishNetworkName] = useState<string | null>(null)
  const [nnueModel, setNnueModel] = useState<NnueModel | null>(null)
  const [depth, setDepth] = useState(4)
  const [timeSec, setTimeSec] = useState(3)
  const [busy, setBusy] = useState<null | "move" | "analyze">(null)
  const [info, setInfo] = useState<{ depth: number; score: number; nodes: number; line: string; ms?: number; iterationSwing?: number | null } | null>(null)
  const [hint, setHint] = useState<Move | null>(null)
  const [fenText, setFenText] = useState(START_FEN)
  const [pgnText, setPgnText] = useState("")
  const [message, setMessage] = useState("")
  const [report, setReport] = useState("")
  const [lightTheme, setLightTheme] = useState(false)
  const [boardTheme, setBoardTheme] = useState<"sage" | "slate" | "sand">("sage")
  const [pieceSet, setPieceSet] = useState<"neo" | "classic" | "provided">("provided")
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [polyglotBook, setPolyglotBook] = useState<{ name: string; data: ArrayBuffer } | null>(null)
  const [bookEnabled, setBookEnabled] = useState(true)
  const previousMoveCount = useRef(0)

  const toggleTheme = () => {
    const next = !lightTheme
    setLightTheme(next)
    document.documentElement.classList.toggle("light", next)
  }

  const workerRef = useRef<Worker | null>(null)
  const nextId = useRef(1)
  const handlers = useRef(new Map<number, (r: WorkerResponse) => void>())
  const activeId = useRef(0)
  const stockfishNetworkRef = useRef<ArrayBuffer | null>(null)

  const createWorker = useCallback((network?: ArrayBuffer) => {
    const worker = new Worker(new URL("../../lib/kc0/worker.ts", import.meta.url), { type: "module" })
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      if (event.data.type === "stockfish-status") {
        setStockfishStatus(event.data.status)
        if (event.data.status === "error") {
          setMessage(event.data.message ?? "Stockfish could not load this network.")
          handlers.current.get(event.data.id)?.(event.data)
        } else if (event.data.status === "ready") setMessage("")
        return
      }
      handlers.current.get(event.data.id)?.(event.data)
    }
    workerRef.current = worker
    setStockfishStatus(network ? "loading" : "idle")
    if (network) {
      const copy = network.slice(0)
      worker.postMessage({ id: nextId.current++, type: "stockfish-load", network: copy }, [copy])
    }
    return worker
  }, [])

  useEffect(() => {
    createWorker()
    return () => workerRef.current?.terminate()
  }, [createWorker])

  const loadStockfishNetwork = useCallback((network: ArrayBuffer, fileName: string) => {
    stockfishNetworkRef.current = network.slice(0)
    setStockfishNetworkName(fileName)
    setMessage("")
    workerRef.current?.terminate()
    handlers.current.clear()
    createWorker(stockfishNetworkRef.current)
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
  const profileSettings = ENGINE_PROFILES[engineProfile]
  const searchDepth = Math.min(depth, profileSettings.maxDepth)
  const searchTimeMs = Math.min(timeSec * 1000, profileSettings.maxTimeMs)
  const moveTimeMs = quickMoves ? Math.min(searchTimeMs, 250) : searchTimeMs
  const lastMove = moves.length ? moves[moves.length - 1] : null

  useEffect(() => {
    const previousCount = previousMoveCount.current
    previousMoveCount.current = moves.length
    if (!soundEnabled || moves.length !== previousCount + 1 || !lastMove) return
    const AudioContextConstructor = window.AudioContext
    if (!AudioContextConstructor) return
    const context = new AudioContextConstructor()
    const captured = lastMove.enPassant || !!pos.capturedStack[pos.capturedStack.length - 1]
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = "sine"
    oscillator.frequency.value = lastMove.promotion ? 720 : captured ? 360 : 520
    gain.gain.setValueAtTime(0.0001, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.045, context.currentTime + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + (captured ? 0.16 : 0.095))
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + (captured ? 0.16 : 0.095))
    oscillator.onended = () => void context.close()
  }, [lastMove, moves.length, pos, soundEnabled])

  const status = result
    ? result === "1/2-1/2"
      ? "Draw"
      : result === "1-0"
        ? "White wins by checkmate"
        : "Black wins by checkmate"
    : `${pos.side === "w" ? "White" : "Black"} to move${pos.inCheck() ? " — check" : ""}`

  const engineTurn =
    !result && ((mode === "white" && pos.side === "b") || (mode === "black" && pos.side === "w") || mode === "self")

  const request = useCallback((req: Req, onInfo?: (r: WorkerResponse) => void) => {
    return new Promise<WorkerResponse>((resolve) => {
      const id = nextId.current++
      activeId.current = id
      handlers.current.set(id, (r) => {
        if (r.type === "info") onInfo?.(r)
        else {
          handlers.current.delete(id)
          resolve(r)
        }
      })
      workerRef.current?.postMessage({ ...req, id } as WorkerRequest)
    })
  }, [])

  const cancel = useCallback(() => {
    workerRef.current?.terminate()
    handlers.current.clear()
    createWorker(stockfishNetworkRef.current ?? undefined)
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
      if (busy) return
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
      setBusy(purpose)
      setHint(null)
      const side = pos.side
      const toWhite = (s: number) => (side === "w" ? s : -s)
      const req: Req = engineBackend === "stockfish"
        ? { type: "stockfish-search", fen: pos.fen(), depth: searchDepth, timeMs: purpose === "move" ? moveTimeMs : searchTimeMs }
        : algo === "mcts"
          ? { type: "mcts", fen: startFen, moves, sims: purpose === "move" && quickMoves ? 24 : Math.max(60, searchDepth * profileSettings.mctsSimulationsPerDepth), evalMode: evaluationMode, model: nnueModel }
          : { type: "search", fen: startFen, moves, depth: searchDepth, timeMs: purpose === "move" ? moveTimeMs : searchTimeMs, evalMode: evaluationMode, model: nnueModel }
      let previousIterationScore: number | null = null
      let iterationSwing: number | null = null
      const res = await request(req, (r) => {
        if (r.type === "info") {
          const whiteScore = toWhite(r.score)
          iterationSwing = previousIterationScore === null ? null : Math.abs(whiteScore - previousIterationScore)
          previousIterationScore = whiteScore
          setInfo({ depth: r.depth, score: whiteScore, nodes: r.nodes, line: lineToSan(r.line), iterationSwing })
        }
      })
      setBusy(null)
      if (res.type !== "done") {
        if (res.type === "error") setMessage(res.message)
        return
      }
      setInfo({
        depth: engineBackend === "stockfish" ? (info?.depth ?? depth) : algo === "mcts" ? 0 : depth,
        score: toWhite(res.score),
        nodes: res.nodes,
        line: lineToSan(res.line),
        ms: res.ms,
        iterationSwing,
      })
      if (!res.move) return
      if (purpose === "analyze") setHint(res.move)
      else {
        setSelected(null)
        setMoves((prev) => [...prev, res.move as Move])
      }
    },
    [algo, bookEnabled, busy, depth, engineBackend, engineProfile, evaluationMode, lineToSan, moves, nnueModel, polyglotBook, pos, profileSettings, quickMoves, request, searchDepth, searchTimeMs, moveTimeMs, startFen, staticEval, stockfishStatus, timeSec],
  )

  useEffect(() => {
    if (engineTurn && !busy && !pending) {
      const t = setTimeout(() => search("move"), 0)
      return () => clearTimeout(t)
    }
  }, [engineTurn, busy, pending, search])

  const onSquare = (sq: number) => {
    if (result || busy === "move" || engineTurn) return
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
    cancel()
    setStartFen(fen)
    setFenText(fen)
    setMoves(ms)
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

  const downloadPgn = () => {
    const text = exportPgn(startFen, moves, result ?? "*")
    setPgnText(text)
    const url = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "kaochesszero-game.pgn"
    a.click()
    URL.revokeObjectURL(url)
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

  const select = "h-11 w-full rounded-md border border-input bg-card px-2 text-base text-card-foreground"
  const label = "flex flex-col gap-1 text-xs font-medium text-muted-foreground"

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col gap-6 px-4 py-5 sm:px-6 lg:px-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5">
        <KC0Wordmark />
        <div className="flex items-center gap-3">
          <span className="hidden rounded-full border border-border bg-card px-3 py-2 font-mono text-[11px] text-muted-foreground sm:inline-flex">KC0 V{KC0_ENGINE_VERSION} <span className="mx-2 text-primary">/</span> research build</span>
          <Button variant="outline" className="h-11 border-border bg-card px-3" onClick={toggleTheme} aria-label={`Switch to ${lightTheme ? "dark" : "light"} theme`}>
            <span className="mr-2 text-primary" aria-hidden="true">{lightTheme ? "◐" : "◑"}</span>{lightTheme ? "Light" : "Dark"}
          </Button>
        </div>
      </header>
      <div className="grid w-full flex-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(330px,.75fr)] lg:items-start xl:gap-8">
      <section className="flex w-full min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card/70 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className={`size-2 rounded-full ${busy ? "animate-pulse bg-primary" : "bg-primary/70"}`} />
            <div><h1 className="text-sm font-semibold tracking-tight">{busy ? `${engineBackend === "stockfish" ? "Stockfish" : "Engine"} searching` : engineBackend === "stockfish" ? stockfishStatus === "ready" ? "Stockfish ready" : stockfishStatus === "loading" ? "Stockfish loading" : "Stockfish unavailable" : "Engine ready"}</h1><p className="mt-1 text-xs text-muted-foreground">{engineBackend === "stockfish" ? stockfishNetworkName ? `${stockfishNetworkName} · browser WASM` : "Load a .nnue network to enable Stockfish" : nnueModel ? `KC0 NNUE v${nnueModel.version} loaded` : "KC0 classical evaluator · NNUE optional"}</p></div>
          </div>
          <div className="flex items-center gap-4 font-mono text-xs text-muted-foreground">
            <span>DEPTH <b className="ml-1 text-foreground">{info?.depth ?? searchDepth}</b></span>
            <span>NPS <b className="ml-1 text-foreground">{info?.ms ? Math.round(info.nodes * 1000 / info.ms).toLocaleString() : "—"}</b></span>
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
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm" role="status" aria-live="assertive">
                <div className="flex w-full max-w-xs flex-col items-center gap-3 rounded-xl border border-border bg-card p-6 text-center shadow-xl">
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Game over</p>
                  <h2 className="text-2xl font-semibold text-balance">
                    {result === "1/2-1/2" ? "Draw" : `${result === "1-0" ? "White" : "Black"} wins`}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {result === "1/2-1/2" ? "The game ended in a draw." : "Checkmate."}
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
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          <Button className="h-11" onClick={() => reset()}>New</Button>
          <Button className="h-11" variant="secondary" onClick={undo} disabled={!moves.length}>Undo</Button>
          <Button className="h-11" variant="secondary" onClick={() => setFlipped((f) => !f)}>Flip</Button>
          <Button className="h-11" variant="secondary" onClick={() => search("move")} disabled={!!busy || !!result}>Engine move</Button>
          <Button className="h-11" variant="secondary" onClick={() => search("analyze")} disabled={!!busy || !!result}>Analyze</Button>
          <Button className="h-11" variant="outline" onClick={() => { if (busy === "move") setMode("two"); cancel() }} disabled={!busy}>Stop</Button>
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-3">
          <label className={label}>
            Board theme
            <select className={select} value={boardTheme} onChange={(event) => setBoardTheme(event.target.value as typeof boardTheme)}>
              <option value="sage">Sage</option>
              <option value="slate">Slate</option>
              <option value="sand">Sand</option>
            </select>
          </label>
          <label className={label}>
            Piece set
            <select className={select} value={pieceSet} onChange={(event) => setPieceSet(event.target.value as typeof pieceSet)}>
              <option value="provided">Provided set</option>
              <option value="neo">Neo</option>
              <option value="classic">Classic</option>
            </select>
          </label>
          <Button
            className="h-11 self-end text-sm sm:col-span-1"
            variant="outline"
            aria-pressed={soundEnabled}
            onClick={() => setSoundEnabled((enabled) => !enabled)}
          >
            Sound {soundEnabled ? "on" : "off"}
          </Button>
        </div>
      </section>

      <aside className="flex w-full min-w-0 flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-card p-3">
          <label className={label}>
            Mode
            <select className={select} value={mode} onChange={(e) => { setMode(e.target.value as Mode); if (e.target.value === "black") setFlipped(true); if (e.target.value === "white") setFlipped(false) }}>
              <option value="white">Play White vs {engineBackend === "stockfish" ? "Stockfish" : "KC0"}</option>
              <option value="black">Play Black vs {engineBackend === "stockfish" ? "Stockfish" : "KC0"}</option>
              <option value="two">Two players</option>
              <option value="self">{engineBackend === "stockfish" ? "Stockfish vs Stockfish" : "KC0 vs KC0"}</option>
            </select>
          </label>
          <label className={label}>
            KC0 search algorithm
            <select className={select} value={algo} onChange={(e) => setAlgo(e.target.value as Algo)} disabled={engineBackend === "stockfish"}>
              <option value="alphabeta">Alpha-beta (PVS)</option>
              <option value="mcts">MCTS (PUCT)</option>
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
            Quick engine moves (≤250 ms); analysis keeps the full time limit
          </label>
          <label className={`${label} col-span-2`}>
            Engine backend
            <select className={select} value={engineBackend} onChange={(event) => setEngineBackend(event.target.value as "kc0" | "stockfish")}>
              <option value="kc0">KC0 browser engine</option>
              <option value="stockfish" disabled={stockfishStatus !== "ready"}>Stockfish 19 · WASM{stockfishStatus !== "ready" ? " · load .nnue first" : ""}</option>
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
            <select id="evaluation-mode" className={select} value={evaluationMode} onChange={(e) => setEvaluationMode(e.target.value as EvaluationMode)} disabled={engineBackend === "stockfish"}>
              <option value="classical">Classical evaluation</option>
              <option value="neural">{nnueModel ? "NNUE evaluation" : "NNUE (falls back until model loaded)"}</option>
              <option value="hybrid">Hybrid classical + NNUE</option>
            </select>
          </label>
          <label className={label}>
            {engineBackend === "stockfish" ? `Stockfish depth: ${searchDepth}` : algo === "mcts" ? `Simulations: ${Math.max(60, searchDepth * profileSettings.mctsSimulationsPerDepth)}` : `Depth: ${searchDepth}`}
            <input type="range" min={1} max={profileSettings.maxDepth} value={Math.min(depth, profileSettings.maxDepth)} onChange={(e) => setDepth(Number(e.target.value))} className="h-11 w-full accent-primary" />
          </label>
          <label className={label}>
            Time limit: {Math.min(timeSec, Math.floor(profileSettings.maxTimeMs / 1000))}s
            <input type="range" min={1} max={Math.floor(profileSettings.maxTimeMs / 1000)} value={Math.min(timeSec, Math.floor(profileSettings.maxTimeMs / 1000))} onChange={(e) => setTimeSec(Number(e.target.value))} className="h-11 w-full accent-primary" disabled={algo === "mcts"} />
          </label>
          <p className="col-span-2 text-xs leading-relaxed text-muted-foreground">{profileSettings.label} caps depth at {profileSettings.maxDepth}, search time at {Math.floor(profileSettings.maxTimeMs / 1000)}s, and selects {profileSettings.defaultEvaluationMode} as its evaluation default. Hybrid falls back to classical until a KC0 NNUE model is loaded. Search uses one browser worker; multi-threading is unavailable in this build.</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-3 text-sm">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Search</h2>
          {info ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Score</dt><dd>{formatScore(info.score)}</dd>
              {info.depth > 0 && (<><dt className="text-muted-foreground">Depth</dt><dd>{info.depth}</dd></>)}
              <dt className="text-muted-foreground">Nodes</dt><dd>{info.nodes.toLocaleString()}</dd>
              {info.ms !== undefined && (<><dt className="text-muted-foreground">Time</dt><dd>{(info.ms / 1000).toFixed(2)}s</dd></>)}
              <dt className="text-muted-foreground">PV</dt><dd className="break-words font-mono text-xs">{info.line || "—"}</dd>
              {info.depth > 1 && info.iterationSwing !== null && info.iterationSwing !== undefined && (<><dt className="text-muted-foreground">Last-depth change</dt><dd>{info.iterationSwing} cp</dd></>)}
            </dl>
          ) : (
            <p className="text-muted-foreground">No search yet. Static eval {formatScore(staticEval)}.</p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Eval is a centipawn engine score, not win probability. Last-depth change is a search-stability signal, not calibrated confidence. One principal line is shown; W/D/L estimates and multi-line analysis are not yet implemented.</p>
          <p className="mt-2 text-xs text-muted-foreground">Opening: {opening}</p>
        </div>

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

        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Diagnostics</h2>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-11" variant="outline" onClick={runTests}>Self-tests</Button>
            <Button className="h-11" variant="outline" onClick={runBenchmark}>Benchmark</Button>
          </div>
          {report && <pre className="overflow-x-auto whitespace-pre rounded-md bg-muted p-2 font-mono text-xs">{report}</pre>}
        </div>
        <NeuralLab fen={pos.fen()} onModelChange={setNnueModel} onStockfishNetworkChange={loadStockfishNetwork} stockfishStatus={stockfishStatus} stockfishNetworkName={stockfishNetworkName} onTests={() => void runTests()} onBenchmark={() => void runBenchmark()} report={report} />
        <p className="text-xs leading-relaxed text-muted-foreground">
          KC0&apos;s educational engine remains separate from the optional Stockfish 19 WASM backend.
          Last UCI move: {lastMove ? moveUci(lastMove) : "—"}.
        </p>
      </aside>
      </div>
    </main>
  )
}
