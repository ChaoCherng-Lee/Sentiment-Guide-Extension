import type { Page } from "@playwright/test"
import type { Worker } from "@playwright/test"
import { HARSH, expect, openWhatsApp, recordModelRequests, test } from "./fixtures"

const popup = (page: Page) => page.locator("#sg-popup-host .popup")
const styleChip = (page: Page, style: string) => popup(page).locator(`.style-chip[data-style="${style}"]`)

/** Wait for step 2 to finish and return the rewrite. */
async function suggestion(page: Page) {
  await expect(popup(page).locator("#explanation")).not.toHaveClass(/pending/)
  await expect(popup(page).locator("#accept")).toBeVisible()
  return (await popup(page).locator("#suggestion").textContent())!.trim()
}

test("switching style in the popup rewrites the suggestion and is remembered for the chat", async ({ page }) => {
  await openWhatsApp(page)
  const box = page.locator("footer [contenteditable]")
  await box.pressSequentially(HARSH)
  await expect(popup(page)).toBeVisible()
  await expect(styleChip(page, "casual")).toHaveAttribute("aria-pressed", "true")
  const casual = await suggestion(page)

  await styleChip(page, "formal").click()
  await expect(styleChip(page, "formal")).toHaveAttribute("aria-pressed", "true")
  await expect(popup(page).locator("#explanation")).toHaveClass(/pending/)
  const formal = await suggestion(page)
  expect(formal).not.toBe(casual)

  // The next flag in this chat starts in Formal
  await page.locator('[data-icon="send"]').click()
  await box.pressSequentially(HARSH)
  await expect(popup(page)).toBeVisible()
  await expect(styleChip(page, "formal")).toHaveAttribute("aria-pressed", "true")
})

test("the default style from Settings is used for new flags", async ({ context, extensionId, page }) => {
  const toolbar = await context.newPage()
  await toolbar.goto(`chrome-extension://${extensionId}/options.html#general`)
  await toolbar.locator('#style [data-style="direct"]').click()
  await expect(toolbar.locator('#style [data-style="direct"]')).toHaveAttribute("aria-checked", "true")
  await expect(toolbar.locator("#styleHint")).toContainText("Short and clear")

  await page.bringToFront()
  await openWhatsApp(page)
  await page.locator("footer [contenteditable]").pressSequentially(HARSH)
  await expect(popup(page)).toBeVisible()
  await expect(styleChip(page, "direct")).toHaveAttribute("aria-pressed", "true")
})

async function chatContextOn(worker: Worker) {
  await worker.evaluate(async () => {
    const { chrome } = globalThis as unknown as { chrome: typeof import("wxt/browser").browser }
    const { settings } = await chrome.storage.sync.get("settings")
    await chrome.storage.sync.set({ settings: { ...(settings as object), chatContext: true, chatContextOffered: true } })
  })
}

test("a chat remembered as formal starts in Formal (Plan 14.3)", async ({ page, worker }) => {
  await chatContextOn(worker)
  await openWhatsApp(page)
  await page.evaluate(() => {
    const w = window as unknown as { addIncoming(t: string): void; addOutgoing(t: string): void }
    w.addOutgoing("Dear Ms. Taylor, I would like to ask about the essay deadline.")
    w.addIncoming("Hello, the deadline is Friday. Kind regards, Ms. Taylor")
    w.addOutgoing("Thank you for letting me know. Kind regards.")
    w.addIncoming("You are welcome. Best regards, Ms. Taylor")
    w.addOutgoing("Dear Ms. Taylor, could I also ask about the reading list?")
    w.addIncoming("Of course. I will send it tomorrow. Kind regards.")
  })

  await page.locator("footer [contenteditable]").pressSequentially(HARSH)
  await expect(popup(page)).toBeVisible()
  await expect(styleChip(page, "formal")).toHaveAttribute("aria-pressed", "true")
})

test("the sensitivity from Settings goes with each check", async ({ context, extensionId, page, worker }) => {
  const toolbar = await context.newPage()
  await toolbar.goto(`chrome-extension://${extensionId}/options.html#general`)
  await expect(toolbar.locator('#sensitivity [data-sensitivity="balanced"]')).toHaveAttribute("aria-checked", "true")
  await toolbar.locator('#sensitivity [data-sensitivity="strict"]').click()
  await expect(toolbar.locator('#sensitivity [data-sensitivity="strict"]')).toHaveAttribute("aria-checked", "true")
  await expect(toolbar.locator("#sensitivityHint")).toContainText("cold or curt")

  const turns = await recordModelRequests(worker)
  await page.bringToFront()
  await openWhatsApp(page)
  await page.locator("footer [contenteditable]").pressSequentially("see you at 5 then")
  await expect.poll(async () => (await turns()).some(t => t.includes("STRICT checking"))).toBe(true)
})
