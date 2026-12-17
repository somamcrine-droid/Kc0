import { Position, moveUci } from "./engine"
import type { GameRecord } from "./persistence"

export const OPPONENT_PROFILE_MIN_GAMES = 5

export interface OpponentProfile {
  opponent: string
  games: number
  available: boolean
  sampleMessage: string
  wins: number
  draws: number
  losses: number
  captureRate: number | null
  checkingMoveRate: number | null
  castleRate: number | null
  firstMovePreferences: { move: string; games: number; share: number }[]
  evidence: {
    moves: number
    captures: number
    checkingMoves: number
    castles: number
  }
}

function emptyProfile(opponent: string, games: number): OpponentProfile {
  return {
    opponent,
    games,
    available: games >= OPPONENT_PROFILE_MIN_GAMES,
    sampleMessage: games >= OPPONENT_PROFILE_MIN_GAMES
      ? ""
      : `Need ${OPPONENT_PROFILE_MIN_GAMES - games} more saved games before showing a profile.`,
    wins: 0,
    draws: 0,
    losses: 0,
    captureRate: null,
    checkingMoveRate: null,
    castleRate: null,
    firstMovePreferences: [],
    evidence: { moves: 0, captures: 0, checkingMoves: 0, castles: 0 },
  }
}

/** Summarizes only recorded move facts; it intentionally makes no personality or skill claims. */
export function buildOpponentProfile(games: GameRecord[], opponent: string): OpponentProfile {
  const normalizedName = opponent.trim().toLocaleLowerCase()
  const matching = normalizedName
    ? games.filter((game) => game.white.trim().toLocaleLowerCase() === normalizedName || game.black.trim().toLocaleLowerCase() === normalizedName)
    : []
  const profile = emptyProfile(opponent.trim(), matching.length)
  const firstMoves = new Map<string, number>()
  if (!profile.available) return profile

  for (const game of matching) {
    const playerColor = game.white.trim().toLocaleLowerCase() === normalizedName ? "w" : "b"
    if (game.result === "1/2-1/2") profile.draws++
    else if ((game.result === "1-0" && playerColor === "w") || (game.result === "0-1" && playerColor === "b")) profile.wins++
    else profile.losses++

    let position: Position
    let opponentMovesInGame = 0
    try {
      position = new Position(game.initialFen)
      for (const move of game.moves) {
        const legalMove = position.legalMoves().find((candidate) => moveUci(candidate) === moveUci(move))
        if (!legalMove) break
        const mover = position.side
        const movingPiece = position.board[legalMove.frm]
        const isCapture = Boolean(position.board[legalMove.to]) || legalMove.enPassant
        if (mover === playerColor) {
          profile.evidence.moves++
          opponentMovesInGame++
          if (isCapture) profile.evidence.captures++
          if (legalMove.castle) profile.evidence.castles++
          if (opponentMovesInGame === 1) {
            const key = moveUci(legalMove)
            firstMoves.set(key, (firstMoves.get(key) ?? 0) + 1)
          }
        }
        position.push(legalMove)
        if (mover === playerColor && position.inCheck()) profile.evidence.checkingMoves++
        if (position.result()) break
        if (!movingPiece) break
      }
    } catch {
      // Invalid imported records contribute their outcome, but not move-derived observations.
    }
  }

  if (profile.evidence.moves > 0) {
    profile.captureRate = profile.evidence.captures / profile.evidence.moves
    profile.checkingMoveRate = profile.evidence.checkingMoves / profile.evidence.moves
    profile.castleRate = profile.evidence.castles / profile.games
  }
  profile.firstMovePreferences = [...firstMoves.entries()]
    .map(([move, count]) => ({ move, games: count, share: count / matching.length }))
    .sort((a, b) => b.games - a.games || a.move.localeCompare(b.move))
    .slice(0, 5)
  return profile
}
