import { AppError } from './errors'

/** TOTP efter RFC 6238 (HOTP-trunkering fra RFC 4226) samt Steam-varianten. */
export interface Totp {
  secret: Uint8Array<ArrayBuffer>
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512'
  digits: number
  period: number
  steam: boolean
  label?: string
  issuer?: string
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEAM = '23456789BCDFGHJKMNPQRTVWXY'

export function base32Decode(input: string): Uint8Array<ArrayBuffer> {
  const clean = input.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '')
  if (!clean) throw new AppError('otpInvalid')
  const out = new Uint8Array(Math.floor((clean.length * 5) / 8))
  let bits = 0
  let value = 0
  let i = 0
  for (const ch of clean) {
    const v = B32.indexOf(ch)
    if (v < 0) throw new AppError('otpInvalid')
    value = ((value << 5) | v) & 0xffff
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out[i++] = (value >>> bits) & 0xff
    }
  }
  if (!out.length) throw new AppError('otpInvalid')
  return out
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffff
    bits += 8
    while (bits >= 5) {
      bits -= 5
      out += B32[(value >>> bits) & 31]
    }
  }
  if (bits) out += B32[(value << (5 - bits)) & 31]
  return out
}

function parseAlgorithm(raw: string | null | undefined): Totp['algorithm'] {
  const a = (raw ?? 'SHA1').toUpperCase().replace(/^HMAC-?/, '').replace(/-/g, '')
  if (a === 'SHA1') return 'SHA-1'
  if (a === 'SHA256') return 'SHA-256'
  if (a === 'SHA512') return 'SHA-512'
  throw new AppError('otpInvalid')
}

function check(t: Totp): Totp {
  const ok = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi
  if (!ok(t.digits, 5, 10) || !ok(t.period, 1, 86400)) throw new AppError('otpInvalid')
  return t
}

/** Tager både otpauth://-adresser og rå Base32-nøgler. */
export function parseOtp(input: string): Totp {
  const text = input.trim()
  if (!/^otpauth:/i.test(text)) {
    // Ældre KeePass-plugins gemte "key=...&step=30&size=6"
    const legacy = /(?:^|&)key=/i.test(text) ? new URLSearchParams(text) : null
    return check({
      secret: base32Decode(legacy ? (legacy.get('key') ?? '') : text),
      algorithm: parseAlgorithm(legacy?.get('otpHashMode')),
      digits: Number(legacy?.get('size') ?? 6),
      period: Number(legacy?.get('step') ?? 30),
      steam: false,
    })
  }
  const m = /^otpauth:\/\/([a-z]+)\/([^?]*)\?(.*)$/i.exec(text)
  if (!m) throw new AppError('otpInvalid')
  if (m[1].toLowerCase() === 'hotp') throw new AppError('otpHotp')
  if (m[1].toLowerCase() !== 'totp') throw new AppError('otpInvalid')
  let label = m[2]
  try {
    label = decodeURIComponent(label)
  } catch {
    // En forkert kodet etiket er kun kosmetisk
  }
  const q = new URLSearchParams(m[3])
  const steam = q.get('encoder')?.toLowerCase() === 'steam'
  return check({
    secret: base32Decode(q.get('secret') ?? ''),
    algorithm: parseAlgorithm(q.get('algorithm')),
    digits: steam ? 5 : Number(q.get('digits') ?? 6),
    period: Number(q.get('period') ?? 30),
    steam,
    label: label || undefined,
    issuer: q.get('issuer') ?? undefined,
  })
}

/** Samme form som KeePassXC skriver i feltet "otp". */
export function formatOtpUri(t: Totp, title: string, username: string): string {
  const issuer = t.issuer || title || 'KeePass'
  const label = t.label || `${issuer}:${username || 'none'}`
  const q = new URLSearchParams({
    secret: base32Encode(t.secret),
    period: String(t.period),
    digits: String(t.digits),
    issuer,
  })
  if (t.algorithm !== 'SHA-1') q.set('algorithm', t.algorithm.replace('-', ''))
  if (t.steam) q.set('encoder', 'steam')
  return `otpauth://totp/${encodeURIComponent(label)}?${q.toString().replace(/\+/g, '%20')}`
}

export async function totpCode(t: Totp, nowMs = Date.now()): Promise<string> {
  const counter = new DataView(new ArrayBuffer(8))
  counter.setBigUint64(0, BigInt(Math.floor(nowMs / 1000 / t.period)))
  const key = await crypto.subtle.importKey('raw', t.secret, { name: 'HMAC', hash: t.algorithm }, false, ['sign'])
  const mac = new DataView(await crypto.subtle.sign('HMAC', key, counter.buffer))
  let bin = mac.getUint32(mac.getUint8(mac.byteLength - 1) & 0xf) & 0x7fffffff
  if (t.steam) {
    let out = ''
    for (let i = 0; i < 5; i++) {
      out += STEAM[bin % STEAM.length]
      bin = Math.floor(bin / STEAM.length)
    }
    return out
  }
  return String(bin % 10 ** t.digits).padStart(t.digits, '0')
}

export const secondsLeft = (t: Pick<Totp, 'period'>, nowMs = Date.now()) => t.period - (Math.floor(nowMs / 1000) % t.period)
