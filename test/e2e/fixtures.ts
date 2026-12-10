import { type BrowserContext, type Page, type Worker, test as base, chromium } from "@playwright/test"
import path from "node:path"
import { OPTIONAL_SITES } from "../../src/platforms/sites"

// The e2e build has its own folder, so it never replaces the one loaded in Chrome
const EXTENSION = path.resolve(".output/chrome-mv3-e2e")
const FIXTURES  = path.resolve("test/fixtures")

/** Sites the extension runs on, served from local fixture pages. */
const SITES: Record<string, string> = {
  "https://web.whatsapp.com/**": "whatsapp.html",
  "https://www.instagram.com/**": "instagram.html",
  "https://mail.google.com/**": "gmail.html",
  // Any other website, with ordinary text boxes
  "https://example.org/**": "website.html",
  "https://www.examplebank.com/**": "website.html",
  "https://discord.com/**": "discord.html",
  "https://www.messenger.com/**": "messenger.html",
  "https://web.telegram.org/**": "telegram.html",
  "https://x.com/**": "x.html",
  "https://www.reddit.com/**": "reddit.html",
  "https://www.linkedin.com/**": "linkedin.html",
  "https://app.slack.com/**": "slack.html",
}

/** Sites checked by the generic adapter, each with a test page (Plan 10.3) */
export const VERIFIED_SITES = [{"id": "discord", "url": "https://discord.com/", "name": "Discord", "sends": "enter"}, {"id": "messenger", "url": "https://www.messenger.com/", "name": "Messenger", "sends": "enter"}, {"id": "telegram", "url": "https://web.telegram.org/", "name": "Telegram Web", "sends": "enter"}, {"id": "x", "url": "https://x.com/", "name": "X", "sends": "button"}, {"id": "reddit", "url": "https://www.reddit.com/", "name": "Reddit", "sends": "form"}, {"id": "linkedin", "url": "https://www.linkedin.com/", "name": "LinkedIn", "sends": "form"}, {"id": "slack", "url": "https://app.slack.com/", "name": "Slack", "sends": "enter"}] as const

export const HARSH = "you are so stupid, just shut up already"

/** The status badge of the (first) compose box. */
export const badge = (page: Page) => page.locator(".sg-badge-host .badge").first()

/** Launch Chromium with the built extension. `userDataDir` "" = throwaway profile. */
export async function launch(userDataDir = ""): Promise<BrowserContext> {
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  })
  for (const [pattern, file] of Object.entries(SITES)) {
    await context.route(pattern, route => route.fulfill({ path: path.join(FIXTURES, file) }))
  }
  return context
}

export async function backgroundWorker(context: BrowserContext): Promise<Worker> {
  let [worker] = context.serviceWorkers()
  if (!worker) worker = await context.waitForEvent("serviceworker")
  if (process.env.SG_DEBUG) worker.on("console", m => console.log("[background]", m.text()))
  return worker
}

/**
 * Wait until the background worker has registered the optional sites'
 * content scripts (the e2e build starts with them allowed).
 */
export async function sitesReady(worker: Worker) {
  await expect.poll(() => worker.evaluate(async () => {
    const g = globalThis as unknown as { chrome: typeof import("wxt/browser").browser }
    return (await g.chrome.scripting.getRegisteredContentScripts()).map(s => s.id).sort().join(",")
  })).toBe(OPTIONAL_SITES.map(s => s.id).sort().join(","))
}

/** Open the WhatsApp fixture and wait for the extension to start on it (its card's host is added at start). */
export async function openWhatsApp(page: Page) {
  await page.goto("https://web.whatsapp.com/")
  await expect(page.locator("#sg-popup-host")).toBeAttached({ timeout: 15_000 })
}

/** Start counting model calls made by the background worker. */
export async function countModelCalls(worker: Worker) {
  await worker.evaluate(() => {
    const g = globalThis as unknown as { fetch: typeof fetch; __modelCalls: number }
    const original = g.fetch
    g.__modelCalls = 0
    g.fetch = (input, init) => {
      if (String(input).includes("/api/chat")) g.__modelCalls++
      return original(input, init)
    }
  })
  return () => worker.evaluate(() => (globalThis as unknown as { __modelCalls: number }).__modelCalls)
}

