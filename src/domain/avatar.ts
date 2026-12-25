/**
 * Avatar parsing (SPEC §8.9): an avatar is either an emoji (with a background
 * colour from a palette) or a photo (a data URL, resized client-side to
 * 96x96 WebP with a maximum of 16 KB).
 */

export const AVATAR_COLORS = ['#ffe0b2', '#c8e6c9', '#b3e5fc', '#d1c4e9', '#ffcdd2'] as const

export interface EmojiAvatar {
  kind: 'emoji'
  emoji: string
  color: string
}

export interface PhotoAvatar {
  kind: 'photo'
  dataUrl: string
}

export type AvatarSpec = EmojiAvatar | PhotoAvatar

export function parseAvatar(value: string | null | undefined): AvatarSpec | null {
  if (value === null || value === undefined || value.trim() === '') {
    return null
  }
  if (value.startsWith('data:')) {
    if (!/^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) {
      return null
    }
    return { kind: 'photo', dataUrl: value }
  }
  // Emoji avatar: a single non-whitespace grapheme. Extended_Pictographic
  // excludes ASCII digits and # / * which also carry the Emoji property.
  if (/\s/.test(value) || !/\p{Extended_Pictographic}/u.test(value)) {
    return null
  }
  return { kind: 'emoji', emoji: value, color: AVATAR_COLORS[0] }
}
