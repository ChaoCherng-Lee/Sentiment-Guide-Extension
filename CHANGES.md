# What's new vs. what was already there

Tracks the work in `Plan.md` against the original extension (commit
`cf17446`, "initial commit"). Updated with every step.

## Already in the original extension

- **WhatsApp Web only.** Checks outgoing messages only, when a sentence ends
  or after a 1.2 s pause.
- **Local AI with Ollama.** It found an installed model automatically and
  rated each message green / yellow / red. It returned a label, an
  explanation, a whole-message rewrite, the flagged phrase, a confidence
  score and whether tone tags (/j, /s …) were used.
- **Highlight** under the flagged phrase.
- **Suggestion popup** above the phrase:
  - "fairly confident" / "borderline" note
  - **Accept (Tab)** replaced the whole message, falling back to the
    clipboard
  - **Dismiss** stopped flagging that exact text
- **Quick context form** per chat: relationship, how you talk, tone tags (you
  and them), current mood. Answers were kept for 7 days and could be changed
  with **Edit context**. Calibration rules in the prompt used the answers.
- **Toolbar popup** showing whether Ollama was reachable.
- **Onboarding page** on install.
- **Optional Supabase logging** with an anonymous child ID: flagged events,
  context answers, whether a suggestion was accepted. Off until keys are set.
  The database rules are not safe yet; Phase 5 fixes them.

Not there, although the original README said it was: **incoming-message
analysis.** The original code ignored incoming messages ("outgoing messages
only — no incoming message analysis"). It was built in step 3.1 (opt-in).

## New

### Phase 0: Foundation (no new features for users, but it works better)

| Step | Change |
|---|---|
| 0.1 | Bug fixes: stale results dropped, an old suggestion can't be inserted by Tab, no latching onto the search bar, short insults (3+ chars) checked, the popup clears when you click send, and the highlight follows scrolling |
| 0.2 | Rebuilt with WXT + TypeScript; unused permissions removed |
| 0.3 | Code split into modules; all WhatsApp selectors in one adapter, so other sites can be added later |
| 0.4 | New Ollama client: structured JSON answers, a request queue, no `OLLAMA_ORIGINS` setup needed, the model is warmed up when WhatsApp opens. **New:** a status chip above the message box (loading / AI offline / model missing / slow) |
| 0.5 | Unit tests and a 160-message evaluation set (labels need team review) |
| perf | **Faster flags:** a quick yes/no check (~3 s) runs first; the explanation and rewrite follow (~10–15 s) while the popup shows "Thinking…" |

### Phase 1: User controls

| Step | New for users |
|---|---|
| 1.1 | On/off switch, **Pause 1 hour**, **Pause until tomorrow** (7 am), **Resume now** in the toolbar popup; **Alt+Shift+G** on/off; toolbar icon shows `OFF` / `II`; **Don't check this chat** in the suggestion popup |
| 1.2 | **Suggestion style** (Casual / Formal / Direct): a default in the toolbar popup and a per-chat choice in the suggestion popup. Chats marked formal in Quick context start in Formal. The style changes only the rewrite, never what gets flagged |

### Phase 2: Better suggestions

| Step | New for users |
|---|---|
| 2.1 | **Fix just the bad words.** The popup lists up to 3 phrase swaps (`"shut up" → "give me a sec"`), each with its own **Apply** button. Applying one leaves the rest of the message, emoji and cursor where they were, then re-checks the message. The old Accept button is now **Replace all (Tab)** |
| 2.2 | **Emoji count.** Passive-aggressive emoji ("sure 🙂", "whatever 🙄") and insulting ones ("you're a 🤡") are flagged, while laughing ones ("im dead 💀", "😭😭") are left alone. The popup explains how an emoji may come across, and a suggested edit can remove or swap an emoji. A single emoji such as "🙄" is now checked; before, anything under 3 characters was skipped, and "🙄" counted as 2 |
| 2.3 | **Chat context (opt-in, off by default).** After the first flag, the popup offers once to let checks read the last 6 messages in the chat, so a joke reads differently from an argument. Turning it on re-checks the message straight away. The toolbar popup has a **Chat context** switch, and the suggestion popup says when the chat was used. Messages are cut to 200 characters, with the contact's name replaced by "Them" and emails and phone numbers removed, before they leave the page. They only go to the local model and are never stored or logged |
| tune | **Less nagging about jokes.** Messages tagged /j, /lh or /s are treated as jokes unless they're cruel even as a joke; /srs means it's meant. In chats marked "we joke and tease", teasing that comes with laughter (lol, haha, 😂, 💀) is let through. Harsh-but-mild messages are now yellow instead of red, so red means real cruelty |

### Phase 3: Incoming messages

| Step | New for users |
|---|---|
| 3.1 | **Help reading messages you receive (opt-in, off by default).** Switch on **Messages you receive** in the toolbar popup or during onboarding. A dot appears on a received message when it probably isn't plain friendly or neutral: teasing, sarcastic, upset, angry or hard to tell. Hover or focus the dot for a short explanation that always hedges ("probably", "might"), plus **Was this helpful?** 👍/👎, counted on this computer only with no message text. When a chat opens only its last 3 received messages are read, then new ones as they arrive; older messages are never analysed |

### Phase 4: More sites

| Step | New for users |
|---|---|
| 4.1 | **Instagram DMs.** A new options page (**Sites…** in the toolbar popup) switches optional sites on one by one; Chrome asks for permission to that site only when you switch it on, and switching it off removes the permission. Instagram direct messages then get the same checks, rewrites, chat context and incoming readings as WhatsApp. Search boxes and pages outside a DM thread are never checked |
| 4.2 | **Gmail.** Every open compose window is checked separately. While you write, a pause checks the paragraph you're in; pressing **Send** (or Ctrl+Enter) checks the whole email first, and a flagged email waits in the popup until you fix it or choose **Send anyway**. A failed or slow check (over 20 s) never stops an email going. **Replace all** swaps only the checked paragraph, so the greeting, other paragraphs, quoted replies and signature stay as they were. Rewrites start in Formal, the model is told it's an email, and the context form doesn't pop up (it's still under **Edit context**). With chat context on, the emails in the thread are the context; with incoming analysis on, received emails get a badge next to the sender's name. The context form no longer offers Outlook, which isn't supported |

