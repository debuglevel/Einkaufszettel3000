import { describe, it, expect } from 'vitest'
import { loadTapBehaviour, saveTapBehaviour, tapBehaviourKey } from './settings'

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