/** Start recording what the background worker sends to the model; returns the user turns sent so far. */
export async function recordModelRequests(worker: Worker) {
  await worker.evaluate(() => {
    const g = globalThis as unknown as { fetch: typeof fetch; __userTurns: string[] }
    const original = g.fetch
    g.__userTurns = []
    g.fetch = (input, init) => {
      if (String(input).includes("/api/chat") && typeof init?.body === "string") {
        const { messages } = JSON.parse(init.body) as { messages: { role: string; content: string }[] }
        g.__userTurns.push(messages.filter(m => m.role === "user").map(m => m.content).join("\n"))
      }
      return original(input, init)
    }
  })
  return () => worker.evaluate(() => (globalThis as unknown as { __userTurns: string[] }).__userTurns)
}

/**
 * A stand-in for Ollama inside the background worker, so tests about the
 * extension's behaviour don't wait on the real model (each real check takes
 * ~7 s). It answers from a few rules: messages with an insult are flagged,
 * the rewrite depends on the style, and sarcastic-looking received messages
 * get a hedged reading. How good the real model's judgement is, is the eval's
 * job (eval/), not these tests'. Tests that need the real model use
 * `test.use({ realModel: true })`.
 */
export async function fakeModel(worker: Worker) {
  await worker.evaluate(() => {
    const g = globalThis as unknown as { fetch: typeof fetch }
    const original = g.fetch
    const FLAGS = ["stupid", "idiot", "useless", "annoying", "clown", "shut up", "lazy"]
    /** Flagged yellow (might come across badly); the rest are red */
    const YELLOW = ["lazy"]
    const SOFTER: Record<string, string> = {
      "stupid": "frustrating", "idiot": "wrong about this", "useless": "not helping right now",
      "annoying": "a lot right now", "clown": "being silly", "shut up": "give me a minute",
      "lazy": "tired",
    }
    const REWRITES: Record<string, string> = {
      casual: "hey I'm really annoyed rn, can we talk later?",
      formal: "I am quite frustrated at the moment. Could we talk about this later?",
      direct: "I'm frustrated. Let's talk later.",
    }
    const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } })
    /** The last fenced block of the last user turn: the message being judged. */
    const judged = (messages: { role: string; content: string }[]) => {
      const user = messages.filter(m => m.role === "user").at(-1)?.content ?? ""
      return [...user.matchAll(/"""\n([\s\S]*?)\n"""/g)].at(-1)?.[1] ?? ""
    }

    g.fetch = async (input, init) => {
      const url = String(input)
      if (!url.startsWith("http://127.0.0.1:11434")) return original(input, init)
      // A test can pretend Ollama isn't running: setOllamaDown(worker, true)
      if ((globalThis as unknown as { __ollamaDown?: boolean }).__ollamaDown) throw new TypeError("Failed to fetch")
      const path = new URL(url).pathname
      // A test can pretend the model isn't downloaded yet: setNoModel(worker, true)
      const installed = (globalThis as unknown as { __noModel?: boolean }).__noModel ? [] : [{ name: "gemma3:4b" }]
      if (path === "/api/tags") return json({ models: installed })
      if (path === "/api/ps")   return json({ models: installed })

      const body = JSON.parse(String(init?.body ?? "{}")) as { messages: { role: string; content: string }[]; format?: { properties?: Record<string, unknown> } }
      if (!body.messages?.length) return json({})   // warm-up
      // A short wait, so cancelling and queueing still happen as they would
      await new Promise<void>((resolve, reject) => {
        // A test can make it slow: (globalThis).__modelDelay = 3000
        const t = setTimeout(resolve, (globalThis as unknown as { __modelDelay?: number }).__modelDelay ?? 200)
        init?.signal?.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("aborted", "AbortError")) })
      })

      const text  = judged(body.messages)
      const lower = text.toLowerCase()
      // Like a real model, it follows "the writer said messages like these were fine" (Plan 9.4)
      const learned = body.messages.some(m => m.role === "user" && m.content.includes("were fine in this chat"))
      const found = learned ? [] : FLAGS.filter(f => lower.includes(f))
      const props = body.format?.properties ?? {}
      let reply: unknown
      if ("tone" in props) {
        const at = found.length ? lower.indexOf(found[0]) : -1
        reply = found.length
          ? { tone: YELLOW.includes(found[0]) ? "yellow" : "red", confidence: 0.9, flagged_phrase: text.slice(at, at + found[0].length) }
          : { tone: "green", confidence: 0.9, flagged_phrase: "" }
      } else if ("label" in props) {
        const system = body.messages.find(m => m.role === "system")?.content ?? ""
        const style  = /Suggestion style: (\w+)/.exec(system)?.[1].toLowerCase() ?? "casual"
        reply = {
          label: "Insult", category: "insult",
          explanation: "Calling someone names can really hurt, even when you're upset.",
          suggestion: REWRITES[style] ?? REWRITES.casual,
          alternatives: ["I'm really annoyed right now, give me a minute", "ok I need a break from this convo"],
          edits: found.map(f => ({ original: f, replacement: SOFTER[f], reason: "Says how you feel without the insult." })),
          emoji_notes: text.includes("🙄") ? [{ emoji: "🙄", reading: "Can read as an eye-roll." }] : [],
        }
      } else if ("reading" in props) {
        reply = /🙄|ditching|whatever|ugh/i.test(text)
          ? { reading: "sarcastic", confidence: 0.7, explanation: "This might be sarcastic." }
          : { reading: "neutral", confidence: 0.8, explanation: "Seems like an ordinary message." }
      } else {
        return original(input, init)
      }
      return json({ message: { role: "assistant", content: JSON.stringify(reply) } })
    }
  })
}

