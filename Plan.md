# Sentiment Guide — Development Plan, round 2 (consumer launch)

_Last updated: 2026-11-29 · Spec: [Spec.md](Spec.md) · Round 1 (Phases 0–6, done) is in [CHANGES.md](CHANGES.md); its plan is commit `655f4f0`_

Round 1 built the features. Round 2 makes it something a person would
install and keep: it works in a minute, it's rarely wrong, it catches you
**at the moment you send**, and it can ship to the Chrome Web Store.

Same rules as round 1:

- **One commit per step.** Phases continue from 6, so CHANGES.md keeps one
  numbering.
- **CHANGES.md** is updated in each step (original vs new).
- Each step leaves type-check, unit, db and e2e tests green.

| Phase | Theme | Steps |
|---|---|---|
| 7 | Measure first | 7.1 Labelled test set · 7.2 `npm run eval` · 7.3 "It's fine" with reasons |
| 8 | AI that just works | 8.1 Backend interface · 8.2 Chrome built-in AI · 8.3 Private cloud check · 8.4 Setup picks for you |
| 9 | Fewer wrong flags | 9.1 Sensitivity · 9.2 Language check · 9.3 Prompt tuned to targets · 9.4 Learns from "It's fine" |
| 10 | The moment of sending | 10.1 Pause red sends on chat sites · 10.2 Rewrites in your voice · 10.3 Verified sites |
| 11 | Consumer edition | 11.1 Consumer/Family builds · 11.2 Sensitive fields · 11.3 Privacy tab · 11.4 Accessibility · 11.5 Performance budget |
| 12 | Ship | 12.1 CI · 12.2 Opt-in diagnostics + adapter health · 12.3 Remote selectors · 12.4 Store listing and policy · 12.5 Beta |

**Decision change:** round 1 said "stay on Ollama". Round 2 reverses that.
Ollama becomes the advanced, fully-private option. Most people will never
install it, and your own computer is below what Gemini Nano needs, so a
cloud option is required too. The model call already lives in one module
(`src/analysis/ollama.ts`), as round 1 planned, so this is mostly additive.

---

## Phase 7 — Measure first

Everything after this changes prompts or models. Without a score, we'd be
guessing whether each change helped.

Round 1 already has `eval/messages.jsonl` (210 messages, labels `green` /
`yellow` / `red`) and `npm run eval` (`eval/run.ts`, Ollama only). Phase 7
grows both to what the Spec needs.

### 7.1 Labelled test set
- `eval/messages.jsonl` grows to at least 400 short messages. New
  categories (Spec NFR-1): `passive_aggressive`, `blunt_fine`, `profanity`,
  `non_english`. Banter, sarcasm, slang and tense are topped up, so each
  Spec category has at least 30.
- Written by hand and checked by a second person where possible. **No real
  people's messages.**
- *Done when:* a unit test validates every line (fields, labels, unique ids)
  and the category minimums.

### 7.2 `npm run eval` reports the Spec targets
- Adds the Spec numbers: **false red on fine**, **any flag on fine**,
  **hurtful caught**, and p50/p95 latency, each checked against its target
  (✓/✗).
- `--compare` shows the difference from the previous saved run.
- First run on the bigger set: the current prompt on `gemma3:4b`. That's
  the baseline.
- *Done when:* the baseline numbers are in CHANGES.md.

