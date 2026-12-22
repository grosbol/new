import { beforeAll, describe, expect, it } from 'vitest'
import { checkHealth } from '../src/core/health'
import { Consts, Int64, Kdbx, ProtectedValue, type Creds } from '../src/core/kdbx'
import * as V from '../src/core/vault'

const PW = 'korrekt hest batteri hæfteklamme'
let creds: Creds
beforeAll(async () => {
  creds = await V.makeCredentials(PW)
})

const quick = { memoryMiB: 1, iterations: 1, parallelism: 1 }
function db(name = 'Test') {
  const d = V.createDb(name, creds)
  V.setKdf(d, quick)
  return d
}
const draft = (d: ReturnType<typeof db>, x: Partial<V.Draft>) => ({ ...V.emptyDraft(V.root(d).uuid.id), ...x })

describe('hvælving', () => {
  it('oprettes som KDBX 4.1 med Argon2id efter RFC 9106', async () => {
    const d = V.createDb('Ny', creds)
    expect([d.versionMajor, d.versionMinor]).toEqual([4, 1])
    expect(V.kdfInfo(d)).toEqual({ name: 'Argon2id', modern: true, memoryMiB: 64, iterations: 3, parallelism: 4 })
    const again = await V.openDb(await V.saveDb(d), await V.makeCredentials(PW))
    expect([again.versionMajor, again.versionMinor]).toEqual([4, 1])
    expect(V.kdfInfo(again).name).toBe('Argon2id')
  })

  it('bevarer alle felter gennem lagring', async () => {
    const d = db()
    const bin = await d.createBinary(new Uint8Array([1, 2, 3]).buffer)
    const src = draft(d, {
      title: 'Æøå & <b>', username: 'mig@eksempel.dk', password: 'p"<>&\u{1F511}', url: 'https://eksempel.dk', notes: 'linje 1\nlinje 2',
      otp: 'JBSWY3DPEHPK3PXP', tags: ['arbejde', 'vigtig'], expires: '2031-02-03',
      custom: [{ key: 'PIN', value: '1234', secret: true }, { key: 'Kundenr.', value: '42', secret: false }],
      attachments: [{ name: 'nøgle.bin', binary: bin }],
    })
    V.applyDraft(d, undefined, src)
    const e = V.liveEntries(await V.openDb(await V.saveDb(d), creds))[0]
    const got = V.draftOf(e)
    expect({ ...got, otp: '', attachments: [] }).toEqual({ ...src, otp: '', attachments: [] })
    expect(got.otp).toMatch(/^otpauth:\/\/totp\/.*secret=JBSWY3DPEHPK3PXP/)
    expect([...V.binaryBytes(got.attachments[0].binary)]).toEqual([1, 2, 3])
    expect(typeof e.fields.get('Password')).toBe('object')
  })

  it('afviser forkert nøgle og filer der ikke er KDBX', async () => {
    const data = await V.saveDb(db())
    await expect(V.openDb(data, await V.makeCredentials('forkert'))).rejects.toMatchObject({ code: 'wrongKey' })
    await expect(V.openDb(new ArrayBuffer(64), creds)).rejects.toMatchObject({ code: 'notKdbx' })
  })

  it('opdager ændrede data', async () => {
    const data = new Uint8Array(await V.saveDb(db()))
    data[data.length - 40] ^= 1
    await expect(V.openDb(data.buffer, creds)).rejects.toThrow()
  })

  it('nægter at køre urimelige KDF-parametre', async () => {
    const d = db()
    d.header.kdfParameters!.set('M', 0x05, Int64.from(8 * 1024 ** 3))
    await expect(d.save()).rejects.toMatchObject({ code: 'kdfTooHeavy' })
  })

  it('virker med nøglefil og med gemte nøglehashe', async () => {
    const kf = await V.createKeyFile()
    const both = await V.makeCredentials(PW, kf.slice().buffer)
    const d = V.createDb('Nøglefil', both)
    V.setKdf(d, quick)
    const data = await V.saveDb(d)
    await V.openDb(data, await V.importHashes(JSON.parse(JSON.stringify(V.exportHashes(both)))))
    await expect(V.openDb(data, creds)).rejects.toMatchObject({ code: 'wrongKey' })
  })

  it('opgraderer AES-KDF til Argon2id', async () => {
    const d = db()
    d.setKdf(Consts.KdfId.Aes)
    expect(V.kdfInfo(d).modern).toBe(false)
    V.setKdf(d, quick)
    expect(V.kdfInfo(await V.openDb(await V.saveDb(d), creds)).name).toBe('Argon2id')
  })
})

