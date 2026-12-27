import { describe, it, expect } from 'vitest'
import { formatHlc, MAX_CLOCK_SKEW_MS } from './hlc'
import { foldOps } from './fold'
import type { OpBody, SignedOp } from './types'
import {
  createTestDevice,
  makeChatMessageOp,
  makeItemCheckOp,
  makeItemCreateOp,
  makeItemDeleteOp,
  makeItemRestoreOp,
  makeItemUncheckOp,
  makeItemUpdateOp,
  makeListCreateOp,
  makeListDeleteOp,
  signTestOp,
  TEST_GROUP_ID,
  TEST_NOW_MS,
  TEST_WALL_MS,
} from './testing'
/** Deterministic Fisher-Yates shuffle so the test is reproducible. */
function shuffled<T>(items: T[], seed: number): T[] {
  const copy = [...items]
  let state = seed
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31
    const swapIndex = state % (index + 1)
    const temporary = copy[index]
    copy[index] = copy[swapIndex]
    copy[swapIndex] = temporary
  }
  return copy
}

function buildScenario(): { ops: SignedOp[]; alicePub: string; bobPub: string } {
  const alice = createTestDevice()
  const bob = createTestDevice()
  const bobNoteUpdate = signTestOp(
    {
      groupId: TEST_GROUP_ID,
      seq: 2,
      hlc: formatHlc(TEST_WALL_MS + 1, 0, bob.devicePub),
      type: 'item.update',
      payload: { itemId: 'item-1', fields: { note: 'Bio' } },
    },
    bob,
  )
  const ops: SignedOp[] = [
    makeListCreateOp(alice, 1, 0, 'list-1', 'Einkauf'),
    makeItemCreateOp(alice, 2, 1, 'item-1', 'list-1', 'Milch'),
    makeListCreateOp(bob, 1, 0, 'list-2', 'Fest'),
    makeItemUpdateOp(alice, 3, 2, 'item-1', { name: 'Hafermilch' }),
    bobNoteUpdate,
    makeItemCheckOp(alice, 4, 3, 'item-1'),
    makeChatMessageOp(bob, 3, 2, 'msg-1', 'Hallo!'),
    makeItemUncheckOp(alice, 5, 4, 'item-1'),
    makeItemDeleteOp(alice, 6, 5, 'item-1'),
    makeItemRestoreOp(alice, 7, 6, 'item-1'),
    makeItemCreateOp(bob, 4, 3, 'item-2', 'list-2', 'Limonade'),
    makeListDeleteOp(alice, 8, 7, 'list-2'),
  ]
  return { ops, alicePub: alice.devicePub, bobPub: bob.devicePub }
}

describe('foldOps: commutative and idempotent (SPEC §4.2)', () => {
  const { ops, alicePub, bobPub } = buildScenario()

  it('gives an identical state for shuffled input', () => {
    const baseline = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS)
    expect(baseline.rejected).toEqual([])
    expect(baseline.quarantined).toEqual([])
    const permutations = [
      [...ops].reverse(),
      shuffled(ops, 1),
      shuffled(ops, 2),
      shuffled(ops, 42),
      shuffled(ops, 999),
    ]
    for (const permutation of permutations) {
      const result = foldOps(permutation, TEST_GROUP_ID, TEST_NOW_MS)
      expect(result.state).toEqual(baseline.state)
      expect(result.rejected).toEqual(baseline.rejected)
    }
  })

  it('gives an identical state for duplicated input', () => {
    const baseline = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS)
    const withDuplicates = [...ops, ...ops, ops[0], ops[ops.length - 1]]
    const result = foldOps(withDuplicates, TEST_GROUP_ID, TEST_NOW_MS)
    expect(result.state).toEqual(baseline.state)
  })

  it('produces the expected scenario state', () => {
    const { state } = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS)
    expect(Object.keys(state.lists).sort()).toEqual(['list-1', 'list-2'])
    expect(state.lists['list-1']).toEqual({
      listId: 'list-1',
      name: 'Einkauf',
      emoji: null,
      color: null,
      deleted: false,
      lastHlc: formatHlc(TEST_WALL_MS, 0, alicePub),
    })
    expect(state.lists['list-2'].deleted).toBe(true)
    expect(state.items['item-1'].name).toBe('Hafermilch')
    expect(state.items['item-1'].note).toBe('Bio')
    expect(state.items['item-1'].done).toBe(false)
    expect(state.items['item-1'].deleted).toBe(false)
    expect(state.items['item-1'].createdDevicePub).toBe(alicePub)
    expect(state.items['item-2'].name).toBe('Limonade')
    expect(state.items['item-2'].createdDevicePub).toBe(bobPub)
    expect(state.chatMessages['msg-1']).toEqual({
      messageId: 'msg-1',
      authorDevicePub: bobPub,
      text: 'Hallo!',
      hlc: formatHlc(TEST_WALL_MS, 2, bobPub),
      createdAtMs: TEST_NOW_MS,
    })
  })
})

