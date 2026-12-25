/**
 * Control chain (SPEC §5.2): hash-linked signed events of kind 9901.
 * Membership changes are the source of truth; every client verifies every rule itself.
 * Fork resolution (SPEC §5.4): rank by role (owner=3, admin=2, member=1), tie longer branch,
 * tie smaller event id first.
 */

import { z } from 'zod'

/** Role a member may hold. */
export type Role = 'member' | 'admin' | 'owner'

export interface MemberState {
  memberId: string
  name: string | null
  roles: { admin: boolean; owner: boolean }
}

export interface DeviceState {
  devicePub: string
  memberId: string
}

export interface ControlState {
  groupName: string | null
  members: Record<string, MemberState>
  devices: Record<string, DeviceState>
  ownerMemberId: string | null
  epoch: number
}

export const controlTypes = [
  'genesis',
  'group.rename',
  'member.add',
  'member.remove',
  'member.role',
  'owner.transfer',
  'device.add',
  'device.remove',
  'invite.create',
  'invite.revoke',
] as const

export type ControlType = (typeof controlTypes)[number]

export type ControlPayload =
  | { type: 'genesis'; ownerMemberId: string; ownerDevicePub: string; groupName?: string }
  | { type: 'group.rename'; name: string }
  | { type: 'member.add'; memberId: string; name?: string }
  | { type: 'member.remove'; targetMemberId: string }
  | { type: 'member.role'; targetMemberId: string; role: Role }
  | { type: 'owner.transfer'; newOwnerMemberId: string }
  | { type: 'device.add'; memberId: string; devicePub: string; name?: string }
  | { type: 'device.remove'; targetDevicePub: string }
  | { type: 'invite.create'; inviteId: string; kind: 'person' | 'device'; memberId?: string; expiresAt: number; maxUses?: number }
  | { type: 'invite.revoke'; inviteId: string }

export interface ControlBody {
  groupId: string
  prevId: string | null
  epoch: number
  type: ControlType
  payload: ControlPayload
}

export interface ControlEntry {
  body: ControlBody
  eventId: string
  signerMemberId: string
}

const hexPublicKey = z.string().regex(/^[0-9a-f]{64}$/, 'must be a 64-char hex')
/** Zod payload schema per control type, used by validateControlPayload. */
const controlPayloadSchemas: Record<ControlType, z.ZodType> = {
  genesis: z.object({ type: z.literal('genesis'), ownerMemberId: z.string().min(1), ownerDevicePub: hexPublicKey, groupName: z.string().optional() }),
  'group.rename': z.object({ type: z.literal('group.rename'), name: z.string().min(1) }),
  'member.add': z.object({ type: z.literal('member.add'), memberId: z.string().min(1), name: z.string().optional() }),
  'member.remove': z.object({ type: z.literal('member.remove'), targetMemberId: z.string().min(1) }),
  'member.role': z.object({ type: z.literal('member.role'), targetMemberId: z.string().min(1), role: z.enum(['member', 'admin', 'owner']) }),
  'owner.transfer': z.object({ type: z.literal('owner.transfer'), newOwnerMemberId: z.string().min(1) }),
  'device.add': z.object({ type: z.literal('device.add'), memberId: z.string().min(1), devicePub: hexPublicKey, name: z.string().optional() }),
  'device.remove': z.object({ type: z.literal('device.remove'), targetDevicePub: hexPublicKey }),
  'invite.create': z.object({ type: z.literal('invite.create'), inviteId: z.string().min(1), kind: z.enum(['person', 'device']), memberId: z.string().optional(), expiresAt: z.number().int().positive(), maxUses: z.number().int().positive().optional() }),
  'invite.revoke': z.object({ type: z.literal('invite.revoke'), inviteId: z.string().min(1) }),
}

export function targetExists(state: ControlState, memberId: string): boolean {
  return Object.prototype.hasOwnProperty.call(state.members, memberId)
}

