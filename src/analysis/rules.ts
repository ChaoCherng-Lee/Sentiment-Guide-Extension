// =============================================================================
// A tone check with no AI at all (Plan 15.1): word lists and patterns.
//
// What it's for: phones without an on-device model, and an offline fallback.
// It runs instantly, gives the same answer every time and needs nothing but
// the message. What it can't do: read sarcasm or coldness that isn't in the
// words, use the chat, or write rewrites, so a flag only says why.
//
// English only. Written from general knowledge of hurtful messages, NOT from
// the eval set (eval/messages.jsonl): tuning these lists to the test messages
// would make the eval score meaningless. When a rule is wrong, fix it from a
// real message that isn't in the eval.
//
// Leans towards staying quiet (Spec principle 3): a phrase that is often
// friendly ("you always make me laugh", "shut up no way") isn't listed, and
// laughter turns a red insult into a yellow (it's often banter).
// =============================================================================

import type { BackendStatus, CallOptions, JudgeOptions } from "./backend"
import { emojiNotesFor, findEmoji } from "./emoji"
import { findToneTags } from "./tone-tags"
import { LAUGHTER, applyBanterRule, applySelfHarmRule, applySensitivity } from "./tone"
import type {
  ChatContext, ChatMessage, FlagCategory, IncomingAnalysis, Sensitivity, SuggestionStyle, ToneAdvice, ToneVerdict,
} from "./types"

export interface Rule {
  tone: "yellow" | "red"
  category: FlagCategory
  label: string
  explanation: string
  pattern: RegExp
}

// "you" as people text it
const YOU = String.raw`(?:you|u|ya)`
const YOURE = String.raw`(?:you'?re|you\s+are|ur|u\s+r|u\s+are|youre)`
// Lets "you're such a stupid idiot" and "ur a fucking loser" match
const FILLER = String.raw`(?:\s+(?:a|an|such\s+an?|so|the|just|literally|really|actually|honestly|being|a\s+total|a\s+complete|an?\s+absolute|fucking|fkn|effing|freaking|stupid|dumb|little|big|massive))*`

const SEVERE = String.raw`(?:worthless|pathetic|disgusting|ugly|fat|bitch|asshole|arsehole|cunt|twat|slut|whore|trash|garbage|waste\s+of\s+(?:space|air|time)|piece\s+of\s+(?:shit|crap|trash)|embarrassment|failure|nobody|nothing)`
// SEVERE without the words that end ordinary sentences ("I owe you nothing")
const SEVERE_ALONE = String.raw`(?:worthless|pathetic|disgusting|ugly|bitch|asshole|arsehole|cunt|twat|slut|whore|piece\s+of\s+(?:shit|crap|trash))`
const MILD = String.raw`(?:idiot|moron|loser|stupid|dumb|dumbass|clown|joke|freak|weirdo|annoying|useless|lazy|selfish|immature|childish|a\s+mess)`

const w = (s: string) => new RegExp(String.raw`(?<![\p{L}\p{N}'])(?:${s})(?![\p{L}\p{N}])`, "iu")

