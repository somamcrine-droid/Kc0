import { parseSquare, Position, type Move } from "./engine"

export type UciInfo = {
  depth?: number
  seldepth?: number
  nodes?: number
  nps?: number
  score?: { kind: "cp" | "mate"; value: number }
  pv: string[]
}

export function parseUciMove(position: Position, token: string): Move | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(token)) return null
  const from = parseSquare(token.slice(0, 2))
  const to = parseSquare(token.slice(2, 4))
  const promotion = token[4] ?? ""
  return position.legalMoves().find((move) => move.frm === from && move.to === to && move.promotion === promotion) ?? null
}

export function parseUciPv(position: Position, tokens: string[]): Move[] {
  const replay = position.copy()
  const moves: Move[] = []
  for (const token of tokens) {
    const move = parseUciMove(replay, token)
    if (!move) break
    moves.push(move)
    replay.push(move)
  }
  return moves
}

export function parseUciInfo(line: string): UciInfo | null {
  if (!line.startsWith("info ")) return null
  const number = (key: string) => {
    const match = line.match(new RegExp(`(?:^|\\s)${key} (\\d+)`))
    return match ? Number(match[1]) : undefined
  }
  const score = line.match(/(?:^|\s)score (cp|mate) (-?\d+)/)
  const pv = line.match(/(?:^|\s)pv (.+)$/)?.[1]?.trim().split(/\s+/) ?? []
  return {
    depth: number("depth"),
    seldepth: number("seldepth"),
    nodes: number("nodes"),
    nps: number("nps"),
    score: score ? { kind: score[1] as "cp" | "mate", value: Number(score[2]) } : undefined,
    pv,
  }
}
