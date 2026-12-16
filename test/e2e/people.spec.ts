// Settings → People (Plan 14.5): a chat checked with Chat context on is
// remembered, encrypted, and can be exported and forgotten.
import type { Page } from "@playwright/test"
import { expect, HARSH, openWhatsApp, setSettings, test } from "./fixtures"

const box = (page: Page) => page.locator("footer [contenteditable]")
const popup = (page: Page) => page.locator("#sg-popup-host .popup")

test("a chat checked with Chat context on shows in People, encrypted, and can be exported and forgotten", async ({ context, extensionId, page, worker }) => {
  await setSettings(worker, { chatContext: true, chatContextOffered: true })
  await openWhatsApp(page)
  await page.evaluate(() => {
    const w = window as unknown as { addIncoming(t: string): void; addOutgoing(t: string): void }
    w.addIncoming("lol did you see that 💀")
    w.addOutgoing("hahaha yes bro")
    w.addIncoming("my email is alex@example.com btw")
  })
  await box(page).pressSequentially(HARSH)
  await expect(popup(page)).toBeVisible()

  // Stored encrypted: neither the name nor the text is readable in storage
  await expect.poll(() => worker.evaluate(async () => {
    const { chrome } = globalThis as unknown as { chrome: typeof import("wxt/browser").browser }
    return Object.keys(await chrome.storage.local.get(null)).filter(k => k.startsWith("person_")).length
  })).toBe(1)
  const raw = await worker.evaluate(async () => {
    const { chrome } = globalThis as unknown as { chrome: typeof import("wxt/browser").browser }
    return JSON.stringify(await chrome.storage.local.get(null))
  })
  expect(raw).not.toContain("Alex")
  expect(raw).not.toContain("did you see that")

  const settings = await context.newPage()
  await settings.goto(`chrome-extension://${extensionId}/options.html#people`)
  const row = settings.locator('#peopleList [role="listitem"]')
  await expect(row).toHaveCount(1)
  await expect(row.locator("h3")).toHaveText("Alex")
  await expect(row).toContainText("WhatsApp")
  await expect(row).toContainText("messages kept")

  // Export: Markdown, with the email taken out
  const download = settings.waitForEvent("download")
  await row.getByRole("button", { name: /Export/ }).click()
  const file = await (await download).path()
  const markdown = (await import("node:fs")).readFileSync(file!, "utf8")
  expect(markdown).toContain("# Alex (whatsapp)")
  expect(markdown).toContain("[email]")
  expect(markdown).not.toContain("alex@example.com")

  await row.getByRole("button", { name: /Forget/ }).click()
  await expect(row).toHaveCount(0)
  await expect(settings.locator("#peopleEmpty")).toBeVisible()
})

test("with Chat context off, nothing is remembered", async ({ extensionId, context, page, worker }) => {
  await setSettings(worker, { chatContext: false, chatContextOffered: true })
  await openWhatsApp(page)
  await box(page).pressSequentially(HARSH)
  await expect(popup(page)).toBeVisible()

  const settings = await context.newPage()
  await settings.goto(`chrome-extension://${extensionId}/options.html#people`)
  await expect(settings.locator("#peopleOff")).toBeVisible()
  await expect(settings.locator("#peopleEmpty")).toBeVisible()
})