/**
 * Switch to Chrome's built-in AI, with a stand-in `LanguageModel` in the
 * background worker (Playwright's Chromium has no Gemini Nano). It answers
 * like the stand-in Ollama above, and counts its prompts in
 * `__builtinPrompts`. `availability` is what Chrome would say.
 */
export async function useBuiltinAI(worker: Worker, availability = "available") {
  await worker.evaluate(async (availability) => {
    const g = globalThis as unknown as {
      chrome: typeof import("wxt/browser").browser
      LanguageModel?: unknown
      __builtinPrompts: number
    }
    g.__builtinPrompts = 0
    type Turn = { role: string; content: string }
    const session = (initial: Turn[]) => ({
      async prompt(input: string, o?: { responseConstraint?: object; signal?: AbortSignal }) {
        g.__builtinPrompts++
        // Ask the stand-in model the same question (it lives on fetch)
        const res = await fetch("http://127.0.0.1:11434/api/chat", {
          method: "POST",
          body: JSON.stringify({ messages: [...initial, { role: "user", content: input }], format: o?.responseConstraint }),
          signal: o?.signal,
        })
        return (await res.json()).message.content as string
      },
      async clone() { return session(initial) },
      destroy() {},
    })
    g.LanguageModel = {
      availability: async () => availability,
      create: async (o: { initialPrompts?: Turn[] } = {}) => session(o.initialPrompts ?? []),
    }
    const { settings } = await g.chrome.storage.sync.get("settings") as { settings?: object }
    await g.chrome.storage.sync.set({ settings: { ...settings, backend: "builtin" } })
  }, availability)
}

/**
 * Switch to the cloud check, with a stand-in for the tone-check function in
 * the background worker. It flags "stupid" and "idiot" (red) and records
 * every request body in `__cloudBodies`. `limited`: answer 429 to checks.
 */
export async function useCloud(worker: Worker, opts: { limited?: boolean } = {}) {
  await worker.evaluate(async (limited) => {
    const g = globalThis as unknown as {
      chrome: typeof import("wxt/browser").browser
      fetch: typeof fetch
      __cloudBodies: Record<string, unknown>[]
    }
    g.__cloudBodies = []
    const original = g.fetch
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
    g.fetch = async (input, init) => {
      const url = String(input)
      if (!url.includes("/functions/v1/tone-check")) return original(input, init)
      if (init?.method === "GET") return json({ ok: true })
      if (url.endsWith("/register")) return json({ token: "install.sig" })
      const body = JSON.parse(String(init?.body ?? "{}")) as { task: string; text: string }
      g.__cloudBodies.push(body)
      if (limited) return json({ error: "hourly limit reached" }, 429)
      const word = ["stupid", "idiot"].find(w => body.text.toLowerCase().includes(w))
      if (body.task === "verdict") {
        return json({ result: word ? { tone: "red", confidence: 0.9, flagged_phrase: word } : { tone: "green", confidence: 0.9, flagged_phrase: "" } })
      }
      return json({ result: {
        label: "Insult", category: "insult", explanation: "Name-calling can hurt.",
        suggestion: "I'm frustrated, can we talk later?", edits: [], emoji_notes: [],
      } })
    }
    const { settings } = await g.chrome.storage.sync.get("settings") as { settings?: object }
    await g.chrome.storage.sync.set({ settings: { ...settings, backend: "cloud" } })
  }, opts.limited ?? false)
}