### Phase 5: Parental dashboard

| Step | New for users |
|---|---|
| 5.1 | **Safe parent sharing (groundwork).** Sharing now needs a parent account and a pairing code: a parent signs in with email and gets a single-use 6-digit code (valid 15 minutes); the child enters it under **Sites… → Share with a parent**, which links the two. The child's extension uses an anonymous account, so no name or email is needed. The database rules let a child write only their own rows, let a parent read only the rows of children linked to them, and let nobody but the owner change or delete anything. Five wrong codes in an hour lock pairing for that hour. The Supabase keys are no longer in the source; they come from a build setting |
| 5.2 | **Consent and sharing only counts.** Before pairing, the child sees in plain language what a parent will and won't see, and must tick "I understand" before the code box unlocks. "Shared with parent: on" shows in the toolbar popup whenever it is on. Each flagged message now shares only: yellow/red, a category from a fixed list (insult, joke that could hurt, sarcasm, dismissive, harsh tone, threat, leaving someone out, other), confidence, whether the suggestion was taken, the app and the time. **Unlink and delete my data** deletes everything shared; the server deletes events older than 90 days every night. Uploads that fail (offline) wait and are retried every 15 minutes, and nothing is uploaded while the extension is paused |
| 5.3 | **Parent dashboard.** A separate web app (`dashboard/`) where a parent signs in, gets a pairing code, and sees a weekly summary for each linked child. Good news comes first ("Took 3 of 4 suggestions this week"), then: flagged messages per week (yellow and red) for 12 weeks, the share of suggestions taken per week, and flagged messages by app and by kind for the last 4 weeks. Every chart has hover details and a "Show as a table" view, and it works in light and dark mode and on a phone. A parent can stop seeing a child's summary. `?demo` shows it with made-up data. The original had no dashboard |

### Phase 6: Easier to use (after Plan.md: "make it feel like Grammarly")

| Step | New for users |
|---|---|
| 6.1 | **Faster flags.** The quick check no longer asks the model for an unused field, so a flag appears about 0.4 s sooner (2.7 s instead of 3.1 s on the test laptop), and a check starts 0.7 s after you stop typing instead of 1.2 s |
| 6.2 | **A status badge in every message box**, like Grammarly's. A small round button in the box's bottom-right corner always says what's happening: ◆ on, a spinner while checking, a green ✓ when the message sounds fine, yellow or red ! when it's flagged, and grey when paused or off for this chat. When the AI isn't running or the model is missing it turns amber, and clicking it opens setup. Clicking it otherwise opens a small menu: pause for an hour, don't check this chat, settings. It replaces the old status chip, which only appeared when something was wrong |
| 6.2 | **A quieter card.** Red flags still open the card straight away. Yellow ones only underline the words and colour the badge; the card opens when you rest the pointer on the underlined words or click the badge. The card is shorter: the reason, the phrase fixes, then the full rewrite with the style buttons next to it. "Edit context", "Don't check this chat" and Settings moved behind "⋯". × now just closes the card (the message stays flagged and can be opened again); **Dismiss** still means "leave this message alone" |
| 6.3 | **Setup without a terminal.** The welcome page is now a setup page. It finds Ollama, or links to its download and notices by itself once it's running; downloads the AI model with one button and a progress bar (a download that stops can be carried on); then asks your choices. It opens on install, and again from the amber badge or **Set up the AI** in the toolbar popup whenever the AI isn't ready. Before, the popup told you to run `ollama serve` or `ollama pull gemma3:4b` in a terminal |
| 6.4 | **Every website, not just three.** Text boxes on any website are checked too: comments, posts, forms, other chat apps. Plain text boxes (`<textarea>`, which most websites use) work as well as rich editors: the underline sits on the words and phrase fixes swap just those words. On ordinary websites the badge only shows on the box you're using, and "Don't check this …" switches off the whole site rather than a chat. The setup page asks to allow all websites (on by default; Chrome asks once). WhatsApp, Instagram and Gmail keep their own, site-aware checks. A parent's dashboard counts these as "Other websites", never which website. The card now opens below the words when they're near the top of the window |
| 6.5 | **A simpler toolbar popup and a Settings page.** The ◆ popup keeps to the quick things: on/off and pause, a switch for the site you're on, whether the AI is ready (with **Set up** when it isn't), and your week. Everything else moved to **Settings**, which has four tabs: General (suggestion style, chat context, messages you receive), Sites (all websites, Instagram, Gmail, and the sites you switched off, each with **Turn back on**), Parent sharing, and The AI. Before, the popup held every option and the options page only had sites and sharing |
| 6.6 | **Your week.** The popup cheers you on: "This week: you took 6 suggestions 🎉", or how many messages were flagged. The tally starts again each Monday, stays on this computer, and isn't shared with a parent. Picking another rewrite style for the same message no longer counts (or shares) it twice |

