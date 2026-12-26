import type { SignedOp } from '../domain/types'
import type { OpBody } from '../domain/types'

/**
 * Version vector for the temporary pairing (SPEC §4.3): maps each device
 * public key to the highest contiguous seq it has seen.
 */
export interface VersionVector {
  [devicePub: string]: number
}

function parseOpBody(op: SignedOp): OpBody | null {
  try {
    return JSON.parse(op.content) as OpBody
  } catch {
    return null
  }
}

function opDevicePub(op: SignedOp): string {
  return op.pubkey
}

function opSeq(op: SignedOp): number {
  const body = parseOpBody(op)
  return body !== null ? body.seq : 0
}

/** Build the version vector: the highest seq without a gap, per device. */
export function versionVectorFromOps(ops: SignedOp[]): VersionVector {
  const seqs = new Map<string, Set<number>>()
  for (const op of ops) {
    const devicePub = opDevicePub(op)
    seqs.set(devicePub, (seqs.get(devicePub) ?? new Set<number>()).add(opSeq(op)))
  }
  const vector: VersionVector = {}
  for (const [devicePub, seen] of seqs) {
    let highest = 0
    while (seen.has(highest + 1)) highest += 1
    vector[devicePub] = highest
  }
  return vector
}

/**
 * Ops that the vector does not yet have: every op of a device whose seq is
 * above the vector entry for that device.
 */
export function missingOps(ops: SignedOp[], vector: VersionVector): SignedOp[] {
  return ops.filter((op) => {
    const devicePub = opDevicePub(op)
    const seq = opSeq(op)
    return (vector[devicePub] ?? 0) < seq
  })
}

/** Merge two version vectors (element-wise max). */
export function mergeVersionVectors(left: VersionVector, right: VersionVector): VersionVector {
  const merged: VersionVector = {}
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    merged[key] = Math.max(left[key] ?? 0, right[key] ?? 0)
  }
  return merged
}