/** Change settings directly, as if from the Settings page. */
export async function setSettings(worker: Worker, patch: Record<string, unknown>) {
  await worker.evaluate(async (patch) => {
    const g = globalThis as unknown as { chrome: typeof import("wxt/browser").browser }
    const { settings } = await g.chrome.storage.sync.get("settings") as { settings?: object }
    await g.chrome.storage.sync.set({ settings: { ...settings, ...patch } })
  }, patch)
}

/**
 * Close the setup page the install opened, as someone would after setting
 * up. Left open, it asks for the AI's state every 2 s, can open on top of the
 * page a test is typing in, and switches to the cloud check by itself once
 * it's reachable (right for a new install, but it undoes a backend a test
 * sets). Tests of the setup page open their own.
 */
async function closeSetup(context: BrowserContext) {
  const isSetup = (p: Page) => p.url().includes("/onboarding.html")
  if (!context.pages().some(isSetup)) {
    await context.waitForEvent("page", { predicate: isSetup, timeout: 10_000 }).catch(() => {})
  }
  for (const p of context.pages()) if (isSetup(p)) await p.close()
}

/** The settings as stored. */
export async function storedSettings(worker: Worker): Promise<Record<string, unknown>> {
  return worker.evaluate(async () => {
    const g = globalThis as unknown as { chrome: typeof import("wxt/browser").browser }
    return ((await g.chrome.storage.sync.get("settings")).settings ?? {}) as Record<string, unknown>
  })
}

/** With the stand-in model: pretend the model hasn't been downloaded. */
export async function setNoModel(worker: Worker, missing: boolean) {
  await worker.evaluate(m => { (globalThis as unknown as { __noModel?: boolean }).__noModel = m }, missing)
}

/** With the stand-in model: make every request to Ollama fail, as if it weren't running. */
export async function setOllamaDown(worker: Worker, down: boolean) {
  await worker.evaluate(d => { (globalThis as unknown as { __ollamaDown?: boolean }).__ollamaDown = d }, down)
}

export const test = base.extend<{ context: BrowserContext; worker: Worker; extensionId: string; realModel: boolean }>({
  realModel: [false, { option: true }],
  context: async ({}, use, testInfo) => {
    const context = await launch()
    // What the pages and the background logged, printed when a test fails
    const logs: string[] = []
    const since = Date.now()
    const note = (from: string, text: string) => logs.push(`${((Date.now() - since) / 1000).toFixed(1)}s ${from}: ${text}`)
    const watch = (page: Page) => {
      page.on("console", m => note(new URL(page.url() || "about:blank").hostname || "page", m.text()))
      page.on("pageerror", e => note("page error", e.message))
      page.on("close", () => note("closed", page.url()))
    }
    context.pages().forEach(watch)
    context.on("page", p => { note("opened", p.url()); watch(p) })
    const watchWorker = (w: Worker) => {
      note("background", `worker ${w.url()}`)
      w.on("console", m => note("background", m.text()))
      w.on("close", () => note("background", "worker closed"))
    }
    context.serviceWorkers().forEach(watchWorker)
    context.on("serviceworker", watchWorker)
    await use(context)
    if (testInfo.status !== testInfo.expectedStatus) {
      console.log(`\n── logs for "${testInfo.title}" ──\n${logs.join("\n")}\n──`)
    }
    await context.close()
  },
  worker: async ({ context, realModel }, use) => {
    const worker = await backgroundWorker(context)
    await closeSetup(context)
    if (!realModel) await fakeModel(worker)
    await use(worker)
  },
  // Every test gets the worker (and so the stand-in model), even if it doesn't ask for it
  page: async ({ context, worker: _ }, use) => {
    await use(await context.newPage())
  },
  extensionId: async ({ worker }, use) => {
    await use(worker.url().split("/")[2])
  },
})

export const expect = test.expect
