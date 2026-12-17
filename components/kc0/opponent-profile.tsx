"use client"

import { useEffect, useMemo, useState } from "react"
import { buildOpponentProfile, type OpponentProfile as Profile } from "@/lib/kc0/opponent-model"
import { listGames, type GameRecord } from "@/lib/kc0/persistence"

const percent = (value: number | null) => value === null ? "Not available" : `${Math.round(value * 100)}%`

export function OpponentProfilePanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [games, setGames] = useState<GameRecord[]>([])
  const [opponent, setOpponent] = useState("")
  const [loadError, setLoadError] = useState("")

  useEffect(() => {
    let mounted = true
    void listGames().then((records) => {
      if (mounted) setGames(records)
    }).catch((error) => {
      if (mounted) setLoadError(error instanceof Error ? error.message : "Saved game history is unavailable.")
    })
    return () => { mounted = false }
  }, [refreshKey])

  const profile: Profile = useMemo(() => buildOpponentProfile(games, opponent), [games, opponent])

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3" aria-labelledby="opponent-profile-title">
      <div>
        <h2 id="opponent-profile-title" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Opponent evidence</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Uses only saved games whose White or Black player name matches exactly. Rates describe recorded moves, not estimated playing style or strength.</p>
      </div>
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        Saved-game player name
        <input
          value={opponent}
          onChange={(event) => setOpponent(event.target.value)}
          autoComplete="off"
          className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          placeholder="Enter the exact name in your game records"
        />
      </label>
      {loadError ? <p role="status" className="text-sm text-destructive">{loadError}</p> : !opponent.trim() ? (
        <p className="text-sm text-muted-foreground">Enter a player name to analyze saved history. No tendencies are inferred from the current position alone.</p>
      ) : !profile.available ? (
        <p role="status" className="text-sm text-muted-foreground">{profile.games === 0 ? "No matching saved games." : `${profile.games} matching game${profile.games === 1 ? "" : "s"}.`} {profile.sampleMessage}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">Based on {profile.games} saved games · {profile.evidence.moves} opponent moves</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Record</dt><dd>{profile.wins}W · {profile.draws}D · {profile.losses}L</dd>
            <dt className="text-muted-foreground">Moves capturing</dt><dd>{percent(profile.captureRate)} ({profile.evidence.captures})</dd>
            <dt className="text-muted-foreground">Moves giving check</dt><dd>{percent(profile.checkingMoveRate)} ({profile.evidence.checkingMoves})</dd>
            <dt className="text-muted-foreground">Games castling</dt><dd>{percent(profile.castleRate)} ({profile.evidence.castles})</dd>
          </dl>
          <div>
            <h3 className="text-xs font-medium text-muted-foreground">First move frequencies</h3>
            {profile.firstMovePreferences.length ? <ul className="mt-1 flex flex-wrap gap-2">{profile.firstMovePreferences.map((entry) => <li key={entry.move} className="rounded-md border border-border px-2 py-1 font-mono text-xs">{entry.move} · {entry.games}/{profile.games}</li>)}</ul> : <p className="mt-1 text-xs text-muted-foreground">No complete first-move observations.</p>}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">These are descriptive frequencies only. The engine does not alter search or choose a move based on a guessed opponent mistake.</p>
        </div>
      )}
    </section>
  )
}
