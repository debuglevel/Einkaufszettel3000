import { describe, expect, it } from 'vitest'
import { guessItemEmoji } from './itemEmoji'

describe('guessItemEmoji', () => {
  it('maps common grocery names to emojis', () => {
    expect(guessItemEmoji('Milch')?.emoji).toBe('\u{1F95B}')
    expect(guessItemEmoji('Butter')?.emoji).toBe('\u{1F9C8}')
    expect(guessItemEmoji('Kartoffeln')?.emoji).toBe('\u{1F954}')
    expect(guessItemEmoji('Toilettenpapier')?.emoji).toBe('\u{1F9FB}')
  })

  it('ignores quantities, units and filler words', () => {
    expect(guessItemEmoji('2 kg Kartoffeln')?.emoji).toBe('\u{1F954}')
    expect(guessItemEmoji('eine Flasche Milch')?.emoji).toBe('\u{1F95B}')
    expect(guessItemEmoji('3 Pck. Nudeln')?.emoji).toBe('\u{1F35D}')
  })

  it('handles umlauts and plural forms', () => {
    expect(guessItemEmoji('Äpfel')?.emoji).toBe('\u{1F34E}')
    expect(guessItemEmoji('Käse')?.emoji).toBe('\u{1F9C0}')
    expect(guessItemEmoji('Bananen')?.emoji).toBe('\u{1F34C}')
  })

  it('survives small typos via fuzzy matching', () => {
    expect(guessItemEmoji('Butterr')?.emoji).toBe('\u{1F9C8}')
    expect(guessItemEmoji('Milich')?.emoji).toBe('\u{1F95B}')
    expect(guessItemEmoji('Joghurth')?.emoji).toBe('\u{1F9CB}')
  })

  it('returns null when nothing fits', () => {
    expect(guessItemEmoji('Xylophon')).toBeNull()
    expect(guessItemEmoji('')).toBeNull()
  })
})
