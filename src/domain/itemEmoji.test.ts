import { describe, expect, it } from 'vitest'
import { extractEmoji, guessItemEmoji } from './itemEmoji'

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

describe('extractEmoji', () => {
  it('extracts a plain emoji from text', () => {
    expect(extractEmoji('Milch \u{1F95B} kalt')).toBe('\u{1F95B}')
    expect(extractEmoji('\u{1F44D}')).toBe('\u{1F44D}')
  })

  it('extracts flags, keycaps, skin tones and ZWJ sequences', () => {
    expect(extractEmoji('Reise nach \u{1F1E9}\u{1F1EA}!')).toBe('\u{1F1E9}\u{1F1EA}')
    expect(extractEmoji('Drücke 1\uFE0F\u20E3')).toBe('1\uFE0F\u20E3')
    expect(extractEmoji('Daumen \u{1F44D}\u{1F3FD} hoch')).toBe('\u{1F44D}\u{1F3FD}')
    expect(extractEmoji('\u{1F468}\u200D\u{1F469}\u200D\u{1F467} Familie')).toBe('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}')
    expect(extractEmoji('Flug \u2708\uFE0F heute')).toBe('\u2708\uFE0F')
  })

  it('returns null without an emoji', () => {
    expect(extractEmoji('nur Text')).toBeNull()
    expect(extractEmoji('')).toBeNull()
    expect(extractEmoji('2 kg')).toBeNull()
  })

  it('returns the first emoji when several are present', () => {
    expect(extractEmoji('\u{1F95B} und \u{1F9C8}')).toBe('\u{1F95B}')
  })
})
