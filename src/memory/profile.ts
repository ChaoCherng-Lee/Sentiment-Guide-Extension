// =============================================================================
// How two people usually talk, worked out from the remembered chat (Plan
// 14.3). Replaces the context questions: it fills the same ChatContext fields
// the prompts already use, so prompts and eval don't change.
//
//   style (q2)        : laughter, slang, swearing, emoji and lowercase quick
//                       replies vs. greetings, sign-offs, "please"
//   tone tags (q3/q4) : how often each side writes /j, /srs …
//   mood (q5)         : at each check, from the last few hours, with the
//                       no-AI rules (rules.ts), which almost never flag a
//                       fine message, so "tense" means it really was
//   relationship (q1) : not worked out; it can't be read reliably from words
//
// Code, not the AI: the same messages always give the same profile.
// =============================================================================

import { findEmoji } from "../analysis/emoji"
import { rawRulesVerdict } from "../analysis/rules"
import { LAUGHTER } from "../analysis/tone"
import { findToneTags } from "../analysis/tone-tags"
import type { ChatContext, ChatMessage, Platform } from "../analysis/types"
import type { RememberedMessage } from "./people"

/** No message text: only labels. */
export interface Profile {
  /** Same values as the old "How do you usually talk to them?" answer */
  style: "very_casual" | "friendly" | "polite" | "formal"
  meUsesTags: "yes" | "sometimes" | "no"
  themUsesTags: "yes" | "sometimes" | "no" | "not_sure"
  /** How many messages it was worked out from */
  basedOn: number
  updatedAt: number
}

export type Mood = "normal" | "frustrated" | "tense" | "responding"

/** Fewer messages than this: too little to say how you talk */
export const MIN_MESSAGES = 3
/** The style is worked out from at most this many recent messages */
const STYLE_WINDOW = 40
/** Mood looks at the last messages from the last few hours only: yesterday's argument isn't today's mood */
export const MOOD_WINDOW_MS = 6 * 60 * 60 * 1000
const MOOD_MESSAGES = 10