describe('foldOps: last writer wins per field (SPEC §4.2)', () => {
  it('keeps concurrent updates of different fields from different devices', () => {
    const alice = createTestDevice()
    const bob = createTestDevice()
    const bobNoteUpdate = signTestOp(
      {
        groupId: TEST_GROUP_ID,
        seq: 1,
        hlc: formatHlc(TEST_WALL_MS + 1, 0, bob.devicePub),
        type: 'item.update',
        payload: { itemId: 'item-1', fields: { note: 'Bio' } },
      },
      bob,
    )
    const ops = [
      makeItemCreateOp(alice, 1, 0, 'item-1', 'list-1', 'Milch'),
      makeItemUpdateOp(alice, 2, 1, 'item-1', { name: 'Hafermilch' }),
      bobNoteUpdate,
    ]
    const forward = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    const backward = foldOps([...ops].reverse(), TEST_GROUP_ID, TEST_NOW_MS).state
    expect(forward).toEqual(backward)
    expect(forward.items['item-1'].name).toBe('Hafermilch')
    expect(forward.items['item-1'].note).toBe('Bio')
  })

  it('lets the later HLC win the same field, independent of arrival order', () => {
    const alice = createTestDevice()
    const bob = createTestDevice()
    const aliceOp = makeItemCreateOp(alice, 1, 0, 'item-1', 'list-1', 'Milch')
    // Bob wrote later: his wall clock is 10 ms ahead of Alice's.
    const bobRename = signTestOp(
      {
        groupId: TEST_GROUP_ID,
        seq: 1,
        hlc: formatHlc(TEST_WALL_MS + 10, 0, bob.devicePub),
        type: 'item.update',
        payload: { itemId: 'item-1', fields: { name: 'Hafermilch' } },
      },
      bob,
    )
    const { state: bobLater } = foldOps([bobRename, aliceOp], TEST_GROUP_ID, TEST_NOW_MS)
    expect(bobLater.items['item-1'].name).toBe('Hafermilch')
    const { state: arrivalOrderIrrelevant } = foldOps([aliceOp, bobRename], TEST_GROUP_ID, TEST_NOW_MS)
    expect(arrivalOrderIrrelevant.items['item-1'].name).toBe('Hafermilch')
  })

  it('treats done and deleted as ordinary fields (SPEC §4.2)', () => {
    const alice = createTestDevice()
    const ops = [
      makeItemCreateOp(alice, 1, 0, 'item-1', 'list-1', 'Milch'),
      makeItemCheckOp(alice, 2, 1, 'item-1'),
      makeItemUncheckOp(alice, 3, 2, 'item-1'),
      makeItemDeleteOp(alice, 4, 3, 'item-1'),
      makeItemRestoreOp(alice, 5, 4, 'item-1'),
    ]
    const { state } = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS)
    expect(state.items['item-1'].done).toBe(false)
    expect(state.items['item-1'].deleted).toBe(false)
    const partial = foldOps(ops.slice(0, 4), TEST_GROUP_ID, TEST_NOW_MS).state
    expect(partial.items['item-1'].done).toBe(false)
    expect(partial.items['item-1'].deleted).toBe(true)
  })

  it('skips updates for unknown items without rejecting them', () => {
    const alice = createTestDevice()
    const orphanUpdate = makeItemUpdateOp(alice, 1, 0, 'missing-item', { name: 'Unbekannt' })
    const result = foldOps([orphanUpdate], TEST_GROUP_ID, TEST_NOW_MS)
    expect(result.state.items).toEqual({})
    expect(result.rejected).toEqual([])
  })
})

