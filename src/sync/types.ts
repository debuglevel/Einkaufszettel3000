import type { SignedOp } from '../domain/types'

/**
 * Connection state of one transport (SPEC §3, §8.9).
 */
export type TransportState = 'disconnected' | 'connecting' | 'connected'

export interface TransportStatus {
  state: TransportState
  /** Wall-clock ms of the last successfully ingested batch; null when never synced. */
  lastSyncAt: number | null
}

/**
 * Everything a transport needs to reach the group (SPEC §6): every field is
 * derived from the group's current epoch key with `deriveGroupKeyDerivations`
 * (TODO Task 2); the temporary pairing secret is gone.
 */
export interface GroupContext {
  /** Genesis event id of the control chain (SPEC §5.2, TODO Task 2). */
  groupId: string
  /** Trystero room id (HKDF-derived). */
  roomId: string
  /** Trystero room password (HKDF-derived). */
  roomPassword: string
  /** HKDF-derived payload key (hex) used to encrypt mailbox content (SPEC §6.2). */
  payloadKey: string
  /** HKDF-derived mailbox topic (hex) for kind-30078 events (SPEC §6.2). */
  mailboxTopic: string
  /** Trystero app id, channel-prefixed so previews never join live rooms (AGENTS.md). */
  appId: string
  /** Optional TURN server credentials (SPEC §6.1), stored locally. */
  turnConfig?: { url: string; user: string; password: string }
  /** Nostr signalling relay URLs for Trystero. */
  relayUrls: string[]
}

/**
 * Transport contract (SPEC §3). A later database backend is just another
 * implementation of this interface.
 */
export interface SyncTransport {
  readonly name: string
  start(groupContext: GroupContext): Promise<void>
  stop(): Promise<void>
  publish(ops: SignedOp[]): Promise<void>
  onReceive(handler: (ops: SignedOp[]) => void): () => void
  status(): TransportStatus
}
