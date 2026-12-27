/**
 * Technik view acceptance (TODO Task 1, SPEC §8.9), now with the Task 2 join
 * flow as the setup: two devices sync after B joined via the invite link.
 */
import { expect, test } from '@playwright/test'
import type { BrowserContext } from '@playwright/test'
import { startTestRelay } from './relay'
import type { TestRelay } from './relay'
import { addItem, createDeviceInvite, finishJoin, openApp, requestJoin, useLocalRelay } from './helpers'

let relay: TestRelay

test.beforeEach(async () => {
  relay = await startTestRelay()
})

test.afterEach(async () => {
  await relay.close()
})

test('two joined contexts show peers and a real last sync time', async ({ browser }) => {
  const contextA: BrowserContext = await browser.newContext()
  const contextB: BrowserContext = await browser.newContext()
  await useLocalRelay(contextA, relay.url)
  await useLocalRelay(contextB, relay.url)

  const pageA = await openApp(contextA)
  const link = await createDeviceInvite(pageA)
  const pageB = await openApp(contextB, `/#/join/${link.split('#/join/')[1]}`)
  await requestJoin(pageB, link, 'Laptop')
  const approve = pageA.locator('li', { hasText: 'Laptop' }).getByRole('button', { name: 'Annehmen' })
  await approve.waitFor({ timeout: 60_000 })
  await approve.click()
  await finishJoin(pageB)

  // B creates a real data exchange: its item reaches A via live sync.
  await pageB.getByRole('button', { name: 'Liste' }).click()
  await addItem(pageB, 'Käse')
  await pageA.getByRole('button', { name: 'Liste' }).click()
  await expect(pageA.getByText('Käse')).toBeVisible({ timeout: 60_000 })

  // Both devices show two connected devices (this one + the other).
  await pageA.getByRole('button', { name: 'Technik' }).click()
  await pageB.getByRole('button', { name: 'Technik' }).click()
  await expect(pageA.getByTestId('peer-count')).toHaveText('2', { timeout: 60_000 })
  await expect(pageB.getByTestId('peer-count')).toHaveText('2')
  // Both sides connect to the local relay only.
  await expect(pageA.getByTestId('relay-states')).toContainText(relay.url)
  // Each side lists itself and the other device by its 4-character key.
  const keyA = await pageA.getByTestId('device-key').textContent()
  const keyB = await pageB.getByTestId('device-key').textContent()
  await expect(pageA.getByTestId('peer-list')).toContainText('(dieses Gerät)')
  await expect(pageA.getByTestId('peer-list')).toContainText(keyB ?? '')
  await expect(pageB.getByTestId('peer-list')).toContainText(keyA ?? '')

  // The initial history exchange is a real data exchange, so a time appears.
  // The exchange can take a while on a loaded machine; give it a generous window.
  await expect(pageA.getByTestId('last-sync')).not.toHaveText('nie', { timeout: 60_000 })
  await expect(pageB.getByTestId('last-sync')).not.toHaveText('nie', { timeout: 60_000 })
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
  await pageA.waitForTimeout(2000)
  await expect(pageA.getByTestId('last-sync')).toHaveText(beforeA ?? '')

  // A real change on context A reaches context B and updates B's last sync time.
  await pageA.getByRole('button', { name: 'Liste' }).click()
  await addItem(pageA, 'Butter')
  await expect(pageB.getByTestId('last-sync')).not.toHaveText(beforeB ?? '')

  // The activity log shows who did what (SPEC §13).
  await pageA.getByRole('button', { name: 'Technik' }).click()
  await pageA.getByText(/^Log \(/).click()
  await expect(pageA.getByText(/hat „Butter“ hinzugefügt/)).toBeVisible({ timeout: 30_000 })

  await contextA.close()
  await contextB.close()
})
