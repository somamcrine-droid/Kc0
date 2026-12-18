// TypeScript port of KaoChessZero v0.2.0: 0x88 rules, alpha-beta search, MCTS, SAN/PGN.
import { evaluateNnueWhite, type NnueModel } from "./nnue"
import { analyzePosition } from "./positional"

export type EvaluationMode = "classical" | "neural" | "hybrid"
export type EngineProfile = "lite" | "standard" | "maximum"

export const ENGINE_PROFILES: Record<EngineProfile, { label: string; defaultDepth: number; maxDepth: number; defaultTimeSec: number; maxTimeMs: number; mctsSimulationsPerDepth: number; defaultEvaluationMode: EvaluationMode }> = {
  lite: { label: "KC0 Lite", defaultDepth: 2, maxDepth: 3, defaultTimeSec: 1, maxTimeMs: 1500, mctsSimulationsPerDepth: 60, defaultEvaluationMode: "classical" },
  standard: { label: "KC0 Standard", defaultDepth: 4, maxDepth: 6, defaultTimeSec: 3, maxTimeMs: 6000, mctsSimulationsPerDepth: 120, defaultEvaluationMode: "classical" },
  maximum: { label: "KC0 Maximum", defaultDepth: 6, maxDepth: 8, defaultTimeSec: 8, maxTimeMs: 20000, mctsSimulationsPerDepth: 240, defaultEvaluationMode: "hybrid" },
}

export const KC0_ENGINE_VERSION = "4.1.0"
export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
export const PIECE_VALUES: Record<string, number> = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 0 }
export const FILES = "abcdefgh"
const KNIGHT_STEPS = [-33, -31, -18, -14, 14, 18, 31, 33]
const KING_STEPS = [-17, -16, -15, -1, 1, 15, 16, 17]
const BISHOP_DIRS = [-17, -15, 15, 17]
const ROOK_DIRS = [-16, -1, 1, 16]
const QUEEN_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS]

export const validSq = (sq: number) => sq >= 0 && sq < 128 && (sq & 0x88) === 0
export function parseSquare(s: string): number {
  if (s.length !== 2 || !FILES.includes(s[0]) || !"12345678".includes(s[1])) throw new Error(`Invalid square: ${s}`)
  return (8 - Number(s[1])) * 16 + FILES.indexOf(s[0])
}
export const squareName = (sq: number) => (validSq(sq) ? FILES[sq & 7] + String(8 - (sq >> 4)) : "-")
const isUpper = (p: string) => p >= "A" && p <= "Z"

export interface Move {
  frm: number
  to: number
  promotion: string
  enPassant: boolean
  castle: boolean
}
const mk = (frm: number, to: number, promotion = "", enPassant = false, castle = false): Move => ({ frm, to, promotion, enPassant, castle })
export const sameMove = (a: Move | null | undefined, b: Move | null | undefined) =>
  !!a && !!b && a.frm === b.frm && a.to === b.to && a.promotion === b.promotion
export const moveUci = (m: Move) => squareName(m.frm) + squareName(m.to) + m.promotion

function leastValuableAttacker(board: string[], target: number, side: string): { square: number; piece: string } | null {
  let best: { square: number; piece: string } | null = null
  let bestValue = Number.POSITIVE_INFINITY
  const consider = (square: number) => {
    const piece = board[square]
    if (!piece || (side === "w") !== isUpper(piece) || piece.toLowerCase() === "k") return
    const value = PIECE_VALUES[piece.toLowerCase()]
    if (value < bestValue) {
      best = { square, piece }
      bestValue = value
    }
  }

  const pawnOffsets = side === "w" ? [15, 17] : [-15, -17]
  for (const offset of pawnOffsets) {
    const square = target + offset
    if (validSq(square) && board[square]?.toLowerCase() === "p") consider(square)
  }
  for (const offset of KNIGHT_STEPS) {
    const square = target + offset
    if (validSq(square) && board[square]?.toLowerCase() === "n") consider(square)
  }
  for (const direction of BISHOP_DIRS) {
    for (let square = target + direction; validSq(square); square += direction) {
      const piece = board[square]
      if (!piece) continue
      if (piece.toLowerCase() === "b" || piece.toLowerCase() === "q") consider(square)
      break
    }
  }
  for (const direction of ROOK_DIRS) {
    for (let square = target + direction; validSq(square); square += direction) {
      const piece = board[square]
      if (!piece) continue
      if (piece.toLowerCase() === "r" || piece.toLowerCase() === "q") consider(square)
      break
    }
  }
  return best
}

export function staticExchangeScore(pos: Position, move: Move): number {
  const movingPiece = pos.board[move.frm]
  if (!movingPiece) return 0
  const capturedSquare = move.enPassant ? move.to + (pos.side === "w" ? 16 : -16) : move.to
  const capturedPiece = pos.board[capturedSquare]
  const promotionGain = move.promotion ? PIECE_VALUES[move.promotion] - PIECE_VALUES.p : 0
  if (!capturedPiece && !promotionGain) return 0

  const board = pos.board.slice()
  board[move.frm] = ""
  board[capturedSquare] = ""
  let occupant = move.promotion
    ? (pos.side === "w" ? move.promotion.toUpperCase() : move.promotion.toLowerCase())
    : movingPiece
  board[move.to] = occupant

  const gains = [((capturedPiece && PIECE_VALUES[capturedPiece.toLowerCase()]) || 0) + promotionGain]
  let side = pos.side === "w" ? "b" : "w"
  let depth = 0
  while (depth < 30) {
    const attacker = leastValuableAttacker(board, move.to, side)
    if (!attacker) break
    depth++
    const promotes = attacker.piece.toLowerCase() === "p" && ((side === "w" && move.to >> 4 === 0) || (side === "b" && move.to >> 4 === 7))
    gains[depth] = PIECE_VALUES[occupant.toLowerCase()] + (promotes ? PIECE_VALUES.q - PIECE_VALUES.p : 0) - gains[depth - 1]
    board[attacker.square] = ""
    occupant = promotes ? (side === "w" ? "Q" : "q") : attacker.piece
    board[move.to] = occupant
    side = side === "w" ? "b" : "w"
  }
  while (depth > 0) {
    gains[depth - 1] = -Math.max(-gains[depth - 1], gains[depth])
    depth--
  }
  return gains[0]
}

const SQ = {
  e1: parseSquare("e1"), f1: parseSquare("f1"), g1: parseSquare("g1"), h1: parseSquare("h1"),
  d1: parseSquare("d1"), c1: parseSquare("c1"), b1: parseSquare("b1"), a1: parseSquare("a1"),
  e8: parseSquare("e8"), f8: parseSquare("f8"), g8: parseSquare("g8"), h8: parseSquare("h8"),
  d8: parseSquare("d8"), c8: parseSquare("c8"), b8: parseSquare("b8"), a8: parseSquare("a8"),
}

interface Snapshot { castling: string; side: string; ep: number | null; halfmove: number; fullmove: number }

export class Position {
  board: string[] = new Array(128).fill("")
  side = "w"
  castling = "KQkq"
  ep: number | null = null
  halfmove = 0
  fullmove = 1
  history: Snapshot[] = []
  moveStack: Move[] = []
  capturedStack: string[] = []
  positionHistory: string[] = []

