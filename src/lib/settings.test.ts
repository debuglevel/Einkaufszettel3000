import { describe, it, expect } from 'vitest'
import {
  DEFAULT_GROUPING,
  emojiWatermarkStyleKey,
  groupingKey,
  loadGrouping,
  loadEmojiWatermarkStyle,
  loadTapBehaviour,
  saveGrouping,
  saveEmojiWatermarkStyle,
  saveTapBehaviour,
  tapBehaviourKey,
} from './settings'

describe('settings', () => {
  it('default tap behaviour is details (user feedback)', () => {
    expect(loadTapBehaviour()).toBe('details')
  })

  it('loads saved tap behaviour', () => {
    localStorage.setItem(tapBehaviourKey(), 'details')
    expect(loadTapBehaviour()).toBe('details')
    localStorage.removeItem(tapBehaviourKey())
  })

  it('saves tap behaviour', () => {
    saveTapBehaviour('details')
    expect(loadTapBehaviour()).toBe('details')
    expect(localStorage.getItem(tapBehaviourKey())).toBe('details')
  })

  it('ignores invalid stored values', () => {
    localStorage.setItem(tapBehaviourKey(), 'bogus')
    expect(loadTapBehaviour()).toBe('details')
  })
})

describe('grouping settings', () => {
  it('defaults to both groupings disabled in default order', () => {
    expect(loadGrouping()).toEqual(DEFAULT_GROUPING)
  })

  it('saves and loads the configuration', () => {
    saveGrouping([{ kind: 'category', enabled: true }, { kind: 'list', enabled: false }])
    expect(loadGrouping()).toEqual([
      { kind: 'category', enabled: true },
      { kind: 'list', enabled: false },
    ])
    localStorage.removeItem(groupingKey())
  })

  it('falls back to the default for malformed values', () => {
    localStorage.setItem(groupingKey(), '{bogus')
    expect(loadGrouping()).toEqual(DEFAULT_GROUPING)
    localStorage.setItem(groupingKey(), JSON.stringify([{ kind: 'bogus', enabled: true }]))
    expect(loadGrouping()).toEqual(DEFAULT_GROUPING)
    localStorage.removeItem(groupingKey())
  })

  it('normalises partial configuration: missing kinds appended disabled, order preserved', () => {
    localStorage.setItem(groupingKey(), JSON.stringify([{ kind: 'category', enabled: true }]))
    expect(loadGrouping()).toEqual([
      { kind: 'category', enabled: true },
      { kind: 'list', enabled: false },
    ])
    localStorage.removeItem(groupingKey())
  })
})

describe('emoji watermark style', () => {
  it('defaults to muted', () => {
    expect(loadEmojiWatermarkStyle()).toBe('muted')
  })

  it('saves and loads the style, ignoring invalid values', () => {
    saveEmojiWatermarkStyle('monochrome')
    expect(loadEmojiWatermarkStyle()).toBe('monochrome')
    localStorage.removeItem(emojiWatermarkStyleKey())
    expect(loadEmojiWatermarkStyle()).toBe('muted')
    localStorage.setItem(emojiWatermarkStyleKey(), 'bogus')
    expect(loadEmojiWatermarkStyle()).toBe('muted')
    localStorage.removeItem(emojiWatermarkStyleKey())
  })
})
