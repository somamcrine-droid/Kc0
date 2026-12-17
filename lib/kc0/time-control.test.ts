import { describe, expect, it } from "vitest"
import { allocateMoveTime, formatClock, TIME_CONTROLS } from "./time-control"

describe("live time controls", () => {
  it("includes every requested bullet, blitz, rapid, and classical preset", () => {
    expect(TIME_CONTROLS.map(({ id }) => id)).toEqual([
      "1+0", "1+1", "2+0", "2+1", "3+0", "3+2", "5+0", "5+3",
      "10+0", "10+5", "15+10", "30+0", "30+20", "60+0", "90+30",
    ])
  })

  it("budgets moves under remaining clock, increment, and engine cap", () => {
    const input = { remainingMs: 30_000, incrementMs: 2_000, legalMoveCount: 25, inCheck: false, tacticalInstability: 0, profileCapMs: 5_000 }
    const ordinary = allocateMoveTime(input)
    const critical = allocateMoveTime({ ...input, inCheck: true, tacticalInstability: 1 })
    expect(ordinary).toBeGreaterThan(0)
    expect(critical).toBeGreaterThan(ordinary)
    expect(critical).toBeLessThanOrEqual(input.profileCapMs)
    expect(allocateMoveTime({ ...input, remainingMs: 10 })).toBeLessThanOrEqual(10)
  })

  it("formats clocks without displaying negative time", () => {
    expect(formatClock(61_000)).toBe("1:01")
    expect(formatClock(0)).toBe("0.0")
    expect(formatClock(-5)).toBe("0.0")
  })
})
