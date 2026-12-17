export const COSTA_RICA_TIME_ZONE = 'America/Costa_Rica'
export const MS_PER_DAY = 86_400_000

const dateOnly = /^\d{4}-\d{2}-\d{2}$/
const localDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: COSTA_RICA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function costaRicaDate(value: string | number | Date = new Date()): string {
  if (typeof value === 'string' && dateOnly.test(value)) return value
  return localDate.format(new Date(value))
}

export function costaRicaDateOptions(value: string | Date) {
  return { timeZone: typeof value === 'string' && dateOnly.test(value) ? 'UTC' : COSTA_RICA_TIME_ZONE }
}

// Costa Rica uses UTC-06:00 year-round. Midnight in Costa Rica is 06:00 UTC.
export function costaRicaDayStart(date: string, days = 0): Date {
  return new Date(Date.parse(`${date}T00:00:00-06:00`) + days * MS_PER_DAY)
}

export function costaRicaDayEnd(date: string): string {
  return new Date(costaRicaDayStart(date, 1).getTime() - 1).toISOString()
}

export function mortalityDate(value: string): string {
  if (dateOnly.test(value)) return value
  const timestamp = new Date(value)
  // Older forms saved the date alone, which Postgres stored as midnight UTC.
  if (timestamp.getTime() % MS_PER_DAY === 0) return timestamp.toISOString().slice(0, 10)
  return costaRicaDate(timestamp)
}
