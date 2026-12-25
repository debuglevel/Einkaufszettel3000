/**
 * Permission check for data operations (SPEC §5.3).
 *
 * The control chain is the source of truth for membership and roles, so every
 * data op is checked against the control state of the group:
 * - the signing device must be known and its member must not have been removed;
 * - `profile.set` is only valid for the signer's own `memberId`;
 * - `device.rename` is only valid for the signer's own devices.
 *
 * All other op types (lists, items, chat, availability, category overrides)
 * are permitted for every known device, matching the SPEC §5.3 table.
 */

import type { ControlState } from './control'
import type { OpBody } from './types'

export function canApplyOp(controlState: ControlState, signerDevicePub: string, op: OpBody): boolean {
  const signerDevice = controlState.devices[signerDevicePub]
  if (signerDevice === undefined) {
    return false
  }
  const signerMember = controlState.members[signerDevice.memberId]
  if (signerMember === undefined) {
    return false
  }
  if (op.type === 'profile.set') {
    return op.payload.memberId === signerDevice.memberId
  }
  if (op.type === 'device.rename') {
    const targetDevice = controlState.devices[op.payload.devicePub]
    return targetDevice !== undefined && targetDevice.memberId === signerDevice.memberId
  }
  return true
}
