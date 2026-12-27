import { compareHlc } from './hlc'
import type { GroupState, ItemState, ListState } from './fold'

/** The visible list, or null when it does not exist or is deleted. */
export function selectList(state: GroupState, listId: string): ListState | null {
  const list = state.lists[listId]
  return list !== undefined && !list.deleted ? list : null
}

/** Tiles of a list (SPEC §8.4): open, not done, not deleted, in creation order. */
export function selectOpenItems(state: GroupState, listId: string): ItemState[] {
  return Object.values(state.items)
    .filter((item) => item.listId === listId && !item.deleted && !item.done)
    .sort((left, right) => compareHlc(left.createdHlc, right.createdHlc) || left.itemId.localeCompare(right.itemId))
}

/** Items that were recently checked but are not deleted (collapsed "Zuletzt abgehakt" section). */
export function selectRecentlyCheckedItems(state: GroupState, listId: string): ItemState[] {
  return Object.values(state.items)
    .filter((item) => item.listId === listId && !item.deleted && item.done)
    .sort((left, right) => compareHlc(left.doneHlc ?? left.lastHlc, right.doneHlc ?? right.lastHlc) || left.itemId.localeCompare(right.itemId))
}

/** All checked but not deleted items of a list, most recently checked first (overview "Abgehakt" section). */
export function selectCheckedItems(state: GroupState, listId: string): ItemState[] {
  return selectRecentlyCheckedItems(state, listId).slice().reverse()
}

/** Resolve author name/avatar from device pubkey using profiles and device names. */
function resolveAuthor(
  authorDevicePub: string,
  state: GroupState,
  memberIdsByDevicePub: Readonly<Record<string, string>>,
): { name: string; avatar: string | null; profileName: string | null } {
  // Profiles are keyed by member id; the mapping device -> member lives in the control chain.
  const memberId = memberIdsByDevicePub[authorDevicePub]
  const profile = memberId !== undefined ? state.profiles[memberId] : undefined
  const profileName = profile?.name ?? null
  if (profileName !== null) {
    return { name: profileName, avatar: profile?.avatar ?? null, profileName }
  }
  const deviceName = state.deviceNames[authorDevicePub]
  if (deviceName) {
    return { name: deviceName, avatar: null, profileName: null }
  }
  return { name: 'Unbekannt', avatar: null, profileName: null }
}

/** Chat message view model for UI rendering. */
export interface ChatMessageViewModel {
  messageId: string
  text: string
  authorDevicePub: string
  authorName: string
  /** The profile name of the member, or null when it is not set (the author name then falls back). */
  authorProfileName: string | null
  authorDeviceName: string | null
  authorAvatar: string | null
  createdAtMs: number
  hlc: string
}

/** German relative-time label for a chat message (SPEC §8.8). */
export function chatTimeAgoLabel(createdAtMs: number, nowMs: number): string {
  const diffMs = nowMs - createdAtMs
  if (diffMs < 1000) {
    return 'soeben'
  }
  if (diffMs < 60_000) {
    return `vor ${Math.floor(diffMs / 1000)} Sek.`
  }
  if (diffMs < 60_000 * 60) {
    return `vor ${Math.floor(diffMs / 60_000)} Min.`
  }
  if (diffMs < 60_000 * 60 * 24) {
    return `vor ${Math.floor(diffMs / (60_000 * 60))} Std.`
  }
  return `vor ${Math.floor(diffMs / (60_000 * 60 * 24))} Tagen`
}

/** All chat messages for a group, sorted by HLC (oldest first). */
export function selectChatMessages(
  state: GroupState,
  memberIdsByDevicePub: Readonly<Record<string, string>> = {},
): ChatMessageViewModel[] {
  const messages: ChatMessageViewModel[] = []

  for (const [messageId, messageState] of Object.entries(state.chatMessages)) {
    const { authorDevicePub, text, hlc, createdAtMs } = messageState
    const { name: authorName, avatar: authorAvatar, profileName: authorProfileName } = resolveAuthor(
      authorDevicePub,
      state,
      memberIdsByDevicePub,
    )

    messages.push({
      messageId,
      text,
      authorDevicePub,
      authorName,
      authorProfileName,
      authorDeviceName: state.deviceNames[authorDevicePub] ?? null,
      authorAvatar,
      createdAtMs,
      hlc,
    })
  }

  // Sort by HLC ascending (oldest first) for chronological display
  messages.sort((left, right) => compareHlc(left.hlc, right.hlc) || left.messageId.localeCompare(right.messageId))
  return messages
}

/** The HLC of the most recent chat message, or null if none exist. */
export function selectLastChatMessageHlc(state: GroupState): string | null {
  const messages = selectChatMessages(state)
  return messages.length > 0 ? messages[messages.length - 1].hlc : null
}

/** The number of unread chat messages (messages newer than the last read HLC). */
export function selectUnreadChatCount(state: GroupState, lastReadHlc: string): number {
  const messages = selectChatMessages(state)
  let count = 0
  for (const msg of messages) {
    if (compareHlc(msg.hlc, lastReadHlc) > 0) {
      count += 1
    }
  }
  return count
}

