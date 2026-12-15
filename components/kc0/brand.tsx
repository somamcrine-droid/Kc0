const logoSource = "/kc0-logo.jpg"

export function KC0Mark({ className = "" }: { className?: string }) {
  return <img src={logoSource} alt="" aria-hidden="true" className={className} />
}

export function KC0Wordmark({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_8px_24px_-12px_var(--primary)]">
        <KC0Mark className="size-8" />
      </div>
      <div className="leading-none">
        <div className="font-sans text-lg font-semibold tracking-tight">KaoChessZero</div>
        <div className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Engine research lab</div>
      </div>
    </div>
  )
}
