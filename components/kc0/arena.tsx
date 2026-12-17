"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Position } from "@/lib/kc0/engine"
import { challengeProgress, type ArenaMatchMode } from "@/lib/kc0/arena"
import type { GameRecord, MatchRecord } from "@/lib/kc0/persistence"
import { listMatches, saveGame, saveMatch } from "@/lib/kc0/persistence"
import { Progression } from "@/components/kc0/progression"
import { downloadTextFile } from "@/lib/kc0/download"

const KC0_RELEASE_VERSION = "3.0.0"
const DEFAULT_DEPTH = 5
const DEFAULT_MOVE_TIME_MS = 250

type Props = {
  stockfishReady: boolean
  mittensReady: boolean
  onLoadMittens: () => void
  networkName: string | null
  networkFingerprint: string | null
  progress: string
  refreshKey: number
  onRecordSaved: () => void
  onRun: (options: { games: number; mode: ArenaMatchMode; challenge: boolean; challengeStartIndex: number; challengeSeriesId: string; tournamentId: string; depth: number; timeMs: number; openingSet: "balanced" | "open-game"; networkFingerprint: string }) => Promise<MatchRecord[]>
  onStop: () => void
}

function download(name: string, contents: string, type: string) {
  return downloadTextFile(name, contents, type)
}