  constructor(fen: string = START_FEN) {
    this.setFen(fen)
  }

  copy(): Position {
    const p = Object.create(Position.prototype) as Position
    p.board = this.board.slice()
    p.side = this.side
    p.castling = this.castling
    p.ep = this.ep
    p.halfmove = this.halfmove
    p.fullmove = this.fullmove
    p.history = this.history.slice()
    p.moveStack = this.moveStack.slice()
    p.capturedStack = this.capturedStack.slice()
    p.positionHistory = this.positionHistory.slice()
    return p
  }

  setFen(fen: string) {
    const parts = fen.trim().split(/\s+/)
    if (parts.length !== 6) throw new Error("FEN must contain six fields")
    const board: string[] = new Array(128).fill("")
    const rows = parts[0].split("/")
    if (rows.length !== 8) throw new Error("FEN board must have eight ranks")
    rows.forEach((row, r) => {
      let f = 0
      for (const ch of row) {
        if (/\d/.test(ch)) f += Number(ch)
        else if ("pnbrqkPNBRQK".includes(ch)) {
          if (f >= 8) throw new Error("Invalid FEN rank")
          board[r * 16 + f] = ch
          f++
        } else throw new Error("Invalid FEN piece")
      }
      if (f !== 8) throw new Error("Each FEN rank must contain eight squares")
    })
    if (parts[1] !== "w" && parts[1] !== "b") throw new Error("Invalid FEN active color")
    const castling = parts[2] === "-" ? "" : parts[2]
    if ([...castling].some((c) => !"KQkq".includes(c)) || new Set(castling).size !== castling.length)
      throw new Error("Invalid castling rights")
    const ep = parts[3] === "-" ? null : parseSquare(parts[3])
    const half = Number(parts[4])
    const full = Number(parts[5])
    if (!Number.isInteger(half) || !Number.isInteger(full) || half < 0 || full < 1) throw new Error("Invalid FEN move counters")
    if (!board.includes("K") || !board.includes("k")) throw new Error("FEN must contain both kings")
    this.board = board
    this.side = parts[1]
    this.castling = castling
    this.ep = ep
    this.halfmove = half
    this.fullmove = full
    this.history = []
    this.moveStack = []
    this.capturedStack = []
    this.positionHistory = [this.fen().split(" ").slice(0, 4).join(" ")]
  }

  fen(): string {
    const rows: string[] = []
    for (let r = 0; r < 8; r++) {
      let row = ""
      let empty = 0
      for (let f = 0; f < 8; f++) {
        const piece = this.board[r * 16 + f]
        if (piece) {
          if (empty) { row += empty; empty = 0 }
          row += piece
        } else empty++
      }
      if (empty) row += empty
      rows.push(row)
    }
    return `${rows.join("/")} ${this.side} ${this.castling || "-"} ${this.ep !== null ? squareName(this.ep) : "-"} ${this.halfmove} ${this.fullmove}`
  }

  kingSquare(color: string): number | null {
    const k = color === "w" ? "K" : "k"
    for (let sq = 0; sq < 128; sq++) if ((sq & 0x88) === 0 && this.board[sq] === k) return sq
    return null
  }

  attacked(sq: number, by: string): boolean {
    const b = this.board
    if (by === "w") {
      for (const src of [sq + 15, sq + 17]) if (validSq(src) && b[src] === "P") return true
    } else {
      for (const src of [sq - 15, sq - 17]) if (validSq(src) && b[src] === "p") return true
    }
    const knight = by === "w" ? "N" : "n"
    for (const d of KNIGHT_STEPS) { const s = sq + d; if (validSq(s) && b[s] === knight) return true }
    const king = by === "w" ? "K" : "k"
    for (const d of KING_STEPS) { const s = sq + d; if (validSq(s) && b[s] === king) return true }
    const bishop = by === "w" ? "B" : "b"
    const rook = by === "w" ? "R" : "r"
    const queen = by === "w" ? "Q" : "q"
    for (const d of BISHOP_DIRS) {
      let s = sq + d
      while (validSq(s)) {
        const p = b[s]
        if (p) { if (p === bishop || p === queen) return true; break }
        s += d
      }
    }
    for (const d of ROOK_DIRS) {
      let s = sq + d
      while (validSq(s)) {
        const p = b[s]
        if (p) { if (p === rook || p === queen) return true; break }
        s += d
      }
    }
    return false
  }

  inCheck(color?: string): boolean {
    const c = color ?? this.side
    const k = this.kingSquare(c)
    if (k === null) return true
    return this.attacked(k, c === "w" ? "b" : "w")
  }

  pseudoMoves(capturesOnly = false): Move[] {
    const out: Move[] = []
    const color = this.side
    const b = this.board
    const own = (p: string) => (color === "w" ? isUpper(p) : !isUpper(p))
    const enemy = (p: string) => (color === "w" ? !isUpper(p) : isUpper(p))
    for (let frm = 0; frm < 128; frm++) {
      if (frm & 0x88) { frm += 7; continue }
      const piece = b[frm]
      if (!piece || !own(piece)) continue
      const kind = piece.toLowerCase()
      if (kind === "p") {
        const step = color === "w" ? -16 : 16
        const startRank = color === "w" ? 6 : 1
        const promoRank = color === "w" ? 0 : 7
        const one = frm + step
        if (validSq(one) && !b[one]) {
          if (one >> 4 === promoRank) for (const pr of "qrbn") out.push(mk(frm, one, pr))
          else if (!capturesOnly) {
            out.push(mk(frm, one))
            const two = one + step
            if (frm >> 4 === startRank && !b[two]) out.push(mk(frm, two))
          }
        }
        for (const df of [-1, 1]) {
          const to = frm + step + df
          if (!validSq(to)) continue
          if (b[to] && enemy(b[to]) && b[to].toLowerCase() !== "k") {
            if (to >> 4 === promoRank) for (const pr of "qrbn") out.push(mk(frm, to, pr))
            else out.push(mk(frm, to))
          } else if (this.ep === to) out.push(mk(frm, to, "", true))
        }
      } else if (kind === "n") {
        for (const d of KNIGHT_STEPS) {
          const to = frm + d
          if (validSq(to) && (!b[to] || (enemy(b[to]) && b[to].toLowerCase() !== "k"))) {
            if (!capturesOnly || b[to]) out.push(mk(frm, to))
          }
        }
      } else {
        const dirs = kind === "b" ? BISHOP_DIRS : kind === "r" ? ROOK_DIRS : kind === "q" ? QUEEN_DIRS : KING_STEPS
        for (const d of dirs) {
          let to = frm + d
          while (validSq(to)) {
            if (!b[to]) {
              if (!capturesOnly) out.push(mk(frm, to))
            } else {
              if (enemy(b[to]) && b[to].toLowerCase() !== "k") out.push(mk(frm, to))
              break
            }
            if (kind === "k") break
            to += d
          }
        }
        if (kind === "k" && !capturesOnly) {
          if (color === "w" && frm === SQ.e1 && !this.inCheck("w")) {
            if (this.castling.includes("K") && !b[SQ.f1] && !b[SQ.g1] && b[SQ.h1] === "R" &&
              !this.attacked(SQ.f1, "b") && !this.attacked(SQ.g1, "b")) out.push(mk(frm, SQ.g1, "", false, true))
            if (this.castling.includes("Q") && !b[SQ.d1] && !b[SQ.c1] && !b[SQ.b1] && b[SQ.a1] === "R" &&
              !this.attacked(SQ.d1, "b") && !this.attacked(SQ.c1, "b")) out.push(mk(frm, SQ.c1, "", false, true))
          } else if (color === "b" && frm === SQ.e8 && !this.inCheck("b")) {
            if (this.castling.includes("k") && !b[SQ.f8] && !b[SQ.g8] && b[SQ.h8] === "r" &&
              !this.attacked(SQ.f8, "w") && !this.attacked(SQ.g8, "w")) out.push(mk(frm, SQ.g8, "", false, true))
            if (this.castling.includes("q") && !b[SQ.d8] && !b[SQ.c8] && !b[SQ.b8] && b[SQ.a8] === "r" &&
              !this.attacked(SQ.d8, "w") && !this.attacked(SQ.c8, "w")) out.push(mk(frm, SQ.c8, "", false, true))
          }
        }
      }
    }
    return out
  }

