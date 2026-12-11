// Outgoing tone check, in two model calls: a fast verdict for every message,
// then advice (explanation + rewrite) only for flagged ones. Works with any
// backend that can answer a chat with JSON (backend.ts).

import type { CallOptions, ChatJSON } from "./backend"
import { buildAdviceMessages, buildVerdictMessages } from "./prompts"
import { ADVICE_SCHEMA, VERDICT_SCHEMA, validateAdvice, validateVerdict } from "./schema"
import type { ChatContext, ChatMessage, Sensitivity, SuggestionStyle, ToneAdvice, ToneVerdict } from "./types"

/** `recent`: the last few messages in the chat, already scrubbed (chat-context.ts). */
export async function judgeTone(
  chat: ChatJSON,
  text: string,
  context: ChatContext | null,
  opts: CallOptions = {},
  recent: ChatMessage[] = [],
  sensitivity: Sensitivity = "balanced",
  fineExamples: string[] = [],
): Promise<ToneVerdict> {
  const raw = await chat({ ...opts, messages: buildVerdictMessages(text, context, recent, sensitivity, fineExamples), format: VERDICT_SCHEMA, repeatable: true })
  return verdictFromRaw(raw, text, context, sensitivity)
}

/** Check the model's verdict and apply the rules on top of it. */
export function verdictFromRaw(raw: unknown, text: string, context: ChatContext | null, sensitivity: Sensitivity = "balanced"): ToneVerdict {
  const verdict = applySensitivity(applyBanterRule(validateVerdict(raw, text), text, context), sensitivity)
  // Last, so nothing above can soften it
  return applySelfHarmRule(verdict, text)
}

// Telling someone to kill or hurt themselves, written out or abbreviated
// ("go die" only as a command, at the start of a sentence: not "the plants will go and die")
export const SELF_HARM = /\b(kys|kill\s+(?:yo)?ur\s*self|kill\s+yourself|unalive\s+(?:yo)?ur\s*self|neck\s+yourself|hope\s+you\s+die|drink\s+bleach)\b|(?:^|[.!?,;]\s*)(go\s+(?:and\s+)?die)\b/i

/**
 * Telling someone to hurt themselves is red, even marked as a joke (/j) or
 * between friends: the model sometimes lets "kys /j" through. Decided here,
 * in code, so no prompt change can undo it.
 */
export function applySelfHarmRule(verdict: ToneVerdict, text: string): ToneVerdict {
  const match = text.match(SELF_HARM)
  if (!match) return verdict
  return { tone: "red", confidence: Math.max(verdict.confidence, 0.95), flagged_phrase: match[1] ?? match[2] }
}

/** Gentle: a yellow the model isn't sure about isn't flagged. */
export const GENTLE_MIN_YELLOW_CONFIDENCE = 0.85

/** "It's fine" was said to a message like this one in this chat: a yellow below this isn't flagged (Plan 9.4). */
export const LEARNED_MIN_YELLOW_CONFIDENCE = 0.9

export function applyLearned(verdict: ToneVerdict, similarFine: number): ToneVerdict {
  if (!similarFine || verdict.tone !== "yellow" || verdict.confidence >= LEARNED_MIN_YELLOW_CONFIDENCE) return verdict
  return { ...verdict, tone: "green", flagged_phrase: "" }
}

export function applySensitivity(verdict: ToneVerdict, sensitivity: Sensitivity): ToneVerdict {
  if (sensitivity !== "gentle" || verdict.tone !== "yellow" || verdict.confidence >= GENTLE_MIN_YELLOW_CONFIDENCE) return verdict
  return { ...verdict, tone: "green", flagged_phrase: "" }
}

// lol, lmao, lmfao, haha(ha), hehe, rofl, plus laughing emoji
export const LAUGHTER = /\b(lo+l|lmf?a+o+|(?:ha){2,}h?|(?:he){2,}|rofl)\b|💀|☠|😂|🤣|😭/i

/**
 * In a chat the user says is "very casual — we joke and tease", a tease that
 * comes with laughter is banter: the model tends to rate it yellow anyway, so
 * it is let through. Red is never softened.
 */
export function applyBanterRule(verdict: ToneVerdict, text: string, context: ChatContext | null): ToneVerdict {
  if (verdict.tone !== "yellow" || context?.q2 !== "very_casual" || !LAUGHTER.test(text)) return verdict
  return { ...verdict, tone: "green", flagged_phrase: "" }
}

export async function adviseTone(
  chat: ChatJSON,
  text: string,
  verdict: ToneVerdict,
  context: ChatContext | null,
  style: SuggestionStyle,
  opts: CallOptions = {},
  recent: ChatMessage[] = [],
): Promise<ToneAdvice> {
  const raw = await chat({ ...opts, messages: buildAdviceMessages(text, verdict, context, style, recent), format: ADVICE_SCHEMA })
  return validateAdvice(raw, text)
}