export function Arena({ stockfishReady, mittensReady, onLoadMittens, networkName, networkFingerprint, progress, refreshKey, onRecordSaved, onRun, onStop }: Props) {
  const [matches, setMatches] = useState<MatchRecord[]>([])
  const [mode, setMode] = useState<ArenaMatchMode>("kc0-stockfish")
  const [gameCount, setGameCount] = useState(2)
  const [depth, setDepth] = useState(DEFAULT_DEPTH)
  const [moveTimeMs, setMoveTimeMs] = useState(DEFAULT_MOVE_TIME_MS)
  const [openingSet, setOpeningSet] = useState<"balanced" | "open-game">("balanced")
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState("Match records are stored locally and exported as PGN/FEN.")

  const refresh = async () => {
    try {
      const stored = await listMatches()
      stored.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      setMatches(stored)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load the match ledger.")
    }
  }
  useEffect(() => { void refresh() }, [])

  const seriesId = `KC0-${KC0_RELEASE_VERSION}|Stockfish-19-WASM|sha256-${networkFingerprint ?? "network-not-loaded"}|depth-${depth}|movetime-${moveTimeMs}`
  const seriesRecords = useMemo(() => matches.filter((match) => match.challengeSeriesId === seriesId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [matches, seriesId])
  const challenge = useMemo(() => challengeProgress(seriesRecords), [seriesRecords])

  const modeNeedsMittens = mode === "kc0-mittens" || mode === "mittens-mittens"
  const modeNeedsStockfish = mode === "kc0-stockfish" || mode === "stockfish-stockfish"
  const readyForMode = mode === "kc0-kc0" || (modeNeedsStockfish && stockfishReady && !!networkFingerprint) || (modeNeedsMittens && mittensReady)

  const start = async (challengeRun: boolean) => {
    if (running) return
    if (challengeRun && (!stockfishReady || !networkFingerprint)) {
      setMessage("Load a compatible Stockfish .nnue network before starting the five-win challenge.")
      return
    }
    if (!challengeRun && modeNeedsMittens && !mittensReady) {
      setMessage("Load Mittens browser WASM before starting this match.")
      onLoadMittens()
      return
    }
    setRunning(true)
    setMessage(challengeRun ? `Challenge game ${seriesRecords.length + 1} · colors alternate · ${seriesRecords.length % 4 === 0 ? "new" : "next"} balanced opening.` : "Tournament running · every returned move is checked against the legal move list.")
    try {
      const records = await onRun({
        games: challengeRun ? 1 : gameCount,
        mode: challengeRun ? "kc0-stockfish" : mode,
        challenge: challengeRun,
        challengeStartIndex: seriesRecords.length,
        challengeSeriesId: seriesId,
        tournamentId: `tournament-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        depth,
        timeMs: moveTimeMs,
        openingSet: challengeRun ? "balanced" : openingSet,
        networkFingerprint: networkFingerprint ?? "",
      })
      for (const record of records) {
        await saveMatch(record)
        const reviewPlies = record.searchLog.filter((entry) => entry.engine === "kc0").map((entry) => entry.ply)
        if (record.completed && reviewPlies.length) {
          const game: GameRecord = {
            id: record.id,
            createdAt: record.createdAt,
            initialFen: record.initialFen,
            moves: record.moves,
            result: record.result,
            pgn: record.pgn,
            white: record.whiteEngine,
            black: record.blackEngine,
            engineVersion: `${record.engineVersion} · ${record.stockfishVersion ?? record.mittensVersion ?? ""} · ${record.networkFingerprint ? `SHA-256 ${record.networkFingerprint}` : ""}`,
            reviewStatus: "pending-reference",
            source: "arena",
            reviewPlies,
          }
          await saveGame(game)
          onRecordSaved()
        }
      }
      setMatches((current) => [...records, ...current])
      const completed = records.filter((record) => record.verified).length
      setMessage(`${records.length} match record${records.length === 1 ? "" : "s"} saved · ${completed} terminal games verified · incomplete records remain in the ledger.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Arena run could not be completed.")
    } finally {
      setRunning(false)
      await refresh()
    }
  }

  const verified = matches.filter((match) => match.verified && match.completed)
  const overallKc0 = verified.filter((match) => (match.mode === "kc0-stockfish" || match.mode === "kc0-mittens") && match.kc0Color).reduce((summary, match) => {
    if (match.result === "1/2-1/2") summary.draw++
    else if (match.result !== "*") {
      const whiteWon = match.result === "1-0"
      if ((match.kc0Color === "w") === whiteWon) summary.win++
      else summary.loss++
    }
    return summary
  }, { win: 0, draw: 0, loss: 0 })

  const exportPgn = async (record: MatchRecord) => {
    try {
      await download(`kc0-${record.id}.pgn`, record.pgn, "application/x-chess-pgn")
      setMessage("PGN ready to save or share.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export this PGN.")
    }
  }
  const exportFen = async (record: MatchRecord) => {
    try {
      const position = new Position(record.initialFen)
      for (const move of record.moves) position.push(move)
      await download(`kc0-${record.id}.fen`, `${position.fen()}\n`, "text/plain")
      setMessage("FEN ready to save or share.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export this FEN.")
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/80 p-4" aria-labelledby="arena-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">KC0 V4.1 / arena</p>
          <h2 id="arena-title" className="mt-1 text-base font-semibold">Verified match arena</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Real worker searches only. Moves are validated before being applied; partial or illegal games are retained but excluded from verified results.</p>
        </div>
        {running && <Button className="h-9" variant="outline" onClick={onStop}>Stop and retain partial game</Button>}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Match format
          <select className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={mode} onChange={(event) => setMode(event.target.value as ArenaMatchMode)} disabled={running}>
            <optgroup label="Kao (KC0) vs engine">
              <option value="kc0-stockfish">Kao (KC0 V4.1) vs Stockfish 19 · WASM</option>
              <option value="kc0-mittens">Kao (KC0 V4.1) vs Mittens 0.8 · browser WASM</option>
              <option value="kc0-lc0" disabled>Kao vs Lc0 · browser build unavailable</option>
              <option value="kc0-berserk" disabled>Kao vs Berserk · integration pending</option>
              <option value="kc0-ethereal" disabled>Kao vs Ethereal · integration pending</option>
              <option value="kc0-rubichess" disabled>Kao vs RubiChess · integration pending</option>
              <option value="kc0-koivisto" disabled>Kao vs Koivisto · integration pending</option>
              <option value="kc0-torch" disabled>Kao vs Torch · not integrated</option>
            </optgroup>
            <optgroup label="Other tests">
              <option value="stockfish-stockfish">Stockfish 19 vs Stockfish 19</option>
              <option value="mittens-mittens">Mittens 0.8 vs Mittens 0.8</option>
              <option value="kc0-kc0">Kao (KC0 V4.1) vs Kao (KC0 V4.1)</option>
            </optgroup>
          </select>
          <p className="text-xs leading-relaxed text-muted-foreground">Stockfish requires a compatible network; Mittens runs from its embedded browser WASM bundle. Other listed engines remain disabled until a verified runtime is available.</p>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Tournament games
          <select className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={gameCount} onChange={(event) => setGameCount(Number(event.target.value))} disabled={running}>
            <option value={2}>2 games · balanced colors</option>
            <option value={4}>4 games · balanced colors</option>
            <option value={8}>8 games · balanced colors</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Depth cap
          <select className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={depth} onChange={(event) => setDepth(Number(event.target.value))} disabled={running}>
            <option value={3}>Depth 3 · fast</option><option value={5}>Depth 5 · balanced</option><option value={8}>Depth 8 · deep</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Per-move time limit
          <select className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={moveTimeMs} onChange={(event) => setMoveTimeMs(Number(event.target.value))} disabled={running}>
            <option value={100}>100 ms</option><option value={250}>250 ms</option><option value={500}>500 ms</option><option value={1000}>1,000 ms</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Opening set
          <select className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={openingSet} onChange={(event) => setOpeningSet(event.target.value as typeof openingSet)} disabled={running}>
            <option value="balanced">Balanced four-opening rotation</option><option value="open-game">Open game only</option>
          </select>
        </label>
      </div>
      {modeNeedsMittens && !mittensReady && <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-background/60 p-3">
        <p className="text-xs leading-relaxed text-muted-foreground">Mittens loads its embedded neural network in a browser worker and becomes selectable after a legal-move probe.</p>
        <Button className="h-9" variant="outline" onClick={onLoadMittens} disabled={running}>Load Mittens WASM</Button>
      </div>}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button className="h-11" onClick={() => void start(false)} disabled={running || !readyForMode}>{running ? "Tournament running…" : "Start tournament"}</Button>
        <Button className="h-11" variant="secondary" onClick={() => void start(true)} disabled={running || !stockfishReady || !networkFingerprint}>Play next five-win challenge</Button>
      </div>
      {modeNeedsStockfish && (!stockfishReady || !networkFingerprint) && <p className="text-xs leading-relaxed text-muted-foreground">Stockfish modes require its real WASM runtime and a loaded network fingerprint. Load the network in Neural Lab; no mock engine or result is used.</p>}

      <div className="rounded-lg border border-border/70 bg-background/60 p-3">
        <div className="flex items-center justify-between gap-3"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">KC0 Stockfish Dominance</h3><span className="font-mono text-sm">{Math.min(challenge.streak, 5)} / 5</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Verified consecutive KC0 wins" aria-valuemin={0} aria-valuemax={5} aria-valuenow={Math.min(challenge.streak, 5)}><div className="h-full bg-primary transition-[width]" style={{ width: `${Math.min(challenge.streak, 5) * 20}%` }} /></div>
        {challenge.best >= 5 ? <p className="mt-2 text-sm font-semibold text-primary">Achievement unlocked · five verified wins in this exact configuration.</p> : <p className="mt-2 text-xs leading-relaxed text-muted-foreground">A draw pauses the streak; a verified loss resets it. Colors alternate and the four-opening set cycles. Challenge history is append-only in this browser.</p>}
        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div><dt className="text-muted-foreground">Current streak</dt><dd className="font-mono">{challenge.streak}</dd></div>
          <div><dt className="text-muted-foreground">Best streak</dt><dd className="font-mono">{challenge.best}</dd></div>
          <div><dt className="text-muted-foreground">W / D / L</dt><dd className="font-mono">{challenge.wins} / {challenge.draws} / {challenge.losses}</dd></div>
          <div><dt className="text-muted-foreground">Config</dt><dd className="truncate font-mono" title={`KC0 V${KC0_RELEASE_VERSION} · Stockfish 19 · ${networkName ?? "no network"} · ${networkFingerprint ?? "network hash pending"}`}>d{depth} · {moveTimeMs}ms</dd></div>
        </dl>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-background/60 p-3 text-xs">
        <div><p className="text-muted-foreground">Verified KC0 wins</p><p className="font-mono text-lg">{overallKc0.win}</p></div>
        <div><p className="text-muted-foreground">Draws</p><p className="font-mono text-lg">{overallKc0.draw}</p></div>
        <div><p className="text-muted-foreground">Losses</p><p className="font-mono text-lg">{overallKc0.loss}</p></div>
      </div>
      <Progression matches={matches} challengeSeriesId={seriesId} refreshKey={refreshKey} />

      {progress && running && <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs" role="status" aria-live="polite">{progress}</p>}
      <p className="text-xs leading-relaxed text-muted-foreground" role="status" aria-live="polite">{message}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">Logged per move: engine side, UCI move, search score, depth, nodes and elapsed time. Time limit is {moveTimeMs} ms per move at depth {depth}; it is a reproducible browser setting, not a claim of equal hardware performance or Elo.</p>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Match history · {matches.length}</h3>
        {matches.length ? <ul className="flex max-h-72 flex-col gap-2 overflow-auto">
          {matches.slice(0, 20).map((match) => <li key={match.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/60 p-3 text-xs">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{match.whiteEngine} vs {match.blackEngine} · {match.result} · {match.openingName}</p>
              <p className="mt-1 text-muted-foreground">{new Date(match.createdAt).toLocaleString()} · {match.moves.length} plies · {match.verified ? "verified terminal game" : match.errorMessage ?? "incomplete / unverified"}</p>
              <p className="mt-1 truncate text-muted-foreground">{match.networkName ? `${match.stockfishVersion ?? "Stockfish 19"} · ${match.networkName} · ${match.networkFingerprint?.slice(0, 12)} · ` : match.mittensVersion ? `${match.mittensVersion} · ` : ""}depth {match.depth} · {match.timeMs} ms/move</p>
            </div>
            <div className="flex gap-2"><Button className="h-8" variant="outline" onClick={() => exportPgn(match)}>PGN</Button><Button className="h-8" variant="outline" onClick={() => exportFen(match)}>Final FEN</Button></div>
          </li>)}
        </ul> : <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No matches recorded yet. Select Stockfish with a loaded network, or select Mittens and load its browser WASM, then start a tournament.</p>}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">Stockfish-versus-Stockfish and same-build KC0-versus-KC0 are plumbing checks, not KC0 strength evidence. The five-win challenge only counts completed, legal KC0-vs-Stockfish games from this exact network/configuration series.</p>
    </section>
  )
}
