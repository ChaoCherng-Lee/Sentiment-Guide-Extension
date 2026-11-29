import { describe, expect, it, vi } from "vitest"
import { fakeBrowser } from "wxt/testing/fake-browser"
import {
  DEFAULT_SETTINGS, dropOldContextAnswers, getChatData, getSettings, resolveStyle, subscribeSettings, updateChatData, updateSettings,
} from "../../src/settings/store"

describe("settings store", () => {
  it("returns defaults when nothing is stored", async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it("merges updates over stored values", async () => {
    await updateSettings({ model: "gemma3:1b" })
    expect((await getSettings()).model).toBe("gemma3:1b")
  })

  it("notifies subscribers with the full settings until unsubscribed", async () => {
    const cb = vi.fn()
    const unsubscribe = subscribeSettings(cb)
    await updateSettings({ model: "x" })
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, model: "x" }))
    unsubscribe()
    await updateSettings({ model: "y" })
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it("keeps per-chat data separate per chat", async () => {
    await updateChatData("abc", { style: "formal" })
    expect((await getChatData("abc")).style).toBe("formal")
    expect(await getChatData("other")).toEqual({})
  })

  it("drops the old context form's answers and keeps the rest (Plan 14.4)", async () => {
    await fakeBrowser.storage.local.set({
      chat_abc: { context: { q1: "family" }, style: "direct" },
      chat_def: { style: "casual" },
      other: { context: "not a chat" },
    })
    await dropOldContextAnswers()
    const all = await fakeBrowser.storage.local.get(null)
    expect(all.chat_abc).toEqual({ style: "direct" })
    expect(all.chat_def).toEqual({ style: "casual" })
    expect(all.other).toEqual({ context: "not a chat" })
  })

  it("a chat remembered as formal starts in Formal; a picked style still wins", () => {
    const formal = { platform: "whatsapp" as const, q1: "", q2: "formal", q3: "", q4: "", q5: "", savedAt: 0 }
    expect(resolveStyle(DEFAULT_SETTINGS, {}, undefined, formal)).toBe("formal")
    expect(resolveStyle(DEFAULT_SETTINGS, { style: "direct" }, undefined, formal)).toBe("direct")
    expect(resolveStyle(DEFAULT_SETTINGS, {}, undefined, null)).toBe(DEFAULT_SETTINGS.suggestionStyle)
  })
})