  legalMoves(capturesOnly = false): Move[] {
    const color = this.side
    const res: Move[] = []
    for (const m of this.pseudoMoves(capturesOnly)) {
      this.push(m)
      const legal = !this.inCheck(color)
      this.pop()
      if (legal) res.push(m)
    }
    return res
  }

  push(move: Move) {
    const piece = this.board[move.frm]
    let captured = this.board[move.to]
    this.history.push({ castling: this.castling, side: this.side, ep: this.ep, halfmove: this.halfmove, fullmove: this.fullmove })
    this.moveStack.push(move)
    const capSqHist = move.enPassant ? move.to + (this.side === "w" ? 16 : -16) : move.to
    this.capturedStack.push(this.board[capSqHist])
    this.board[move.frm] = ""
    if (move.enPassant) {
      const capSq = move.to + (this.side === "w" ? 16 : -16)
      captured = this.board[capSq]
      this.board[capSq] = ""
    }
    this.board[move.to] = move.promotion ? (this.side === "w" ? move.promotion.toUpperCase() : move.promotion.toLowerCase()) : piece
    if (move.castle) {
      const [rf, rt] = move.to > move.frm ? [move.frm + 3, move.frm + 1] : [move.frm - 4, move.frm - 1]
      this.board[rt] = this.board[rf]
      this.board[rf] = ""
    }
    let rights = this.castling
    if (piece === "K") rights = rights.replace("K", "").replace("Q", "")
    if (piece === "k") rights = rights.replace("k", "").replace("q", "")
    for (const [sq, r] of [[SQ.h1, "K"], [SQ.a1, "Q"], [SQ.h8, "k"], [SQ.a8, "q"]] as const) {
      if (move.frm === sq || move.to === sq) rights = rights.replace(r, "")
    }
    this.castling = rights
    this.ep = null
    if (piece.toLowerCase() === "p" && Math.abs(move.to - move.frm) === 32) this.ep = (move.to + move.frm) >> 1
    this.halfmove = piece.toLowerCase() === "p" || captured ? 0 : this.halfmove + 1
    if (this.side === "b") this.fullmove++
    this.side = this.side === "w" ? "b" : "w"
    this.positionHistory.push(this.fen().split(" ").slice(0, 4).join(" "))
  }

  pop(): Move | null {
    const move = this.moveStack.pop()
    if (!move) return null
    const h = this.history.pop()!
    const captured = this.capturedStack.pop()!
    this.positionHistory.pop()
    this.side = h.side
    this.castling = h.castling
    this.ep = h.ep
    this.halfmove = h.halfmove
    this.fullmove = h.fullmove
    let piece = this.board[move.to]
    if (move.promotion) piece = h.side === "w" ? "P" : "p"
    this.board[move.frm] = piece
    if (move.castle) {
      const [rf, rt] = move.to > move.frm ? [move.frm + 3, move.frm + 1] : [move.frm - 4, move.frm - 1]
      this.board[rf] = this.board[rt]
      this.board[rt] = ""
    }
    if (move.enPassant) {
      this.board[move.to] = ""
      this.board[move.to + (h.side === "w" ? 16 : -16)] = captured
    } else this.board[move.to] = captured
    return move
  }

  insufficientMaterial(): boolean {
    const pieces: { p: string; sq: number }[] = []
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) continue
      const p = this.board[sq]
      if (p && p.toLowerCase() !== "k") pieces.push({ p: p.toLowerCase(), sq })
    }
    if (!pieces.length) return true
    if (pieces.some((x) => "pqr".includes(x.p))) return false
    if (pieces.length === 1) return true
    if (pieces.every((x) => x.p === "b")) {
      const colors = new Set(pieces.map((x) => ((x.sq & 7) + (x.sq >> 4)) % 2))
      return colors.size <= 1
    }
    return false
  }

  isDraw(): boolean {
    if (this.halfmove >= 100 || this.insufficientMaterial()) return true
    const cur = this.positionHistory[this.positionHistory.length - 1]
    return this.positionHistory.filter((s) => s === cur).length >= 3
  }

  result(): string | null {
    const moves = this.legalMoves()
    if (!moves.length) return this.inCheck() ? (this.side === "b" ? "1-0" : "0-1") : "1/2-1/2"
    if (this.isDraw()) return "1/2-1/2"
    return null
  }
}

export function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1
  let total = 0
  for (const m of pos.legalMoves()) {
    pos.push(m)
    total += perft(pos, depth - 1)
    pos.pop()
  }
  return total
}

// Zobrist hashing (two 32-bit halves combined into a 52-bit number key).
let seed = 20261215
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed
}
const ZP: Record<string, number[][]> = {}
for (const p of "PNBRQKpnbrqk") ZP[p] = Array.from({ length: 128 }, () => [rnd(), rnd()])
const ZSIDE = [rnd(), rnd()]
const ZCASTLE = Array.from({ length: 16 }, () => [rnd(), rnd()])
const ZEP = Array.from({ length: 8 }, () => [rnd(), rnd()])
const ZHALF = Array.from({ length: 101 }, () => [rnd(), rnd()])
function zobrist(pos: Position): number {
  let a = 0
  let b = 0
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) continue
    const p = pos.board[sq]
    if (p) { a ^= ZP[p][sq][0]; b ^= ZP[p][sq][1] }
  }
  if (pos.side === "b") { a ^= ZSIDE[0]; b ^= ZSIDE[1] }
  let rights = 0
  "KQkq".split("").forEach((c, i) => { if (pos.castling.includes(c)) rights |= 1 << i })
  a ^= ZCASTLE[rights][0]; b ^= ZCASTLE[rights][1]
  if (pos.ep !== null) { a ^= ZEP[pos.ep & 7][0]; b ^= ZEP[pos.ep & 7][1] }
  const halfmove = Math.min(pos.halfmove, 100)
  a ^= ZHALF[halfmove][0]; b ^= ZHALF[halfmove][1]
  return (a >>> 0) * 1048576 + ((b >>> 0) & 0xfffff)
}

export class TimeoutSignal extends Error {}

