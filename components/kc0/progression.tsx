"use client"

import { useEffect, useMemo, useState } from "react"
import { challengeProgress } from "@/lib/kc0/arena"
import { Position } from "@/lib/kc0/engine"
import type { GameRecord, MatchRecord } from "@/lib/kc0/persistence"
import { listGames } from "@/lib/kc0/persistence"

type Props = { matches: MatchRecord[]; challengeSeriesId: string; refreshKey: number }

export function Progression({ matches, challengeSeriesId, refreshKey }: Props) {
  const [games, setGames] = useState<GameRecord[]>([])
  const [message, setMessage] = useState("")

  useEffect(() => {
    let active = true
    void listGames().then((records) => {
      if (active) setGames(records)
    }).catch((error) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not read local achievement history.")
    })
    return () => { active = false }
  }, [matches.length, refreshKey])

  const challengeRecords = useMemo(() => matches.filter((record) => record.challengeSeriesId === challengeSeriesId), [challengeSeriesId, matches])
  const streak = challengeProgress(challengeRecords)
  const achievements = useMemo(() => {
    const firstVictory = games.some((game) => (game.white === "Player" && game.result === "1-0") || (game.black === "Player" && game.result === "0-1"))
    const firstStockfishMatch = matches.some((match) => match.verified && match.completed && (match.mode === "kc0-stockfish" || match.mode === "stockfish-stockfish"))
    const endgameVictory = games.some((game) => {
      const playerWon = (game.white === "Player" && game.result === "1-0") || (game.black === "Player" && game.result === "0-1")
      if (!playerWon) return false
      const position = new Position(game.initialFen)
      if (position.board.filter(Boolean).length <= 8) return true
      for (const move of game.moves) {
        if (!position.legalMoves().some((legal) => legal.frm === move.frm && legal.to === move.to && legal.promotion === move.promotion)) break
        position.push(move)
        if (position.board.filter(Boolean).length <= 8) return true
      }
      return false
    })
    const tournamentChampion = [...new Set(matches.filter((match) => !match.challengeAttempt).map((match) => match.tournamentId))].some((id) => {
      const group = matches.filter((match) => match.tournamentId === id)
      return group.length > 0 && group.length === group[0].tournamentSize && group.every((match) => match.mode === "kc0-stockfish" && match.verified && match.completed && match.kc0Color && ((match.kc0Color === "w") === (match.result === "1-0")))
    })
    return [
      { title: "First Victory", unlocked: firstVictory, proof: "A saved Player win in a completed game." },
      { title: "First Stockfish Match", unlocked: firstStockfishMatch, proof: "A completed, legal Stockfish match in the local ledger." },
      { title: "Endgame Specialist", unlocked: endgameVictory, proof: "A saved Player win after the position reached eight or fewer pieces." },
      { title: "Five Consecutive Stockfish Wins", unlocked: streak.best >= 5, proof: "Five verified wins in the same network and resource configuration." },
      { title: "Tournament Champion", unlocked: tournamentChampion, proof: "A full, verified KC0-vs-Stockfish tournament sweep." },
      { title: "Tactical Genius", unlocked: false, proof: "Locked · requires a reproducible tactical training suite." },
      { title: "Perfect Defense", unlocked: false, proof: "Locked · requires a verified defensive-resource criterion." },
      { title: "KC0 V2 Defeated", unlocked: false, proof: "Unavailable · no independently runnable V2 opponent is bundled." },
      { title: "KC0 V3 Released", unlocked: false, proof: "Locked · a local preview is not a production release." },
    ]
  }, [games, matches, streak.best])

  const unlockedCount = achievements.filter((achievement) => achievement.unlocked).length

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/80 p-4" aria-labelledby="progression-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">KC0 V3 / progression</p><h2 id="progression-title" className="mt-1 text-base font-semibold">Achievements</h2></div>
        <span className="font-mono text-sm text-muted-foreground">{unlockedCount} / {achievements.length} unlocked</span>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {achievements.map((achievement) => <li key={achievement.title} className={`rounded-lg border p-3 ${achievement.unlocked ? "border-primary/50 bg-primary/5" : "border-border/70 bg-background/50"}`}>
          <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{achievement.title}</h3><span className={`font-mono text-[10px] uppercase tracking-wide ${achievement.unlocked ? "text-primary" : "text-muted-foreground"}`}>{achievement.unlocked ? "Unlocked" : "Locked"}</span></div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{achievement.proof}</p>
        </li>)}
      </ul>
      {message && <p className="text-xs text-muted-foreground" role="status">{message}</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">Unlocks are derived from local saved game and match records. They are progress markers, not proof of universal engine strength.</p>
    </section>
  )
}
