import { moveUci, type Move, type Position } from "./engine"
import type { MistakeCategory, MistakeRecord, MistakeSeverity } from "./persistence"

export interface ReferenceMoveAnalysis {
  gameId: string
  ply: number
  position: Position
  chosenMove: Move
  evaluationBeforeWhite: number
  evaluationAfterWhite: number
  bestMove: Move
  bestContinuation: Move[]
  bestEvaluationBeforeWhite: number
  referenceEngine: string
}

export function mistakeSeverity(centipawnLoss: number): MistakeSeverity | null {
  if (centipawnLoss >= 300) return "blunder"
  if (centipawnLoss >= 100) return "mistake"
  if (centipawnLoss >= 50) return "inaccuracy"
  return null
}

function categoryFor(position: Position, move: Move, loss: number): MistakeCategory {
  const piece = position.board[move.frm]?.toLowerCase()
  const captured = !!position.board[move.to] || move.enPassant
  const moveNumber = position.fullmove
  const pieces = position.board.filter(Boolean).length
  if (pieces <= 12) return "Endgame mistakes"
  if (moveNumber <= 10) return "Opening mistakes"
  if (position.inCheck()) return "Defensive mistakes"
  if (captured || move.promotion) return "Tactical mistakes"
  if (piece === "p") return "Pawn structure mistakes"
  if (piece === "k") return "King safety mistakes"
  if (loss >= 250) return "Calculation mistakes"
  return "Positional mistakes"
}

function explanation(category: MistakeCategory, severity: MistakeSeverity, loss: number): string {
  const degree = severity === "blunder" ? "large" : severity === "mistake" ? "clear" : "small"
  return `${degree[0].toUpperCase()}${degree.slice(1)} evaluation loss (${Math.round(loss)} cp) compared with the supplied reference engine. The ${category.toLowerCase()} label is a position-based heuristic, not a human judgment.`
}

function exerciseFor(category: MistakeCategory, fen: string, chosen: Move, best: Move): string {
  return `Revisit ${fen}. Find a move that preserves the position’s evaluation before considering ${moveUci(chosen)}; compare your choice with ${moveUci(best)}.`
}

export function buildMistakeRecord(analysis: ReferenceMoveAnalysis, now = new Date()): MistakeRecord | null {
  const mover = analysis.position.side as "w" | "b"
  const loss = mover === "w"
    ? analysis.bestEvaluationBeforeWhite - analysis.evaluationAfterWhite
    : analysis.evaluationAfterWhite - analysis.bestEvaluationBeforeWhite
  const boundedLoss = Math.max(0, Math.min(5000, Math.round(loss)))
  const severity = mistakeSeverity(boundedLoss)
  if (!severity || moveUci(analysis.chosenMove) === moveUci(analysis.bestMove)) return null
  const fen = analysis.position.fen()
  const category = categoryFor(analysis.position, analysis.chosenMove, boundedLoss)
  return {
    id: `${analysis.gameId}:${analysis.ply}`,
    gameId: analysis.gameId,
    createdAt: now.toISOString(),
    ply: analysis.ply,
    color: mover,
    fen,
    chosenMove: analysis.chosenMove,
    alternativeMove: analysis.bestMove,
    evaluationBefore: analysis.bestEvaluationBeforeWhite,
    evaluationAfter: analysis.evaluationAfterWhite,
    bestContinuation: analysis.bestContinuation,
    centipawnLoss: boundedLoss,
    severity,
    category,
    explanation: explanation(category, severity, boundedLoss),
    exercise: exerciseFor(category, fen, analysis.chosenMove, analysis.bestMove),
    referenceEngine: analysis.referenceEngine,
  }
}
