import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { formatHlc } from './hlc'
import { createSignedOp } from './ops'
import type { DevicePublicKey, HlcString, OpBody, SignedOp } from './types'

export interface TestDevice {
  secretKey: Uint8Array
  devicePub: DevicePublicKey
}

export const TEST_GROUP_ID = 'test-group'
export const TEST_NOW_MS = 1_700_000_000_000
export const TEST_WALL_MS = TEST_NOW_MS - 10_000

export function createTestDevice(): TestDevice {
  const secretKey = generateSecretKey()
  return { secretKey, devicePub: getPublicKey(secretKey) }
}

export function testHlc(device: TestDevice, counter: number, wallMs: number = TEST_WALL_MS): HlcString {
  return formatHlc(wallMs, counter, device.devicePub)
}

export function signTestOp(body: OpBody, device: TestDevice): SignedOp {
  return createSignedOp(body, device.secretKey, Math.floor(TEST_NOW_MS / 1000))
}

export function makeListCreateOp(device: TestDevice, seq: number, counter: number, listId: string, name: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'list.create',
    payload: { listId, name },
  }
  return signTestOp(body, device)
}

export function makeListUpdateOp(device: TestDevice, seq: number, counter: number, listId: string, name: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'list.update',
    payload: { listId, name },
  }
  return signTestOp(body, device)
}

export function makeListDeleteOp(device: TestDevice, seq: number, counter: number, listId: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'list.delete',
    payload: { listId },
  }
  return signTestOp(body, device)
}

export function makeItemCreateOp(
  device: TestDevice,
  seq: number,
  counter: number,
  itemId: string,
  listId: string,
  name: string,
): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'item.create',
    payload: { itemId, listId, name, qty: { amount: 1, unit: 'Stück' }, categoryId: 'category-1' },
  }
  return signTestOp(body, device)
}

export function makeItemUpdateOp(
  device: TestDevice,
  seq: number,
  counter: number,
  itemId: string,
  fields: { name?: string; note?: string; qty?: { amount: number; unit: 'Stück' | 'g' | 'kg' } },
): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'item.update',
    payload: { itemId, fields },
  }
  return signTestOp(body, device)
}

export function makeItemCheckOp(device: TestDevice, seq: number, counter: number, itemId: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'item.check',
    payload: { itemId },
  }
  return signTestOp(body, device)
}

export function makeItemUncheckOp(device: TestDevice, seq: number, counter: number, itemId: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'item.uncheck',
    payload: { itemId },
  }
  return signTestOp(body, device)
}

export function makeItemDeleteOp(device: TestDevice, seq: number, counter: number, itemId: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'item.delete',
    payload: { itemId },
  }
  return signTestOp(body, device)
}

export function makeItemRestoreOp(device: TestDevice, seq: number, counter: number, itemId: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'item.restore',
    payload: { itemId },
  }
  return signTestOp(body, device)
}

export function makeChatMessageOp(device: TestDevice, seq: number, counter: number, messageId: string, text: string): SignedOp {
  const body: OpBody = {
    groupId: TEST_GROUP_ID,
    seq,
    hlc: testHlc(device, counter),
    type: 'chat.message',
    payload: { messageId, text },
  }
  return signTestOp(body, device)
}
