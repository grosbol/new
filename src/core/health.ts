import { toHex } from './bytes'
import { AppError } from './errors'
import type { Db, Entry } from './kdbx'
import { strength } from './strength'
import { field, isExpired, liveEntries } from './vault'

export interface Health {
  checked: number
  weak: Entry[]
  reused: Entry[][]
  expired: Entry[]
}

/**
 * Kører helt lokalt. Alder tæller bevidst ikke med: NIST SP 800-63B-4 fraråder at skifte
 * adgangskoder efter kalenderen, når der ikke er tegn på at de er lækket.
 */
export async function checkHealth(db: Db): Promise<Health> {
  // qualityCheck=false er KDBX 4.1's måde at undtage fx pinkoder på
  const entries = liveEntries(db).filter((e) => field(e, 'Password') && e.qualityCheck !== false)
  const byPassword = new Map<string, Entry[]>()
  for (const e of entries) {
    const pw = field(e, 'Password')
    byPassword.set(pw, [...(byPassword.get(pw) ?? []), e])
  }
  const weak: Entry[] = []
  for (const [password, group] of byPassword) {
    if ((await strength(password)) < 3) weak.push(...group)
  }
  return {
    checked: entries.length,
    weak,
    reused: [...byPassword.values()].filter((g) => g.length > 1),
    expired: liveEntries(db).filter((e) => isExpired(e)),
  }
}

export const HIBP = 'https://api.pwnedpasswords.com'

/**
 * Have I Been Pwned med k-anonymitet: kun de første 5 tegn af SHA-1-hashen forlader enheden,
 * og svaret fyldes op, så dets størrelse ikke røber noget.
 */
export async function checkBreaches(db: Db): Promise<{ entry: Entry; count: number }[]> {
  const entries = liveEntries(db).filter((e) => field(e, 'Password'))
  const byHash = new Map<string, Entry[]>()
  for (const e of entries) {
    const h = toHex(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(field(e, 'Password')))).toUpperCase()
    byHash.set(h, [...(byHash.get(h) ?? []), e])
  }
  const hits: { entry: Entry; count: number }[] = []
  const queue = [...byHash]
  const work = async () => {
    for (let job = queue.pop(); job; job = queue.pop()) {
      const [hash, group] = job
      const res = await fetch(`${HIBP}/range/${hash.slice(0, 5)}`, {
        headers: { 'Add-Padding': 'true' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!res.ok) throw new Error(String(res.status))
      const line = (await res.text()).split(/\r?\n/).find((l) => l.startsWith(hash.slice(5)))
      const count = Number(line?.split(':')[1] ?? 0)
      if (count > 0) for (const entry of group) hits.push({ entry, count })
    }
  }
  try {
    await Promise.all(Array.from({ length: 4 }, work))
  } catch (e) {
    throw new AppError('breachOffline', e instanceof Error ? e.message : undefined)
  }
  return hits.sort((a, b) => b.count - a.count)
}
