import { describe, expect, it, vi } from "vitest"
import { COMPANION_URL, companionHealth, looksTense, readWriterState, sendCompanionEvent } from "../../src/companion/client"

const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }))

describe("companion client", () => {
  it("sends only what happened, with the header that keeps web pages out", async () => {
    const f = ok({ ok: true, moved: true })
    await sendCompanionEvent("flag-red", f as unknown as typeof fetch)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(COMPANION_URL + "/event")
    expect(JSON.parse(init.body as string)).toEqual({ kind: "flag-red" })
    expect((init.headers as Record<string, string>)["X-Sentiment-Guide"]).toBe("1")
  })

  it("is quietly absent when the companion isn't running", async () => {
    const down = vi.fn(async () => { throw new TypeError("Failed to fetch") }) as unknown as typeof fetch
    await expect(sendCompanionEvent("accepted", down)).resolves.toBeUndefined()
    expect(await readWriterState(down)).toBeNull()
    expect(await companionHealth(down)).toBeNull()
  })

  it("reads the writer's state and health", async () => {
    const state = { state: "tense", confidence: 0.9, calibrated: true, camera: true }
    expect(await readWriterState(ok(state) as unknown as typeof fetch)).toEqual(state)
    expect(await companionHealth(ok({ ok: true, robot: "reachy-mini", camera: false }) as unknown as typeof fetch))
      .toEqual({ robot: "reachy-mini", camera: false })
  })

  it("only trusts a confident 'tense'", () => {
    expect(looksTense({ state: "tense", confidence: 0.9, calibrated: true, camera: true })).toBe(true)
    expect(looksTense({ state: "tense", confidence: 0.4, calibrated: true, camera: true })).toBe(false)
    expect(looksTense({ state: "calm", confidence: 1, calibrated: true, camera: true })).toBe(false)
    expect(looksTense(null)).toBe(false)
  })
})
