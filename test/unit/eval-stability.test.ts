import { describe, expect, it } from "vitest"
import { stability } from "../../eval/stability"

describe("eval stability", () => {
  it("counts messages whose tone changed, and those that flipped between flagged and fine", () => {
    const s = stability(new Map([
      [1, ["green", "green", "green"]],
      [2, ["yellow", "red", "yellow"]],   // changed, but flagged every time
      [3, ["green", "yellow", "green"]],  // flickers for the user
      [4, ["red"]],                        // answered once: left out
    ]))
    expect(s).toEqual({ n: 3, unstable: 2, flagFlips: 1, unstableIds: [2, 3] })
  })
})
