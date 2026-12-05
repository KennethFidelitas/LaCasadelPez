import type { ReactNode } from 'react'

export function InformationPage({ title, intro, children }: {
  title: string
  intro: string
  children: ReactNode
}) {
  return (
    <section className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        <p className="max-w-prose leading-7 text-muted-foreground">{intro}</p>
      </header>
      <div className="space-y-7 rounded-xl border bg-card p-5 sm:p-7">{children}</div>
    </section>
  )
}

export function InformationSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="space-y-2 text-sm leading-7 text-muted-foreground">{children}</div>
    </section>
  )
}
