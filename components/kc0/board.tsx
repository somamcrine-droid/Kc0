"use client"

import type { CSSProperties } from "react"
import { cn } from "@/lib/utils"
import { FILES, squareName, type Move, type Position } from "@/lib/kc0/engine"
import { ChessPiece } from "@/components/kc0/piece"

type BoardTheme = "sage" | "slate" | "sand"
type PieceSet = "neo" | "classic" | "provided"

interface BoardProps {
  pos: Position
  flipped: boolean
  selected: number | null
  targets: Move[]
  lastMove: Move | null
  hint: Move | null
  boardTheme: BoardTheme
  pieceSet: PieceSet
  animationsEnabled: boolean
  onSquare: (sq: number) => void
}

export function Board({ pos, flipped, selected, targets, lastMove, hint, boardTheme, pieceSet, animationsEnabled, onSquare }: BoardProps) {
  const kingInCheck = pos.inCheck() ? pos.kingSquare(pos.side) : null
  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]
  const targetSet = new Set(targets.map((m) => m.to))

  return (
    <div
      role="grid"
      aria-label="Chess board"
      className={`board-theme-${boardTheme} grid aspect-square w-full select-none grid-cols-8 overflow-hidden rounded-xl border border-border/80 bg-card p-1 shadow-[0_24px_70px_-38px_rgba(0,0,0,.9)]`}
    >
      {rows.map((r, ri) =>
        cols.map((f, ci) => {
          const sq = r * 16 + f
          const piece = pos.board[sq]
          const dark = (r + f) % 2 === 1
          const isTarget = targetSet.has(sq)
          const isLast = lastMove && (lastMove.frm === sq || lastMove.to === sq)
          const isHint = hint && (hint.frm === sq || hint.to === sq)
          const white = piece && piece === piece.toUpperCase()
          const movingHere = lastMove?.to === sq && lastMove.frm !== lastMove.to
          const captureHere = movingHere && (lastMove.enPassant || !!pos.capturedStack[pos.capturedStack.length - 1])
          const fromRi = lastMove ? rows.indexOf(lastMove.frm >> 4) : ri
          const fromCi = lastMove ? cols.indexOf(lastMove.frm & 7) : ci
          return (
            <button
              key={sq}
              type="button"
              role="gridcell"
              aria-label={`${squareName(sq)}${piece ? ` ${white ? "white" : "black"} ${piece.toLowerCase()}` : ""}`}
              onClick={() => onSquare(sq)}
              className={cn(
                "relative flex aspect-square items-center justify-center outline-none transition-colors duration-150 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset",
                "board-square",
                dark ? "board-square-dark" : "board-square-light",
                animationsEnabled && captureHere && "board-capture-pulse",
                selected === sq && "board-square-selected",
              )}
            >
              {isLast && <span className="absolute inset-0 bg-board-last" />}
              {isHint && <span className="absolute inset-0 bg-board-hint" />}
              {selected === sq && <span className="absolute inset-0 bg-board-select" />}
              {kingInCheck === sq && <span className="absolute inset-0 bg-destructive/60" />}
              {ci === 0 && (
                <span className={cn("absolute left-0.5 top-0 text-[10px] font-semibold", dark ? "text-board-light" : "text-board-dark")}>
                  {8 - r}
                </span>
              )}
              {ri === 7 && (
                <span className={cn("absolute bottom-0 right-1 text-[10px] font-semibold", dark ? "text-board-light" : "text-board-dark")}>
                  {FILES[f]}
                </span>
              )}
              {piece && (
                <span
                  className={cn(
                    "relative z-10 size-[82%] drop-shadow-[0_2px_1px_rgba(0,0,0,.4)]",
                    animationsEnabled && movingHere && "piece-move-arrival",
                    animationsEnabled && movingHere && lastMove.promotion && "piece-promotion-arrival",
                  )}
                  style={movingHere ? {
                    "--piece-from-x": `${(fromCi - ci) * 122}%`,
                    "--piece-from-y": `${(fromRi - ri) * 122}%`,
                  } as CSSProperties : undefined}
                >
                  <ChessPiece kind={piece.toLowerCase() as "k" | "q" | "r" | "b" | "n" | "p"} color={white ? "white" : "black"} pieceSet={pieceSet} />
                </span>
              )}
              {isTarget && (
                <span
                  className={cn(
                    "absolute z-20 rounded-full bg-foreground/35",
                    piece ? "inset-1 border-4 border-foreground/35 bg-transparent" : "h-1/4 w-1/4",
                  )}
                />
              )}
            </button>
          )
        }),
      )}
    </div>
  )
}
