import { describe, it, expect, vi } from 'vitest'
import { finalizeEvent, type Event } from 'nostr-tools/pure'
import { aesGcmEncrypt, expirationIso, readMailboxEvents, type MailboxBody } from './mailbox'
import { createSyncEngine } from './syncEngine'
import { createTestDevice, makeChatMessageOp, TEST_GROUP_ID, TEST_NOW_MS } from '../domain/testing'
import { bytesToHex } from '../lib/hex'
import { foldOps } from '../domain/fold'

const TOPIC = 'live-topic-1'
const PAYLOAD_KEY = bytesToHex(new Uint8Array(32).fill(3))

interface MailboxEventOptions {
  topic?: string
  device: { secretKey: Uint8Array }
}

async function makeMailboxEvent(body: MailboxBody, opts: MailboxEventOptions): Promise<Event> {
  const ciphertext = await aesGcmEncrypt(JSON.stringify(body), PAYLOAD_KEY)
  return finalizeEvent(
    {
      kind: 30078,
      tags: [
        ['d', '0'],
        ['t', opts.topic ?? TOPIC],
        ['expiration', expirationIso()],
      ],
      content: ciphertext,
      created_at: Math.floor(TEST_NOW_MS / 1000),
    },
    opts.device.secretKey,
  )
}

describe('createSyncEngine', () => {
  it('forwards new, valid ops exactly once', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')
    const event = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device: { secretKey: device.secretKey } })

    const onOps = vi.fn()
    const engine = createSyncEngine({
      mailboxTopic: TOPIC,
      payloadKey: PAYLOAD_KEY,
      groupId: TEST_GROUP_ID,
      readEvents: async () => [event],
      onOps,
      now: () => TEST_NOW_MS,
    })

    await engine.checkNow()
    expect(onOps).toHaveBeenCalledTimes(1)
    expect(onOps).toHaveBeenCalledWith([op])

    // Same events again: nothing new, no duplicate delivery.
    await engine.checkNow()
    expect(onOps).toHaveBeenCalledTimes(1)
  })

  it('ignores ops for a different group', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')
    const event = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device: { secretKey: device.secretKey } })

    const onOps = vi.fn()
    const engine = createSyncEngine({
      mailboxTopic: TOPIC,
      payloadKey: PAYLOAD_KEY,
      groupId: 'other-group',
      readEvents: async () => [event],
      onOps,
      now: () => TEST_NOW_MS,
    })

    await engine.checkNow()
    expect(onOps).not.toHaveBeenCalled()
  })

  it('polls repeatedly while started and stops on stop()', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const engine = createSyncEngine({
        mailboxTopic: TOPIC,
        payloadKey: PAYLOAD_KEY,
        groupId: TEST_GROUP_ID,
        readEvents: async () => {
          calls += 1
          return []
        },
        onOps: () => {},
        checkIntervalMs: 100,
        now: () => TEST_NOW_MS,
      })
      engine.start()
      await vi.advanceTimersByTimeAsync(350)
      expect(calls).toBeGreaterThanOrEqual(4) // initial check + ~3 interval ticks

      engine.stop()
      const afterStop = calls
      await vi.advanceTimersByTimeAsync(300)
      expect(calls).toBe(afterStop) // no further polls after stop
    } finally {
      vi.useRealTimers()
    }
  })

  it('publishOp validates and forwards a new op', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')

    const onOps = vi.fn()
    const engine = createSyncEngine({
      mailboxTopic: TOPIC,
      payloadKey: PAYLOAD_KEY,
      groupId: TEST_GROUP_ID,
      readEvents: async () => [],
      onOps,
      now: () => TEST_NOW_MS,
    })

    await engine.publishOp(op)
    expect(onOps).toHaveBeenCalledTimes(1)
    expect(onOps).toHaveBeenCalledWith([op])
  })

  it('publishOp ignores ops for a different group', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')

    const onOps = vi.fn()
    const engine = createSyncEngine({
      mailboxTopic: TOPIC,
      payloadKey: PAYLOAD_KEY,
      groupId: 'other-group',
      readEvents: async () => [],
      onOps,
      now: () => TEST_NOW_MS,
    })

    await engine.publishOp(op)
    expect(onOps).not.toHaveBeenCalled()
  })

  it('fold incoming ops into state using foldOps', async () => {
    const alice = createTestDevice()
    const op1 = makeChatMessageOp(alice, 1, 0, 'msg-1', 'Hallo!')
    const event1 = await makeMailboxEvent({ ops: [JSON.stringify(op1)], control: [] }, { device: { secretKey: alice.secretKey } })

    const onOps = vi.fn()
    const engine = createSyncEngine({
      mailboxTopic: TOPIC,
      payloadKey: PAYLOAD_KEY,
      groupId: TEST_GROUP_ID,
      readEvents: async () => [event1],
      onOps,
      now: () => TEST_NOW_MS,
    })

    await engine.checkNow()
    // Extract ops from the mailbox event and fold into state
    const ops = await readMailboxEvents([event1], TOPIC, PAYLOAD_KEY)
    const result = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS)
    const messages = Object.values(result.state.chatMessages)
    expect(messages.length).toBe(1)
    expect(messages[0].messageId).toBe('msg-1')
    expect(messages[0].text).toBe('Hallo!')
  })

  it('filters ops by topic, ignoring events from other topics', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')
    const otherTopicEvent = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device: { secretKey: device.secretKey }, topic: 'other-topic' })

    const onOps = vi.fn()
    const engine = createSyncEngine({
      mailboxTopic: TOPIC,
      payloadKey: PAYLOAD_KEY,
      groupId: TEST_GROUP_ID,
      readEvents: async () => [otherTopicEvent],
      onOps,
      now: () => TEST_NOW_MS,
    })

    await engine.checkNow()
    expect(onOps).not.toHaveBeenCalled()
  })

  it('dedupes events by event id across polling cycles', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')
    const event1 = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device: { secretKey: device.secretKey } })
    const event2 = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device: { secretKey: device.secretKey } })

    const onOps = vi.fn()
    const engine = createSyncEngine({
      mailboxTopic: TOPIC,
      payloadKey: PAYLOAD_KEY,
      groupId: TEST_GROUP_ID,
      readEvents: async () => [event1, event2],
      onOps,
      now: () => TEST_NOW_MS,
    })

    await engine.checkNow()
    expect(onOps).toHaveBeenCalledTimes(1)
    expect(onOps).toHaveBeenCalledWith([op])
  })
})