describe('redigering', () => {
  it('lægger gamle udgaver i historikken og kan gendanne dem', () => {
    const d = db()
    const e = V.applyDraft(d, undefined, draft(d, { title: 'A', password: 'en' }))
    expect(e.history).toHaveLength(0)
    V.applyDraft(d, e, V.draftOf(e))
    expect(e.history).toHaveLength(0)
    V.applyDraft(d, e, { ...V.draftOf(e), password: 'to' })
    expect(e.history).toHaveLength(1)
    V.restoreHistory(d, e, 0)
    expect(V.field(e, 'Password')).toBe('en')
    expect(e.history.map((h) => V.field(h, 'Password'))).toEqual(['en', 'to'])
  })

  it('efterlader intet når OTP er ugyldig', () => {
    const d = db()
    expect(() => V.applyDraft(d, undefined, draft(d, { otp: '!!' }))).toThrow()
    expect(V.liveEntries(d)).toHaveLength(0)
  })

  it('rører ikke adgangsnøgler og ukendte felter fra andre apps', () => {
    const d = db()
    const e = V.applyDraft(d, undefined, draft(d, { title: 'A' }))
    e.fields.set('KPEX_PASSKEY_RELYING_PARTY', 'eksempel.dk')
    e.fields.set('KPEX_PASSKEY_PRIVATE_KEY_PEM', ProtectedValue.fromString('hemmelig'))
    V.applyDraft(d, e, { ...V.draftOf(e), title: 'B' })
    expect(V.field(e, 'KPEX_PASSKEY_PRIVATE_KEY_PEM')).toBe('hemmelig')
    expect(V.passkey(e)?.rp).toBe('eksempel.dk')
    expect(V.customFields(e)).toEqual([])
  })

  it('læser OTP fra KeePass 2 og ældre plugins', () => {
    const d = db()
    const e = V.applyDraft(d, undefined, draft(d, {}))
    e.fields.set('TimeOtp-Secret-Base32', 'JBSWY3DPEHPK3PXP')
    e.fields.set('TimeOtp-Algorithm', 'HMAC-SHA-256')
    e.fields.set('TimeOtp-Length', '8')
    expect(V.readTotp(e)).toMatchObject({ algorithm: 'SHA-256', digits: 8, period: 30 })
    V.applyDraft(d, e, { ...V.draftOf(e), otp: '' })
    expect(V.readTotp(e)).toBeNull()
    e.fields.set('TOTP Seed', 'JBSW Y3DP')
    e.fields.set('TOTP Settings', '30;S')
    expect(V.readTotp(e)?.steam).toBe(true)
  })

  it('sletter via papirkurven', () => {
    const d = db()
    const g = d.createGroup(V.root(d), 'Bank')
    const e = V.applyDraft(d, undefined, draft(d, { title: 'A', groupId: g.uuid.id }))
    expect(V.removeItem(d, e)).toBe('recycled')
    expect(V.liveEntries(d)).toHaveLength(0)
    V.restoreItem(d, e)
    expect(e.parentGroup).toBe(g)
    V.removeItem(d, e)
    expect(V.removeItem(d, e)).toBe('deleted')
    expect(V.findEntry(d, e.uuid.id)).toBeUndefined()
    expect(d.deletedObjects.map((o) => o.uuid?.id)).toContain(e.uuid.id)
  })

  it('søger på tværs, men aldrig i hemmeligheder', () => {
    const d = db()
    const e = V.applyDraft(d, undefined, draft(d, { title: 'Netbank', username: 'Åse', password: 'sesam', tags: ['bank'] }))
    expect(V.matches(e, 'åse BANK')).toBe(true)
    expect(V.matches(e, 'sesam')).toBe(false)
  })

  it('laver kun http-links', () => {
    expect(V.safeUrl('eksempel.dk')).toBe('https://eksempel.dk/')
    expect(V.safeUrl('localhost:8080/x')).toBe('https://localhost:8080/x')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'cmd://calc', '']) expect(V.safeUrl(bad)).toBeNull()
  })
})

describe('fletning og sundhed', () => {
  it('fletter ændringer fra to enheder', async () => {
    const a = db()
    const e = V.applyDraft(a, undefined, draft(a, { title: 'Fælles', password: '1' }))
    e.times.lastModTime = new Date(Date.now() - 60000)
    const b = await V.openDb(await V.saveDb(a), creds)
    V.applyDraft(a, undefined, draft(a, { title: 'Fra A' }))
    V.applyDraft(b, V.liveEntries(b)[0], { ...V.draftOf(V.liveEntries(b)[0]), password: '2' })
    V.applyDraft(b, undefined, draft(b, { title: 'Fra B' }))
    V.mergeDb(a, b)
    expect(V.liveEntries(a).map((x) => V.field(x, 'Title')).sort()).toEqual(['Fra A', 'Fra B', 'Fælles'])
    expect(V.field(V.findEntry(a, e.uuid.id)!, 'Password')).toBe('2')
    expect(() => V.mergeDb(a, Kdbx.create(creds, 'Anden'))).toThrow(expect.objectContaining({ code: 'differentVault' }))
  })

  it('finder svage, genbrugte og udløbne', async () => {
    const d = db()
    const add = (title: string, password: string, expires = '') => V.applyDraft(d, undefined, draft(d, { title, password, expires }))
    add('svag', 'sommer2024')
    add('g1', 'kX9#vLq2!mZt7$Rw')
    add('g2', 'kX9#vLq2!mZt7$Rw')
    add('ok', 'uT4&pQz8@nYb3^Hs', '2001-01-01')
    const pin = add('pin', '1234')
    pin.qualityCheck = false
    const h = await checkHealth(d)
    const t = (x: typeof h.weak) => x.map((e) => V.field(e, 'Title'))
    expect(t(h.weak)).toEqual(['svag'])
    expect(h.reused.map(t)).toEqual([['g1', 'g2']])
    expect(t(h.expired)).toEqual(['ok'])
    expect(h.checked).toBe(4)
  })
})
