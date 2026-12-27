import { createSignedOp } from '../domain/ops'
import { foldOps } from '../domain/fold'
import type { GroupState } from '../domain/fold'
import { createHybridClock, isFutureHlc, nextHlc, observeHlc } from '../domain/hlc'
import type { HybridClockState } from '../domain/hlc'
import type { ItemSymbol, OpBody, Quantity, SignedOp } from '../domain/types'
import type { DeviceIdentity } from '../crypto/deviceIdentity'
import type { ControlState } from '../domain/control'
import type { OpsRepository } from './opsRepository'
import { selectList, selectOpenItems } from '../domain/selectors'

import { CHAINS } from '../domain/store'
import type { ChainDef, ChainId } from '../domain/store'

/** The default list every item falls back to when its list is deleted. */
export const DEFAULT_LIST_ID = 'default-list'
const DEFAULT_LIST_NAME = 'alles mögliche'
const DEFAULT_CATEGORY_ID = 'sonstiges'
const CHAT_TEXT_MAX_CHARS = 2000
const PENDING_CHAT_MESSAGE_IDS_KEY = 'chat-pending-message-ids'
const CHAT_LAST_READ_HLC_KEY = 'chat-last-read-hlc'
const CHAIN_PREF_KEY = 'chain-preferences'
const SELECTED_CHAIN_KEY = 'selected-chain'

/** Minimal device-local key/value store (Dexie `meta` table). */
export interface MetaStore {
  get(key: string): Promise<unknown>
  put(key: string, value: unknown): Promise<void>
}

export interface LocalListStoreOptions {
  repository: OpsRepository
  device: DeviceIdentity
  groupId: string
  meta?: MetaStore
  now?: () => number
  /** Folds ops with the control state so permissions are enforced (SPEC §5.3). */
  getControlState?: () => Promise<ControlState | null>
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
  private readonly meta: MetaStore | null
  private readonly getControlState: (() => Promise<ControlState | null>) | null
  private clock: HybridClockState

  constructor(options: LocalListStoreOptions) {
    this.repository = options.repository
    this.device = options.device
    this.groupId = options.groupId
    this.now = options.now ?? Date.now
    this.meta = options.meta ?? null
    this.getControlState = options.getControlState ?? null
    this.clock = createHybridClock(options.device.devicePub, this.now())
  }

  /** The device public key (used to align chat messages as own/other). */
  public getDevicePub(): string {
    return this.device.devicePub
  }

  async init(): Promise<void> {
    await this.observeStoredClock()
    await this.ensureDefaultList()
  }

