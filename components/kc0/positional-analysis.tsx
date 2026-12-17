import type { PositionalAnalysis, SidePositionalSummary } from "@/lib/kc0/positional"

function SideSummary({ name, summary }: { name: string; summary: SidePositionalSummary }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-md border border-border/70 bg-background/50 p-3" aria-label={`${name} positional features`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{name}</h3>
        <span className="font-mono text-xs text-muted-foreground">{summary.mobility} mobility</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <dt className="text-muted-foreground">Piece activity</dt><dd className="text-right font-mono">{summary.activity > 0 ? "+" : ""}{summary.activity}</dd>
        <dt className="text-muted-foreground">Pawn structure</dt><dd className="text-right font-mono">{summary.pawnStructure > 0 ? "+" : ""}{summary.pawnStructure}</dd>
        <dt className="text-muted-foreground">King safety</dt><dd className="text-right font-mono">{summary.kingSafety > 0 ? "+" : ""}{summary.kingSafety}</dd>
        <dt className="text-muted-foreground">Coordination</dt><dd className="text-right font-mono">{summary.coordination > 0 ? "+" : ""}{summary.coordination}</dd>
      </dl>
      <div className="flex flex-col gap-1 text-xs leading-relaxed">
        <p><span className="text-muted-foreground">Worst placed: </span>{summary.worstPlacedPiece ?? "No minor or major piece"}</p>
        <p><span className="text-muted-foreground">Outposts: </span>{summary.outposts.length ? summary.outposts.join(", ") : "None detected"}</p>
        <p><span className="text-muted-foreground">Weak pawn squares: </span>{summary.weakSquares.length ? summary.weakSquares.join(", ") : "None detected"}</p>
      </div>
      <ul className="flex flex-col gap-1 border-t border-border/70 pt-2 text-xs leading-relaxed text-muted-foreground">
        {summary.plans.map((plan) => <li key={plan}>{plan}</li>)}
      </ul>
    </section>
  )
}

export function PositionalAnalysisPanel({ analysis }: { analysis: PositionalAnalysis }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3" aria-labelledby="positional-analysis-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="positional-analysis-title" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Positional evaluator</h2>
          <p className="mt-1 text-xs text-muted-foreground">Dynamic board features · {analysis.phase}</p>
        </div>
        <span className="shrink-0 rounded-md bg-secondary px-2 py-1 font-mono text-xs" aria-label={`Positional score ${analysis.score} centipawns from White perspective`}>
          {analysis.score >= 0 ? "+" : ""}{analysis.score} cp
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <SideSummary name="White" summary={analysis.white} />
        <SideSummary name="Black" summary={analysis.black} />
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">Heuristic evaluator breakdown used by KC0 search. Attack/control estimates are geometric and do not fully account for pinned pieces; strategic plans are candidate ideas, not searched recommendations.</p>
    </section>
  )
}
