import { createSignedOp } from '../domain/ops'
import { foldOps } from '../domain/fold'
import type { GroupState } from '../domain/fold'
import { createHybridClock, nextHlc, observeHlc } from '../domain/hlc'
import type { HybridClockState } from '../domain/hlc'
import type { OpBody, Quantity, SignedOp } from '../domain/types'
import type { DeviceIdentity } from '../crypto/deviceIdentity'
import type { OpsRepository } from './opsRepository'
import { selectList, selectOpenItems } from '../domain/selectors'

const DEFAULT_LIST_ID = 'default-list'
const DEFAULT_LIST_NAME = 'Einkauf'
const DEFAULT_CATEGORY_ID = 'sonstiges'

export interface LocalListStoreOptions {
  repository: OpsRepository
  device: DeviceIdentity
  groupId: string
  now?: () => number
}

export interface ListItemView {
  itemId: string
  name: string
  qty: Quantity
  done: boolean
}

export interface ListTilesState {
  listId: string
  listName: string
  items: ListItemView[]
}

function parseOpBody(op: unknown): OpBody | null {
  try {
    return JSON.parse((op as { content: string }).content) as OpBody
  } catch {
    return null
  }
}

export class LocalListStore {
  private readonly repository: OpsRepository
  private readonly device: DeviceIdentity
  private readonly groupId: string
  private readonly now: () => number
  private clock: HybridClockState

  constructor(options: LocalListStoreOptions) {
    this.repository = options.repository
    this.device = options.device
    this.groupId = options.groupId
    this.now = options.now ?? Date.now
    this.clock = createHybridClock(options.device.devicePub, this.now())
  }

  async init(): Promise<void> {
    await this.observeStoredClock()
    await this.ensureDefaultList()
  }

  private async observeStoredClock(): Promise<void> {
    const ops = await this.repository.getAllOps()
    for (const op of ops) {
      const body = parseOpBody(op)
      if (body !== null && body.hlc !== undefined && op.pubkey === this.device.devicePub) {
        this.clock = observeHlc(this.clock, body.hlc)
      }
    }
  }

  private async ensureDefaultList(): Promise<void> {
    const ops = await this.repository.getAllOps()
    let hasDefaultList = false
    for (const op of ops) {
      const body = parseOpBody(op)
      if (body !== null && body.type === 'list.create' && body.payload.listId === DEFAULT_LIST_ID) {
        hasDefaultList = true
        break
      }
    }
    if (!hasDefaultList) {
      await this.appendOp('list.create', { listId: DEFAULT_LIST_ID, name: DEFAULT_LIST_NAME })
    }
  }

  public async createList(name: string, color?: string): Promise<string> {
    await this.ensureDefaultList()
    const ops = await this.repository.getAllOps()
    let userListCount = 0
    for (const op of ops) {
      const body = parseOpBody(op)
      if (body !== null && body.type === 'list.create' && body.payload.listId !== DEFAULT_LIST_ID) {
        userListCount += 1
      }
    }
    const newListId = `list-${userListCount + 1}`
    await this.appendOp('list.create', { listId: newListId, name, color })
    return newListId
  }

  private async nextSeq(): Promise<number> {
    const ops = await this.repository.getAllOps()
    let maxSeq = 0
    for (const op of ops) {
      const body = parseOpBody(op)
      if (body !== null && body.seq > maxSeq) {
        maxSeq = body.seq
      }
    }
    return maxSeq + 1
  }

  private async appendOp(type: OpBody['type'], payload: unknown): Promise<void> {
    const seq = await this.nextSeq()
    const tick = nextHlc(this.clock, this.now())
    this.clock = tick.clock
    const body = {
      groupId: this.groupId,
      seq,
      hlc: tick.hlc,
      type,
      payload,
    } as OpBody
    const op = createSignedOp(body, this.device.secretKey, Math.floor(this.now() / 1000))
    await this.repository.putOp(op)
  }

  public async loadState(): Promise<GroupState> {
    const ops = await this.repository.getAllOps()
    return foldOps(ops, this.groupId, this.now()).state
  }

  public async getTiles(): Promise<ListTilesState> {
    const state = await this.loadState()
    const list = selectList(state, DEFAULT_LIST_ID)
    const items: ListItemView[] = selectOpenItems(state, DEFAULT_LIST_ID).map((item) => ({
      itemId: item.itemId,
      name: item.name,
      qty: item.qty,
      done: item.done,
    }))
    return { listId: DEFAULT_LIST_ID, listName: list?.name ?? DEFAULT_LIST_NAME, items }
  }

  /** All stored ops (for item history and detail views). */
  public async getOps(): Promise<SignedOp[]> {
    return this.repository.getAllOps()
  }

  public async addItem(
    name: string,
    qty: Quantity = { amount: 1, unit: 'Stk' },
    note?: string,
    listId: string = DEFAULT_LIST_ID,
  ): Promise<string> {
    await this.ensureDefaultList()
    const itemId = crypto.randomUUID()
    await this.appendOp(
      'item.create',
      { itemId, listId, name, qty, note: note ?? undefined, categoryId: DEFAULT_CATEGORY_ID },
    )
    return itemId
  }

  public async checkItem(itemId: string): Promise<void> {
    await this.appendOp('item.check', { itemId })
  }

  public async undoCheckItem(itemId: string): Promise<void> {
    await this.appendOp('item.uncheck', { itemId })
  }

  public async deleteItem(itemId: string): Promise<void> {
    await this.appendOp('item.delete', { itemId })
  }

  /** Set the "noch zuhause" quantity of an item (SPEC §8.3/§8.4). */
  public async setAtHome(itemId: string, qty: Quantity): Promise<void> {
    await this.appendOp('item.update', { itemId, fields: { atHome: qty } })
  }

  /** Save a category override for a name (SPEC §8.6). */
  public async setCategoryOverride(nameKey: string, categoryId: string): Promise<void> {
    await this.appendOp('category.override', { nameKey, categoryId })
  }

  public async restoreItem(itemId: string): Promise<void> {
    await this.appendOp('item.restore', { itemId })
  }
}

