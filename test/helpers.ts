/** Shared setup for the Playwright acceptance tests (SPEC §14). */
import type { BrowserContext, Page } from '@playwright/test'

/** The app reads its relay list from localStorage (overridable, SPEC §14). */
export async function useLocalRelay(context: BrowserContext, relayUrl: string): Promise<void> {
  await context.addInitScript((url) => {
    localStorage.setItem('einkaufszettel3000.live.relays', JSON.stringify([url]))
  }, relayUrl)
}

export async function openApp(context: BrowserContext, path = '/'): Promise<Page> {
  const page = await context.newPage()
  await page.goto(path)
  return page
}

/** Opens the Gruppe tab and creates a device invite; returns the join link. */
export async function createDeviceInvite(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Gruppe' }).click()
  await page.getByRole('button', { name: 'ein weiteres Gerät von mir hinzufügen' }).click()
  const linkElement = page.getByText(/#\/join\//).first()
  await linkElement.waitFor({ timeout: 30_000 })
  const text = (await linkElement.textContent()) ?? ''
  const match = text.match(/#\/join\/[A-Za-z0-9_-]+/)
  if (match === null) throw new Error(`no join link found in: ${text}`)
  const base = await page.evaluate(() => `${window.location.origin}${window.location.pathname}`)
  return `${base}${match[0]}`
}

/** Opens a join link and submits the join request; resolves while still pending. */
export async function requestJoin(page: Page, link: string, deviceName: string): Promise<void> {
  await page.goto(link)
  await page.getByLabel('Gerätename').fill(deviceName)
  await page.getByRole('button', { name: 'Beitritt anfragen' }).click()
  await page.getByText('Warte auf Bestätigung').first().waitFor({ timeout: 30_000 })
}

/** Waits until the joiner was approved and returns to the app. */
export async function finishJoin(page: Page): Promise<void> {
  await page.getByText(/Du bist der Gruppe .* beigetreten\./).waitFor({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Weiter zur App' }).click()
}

/** Adds a shopping item on the list tab. */
export async function addItem(page: Page, name: string): Promise<void> {
  await page.getByLabel('Artikel hinzufügen').fill(name)
  await page.getByRole('button', { name: 'Hinzufügen' }).click()
}