describe('foldOps: rejection and quarantine', () => {
  it('rejects a bad signature without poisoning the state', () => {
    const alice = createTestDevice()
    const valid = [
      makeItemCreateOp(alice, 1, 0, 'item-1', 'list-1', 'Milch'),
      makeItemCheckOp(alice, 2, 1, 'item-1'),
    ]
    // An op that is not part of the valid set, so deduplication by event id
    // cannot swallow it before validation; its signature is broken.
    const forged = makeChatMessageOp(alice, 3, 2, 'msg-forged', 'manipuliert')
    const tampered: SignedOp = { ...forged, sig: 'ff'.repeat(64) }
    const result = foldOps([...valid, tampered], TEST_GROUP_ID, TEST_NOW_MS)
    expect(result.rejected).toEqual([{ eventId: tampered.id, reason: 'bad-signature' }])
    const clean = foldOps(valid, TEST_GROUP_ID, TEST_NOW_MS)
    expect(result.state).toEqual(clean.state)
  })

  it('quarantines ops more than 24 h in the future instead of applying them', () => {
    const alice = createTestDevice()
    const futureOp = signTestOp(
      {
        groupId: TEST_GROUP_ID,
        seq: 1,
        hlc: formatHlc(TEST_NOW_MS + MAX_CLOCK_SKEW_MS + 5_000, 0, alice.devicePub),
        type: 'item.create',
        payload: { itemId: 'item-future', listId: 'list-1', name: 'Milch', qty: { amount: 1, unit: 'Stk' }, categoryId: 'category-1' },
      },
      alice,
    )
    const result = foldOps([futureOp], TEST_GROUP_ID, TEST_NOW_MS)
    expect(result.quarantined).toEqual([futureOp])
    expect(result.state.items).toEqual({})
    expect(result.rejected).toEqual([])
  })
})

describe('foldOps: item.update clears atHome', () => {
  it('accepts null for the noch-zuhause quantity (Speichern flow)', () => {
    const device = createTestDevice()
    const create = signTestOp(
      { groupId: TEST_GROUP_ID, seq: 1, hlc: formatHlc(TEST_WALL_MS, 0, device.devicePub), type: 'item.create', payload: { itemId: 'item-1', listId: 'list-1', name: 'Milch', qty: { amount: 2, unit: 'Stk' }, categoryId: 'milch-kaez' } },
      device,
    )
    const setAtHome = signTestOp(
      { groupId: TEST_GROUP_ID, seq: 2, hlc: formatHlc(TEST_WALL_MS, 1, device.devicePub), type: 'item.update', payload: { itemId: 'item-1', fields: { atHome: { amount: 1, unit: 'Stk' } } } },
      device,
    )
    const clear = signTestOp(
      { groupId: TEST_GROUP_ID, seq: 3, hlc: formatHlc(TEST_WALL_MS, 2, device.devicePub), type: 'item.update', payload: { itemId: 'item-1', fields: { atHome: null } } },
      device,
    )
    const state = foldOps([create, setAtHome, clear], TEST_GROUP_ID, TEST_NOW_MS).state
    expect(state.items['item-1']?.atHome).toBeNull()
  })
})

describe('foldOps: item symbol', () => {
  it('sets the symbol on create, changes and clears it on update', () => {
    const device = createTestDevice()
    const bodies: OpBody[] = [
      {
        groupId: TEST_GROUP_ID,
        seq: 1,
        hlc: formatHlc(TEST_WALL_MS, 0, device.devicePub),
        type: 'item.create',
        payload: { itemId: 'item-1', listId: 'list-1', name: 'Milch', qty: { amount: 1, unit: 'Stk' }, categoryId: 'milch-kaez', symbol: { kind: 'emoji', emoji: '\u{1F95B}' } },
      },
      {
        groupId: TEST_GROUP_ID,
        seq: 2,
        hlc: formatHlc(TEST_WALL_MS, 1, device.devicePub),
        type: 'item.update',
        payload: { itemId: 'item-1', fields: { symbol: { kind: 'emoji', emoji: '\u{1F968}' } } },
      },
    ]
    const state = foldOps(bodies.map((body) => signTestOp(body, device)), TEST_GROUP_ID, TEST_NOW_MS).state
    expect(state.items['item-1']?.symbol).toEqual({ kind: 'emoji', emoji: '\u{1F968}' })

    const clear = signTestOp(
      { groupId: TEST_GROUP_ID, seq: 3, hlc: formatHlc(TEST_WALL_MS, 2, device.devicePub), type: 'item.update', payload: { itemId: 'item-1', fields: { symbol: null } } },
      device,
    )
    const cleared = foldOps([signTestOp(bodies[0]!, device), clear], TEST_GROUP_ID, TEST_NOW_MS).state
    expect(cleared.items['item-1']?.symbol).toBeNull()
  })
})

