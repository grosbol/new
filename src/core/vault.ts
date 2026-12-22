import { toAppError } from './errors'
import {
  ByteUtils,
  Consts,
  Credentials,
  Int64,
  Kdbx,
  ProtectedValue,
  type Binary,
  type Creds,
  type Db,
  type Entry,
  type FieldValue,
  type Group,
} from './kdbx'
import { base32Encode, formatOtpUri, parseOtp, type Totp } from './otp'

/** RFC 9106, anden anbefalede profil: Argon2id, 64 MiB, 3 gennemløb, 4 baner. */
export const KDF_DEFAULT = { memoryMiB: 64, iterations: 3, parallelism: 4 }

export const STANDARD_FIELDS = ['Title', 'UserName', 'Password', 'URL', 'Notes'] as const
const OTP_FIELD = 'otp'
/** Felter som KeePass 2, KeeOtp og TrayTOTP bruger til TOTP */
const LEGACY_OTP = /^(TimeOtp-(Secret(-Hex|-Base32|-Base64)?|Algorithm|Length|Period)|TOTP Seed|TOTP Settings)$/
const PASSKEY = /^KPEX_PASSKEY_/

// ---- nøgler ----

export async function makeCredentials(password: string, keyFile?: ArrayBuffer | null): Promise<Creds> {
  const c = new Credentials(password ? ProtectedValue.fromString(password) : null, keyFile ?? null)
  try {
    await c.ready
  } catch (e) {
    throw toAppError(e)
  }
  return c
}

export interface KeyHashes {
  p?: string
  k?: string
}

/** Kun hashene gemmes til hurtig oplåsning, aldrig selve hovedadgangskoden. */
export const exportHashes = (c: Creds): KeyHashes => ({ p: c.passwordHash?.toBase64(), k: c.keyFileHash?.toBase64() })

export async function importHashes(h: KeyHashes): Promise<Creds> {
  const c = new Credentials(null)
  await c.ready
  if (h.p) c.passwordHash = ProtectedValue.fromBase64(h.p)
  if (h.k) c.keyFileHash = ProtectedValue.fromBase64(h.k)
  return c
}

/** KeePass-nøglefil version 2.0 med 256 tilfældige bit. */
export const createKeyFile = (): Promise<Uint8Array> =>
  Credentials.createKeyFileWithHash(crypto.getRandomValues(new Uint8Array(32)).buffer, 2)

// ---- database ----

export function createDb(name: string, creds: Creds): Db {
  const db = Kdbx.create(creds, name)
  db.header.versionMinor = 1
  setKdf(db, KDF_DEFAULT)
  db.meta.memoryProtection.password = true
  return db
}

export async function openDb(data: ArrayBuffer, creds: Creds): Promise<Db> {
  try {
    return await Kdbx.load(data, creds)
  } catch (e) {
    throw toAppError(e)
  }
}

export interface KdfInfo {
  name: string
  modern: boolean
  memoryMiB?: number
  iterations?: number
  parallelism?: number
}

export function setKdf(db: Db, p: typeof KDF_DEFAULT): void {
  if (db.versionMajor < 4) db.upgrade()
  db.setKdf(Consts.KdfId.Argon2id)
  const k = db.header.kdfParameters!
  k.set('M', 0x05, Int64.from(p.memoryMiB * 1024 * 1024))
  k.set('I', 0x05, Int64.from(p.iterations))
  k.set('P', 0x04, p.parallelism)
}

export function kdfInfo(db: Db): KdfInfo {
  const k = db.header.kdfParameters
  const id = k?.get('$UUID')
  const uuid = id instanceof ArrayBuffer ? ByteUtils.bytesToBase64(id) : ''
  if (!k || uuid === Consts.KdfId.Aes || !uuid) return { name: 'AES-KDF', modern: false }
  const n = (key: string) => {
    const v = k.get(key)
    return typeof v === 'number' ? v : v instanceof Int64 ? v.value : 0
  }
  const info = { memoryMiB: n('M') / 1048576, iterations: n('I'), parallelism: n('P') }
  const id2 = uuid === Consts.KdfId.Argon2id
  return { name: id2 ? 'Argon2id' : 'Argon2d', modern: info.memoryMiB >= 19, ...info }
}