### Phase 7: Measure first (after round 2 of Plan.md, for a consumer launch)

| Step | New for users |
|---|---|
| 7.1 | **A bigger test set (no change in the extension).** `eval/messages.jsonl` grew from 210 to 400 labelled messages. New kinds: passive-aggressive ("per my last message…"), blunt but fine ("no, I can't make it tonight"), swearing for emphasis vs at someone ("this traffic is fucking insane" vs "fuck you"), and 30 messages in other languages. Banter, sarcasm, slang and tense chats were topped up to 30 each, with more grown-up situations (partners, flatmates, work). A unit test checks every line. The labels are a judgement call and need a second person's review |
| 7.2 | **The eval checks the Spec targets (no change in the extension).** `npm run eval` now ends with the Spec numbers, each marked ✓ or ✗ against its target: false red on fine messages (≤ 2%), any flag on fine messages (≤ 8%), hurtful messages caught (≥ 90%), and how long a verdict takes (p50 ≤ 0.7 s, p95 ≤ 1.5 s; best effort on Ollama). Each category shows its own false flags and catches. `--compare` shows the change from the last saved run, and `--check` fails when a target is missed, for CI later |
| 7.3 | **"It's fine" instead of Dismiss.** The card's Dismiss button is now **It's fine**. The message is left alone as before, and the card turns into one question for a few seconds: *what was it?* (a joke between us / they know what I mean / it's true and needs saying / something else). Answering is optional; typing on closes it. Only counts are kept, on this computer: how many flags were marked fine, by colour and reason, plus a "fine" count in the weekly tally. No text is stored. This is the live signal for wrong flags (Spec §8) and what 9.4 will learn from |

### Phase 8: AI that just works

| Step | New for users |
|---|---|
| 8.1 | **One way in for every AI (no change for users).** Checks no longer call Ollama directly. They go through one `ToneBackend` interface (`src/analysis/backend.ts`), and Ollama is its first backend. A `backend` setting says which one to use (Ollama for everyone so far). The queue, the engine and `npm run eval` (now `--backend`) work with any backend, so Chrome's built-in AI and the cloud check can be added next to it. Chat context still only goes to a backend on this computer |
| 8.2 | **Chrome's built-in AI as a backend.** Checks can run on Gemini Nano, the model built into Chrome (Prompt API), on computers that meet Chrome's requirements (a GPU with more than 4 GB, or 16 GB of RAM and 4+ cores, and about 22 GB free). Like Ollama it runs on this computer, so chat context may use it, but there's nothing to install. Each check reuses a ready session for its prompt, so only the message itself is new work. If the background worker can't use the Prompt API, a hidden extension page runs the model instead (new `offscreen` permission). Until Chrome has downloaded its model, the badge says so and opens setup rather than checking. Nobody is switched over yet; setup offers it in 8.4 |
| 8.3 | **A private cloud check as a backend.** For computers that can't run a model, checks can go to a small server function (`supabase/functions/tone-check`, in the same Supabase project as parent sharing). It asks a hosted model (Claude Haiku by default; any OpenAI-compatible one with a setting) exactly the questions the extension asks locally, because the prompts are built on the server from a copy of the extension's own code. The message is checked and forgotten: nothing stores it, and the function logs only timing and status. The chat itself never goes to the cloud (chat context isn't offered with it). Each browser gets an anonymous install token on first use, so the function can cap checks at 300 an hour per install and 20 new installs an hour per network without knowing who anyone is. When the cap is reached the badge says so. No API key is in the extension. Nobody is switched over yet; setup offers it in 8.4 |
| 8.4 | **Setup picks for you.** The setup page's first question is now *Where should checks happen?* **Recommended** (the default) uses Chrome's built-in AI if this computer can run it, with a button that lets Chrome download its model, and otherwise the private cloud check: nothing to install either way. It says in one line which it picked and why. **Fully private (advanced)** is the old Ollama walkthrough. A new **Try it** box checks a sample message (or your own) so you see a flag before leaving; it isn't counted in your week or shared. **Settings → The AI** lists all three with how each stands (ready, needs a download, not available here, can't be reached) and switches between them. Sentiment Guide never moves you to the cloud by itself. The toolbar popup's AI line now speaks for whichever is in use. Installs that already use Ollama stay on it |

### Phase 9: Fewer wrong flags

| Step | New for users |
|---|---|
| 9.1 | **Sensitivity.** Settings → General has **How much to flag**: **Gentle** (only what would clearly hurt; blunt is fine), **Balanced** (the default) or **Strict** (also cold or curt messages). It applies from the next message, on every backend: Gentle and Strict add a line to the check, and Gentle also lets through a yellow the AI isn't sure about. `npm run eval -- --sensitivity gentle` scores each one |
| 9.2 | **Language check.** Checks are tested in English, so a message clearly in another language isn't guessed at: its badge says **Not checked: Spanish isn't supported yet** (or *this language* when it can't tell which), and nothing is sent to the AI. Messages you receive are treated the same way. Short or mixed messages ("can lah, see you at 7", "ok boomer") are always checked: a skipped English message would be a hurtful one missed, so it only skips on a strong signal. Uses the small offline detector tinyld plus a list of common English and chat words; each backend has a list of approved languages to widen as the eval shows they work. `npm run eval` applies the same check and lists what it skipped |
| 9.3 | **Fewer wrong flags on blunt, honest messages.** The check now asks one question: will the reader probably feel insulted, mocked, belittled or threatened? Saying no, setting a boundary, correcting a mistake, honest feedback, saying how you feel, swearing or sarcasm about a situation, and slang are fine; swearing and sarcasm only count when aimed at the reader. New examples for each, none taken from the test set (a unit test keeps it that way). Cards and explanations now speak to adults, not "a young person". `npm run eval -- --compare` compares with the last run over the same messages |
| 9.4 | **Learns from "It's fine".** Saying a flagged message was fine now also keeps a short copy of it on this computer (names, emails and phone numbers taken out, at most 120 characters, the newest 50 per chat or per site). When you write something similar in that chat, the 3 closest are shown to the AI as "they said messages like these were fine", and a yellow the AI isn't sure about is let through. Only an AI on this computer sees the examples; the cloud check never does (it only gets the let-through rule). Never uploaded. "Delete everything" (11.3) will remove them |

### Phase 10: The moment of sending

| Step | New for users |
|---|---|
| 10.1 | **Pause before sending hurtful messages.** On WhatsApp, Instagram and forms on other websites, pressing **Send** (Enter or the button) on a **red** message shows the card first, with **Send anyway** — one click, or `Ctrl+Enter`. Yellow messages are never held. If the check is still running, Send waits half a second at most, then lets the message go. On other websites only form posts are held (Enter there may be a new line). Settings → General has a switch, on by default. Gmail keeps its own check of the whole email on Send |
| 10.2 | **Rewrites in your voice.** The card now offers 2–3 rewrites to choose from instead of one; **Use this** takes the one picked and `Tab` takes the first. They're asked to keep your language, roughly your length, and your slang and friendly emoji. Casual / Formal / Direct still change how they sound. `npm run eval -- --advice` reports how many rewrites each flag gets and how many keep the length (±30%) and language |
| 10.3 | **Checked on the sites people chat on.** Discord, Messenger, Telegram Web, X, Reddit, LinkedIn and Slack each have a test page built from that site's editor (Slate, Lexical, Draft.js, Quill, a plain box or a form) and a test that a harsh message is flagged and that sending starts afresh. One gap found and fixed: a Send or Post button outside any form (X) wasn't noticed as a send, so the flag stayed after the message went. Also new: **Escape** closes the card (the message stays flagged) |

### Phase 11: Consumer edition

| Step | New for users |
|---|---|
| 11.1 | **A consumer build and a family build.** The default build is now the consumer edition, for adults: no parent pairing, no sharing, no upload queue — the code isn't even in it (`npm run check:editions` checks). Settings shows a new **Privacy** tab instead of Parent sharing. `BUILD_EDITION=family` builds the edition with parent sharing, which is what the end-to-end tests use |
| 11.2 | **Stays out of sensitive places.** Password, card, one-time-code and address fields, and any box in a login or sign-up form, are never checked (no badge at all). Banking, payment, health and government websites (`.gov`, `.gouv.fr`, "bank" or "health" in the name, PayPal, the NHS…) start switched off; the badge says *Not checking this site* and **Turn on for this site** switches it on |
| 11.3 | **A Privacy tab.** It says in plain words what leaves this computer for the AI in use: nothing with Chrome's built-in AI or Ollama; with the cloud check, only the message being checked, not stored and not used for training (and, in the family edition when paired, counts with no text). **Delete everything** wipes all it keeps on this computer (settings, weekly tally, "It's fine" counts and examples, answers about chats) without reopening setup |
| 11.4 | **Accessible.** An automated check (axe, WCAG 2.1 A and AA) runs on every Settings tab, the toolbar popup, setup, and the card and badge on a page; what it found is fixed — grey text too faint to read (shortcut keys, the "It's fine" button, struck-out words, notes), and shortcut keys that ignored dark mode in the popup. The check runs in the dark theme too, which found grey notes too faint on the dark cards (now lighter there). **Keyboard:** Alt+↓ moves from the message box into the card, the rewrites are a real radio group (arrow keys choose, one Tab stop), Tab goes on to the accept button, Escape goes back to the message box. A newly flagged message was already announced politely to screen readers; now a test checks it |
| 11.5 | **A performance budget, enforced by a test.** Typing 300 characters into a page: the page's script time per character must stay under 4 ms (measured: 0.16 ms), checks must be debounced, not one per keystroke (2 model calls), and the page's whole memory with the card open must stay under 15 MB (2.1 MB). A page only read makes no AI calls, and an idle tab uses no measurable CPU (about 1 ms of script in 5 s) |

### Phase 12: Ship

| Step | New for users |
|---|---|
| 12.1 | **CI on GitHub Actions** (`.github/workflows/ci.yml`). Every push and pull request: type-check, unit and database tests, both editions built and checked, then the end-to-end tests with the stand-in model (results kept when they fail). When prompts, backends, the cloud function or the eval change, the eval runs against the cloud check, given the repository secrets `CLOUD_URL` and `CLOUD_ANON_KEY`. Not run yet: the branch hasn't been pushed |
| 12.2 | **Opt-in diagnostics and adapter health.** A new switch in Settings → Privacy, off by default: once a day it sends anonymous counts (checks by AI, how long they took in buckets, flags by tone and kind of site — chat, email or other — accepted, "It's fine" by reason, failures by kind) and "adapter broken" reports. Never text, never site names; the database refuses anything but short fixed names with whole numbers, and nobody can read rows back through the API. **Adapter health:** when WhatsApp, Instagram or Gmail has a chat open but its adapter finds no message box, the box you write in is checked by the generic adapter, and (with diagnostics on) reported once |
| 12.3 | **Site selectors that can be updated without a store release.** A signed JSON file (ECDSA P-256) of selectors for WhatsApp, Instagram and Gmail — the message box, the chat title, the send button — is fetched once a day. It's kept only if the signature matches the key built in, the version is higher than the one kept, and it holds nothing but known sites, known keys and short selector strings (no code, no style blocks). Pages try its selectors first, then the built-in ones, so a bad or missing file changes nothing. `scripts/selectors.mjs` makes the keys and signs files. Off until a build has `WXT_SELECTORS_URL` and `WXT_SELECTORS_PUBLIC_KEY` |
| 12.4 | **Ready for the store, apart from the name.** A privacy policy page in plain words (built in as `policy.html`, linked from Settings → Privacy, and ready to publish as is), the store text with a justification for every permission — "all websites" above all — and the data disclosures (`store/listing.md`), four 1280 × 800 screenshots made by `npm run screenshots` (drafts from the test pages), and a **What's new** panel in Settings that opens after an update until read. Version is now 1.2.0. The manifest description no longer mentions another company's product |

### After round 2: consistency and the companion robot

| Step | New for users |
|---|---|
| 13.1 | **Same message, same answer.** The quick check and incoming readings no longer sample: Ollama runs them at temperature 0 with a fixed seed, the cloud check at temperature 0. Rewrites keep 0.2, where some variety helps. The background worker also remembers the last 200 verdicts in memory, keyed by everything a verdict depends on (AI, model, sensitivity, text, chat answers, chat context, what "It's fine" taught), so typing a word and deleting it brings the same colour back at once, on every AI including Chrome's built-in one, which has no seed. Never stored; cleared by pausing and by Delete everything. `npm run eval -- --repeat N` judges each message N times and reports how often the tone changed and how often it flipped between fine and flagged |
| 13.3 | **A quick eval (no change in the extension).** `npm run eval:quick` checks a fixed slice of 65 of the 400 messages (every category in proportion, at least 2 each, fine and hurtful mixed, context pairs kept together) and compares with the last quick run: about 1.5 minutes with the model loaded, instead of 15. It's for iterating on a prompt; the slice leans towards the tricky categories, so its numbers aren't comparable with the Spec targets. Run the full eval before merging |
| 13.4 | **Telling someone to hurt themselves is always red.** "kys", "kill yourself / urself", "unalive yourself", "neck yourself", "hope you die", "drink bleach", and "go die" as a command, are red even marked as a joke (/j), between friends, or on Gentle. Decided in code after the AI answers, on every AI, so no prompt change can undo it. The AI let "kys /j" through as green before. On the 400 test messages it matches only the two "kys" ones, both labelled red |
| 13.2 | **Companion robot** (Settings → General, both switches off by default). `companion/` is a small Python program on this computer: a Reachy Mini tilts its head at a yellow flag, lowers it at a red one, perks up its antennas when you use a kinder version and nods at "It's fine". Without a robot it prints the events. With a camera (Reachy's or a webcam), MediaPipe face blendshapes become one smoothed calm / tense state, measured against the person's own resting face; while it says tense, a yellow flag opens its card the way a red one does. The extension sends only event names and reads only calm / tense; neither touches any AI or any verdict. Chrome asks once for `127.0.0.1:8765` |
| 15.1 | **A tone check with no AI (not in the extension yet).** `src/analysis/rules.ts`: word lists and patterns for threats, insults, swearing at someone, "nobody likes you", "you always/never", sarcastic and passive-aggressive phrases, curt one-word replies, eye-roll emoji and shouting. Laughter or a joking tone tag makes it one step softer; the banter, sensitivity and self-harm rules are shared with the AI checks. Instant, offline, same answer every time, English only, and it can explain a flag but not write rewrites. Scored with `npm run eval -- --backend rules`. Written without reading the eval's hurtful messages, so the score is honest |
| 14.1 | **The privacy promise says what's remembered.** Spec, privacy policy, README, store listing, Settings and the chat-context offer agree: what you write is checked and forgotten; with Chat context on, each chat is remembered on this computer for 3 days. Fixes the policy, which said the cloud check gets nothing about the chat (it gets a few labels) |
| 14.2 | **Each chat is remembered for 3 days** (with Chat context on). The messages a check already reads, scrubbed, merged per chat without repeats, encrypted (AES-GCM, key in IndexedDB that scripts can't read out). Never in incognito, on other websites or while paused; a chat unused for 30 days is forgotten; at most 100 chats × 200 messages. Delete everything deletes the key too |
| 14.3 | **How you two talk, worked out in code.** Style from laughter, slang, swearing, emoji and quick lowercase replies vs. greetings, sign-offs and "please"; tone tags per side; the mood from the last 6 hours, using the no-AI rules. No relationship (it can't be read from words). The eval gains `--context answers\|none\|profile` |
| 14.4 | **No more context form.** The five questions are gone, with their saved answers. A chat remembered as formal still starts rewrites in Formal. The card's ⋯ menu has "What it remembers about chats" instead of "Edit context" |
| 14.5 | **Settings → People.** Each remembered chat: name, site, messages kept, last used, how you talk; Export (Markdown) and Forget, and "Forget every chat". Only the extension's own pages can ask for it |
| 14.6 | **Chat context is on for new installs.** The setup page has it as a ticked box, *Read the chat I'm replying in*, saying it reads the last few messages, remembers each chat for 3 days, encrypted, and never sends it off the computer, even with the cloud check; unticking it is kept. Installs updated from an earlier version keep what they had: someone who never changed a setting is stored as off on update, and still gets the card's one-time offer. Done because with nothing known about a chat, 55% of fine messages and every friendly tease were flagged (14.3) |
| 15.2–15.4 | **Android: "Check tone" in the text menu** (`android/`). Select your message and pick Check tone; a rewrite you tap replaces the selection (read-only text gets Copy). The same no-AI rules, generated from the TypeScript (`npm run sync:android`) with 52 shared test messages both sides must agree on. No internet access, no backups. Counts use on the phone only |
| 15.3 | **Gemini Nano on the phone** (Android). On phones that have it, ML Kit's Prompt API runs the extension's two-step check: a verdict, then for flags a label, an explanation and up to 3 rewrites. The prompts are generated from `prompts.ts` (`prompts.txt`), and a test checks the phone builds the same messages for 38 cases (tone tags, emoji, email); the phone's advice leaves out edits and emoji notes, which its sheet doesn't show. The rules answer when there's no Nano, or it fails or takes over 30 s, and the self-harm rule has the last word as on the desktop. Gmail and Outlook are judged as email and rewritten formally. The launcher screen says whether the phone has the AI and can ask Android to download it. ML Kit asks for internet access; the manifest removes it and the build fails if the final app has it. Built and tested on an Android 15 emulator (16 unit tests, 8 on the device, both in CI); not tried on a phone that has Nano |

## Changed behaviour worth knowing

- **14.3 scored** (gemma3:4b, the 104 messages where knowing the chat matters: context, banter, teacher, tense, tone tags). With the old form's answers: any flag on fine **25.9%**, false red **6.9%**, hurtful caught **95.7%**. With **nothing known** (a new chat, or Chat context off): **55.2%**, **24.1%**, 91.3%, and every one of the 20 friendly teases was flagged (with answers: 4). With the profile worked out from the chat lines (the 20 context cases, the only ones that have them): the same as the answers, and 5 of 10 context pairs told apart (answers: 3). So the memory replaces the form well once it has a few messages, but **Chat context is off by default**, and until it's on every chat gets the "nothing known" numbers. Plan Phase 14 notes the choice this leaves.
- **15.2: Check tone doesn't show in every app.** Since Android 11, an app's text menu only lists the apps it has declared it wants to see. On the Android 15 emulator, Check tone shows in Chrome (which can see every app) and works end to end, but not in Gmail, Google Messages, Contacts or Docs, which declare nothing for text actions. **On a real phone it works in native WhatsApp**, after switching it on in the text menu's **Manage apps** (listed there, but off at first); it found and flagged the message with the rules (the phone has no Gemini Nano). Gmail on a phone is still untried. The keyboard (15.5) doesn't need any of this, since a keyboard is visible to every app it types into.
- **15.1 scored** (rules, all 400 messages, under a second): hurtful caught **30.0%** (gemma3:4b: 91.2%), any flag on fine **3.9%** (gemma3:4b: 22.5%), false red on fine **0.5%**, reds called red **44.7%** (gemma3:4b: 94.7%). Rules almost never flag a fine message but miss most hurtful ones: sarcasm, passive-aggression and tension mostly live in tone, not in words. Good enough as a quiet first layer on a phone, not on its own.
- **13.1 scored** (gemma3:4b on Ollama 0.40.18, all 400 messages, `--repeat 2`, 15 min): false red on fine **2.0%** ✓ (≤ 2%), hurtful caught **91.2%** ✓ (≥ 90%), any flag on fine **22.5%** ✗ (≤ 8%; the 7.2 baseline was 27.1%, but that was before 9.3's prompt and on an older Ollama, so the two aren't a clean comparison). Verdicts 1.49 s p50, 1.75 s p95. **Stability: 373 of 374 messages got the same tone on both passes** (one changed). With 13.4's rule, "kys /j" is caught too, so hurtful caught is 91.8% (worked out from the saved run, not re-run). Still flagged most often: sarcasm about a situation (70% of the fine ones), context pairs (50%), slang (42%), profanity for emphasis and tense chats (33% each). That's the next thing to work on. A run of the old settings (temperature 0.2) for comparison was stopped, so the stability of the old settings wasn't measured. Chrome's built-in AI is left sampling as before: its `temperature` / `topK` options weren't tried on a supported computer, so only the verdict cache makes it steady

- **13.4, and what didn't work against the 22.5% of fine messages flagged** (so nobody tries it again). On `gemma3:4b` the wrong flags are confident: sarcasm about the weather, swearing as an exclamation, slang and "I" statements get yellow with the same certainty as real jabs. Tried with `eval:quick` and direct probes: (1) asking first who the message is aimed at (reader, someone else, situation, self, nobody) and unflagging yellows not aimed at the reader: false flags fell from 31% to 19% on the quick slice, but hurtful caught fell from 93% to 52%, because the model calls most passive-aggressive jabs "situation" or "nobody"; (2) the same question without the rule, plus wording on feelings, exclamations and slang: no change in false flags; (3) the model's own token probabilities (Ollama `logprobs`): it gives green almost no probability (1e-5 to 1e-11) on both the wrong flags and the real ones, so there's no threshold to tune; (4) "no 'you' in the message": 34 wrong flags and 48 real ones have none. The prompt is unchanged. The next things to try are a bigger model (`gemma3:12b`) or the cloud check, scored with `npm run eval`

- **13.2 not tried on a real Reachy Mini or camera:** the gestures use the SDK calls from its docs (`goto_target`, `create_head_pose`, `media.get_frame`), and the face thresholds in `companion/affect.py` are starting guesses. Tune them with `--debug` before relying on the hint. The end-to-end tests weren't run for this change (Playwright's browser isn't installed on this computer)

- **12.4:** before submitting: choose the name (Spec open question 3; it's in `wxt.config.ts`, the policy and the listing), add contact details to the store page, retake the screenshots on the real sites, and make sure the cloud AI provider really is set not to keep requests or train on them, as the policy says

- **12.2:** run `supabase/migrations/20261122000000_diagnostics.sql` before turning diagnostics on in a build. Until then the counts wait on the computer (7 days at most) and nothing is lost

- **11.1:** `npm run build` now makes the **consumer** edition, without parent sharing. Anyone relying on sharing (the parent dashboard) needs `BUILD_EDITION=family npm run build`

- **10.3:** the test pages copy each site's editor markup, not the real sites, which change often and need logging in. Try each site for real before calling it supported. On Slack, check whether the message box has `data-gramm="false"`: the generic adapter skips such boxes (code editors use it), and the test page leaves it out

- **9.3:** not scored yet. The full eval run was stopped (the computer ran low on memory) and then skipped to keep development moving. Before relying on it, run `npm run eval -- --compare` and put the before/after table here; the baseline is 27.1% of fine messages flagged (target 8%), 93.4% of hurtful ones caught

- **9.2:** on the test set the language check skips 26 of the 27 foreign-language messages (one Malay message is checked) and none of the 373 English or mixed ones. The plan suggested Chrome's `LanguageDetector`; tinyld was used instead so the extension and the eval (which runs in Node) skip exactly the same messages. It adds about 70 KB to the background worker only

- **9.1:** the three levels on the blunt-but-fine and passive-aggressive cases (60 messages, gemma3:4b): fine messages flagged — Gentle 3%, Balanced 60%, Strict 90%; passive-aggressive caught — Gentle 10%, Balanced 87%, Strict 93%. Balanced doesn't meet the Spec targets yet; that's 9.3

- **8.3 needs setting up before it works:** the rate-limit migration
  (`20261121000000_cloud_rate_limit.sql`), two secrets (`TONE_TOKEN_SECRET`,
  `TONE_API_KEY`: a model provider account, which costs money per check)
  and deploying the function; see README → *The private cloud check*. Not
  yet scored with `npm run eval -- --backend cloud`, because that needs the
  deployed function and an API key. Which model ships, and who pays, are
  still open questions (Spec §10).

- **8.2:** tested with a stand-in for Chrome's `LanguageModel` (unit and
  end-to-end), not on real Gemini Nano: the test laptop is below Chrome's
  requirements, and `npm run eval` runs in Node, where the Prompt API
  doesn't exist. Before offering it by default, score it on a supported
  computer and check that the offscreen page works there. Chrome's model
  understands English, Spanish, German, French and Japanese.

- **7.2 baseline (round 2 starts here):** the current prompt on `gemma3:4b`,
  all 400 messages. False red on fine messages **0.9%** ✓ (target ≤ 2%);
  hurtful messages caught **93.4%** ✓ (≥ 90%); but **any flag on fine
  messages 27.1%** ✗ (target ≤ 8%), so about one fine message in four
  gets a yellow underline. The worst kinds: blunt but fine (60% flagged),
  sarcasm about a situation (70%), swearing for emphasis (50%), the joking
  half of the context pairs (50%) and slang (42%). Verdicts take 2.9 s
  (p50) and 4.4 s (p95) on the test laptop. On the old 210 messages the
  same run gave 16.4% false flags; the new messages are harder on purpose.
  Phase 9 works on this number.

- **6.1:** measured with the eval on the same day and model, before and
  after: on the original 190 messages, exactly right stayed at 86.8% and
  false flags went from 13.0% to 12.0%; the quick check went from 3.14 s to
  2.70 s on average. Both runs score below October's 87.9%, which was
  measured with an older Ollama; the difference isn't from this change.
  A smaller context window was tried too, but the largest prompts (a long
  message with chat context, or a whole email on Send) wouldn't fit.

- **6.2:** a yellow flag no longer pops up a card on its own. If a test or a
  habit relied on the card appearing for every flag, look at the badge
  instead (it turns yellow or red for every flag).

- **6.4:** "all websites" is one Chrome permission covering every site,
  so allowing it also switches on Instagram and Gmail. Each can still be
  switched off by name in Settings, and any website from its text box.
  Before the model is loaded on an ordinary website, Sentiment Guide waits
  for a text box to be used, so just reading pages costs nothing.
  **Needs a database change for parent sharing:** run
  `supabase/migrations/20261113000000_web_platform.sql` (SQL Editor, or
  `supabase db push`). Until then the server refuses flags from other
  websites; those are skipped and everything else still uploads (before,
  one refused upload held up all the ones after it).

- **5.2:** no longer shared with a parent, compared with the original
  extension: the suggested rewrite, the flagged words, the free-text label,
  the contact hash, whether tone tags were used, and the per-contact context
  form answers (those now stay on this computer only). To give the dashboard
  a safe description, the explanation step now also picks a category from a
  fixed list; anything outside the list is stored as "other".

- **5.1:** nothing is uploaded any more until a child has paired with a
  parent. Before, events were uploaded as soon as keys were filled in, to a
  database anyone could read. The old tables are dropped by the new
  migration rather than migrated, because their rows weren't tied to any
  account. The rules are tested against the real migrations in an in-memory
  Postgres (PGlite); a deliberately loosened rule makes the tests fail.

- **4.2:** text that is already in a message box when the extension finds
  it (a restored draft, or something typed in the first half-second) is now
  checked straight away. Before, it was only checked after the next
  keystroke.

- **4.1:** the extension now asks for the `scripting` permission, used to
  start the Instagram checker only after you allow Instagram. Instagram is an
  *optional* permission, so installing the extension still only gives access
  to WhatsApp Web and the local AI.

- **3.1:** incoming readings never hold up your own checks. They wait behind
  outgoing checks, and an outgoing check interrupts a reading that is already
  running (it runs again afterwards). Measured end to end on the test laptop:
  a flag took 7.1 s with nothing else going on and 7.0 s with three incoming
  readings queued. Readings are kept in memory for the open tab only.

- **2.3:** 20 new eval cases: 10 messages, each after a joking thread and
  after an arguing one. Without the chat, 1 of 10 pairs came out
  differently (the words are identical); with it, 5 of 10 do, and 4 of 10
  are both right. Exactly right went from 50% to 60%. The quick check takes
  about 0.15 s longer with the chat (3.5 s vs 3.4 s on these cases). On the
  original 190 messages the prompt change didn't hurt: exactly right 87.9%
  (was 86.8%), false flags 11% (was 12%). One tone-tag case ("nobody likes
  you /j") dropped from red to yellow; one more banter case is now right.

- **Prompt tuning (after 2.2):** on all 190 eval messages, exactly right went
  from 62% to 87%. Fine messages wrongly flagged went from 32% to 12%, and
  yellow/red caught went from 91% to 94%. By category: tone tags 19% → 100%,
  harsh 63% → 100%, banter 0% → 60%, teacher 75% → 100%, tense 50% → 100%,
  emoji 84% → 92%. The quick check takes about 0.15 s longer (4.05 s on
  average).

- **2.2:** on the 50 emoji cases in the eval set, results went from 68% to
  82% exactly right. Yellow/red messages caught went from 65% to 92%, and
  false flags on fine messages fell from 21% to 12.5%. The extension now
  reads emoji that WhatsApp draws as images, which were invisible to it
  before.

- **2.1:** the explanation and rewrite now take about 13–19 s instead of about
  10 s on the test laptop, because the model also writes the phrase swaps.
  The flag itself still appears after about 3 s. The time limit for the
  explanation and rewrite went from 30 s to 60 s, because some runs went past
  30 s when the laptop was busy.

## Known problems

- **The parent dashboard has only been seen with made-up data.** Like
  sharing, it needs a real Supabase project to try for real. Its numbers are
  unit-tested (`test/unit/dashboard-stats.test.ts`); its pages were checked
  by eye with `?demo`, in light and dark mode and at phone width.

- **Parent sharing hasn't been run against a real Supabase project.** No
  project exists yet (who hosts it, and ethics approval, are open questions in
  the plan). The database rules are tested in PGlite with a stand-in for
  Supabase's auth schema, and the extension's client is tested with a fake
  server. Supabase's anonymous sign-ins must be switched on in the project.

- **Gmail is tested against a hand-built page, not the real Gmail.** The
  selectors (`aria-label="Message Body"`, Send's `data-tooltip`, `.adn` /
  `.gD` / `.a3s` thread messages, `[email]` recipient chips) are long-lived
  ones, but they haven't been tried on the live site. In particular, holding
  Send relies on stopping Gmail's own mouse and keyboard handling for the
  Send button; check this on the real site before relying on it.

- **Instagram is tested against a hand-built page, not a real one.** The
  adapter's selectors come from Instagram's roles and labels as of 2026-10,
  checked against `test/fixtures/instagram/dm-thread.html`, which was written
  by hand because saving a real DM page needs a logged-in account. Save a real
  page into that folder (personal data removed) to check the selectors for
  real. Instagram also changes often, so expect to update the adapter.

- **Incoming badges are untested on the real WhatsApp page.** They are added
  inside the message bubble; if WhatsApp redraws an older bubble the badge can
  disappear until the chat is reopened. There is no eval set for incoming
  readings yet, so their quality is unmeasured.

- **Chat context helps less than hoped.** gemma3:4b still flags friendly
  teasing in a joking thread ("you're so dumb 😂" after a funny story) and
  rates exaggerations like "I'm going to kill you 😂" red. Asking the model
  to name the chat's mood first was tried and dropped: it was slower and it
  judged the mood from the message itself.
- **Chat context only hides the chat title's name.** In group chats, other
  people's names inside messages are not removed, and nor is the user's
  own name.

- **Sarcasm and slang are hit and miss** (measured 2026-10-19, gemma3:4b, all
  190 eval messages). Sarcasm about a situation ("perfect, the bus left without
  me") gets flagged, and some sarcasm aimed at someone ("cool story") doesn't:
  8 of 15 right. Harmless slang ("she ate that", "w rizz") is sometimes flagged
  yellow: 12 of 20 right.
- **Name-calling with no chat context** ("you're so dumb") is rated red where
  the eval says yellow. It is still flagged; only the colour differs.
