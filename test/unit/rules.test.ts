// The no-AI rules check (Plan 15.1). Messages here are made up for the tests:
// none come from eval/messages.jsonl, which is what the rules are scored on.
import { describe, expect, it } from "vitest"
import { matchRules, rulesAdvice, rulesBackend, rulesIncoming, rulesVerdict } from "../../src/analysis/rules"
import type { ChatContext } from "../../src/analysis/types"

const tone = (text: string, ctx: ChatContext | null = null) => rulesVerdict(text, ctx).tone
const casual: ChatContext = { platform: "whatsapp", q1: "close_friend", q2: "very_casual", q3: "no", q4: "no", q5: "normal", savedAt: 0 }

describe("rules: red", () => {
  it.each([
    "you're a worthless piece of trash",
    "ur such a pathetic loser",
    "fuck you",
    "just fuck off already",
    "nobody even likes you",
    "everyone hates you and you know it",
    "i'm gonna punch you",
    "I hate you",
    "🖕",
    "kys",
  ])("%s", text => expect(tone(text)).toBe("red"))
})

describe("rules: yellow", () => {
  it.each([
    "you're so annoying",
    "you idiot",
    "shut up",
    "who asked",
    "you never listen to me",
    "why do you always do this",
    "yeah right",
    "thanks for nothing",
    "per my last message, the deadline was friday",
    "k.",
    "fine.",
    "whatever",
    "seriously 🙄",
    "WHY WOULD YOU DO THAT",
  ])("%s", text => expect(tone(text)).toBe("yellow"))
})

describe("rules: green (things that look close but are fine)", () => {
  it.each([
    "see you at 6",
    "you always make me laugh",
    "I'll beat you at mario kart tonight",
    "i owe you nothing, it was a gift",
    "don't forget it tomorrow",
    "good for you!! so proud",
    "wow thanks so much, that was really kind",
    "you're dead serious?",
    "that exam was fucking hard",
    "I'm so stupid, I left my keys at home",
    "HAPPY BIRTHDAY!!! LOVE YOU",
    "ok",
    "ok sounds good",
    "if you need anything just text me",
  ])("%s", text => expect(tone(text)).toBe("green"))
})

describe("rules: softer when it's clearly a joke", () => {
  it("laughter turns a red insult yellow, never ignores it", () => {
    expect(tone("you're so pathetic lmao")).toBe("yellow")
    expect(tone("you're such a loser lmao")).toBe("green")   // mild + laughter
  })
  it("a joking tone tag does the same", () => {
    expect(tone("i hate you /j")).toBe("yellow")
  })
  it("in a chat marked as very casual, a laughed-off yellow is banter", () => {
    expect(tone("shut up 😂", casual)).toBe("green")
  })
  it("telling someone to hurt themselves stays red even as a joke", () => {
    expect(tone("kys lol /j")).toBe("red")
  })
})

describe("rules: sensitivity", () => {
  it("gentle only flags red from rules", () => {
    expect(rulesVerdict("yeah right", null, "gentle").tone).toBe("green")
    expect(rulesVerdict("fuck you", null, "gentle").tone).toBe("red")
  })
})

describe("rules: what they say", () => {
  it("names the phrase, verbatim", () => {
    const v = rulesVerdict("honestly you never listen to me", null)
    expect("honestly you never listen to me").toContain(v.flagged_phrase)
    expect(v.flagged_phrase).toBe("you never listen")
  })
  it("advice explains but has no rewrites", () => {
    const text = "thanks for nothing"
    const advice = rulesAdvice(text, rulesVerdict(text, null))
    expect(advice.category).toBe("sarcasm")
    expect(advice.explanation).not.toBe("")
    expect(advice.suggestion).toBe("")
    expect(advice.alternatives).toEqual([])
  })
  it("self-harm advice says so", () => {
    expect(rulesAdvice("kys", rulesVerdict("kys", null)).category).toBe("threat")
  })
  it("same message, same answer", () => {
    expect(rulesVerdict("you never help", null)).toEqual(rulesVerdict("you never help", null))
  })
  it("incoming readings come from the same rules", () => {
    expect(rulesIncoming("fuck off").reading).toBe("angry")
    expect(rulesIncoming("yeah right").reading).toBe("sarcastic")
    expect(rulesIncoming("see you soon").reading).toBe("neutral")
  })
  it("no match is no match", () => {
    expect(matchRules("lunch at 12?")).toBeNull()
  })
  it("the backend is always ready and never cold", async () => {
    const b = rulesBackend()
    expect((await b.status()).state).toBe("ready")
    expect(await b.isCold()).toBe(false)
    expect((await b.judge("fuck you", null, [])).tone).toBe("red")
  })
})