  /** Keeps the clock ahead of every stored op, including synced ones. */
  private async observeStoredClock(): Promise<void> {
    let newest = ''
    for (const op of await this.repository.getAllOps()) {
      const hlc = parseOpBody(op)?.hlc
      if (hlc !== undefined && hlc > newest && !isFutureHlc(hlc, this.now())) newest = hlc
    }
    if (newest !== '') this.clock = observeHlc(this.clock, newest)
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
      return
    }
    // One-time rename (user request): stores created with the old default name
    // 'Einkauf' get 'alles mögliche' via a list.update op; the meta flag keeps this from repeating.
    if (this.meta !== null) {
      const renamed = await this.meta.get('default-list-renamed')
      if (renamed !== true) {
        const state = await this.loadState()
        const defaultList = state?.lists[DEFAULT_LIST_ID]
        if (defaultList !== undefined && defaultList.name === 'Einkauf') {
          await this.appendOp('list.update', { listId: DEFAULT_LIST_ID, name: DEFAULT_LIST_NAME })
        }
        await this.meta.put('default-list-renamed', true)
      }
    }
  }

  public async createList(name: string, color?: string): Promise<string> {
    await this.ensureDefaultList()
    const newListId = `list-${crypto.randomUUID()}`
    await this.appendOp('list.create', { listId: newListId, name, color })
    return newListId
  }

  /** Renames a list by appending a list.update op (the fold merges name/emoji/color). */
  public async renameList(listId: string, name: string): Promise<void> {
    const trimmed = name.trim()
    if (trimmed === '') return
    await this.appendOp('list.update', { listId, name: trimmed })
  }

  /**
   * Deletes a list (user request): all of its items move to the default list first
   * (open and checked ones, so history survives), then the list itself is deleted.
   * The default list cannot be deleted.
   */
  public async deleteList(listId: string): Promise<void> {
    if (listId === DEFAULT_LIST_ID) return
    const state = await this.loadState()
    const list = state.lists[listId]
    if (list === undefined || list.deleted) return
    for (const item of Object.values(state.items)) {
      if (item.listId === listId && !item.deleted) {
        await this.appendOp('item.update', { itemId: item.itemId, fields: { listId: DEFAULT_LIST_ID } })
      }
    }
    await this.appendOp('list.delete', { listId })
  }

  private async nextSeq(): Promise<number> {
    const ops = await this.repository.getAllOps()
    let maxSeq = 0
    for (const op of ops) {
      const body = parseOpBody(op)
      if (op.pubkey === this.device.devicePub && body !== null && body.seq > maxSeq) {
        maxSeq = body.seq
      }
    }
    return maxSeq + 1
  }

  private appendQueue: Promise<void> = Promise.resolve()

  private appendOp(type: OpBody['type'], payload: unknown): Promise<void> {
    const result = this.appendQueue.then(() => this.writeOp(type, payload))
    this.appendQueue = result.catch(() => {})
    return result
  }

  private async writeOp(type: OpBody['type'], payload: unknown): Promise<void> {
    await this.observeStoredClock()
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
    const controlState = this.getControlState === null ? null : await this.getControlState()
    return foldOps(ops, this.groupId, this.now(), controlState).state
  }

  // ---- Chat (SPEC §8.8) ----

  private async readPendingChatMessageIds(): Promise<string[]> {
    if (this.meta === null) return []
    const value = await this.meta.get(PENDING_CHAT_MESSAGE_IDS_KEY)
    if (!Array.isArray(value)) return []
    return value.filter((entry): entry is string => typeof entry === 'string')
  }

  private async writePendingChatMessageIds(messageIds: string[]): Promise<void> {
    if (this.meta === null) return
    await this.meta.put(PENDING_CHAT_MESSAGE_IDS_KEY, messageIds)
  }

  /** Sends a chat message: signs and stores a `chat.message` op (max 2000 chars). */
  public async sendChatMessage(text: string): Promise<string> {
    const trimmed = text.trim()
    if (trimmed.length === 0) {
      throw new Error('Die Nachricht darf nicht leer sein.')
    }
    if (trimmed.length > CHAT_TEXT_MAX_CHARS) {
      throw new Error('Die Nachricht darf höchstens 2000 Zeichen haben.')
    }
    const messageId = crypto.randomUUID()
    await this.appendOp('chat.message', { messageId, text: trimmed })
    const pendingIds = await this.readPendingChatMessageIds()
    pendingIds.push(messageId)
    await this.writePendingChatMessageIds(pendingIds)
    return messageId
  }

  /** Message ids that were created locally but not confirmed by any relay/peer yet. */
  public async getPendingChatMessageIds(): Promise<string[]> {
    return this.readPendingChatMessageIds()
  }

  /** Marks a chat message as sent (called by the sync layer after confirmation). */
  public async confirmChatMessageSent(messageId: string): Promise<void> {
    const pendingIds = await this.readPendingChatMessageIds()
    const index = pendingIds.indexOf(messageId)
    if (index === -1) return
    pendingIds.splice(index, 1)
    await this.writePendingChatMessageIds(pendingIds)
  }

  /** Device-local HLC of the newest chat message the user has seen (unread badge). */
  public async getChatLastReadHlc(): Promise<string | null> {
    if (this.meta === null) return null
    const value = await this.meta.get(CHAT_LAST_READ_HLC_KEY)
    return typeof value === 'string' ? value : null
  }

  public async setChatLastReadHlc(hlc: string): Promise<void> {
    if (this.meta === null) return
    await this.meta.put(CHAT_LAST_READ_HLC_KEY, hlc)
  }

  // ---- Store chains (SPEC §9) ----

  /** Read which chains are marked "oft"/"selten" (defaults to all true). */
  public async getChainPreferences(): Promise<Record<string, boolean>> {
    if (this.meta === null) return {}
    const value = await this.meta.get(CHAIN_PREF_KEY)
    return typeof value === 'object' && value !== null ? (value as Record<string, boolean>) : {}
  }

  /** Mark a chain as "oft" (true) or "selten" (false). */
  public async setChainPreference(chainId: ChainId, oft: boolean): Promise<void> {
    if (this.meta === null) return
    const prefs = await this.getChainPreferences()
    prefs[chainId] = oft
    await this.meta.put(CHAIN_PREF_KEY, prefs)
  }

  /** Read the currently selected chain for store view. */
  public async getSelectedChain(): Promise<string | null> {
    if (this.meta === null) return null
    const value = await this.meta.get(SELECTED_CHAIN_KEY)
    return typeof value === 'string' ? value : null
  }

  /** Select a chain for store view (or null to leave store view). */
  public async selectChain(chainId: string | null): Promise<void> {
    if (this.meta === null) return
    await this.meta.put(SELECTED_CHAIN_KEY, chainId)
  }

  /** Get available chains with their preferences applied. */
  public async getChainsWithPreferences(): Promise<ChainDef[]> {
    const prefs = await this.getChainPreferences()
    return CHAINS.map((chain) => ({ ...chain, oft: prefs[chain.id] ?? true }))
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
    symbol?: ItemSymbol | null,
  ): Promise<string> {
    await this.ensureDefaultList()
    const itemId = crypto.randomUUID()
    await this.appendOp(
      'item.create',
      { itemId, listId, name, qty, note: note ?? undefined, categoryId: DEFAULT_CATEGORY_ID, symbol: symbol ?? undefined },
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
  /** Updates editable item details (SPEC §8.5, user feedback): name, qty, note, category, list. */
  public async updateItemDetails(
    itemId: string,
    fields: { name?: string; qty?: Quantity; note?: string; categoryId?: string; listId?: string; symbol?: ItemSymbol | null },
  ): Promise<void> {
    if (Object.keys(fields).length === 0) return
    await this.appendOp('item.update', { itemId, fields })
  }

  /** Renames this device (SPEC §5.3: device.rename is valid for own devices). */
  public async renameDevice(name: string): Promise<void> {
    const trimmed = name.trim()
    if (trimmed === '') return
    await this.appendOp('device.rename', { devicePub: this.device.devicePub, name: trimmed })
  }

  /** Sets this member's profile name (SPEC §5.3: profile.set for the own member). */
  public async setProfileName(memberId: string, name: string): Promise<void> {
    const trimmed = name.trim()
    if (trimmed === '') return
    await this.appendOp('profile.set', { memberId, name: trimmed })
  }

  public async setAtHome(itemId: string, qty: Quantity | null): Promise<void> {
    await this.appendOp('item.update', { itemId, fields: { atHome: qty } })
  }

  /** Save a category override for a name (SPEC §8.6). */
  public async setCategoryOverride(nameKey: string, categoryId: string): Promise<void> {
    await this.appendOp('category.override', { nameKey, categoryId })
  }

  public async restoreItem(itemId: string): Promise<void> {
    await this.appendOp('item.restore', { itemId })
  }

  /**
   * Recipe import (SPEC §11): adds each ingredient as an item with
   * `source: ImportSource` so the detail view can link back to the recipe.
   */
  public async importRecipe(
    ingredients: { name: string; amount?: number; unit?: string }[],
    source: { kind: 'recipe'; url?: string; title: string; importedAt: string },
    listId: string = DEFAULT_LIST_ID,
  ): Promise<string[]> {
    await this.ensureDefaultList()
    const itemIds: string[] = []
    for (const ingredient of ingredients) {
      const itemId = crypto.randomUUID()
      await this.appendOp(
        'item.create',
        {
          itemId,
          listId,
          name: ingredient.name,
          qty: { amount: ingredient.amount ?? 1, unit: (ingredient.unit ?? 'Stk') as Quantity['unit'] },
          categoryId: DEFAULT_CATEGORY_ID,
          source,
        },
      )
      itemIds.push(itemId)
    }
    return itemIds
  }
}

