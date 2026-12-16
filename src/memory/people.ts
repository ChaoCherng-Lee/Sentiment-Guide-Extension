// =============================================================================
// A short memory per person (Plan 14.2). Replaces the context questions: the
// extension remembers the last few days of each chat and works out how the
// two of you talk (profile.ts) instead of asking.
//
// Only with Chat context on, only for chats (never "other websites", so never
// sensitive sites), never in incognito, never while paused. The messages are
// the ones a check already reads (chat-context.ts): scrubbed of the contact's
// name, emails and phone numbers, cut to 200 characters. Kept encrypted on
// this computer (vault.ts): messages for 3 days, the profile (no message
// text) until the chat hasn't been used for 30 days. Never uploaded.
//
// This file is the pure part: records, merging and expiry. vault.ts stores.
// =============================================================================

import type { ChatMessage, Platform } from "../analysis/types"
import type { Profile } from "./profile"

export const MESSAGE_TTL_MS = 3 * 24 * 60 * 60 * 1000
export const PERSON_TTL_MS  = 30 * 24 * 60 * 60 * 1000
export const MAX_MESSAGES   = 200
export const MAX_PEOPLE     = 100

export interface RememberedMessage extends ChatMessage {
  /** When the extension first saw it (ms since epoch); the chat's own time isn't readable */
  at: number
}

export interface PersonRecord {
  /** The chat's title, as the label in Settings → People. Never sent anywhere. */
  name: string
  platform: Platform
  messages: RememberedMessage[]
  profile: Profile | null
  /** Last time a check ran in this chat */
  lastSeen: number
}

const same = (a: ChatMessage, b: ChatMessage) => a.from === b.from && a.text === b.text

/**
 * Add the messages a check just read to what's remembered, without repeats.
 * The page shows the last few messages each time, so the new batch usually
 * starts with messages already stored: find the longest overlap between the
 * end of what's stored and the start of the batch, and add only the rest.
 */
export function mergeMessages(stored: RememberedMessage[], batch: ChatMessage[], now: number): RememberedMessage[] {
  let overlap = 0
  for (let k = Math.min(stored.length, batch.length); k > 0; k--) {
    const tail = stored.slice(-k)
    if (tail.every((m, i) => same(m, batch[i]))) { overlap = k; break }
  }
  // The whole batch is somewhere in the last few stored messages already (e.g.
  // the user scrolled up): nothing new
  if (!overlap && batch.length && containsRun(stored.slice(-batch.length * 2), batch)) return stored
  const added = batch.slice(overlap).map(m => ({ from: m.from, text: m.text, at: now }))
  return added.length ? [...stored, ...added].slice(-MAX_MESSAGES) : stored
}

function containsRun(haystack: ChatMessage[], run: ChatMessage[]): boolean {
  for (let i = 0; i + run.length <= haystack.length; i++) {
    if (run.every((m, j) => same(m, haystack[i + j]))) return true
  }
  return false
}

/** Drop messages older than 3 days. */
export function expireMessages(record: PersonRecord, now: number): PersonRecord {
  const messages = record.messages.filter(m => now - m.at < MESSAGE_TTL_MS)
  return messages.length === record.messages.length ? record : { ...record, messages }
}

/** A chat not used for 30 days is forgotten entirely. */
export function isStale(record: PersonRecord, now: number): boolean {
  return now - record.lastSeen >= PERSON_TTL_MS
}

/** What the page sends with a check, for the memory: who, and the messages it just read (scrubbed). */
export interface PersonBatch {
  name: string
  platform: Platform
  messages: ChatMessage[]
}

/** Record a check in this chat: new messages in, old ones out. */
export function remember(
  record: PersonRecord | null,
  person: { name: string; platform: Platform },
  batch: ChatMessage[],
  now: number,
): PersonRecord {
  const base: PersonRecord = record ?? { name: person.name, platform: person.platform, messages: [], profile: null, lastSeen: now }
  return expireMessages({
    ...base,
    // A renamed chat keeps its memory under the new label
    name: person.name || base.name,
    platform: person.platform,
    messages: mergeMessages(base.messages, batch, now),
    lastSeen: now,
  }, now)
}

/** What Settings → People shows: no message text. */
export interface PersonSummary {
  id: string
  name: string
  platform: Platform
  messages: number
  lastSeen: number
  profile: Profile | null
}

export function summarize(id: string, r: PersonRecord): PersonSummary {
  return { id, name: r.name, platform: r.platform, messages: r.messages.length, lastSeen: r.lastSeen, profile: r.profile }
}

/** One person's memory as Markdown, for Export in Settings → People. */
export function toMarkdown(r: PersonRecord, describe: (p: Profile) => string[]): string {
  const when = (t: number) => new Date(t).toLocaleString()
  const lines = [
    `# ${r.name || "Chat"} (${r.platform})`,
    "",
    `Last used: ${when(r.lastSeen)}. Messages are kept for 3 days; names, emails and phone numbers were taken out before saving.`,
    "",
    "## How you talk",
    "",
    ...(r.profile ? describe(r.profile).map(l => `- ${l}`) : ["- Not worked out yet."]),
    "",
    "## Messages",
    "",
    ...(r.messages.length
      ? r.messages.map(m => `- **${m.from === "me" ? "You" : "Them"}** (${when(m.at)}): ${m.text.replace(/\n/g, " ")}`)
      : ["- None kept right now."]),
    "",
  ]
  return lines.join("\n")
}