const SLANG = /(?<![\p{L}'])(?:bro|bruh|fr|frfr|ngl|tbh|idk|idc|omg|lowkey|highkey|deadass|ur|u|ya|yall|y'all|gonna|wanna|gotta|nah|yep|yup|yo|dude|sis|bestie|fam|vibes?|slay|sus|istg|smh|wtf|wth|rn|imo|imo|bc|cuz|tho|af|lmk|hbu|wyd|ikr)(?![\p{L}])/iu
const SWEARING = /(?<![\p{L}])(?:fuck\w*|shit\w*|damn|hell|ass|crap|bloody|af)(?![\p{L}])/iu
const FORMAL = /^(?:dear|hello|good\s+(?:morning|afternoon|evening))\b|(?:kind|best|warm)\s+regards|sincerely|i\s+hope\s+this\s+(?:message|email)\s+finds|please\s+find|i\s+would\s+like\s+to|(?<![\p{L}])(?:mr|mrs|ms|dr)\.?\s+\p{Lu}|\b(?:professor|sir|madam)\b/iu
const POLITE = /\b(?:please|thank\s+you|thanks\s+so\s+much|could\s+you|would\s+you|sorry\s+to\s+bother|if\s+possible|appreciate)\b/i

interface Signals {
  casual: boolean
  banter: boolean
  formal: boolean
  polite: boolean
  /** Starts with a capital and ends with . ! or ? */
  proper: boolean
}

function signals(text: string): Signals {
  const t = text.trim()
  const laughing = LAUGHTER.test(t)
  const swearing = SWEARING.test(t)
  const slang = SLANG.test(t)
  const emoji = findEmoji(t).length > 0
  const lowerQuick = t.length <= 40 && t === t.toLowerCase() && /\p{L}/u.test(t) && !/[.!?]$/.test(t)
  return {
    casual: laughing || swearing || slang || emoji || lowerQuick,
    banter: laughing || swearing,
    formal: FORMAL.test(t),
    polite: POLITE.test(t),
    proper: /^\p{Lu}/u.test(t) && /[.!?]$/.test(t),
  }
}

const rate = (list: Signals[], key: keyof Signals) => list.filter(s => s[key]).length / list.length

function tagUse(messages: ChatMessage[]): "yes" | "sometimes" | "no" {
  if (!messages.length) return "no"
  const share = messages.filter(m => findToneTags(m.text).length > 0).length / messages.length
  return share >= 0.2 ? "yes" : share > 0 ? "sometimes" : "no"
}

/** How you two talk, from the remembered messages; null until there are enough. */
export function workOutProfile(messages: ChatMessage[], now: number): Profile | null {
  const recent = messages.slice(-STYLE_WINDOW)
  if (recent.length < MIN_MESSAGES) return null
  const s = recent.map(m => signals(m.text))
  const casual = rate(s, "casual"), banter = rate(s, "banter"), formal = rate(s, "formal")
  const polite = rate(s, "polite"), proper = rate(s, "proper")

  let style: Profile["style"]
  if (formal >= 0.25 && casual < 0.3) style = "formal"
  else if (banter >= 0.25 && casual >= 0.5) style = "very_casual"
  else if (casual >= 0.3) style = "friendly"
  else if (polite >= 0.25 || proper >= 0.7) style = "polite"
  else style = "friendly"

  const mine = recent.filter(m => m.from === "me")
  const theirs = recent.filter(m => m.from === "them")
  return {
    style,
    meUsesTags: tagUse(mine),
    themUsesTags: theirs.length < MIN_MESSAGES ? "not_sure" : tagUse(theirs),
    basedOn: recent.length,
    updatedAt: now,
  }
}

/**
 * The mood right now, from the last few hours: hurtful messages both ways is
 * an argument; only yours, you're frustrated; only theirs, you're responding
 * to something. One red, or two from either side, is tense.
 */
export function moodOf(messages: RememberedMessage[], now: number): Mood {
  const recent = messages.filter(m => now - m.at < MOOD_WINDOW_MS).slice(-MOOD_MESSAGES)
  let mine = 0, theirs = 0, red = false
  for (const m of recent) {
    const v = rawRulesVerdict(m.text)
    if (v.tone === "green") continue
    if (v.tone === "red") red = true
    if (m.from === "me") mine++
    else theirs++
  }
  if (red || (mine && theirs) || mine >= 2 || theirs >= 2) return "tense"
  if (mine) return "frustrated"
  if (theirs) return "responding"
  return "normal"
}

/** The context the prompts get: the profile's labels and the mood, no relationship. */
export function contextFrom(profile: Profile | null, messages: RememberedMessage[], platform: Platform, now: number): ChatContext | null {
  if (!profile) return null
  return {
    platform,
    q1: "",
    q2: profile.style,
    q3: profile.meUsesTags,
    q4: profile.themUsesTags,
    q5: moodOf(messages, now),
    savedAt: profile.updatedAt,
  }
}

const STYLE_WORDS: Record<Profile["style"], string> = {
  very_casual: "Very casual: you joke and tease",
  friendly: "Friendly but normal",
  polite: "Polite and careful",
  formal: "Formal",
}
const TAG_WORDS = { yes: "often", sometimes: "sometimes", no: "never", not_sure: "not sure yet" } as const

/** For Settings → People and the export: plain words, no message text. */
export function describeProfile(p: Profile): string[] {
  return [
    STYLE_WORDS[p.style],
    `You use tone tags: ${TAG_WORDS[p.meUsesTags]}`,
    `They use tone tags: ${TAG_WORDS[p.themUsesTags]}`,
    `Worked out from ${p.basedOn} message${p.basedOn === 1 ? "" : "s"}`,
  ]
}