export interface SearchStats {
  depth: number
  seldepth: number
  nodes: number
  ms: number
  nps: number
  hashEntries: number
  ttHits: number
  ttCutoffs: number
  ttEvictions: number
  ttContextMisses: number
  aspirationResearches: number
  lmrReductions: number
  seePrunes: number
  nullMovePrunes: number
  nullMoveVerifications: number
}
export type InfoCallback = (depth: number, score: number, nodes: number, line: Move[], stats: SearchStats) => void
export interface SearchResult { move: Move | null; score: number; line: Move[]; nodes: number; stats?: SearchStats }

export class SearchEngine {
  static MATE = 30000
  static INF = 32000
  tt = new Map<number, [number, number, number, Move | null]>()
  ttHistoryContexts = new Map<number, string>()
  maxTtEntries = 500_000
  nodes = 0
  seldepth = 0
  ttHits = 0
  ttCutoffs = 0
  ttEvictions = 0
  ttContextMisses = 0
  aspirationResearches = 0
  lmrReductions = 0
  seePrunes = 0
  nullMovePrunes = 0
  nullMoveVerifications = 0
  deadline: number | null = null
  stopped = false
  killers = new Map<number, (Move | null)[]>()
  counterMoves = new Map<number, Move>()
  history = new Map<number, number>()
  continuationHistory = new Map<number, number>()
  previousMoves: (Move | null)[] = new Array(130).fill(null)
  evaluationMode: EvaluationMode = "classical"
  nnueModel: NnueModel | null = null

