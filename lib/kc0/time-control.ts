export type TimeControlCategory = "bullet" | "blitz" | "rapid" | "classical"

export type TimeControlPreset = {
  id: string
  category: TimeControlCategory
  label: string
  initialMs: number
  incrementMs: number
}

export const TIME_CONTROLS: TimeControlPreset[] = [
  { id: "1+0", category: "bullet", label: "1+0", initialMs: 60_000, incrementMs: 0 },
  { id: "1+1", category: "bullet", label: "1+1", initialMs: 60_000, incrementMs: 1_000 },
  { id: "2+0", category: "bullet", label: "2+0", initialMs: 120_000, incrementMs: 0 },
  { id: "2+1", category: "bullet", label: "2+1", initialMs: 120_000, incrementMs: 1_000 },
  { id: "3+0", category: "blitz", label: "3+0", initialMs: 180_000, incrementMs: 0 },
  { id: "3+2", category: "blitz", label: "3+2", initialMs: 180_000, incrementMs: 2_000 },
  { id: "5+0", category: "blitz", label: "5+0", initialMs: 300_000, incrementMs: 0 },
  { id: "5+3", category: "blitz", label: "5+3", initialMs: 300_000, incrementMs: 3_000 },
  { id: "10+0", category: "rapid", label: "10+0", initialMs: 600_000, incrementMs: 0 },
  { id: "10+5", category: "rapid", label: "10+5", initialMs: 600_000, incrementMs: 5_000 },
  { id: "15+10", category: "rapid", label: "15+10", initialMs: 900_000, incrementMs: 10_000 },
  { id: "30+0", category: "rapid", label: "30+0", initialMs: 1_800_000, incrementMs: 0 },
  { id: "30+20", category: "classical", label: "30+20", initialMs: 1_800_000, incrementMs: 20_000 },
  { id: "60+0", category: "classical", label: "60+0", initialMs: 3_600_000, incrementMs: 0 },
  { id: "90+30", category: "classical", label: "90+30", initialMs: 5_400_000, incrementMs: 30_000 },
]

export type MoveBudgetContext = {
  remainingMs: number
  incrementMs: number
  legalMoveCount: number
  inCheck: boolean
  tacticalInstability: number
  profileCapMs: number
}

export function allocateMoveTime({ remainingMs, incrementMs, legalMoveCount, inCheck, tacticalInstability, profileCapMs }: MoveBudgetContext): number {
  const safeRemaining = Math.max(0, Number.isFinite(remainingMs) ? remainingMs : 0)
  if (safeRemaining <= 0) return 1
  const complexity = Math.max(0, Math.min(1, Number.isFinite(tacticalInstability) ? tacticalInstability : 0))
  const branching = Math.max(0.82, Math.min(1.28, 0.82 + Math.max(0, legalMoveCount - 12) * 0.018))
  const reserve = Math.max(100, Math.min(2_000, safeRemaining * 0.06))
  const usable = Math.max(1, safeRemaining - reserve)
  const horizonMoves = safeRemaining < 15_000 ? 18 : safeRemaining < 120_000 ? 26 : 34
  const base = usable / horizonMoves + Math.max(0, incrementMs) * 0.72
  const urgency = safeRemaining < 8_000 ? 0.58 : safeRemaining < 30_000 ? 0.76 : 1
  const criticality = 1 + complexity * 1.35 + (inCheck ? 0.3 : 0)
  const requested = base * branching * urgency * criticality
  const cap = Number.isFinite(profileCapMs) ? Math.max(1, profileCapMs) : requested
  return Math.max(1, Math.floor(Math.min(requested, cap, usable)))
}

export function formatClock(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const tenths = Math.floor((Math.max(0, milliseconds) % 1000) / 100)
  return minutes > 0 ? `${minutes}:${String(seconds).padStart(2, "0")}` : `${seconds}.${tenths}`
}
