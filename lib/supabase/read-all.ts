// Keep totals, searches and exports complete even when PostgREST caps each response.
export async function readAll<T>(query: {
  order(column: string): {
    range(from: number, to: number): PromiseLike<{
      data: T[] | null
      error: { message: string } | null
    }>
  }
}) {
  const rows: T[] = []
  const ordered = query.order('id')
  const batchSize = 500
  while (true) {
    const { data, error } = await ordered.range(rows.length, rows.length + batchSize - 1)
    if (error) return { data: null, error }
    if (!data?.length) break
    rows.push(...data)
    if (data.length < batchSize) break
  }
  return { data: rows, error: null }
}
