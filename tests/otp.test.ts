import { describe, expect, it } from 'vitest'
import { base32Decode, base32Encode, formatOtpUri, parseOtp, totpCode } from '../src/core/otp'

const enc = (s: string) => base32Encode(new TextEncoder().encode(s))
const seed = '12345678901234567890'

describe('TOTP', () => {
  // RFC 6238, tillæg B
  const vectors: [number, string, string, string][] = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ]
  it.each(vectors)('følger RFC 6238 ved t=%i', async (t, s1, s256, s512) => {
    const code = (alg: string, secret: string) =>
      totpCode(parseOtp(`otpauth://totp/x?secret=${enc(secret)}&algorithm=${alg}&digits=8`), t * 1000)
    expect(await code('SHA1', seed)).toBe(s1)
    expect(await code('SHA256', seed + seed.slice(0, 12))).toBe(s256)
    expect(await code('SHA512', seed.repeat(3) + '1234')).toBe(s512)
  })

  it('læser rå nøgler med mellemrum og små bogstaver', () => {
    expect([...base32Decode('jbsw y3dp-ehpk 3pxp')]).toEqual([...base32Decode('JBSWY3DPEHPK3PXP')])
  })

  it('bevarer alt gennem formatOtpUri', () => {
    const a = parseOtp('otpauth://totp/A%20B:me@x.dk?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256&digits=8&period=60&issuer=A%20B')
    expect(parseOtp(formatOtpUri(a, 't', 'u'))).toEqual(a)
  })

  it('giver fem Steam-tegn', async () => {
    expect(await totpCode(parseOtp('otpauth://totp/S?secret=JBSWY3DPEHPK3PXP&encoder=steam'), 0)).toMatch(/^[2-9B-Y]{5}$/)
  })

  it.each(['', 'ikke base32!', 'otpauth://hotp/x?secret=AAAA&counter=1', 'otpauth://totp/x?secret=JBSWY3DP&digits=99', 'otpauth://totp/x'])(
    'afviser %j',
    (s) => expect(() => parseOtp(s)).toThrow(),
  )
})