export function cipherName(db: Db): string {
  return db.header.dataCipherUuid?.toString() === Consts.CipherId.ChaCha20 ? 'ChaCha20' : 'AES-256'
}

// ---- læsning ----

export const text = (v: FieldValue | undefined): string => (v === undefined ? '' : typeof v === 'string' ? v : v.getText())
export const field = (e: Entry, name: string) => text(e.fields.get(name))

export const root = (db: Db): Group => db.getDefaultGroup()
export const recycleBin = (db: Db): Group | undefined =>
  db.meta.recycleBinEnabled && db.meta.recycleBinUuid ? db.getGroup(db.meta.recycleBinUuid) : undefined

export function isInside(item: Entry | Group, group: Group | undefined): boolean {
  if (!group) return false
  let g: Group | undefined = 'groups' in item ? item : item.parentGroup
  while (g && g !== group) g = g.parentGroup
  return !!g
}

/** Alle poster der ikke ligger i papirkurven. */
export function liveEntries(db: Db): Entry[] {
  const bin = recycleBin(db)
  return [...root(db).allEntries()].filter((e) => !isInside(e, bin))
}

export function findEntry(db: Db, id: string): Entry | undefined {
  for (const e of root(db).allEntries()) if (e.uuid.id === id) return e
}

export function allTags(db: Db): string[] {
  return [...new Set(liveEntries(db).flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, 'da'))
}

export function groupPath(g: Group | undefined): string {
  const parts: string[] = []
  for (let x = g; x?.parentGroup; x = x.parentGroup) parts.unshift(x.name ?? '')
  return parts.join(' / ')
}

/** Søger i alt undtagen beskyttede felter. Alle ord skal findes. */
export function matches(e: Entry, query: string): boolean {
  const terms = query.toLocaleLowerCase('da').split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const hay = [...e.fields]
    .filter(([k, v]) => typeof v === 'string' && !PASSKEY.test(k) && k !== OTP_FIELD)
    .map(([, v]) => v as string)
    .concat(e.tags, groupPath(e.parentGroup))
    .join('\n')
    .toLocaleLowerCase('da')
  return terms.every((t) => hay.includes(t))
}

export const isExpired = (e: Entry, now = Date.now()) => !!e.times.expires && !!e.times.expiryTime && e.times.expiryTime.getTime() <= now

export function getOtp(e: Entry): string {
  const otp = field(e, OTP_FIELD)
  if (otp) return otp
  const algorithm = field(e, 'TimeOtp-Algorithm').replace(/^HMAC-/, '')
  const uri = (secret: string, digits: string, period: string) => {
    const q = new URLSearchParams({ secret, digits: digits || '6', period: period || '30' })
    if (algorithm) q.set('algorithm', algorithm)
    return `otpauth://totp/?${q}`
  }
  const len = field(e, 'TimeOtp-Length')
  const per = field(e, 'TimeOtp-Period')
  const b32 = field(e, 'TimeOtp-Secret-Base32')
  if (b32) return uri(b32.replace(/\s/g, ''), len, per)
  const other =
    (field(e, 'TimeOtp-Secret') && new TextEncoder().encode(field(e, 'TimeOtp-Secret'))) ||
    (field(e, 'TimeOtp-Secret-Hex') && ByteUtils.hexToBytes(field(e, 'TimeOtp-Secret-Hex'))) ||
    (field(e, 'TimeOtp-Secret-Base64') && new Uint8Array(ByteUtils.base64ToBytes(field(e, 'TimeOtp-Secret-Base64'))))
  if (other) return uri(base32Encode(other), len, per)
  const seed = field(e, 'TOTP Seed')
  if (seed) {
    const [period, digits] = field(e, 'TOTP Settings').split(';')
    const steam = digits === 'S'
    return uri(seed.replace(/\s/g, ''), steam ? '5' : digits, period) + (steam ? '&encoder=steam' : '')
  }
  return ''
}

