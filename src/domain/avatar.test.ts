import { describe, it, expect } from 'vitest'
import { parseAvatar, AVATAR_COLORS } from './avatar'

describe('parseAvatar', () => {
  it('returns null for null/undefined/empty', () => {
    expect(parseAvatar(null)).toBeNull()
    expect(parseAvatar(undefined)).toBeNull()
    expect(parseAvatar('')).toBeNull()
    expect(parseAvatar('   ')).toBeNull()
  })

  it('parses an emoji avatar with a palette colour', () => {
    const spec = parseAvatar('🦊')
    expect(spec).toEqual({ kind: 'emoji', emoji: '🦊', color: AVATAR_COLORS[0] })
  })

  it('parses a photo data URL', () => {
    const spec = parseAvatar('data:image/webp;base64,AAAA')
    expect(spec).toEqual({ kind: 'photo', dataUrl: 'data:image/webp;base64,AAAA' })
  })

  it('rejects invalid data URLs', () => {
    expect(parseAvatar('data:text/plain,hello')).toBeNull()
    expect(parseAvatar('data:image/png;base64')).toBeNull()
  })

  it('rejects strings that are not single emoji', () => {
    expect(parseAvatar('hello world')).toBeNull()
    expect(parseAvatar('1')).toBeNull()
  })
})
