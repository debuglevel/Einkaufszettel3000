/**
 * Technik view acceptance (TODO Task 1, SPEC §8.9): two separate browser
 * contexts against the local test relay must show one connected peer and a
 * last sync time that only changes after a real data exchange.
 */
import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { startTestRelay } from './relay'
import type { TestRelay } from './relay'

const PAIR_SECRET = '0123456789abcdef0123456789abcdef'

let relay: TestRelay

test.beforeEach(async () => {
  relay = await startTestRelay()
})

test.afterEach(async () => {
  await relay.close()
})

/** Opens the app with the local relay and the shared pairing secret, on the Technik tab. */
async function openTechnik(context: BrowserContext): Promise<Page> {
  await context.addInitScript(({ secret, relayUrl }) => {
    localStorage.setItem('einkaufszettel3000.live.pairSecret', secret)
    localStorage.setItem('einkaufszettel3000.live.relays', JSON.stringify([relayUrl]))
  }, { secret: PAIR_SECRET, relayUrl: relay.url })
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('button', { name: 'Technik' }).click()
  return page
}

test('two contexts show one peer and a real last sync time', async ({ browser }) => {
  const contextA = await browser.newContext()
  const contextB = await browser.newContext()
  const pageA = await openTechnik(contextA)
  const pageB = await openTechnik(contextB)

  await expect(pageA.getByTestId('peer-count')).toHaveText('2')
  await expect(pageB.getByTestId('peer-count')).toHaveText('2')
  // Both sides connect to the local relay only.
  await expect(pageA.getByTestId('relay-states')).toContainText(relay.url)
  // Each side lists itself and the other device by its shortened key.
  const keyA = await pageA.getByTestId('device-key').textContent()
  const keyB = await pageB.getByTestId('device-key').textContent()
  await expect(pageA.getByTestId('peer-list')).toContainText('(dieses Gerät)')
  await expect(pageA.getByTestId('peer-list')).toContainText(keyB ?? '')
  await expect(pageB.getByTestId('peer-list')).toContainText('(dieses Gerät)')
  await expect(pageB.getByTestId('peer-list')).toContainText(keyA ?? '')

  // The initial history exchange is a real data exchange, so a time appears.
  await expect(pageA.getByTestId('last-sync')).not.toHaveText('nie')
  await expect(pageB.getByTestId('last-sync')).not.toHaveText('nie')
  await pageA.waitForTimeout(2000)
  const beforeA = await pageA.getByTestId('last-sync').textContent()
  const beforeB = await pageB.getByTestId('last-sync').textContent()

  // "Jetzt synchronisieren" only exchanges version vectors: nothing new, same time.
  await pageA.getByRole('button', { name: 'Jetzt synchronisieren' }).click()
  await pageA.waitForTimeout(2000)
  await expect(pageA.getByTestId('last-sync')).toHaveText(beforeA ?? '')
  await expect(pageB.getByTestId('last-sync')).toHaveText(beforeB ?? '')

  // "Neu verbinden" re-joins the room; still no new data.
  await pageA.getByRole('button', { name: 'Neu verbinden' }).click()
  await expect(pageA.getByTestId('peer-count')).toHaveText('2')
  await expect(pageB.getByTestId('peer-count')).toHaveText('2')
  await pageA.waitForTimeout(2000)
  await expect(pageA.getByTestId('last-sync')).toHaveText(beforeA ?? '')

  // A real change on context A reaches context B and updates B's last sync time.
  await pageA.getByRole('button', { name: 'Liste' }).click()
  await pageA.getByLabel('Artikel hinzufügen').fill('Milch')
  await pageA.getByRole('button', { name: 'Hinzufügen' }).click()
  await expect(pageB.getByTestId('last-sync')).not.toHaveText(beforeB ?? '')

  await contextA.close()
  await contextB.close()
})
