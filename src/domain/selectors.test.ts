import { describe, it, expect } from 'vitest'
import { foldOps } from './fold'
import { formatHlc } from './hlc'
import {
  selectList,
  selectOpenItems,
  selectCheckedItems,
  selectRecentlyCheckedItems,
  selectChatMessages,
  selectLastChatMessageHlc,
  selectUnreadChatCount,
  chatTimeAgoLabel,
} from './selectors'
import {
  createTestDevice,
  makeItemCheckOp,
  makeItemCreateOp,
  makeItemDeleteOp,
  makeListCreateOp,
  makeListDeleteOp,
  makeChatMessageOp,
  signTestOp,
  testHlc,
  TEST_GROUP_ID,
  TEST_NOW_MS,
  TEST_WALL_MS,
} from './testing'

describe('selectList', () => {
  it('returns the list when it exists and is not deleted', () => {
    const device = createTestDevice()
    const ops = [makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf')]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectList(state, 'list-1')?.name).toBe('Einkauf')
  })

  it('returns null for a deleted or unknown list', () => {
    const device = createTestDevice()
    const ops = [makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'), makeListDeleteOp(device, 2, 1, 'list-1')]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectList(state, 'list-1')).toBeNull()
    expect(selectList(state, 'unknown')).toBeNull()
  })
})

describe('selectOpenItems', () => {
  it('returns open items in creation order', () => {
    const device = createTestDevice()
    const ops = [
      makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'),
      makeItemCreateOp(device, 2, 1, 'item-1', 'list-1', 'Milch'),
      makeItemCreateOp(device, 3, 2, 'item-2', 'list-1', 'Brot'),
    ]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectOpenItems(state, 'list-1').map((item) => item.name)).toEqual(['Milch', 'Brot'])
  })

  it('excludes done and deleted items and other lists', () => {
    const device = createTestDevice()
    const ops = [
      makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'),
      makeItemCreateOp(device, 2, 1, 'item-1', 'list-1', 'Milch'),
      makeItemCreateOp(device, 3, 2, 'item-2', 'list-1', 'Brot'),
      makeItemCreateOp(device, 4, 3, 'item-3', 'list-1', 'Käse'),
      makeItemCheckOp(device, 5, 4, 'item-1'),
      makeItemDeleteOp(device, 6, 5, 'item-2'),
    ]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectOpenItems(state, 'list-1').map((item) => item.name)).toEqual(['Käse'])
    expect(selectRecentlyCheckedItems(state, 'list-1').map((item) => item.name)).toEqual(['Milch'])
  })
})


describe('selectCheckedItems', () => {
  it('returns all checked items of a list, most recently checked first, excluding deleted and other lists', () => {
    const device = createTestDevice()
    const ops = [
      makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'),
      makeListCreateOp(device, 2, 1, 'list-2', 'Andere'),
      makeItemCreateOp(device, 3, 2, 'item-1', 'list-1', 'Milch'),
      makeItemCreateOp(device, 4, 3, 'item-2', 'list-1', 'Kaese'),
      makeItemCreateOp(device, 5, 4, 'item-3', 'list-1', 'Brot'),
      makeItemCreateOp(device, 6, 5, 'item-4', 'list-2', 'Andere Artikel'),
      // Milch is checked first, Kaese later: newest first puts Kaese before Milch.
      makeItemCheckOp(device, 7, 6, 'item-1'),
      makeItemCheckOp(device, 8, 7, 'item-2'),
      makeItemCheckOp(device, 9, 8, 'item-4'),
    ]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectCheckedItems(state, 'list-1').map((item) => item.name)).toEqual(['Kaese', 'Milch'])
  })
})