export function readTotp(e: Entry): Totp | null {
  const raw = getOtp(e)
  if (!raw) return null
  try {
    return parseOtp(raw)
  } catch {
    return null
  }
}

/** Adgangsnøgler gemt af KeePassXC eller KeePassDX. De vises, men bruges ikke til login herfra. */
export function passkey(e: Entry): { rp: string; user: string } | null {
  const rp = field(e, 'KPEX_PASSKEY_RELYING_PARTY')
  return rp ? { rp, user: field(e, 'KPEX_PASSKEY_USERNAME') } : null
}

export interface CustomField {
  key: string
  value: string
  secret: boolean
}

export function customFields(e: Entry): CustomField[] {
  return [...e.fields]
    .filter(
      ([k]) => !(STANDARD_FIELDS as readonly string[]).includes(k) && k !== OTP_FIELD && !LEGACY_OTP.test(k) && !PASSKEY.test(k),
    )
    .map(([key, v]) => ({ key, value: text(v), secret: typeof v !== 'string' }))
}

export interface Attachment {
  name: string
  binary: Binary
}

export const attachments = (e: Entry): Attachment[] => [...e.binaries].map(([name, binary]) => ({ name, binary }))

export function binaryBytes(b: Binary): Uint8Array<ArrayBuffer> {
  const v = 'hash' in b ? b.value : b
  return new Uint8Array(v instanceof ProtectedValue ? v.getBinary() : v)
}

/** Kun http(s) bliver til et link. En fil udefra må ikke kunne snige javascript: ind. */
export function safeUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d+/.test(s) ? s : `https://${s}`)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

// ---- redigering ----

export interface Draft {
  title: string
  username: string
  password: string
  url: string
  notes: string
  otp: string
  tags: string[]
  /** yyyy-mm-dd eller tom */
  expires: string
  custom: CustomField[]
  attachments: Attachment[]
  groupId: string
}

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function draftOf(e: Entry): Draft {
  return {
    title: field(e, 'Title'),
    username: field(e, 'UserName'),
    password: field(e, 'Password'),
    url: field(e, 'URL'),
    notes: field(e, 'Notes'),
    otp: getOtp(e),
    tags: [...e.tags],
    expires: e.times.expires && e.times.expiryTime ? localDate(e.times.expiryTime) : '',
    custom: customFields(e),
    attachments: attachments(e),
    groupId: e.parentGroup?.uuid.id ?? '',
  }
}

export const emptyDraft = (groupId: string): Draft => ({
  title: '', username: '', password: '', url: '', notes: '', otp: '', tags: [], expires: '', custom: [], attachments: [], groupId,
})

const contentKey = ({ groupId: _g, attachments: a, ...d }: Draft) =>
  JSON.stringify([d, a.map((x) => [x.name, 'hash' in x.binary ? x.binary.hash : ''])])

export const sameDraft = (a: Draft, b: Draft) => a.groupId === b.groupId && contentKey(a) === contentKey(b)

/** Kaster AppError hvis OTP-feltet er ugyldigt. Skal kaldes før noget ændres. */
export function normalizeOtp(d: Draft): string {
  return d.otp.trim() ? formatOtpUri(parseOtp(d.otp), d.title, d.username) : ''
}