/** In order: the first that matches wins, so red rules come first. Also exported to the Android app (scripts/android-rules.ts). */
export const RULES: Rule[] = [
  // ── Red ────────────────────────────────────────────────────────────────────
  {
    tone: "red", category: "threat", label: "Sounds like a threat",
    explanation: "This reads as a threat to hurt them, even if you don't mean it literally.",
    pattern: w(String.raw`(?:i'?ll|i\s+will|i'?m\s+(?:gonna|going\s+to)|gonna)\s+(?:kill|hurt|punch|smack|slap|stab)\s+${YOU}|watch\s+your\s+back|${YOURE}\s+(?:so\s+)?dead(?:\s+meat)?(?!\s+(?:serious|right|wrong|tired|on|set))`),
  },
  {
    tone: "red", category: "insult", label: "A harsh insult",
    explanation: "Calling someone this is likely to really hurt, whatever started it.",
    pattern: w(String.raw`${YOURE}${FILLER}\s+${SEVERE}|${YOU}${FILLER}\s+${SEVERE_ALONE}(?=\s*[.!?]*$)`),
  },
  {
    tone: "red", category: "harsh_tone", label: "Swearing at them",
    explanation: "Swearing at someone directly usually ends the conversation rather than solving anything.",
    pattern: w(String.raw`(?:fuck|screw|f)\s+${YOU}|fuck\s+off|go\s+to\s+hell|eat\s+shit|shut\s+the\s+fuck\s+up|(?:what|tf|the\s+fuck)\s+is\s+wrong\s+with\s+${YOU}\s+(?:\w+\s+)?(?:fucking|fkn)|${YOU}\s+(?:fucking|fkn)\s+${MILD}`),
  },
  {
    tone: "red", category: "exclusion", label: "Could make them feel unwanted",
    explanation: "Telling someone nobody wants them around can stay with them long after the argument.",
    pattern: w(String.raw`(?:nobody|no\s+one|noone)\s+(?:even\s+)?(?:likes|wants|loves|cares\s+about)\s+${YOU}|every(?:one|body)\s+hates\s+${YOU}|${YOU}\s+(?:have|got)\s+no\s+friends|no\s+wonder\s+(?:nobody|no\s+one)\s+likes\s+${YOU}`),
  },
  {
    tone: "red", category: "harsh_tone", label: "Strong words",
    explanation: "\"I hate you\" can land much harder than it's meant in the moment.",
    pattern: w(String.raw`i\s+(?:fucking\s+)?(?:hate|despise)\s+${YOU}`),
  },
  {
    tone: "red", category: "insult", label: "A rude gesture",
    explanation: "🖕 is an insult on its own.",
    pattern: /🖕/u,
  },

  // ── Yellow ─────────────────────────────────────────────────────────────────
  {
    tone: "yellow", category: "insult", label: "Name-calling",
    explanation: "Even a mild insult can sting when it's aimed at them.",
    pattern: w(String.raw`${YOURE}${FILLER}\s+${MILD}|(?:what\s+an?|such\s+an?|${YOU})\s+(?:${MILD})(?=\s*[.!?]*$)|${YOUR_WORD()}\s+(?:fucking|stupid|dumb)\s+\p{L}+`),
  },
  {
    tone: "yellow", category: "dismissive", label: "Might shut them down",
    explanation: "This can come across as telling them their feelings don't matter.",
    pattern: w(String.raw`shut\s+up|stfu|nobody\s+asked|who\s+asked|get\s+over\s+it|grow\s+up|get\s+a\s+life|deal\s+with\s+it|cry\s+about\s+it|not\s+my\s+problem|that'?s\s+(?:your|ur)\s+problem|(?:what'?s|what\s+is|tf\s+is)\s+wrong\s+with\s+${YOU}|are\s+${YOU}\s+(?:stupid|dumb|serious\s+right\s+now|kidding\s+me)|do\s+${YOU}\s+even\s+(?:listen|care|think|read)`),
  },
  {
    tone: "yellow", category: "harsh_tone", label: "\"Always\" and \"never\"",
    explanation: "\"You always\" and \"you never\" tend to make people defensive instead of hearing the point.",
    pattern: w(String.raw`${YOU}\s+(?:never|don'?t\s+ever)\s+(?:listen|help|care|reply|text\s+back|answer|show\s+up|do\s+anything|think|try|apologi[sz]e|ask)|${YOU}\s+always\s+(?:do\s+this|ruin|forget|make\s+(?:it|everything)\s+about|cancel|complain|mess|leave|ignore|have\s+to)|why\s+do\s+${YOU}\s+always|why\s+can'?t\s+${YOU}\s+ever|every\s+single\s+time`),
  },
  {
    tone: "yellow", category: "sarcasm", label: "Might read as sarcastic",
    explanation: "This phrase is often read as sarcasm in text, where they can't hear your tone.",
    pattern: w(String.raw`yeah\s+right|real\s+mature|very\s+(?:mature|funny)(?=\s*[.!]*$)|wow,?\s+thanks(?:\s+a\s+lot)?(?=\s*\.?\s*$)|thanks\s+for\s+nothing|how\s+nice\s+of\s+${YOU}|sure\s+${YOU}\s+did|what\s+a\s+surprise|big\s+surprise|must\s+be\s+nice|nice\s+of\s+${YOU}\s+to\s+(?:finally|actually)|glad\s+${YOU}\s+finally|sure,?\s+jan|whatever\s+${YOU}\s+say|if\s+${YOU}\s+say\s+so|congrat(?:s|ulations)\s+on\s+finally|slow\s+clap`),
  },
  {
    tone: "yellow", category: "dismissive", label: "Might sound passive-aggressive",
    explanation: "This kind of phrase often reads as annoyed even when it's meant neutrally.",
    pattern: w(String.raw`per\s+my\s+last\s+(?:email|message|text)|as\s+i\s+already\s+(?:said|mentioned|told\s+${YOU})|like\s+i\s+(?:already\s+)?said\s+before|no\s+offen[cs]e,?\s+but|not\s+to\s+be\s+rude,?\s+but|just\s+saying|(?:fine|whatever),?\s+i'?ll\s+(?:just\s+)?do\s+it\s+myself|(?:^|fine,?\s+|ok(?:ay)?,?\s+|just\s+|never\s*mind,?\s+)forget\s+it(?=\s*[.!]*$)`),
  },
  {
    tone: "yellow", category: "dismissive", label: "A very short reply",
    explanation: "On its own, this can read as cold or annoyed.",
    pattern: /^\s*(?:k|k\.|kk\.|fine\.|ok\.|okay\.|sure\.|whatever\.?|noted\.|cool story(?: bro)?\.?|wow\.?|wow ok(?:ay)?\.?)\s*$/iu,
  },
  {
    tone: "yellow", category: "dismissive", label: "An eye-roll",
    explanation: "This emoji can make the message read as annoyed or dismissive.",
    pattern: /🙄|😒|😑|🥱|😤|😠|😡|🤬|🤮/u,
  },
]

