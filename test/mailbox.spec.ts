/**
 * TODO Task 3 acceptance: A adds an item and closes the app; B (already a
 * member) opens later and receives the item through the Nostr mailbox.
 * The local test relay (SPEC §14) is the only relay contacted.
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

test('A adds an item and closes; B opens and receives it via the mailbox', async ({ browser }) => {
  const contextA: BrowserContext = await browser.newContext()
  const contextB: BrowserContext = await browser.newContext()
  await useLocalRelay(contextA, relay.url)
  await useLocalRelay(contextB, relay.url)

  // Setup: A bootstraps the group, B joins via the link (Task 2 flow).
  const pageA = await openApp(contextA)
  await addItem(pageA, 'Milch')
  const link = await createDeviceInvite(pageA)
  const pageB = await openApp(contextB, `/#/join/${link.split('#/join/')[1]}`)
  await requestJoin(pageB, link, 'Laptop')
  const approve = pageA.locator('li', { hasText: 'Laptop' }).getByRole('button', { name: 'Annehmen' })
  await approve.waitFor({ timeout: 60_000 })
  await approve.click()
  await finishJoin(pageB)
  await expect(pageB.getByText('Milch')).toBeVisible({ timeout: 60_000 })

  // B closes the app (page closed, context storage persists).
  await pageB.close()

  // A adds the item (A is still on the Gruppe tab); the mailbox publishes it
  // after the 5 s debounce — wait for a NEW kind-30078 event (the start publish
  // carried only control entries).
  const mailboxEventsBefore = relay.events.filter((event) => event.kind === 30078).length
  await pageA.getByRole('button', { name: 'Liste' }).click()
  await addItem(pageA, 'Butter')
  await expect
    .poll(async () => relay.events.filter((event) => event.kind === 30078).length, { timeout: 30_000 })
    .toBeGreaterThan(mailboxEventsBefore)
  // A closes as well: B must receive everything from the mailbox alone.
  await pageA.waitForTimeout(1000)
  await pageA.close()

  // B opens again: the mailbox read on start delivers the new item.
  const pageB2 = await openApp(contextB)
  await expect(pageB2.getByText('Butter')).toBeVisible({ timeout: 60_000 })

  await contextA.close()
  await contextB.close()
})
