// The per-person memory (Plan 14.2): merging, expiry, caps and storage.
import { describe, expect, it } from "vitest"
import { fakeBrowser } from "wxt/testing/fake-browser"
import {
  MAX_MESSAGES, MAX_PEOPLE, MESSAGE_TTL_MS, PERSON_TTL_MS, type PersonRecord,
  mergeMessages, remember, toMarkdown,
} from "../../src/memory/people"
import { aesCipher, vault } from "../../src/memory/vault"
import type { ChatMessage } from "../../src/analysis/types"

const me = (text: string): ChatMessage => ({ from: "me", text })
const them = (text: string): ChatMessage => ({ from: "them", text })
const DAY = 24 * 60 * 60 * 1000
const alex = { name: "Alex", platform: "whatsapp" as const }

const testVault = () => vault(aesCipher(() => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])))

describe("mergeMessages", () => {
  it("adds only what's new when the batch overlaps the end", () => {
    const stored = mergeMessages([], [them("a"), me("b"), them("c")], 1)
    const next = mergeMessages(stored, [me("b"), them("c"), me("d")], 2)
    expect(next.map(m => m.text)).toEqual(["a", "b", "c", "d"])
    expect(next[3].at).toBe(2)
    expect(next[0].at).toBe(1)
  })
  it("adds nothing when the same messages are read again", () => {
    const stored = mergeMessages([], [them("a"), me("b")], 1)
    expect(mergeMessages(stored, [them("a"), me("b")], 2)).toBe(stored)
  })
  it("adds nothing when an older stretch is read again (scrolled up)", () => {
    const stored = mergeMessages([], [them("a"), me("b"), them("c"), me("d")], 1)
    expect(mergeMessages(stored, [them("a"), me("b")], 2)).toBe(stored)
  })
  it("tells who said it apart", () => {
    const stored = mergeMessages([], [them("ok")], 1)
    expect(mergeMessages(stored, [me("ok")], 2).map(m => m.from)).toEqual(["them", "me"])
  })
  it("keeps at most MAX_MESSAGES, newest", () => {
    let stored = mergeMessages([], [], 0)
    for (let i = 0; i < MAX_MESSAGES + 20; i++) stored = mergeMessages(stored, [me(`m${i}`)], i)
    expect(stored).toHaveLength(MAX_MESSAGES)
    expect(stored.at(-1)!.text).toBe(`m${MAX_MESSAGES + 19}`)
  })
})

describe("remember", () => {
  it("starts a record and keeps the chat's name as its label", () => {
    const r = remember(null, alex, [them("hi")], 10)
    expect(r).toMatchObject({ name: "Alex", platform: "whatsapp", lastSeen: 10, profile: null })
    expect(r.messages).toHaveLength(1)
  })
  it("drops messages older than 3 days", () => {
    const r1 = remember(null, alex, [them("old")], 0)
    const r2 = remember(r1, alex, [me("new")], MESSAGE_TTL_MS + 1)
    expect(r2.messages.map(m => m.text)).toEqual(["new"])
  })
  it("a renamed chat keeps its memory under the new name", () => {
    const r = remember(remember(null, alex, [them("hi")], 0), { ...alex, name: "Alex 🎸" }, [], 1)
    expect(r.name).toBe("Alex 🎸")
    expect(r.messages).toHaveLength(1)
  })
})

describe("vault", () => {
  it("stores records encrypted: no name or text in storage", async () => {
    const v = testVault()
    await v.put("abc", remember(null, alex, [them("see you at the station")], Date.now()))
    const raw = JSON.stringify(await fakeBrowser.storage.local.get(null))
    expect(raw).not.toContain("Alex")
    expect(raw).not.toContain("station")
    expect((await v.get("abc"))!.messages[0].text).toBe("see you at the station")
  })
  it("lists people newest first, without message text", async () => {
    const v = testVault()
    await v.put("a", remember(null, alex, [them("x")], 1))
    await v.put("b", remember(null, { name: "Sam", platform: "instagram" }, [them("y"), me("z")], 2))
    const list = await v.list()
    expect(list.map(p => [p.name, p.messages])).toEqual([["Sam", 2], ["Alex", 1]])
    expect(JSON.stringify(list)).not.toContain("\"x\"")
  })
  it("cleanUp forgets chats unused for 30 days and old messages", async () => {
    const v = testVault()
    const now = 100 * DAY
    await v.put("stale", remember(null, alex, [them("x")], now - PERSON_TTL_MS))
    await v.put("live", remember(null, { name: "Sam", platform: "whatsapp" }, [them("old")], now - 4 * DAY))
    expect(await v.cleanUp(now)).toBe(1)
    expect(await v.get("stale")).toBeNull()
    expect((await v.get("live"))!.messages).toEqual([])
  })
  it("cleanUp keeps at most MAX_PEOPLE, the most recent", async () => {
    const v = testVault()
    for (let i = 0; i < MAX_PEOPLE + 3; i++) await v.put(`p${i}`, remember(null, alex, [], 1000 + i))
    await v.cleanUp(2000)
    expect((await v.list())).toHaveLength(MAX_PEOPLE)
    expect(await v.get("p0")).toBeNull()
  })
  it("a record sealed with another key reads as forgotten", async () => {
    await testVault().put("abc", remember(null, alex, [them("x")], 1))
    expect(await testVault().get("abc")).toBeNull()
  })
  it("clear removes every person and nothing else", async () => {
    const v = testVault()
    await fakeBrowser.storage.local.set({ other: 1 })
    await v.put("a", remember(null, alex, [], 1))
    await v.clear()
    expect(await v.list()).toEqual([])
    expect((await fakeBrowser.storage.local.get("other")).other).toBe(1)
  })
})

describe("toMarkdown", () => {
  it("writes who said what, readable", () => {
    const r: PersonRecord = {
      ...remember(null, alex, [them("hey"), me("hi!")], Date.UTC(2026, 10, 29)),
      profile: { style: "very_casual", meUsesTags: "no", themUsesTags: "not_sure", basedOn: 2, updatedAt: 0 },
    }
    const md = toMarkdown(r, () => ["Very casual"])
    expect(md).toContain("# Alex (whatsapp)")
    expect(md).toContain("- Very casual")
    expect(md).toContain("**Them**")
    expect(md).toContain(": hi!")
  })
})