describe('selectChatMessages', () => {
  it('returns an empty array when there are no chat messages', () => {
    const state = foldOps([], TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectChatMessages(state)).toEqual([])
    expect(selectLastChatMessageHlc(state)).toBeNull()
  })

  it('resolves author name/avatar from profiles and device names and sorts oldest first', () => {
    const alice = createTestDevice()
    const bob = createTestDevice()
    // Alice writes a message later than Bob (higher HLC counter at the same wall time).
    const bobMessage = makeChatMessageOp(bob, 2, 0, 'msg-1', 'Hallo!')
    const aliceMessage = makeChatMessageOp(alice, 3, 1, 'msg-2', 'Servus!')
    const renameBob = signTestOp(
      { groupId: TEST_GROUP_ID, seq: 1, hlc: formatHlc(TEST_WALL_MS, 0, bob.devicePub), type: 'device.rename', payload: { devicePub: bob.devicePub, name: 'Bob' } },
      bob,
    )
    const ops = [renameBob, bobMessage, aliceMessage]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    const messages = selectChatMessages(state)
    expect(messages.map((m) => [m.messageId, m.authorName, m.authorDevicePub])).toEqual([
      ['msg-1', 'Bob', bob.devicePub],
      ['msg-2', 'Unbekannt', alice.devicePub],
    ])
  })

  it('resolves the profile name via the device-to-member mapping (chat label "Name (Gerät)")', () => {
    const bob = createTestDevice()
    const renameDevice = signTestOp(
      { groupId: TEST_GROUP_ID, seq: 1, hlc: formatHlc(TEST_WALL_MS, 0, bob.devicePub), type: 'device.rename', payload: { devicePub: bob.devicePub, name: 'Bobs Handy' } },
      bob,
    )
    const setProfile = signTestOp(
      { groupId: TEST_GROUP_ID, seq: 2, hlc: formatHlc(TEST_WALL_MS, 1, bob.devicePub), type: 'profile.set', payload: { memberId: 'member-bob', name: 'Bobby' } },
      bob,
    )
    const message = makeChatMessageOp(bob, 2, 0, 'msg-1', 'Hallo!')
    const state = foldOps([renameDevice, setProfile, message], TEST_GROUP_ID, TEST_NOW_MS).state

    // Without the control-chain mapping the profile cannot be reached: the device name is the fallback.
    const withoutMap = selectChatMessages(state)
    expect(withoutMap[0]!.authorProfileName).toBeNull()
    expect(withoutMap[0]!.authorName).toBe('Bobs Handy')

    // With the mapping the person name wins and stays available for the "Name (Gerät)" label.
    const withMap = selectChatMessages(state, { [bob.devicePub]: 'member-bob' })
    expect(withMap[0]!.authorProfileName).toBe('Bobby')
    expect(withMap[0]!.authorName).toBe('Bobby')
    expect(withMap[0]!.authorDeviceName).toBe('Bobs Handy')
  })

  it('keeps chronological order by HLC (oldest first)', () => {
    const alice = createTestDevice()
    const bob = createTestDevice()
    const earlyMsg = signTestOp({
      groupId: TEST_GROUP_ID, seq: 1,
      hlc: testHlc(alice, 0, TEST_WALL_MS),
      type: 'chat.message', payload: { messageId: 'msg-earliest', text: 'Earliest' },
    }, alice)
    const lateMsg = signTestOp({
      groupId: TEST_GROUP_ID, seq: 2,
      hlc: testHlc(bob, 1, TEST_WALL_MS + 5_000),
      type: 'chat.message', payload: { messageId: 'msg-late', text: 'Late' },
    }, bob)
    const ops = [lateMsg, earlyMsg]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    const messages = selectChatMessages(state)
    expect(messages.map((m) => m.messageId)).toEqual(['msg-earliest', 'msg-late'])
  })
})

describe('chatTimeAgoLabel', () => {
  const BASE_MS = 1_700_000_000_000
  it('labels a recent message as soeben', () => {
    expect(chatTimeAgoLabel(BASE_MS, BASE_MS + 500)).toBe('soeben')
  })
  it('labels seconds for messages within a minute', () => {
    expect(chatTimeAgoLabel(BASE_MS, BASE_MS + 6_000)).toBe('vor 6 Sek.')
  })
  it('labels minutes for messages within an hour', () => {
    expect(chatTimeAgoLabel(BASE_MS, BASE_MS + 4 * 60_000)).toBe('vor 4 Min.')
  })
  it('labels hours for messages within a day', () => {
    expect(chatTimeAgoLabel(BASE_MS, BASE_MS + 4 * 60 * 60_000)).toBe('vor 4 Std.')
  })
  it('labels days for very old messages', () => {
    expect(chatTimeAgoLabel(BASE_MS, BASE_MS + 30 * 24 * 60 * 60_000)).toBe('vor 30 Tagen')
  })
})

describe('selectUnreadChatCount', () => {
  it('counts messages newer than the last read HLC', () => {
    const alice = createTestDevice()
    const bob = createTestDevice()
    const aliceMsg = makeChatMessageOp(alice, 1, 0, 'msg-a', 'A')
    const bobMsg = makeChatMessageOp(bob, 2, 1, 'msg-b', 'B')
    const ops = [aliceMsg, bobMsg]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    // Last read is Alice's message (older HLC).
    const lastRead = testHlc(alice, 0)
    expect(selectUnreadChatCount(state, lastRead)).toBe(1)
  })

  it('returns zero unread when all messages are read', () => {
    const alice = createTestDevice()
    const bob = createTestDevice()
    const aliceMsg = makeChatMessageOp(alice, 1, 0, 'msg-a', 'A')
    const bobMsg = makeChatMessageOp(bob, 2, 1, 'msg-b', 'B')
    const ops = [aliceMsg, bobMsg]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    const lastRead = testHlc(bob, 1)
    expect(selectUnreadChatCount(state, lastRead)).toBe(0)
  })
})

describe('selectLastChatMessageHlc', () => {
  it('returns the HLC of the latest message, or null for none', () => {
    const alice = createTestDevice()
    const bob = createTestDevice()
    const state = foldOps(
      [makeChatMessageOp(alice, 1, 0, 'msg-a', 'A'), makeChatMessageOp(bob, 2, 1, 'msg-b', 'B')],
      TEST_GROUP_ID,
      TEST_NOW_MS,
    ).state
    expect(selectLastChatMessageHlc(state)).toBe(testHlc(bob, 1))

    const empty = foldOps([], TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectLastChatMessageHlc(empty)).toBeNull()
  })
})