export function deviceExists(state: ControlState, devicePub: string): boolean {
  return Object.prototype.hasOwnProperty.call(state.devices, devicePub)
}

/** Parse JSON into a validated ControlBody. `genesis` uses `groupId: ''` (SPEC §5.2). */
export function parseControlBody(content: unknown): ControlBody | null {
  const json: unknown = JSON.parse(content as string)
  const base = z.object({ groupId: z.string(), prevId: z.string().nullable(), epoch: z.number().int().min(0), type: z.string() }).safeParse(json)
  if (!base.success) return null
  const rawType = base.data.type as ControlType
  if (!controlTypes.includes(rawType)) return null
  const type = rawType
  const payloadResult = controlPayloadSchemas[type].safeParse((json as { payload?: unknown }).payload)
  if (!payloadResult.success) return null
  return { groupId: base.data.groupId, prevId: base.data.prevId, epoch: base.data.epoch, type, payload: payloadResult.data as ControlPayload }
}

/** Validate a control entry's payload against zod. */
export function validateControlPayload(type: ControlType, raw: unknown): { ok: true; payload: ControlPayload } | { ok: false; reason: string } {
  const schema = controlPayloadSchemas[type]
  if (!schema) return { ok: false, reason: 'unknown control type' }
  const result = schema.safeParse(raw)
  if (!result.success) return { ok: false, reason: result.error.issues[0]?.message ?? 'invalid payload' }
  return { ok: true, payload: result.data as ControlPayload }
}

/**
 * Numeric rank of a member for fork resolution: owner=3, admin=2, member=1.
 */
export function roleRank(state: ControlState, memberId: string): number {
  const member = state.members[memberId]
  if (member === undefined) return 0
  if (member.roles.owner) return 3
  if (member.roles.admin) return 2
  return 1
}

/**
 * Permission table (SPEC §5.3). The signer must be a known device; genesis is
 * only allowed on an empty state (chain root).
 */
export function canApply(state: ControlState, signerDevicePub: string, entry: ControlBody): boolean {
  if (entry.type === 'genesis') {
    return state.groupName === null && Object.keys(state.members).length === 0
  }
  const signerDevice = state.devices[signerDevicePub]
  if (signerDevice === undefined) return false
  const signerMember = state.members[signerDevice.memberId]
  if (signerMember === undefined) return false
  const isOwner = signerMember.roles.owner
  const isAdmin = signerMember.roles.admin
  const payload = entry.payload
  switch (payload.type) {
    case 'group.rename':
      return isOwner
    case 'member.add':
      return isOwner || isAdmin
    case 'member.remove': {
      if (!targetExists(state, payload.targetMemberId)) return false
      if (payload.targetMemberId === state.ownerMemberId) return false
      if (payload.targetMemberId === signerMember.memberId) return true
      return isOwner || isAdmin
    }
    case 'member.role':
      return isOwner && targetExists(state, payload.targetMemberId)
    case 'owner.transfer':
      return isOwner && targetExists(state, payload.newOwnerMemberId)
    case 'device.add': {
      if (deviceExists(state, payload.devicePub)) return false
      if (!targetExists(state, payload.memberId)) return false
      return isOwner || isAdmin || signerMember.memberId === payload.memberId
    }
    case 'device.remove': {
      if (!deviceExists(state, payload.targetDevicePub)) return false
      const targetDevice = state.devices[payload.targetDevicePub]
      return isOwner || isAdmin || (targetDevice !== undefined && targetDevice.memberId === signerMember.memberId)
    }
    case 'invite.create': {
      // Inviting persons is reserved for owner/admin (SPEC §5.3); adding
      // another device for one's own member is open to every member (SPEC §7).
      if (payload.kind === 'person') return isOwner || isAdmin
      return isOwner || isAdmin || payload.memberId === signerMember.memberId
    }
    case 'invite.revoke':
      return isOwner || isAdmin
    default:
      return false
  }
}

/**
 * Fold a validated control entry into state; callers must check canApply first.
 * `member.remove` also removes the member's devices; `owner.transfer` moves the
 * owner flag and clears the previous owner's roles.
 */
