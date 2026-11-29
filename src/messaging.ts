// Typed messages between content scripts / pages and the background worker.
import { browser } from "#imports"
import type { BackendId, BackendState } from "./analysis/backend"
import type {
  ChatContext, ChatMessage, IncomingAnalysis, SuggestionStyle, ToneAdvice, ToneVerdict,
} from "./analysis/types"
import type { FineReason } from "./settings/feedback"
import type { CompanionHealth } from "./companion/client"
import type { PersonBatch, PersonSummary } from "./memory/people"

export type PairResult = "ok" | "invalid" | "too_many" | "not_configured" | "error"

export type Message =
  /** Step 1: fast verdict for every message. */
  | {
      type: "CHECK_TONE"
      text: string
      context: ChatContext | null
      /** Last few chat messages, scrubbed; [] unless chat context is on. Never logged. */
      recent: ChatMessage[]
      /** Compose box that asked — a newer request from it supersedes older ones. */
      sessionId: string
      /** The chat (hashed id) or "site:" + hostname, for what "It's fine" taught (Plan 9.4) */
      scope?: string
      /**
       * Only in a chat with Chat context on, never in incognito: who it's
       * with and the messages just read, for the per-person memory (Plan 14.2).
       * Stays on this computer.
       */
      person?: PersonBatch
    }
  /** Step 2, for yellow/red verdicts: explanation and kinder rewrite. */
  | {
      type: "GET_ADVICE"
      text: string
      verdict: ToneVerdict
      context: ChatContext | null
      recent: ChatMessage[]
      style: SuggestionStyle
      eventId: string
      /** Site the message was written on — the only thing about it a parent may see */
      platform: "whatsapp" | "instagram" | "gmail" | "web"
      sessionId: string
      /** The setup page's "try it" box: not counted in the week, never shared */
      trial?: boolean
    }
  /** Opt-in: how a received message probably reads. Low priority; never logged. */
  | { type: "READ_INCOMING"; text: string; key: string }
  | { type: "UPDATE_ACCEPTANCE"; eventId: string; accepted: boolean }
  /** "It's fine" on a flagged message, with the reason if one was picked. Kept on this computer. */
  | {
      type: "FINE_FEEDBACK"; eventId: string; tone: "yellow" | "red"; reason: FineReason | null
      /** The message, scrubbed in the page, and where it was written: kept on this computer to learn from (Plan 9.4) */
      snippet?: string; scope?: string
    }
  /** Link this browser to a parent with their 6-digit pairing code. */
  | { type: "PAIR"; code: string }
  /** Whether sharing with a parent is set up in this build, and paired. */
  | { type: "SHARING_STATUS" }
  /** Delete this child's shared data on the server and unlink from the parent. */
  | { type: "UNLINK_AND_DELETE" }
  /** Whether the AI is ready: the chosen backend's, or another one's (setup and Settings compare them). */
  | { type: "AI_STATUS"; backend?: BackendId }
  /** A supported site opened — load the model so the first check is fast. */
  | { type: "WARM_UP" }
  /** From a page: a site adapter found no message box (Plan 12.2). Counted only with diagnostics on. */
  | { type: "ADAPTER_BROKEN"; adapter: string }
  /** Settings → Privacy: delete everything Sentiment Guide keeps on this computer (Plan 11.3). */
  | { type: "DELETE_EVERYTHING" }
  /** Settings → People (Plan 14.5): who's remembered, without message text */
  | { type: "PEOPLE_LIST" }
  /** Forget one chat, or every chat */
  | { type: "PEOPLE_DELETE"; id: string | "all" }
  /** One chat's memory as Markdown, for Export */
  | { type: "PEOPLE_EXPORT"; id: string }
  /** Open an extension page from a content script (they can't open tabs themselves). */
  | { type: "OPEN_PAGE"; page: "setup" | "settings" | "people" }
  /** "Send anyway" on a held message, for the companion robot (opt-in). No text. */
  | { type: "COMPANION_EVENT"; kind: "sent-anyway" }
  /** Settings asks whether the companion program is running. */
  | { type: "COMPANION_STATUS" }

/**
 * Why a check produced no result. "cancelled" means a newer check replaced
 * it; "paused" means the extension is off or paused; "limit" means the
 * cloud check's hourly limit was reached; "language" means the message is
 * in a language the AI in use isn't tested on, so it wasn't checked.
 */
export type CheckFailure = "offline" | "no-model" | "timeout" | "limit" | "cancelled" | "paused" | "error" | "language"

export type ModelResponse<T> =
  | ({ ok: true } & T)
  | { ok: false; reason: CheckFailure; /** With "language": ISO 639-1 code, or "unknown" */ language?: string }

export interface AIStatus {
  /** Where checks run */
  backend: BackendId
  /** ready = loaded; idle = installed but not in memory yet (first check is slow); see BackendState */
  state: BackendState
  model: string | null
  detail?: string
}

/**
 * What the badge should say when the AI can't check yet, or null when it can:
 * "offline" (can't be reached, or not possible here) or "no-model" (the
 * model needs installing or downloading). Both open the setup page.
 */
export function setupNeeded(state: BackendState): "offline" | "no-model" | null {
  switch (state) {
    case "ready":
    case "idle":        return null
    case "offline":
    case "unsupported": return "offline"
    default:            return "no-model"
  }
}

export interface Responses {
  /** writerTense: the companion's camera says the writer looks tense (opt-in), so a yellow flag opens its card */
  /** `context`: what the verdict was given with, the chat's profile when one is remembered (Plan 14.3); advice must use the same */
  CHECK_TONE: ModelResponse<{ verdict: ToneVerdict; writerTense?: boolean; context?: ChatContext | null }>
  GET_ADVICE: ModelResponse<{ advice: ToneAdvice }>
  READ_INCOMING: ModelResponse<{ analysis: IncomingAnalysis }>
  UPDATE_ACCEPTANCE: void
  FINE_FEEDBACK: void
  PAIR: PairResult
  SHARING_STATUS: { configured: boolean; paired: boolean }
  UNLINK_AND_DELETE: boolean
  AI_STATUS: AIStatus
  WARM_UP: void
  ADAPTER_BROKEN: void
  OPEN_PAGE: void
  DELETE_EVERYTHING: boolean
  PEOPLE_LIST: (PersonSummary & { about: string[] })[]
  PEOPLE_DELETE: boolean
  PEOPLE_EXPORT: { name: string; markdown: string } | null
  COMPANION_EVENT: void
  COMPANION_STATUS: CompanionHealth | null
}

export type MessageOf<T extends Message["type"]> = Extract<Message, { type: T }>

/**
 * Send a message to the background worker. Resolves undefined instead of
 * throwing when the extension context is gone (e.g. after an update).
 */
export async function sendMessage<M extends Message>(msg: M): Promise<Responses[M["type"]] | undefined> {
  try {
    if (!browser?.runtime?.id) return undefined
    return await browser.runtime.sendMessage(msg)
  } catch (err) {
    console.log("Sentiment Guide: sendMessage failed —", (err as Error).message)
    return undefined
  }
}