  evaluateWhite(pos: Position): number {
    let mg = 0
    let eg = 0
    let phase = 0
    const phaseValues: Record<string, number> = { n: 1, b: 1, r: 2, q: 4 }
    const pawns: Record<string, [number, number][]> = { w: [], b: [] }
    const pawnFiles: Record<string, number[]> = { w: new Array(8).fill(0), b: new Array(8).fill(0) }
    const bishops: Record<string, number> = { w: 0, b: 0 }
    const rooks: Record<string, number[]> = { w: [], b: [] }
    const kings: Record<string, number | null> = { w: null, b: null }
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) continue
      const piece = pos.board[sq]
      if (!piece) continue
      const color = isUpper(piece) ? "w" : "b"
      const sign = color === "w" ? 1 : -1
      const kind = piece.toLowerCase()
      const file = sq & 7
      const rank = sq >> 4
      const rel = sign === 1 ? 7 - rank : rank
      const center = 7 - ((Math.abs(2 * file - 7) + Math.abs(2 * rank - 7)) >> 1)
      if (kind in phaseValues) phase += phaseValues[kind]
      let mgPos = 0
      let egPos = 0
      if (kind === "p") {
        pawns[color].push([file, rank]); pawnFiles[color][file]++
        mgPos = rel * 7 + center * 2; egPos = rel * 12 + center * 2
      } else if (kind === "n") {
        mgPos = center * 11 - (rel === 0 ? 8 : 0); egPos = center * 8
      } else if (kind === "b") {
        bishops[color]++; mgPos = center * 7; egPos = center * 6
      } else if (kind === "r") {
        rooks[color].push(file)
        mgPos = rel * 2 + (rel === 6 ? 12 : 0); egPos = center * 3 + rel * 2
      } else if (kind === "q") {
        mgPos = center * 3; egPos = center * 5
      } else { kings[color] = sq; continue }
      const v = PIECE_VALUES[kind]
      mg += sign * (v + mgPos)
      eg += sign * (v + egPos)
    }
    phase = Math.min(24, phase)
    let score = Math.trunc((mg * phase + eg * (24 - phase)) / 24)
    for (const color of ["w", "b"]) {
      const sign = color === "w" ? 1 : -1
      const king = kings[color]
      if (king !== null) {
        const kf = king & 7
        const kr = king >> 4
        const rel = color === "w" ? 7 - kr : kr
        const center = 7 - ((Math.abs(2 * kf - 7) + Math.abs(2 * kr - 7)) >> 1)
        const mgK = -center * 5 - rel * 2
        const egK = center * 12
        score += sign * Math.trunc((mgK * phase + egK * (24 - phase)) / 24)
      }
      if (bishops[color] >= 2) score += sign * 28
      const files = pawnFiles[color]
      files.forEach((count, f) => {
        if (count > 1) score -= sign * 13 * (count - 1)
        if (count && (f === 0 || files[f - 1] === 0) && (f === 7 || files[f + 1] === 0)) score -= sign * 10 * count
      })
      const enemyPawns = pawns[color === "w" ? "b" : "w"]
      for (const [f, r] of pawns[color]) {
        const passed = !enemyPawns.some(([ef, er]) => Math.abs(ef - f) <= 1 && ((color === "w" && er < r) || (color === "b" && er > r)))
        if (passed) {
          const adv = color === "w" ? 7 - r : r
          score += sign * (12 + adv * adv * 3)
        }
      }
      const enemyFiles = new Set(enemyPawns.map(([f]) => f))
      for (const f of rooks[color]) if (files[f] === 0) score += sign * (enemyFiles.has(f) ? 6 : 12)
      if (king !== null) {
        const kf = king & 7
        const kr = king >> 4
        const step = color === "w" ? -1 : 1
        for (const df of [-1, 0, 1]) {
          const nf = kf + df
          const nr = kr + step
          if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
            const s = pos.board[nr * 16 + nf]
            if (s && s.toLowerCase() === "p" && (color === "w" ? isUpper(s) : !isUpper(s))) score += sign * (phase > 10 ? 8 : 2)
          }
        }
      }
    }
    return score + analyzePosition(pos).score
  }

  evaluate(pos: Position): number {
    const classical = this.evaluateWhite(pos)
    const model = this.nnueModel
    const hasTrainedModel = !!model && Number.isSafeInteger(model.trainedExamples) && model.trainedExamples > 0
    const neural = hasTrainedModel ? evaluateNnueWhite(pos, model) : classical
    const whiteScore = this.evaluationMode === "neural" ? neural : this.evaluationMode === "hybrid" && hasTrainedModel ? Math.round(classical * 0.5 + neural * 0.5) : classical
    return pos.side === "w" ? whiteScore : -whiteScore
  }

  private timeUp() {
    return this.stopped || (this.deadline !== null && performance.now() >= this.deadline)
  }

  private hkey(side: string, m: Move) { return (side === "w" ? 0 : 16384) + m.frm * 128 + m.to }

  private continuationKey(side: string, move: Move, previous: Move) {
    const previousSide = side === "w" ? "b" : "w"
    return this.hkey(side, move) * 32768 + this.hkey(previousSide, previous)
  }

  private updateHistory(table: Map<number, number>, key: number, bonus: number) {
    const limit = 16_384
    const existed = table.has(key)
    const boundedBonus = Math.max(-limit, Math.min(limit, bonus))
    const current = table.get(key) ?? 0
    const next = current + boundedBonus - Math.trunc(current * Math.abs(boundedBonus) / limit)
    table.set(key, Math.max(-limit, Math.min(limit, next)))
    if (table.size >= 100_000 && !existed) {
      let removed = 0
      for (const oldKey of table.keys()) {
        if (oldKey === key) continue
        table.delete(oldKey)
        if (++removed >= 10_000) break
      }
    }
  }

  private updateMoveHistory(side: string, move: Move, previous: Move | null, bonus: number) {
    this.updateHistory(this.history, this.hkey(side, move), bonus)
    if (previous) this.updateHistory(this.continuationHistory, this.continuationKey(side, move, previous), bonus)
  }

  private moveScore(pos: Position, m: Move, tt: Move | null, ply: number): number {
    if (sameMove(m, tt)) return 3_000_000
    let target = pos.board[m.to]
    const attacker = pos.board[m.frm]
    if (m.enPassant) target = pos.side === "w" ? "p" : "P"
    if (target) {
      const exchange = staticExchangeScore(pos, m)
      const mvvLva = PIECE_VALUES[target.toLowerCase()] * 16 - PIECE_VALUES[attacker.toLowerCase()]
      return (exchange >= 0 ? 2_100_000 : 850_000) + exchange * 8 + mvvLva
    }
    if (m.promotion) return 1_800_000 + PIECE_VALUES[m.promotion] * 10
    const k = this.killers.get(ply) ?? [null, null]
    if (sameMove(m, k[0])) return 1_000_000
    if (sameMove(m, k[1])) return 999_000
    const previous = this.previousMoves[ply]
    const previousSide = pos.side === "w" ? "b" : "w"
    if (previous && sameMove(m, this.counterMoves.get(this.hkey(previousSide, previous)))) return 998_000
    const history = this.history.get(this.hkey(pos.side, m)) ?? 0
    const continuation = previous ? this.continuationHistory.get(this.continuationKey(pos.side, m, previous)) ?? 0 : 0
    return history + continuation
  }

  private ordered(pos: Position, moves: Move[], tt: Move | null, ply: number) {
    return moves
      .map((m) => [this.moveScore(pos, m, tt, ply), m] as const)
      .sort((a, b) => b[0] - a[0])
      .map((x) => x[1])
  }

  private isRepetitionDraw(pos: Position, historyStart = 0): boolean {
    const history = pos.positionHistory
    const current = history[history.length - 1]
    if (!current) return false
    let occurrences = 0
    for (let i = Math.max(0, historyStart); i < history.length; i++) {
      if (history[i] === current && ++occurrences >= 3) return true
    }
    return false
  }

  private ttHistoryContext(pos: Position, historyStart = 0): string {
    const history = pos.positionHistory
    const reversibleStart = Math.max(0, history.length - pos.halfmove - 1)
    return history.slice(Math.max(historyStart, reversibleStart)).join("\u001f")
  }

  private quiescence(pos: Position, alpha: number, beta: number, ply: number, historyStart = 0): number {
    this.nodes++
    this.seldepth = Math.max(this.seldepth, ply)
    if (this.stopped || ((this.nodes & 255) === 0 && this.timeUp())) throw new TimeoutSignal()
    const inCheck = pos.inCheck()
    if (pos.halfmove >= 100 || pos.insufficientMaterial() || this.isRepetitionDraw(pos, historyStart)) {
      const terminalMoves = pos.legalMoves()
      if (!terminalMoves.length && inCheck) return -SearchEngine.MATE + ply
      return 0
    }
    let moves: Move[]
    if (inCheck) {
      moves = pos.legalMoves()
      if (!moves.length) return -SearchEngine.MATE + ply
    } else {
      const stand = this.evaluate(pos)
      if (stand >= beta) return beta
      if (stand > alpha) alpha = stand
      if (ply >= 12) return alpha
      moves = pos.legalMoves(true)
    }
    for (const m of this.ordered(pos, moves, null, ply)) {
      const isCapture = !!pos.board[m.to] || m.enPassant
      const exchange = isCapture && !m.promotion ? staticExchangeScore(pos, m) : 0
      pos.push(m)
      let score: number
      try {
        const givesCheck = pos.inCheck()
        if (!inCheck && isCapture && !m.promotion && !givesCheck && exchange < 0) {
          this.seePrunes++
          continue
        }
        score = -this.quiescence(pos, -beta, -alpha, ply + 1)
      } finally { pos.pop() }
      if (score >= beta) return beta
      if (score > alpha) alpha = score
    }
    return alpha
  }

  private toTT(s: number, ply: number) {
    if (s > SearchEngine.MATE - 1000) return s + ply
    if (s < -SearchEngine.MATE + 1000) return s - ply
    return s
  }
  private fromTT(s: number, ply: number) {
    if (s > SearchEngine.MATE - 1000) return s - ply
    if (s < -SearchEngine.MATE + 1000) return s + ply
    return s
  }

  private hasNullMoveMaterial(pos: Position): boolean {
    for (let sq = 0; sq < 128; sq++) {
      if ((sq & 0x88) !== 0) continue
      const piece = pos.board[sq].toLowerCase()
      if (piece === "r" || piece === "q") return true
    }
    return false
  }

  private statsAtDepth(depth: number, startedAt: number): SearchStats {
    const ms = Math.max(0, performance.now() - startedAt)
    return {
      depth,
      seldepth: this.seldepth,
      nodes: this.nodes,
      ms,
      nps: ms > 0 ? Math.round(this.nodes * 1000 / ms) : 0,
      hashEntries: this.tt.size,
      ttHits: this.ttHits,
      ttCutoffs: this.ttCutoffs,
      ttEvictions: this.ttEvictions,
      ttContextMisses: this.ttContextMisses,
      aspirationResearches: this.aspirationResearches,
      lmrReductions: this.lmrReductions,
      seePrunes: this.seePrunes,
      nullMovePrunes: this.nullMovePrunes,
      nullMoveVerifications: this.nullMoveVerifications,
    }
  }

  private negamax(pos: Position, depth: number, alpha: number, beta: number, ply: number, allowNullMove = true, historyStart = 0): [number, Move[]] {
    this.nodes++
    this.seldepth = Math.max(this.seldepth, ply)
    if (this.stopped || ((this.nodes & 255) === 0 && this.timeUp())) throw new TimeoutSignal()
    const inCheck = pos.inCheck()
    if (pos.halfmove >= 100 || pos.insufficientMaterial() || this.isRepetitionDraw(pos, historyStart)) {
      const terminalMoves = pos.legalMoves()
      if (!terminalMoves.length && inCheck) return [-SearchEngine.MATE + ply, []]
      return [0, []]
    }
    if (depth <= 0 && !inCheck) return [this.quiescence(pos, alpha, beta, ply, historyStart), []]
    if (depth <= 0) depth = 1
    else if (inCheck) depth += 1
    const origAlpha = alpha
    const key = zobrist(pos)
    const historyContext = allowNullMove ? this.ttHistoryContext(pos, historyStart) : ""
    const entry = allowNullMove ? this.tt.get(key) : undefined
    const contextMatches = !!entry && this.ttHistoryContexts.get(key) === historyContext
    const ttMove = entry ? entry[3] : null
    if (entry) {
      this.ttHits++
      if (!contextMatches) this.ttContextMisses++
      this.tt.delete(key)
      this.tt.set(key, entry)
    }
    if (allowNullMove && entry && contextMatches && entry[1] >= depth && ply > 0 && alpha === beta - 1) {
      const s = this.fromTT(entry[0], ply)
      const flag = entry[2]
      if (flag === 0) {
        this.ttCutoffs++
        const legalMove = ttMove ? pos.legalMoves().find((move) => sameMove(move, ttMove)) : null
        return [s, legalMove ? [legalMove] : []]
      }
      if (flag === 1 && s <= alpha) { this.ttCutoffs++; return [s, []] }
      if (flag === 2 && s >= beta) { this.ttCutoffs++; return [s, []] }
    }
    if (allowNullMove && !inCheck && depth >= 3 && ply > 0 &&
      beta < SearchEngine.MATE - 1000 && beta > -SearchEngine.MATE + 1000 && this.hasNullMoveMaterial(pos)) {
      const previousSide = pos.side
      const previousEp = pos.ep
      pos.side = previousSide === "w" ? "b" : "w"
      pos.ep = null
      let nullScore: number
      const reduction = 2 + Math.floor(depth / 4)
      try {
        nullScore = -this.negamax(pos, depth - 1 - reduction, -beta, -beta + 1, ply + 1, false, pos.positionHistory.length)[0]
      } finally {
        pos.side = previousSide
        pos.ep = previousEp
      }
      if (nullScore >= beta) {
        if (depth >= 6) {
          this.nullMoveVerifications++
          const verificationScore = this.negamax(pos, depth - reduction, beta - 1, beta, ply, false, historyStart)[0]
          if (verificationScore >= beta) {
            this.nullMovePrunes++
            return [verificationScore, []]
          }
        } else {
          this.nullMovePrunes++
          return [nullScore, []]
        }
      }
    }
    const moves = this.ordered(pos, pos.legalMoves(), ttMove, ply)
    if (!moves.length) return [inCheck ? -SearchEngine.MATE + ply : 0, []]
    let bestMove: Move | null = null
    let bestLine: Move[] = []
    let bestScore = -SearchEngine.INF
    const searchedQuiets: Move[] = []
    for (let i = 0; i < moves.length; i++) {
      const move = moves[i]
      const side = pos.side
      const previousMove = this.previousMoves[ply]
      const historyScore = (this.history.get(this.hkey(side, move)) ?? 0) +
        (previousMove ? this.continuationHistory.get(this.continuationKey(side, move, previousMove)) ?? 0 : 0)
      const capture = !!pos.board[move.to] || move.enPassant
      pos.push(move)
      this.previousMoves[ply + 1] = move
      let score: number
      let childLine: Move[]
      const quiet = !capture && !move.promotion
      try {
        const givesCheck = pos.inCheck()
        if (i === 0) {
          const r = this.negamax(pos, depth - 1, -beta, -alpha, ply + 1, allowNullMove, historyStart)
          score = -r[0]; childLine = r[1]
        } else {
          let reduction = 0
          if (depth >= 3 && i >= 3 && quiet && !inCheck && !givesCheck) {
            reduction = depth >= 6 && i >= 8 ? 2 : 1
            if (historyScore >= 6_000) reduction--
            else if (historyScore <= -6_000) reduction++
            reduction = Math.max(0, Math.min(depth - 2, reduction))
          }
          if (reduction > 0) this.lmrReductions++
          let r = this.negamax(pos, Math.max(0, depth - 1 - reduction), -alpha - 1, -alpha, ply + 1, allowNullMove, historyStart)
          score = -r[0]; childLine = r[1]
          if (score > alpha && (reduction || score < beta)) {
            r = this.negamax(pos, depth - 1, -beta, -alpha, ply + 1, allowNullMove, historyStart)
            score = -r[0]; childLine = r[1]
          }
        }
      } finally {
        this.previousMoves[ply + 1] = null
        pos.pop()
      }
      if (score > bestScore) { bestScore = score; bestMove = move; bestLine = [move, ...childLine] }
      if (score > alpha) alpha = score
      if (alpha >= beta) {
        if (quiet) {
          const k = this.killers.get(ply) ?? [null, null]
          if (!sameMove(k[0], move)) { k[1] = k[0]; k[0] = move }
          this.killers.set(ply, k)
          if (previousMove) this.counterMoves.set(this.hkey(side === "w" ? "b" : "w", previousMove), move)
          const bonus = Math.min(16_384, depth * depth * 24 + 32)
          this.updateMoveHistory(pos.side, move, this.previousMoves[ply], bonus)
          for (const failed of searchedQuiets) {
            this.updateMoveHistory(pos.side, failed, this.previousMoves[ply], -Math.trunc(bonus / 2))
          }
        }
        break
      }
      if (quiet) searchedQuiets.push(move)
    }
    const flag = bestScore <= origAlpha ? 1 : bestScore >= beta ? 2 : 0
    const previousEntry = allowNullMove ? this.tt.get(key) : undefined
    const previousContextMatches = previousEntry && this.ttHistoryContexts.get(key) === historyContext
    const replaceEntry = !previousEntry || !previousContextMatches || depth >= previousEntry[1] ||
      (flag === 0 && previousEntry[2] !== 0 && depth >= previousEntry[1] - 2)
    if (allowNullMove && replaceEntry) {
      if (!previousEntry && this.tt.size >= Math.max(1, Math.floor(this.maxTtEntries))) {
        const oldestKey = this.tt.keys().next().value
        if (oldestKey !== undefined) {
          this.tt.delete(oldestKey)
          this.ttHistoryContexts.delete(oldestKey)
          this.ttEvictions++
        }
      }
      this.tt.set(key, [this.toTT(bestScore, ply), depth, flag, bestMove])
      this.ttHistoryContexts.set(key, historyContext)
    }
    return [bestScore, bestLine]
  }

  searchForcedMate(pos: Position, maxMateMoves = 3, timeLimitMs = 2_000, nodeLimit = 300_000) {
    const startedAt = performance.now()
    const attacker = pos.side
    const maxMoves = Number.isFinite(maxMateMoves) ? Math.max(1, Math.min(20, Math.floor(maxMateMoves))) : 3
    const boundedTimeMs = Number.isFinite(timeLimitMs) ? Math.max(1, Math.min(120_000, Math.floor(timeLimitMs))) : 2_000
    const maxNodes = Number.isFinite(nodeLimit) ? Math.max(1, Math.min(5_000_000, Math.floor(nodeLimit))) : 300_000
    const deadline = startedAt + boundedTimeMs
    let nodes = 0
    let searchedMateMoves = 0
    let verified: Move[] | null = null
    let aborted = false

    const prove = (remainingPlies: number): Move[] | null | undefined => {
      if (++nodes > maxNodes || performance.now() >= deadline) {
        aborted = true
        return undefined
      }
      const moves = pos.legalMoves()
      if (!moves.length) return pos.inCheck() && pos.side !== attacker ? [] : null
      if (pos.isDraw() || remainingPlies === 0) return null

      const attackerTurn = pos.side === attacker
      const ordered = this.ordered(pos, moves, null, 0)
      let defenderLine: Move[] | null = null
      for (const move of ordered) {
        pos.push(move)
        let continuation: Move[] | null | undefined
        try {
          continuation = prove(remainingPlies - 1)
        } finally {
          pos.pop()
        }
        if (continuation === undefined) return undefined
        if (attackerTurn) {
          if (continuation !== null) return [move, ...continuation]
        } else {
          if (continuation === null) return null
          defenderLine ??= [move, ...continuation]
        }
      }
      return attackerTurn ? null : defenderLine
    }

    for (let mateMoves = 1; mateMoves <= maxMoves; mateMoves++) {
      const result = prove(mateMoves * 2 - 1)
      if (result === undefined) break
      searchedMateMoves = mateMoves
      if (result !== null) {
        verified = result
        break
      }
    }

    return {
      status: verified ? "verified" as const : aborted ? "incomplete" as const : "not-found" as const,
      mateMoves: verified ? Math.ceil(verified.length / 2) : null,
      searchedMateMoves,
      line: verified ?? [],
      nodes,
      ms: Math.max(0, performance.now() - startedAt),
    }
  }

  search(pos: Position, depth = 4, timeLimitMs: number | null = null, info?: InfoCallback): SearchResult {
    const startedAt = performance.now()
    this.nodes = 0
    this.seldepth = 0
    this.ttHits = 0
    this.ttCutoffs = 0
    this.ttEvictions = 0
    this.ttContextMisses = 0
    this.aspirationResearches = 0
    this.lmrReductions = 0
    this.seePrunes = 0
    this.nullMovePrunes = 0
    this.nullMoveVerifications = 0
    this.previousMoves.fill(null)
    this.stopped = false
    this.deadline = timeLimitMs ? startedAt + timeLimitMs : null
    const rootMoves = pos.legalMoves()
    if (!rootMoves.length) {
      this.deadline = null
      const score = pos.inCheck() ? -SearchEngine.MATE : 0
      return { move: null, score, line: [], nodes: 0, stats: this.statsAtDepth(0, startedAt) }
    }
    if (pos.isDraw()) {
      this.deadline = null
      return { move: null, score: 0, line: [], nodes: 0, stats: this.statsAtDepth(0, startedAt) }
    }
    let best: Move | null = rootMoves[0]
    let bestScore = this.evaluate(pos)
    let bestLine: Move[] = best ? [best] : []
    let completedDepth = 0
    const INF = SearchEngine.INF
    for (let d = 1; d <= Math.max(1, Math.floor(depth)); d++) {
      let window = d >= 3 ? 35 : INF
      let alpha = bestLine.length ? Math.max(-INF, bestScore - window) : -INF
      let beta = bestLine.length ? Math.min(INF, bestScore + window) : INF
      let score = 0
      let line: Move[] = []
      for (;;) {
        try {
          ;[score, line] = this.negamax(pos, d, alpha, beta, 0)
        } catch (e) {
          if (e instanceof TimeoutSignal) {
            this.deadline = null
            return { move: best, score: bestScore, line: bestLine, nodes: this.nodes, stats: this.statsAtDepth(completedDepth, startedAt) }
          }
          throw e
        }
        if (score <= alpha && alpha > -INF) { this.aspirationResearches++; window *= 2; alpha = Math.max(-INF, score - window); continue }
        if (score >= beta && beta < INF) { this.aspirationResearches++; window *= 2; beta = Math.min(INF, score + window); continue }
        break
      }
      if (line.length) { best = line[0]; bestScore = score; bestLine = line }
      completedDepth = d
      info?.(d, score, this.nodes, bestLine, this.statsAtDepth(completedDepth, startedAt))
      if (Math.abs(bestScore) > SearchEngine.MATE - 100) break
      if (this.timeUp()) break
    }
    this.deadline = null
    return { move: best, score: bestScore, line: bestLine, nodes: this.nodes, stats: this.statsAtDepth(completedDepth, startedAt) }
  }
}

