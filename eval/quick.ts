// `npm run eval:quick`: a fixed slice of about 60 of the 400 messages, for
// checking a prompt change in a couple of minutes instead of 15. Run the full
// eval before merging; the quick one is for iterating.
//
// The slice is the same every run (no randomness), so quick runs compare with
// each other (`--compare` matches runs by message ids). Every category gets a
// share in proportion to its size (at least 2), spread evenly over its fine
// and hurtful messages, and the same message after two different threads
// (the "context" pairs) is always taken as a pair.

export const QUICK_SIZE = 60

interface QuickCase {
  id: number
  category: string
  text: string
  expected: string
}

/** Pick about `target` cases from `cases`, always the same ones for the same file. */
export function quickSample<T extends QuickCase>(cases: T[], target = QUICK_SIZE): T[] {
  if (cases.length <= target) return cases
  const share = target / cases.length
  const picked: T[] = []

  const byCategory = new Map<string, T[]>()
  for (const c of cases) byCategory.set(c.category, [...(byCategory.get(c.category) ?? []), c])

  for (const inCategory of byCategory.values()) {
    // A unit is one message, or a context pair (same text, different threads)
    const units = new Map<string, T[]>()
    for (const c of inCategory) units.set(c.text, [...(units.get(c.text) ?? []), c])
    // Fine messages first, then hurtful, each by id: even spacing keeps the mix
    const order = (u: T[]) => (u[0].expected === "green" ? 0 : 1)
    const sorted = [...units.values()].sort((a, b) => order(a) - order(b) || a[0].id - b[0].id)
    const n = Math.min(sorted.length, Math.max(2, Math.round(sorted.length * share)))
    for (let i = 0; i < n; i++) picked.push(...sorted[Math.floor(((i + 0.5) * sorted.length) / n)])
  }
  return picked.sort((a, b) => a.id - b.id)
}
