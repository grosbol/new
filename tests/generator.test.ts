import { describe, expect, it } from 'vitest'
import { defaultPassphrase, defaultPassword, generatePassphrase, generatePassword, passphraseBits, passwordBits, randomInt, wordlist } from '../src/core/generator'

describe('generator', () => {
  it('overholder længde og tegntyper', () => {
    for (let i = 0; i < 300; i++) {
      const p = generatePassword({ ...defaultPassword, length: 8 })
      expect(p).toHaveLength(8)
      expect(p).toMatch(/[a-z]/)
      expect(p).toMatch(/[A-Z]/)
      expect(p).toMatch(/\d/)
      expect(p).toMatch(/[^A-Za-z0-9]/)
    }
  })
  it('undgår tegn der ligner hinanden', () => {
    expect(generatePassword({ ...defaultPassword, length: 128, readable: true })).not.toMatch(/[0O1lI|5S8B]/)
  })
  it('bruger hele EFF-listen', () => {
    expect(wordlist()).toHaveLength(7776)
    expect(new Set(wordlist()).size).toBe(7776)
    expect(generatePassphrase({ ...defaultPassphrase, separator: ' ' }).split(' ')).toHaveLength(6)
  })
  it('har rimelig entropi som standard', () => {
    expect(passwordBits(defaultPassword)).toBeGreaterThan(120)
    expect(passphraseBits(defaultPassphrase)).toBeGreaterThan(77)
  })
  it('randomInt er ensartet', () => {
    const n = new Array(6).fill(0)
    for (let i = 0; i < 60000; i++) n[randomInt(6)]++
    for (const c of n) expect(Math.abs(c - 10000)).toBeLessThan(600)
    expect(() => randomInt(0)).toThrow()
  })
})