// ---- Experimental MCTS (PUCT with handcrafted prior/value) ----
interface MNode {
  pos: Position
  parent: MNode | null
  move: Move | null
  prior: number
  children: MNode[]
  visits: number
  valueSum: number
  expanded: boolean
}

export class MCTSEngine {
  exploration = 1.35
  nodes = 0
  evaluator = new SearchEngine()

  private prior(pos: Position, m: Move): number {
    const attacker = pos.board[m.frm]
    let victim = pos.board[m.to]
    if (m.enPassant) victim = pos.side === "w" ? "p" : "P"
    let s = 0
    if (victim) s += 1.5 + PIECE_VALUES[victim.toLowerCase()] / 450 - PIECE_VALUES[attacker.toLowerCase()] / 900
    if (m.promotion) s += 3 + PIECE_VALUES[m.promotion] / 500
    const center = 7 - (Math.abs(2 * (m.to & 7) - 7) + Math.abs(2 * (m.to >> 4) - 7)) / 2
    s += center * 0.045
    if (attacker.toLowerCase() === "p") s += (pos.side === "w" ? 7 - (m.to >> 4) : m.to >> 4) * 0.025
    return s
  }

  private expand(node: MNode) {
    const moves = node.pos.legalMoves()
    if (moves.length) {
      const raw = moves.map((m) => this.prior(node.pos, m))
      const peak = Math.max(...raw)
      const w = raw.map((x) => Math.exp(Math.max(-8, Math.min(8, x - peak))))
      const total = w.reduce((a, b) => a + b, 0) || 1
      moves.forEach((m, i) => {
        const cp = node.pos.copy()
        cp.push(m)
        node.children.push({ pos: cp, parent: node, move: m, prior: w[i] / total, children: [], visits: 0, valueSum: 0, expanded: false })
        this.nodes++
      })
    }
    node.expanded = true
  }

