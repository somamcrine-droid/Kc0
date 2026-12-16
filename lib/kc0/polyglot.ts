import { getBookMoves } from "polyglot-book-js"
import { moveUci, type Move } from "./engine"

export function choosePolyglotMove(fen: string, data: ArrayBuffer, legalMoves: Move[]): Move | null {
  if (data.byteLength === 0 || data.byteLength % 16 !== 0) {
    throw new Error("Invalid Polyglot book length; expected complete 16-byte records.")
  }

  const legalByUci = new Map(legalMoves.map((move) => [moveUci(move), move]))
  const candidates = getBookMoves(fen, data)
    .map((entry) => ({ move: legalByUci.get(entry.uci), weight: Math.max(0, entry.weight) }))
    .filter((entry): entry is { move: Move; weight: number } => !!entry.move)

  if (!candidates.length) return null
  const totalWeight = candidates.reduce((sum, entry) => sum + entry.weight, 0)
  if (totalWeight <= 0) return candidates[Math.floor(Math.random() * candidates.length)].move

  let pick = Math.random() * totalWeight
  for (const candidate of candidates) {
    pick -= candidate.weight
    if (pick < 0) return candidate.move
  }
  return candidates[candidates.length - 1].move
}