export function applyControl(state: ControlState, entry: ControlBody): ControlState {
  const payload = entry.payload
  const next: ControlState = {
    groupName: state.groupName,
    members: { ...state.members },
    devices: { ...state.devices },
    ownerMemberId: state.ownerMemberId,
    epoch: Math.max(state.epoch, entry.epoch),
  }
  switch (payload.type) {
    case 'genesis':
      next.groupName = payload.groupName ?? 'Gruppe'
      next.members[payload.ownerMemberId] = { memberId: payload.ownerMemberId, name: null, roles: { admin: false, owner: true } }
      next.devices[payload.ownerDevicePub] = { devicePub: payload.ownerDevicePub, memberId: payload.ownerMemberId }
      next.ownerMemberId = payload.ownerMemberId
      break
    case 'group.rename':
      next.groupName = payload.name
      break
    case 'member.add':
      next.members[payload.memberId] = { memberId: payload.memberId, name: payload.name ?? null, roles: { admin: false, owner: false } }
      break
    case 'member.remove': {
      delete next.members[payload.targetMemberId]
      for (const [devicePub, device] of Object.entries(next.devices)) {
        if (device.memberId === payload.targetMemberId) delete next.devices[devicePub]
      }
      break
    }
    case 'member.role': {
      const member = next.members[payload.targetMemberId]
      if (member !== undefined) {
        next.members[payload.targetMemberId] = {
          ...member,
          roles: { admin: payload.role === 'admin', owner: payload.role === 'owner' },
        }
      }
      break
    }
    case 'owner.transfer': {
      const previousOwnerMemberId = next.ownerMemberId
      if (previousOwnerMemberId !== null) {
        const previousOwner = next.members[previousOwnerMemberId]
        if (previousOwner !== undefined) {
          next.members[previousOwnerMemberId] = { ...previousOwner, roles: { admin: false, owner: false } }
        }
      }
      const newOwner = next.members[payload.newOwnerMemberId]
      if (newOwner !== undefined) {
        next.members[payload.newOwnerMemberId] = { ...newOwner, roles: { admin: false, owner: true } }
        next.ownerMemberId = payload.newOwnerMemberId
      }
      break
    }
    case 'device.add':
      next.devices[payload.devicePub] = { devicePub: payload.devicePub, memberId: payload.memberId }
      break
    case 'device.remove':
      delete next.devices[payload.targetDevicePub]
      break
    case 'invite.create':
    case 'invite.revoke':
      break
  }
  return next
}

/**
 * Resolve which branch wins when two branches contain control entries.
 *
 * Rules (SPEC §5.4):
 *   1. Rank each signer by role as of the fork point (owner=3, admin=2, member=1).
 *   2. Tie: longer branch wins.
 *   3. Tie: branch whose first entry has the smaller event id wins.
 *
 * @param stateAtFork   ControlState
 * @param branchA       ControlEntry[] in branch A
 * @param branchB       ControlEntry[] in branch B
 * @returns 'A' if branch A wins, 'B' if branch B wins
 */
export function resolveFork(
  stateAtFork: ControlState,
  branchA: ControlEntry[],
  branchB: ControlEntry[],
): 'A' | 'B' {
  const rankOf = (branch: ControlEntry[]): number => {
    let top = 0
    for (const entry of branch) {
      const rank = roleRank(stateAtFork, entry.signerMemberId)
      if (rank > top) top = rank
    }
    return top
  }
  const rankA = rankOf(branchA)
  const rankB = rankOf(branchB)
  if (rankA !== rankB) return rankA > rankB ? 'A' : 'B'
  if (branchA.length !== branchB.length) return branchA.length > branchB.length ? 'A' : 'B'
  if ((branchA[0]?.eventId ?? '') < (branchB[0]?.eventId ?? '')) return 'A'
  return 'B'
}

export function nextEpoch(current: number): number {
  return current + 1
}