  private leaf(pos: Position): number {
    const r = pos.result()
    if (r === "1-0") return pos.side === "w" ? 1 : -1
    if (r === "0-1") return pos.side === "b" ? 1 : -1
    if (r === "1/2-1/2") return 0
    return Math.tanh(this.evaluator.evaluate(pos) / 750)
  }

  search(pos: Position, simulations = 180): SearchResult {
    this.nodes = 0
    const root: MNode = { pos: pos.copy(), parent: null, move: null, prior: 1, children: [], visits: 0, valueSum: 0, expanded: false }
    this.expand(root)
    if (!root.children.length) return { move: null, score: 0, line: [], nodes: 0 }
    for (let i = 0; i < Math.max(1, simulations); i++) {
      let node = root
      while (node.expanded && node.children.length) {
        const pv = Math.max(1, node.visits)
        let bestC = node.children[0]
        let bestV = -Infinity
        for (const c of node.children) {
          const v = -(c.visits ? c.valueSum / c.visits : 0) + (this.exploration * c.prior * Math.sqrt(pv)) / (1 + c.visits)
          if (v > bestV) { bestV = v; bestC = c }
        }
        node = bestC
      }
      if (!node.expanded) this.expand(node)
      let value = this.leaf(node.pos)
      let cur: MNode | null = node
      while (cur) { cur.visits++; cur.valueSum += value; value = -value; cur = cur.parent }
    }
    const pick = (n: MNode) => n.children.reduce((a, b) => (b.visits > a.visits ? b : a))
    const best = pick(root)
    const line: Move[] = best.move ? [best.move] : []
    let cur = best
    for (let i = 0; i < 8; i++) {
      if (!cur.children.length) break
      cur = pick(cur)
      if (cur.move) line.push(cur.move)
    }
    return { move: best.move, score: Math.trunc((best.valueSum / Math.max(1, best.visits)) * 1000), line, nodes: this.nodes }
  }
}