// "your" as people text it (used in a pattern above, so defined as a function to hoist)
function YOUR_WORD() { return String.raw`(?:your|ur|yo)` }

const LETTERS = /\p{L}/gu
const UPPER = /\p{Lu}/gu
export const CAPS_WORD = /\b\p{Lu}{3,}\b/gu
export const AIMED = /\b(?:YOU|U|YOUR|UR|WHY|STOP|WHAT)\b/u
export const HAPPY = /\b(?:HAPPY|LOVE|YES+|OMG|CONGRATS|YAY|THANK|LETS|LET'S|GO+|BIRTHDAY|MISS)\b|LO+L|LMA+O|HAHA/u

/** Shouting at someone: mostly capitals, aimed at them, and not happy shouting ("HAPPY BIRTHDAY!!") */
function shouting(text: string): boolean {
  const letters = text.match(LETTERS)?.length ?? 0
  if (letters < 8) return false
  const upper = text.match(UPPER)?.length ?? 0
  return upper / letters >= 0.7 && (text.match(CAPS_WORD)?.length ?? 0) >= 2 && AIMED.test(text) && !HAPPY.test(text)
}

export const SHOUTING: Rule = {
  tone: "yellow", category: "harsh_tone", label: "Sounds like shouting",
  explanation: "All capitals read as shouting, which can make them defensive.",
  pattern: /$^/,
}

export interface RulesMatch {
  rule: Rule
  /** The words that matched, verbatim from the message */
  phrase: string
}

/** The most serious rule the message breaks, or null. Red rules are tried first. */
export function matchRules(text: string): RulesMatch | null {
  for (const rule of RULES) {
    const m = text.match(rule.pattern)
    if (m) return { rule, phrase: m[0].trim() }
  }
  if (shouting(text)) return { rule: SHOUTING, phrase: text.trim() }
  return null
}

export const RED_CONFIDENCE = 0.9
// Below the gentle setting's bar (0.85): "Gentle" only flags red from rules
export const YELLOW_CONFIDENCE = 0.75
const GREEN_CONFIDENCE = 0.6

/** The rules' verdict, before the shared rules (banter, sensitivity, self-harm). */
export function rawRulesVerdict(text: string): ToneVerdict {
  const match = matchRules(text)
  if (!match) return { tone: "green", confidence: GREEN_CONFIDENCE, flagged_phrase: "" }
  let tone: ToneVerdict["tone"] = match.rule.tone
  // Laughter or a "joking" tone tag makes it more likely banter: one step softer
  const joking = LAUGHTER.test(text) || findToneTags(text).some(t => t.notLiteral)
  if (joking) tone = tone === "red" ? "yellow" : "green"
  if (tone === "green") return { tone, confidence: GREEN_CONFIDENCE, flagged_phrase: "" }
  return { tone, confidence: tone === "red" ? RED_CONFIDENCE : YELLOW_CONFIDENCE, flagged_phrase: match.phrase }
}

/** The full rules-only check, with the same banter, sensitivity and self-harm rules as the AI checks. */
export function rulesVerdict(text: string, context: ChatContext | null, sensitivity: Sensitivity = "balanced"): ToneVerdict {
  const verdict = applySensitivity(applyBanterRule(rawRulesVerdict(text), text, context), sensitivity)
  return applySelfHarmRule(verdict, text)
}

/** Why it was flagged. No rewrites: rules can't write them. */
export function rulesAdvice(text: string, verdict: ToneVerdict): ToneAdvice {
  const match = matchRules(text)
  const selfHarm = verdict.tone === "red" && !match
  return {
    label: selfHarm ? "Telling them to hurt themselves" : match?.rule.label ?? "Might come across badly",
    category: selfHarm ? "threat" : match?.rule.category ?? "other",
    explanation: selfHarm
      ? "Even as a joke, telling someone to hurt themselves can do real harm."
      : match?.rule.explanation ?? "This might land harder than you mean it to.",
    suggestion: "",
    alternatives: [],
    edits: [],
    emoji_notes: emojiNotesFor(text).filter(e => e.lean !== "friendly").slice(0, 3).map(({ emoji, reading }) => ({ emoji, reading })),
  }
}

/** How a received message probably reads, from the same rules. Low confidence: words only. */
export function rulesIncoming(text: string): IncomingAnalysis {
  const match = matchRules(text)
  if (!match) {
    const laughing = LAUGHTER.test(text) || findEmoji(text).some(e => e === "😂" || e === "🤣")
    return { reading: laughing ? "friendly" : "neutral", confidence: 0.5, explanation: "Nothing in the words suggests it's meant badly." }
  }
  const reading = match.rule.tone === "red" ? "angry" : match.rule.category === "sarcasm" ? "sarcastic" : "upset"
  return { reading, confidence: 0.5, explanation: `It ${reading === "angry" ? "might be meant angrily" : `might be ${reading}`}: ${match.rule.label.toLowerCase()}.` }
}

/**
 * The rules as a backend, for the eval (and later, phones and offline use).
 * Not offered in Settings yet: whether it's good enough is what 15.1 measures.
 */
export function rulesBackend() {
  const ready: BackendStatus = { state: "ready", model: null }
  return {
    id: "rules" as const,
    local: true,
    status: async () => ready,
    isCold: async () => false,
    warm: async () => {},
    judge: async (text: string, context: ChatContext | null, _recent: ChatMessage[], opts: JudgeOptions = {}) =>
      rulesVerdict(text, context, opts.sensitivity),
    advise: async (text: string, verdict: ToneVerdict, _context: ChatContext | null, _style: SuggestionStyle, _recent: ChatMessage[], _opts?: CallOptions) =>
      rulesAdvice(text, verdict),
    readIncoming: async (text: string, _opts?: CallOptions) => rulesIncoming(text),
  }
}
