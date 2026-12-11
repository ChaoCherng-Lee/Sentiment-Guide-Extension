// =============================================================================
// The companion (companion/ in this repo): a small program on this computer
// that moves a Reachy Mini robot when a message is flagged, and, if the
// person turns the camera on there, says whether they look tense.
//
// Both are opt-in (Settings → General → Companion robot), off by default.
// What goes to the companion: only what happened ("flag-red", "accepted"…),
// never text, sites or chats. What comes back: "calm" / "tense" / "unknown".
// That state is a hint for how proactive the card is (a yellow flag opens
// the card when the writer looks tense); it never goes to any AI and never
// changes a verdict.
// =============================================================================

export const COMPANION_URL = "http://127.0.0.1:8765"
/** Asked for when the person turns the companion on (optional host permission) */
export const COMPANION_ORIGINS = ["http://127.0.0.1:8765/*"]
/** A web page can't send this header here without a preflight, which the companion refuses */
const HEADERS = { "X-Sentiment-Guide": "1" }

export const COMPANION_EVENTS = ["flag-yellow", "flag-red", "accepted", "fine", "sent-anyway"] as const
export type CompanionEvent = (typeof COMPANION_EVENTS)[number]

export interface WriterState {
  state: "calm" | "tense" | "unknown"
  confidence: number
  calibrated: boolean
  camera: boolean
}

export interface CompanionHealth {
  robot: string
  camera: boolean
}

/** Below this, "tense" isn't trusted (the face was out of view too much) */
export const MIN_TENSE_CONFIDENCE = 0.6

type Fetch = typeof fetch

async function call<T>(path: string, init: RequestInit, timeoutMs: number, fetchImpl: Fetch): Promise<T | null> {
  try {
    const res = await fetchImpl(COMPANION_URL + path, {
      ...init,
      headers: { ...HEADERS, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.timeout(timeoutMs),
    })
    return res.ok ? (await res.json()) as T : null
  } catch (_) {
    // Not running, or slow: the extension works the same without it
    return null
  }
}

/** Tell the robot what happened. Fire and forget. */
export async function sendCompanionEvent(kind: CompanionEvent, fetchImpl: Fetch = fetch): Promise<void> {
  await call("/event", { method: "POST", body: JSON.stringify({ kind }) }, 500, fetchImpl)
}

/** How the writer looks right now, or null when the companion isn't there. Quick: a check never waits long for it. */
export function readWriterState(fetchImpl: Fetch = fetch): Promise<WriterState | null> {
  return call<WriterState>("/state", { method: "GET" }, 300, fetchImpl)
}

export async function companionHealth(fetchImpl: Fetch = fetch): Promise<CompanionHealth | null> {
  const h = await call<CompanionHealth & { ok: boolean }>("/health", { method: "GET" }, 1000, fetchImpl)
  return h?.ok ? { robot: h.robot, camera: h.camera } : null
}

export function looksTense(s: WriterState | null): boolean {
  return s?.state === "tense" && s.confidence >= MIN_TENSE_CONFIDENCE
}
