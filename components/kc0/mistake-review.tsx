"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { MistakeCategory, MistakeRecord, GameRecord, exportArchive, importArchive, listGames, listMistakes, saveGame } from "@/lib/kc0/persistence"
import { moveUci } from "@/lib/kc0/engine"

const categories: MistakeCategory[] = [
  "Tactical mistakes", "Positional mistakes", "Calculation mistakes", "King safety mistakes",
  "Pawn structure mistakes", "Endgame mistakes", "Opening mistakes", "Time management mistakes",
  "Defensive mistakes", "Evaluation mistakes",
]

type Props = {
  onAnalyzeGame: (game: GameRecord) => Promise<number>
  stockfishReady: boolean
  refreshKey?: number
}

export function MistakeReview({ onAnalyzeGame, stockfishReady, refreshKey = 0 }: Props) {
  const [games, setGames] = useState<GameRecord[]>([])
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([])
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("all")
  const [busyGame, setBusyGame] = useState<string | null>(null)
  const [message, setMessage] = useState("Loading local review archive…")
  const importRef = useRef<HTMLInputElement>(null)

  const refresh = async () => {
    try {
      const [nextGames, nextMistakes] = await Promise.all([listGames(), listMistakes()])
      nextGames.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      nextMistakes.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      setGames(nextGames)
      setMistakes(nextMistakes)
      setMessage(nextGames.length ? `${nextGames.length} saved games · ${nextMistakes.length} reference-checked mistakes` : "No completed games saved on this device yet.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read local KC0 storage.")
    }
  }

  useEffect(() => { void refresh() }, [refreshKey])

  const filteredMistakes = useMemo(() => {
    const term = query.trim().toLowerCase()
    return mistakes.filter((item) => (category === "all" || item.category === category) && (!term ||
      [item.explanation, item.category, item.referenceEngine, item.exercise, item.fen, item.severity].some((value) => value.toLowerCase().includes(term))))
  }, [category, mistakes, query])

  const review = async (game: GameRecord) => {
    setBusyGame(game.id)
    setMessage(`Analyzing ${game.moves.length} plies with Stockfish…`)
    try {
      const count = await onAnalyzeGame(game)
      await refresh()
      setMessage(`Reference review complete · ${count} mistakes met the stored thresholds.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Reference analysis could not be completed.")
    } finally {
      setBusyGame(null)
    }
  }

  const downloadArchive = async () => {
    try {
      const contents = await exportArchive()
      const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }))
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = `kc0-v3-backup-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      setMessage("KC0 archive downloaded. Keep a copy to protect this device-local data.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not export the KC0 archive.")
    }
  }

  const loadArchive = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 25_000_000) throw new Error("Backup is larger than the 25 MB safety limit.")
      const counts = await importArchive(await file.text())
      await refresh()
      setMessage(`Imported ${counts.games} games, ${counts.mistakes} mistakes, ${counts.models} models and ${counts.matches} matches.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import this archive.")
    } finally {
      if (importRef.current) importRef.current.value = ""
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/80 p-4" aria-labelledby="mistake-review-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">KC0 V3 / memory</p>
          <h2 id="mistake-review-title" className="mt-1 text-base font-semibold">Mistake review</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Game records stay in this browser. Reference labels are created only from an actual Stockfish review.</p>
        </div>
        <div className="flex gap-2">
          <Button className="h-9" variant="outline" onClick={() => void downloadArchive()}>Backup</Button>
          <Button className="h-9" variant="outline" onClick={() => importRef.current?.click()}>Restore</Button>
          <input ref={importRef} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => void loadArchive(event.currentTarget.files?.[0])} aria-label="Restore KC0 backup" />
        </div>
      </div>

      {games.length > 0 && <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-background/60 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Completed games</h3>
        <ul className="flex flex-col gap-2">
          {games.slice(0, 8).map((game) => <li key={game.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate">{game.source === "arena" ? "Arena" : "Game"} · {new Date(game.createdAt).toLocaleString()} · {game.white} vs {game.black} · {game.result} · {game.reviewPlies?.length ?? game.moves.length} reviewed plies</span>
            <Button className="h-8" variant="secondary" onClick={() => void review(game)} disabled={!stockfishReady || !!busyGame}>
              {busyGame === game.id ? "Reviewing…" : stockfishReady ? game.reviewStatus === "reviewed" ? "Reanalyze" : "Review with Stockfish" : "Stockfish required"}
            </Button>
            {game.reviewStatus === "reviewed" && <span className="rounded-full border border-border px-2 py-1 text-muted-foreground">Reviewed</span>}
          </li>)}
        </ul>
      </div>}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_220px]">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Search mistakes
          <input className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search explanation, FEN, category…" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Category
          <select className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
      </div>

      {filteredMistakes.length ? <ul className="flex max-h-80 flex-col gap-2 overflow-auto">
        {filteredMistakes.map((item) => <li key={item.id} className="rounded-lg border border-border/70 bg-background/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{item.category}</h3>
            <span className="font-mono text-xs text-primary">{item.severity} · −{item.centipawnLoss} cp</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.explanation}</p>
          <p className="mt-2 font-mono text-xs">{item.fen}</p>
          <p className="mt-1 text-xs">Played {moveUci(item.chosenMove)} · alternative {moveUci(item.alternativeMove)} · {item.referenceEngine}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Exercise: {item.exercise}</p>
        </li>)}
      </ul> : <p className="rounded-lg border border-dashed border-border p-4 text-sm leading-relaxed text-muted-foreground">{mistakes.length ? "No mistakes match these filters." : "No reference-checked mistakes yet. Finish a game, then review it with Stockfish. KC0-only scores are not used as an independent reference."}</p>}
      <p className="text-xs leading-relaxed text-muted-foreground" role="status" aria-live="polite">{message}</p>
    </section>
  )
}
