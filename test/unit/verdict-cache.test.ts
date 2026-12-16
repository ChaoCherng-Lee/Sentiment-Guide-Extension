import { describe, expect, it } from "vitest"
import { VerdictCache, verdictKey, type VerdictKeyParts } from "../../src/analysis/verdict-cache"
import { samplingOptions } from "../../src/analysis/ollama"

const base: VerdictKeyParts = {
  backend: "ollama", model: null, sensitivity: "balanced", text: "you're annoying",
  context: null, recent: [], fineExamples: [],
}

describe("verdictKey", () => {
  it("is the same for the same inputs", () => {
    expect(verdictKey(base)).toBe(verdictKey({ ...base }))
  })

  it("changes with anything the verdict depends on", () => {
    const k = verdictKey(base)
    expect(verdictKey({ ...base, text: "you're annoying lol" })).not.toBe(k)
    expect(verdictKey({ ...base, sensitivity: "strict" })).not.toBe(k)
    expect(verdictKey({ ...base, backend: "cloud" })).not.toBe(k)
    expect(verdictKey({ ...base, model: "gemma3:12b" })).not.toBe(k)
    expect(verdictKey({ ...base, recent: [{ from: "them", text: "hi" }] })).not.toBe(k)
    expect(verdictKey({ ...base, fineExamples: ["learned:1"] })).not.toBe(k)
    expect(verdictKey({ ...base, context: { q2: "very_casual" } })).not.toBe(k)
  })
})

describe("VerdictCache", () => {
  it("gives back what it was given", () => {
    const c = new VerdictCache<string>()
    c.set("a", "green")
    expect(c.get("a")).toBe("green")
    expect(c.get("b")).toBeUndefined()
  })

  it("forgets the least recently used past its size", () => {
    const c = new VerdictCache<number>(2)
    c.set("a", 1)
    c.set("b", 2)
    c.get("a")          // a is now the newest
    c.set("c", 3)       // b goes
    expect(c.get("b")).toBeUndefined()
    expect(c.get("a")).toBe(1)
    expect(c.get("c")).toBe(3)
    expect(c.size).toBe(2)
  })

  it("can be cleared", () => {
    const c = new VerdictCache<number>()
    c.set("a", 1)
    c.clear()
    expect(c.size).toBe(0)
  })
})

describe("samplingOptions (Ollama)", () => {
  it("verdicts don't sample, so the same message gets the same answer", () => {
    expect(samplingOptions(true)).toEqual({ temperature: 0, seed: 7 })
  })

  it("rewrites keep a little variety", () => {
    expect(samplingOptions(false)).toEqual({ temperature: 0.2 })
  })
})
