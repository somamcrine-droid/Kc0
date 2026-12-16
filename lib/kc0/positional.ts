import type { Position } from "./engine"
import { squareName } from "./engine"

export interface SidePositionalSummary {
  activity: number
  pawnStructure: number
  kingSafety: number
  coordination: number
  mobility: number
  outposts: string[]
  weakSquares: string[]
  worstPlacedPiece: string | null
  plans: string[]
}

export interface PositionalAnalysis {
  score: number
  white: SidePositionalSummary
  black: SidePositionalSummary
  phase: "opening/middlegame" | "endgame"
}

const KNIGHT_STEPS = [-33, -31, -18, -14, 14, 18, 31, 33]
const BISHOP_DIRS = [-17, -15, 15, 17]
const ROOK_DIRS = [-16, -1, 1, 16]
const valid = (square: number) => square >= 0 && square < 128 && (square & 0x88) === 0
const isWhite = (piece: string) => piece >= "A" && piece <= "Z"
const belongsTo = (piece: string, color: "w" | "b") => isWhite(piece) === (color === "w")
const relativeRank = (square: number, color: "w" | "b") => color === "w" ? 7 - (square >> 4) : square >> 4
const centerWeight = (square: number) => 7 - ((Math.abs(2 * (square & 7) - 7) + Math.abs(2 * (square >> 4) - 7)) >> 1)

function mobilityFor(pos: Position, square: number, kind: string, color: "w" | "b"): number {
  const dirs = kind === "n" ? KNIGHT_STEPS : kind === "b" ? BISHOP_DIRS : kind === "r" ? ROOK_DIRS : kind === "q" ? [...BISHOP_DIRS, ...ROOK_DIRS] : []
  let mobility = 0
  for (const direction of dirs) {
    let target = square + direction
    while (valid(target)) {
      const occupant = pos.board[target]
      if (!occupant || !belongsTo(occupant, color)) mobility++
      if (occupant || kind === "n") break
      target += direction
    }
  }
  return mobility
}

function pawnSupports(pos: Position, square: number, color: "w" | "b"): boolean {
  const sourceRank = (square >> 4) + (color === "w" ? 1 : -1)
  for (const fileOffset of [-1, 1]) {
    const file = (square & 7) + fileOffset
    if (file < 0 || file > 7 || sourceRank < 0 || sourceRank > 7) continue
    if (pos.board[sourceRank * 16 + file] === (color === "w" ? "P" : "p")) return true
  }
  return false
}

