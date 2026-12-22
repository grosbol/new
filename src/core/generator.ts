import words from './eff-large.txt?raw'

export interface PasswordOptions {
  length: number
  lower: boolean
  upper: boolean
  digits: boolean
  symbols: boolean
  /** Udelad tegn der ligner hinanden */
  readable: boolean
}
export interface PassphraseOptions {
  words: number
  separator: string
  capitalize: boolean
  number: boolean
}

export const defaultPassword: PasswordOptions = { length: 20, lower: true, upper: true, digits: true, symbols: true, readable: false }
export const defaultPassphrase: PassphraseOptions = { words: 6, separator: '-', capitalize: false, number: false }

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!#$%&()*+,-./:;<=>?@[]^_{}~',
}
const LOOKALIKE = /[0O1lI|5S8B]/g

let list: string[] | undefined
export const wordlist = () => (list ??= words.trim().split(' '))

/** Ensartet tilfældigt tal i [0, max) uden modulo-skævhed. */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max < 1 || max > 2 ** 32) throw new RangeError('max')
  const limit = Math.floor(2 ** 32 / max) * max
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % max
}

export function charSets(o: PasswordOptions): string[] {
  const sets = (['lower', 'upper', 'digits', 'symbols'] as const)
    .filter((k) => o[k])
    .map((k) => (o.readable ? SETS[k].replace(LOOKALIKE, '') : SETS[k]))
  return sets.length ? sets : [SETS.lower]
}

export function generatePassword(o: PasswordOptions): string {
  const sets = charSets(o)
  const pool = sets.join('')
  const length = Math.max(o.length, sets.length)
  // Forkast og prøv igen til alle valgte tegntyper er med. Det holder fordelingen ensartet.
  for (;;) {
    let out = ''
    for (let i = 0; i < length; i++) out += pool[randomInt(pool.length)]
    if (sets.every((s) => [...out].some((c) => s.includes(c)))) return out
  }
}

export function generatePassphrase(o: PassphraseOptions): string {
  const w = wordlist()
  const picked = Array.from({ length: o.words }, () => {
    const word = w[randomInt(w.length)]
    return o.capitalize ? word[0].toUpperCase() + word.slice(1) : word
  })
  if (o.number) picked[randomInt(picked.length)] += String(randomInt(10))
  return picked.join(o.separator)
}

export const passwordBits = (o: PasswordOptions) => o.length * Math.log2(charSets(o).join('').length)
export const passphraseBits = (o: PassphraseOptions) =>
  o.words * Math.log2(wordlist().length) + (o.number ? Math.log2(10 * o.words) : 0)
