import { memo } from "react"
import { cn } from "@/lib/utils"

type PieceKind = "k" | "q" | "r" | "b" | "n" | "p"
type PieceSet = "neo" | "classic" | "provided"

export const ChessPiece = memo(function ChessPiece({
  kind,
  color,
  pieceSet = "neo",
  className,
}: {
  kind: PieceKind
  color: "white" | "black"
  pieceSet?: PieceSet
  className?: string
}) {
  return (
    <img
      src={`/chess/${pieceSet}/${color === "white" ? "w" : "b"}${kind}.png${pieceSet === "provided" ? "?v=3" : ""}`}
      alt={`${color} ${({ k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" } as const)[kind]}`}
      draggable={false}
      className={cn("block size-full object-contain", className)}
    />
  )
})