/** Gemmer kladden. Den tidligere udgave lægges i historikken, medmindre posten er ny. */
export function applyDraft(db: Db, entry: Entry | undefined, d: Draft): Entry {
  const before = entry && draftOf(entry)
  const otpChanged = d.otp.trim() !== (before?.otp ?? '')
  const otp = otpChanged ? normalizeOtp(d) : ''
  const group = db.getGroup(d.groupId) ?? entry?.parentGroup ?? root(db)
  const e = entry ?? db.createEntry(group)

  if (!before || contentKey(before) !== contentKey(d)) {
    if (entry) e.pushHistory()
    const put = (name: string, value: string, secret: boolean) =>
      e.fields.set(name, secret ? ProtectedValue.fromString(value) : value)
    // Behold beskyttelsen på felter som en anden app har markeret
    const keep = (name: string, value: string) => put(name, value, typeof (e.fields.get(name) ?? '') !== 'string')
    keep('Title', d.title.trim())
    keep('UserName', d.username)
    put('Password', d.password, true)
    keep('URL', d.url.trim())
    keep('Notes', d.notes)
    for (const c of customFields(e)) e.fields.delete(c.key)
    for (const c of d.custom) if (c.key.trim()) put(c.key.trim(), c.value, c.secret)
    if (otpChanged) {
      for (const k of [...e.fields.keys()]) if (k === OTP_FIELD || LEGACY_OTP.test(k)) e.fields.delete(k)
      if (otp) put(OTP_FIELD, otp, true)
    }
    e.tags = [...new Set(d.tags.map((x) => x.trim()).filter(Boolean))]
    if (d.expires !== (before?.expires ?? '')) {
      e.times.expires = !!d.expires
      if (d.expires) e.times.expiryTime = new Date(`${d.expires}T23:59:59`)
    }
    // En lagring imens kan have ryddet en endnu ubrugt vedhæftning væk
    for (const { binary } of d.attachments) if ('hash' in binary) db.binaries.addWithHash(binary)
    e.binaries = new Map(d.attachments.map((a) => [a.name, a.binary]))
    e.times.update()
    trimHistory(db, e)
  }
  if (e.parentGroup !== group) db.move(e, group)
  return e
}

function trimHistory(db: Db, e: Entry) {
  const max = db.meta.historyMaxItems
  if (typeof max === 'number' && max >= 0 && e.history.length > max) e.removeHistory(0, e.history.length - max)
}

export function restoreHistory(db: Db, e: Entry, index: number): void {
  const old = e.history[index]
  if (!old) return
  const { creationTime, locationChanged } = e.times
  // kdbxweb kopierer ikke customData, så det bevares her
  const customData = old.customData ?? e.customData
  e.pushHistory()
  e.copyFrom(old)
  e.customData = customData
  e.times.creationTime = creationTime
  e.times.locationChanged = locationChanged
  e.times.update()
  trimHistory(db, e)
}

/** Første gang til papirkurven, anden gang for altid. */
export function removeItem(db: Db, item: Entry | Group): 'recycled' | 'deleted' {
  const bin = recycleBin(db)
  if (db.meta.recycleBinEnabled === false || item === bin || isInside(item, bin)) {
    db.move(item, null)
    return 'deleted'
  }
  db.remove(item)
  return 'recycled'
}

export function emptyRecycleBin(db: Db): void {
  const bin = recycleBin(db)
  if (!bin) return
  for (const e of [...bin.entries]) db.move(e, null)
  for (const g of [...bin.groups]) db.move(g, null)
}

/** Gendan til den mappe posten kom fra, ellers til roden. */
export function restoreItem(db: Db, item: Entry): void {
  const bin = recycleBin(db)
  const prev = item.previousParentGroup && db.getGroup(item.previousParentGroup)
  db.move(item, prev && !isInside(prev, bin) ? prev : root(db))
}

export function mergeDb(local: Db, remote: Db): void {
  try {
    local.merge(remote)
  } catch (e) {
    throw toAppError(e)
  }
}

export async function saveDb(db: Db): Promise<ArrayBuffer> {
  db.cleanup({ historyRules: true, binaries: true })
  return db.save()
}

