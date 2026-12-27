import type { SignedOp } from '../domain/types'
import type { AppDatabase } from './db'

/**
 * Persistence for signed operations (SPEC §4.2). Ops are the only thing stored;
 * state is computed on read by folding them.
 */
export interface OpsRepository {
  getAllOps(): Promise<SignedOp[]>
  putOp(op: SignedOp): Promise<void>
  bulkPutOps(ops: SignedOp[]): Promise<void>
  clearOps(): Promise<void>
  deleteOp(opId: string): Promise<void>
}

export function createOpsRepository(database: AppDatabase): OpsRepository {
  return {
    getAllOps: async () => database.ops.toArray(),
    putOp: async (op) => {
      await database.ops.put(op)
    },
    bulkPutOps: async (ops) => {
      await database.ops.bulkPut(ops)
    },
    clearOps: async () => {
      await database.ops.clear()
    },
    deleteOp: async (opId) => {
      await database.ops.delete(opId)
    },
  }
}