function summarizeSide(pos: Position, color: "w" | "b", phase: number): SidePositionalSummary {
  const enemy: "w" | "b" = color === "w" ? "b" : "w"
  const pawns: number[] = []
  const enemyPawns: number[] = []
  const pieces: { square: number; kind: string; mobility: number }[] = []
  const files = new Array(8).fill(0)
  let activity = 0
  let mobilityTotal = 0
  let bishopCount = 0
  let rookSquares: number[] = []
  let kingSquare: number | null = null

  for (let square = 0; square < 128; square++) {
    if (!valid(square)) continue
    const piece = pos.board[square]
    if (!piece) continue
    const pieceColor = belongsTo(piece, color) ? color : enemy
    const kind = piece.toLowerCase()
    if (kind === "p") {
      if (pieceColor === color) { pawns.push(square); files[square & 7]++ }
      else enemyPawns.push(square)
      continue
    }
    if (pieceColor !== color) continue
    if (kind === "k") { kingSquare = square; continue }
    if (kind === "b") bishopCount++
    if (kind === "r") rookSquares.push(square)
    const mobility = mobilityFor(pos, square, kind, color)
    mobilityTotal += mobility
    const attacked = pos.attacked(square, enemy)
    const defended = pos.attacked(square, color)
    activity += Math.min(mobility, 12) * (kind === "n" || kind === "b" ? 2 : 1)
    if (attacked && !defended) activity -= kind === "q" ? 3 : kind === "r" ? 4 : 5
    pieces.push({ square, kind, mobility })
  }

  let pawnStructure = 0
  const weakSquares: string[] = []
  for (let file = 0; file < 8; file++) {
    if (files[file] > 1) pawnStructure -= 12 * (files[file] - 1)
    if (files[file] > 0 && (file === 0 || files[file - 1] === 0) && (file === 7 || files[file + 1] === 0)) pawnStructure -= 10 * files[file]
  }
  for (const pawn of pawns) {
    const file = pawn & 7
    const rank = pawn >> 4
    const passed = !enemyPawns.some((enemyPawn) => Math.abs((enemyPawn & 7) - file) <= 1 && (color === "w" ? (enemyPawn >> 4) < rank : (enemyPawn >> 4) > rank))
    if (passed) {
      const advance = relativeRank(pawn, color)
      pawnStructure += 10 + advance * advance * 2
      const supported = pawnSupports(pos, pawn, color)
      if (supported) pawnStructure += 7
    }
    const adjacentFriendly = pawns.some((other) => other !== pawn && Math.abs((other & 7) - file) === 1)
    if (!adjacentFriendly) weakSquares.push(squareName(pawn))
  }

  const outposts: string[] = []
  for (const piece of pieces) {
    if (piece.kind !== "n" && piece.kind !== "b") continue
    const square = piece.square
    const rank = relativeRank(square, color)
    const enemyCanChallenge = enemyPawns.some((pawn) => Math.abs((pawn & 7) - (square & 7)) <= 1 && relativeRank(pawn, enemy) < relativeRank(square, enemy))
    if (rank >= 3 && pawnSupports(pos, square, color) && !enemyCanChallenge) {
      outposts.push(squareName(square))
      activity += piece.kind === "n" ? 17 : 10
    }
  }

  let coordination = bishopCount >= 2 ? 24 : 0
  for (let i = 0; i < rookSquares.length; i++) {
    for (let j = i + 1; j < rookSquares.length; j++) {
      const a = rookSquares[i]
      const b = rookSquares[j]
      const sameFile = (a & 7) === (b & 7)
      const sameRank = (a >> 4) === (b >> 4)
      if (!sameFile && !sameRank) continue
      const step = sameFile ? (b > a ? 16 : -16) : (b > a ? 1 : -1)
      let clear = true
      for (let square = a + step; square !== b; square += step) if (pos.board[square]) { clear = false; break }
      if (clear) coordination += 12
    }
  }

  let kingSafety = 0
  if (kingSquare !== null && phase > 5) {
    for (let df = -1; df <= 1; df++) {
      const file = (kingSquare & 7) + df
      const rank = (kingSquare >> 4) + (color === "w" ? -1 : 1)
      if (file < 0 || file > 7 || rank < 0 || rank > 7) continue
      const square = rank * 16 + file
      const shield = pos.board[square]
      if (shield && shield.toLowerCase() === "p" && belongsTo(shield, color)) kingSafety += 7
      if (pos.attacked(square, enemy)) kingSafety -= 8
    }
    if (pos.attacked(kingSquare, enemy)) kingSafety -= 24
  }

  let worstPlacedPiece: string | null = null
  if (pieces.length) {
    const worst = [...pieces].sort((a, b) => (a.mobility - (a.kind === "n" || a.kind === "b" ? 2 : 0)) - (b.mobility - (b.kind === "n" || b.kind === "b" ? 2 : 0)))[0]
    worstPlacedPiece = `${worst.kind.toUpperCase()} on ${squareName(worst.square)}`
  }

  const plans: string[] = []
  if (worstPlacedPiece && pieces.some((piece) => piece.mobility <= 2)) plans.push(`Improve the restricted piece (${worstPlacedPiece})`)
  if (outposts.length) plans.push(`Consolidate the outpost on ${outposts[0]}`)
  if (rookSquares.some((square) => files[square & 7] === 0)) plans.push("Occupy an open or semi-open file with a rook")
  if (pawns.some((pawn) => {
    const f = pawn & 7
    return (color === "w" ? pawn >> 4 >= 3 : pawn >> 4 <= 4) && enemyPawns.some((enemyPawn) => Math.abs((enemyPawn & 7) - f) <= 1)
  })) plans.push("Assess a central or flank pawn break before advancing")
  if (weakSquares.length) plans.push(`Create pressure against the pawn weakness on ${weakSquares[0]}`)
  if (!plans.length) plans.push("Maintain coordination and improve king activity")

  return { activity, pawnStructure, kingSafety, coordination, mobility: mobilityTotal, outposts, weakSquares, worstPlacedPiece, plans: plans.slice(0, 3) }
}

export function analyzePosition(pos: Position): PositionalAnalysis {
  let phase = 0
  for (let square = 0; square < 128; square++) {
    if (!valid(square)) continue
    const kind = pos.board[square]?.toLowerCase()
    phase += kind === "q" ? 4 : kind === "r" ? 2 : kind === "b" || kind === "n" ? 1 : 0
  }
  const phaseName = phase > 8 ? "opening/middlegame" : "endgame"
  const white = summarizeSide(pos, "w", phase)
  const black = summarizeSide(pos, "b", phase)
  const sideScore = (summary: SidePositionalSummary) => summary.activity + summary.pawnStructure + summary.kingSafety + summary.coordination
  return { score: sideScore(white) - sideScore(black), white, black, phase: phaseName }
}
