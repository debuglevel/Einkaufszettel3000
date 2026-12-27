import { describe, expect, it } from 'vitest'
import { joinFragmentFromText, readJoinFragment } from './joinLink'

describe('readJoinFragment', () => {
  it('extracts the payload from a join hash', () => {
    expect(readJoinFragment('#/join/abc123')).toBe('abc123')
    expect(readJoinFragment('')).toBeNull()
    expect(readJoinFragment('#/liste')).toBeNull()
  })
})

describe('joinFragmentFromText', () => {
  it('accepts a full invite URL', () => {
    expect(joinFragmentFromText('https://app.example/#/join/abc123')).toBe('abc123')
    expect(joinFragmentFromText('https://app.example/#/join/abc123 ')).toBe('abc123')
  })

  it('accepts a bare payload without whitespace', () => {
    expect(joinFragmentFromText('abc123def456')).toBe('abc123def456')
  })

  it('rejects prose and empty input', () => {
    expect(joinFragmentFromText('Schau mal diese tolle Liste')).toBeNull()
    expect(joinFragmentFromText('')).toBeNull()
    expect(joinFragmentFromText('   ')).toBeNull()
  })
})
