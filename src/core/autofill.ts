import { Capacitor, registerPlugin } from '@capacitor/core'
import type { Db, Entry } from './kdbx'
import { isNative } from './store'
import { field, liveEntries } from './vault'

export interface FillRequest {
  /** Sidens domæne, når der udfyldes i en browser */
  host?: string
  scheme?: string
  /** Appens pakkenavn og viste navn */
  app: string
  label: string
  /** Kun kendte browsere må selv oplyse hvilket domæne de viser */
  trusted: boolean
  wantsOtp: boolean
}

interface AutofillPlugin {
  /** Android: findes kun når appen er åbnet for at udfylde */
  request(): Promise<{ request?: FillRequest }>
  fill(o: { username: string; password: string; otp: string }): Promise<void>
  cancel(): Promise<void>
  status(): Promise<{ supported: boolean; enabled: boolean }>
  openSettings(): Promise<void>
  /** iOS: krypterer listen til udvidelsen */
  publish(o: { items: PublishedItem[] }): Promise<void>
  clear(): Promise<void>
}

export interface PublishedItem {
  id: string
  title: string
  username: string
  password: string
  hosts: string[]
}

export const autofill = registerPlugin<AutofillPlugin>('Autofill')
export const isIos = Capacitor.getPlatform() === 'ios'

export const fillRequest = async (): Promise<FillRequest | null> =>
  isNative && !isIos ? ((await autofill.request().catch(() => null))?.request ?? null) : null

interface Target {
  host?: string
  http?: boolean
  app?: string
}

/** Læser URL-feltet samt de ekstra adresser KeePassXC og KeePassDX gemmer. */
export function targets(e: Entry): Target[] {
  const raw = [field(e, 'URL')]
  for (const k of e.fields.keys()) if (/^(KP2A_URL|AndroidApp)/.test(k)) raw.push((/^AndroidApp/.test(k) ? 'androidapp://' : '') + field(e, k))
  return raw.flatMap((r): Target[] => {
    const s = r.trim()
    const app = /^androidapp:\/\/([\w.]+)/i.exec(s)
    if (app) return [{ app: app[1] }]
    if (!s) return []
    try {
      const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`)
      if (!/^https?:$/.test(u.protocol) || !u.hostname) return []
      return [{ host: u.hostname.replace(/^www\./, ''), http: u.protocol === 'http:' }]
    } catch {
      return []
    }
  })
}

/** Samme vært eller et underdomæne af den. Aldrig den anden vej, og aldrig en delvis tekst. */
export function hostMatches(saved: string, asked: string): boolean {
  const a = asked.toLowerCase().replace(/\.$/, '')
  const s = saved.toLowerCase().replace(/\.$/, '')
  return a === s || a === `www.${s}` || (s.includes('.') && !/^[\d.]+$/.test(s) && a.endsWith(`.${s}`))
}

export function suggests(e: Entry, r: FillRequest): boolean {
  return targets(e).some((t) => {
    if (t.app) return !r.trusted && t.app === r.app
    if (!r.trusted || !r.host || !t.host) return false
    // En kode til en https-side foreslås ikke på en ukrypteret udgave af siden
    if (r.scheme === 'http' && !t.http) return false
    return hostMatches(t.host, r.host)
  })
}

export const publishedItems = (db: Db): PublishedItem[] =>
  liveEntries(db)
    .filter((e) => field(e, 'Password'))
    .map((e) => ({
      id: e.uuid.id,
      title: field(e, 'Title'),
      username: field(e, 'UserName'),
      password: field(e, 'Password'),
      hosts: [...new Set(targets(e).flatMap((t) => (t.host && !t.http ? [t.host] : [])))],
    }))

/** Fejler det, slettes listen: hellere ingen forslag end forældede koder. */
export async function publish(db: Db): Promise<void> {
  try {
    await autofill.publish({ items: publishedItems(db) })
  } catch (e) {
    await autofill.clear().catch(() => {})
    throw e
  }
}
