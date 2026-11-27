// How steady the verdicts are (`npm run eval -- --repeat N`): every message is
// judged N times with the same inputs, and these numbers say how often the
// answer changed. A tone check people can trust gives the same colour to the
// same message every time.

import type { Tone } from "../src/analysis/types"

export interface Stability {
  /** Messages judged at least twice */
  n: number
  /** Messages whose tone differed between runs */
  unstable: number
  /** Messages that were flagged in some runs and green in others: what a user sees flicker */
  flagFlips: number
  /** Ids of the unstable messages */
  unstableIds: number[]
}

/** `runs`: every tone a message got, per message id. Messages with fewer than two answers are left out. */
export function stability(runs: Map<number, Tone[]>): Stability {
  let n = 0, unstable = 0, flagFlips = 0
  const unstableIds: number[] = []
  for (const [id, tones] of runs) {
    if (tones.length < 2) continue
    n++
    if (new Set(tones).size > 1) { unstable++; unstableIds.push(id) }
    const flagged = new Set(tones.map(t => t !== "green"))
    if (flagged.size > 1) flagFlips++
  }
  return { n, unstable, flagFlips, unstableIds }
}