describe('foldOps: list.update renames a list', () => {
  it('changes the name and keeps emoji, color and deletion state', () => {
    const device = createTestDevice()
    const bodies: OpBody[] = [
      {
        groupId: TEST_GROUP_ID,
        seq: 1,
        hlc: formatHlc(TEST_WALL_MS, 0, device.devicePub),
        type: 'list.create',
        payload: { listId: 'list-1', name: 'Einkauf', emoji: '\u{1F6D2}', color: '#2563eb' },
      },
      {
        groupId: TEST_GROUP_ID,
        seq: 2,
        hlc: formatHlc(TEST_WALL_MS, 1, device.devicePub),
        type: 'list.update',
        payload: { listId: 'list-1', name: 'Wocheneinkauf' },
      },
    ]
    const state = foldOps(bodies.map((body) => signTestOp(body, device)), TEST_GROUP_ID, TEST_NOW_MS).state
    expect(state.lists['list-1']).toMatchObject({ name: 'Wocheneinkauf', emoji: '\u{1F6D2}', color: '#2563eb', deleted: false })
  })
})

describe('foldOps: remaining op types', () => {
  it('applies profile, device, category and availability ops', () => {
    const alice = createTestDevice()
    const bodies: OpBody[] = [
      {
        groupId: TEST_GROUP_ID,
        seq: 1,
        hlc: formatHlc(TEST_WALL_MS, 0, alice.devicePub),
        type: 'profile.set',
        payload: { memberId: 'member-1', name: 'Anna' },
      },
      {
        groupId: TEST_GROUP_ID,
        seq: 2,
        hlc: formatHlc(TEST_WALL_MS, 1, alice.devicePub),
        type: 'profile.set',
        payload: { memberId: 'member-1', avatar: '🦊' },
      },
      {
        groupId: TEST_GROUP_ID,
        seq: 3,
        hlc: formatHlc(TEST_WALL_MS, 2, alice.devicePub),
        type: 'device.rename',
        payload: { devicePub: alice.devicePub, name: 'Smartphone' },
      },
      {
        groupId: TEST_GROUP_ID,
        seq: 4,
        hlc: formatHlc(TEST_WALL_MS, 3, alice.devicePub),
        type: 'category.override',
        payload: { nameKey: 'lachs', categoryId: 'category-fisch' },
      },
      {
        groupId: TEST_GROUP_ID,
        seq: 5,
        hlc: formatHlc(TEST_WALL_MS, 4, alice.devicePub),
        type: 'availability.set',
        payload: {
          nameKey: 'lachs',
          chainId: 'rewe',
          status: 'available' as const,
          price: { value: 4.99, currency: 'EUR' as const, observedAt: '2023-11-14T22:13:20Z' },
        },
      },
    ]
    const ops = bodies.map((body) => signTestOp(body, alice))
    const { state } = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS)
    expect(state.profiles['member-1']).toEqual({ memberId: 'member-1', name: 'Anna', avatar: '🦊' })
    expect(state.deviceNames[alice.devicePub]).toBe('Smartphone')
    expect(state.categoryOverrides['lachs']).toBe('category-fisch')
    expect(state.availability['lachs']?.['rewe']).toEqual({
      nameKey: 'lachs',
      chainId: 'rewe',
      storeId: null,
      status: 'available',
      price: { value: 4.99, currency: 'EUR', observedAt: '2023-11-14T22:13:20Z' },
      aisleHint: null,
      observedHlc: formatHlc(TEST_WALL_MS, 4, alice.devicePub),
    })
  })
})
