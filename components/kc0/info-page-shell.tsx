import Link from "next/link"
import type { ReactNode } from "react"

export function InfoPageShell({
  eyebrow,
  title,
  summary,
  children,
}: {
  eyebrow: string
  title: string
  summary: string
  children: ReactNode
}) {
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:px-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <Link href="/" className="flex items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="KC0 home">
            <img src="/kc0-logo.jpg" alt="" aria-hidden="true" className="size-10 rounded-lg object-cover" />
            <span className="flex flex-col">
              <span className="font-sans text-base font-semibold tracking-tight">KC0</span>
              <span className="font-mono text-[11px] text-muted-foreground">CHESS ENGINE LAB</span>
            </span>
          </Link>
          <nav aria-label="Support and policies" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <Link href="/support" className="rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Support</Link>
            <Link href="/privacy" className="rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Privacy</Link>
            <Link href="/" className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Open KC0</Link>
          </nav>
        </header>

        <section className="max-w-3xl">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">{eyebrow}</p>
          <h1 className="mt-3 text-balance font-sans text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-4 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground">{summary}</p>
        </section>

        <div className="flex flex-col gap-8">{children}</div>

        <footer className="flex flex-col gap-3 border-t border-border pt-5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>KC0 · Tonkao.xyz · Version 1.0.1</p>
          <div className="flex gap-5">
            <Link href="/support" className="underline underline-offset-4 hover:text-foreground">Support</Link>
            <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy policy</Link>
          </div>
        </footer>
      </div>
    </main>
  )
}

export function InfoSection({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t border-border pt-6">
      <h2 id={`${id}-title`} className="font-sans text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  )
}
