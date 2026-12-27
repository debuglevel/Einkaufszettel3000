import { describe, expect, it } from 'vitest'
import { emojiMemoryKey, recallEmoji, rememberEmoji } from './emojiMemory'

describe('emojiMemory', () => {
  it('returns null for unknown names', () => {
    expect(recallEmoji('Sonnenblumenöl')).toBeNull()
  })

  it('remembers a choice and recalls it regardless of case/umlauts', () => {
    rememberEmoji('Käse', '\u{1F9C0}')
    expect(recallEmoji('Käse')).toBe('\u{1F9C0}')
    expect(recallEmoji('käse')).toBe('\u{1F9C0}')
    expect(recallEmoji('KAese')).toBe('\u{1F9C0}')
    localStorage.removeItem(emojiMemoryKey())
  })

  it('overwrites a previous choice', () => {
    rememberEmoji('Milch', '\u{1F95B}')
    rememberEmoji('Milch', '\u{1F968}')
    expect(recallEmoji('Milch')).toBe('\u{1F968}')
    localStorage.removeItem(emojiMemoryKey())
  })

  it('ignores malformed stored data', () => {
    localStorage.setItem(emojiMemoryKey(), '{bogus')
    expect(recallEmoji('Milch')).toBeNull()
    localStorage.removeItem(emojiMemoryKey())
  })
})
