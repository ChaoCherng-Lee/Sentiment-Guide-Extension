// The profile worked out from a remembered chat (Plan 14.3). Made-up messages.
import { describe, expect, it } from "vitest"
import { MOOD_WINDOW_MS, contextFrom, describeProfile, moodOf, workOutProfile } from "../../src/memory/profile"
import type { RememberedMessage } from "../../src/memory/people"
import type { ChatMessage } from "../../src/analysis/types"

const NOW = 1_000_000_000_000
const me = (text: string, at = NOW): RememberedMessage => ({ from: "me", text, at })
const them = (text: string, at = NOW): RememberedMessage => ({ from: "them", text, at })
const style = (msgs: ChatMessage[]) => workOutProfile(msgs, NOW)?.style

describe("style", () => {
  it("needs a few messages first", () => {
    expect(workOutProfile([me("hey"), them("hi")], NOW)).toBeNull()
  })
  it("very casual: laughter, swearing, slang", () => {
    expect(style([
      them("bro you did NOT just say that 💀"), me("lmaooo i did"), them("ur actually insane"),
      me("ngl it was funny af"), them("hahaha shut up"), me("u started it"),
    ])).toBe("very_casual")
  })
  it("friendly: casual but no banter", () => {
    expect(style([
      them("hey how was the trip?"), me("really good thanks! the beach was amazing"), them("so jealous"),
      me("we should go together next time"), them("yes please"), me("i'll send pics later"),
    ])).toBe("friendly")
  })
  it("formal: greetings and sign-offs", () => {
    expect(style([
      me("Dear Ms. Taylor, I would like to ask about the deadline."), them("Hello, the deadline is Friday. Kind regards, Ms. Taylor"),
      me("Thank you for letting me know."), them("You're welcome."),
    ])).toBe("formal")
  })
  it("polite: careful full sentences", () => {
    expect(style([
      me("Could you send me the notes from Monday?"), them("Of course. I will send them tonight."),
      me("Thank you, I appreciate it."), them("No problem at all."),
    ])).toBe("polite")
  })
})

describe("tone tags", () => {
  it("each side separately; not sure when they've said little", () => {
    const p = workOutProfile([me("ur so weird /j"), me("kidding /lh"), me("see you"), them("ok")], NOW)!
    expect(p.meUsesTags).toBe("yes")
    expect(p.themUsesTags).toBe("not_sure")
  })
  it("sometimes", () => {
    const p = workOutProfile([me("a"), me("b"), me("c"), me("d"), me("e"), me("f /j"), them("x"), them("y"), them("z")], NOW)!
    expect(p.meUsesTags).toBe("sometimes")
    expect(p.themUsesTags).toBe("no")
  })
})

describe("mood", () => {
  it("normal", () => {
    expect(moodOf([them("lunch?"), me("sure, 12?")], NOW)).toBe("normal")
  })
  it("tense when it's hurtful both ways", () => {
    expect(moodOf([them("you never listen"), me("fine.")], NOW)).toBe("tense")
  })
  it("tense after a red", () => {
    expect(moodOf([them("fuck off")], NOW)).toBe("tense")
  })
  it("frustrated when only the writer has been sharp", () => {
    expect(moodOf([them("can you come?"), me("yeah right")], NOW)).toBe("frustrated")
  })
  it("responding when only they have", () => {
    expect(moodOf([them("thanks for nothing"), me("what do you mean?")], NOW)).toBe("responding")
  })
  it("yesterday's argument isn't today's mood", () => {
    const old = NOW - MOOD_WINDOW_MS - 1
    expect(moodOf([them("fuck off", old), me("fine.", old), them("hey, sorry about earlier")], NOW)).toBe("normal")
  })
})

describe("contextFrom", () => {
  it("no profile, no context", () => {
    expect(contextFrom(null, [], "whatsapp", NOW)).toBeNull()
  })
  it("the profile's labels and today's mood; never a relationship", () => {
    const msgs = [them("lol ur so dumb 💀"), me("lmao stop"), them("hahaha"), me("shut up 😂")]
    const ctx = contextFrom(workOutProfile(msgs, NOW), msgs, "whatsapp", NOW)!
    expect(ctx).toMatchObject({ platform: "whatsapp", q1: "", q2: "very_casual", q5: "normal" })
  })
  it("same messages, same profile", () => {
    const msgs = [them("hey"), me("hi!"), them("how are you")]
    expect(workOutProfile(msgs, NOW)).toEqual(workOutProfile(msgs, NOW))
  })
})

describe("describeProfile", () => {
  it("plain words, no message text", () => {
    const lines = describeProfile({ style: "very_casual", meUsesTags: "sometimes", themUsesTags: "not_sure", basedOn: 12, updatedAt: 0 })
    expect(lines).toEqual([
      "Very casual: you joke and tease", "You use tone tags: sometimes", "They use tone tags: not sure yet", "Worked out from 12 messages",
    ])
  })
})
