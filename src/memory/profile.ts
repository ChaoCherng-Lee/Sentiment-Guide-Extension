// How two people usually talk, worked out from the remembered chat (Plan 14.3).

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