### 7.3 "It's fine" with reasons
- The card's Dismiss becomes **It's fine**, with an optional reason chip
  (joke or banter / they know me / it's accurate / other).
- Stored locally as a count by reason; counted in the weekly tally.
- *Done when:* e2e covers dismissing with and without a reason.

## Phase 8 — AI that just works

### 8.1 Backend interface
- `src/analysis/backend.ts`: `interface ToneBackend { id; available(): Promise<Status>; verdict(); advice(); }`.
- `ollama.ts` becomes one implementation. The queue and engine depend only
  on the interface.
- A setting `backend: "auto" | "builtin" | "cloud" | "ollama"`.
- *Done when:* there's no behaviour change and all tests pass with Ollama
  behind the interface.

### 8.2 Chrome built-in AI
- Backend using the Prompt API (`LanguageModel`) with JSON-schema output.
- Reports availability: ready / downloadable (with download progress) /
  unsupported (with why: GPU, RAM, disk).
- Fake `LanguageModel` in e2e. Eval run where the hardware allows.
- *Done when:* the eval meets the Spec NFR-1 targets, or the backend isn't
  offered by default (note the result in CHANGES.md).

### 8.3 Private cloud check
- A Supabase Edge Function `tone-check` (we already use Supabase):
  - takes `{ text, context?, sensitivity, style }` and calls a hosted fast
    model with the API key held server-side;
  - requires an anonymous install token (created on first use), with a
    per-install rate limit;
  - logs only status and timing, never bodies;
  - uses the provider's zero-retention setting where offered.
- Extension `cloud` backend calls it. Timeouts and retries match Spec NFR-2.
- Pick the model with `npm run eval` across 2–3 candidates (Spec open
  question 1). Record the cost per 1,000 checks.
- *Done when:* the eval meets targets, p95 ≤ 1.5 s from the extension, and
  the unit tests cover token, rate limit and "body never logged".

### 8.4 Setup picks for you
- Setup asks "Where should checks happen?" with **Recommended** (built-in if
  ready, else cloud) or **Fully private** (Ollama, the existing guided
  install).
- Adds a "try it" box with a sample harsh message (Spec FR-8.2).
- The Settings → The AI tab shows the current backend and lets the user
  switch. No silent fallback to the cloud (Spec FR-4.6).
- *Done when:* the e2e setup test reaches a first flag in under 60 s with the
  fake cloud backend.

## Phase 9 — Fewer wrong flags

### 9.1 Sensitivity
- Gentle / Balanced / Strict under Settings → General. Each maps to
  verdict thresholds (and prompt wording where needed).
- *Done when:* the eval reports all three, and Balanced meets the targets.

### 9.2 Language check
- Detect the message language (Chrome's `LanguageDetector` where available,
  otherwise a small offline detector).
- Languages a backend isn't eval-approved for get the badge "Not checked:
  language" instead of a guess.
- *Done when:* the non-English eval category shows no false reds.

### 9.3 Prompt tuned to targets
- Add few-shot examples for banter, profanity-as-emphasis, emoji-softened
  teasing and sarcasm. Tighten "red" to "likely to hurt the reader".
- Iterate with `npm run eval --compare` until Balanced meets Spec NFR-1 on
  the recommended backends.
- *Done when:* the targets are met and the before/after table is in
  CHANGES.md.

### 9.4 Learns from "It's fine"
- Keep the last 50 "It's fine" messages per site and per chat **on this
  computer**, as short anonymised snippets.
- Pass the 3 most similar as "this user considers these fine" examples, and
  raise the threshold for that chat.
- Covered by "delete everything" (11.3).
- *Done when:* the unit tests cover similarity and the cap, and e2e shows a
  dismissed kind of message no longer flags in that chat.

## Phase 10 — The moment of sending

### 10.1 Pause red sends on chat sites
- Implement `guardSend`/`sendNow` (today Gmail only) for WhatsApp, Instagram
  and the generic adapter (Enter or form submit).
- Only **red** pauses. Wait at most 500 ms for a check still in flight, then
  let it through. **Send anyway** is always one click or `Ctrl+Enter`.
- Setting: "Pause before sending hurtful messages" (on by default).
- *Done when:* e2e covers red pause, send anyway, yellow not paused, slow
  check let through, and setting off.

### 10.2 Rewrites in your voice
- Advice returns 2–3 rewrites that keep the user's language, length (±30%),
  emoji and slang. Shown as choices on the card; Tab takes the first.
- Casual/Formal/Direct remain as a "make it more…" control.
- Add an eval check: rewrite length and language match the original.
- *Done when:* e2e covers picking the second rewrite, and the eval reports
  the voice checks.

### 10.3 Verified sites
- Fixture pages and e2e for Discord, Messenger and Telegram Web (P0), then
  X, Reddit, LinkedIn and Slack.
- Fix generic-adapter gaps found (send detection, nested editors). Add a
  small site adapter only where the generic one can't cope.
- *Done when:* each listed site has a passing fixture test.

## Phase 11 — Consumer edition

### 11.1 Consumer and Family builds
- `BUILD_EDITION=consumer|family`. Consumer leaves out pairing, sharing, the
  upload queue and Supabase event code. Settings shows a Privacy tab instead
  of Parent sharing.
- CI builds and tests both.
- *Done when:* the consumer bundle has no pairing or sharing code (checked by
  a test) and the family e2e tests still pass.

### 11.2 Sensitive fields
- The generic and site adapters skip password, `autocomplete="cc-*"`,
  `one-time-code`, address and similar fields, and anything inside a form
  with a password input.
- A built-in "off by default" list of banking, health and government sites
  (user can override).
- *Done when:* the fixture has each kind of field and e2e shows no badge on
  any of them.

### 11.3 Privacy tab
- Says what is sent where for the current backend. A **Delete everything on
  this computer** button. The diagnostics switch (12.2). A link to the
  policy.
- *Done when:* e2e covers delete-everything, which clears settings, tally
  and learned examples.

### 11.4 Accessibility
- Keyboard-only path through badge → card → rewrites → send anyway. Visible
  focus. ARIA labels. A polite live announcement for red. Contrast checked in
  both themes.
- Add `@axe-core/playwright` checks to the card, popup, setup and Settings
  tests.
- *Done when:* axe reports no serious violations, and a keyboard-only e2e
  passes.

### 11.5 Performance budget
- An e2e that types 300 characters into a fixture and measures the input
  handler time and memory added per tab.
- *Done when:* the Spec NFR-2 and NFR-3 budgets are enforced by the test.

## Phase 12 — Ship

### 12.1 CI
- GitHub Actions: type-check, unit, db, e2e (fake model) on every push.
  `npm run eval` on changes to prompts or backends (cloud backend via a
  repository secret).
- Needs the branch pushed to GitHub (it is local-only today).

### 12.2 Opt-in diagnostics and adapter health
- Off by default. Anonymous counts and error reports with no text and no
  site names (Spec NFR-6), sent to a Supabase table.
- Adapter health: a site adapter that can't find its compose box falls back
  to the generic adapter and reports it.

### 12.3 Remote selectors
- A signed JSON file of site selectors, fetched daily, with a built-in
  fallback. Data only, no code.

### 12.4 Store listing and policy
- Privacy policy page, store description, screenshots, a justification for
  the "all websites" permission, and a "What's new" panel in Settings.
- Choose the name (Spec open question 3) before this step.

### 12.5 Beta
- 10–20 people for 3 weeks, unlisted store item, diagnostics on by consent.
- Check the Spec §8 metrics, measure cloud cost per user (Spec NFR-11),
  decide pricing (Spec open question 2) and whether to keep incoming
  analysis (open question 4).
- Then public launch.

## Phase 14 — Remembers each person (replaces the context form)

The five-question form ("Who is this person to you?" …) goes. Instead the
extension keeps a short memory per person and works out the same answers
itself. Decided 2026-11-29: keep **3 days of messages plus a profile**, and
remove the form **completely** (no "Not right?" correction).

### 14.1 Change the privacy promise first
- Today the Spec says message text is never stored (principle 5, NFR-4), and
  the privacy policy, store listing and setup say the same. Saving other
  people's messages for 3 days breaks that, so rewrite those first: what is
  kept, for how long, where, and that it never leaves the computer.
- *Done when:* Spec, privacy policy, store listing and setup copy agree with
  the rest of this phase.

### 14.2 The per-person store
- New `src/memory/people.ts`, one JSON record per chat in
  `chrome.storage.local`, keyed by the hashed chat id (not the name, which
  can be shared or changed):
  `{ name, platform, messages: [{ from, text, at }], profile, lastSeen }`.
- JSON, not Markdown: the extension is what reads it. A Markdown export is
  in 14.5.
- Saved only while **Chat context** is on, not paused, not on a sensitive
  site, not in incognito. Emails and phone numbers are scrubbed from the
  text; the name is kept only as the record's label.
- Messages older than **3 days** are dropped when the chat is opened and by
  a daily `chrome.alarms` clean-up; at most 200 per person. The profile has
  no message text and stays until the chat hasn't been opened for 30 days.
- Stored messages are never sent to the cloud check (same rule as today).
- Encrypt records with a WebCrypto AES-GCM key that can't be exported. It
  keeps the files unreadable at a glance; it doesn't stop someone who has
  the whole Chrome profile, and the privacy page should say so.
- *Done when:* unit tests cover saving, the 3-day and 30-day expiry, the
  cap, scrubbing and "not saved when off / paused / sensitive".

### 14.3 The profile, worked out in code
- New `src/memory/profile.ts` fills the same `ChatContext` fields the
  prompts use today, so prompts and eval keep working:
  - **style** (`q2`): laughter, emoji, slang and swearing rates, greeting
    formality ("Dear", "Hi Mr…"), message length;
  - **tone tags** (`q3` me, `q4` them): from `TONE_TAGS`, per side;
  - **mood** (`q5`): worked out at each check from the last ~10 messages
    (shouting, insults, "you always/never", red incoming readings).
- **Relationship** (`q1`) can't be read reliably from messages, so it's
  dropped from the prompt (only "formal" survives, through style).
- Code, not the AI: same messages, same profile, every time.
- *Done when:* unit tests for each signal, and `eval:quick` with profiles
  worked out from the eval's chat lines is no worse than with the old form
  answers.
- *Result (2026-11-29):* on the 20 cases with chat lines, the profile does
  as well as the old answers (and tells more context pairs apart). But with
  **nothing known** — Chat context off (the default) or a new chat — the 104
  context-sensitive messages get 55% of fine ones flagged instead of 26%,
  and friendly teasing is always flagged.
- *Decided (2026-12-05):* Chat context is **on by default for new installs**,
  as a ticked box on the setup page that says what it keeps. It stays on this
  computer, and the memory is what makes checks fair. Installs updated from
  before keep what they had (off, unless they turned it on) and still get the
  card's one-time offer. A brand-new chat still starts with nothing known
  until it has a few messages.

### 14.4 Remove the form
- Delete `src/ui/context-form.ts` and its trigger in the engine. Keep the
  answer labels in `context-questions.ts` for the prompt.
- On upgrade, drop the old saved form answers from `chat_*` records.
- *Done when:* no form appears in e2e on a new chat, and old answers are
  gone after the upgrade.

### 14.5 People in Settings
- A **People** list: name, site, messages kept, last seen, with
  **Delete** per person and **Delete all**. "Delete everything" (11.3)
  covers it too.
- **Export** downloads one person's record as Markdown, for reading.
- *Done when:* e2e covers the list, deleting one person, and export.

## Phase 15 — Android (separate app)

The target is the **native WhatsApp and Gmail apps** (then Instagram and
the rest). Neither app lets other apps into it, and Chrome extensions don't
run on phones. Two ways in, cheapest first:

1. **"Check tone" in the text menu** (15.2): Android lets an app add itself
   to the menu that appears when you select text (Copy · Paste · …). Works
   in native apps with the user's own keyboard, needs no special
   permission, but the user has to tap it.
2. **A custom keyboard** (15.5): checks automatically as you type, but only
   worth building if people use 15.2.

Neither sees the chat or who it's to; 15.6 covers the ways to get some of
that.

### 15.1 Measure the no-AI options first (on the desktop)
- Add a **rules-only** backend to the extension: the self-harm rule, tone
  tags, banter rule, emoji list, insult and swearing lists, shouting,
  "you always/never". Run `eval:quick` on it.
- This says how good a phone check can be with no AI at all, and doubles as
  an offline fallback on the desktop.
- *Done when:* the eval reports rules-only catches and wrong flags beside
  the AI backends.
- *Result (2026-11-29, all 400):* rules catch **30%** of hurtful messages
  (AI 91%) but flag only **3.9%** of fine ones (AI 22.5%). On a phone with
  no AI, rules alone catch the worst insults and threats and little else;
  with an AI they're a quiet first layer (instant, almost never wrong).

### 15.2 "Check tone" in the text menu
- A small Kotlin app with an activity for `Intent.ACTION_PROCESS_TEXT`:
  select your draft in WhatsApp or Gmail → **Check tone** → a sheet shows
  the colour, the reason and the rewrites → tap one to **replace** the
  selected text (the result goes back as `EXTRA_PROCESS_TEXT`; read-only
  selections get **Copy** instead).
- Gmail's style default (formal) comes from the calling app, as on the
  desktop.
- Check first, on a real phone, that WhatsApp's and Gmail's compose boxes
  show the menu entry and accept the replacement.
- Count, on the phone only, how often it's used and how often a rewrite is
  taken: that decides 15.5.
- *Done when:* on a test phone, selecting a draft in native WhatsApp and
  Gmail shows the check and replaces the text with a chosen rewrite.
- *Found (2026-12-11, Android 15 emulator):* an app's text menu lists only
  the apps it has declared it wants to see (Android 11's package
  visibility). Check tone shows in Chrome and works end to end, but not in
  Gmail, Google Messages, Contacts or Docs, which declare nothing for text
  actions.
- *On a real phone (2026-12-16, an older phone with no Gemini Nano):* it
  works in **native WhatsApp**, once switched on in the text menu's
  **Manage apps** (it was listed there but off). It found and flagged the
  message, with the rules only. Gmail on a phone is still untried. So the
  text menu reaches WhatsApp after a one-time setup step, and the keyboard
  (15.5) is the upgrade: checks as you type, and chat context (15.6).

### 15.3 Checking on the phone, best first
1. **Rules** (15.1): instant, offline, every phone.
2. **Gemini Nano** through ML Kit's Prompt API on phones that have it
   (Pixel 10, Galaxy S26 and some others): on-device, no download for us.
3. **Our own small model** (Gemma through LiteRT-LM) for other recent
   phones: on-device, but a large download.
4. **Cloud check**, only if the user turns it on.
- Rules alone can flag but can't write rewrites: without an AI the sheet
  shows the reason only.
- The rules must give the same answers as the extension's: share them as
  test cases both projects run.
- *Done when:* each tier is measured on the eval set on at least one phone.
- *Status (2026-12-11):* 1 and 2 are built. Gemini Nano runs the
  extension's prompts (generated into the app, with a test that both build
  the same messages) and falls back to the rules. 3 and 4 aren't: both need
  a download or a connection, and the default build has no internet access.
  Nano is untested on a real phone (the emulator has no AICore) and not
  measured on the eval set.

