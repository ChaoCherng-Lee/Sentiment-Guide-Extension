import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { QUICK_SIZE, quickSample } from "../../eval/quick"

const cases = readFileSync(path.join(__dirname, "../../eval/messages.jsonl"), "utf8")
  .split("\n").filter(l => l.trim()).map(l => JSON.parse(l))

describe("eval quick sample", () => {
  const quick = quickSample(cases)

  it("is about 60 messages, the same every time", () => {
    expect(quick.length).toBeGreaterThanOrEqual(QUICK_SIZE - 5)
    expect(quick.length).toBeLessThanOrEqual(QUICK_SIZE + 10)
    expect(quickSample(cases).map(c => c.id)).toEqual(quick.map(c => c.id))
  })

  it("covers every category, with fine and hurtful messages", () => {
    const categories = new Set(cases.map(c => c.category))
    expect(new Set(quick.map(c => c.category))).toEqual(categories)
    expect(quick.some(c => c.expected === "green")).toBe(true)
    expect(quick.some(c => c.expected !== "green")).toBe(true)
  })

  it("keeps context pairs together", () => {
    const context = quick.filter(c => c.category === "context")
    expect(context.length).toBeGreaterThan(0)
    for (const c of context) expect(context.filter(o => o.text === c.text)).toHaveLength(2)
  })

  it("leaves a small set alone", () => {
    expect(quickSample(cases.slice(0, 10))).toHaveLength(10)
  })
})
