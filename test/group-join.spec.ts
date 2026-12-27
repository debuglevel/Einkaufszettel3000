/**
 * TODO Task 2 acceptance: context B joins via the link, A confirms, B sees the
 * history; a third context without approval receives nothing.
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

test('join via link delivers the history; an unapproved context receives nothing', async ({ browser }) => {
  const contextA: BrowserContext = await browser.newContext()
  const contextB: BrowserContext = await browser.newContext()
  const contextC: BrowserContext = await browser.newContext()
  await useLocalRelay(contextA, relay.url)
  await useLocalRelay(contextB, relay.url)
  await useLocalRelay(contextC, relay.url)

  // A: first device — bootstraps the group, adds history, creates an invite.
  const pageA = await openApp(contextA)
  await addItem(pageA, 'Milch')
  const link = await createDeviceInvite(pageA)

  // B: joins via the link and waits for the manual confirmation.
  const pageB = await openApp(contextB, `/#/join/${link.split('#/join/')[1]}`)
  await requestJoin(pageB, link, 'Laptop')

  // C: also requests with the same link but is never approved.
  const pageC = await openApp(contextC, `/#/join/${link.split('#/join/')[1]}`)
  await requestJoin(pageC, link, 'Tablet')

  // A: confirms B (the request for 'Laptop'), not C ('Tablet').
  const approveB = pageA.locator('li', { hasText: 'Laptop' }).getByRole('button', { name: 'Annehmen' })
  await approveB.waitFor({ timeout: 60_000 })
  await approveB.click()
  await expect(pageA.getByText('Beitritt bestätigt.')).toBeVisible()

  // B: becomes a member and receives A's history.
  await finishJoin(pageB)
  await expect(pageB.getByText('Milch')).toBeVisible({ timeout: 60_000 })

  // C: receives nothing — still waiting, never joined.
  await pageC.waitForTimeout(8000)
  await expect(pageC.getByText('Du bist der Gruppe beigetreten.')).toHaveCount(0)
  await expect(pageC.getByText('Milch')).toHaveCount(0)

  await contextA.close()
  await contextB.close()
  await contextC.close()
})