### 15.4 Private by build
- The default build has **no internet permission** at all (rules +
  on-device AI); the cloud check is a separate opt-in.
- Anything stored (settings, "It's fine" examples) is encrypted with
  Android Keystore.
- *Done when:* the manifest check shows no INTERNET permission in the
  default build.
- *Status:* done. ML Kit asks for INTERNET and ACCESS_NETWORK_STATE; the
  manifest removes both and the build fails if the final manifest has
  either. Nothing is stored yet besides the usage counts, so nothing is
  encrypted.

### 15.5 The keyboard (only if 15.2 is used)
- Build on an open-source keyboard (Android's own AOSP keyboard) rather
  than from scratch: people won't switch from Gboard to a keyboard without
  good autocorrect, swipe and emoji.
- Adds the automatic check: a coloured dot and a card above the keys, and
  **Send anyway** is always one tap.
- Never checks password, number or email-address fields (a Gmail body is
  checked; the To: field isn't).
- *Done when:* types in native WhatsApp and Gmail on a test phone, with the
  dot following the 15.3 check.

### 15.6 Knowing who you're writing to (later, opt-in)
Neither the text menu nor the keyboard gives Phase 14's memory anything to
work with. Two ways to get part of it, both switched on by the user in
Android settings:
- **Notification access** (`NotificationListenerService`): sees incoming
  WhatsApp and Gmail notifications, i.e. the sender's name and their
  message. Enough for "their" side of a per-person memory and the mood, but
  only for messages that arrive as a notification (not while the chat is
  open on screen), and it can't tell which chat you're typing in.
- **Accessibility service**: reads the open screen, so it knows the chat
  title and the recent messages, like the desktop extension. Most complete,
  but Google Play only allows it with a declaration and review, and it reads
  everything on screen. Last resort.
- Without either, phones check only your own message, with no memory.
- *Done when:* a decision is written down, after trying notification
  access on a test phone.

---

## Before Phase 7: two weeks of using it yourself

Before writing code, use the current build daily on your own chats with
Ollama, and write down:

- every wrong flag;
- every miss;
- every time it got in the way.

Those notes become the first 100 lines of the test set (7.1), with the text
rewritten so it isn't anyone's real message. They also show whether the send
pause (10.1) matters as much as we think.
