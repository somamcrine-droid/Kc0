import { parseSquare, Position, type Move } from "./engine"

export type UciInfo = {
  depth?: number
  seldepth?: number
  nodes?: number
  nps?: number
  score?: { kind: "cp" | "mate"; value: number }
  pv: string[]
}

export type UciOption = {
  name: string
  type: "check" | "spin" | "combo" | "string" | "button"
  defaultValue?: string
  min?: number
  max?: number
}

export function parseUciIdentity(line: string): { kind: "name" | "author"; value: string } | null {
  const match = line.match(/^id (name|author)\s+(.+)$/)
  return match ? { kind: match[1] as "name" | "author", value: match[2].trim() } : null
}

export function parseUciOption(line: string): UciOption | null {
  const match = line.match(/^option name (.+?) type (check|spin|combo|string|button)(.*)$/)
  if (!match) return null
  const [, name, type, metadata] = match
  const defaultValue = metadata.match(/(?:^|\s)default (.*?)(?=\s+(?:min|max|var)\s|$)/)?.[1]
  const min = metadata.match(/(?:^|\s)min (-?\d+)/)?.[1]
  const max = metadata.match(/(?:^|\s)max (-?\d+)/)?.[1]
  return {
    name,
    type: type as UciOption["type"],
    defaultValue,
    min: min === undefined ? undefined : Number(min),
    max: max === undefined ? undefined : Number(max),
  }
}

export function stockfishResourceCommands(options: UciOption[]): string[] {
  const commands: string[] = []
  const threads = options.find((option) => option.name.toLowerCase() === "threads" && option.type === "spin")
  if (threads) {
    const value = Math.max(threads.min ?? 1, Math.min(1, threads.max ?? 1))
    commands.push(`setoption name ${threads.name} value ${value}`)
  }
  const hash = options.find((option) => option.name.toLowerCase() === "hash" && option.type === "spin")
  if (hash) {
    const value = Math.max(hash.min ?? 1, Math.min(16, hash.max ?? 16))
    commands.push(`setoption name ${hash.name} value ${value}`)
  }
  return commands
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
