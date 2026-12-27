import { describe, expect, it } from 'vitest'
import { readViewHash } from './viewHash'

const VIEWS = ['gruppe', 'liste', 'chat', 'stores', 'rezept', 'mehr', 'technik']

describe('readViewHash', () => {
  it('reads a valid view hash', () => {
    expect(readViewHash('#/chat', VIEWS)).toBe('chat')
    expect(readViewHash('#/liste', VIEWS)).toBe('liste')
  })

  it('returns null for join links, unknown ids, extra segments and empty hashes', () => {
    expect(readViewHash('#/join/some-payload', VIEWS)).toBeNull()
    expect(readViewHash('#/bogus', VIEWS)).toBeNull()
    expect(readViewHash('#/chat/extra', VIEWS)).toBeNull()
    expect(readViewHash('', VIEWS)).toBeNull()
  })
})