// ---- SAN / PGN / openings ----
export function sanForMove(pos: Position, move: Move): string {
  const piece = pos.board[move.frm]
  let san: string
  if (move.castle) san = move.to > move.frm ? "O-O" : "O-O-O"
  else {
    const capture = !!pos.board[move.to] || move.enPassant
    const kind = piece.toUpperCase()
    san = kind === "P" ? "" : kind
    if (kind !== "P") {
      const comp = pos.legalMoves().filter((m) => m.to === move.to && m.frm !== move.frm && pos.board[m.frm].toUpperCase() === kind)
      if (comp.length) {
        const sameFile = comp.some((m) => (m.frm & 7) === (move.frm & 7))
        const sameRank = comp.some((m) => m.frm >> 4 === move.frm >> 4)
        if (!sameFile) san += FILES[move.frm & 7]
        else if (!sameRank) san += String(8 - (move.frm >> 4))
        else san += squareName(move.frm)
      }
    } else if (capture) san += FILES[move.frm & 7]
    if (capture) san += "x"
    san += squareName(move.to)
    if (move.promotion) san += "=" + move.promotion.toUpperCase()
  }
  const child = pos.copy()
  child.push(move)
  if (child.inCheck()) san += child.legalMoves().length ? "+" : "#"
  return san
}

export function openingName(moves: string[]): string {
  const line = moves.slice(0, 8).join(" ")
  const names: [string, string][] = [
    ["e4 e5 Nf3 Nc6 Bb5", "Ruy Lopez"],
    ["e4 e5 Nf3 Nc6 Bc4", "Italian Game"],
    ["e4 c5", "Sicilian Defense"],
    ["e4 e6", "French Defense"],
    ["e4 c6", "Caro-Kann Defense"],
    ["d4 d5 c4", "Queen's Gambit"],
    ["d4 Nf6 c4 g6", "King's Indian / Grünfeld setup"],
    ["e4 e5", "Open Game"],
    ["d4 d5", "Closed Game"],
  ]
  names.sort((a, b) => b[0].length - a[0].length)
  for (const [p, n] of names) if (line.startsWith(p)) return n
  return "Unclassified opening"
}

export function exportPgn(initialFen: string, moves: Move[], result = "*"): string {
  const pos = new Position(initialFen)
  const sans: string[] = []
  for (const m of moves) {
    if (!pos.legalMoves().some((x) => sameMove(x, m))) break
    sans.push(sanForMove(pos, m))
    pos.push(m)
  }
  const d = new Date()
  const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`
  const tags = ['[Event "KC0 Game"]', '[Site "KaoChessZero"]', `[Date "${date}"]`, '[White "White"]', '[Black "Black"]', `[Result "${result}"]`]
  if (initialFen !== START_FEN) tags.push('[SetUp "1"]', `[FEN "${initialFen}"]`)
  const body: string[] = []
  for (let i = 0; i < sans.length; i += 2) {
    let t = `${i / 2 + 1}. ${sans[i]}`
    if (i + 1 < sans.length) t += " " + sans[i + 1]
    body.push(t)
  }
  return tags.join("\n") + "\n\n" + body.join(" ") + (body.length ? " " : "") + result + "\n"
}

export function parsePgn(text: string): { fen: string; moves: Move[]; result: string } {
  const headers: Record<string, string> = {}
  for (const m of text.matchAll(/^\[(\w+)\s+"(.*?)"\]\s*$/gm)) headers[m[1]] = m[2]
  const fen = headers.FEN ?? START_FEN
  const pos = new Position(fen)
  let mt = text.replace(/^\[.*?\]\s*$/gm, " ").replace(/\{[^}]*\}/g, " ")
  for (let i = 0; i < 8; i++) {
    const n = mt.replace(/\([^()]*\)/g, " ")
    if (n === mt) break
    mt = n
  }
  mt = mt.replace(/;[^\n]*/g, " ")
  const tokens = mt.replace(/0-0-0/g, "O-O-O").replace(/0-0/g, "O-O").split(/\s+/)
  const parsed: Move[] = []
  let result = headers.Result ?? "*"
  for (const raw of tokens) {
    let t = raw.trim()
    if (!t || t.startsWith("$")) continue
    if (["1-0", "0-1", "1/2-1/2", "*"].includes(t)) { result = t; continue }
    t = t.replace(/^\d+\.(?:\.\.)?/, "").replace(/\d+\.+$/, "").replace(/[!?]+/g, "")
    if (!t) continue
    const bare = t.replace(/[+#]+$/, "")
    const match = pos.legalMoves().find((m) => sanForMove(pos, m).replace(/[+#]+$/, "") === bare)
    if (!match) throw new Error(`Could not parse PGN move '${raw}' at ply ${parsed.length + 1}`)
    parsed.push(match)
    pos.push(match)
  }
  return { fen, moves: parsed, result }
}

export function runSelfTests(): { name: string; ok: boolean; detail: string }[] {
  const out: { name: string; ok: boolean; detail: string }[] = []
  const check = (name: string, got: unknown, want: unknown) =>
    out.push({ name, ok: got === want, detail: `got ${String(got)}, expected ${String(want)}` })
  const start = new Position()
  check("KC0 Lite depth cap", ENGINE_PROFILES.lite.maxDepth, 3)
  check("KC0 Standard depth cap", ENGINE_PROFILES.standard.maxDepth, 6)
  check("KC0 Maximum depth cap", ENGINE_PROFILES.maximum.maxDepth, 8)
  check("Engine profiles increase search capacity", ENGINE_PROFILES.lite.maxTimeMs < ENGINE_PROFILES.standard.maxTimeMs && ENGINE_PROFILES.standard.maxTimeMs < ENGINE_PROFILES.maximum.maxTimeMs, true)
  check("Perft start depth 3", perft(start, 3), 8902)
  check("Perft Kiwipete depth 2", perft(new Position("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"), 2), 2039)
  check("Perft position 3 depth 3", perft(new Position("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1"), 3), 2812)
  const mate = new Position("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3")
  check("Fool's mate result", mate.result(), "0-1")
  const e = new SearchEngine()
  const m1 = e.search(new Position("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"), 3).move
  check("Finds back-rank mate", m1 ? moveUci(m1) : null, "a1a8")
  const nullMovePosition = new Position()
  const nullMoveFen = nullMovePosition.fen()
  const nullMoveResult = new SearchEngine().search(nullMovePosition, 4)
  check("Null-move search returns a legal move without altering the position",
    !!nullMoveResult.move && nullMovePosition.legalMoves().some((move) => sameMove(move, nullMoveResult.move)) && nullMovePosition.fen() === nullMoveFen, true)
  const kk = new Position("8/8/8/4k3/8/8/3K4/8 w - - 0 1")
  check("Insufficient material draw", kk.result(), "1/2-1/2")
  const kbk = new Position("8/8/8/4k3/8/8/3K4/2B5 w - - 0 1")
  check("Search recognizes king-and-bishop draw", new SearchEngine().search(kbk, 2).score, 0)
  const timeoutPosition = new Position()
  const timeoutResult = new SearchEngine().search(timeoutPosition, 8, 1)
  check("Very short search keeps a legal fallback move", !!timeoutResult.move && timeoutPosition.legalMoves().some((move) => sameMove(move, timeoutResult.move)), true)
  const roundtrip = parsePgn(exportPgn(START_FEN, parsePgn("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6").moves)).moves.length
  check("PGN round trip", roundtrip, 6)
  return out
}
