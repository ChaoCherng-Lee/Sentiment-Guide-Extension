// =============================================================================
// Same message, same verdict (consistency).
//
// Verdicts are asked for without sampling (ChatJSON `repeatable`), but not
// every backend can promise that: Chrome's built-in AI has no seed, and GPU
// maths can drift. So the background worker also remembers the last verdicts
// it gave, keyed by everything the verdict depends on. Typing a word and
// deleting it again then brings back the same colour straight away, and the
// badge doesn't flip between green and yellow on identical text.
//
// Kept in the worker's memory only: never written to storage, gone when the
// worker sleeps, and cleared by pause and "Delete everything".
// =============================================================================

/** Everything a verdict depends on. Two checks with equal keys get the same verdict. */
export interface VerdictKeyParts {
  backend: string
  /** The model the user picked (Ollama), or null */
  model: string | null
  sensitivity: string
  text: string
  context: unknown
  recent: unknown
  fineExamples: string[]
}

export function verdictKey(p: VerdictKeyParts): string {
  return JSON.stringify([p.backend, p.model, p.sensitivity, p.text, p.context ?? null, p.recent ?? [], p.fineExamples])
}

/** A small least-recently-used map. */
export class VerdictCache<T> {
  private readonly map = new Map<string, T>()

  constructor(private readonly max = 200) {}

  get size() {
    return this.map.size
  }

  get(key: string): T | undefined {
    const value = this.map.get(key)
    if (value === undefined) return undefined
    // Move to the newest end
    this.map.delete(key)
    this.map.set(key, value)
    return value
  }

  set(key: string, value: T) {
    this.map.delete(key)
    this.map.set(key, value)
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value!)
  }

  clear() {
    this.map.clear()
  }
}
