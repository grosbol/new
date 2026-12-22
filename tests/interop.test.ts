import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import * as V from '../src/core/vault'

const python = process.env.PYTHON ?? 'python3'
const available = spawnSync(python, ['-c', 'import pykeepass']).status === 0
if (!available && process.env.CI) throw new Error('pykeepass mangler i CI')

it.skipIf(!available)('udveksler filer med pykeepass begge veje', { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'noegleskab-'))
  try {
    const [src, dst, key] = ['a.kdbx', 'b.kdbx', 'n.keyx'].map((f) => join(dir, f))
    const pw = 'fælles kodeord'
    const kf = await V.createKeyFile()
    writeFileSync(key, kf)
    const creds = await V.makeCredentials(pw, kf.slice().buffer)

    const db = V.createDb('Interop', creds)
    const group = db.createGroup(V.root(db), 'Bank')
    const e = V.applyDraft(db, undefined, { ...V.emptyDraft(group.uuid.id), title: 'Æble & <b>', password: 'gammel' })
    V.applyDraft(db, e, {
      ...V.draftOf(e), username: 'åse', password: 'p"<>&🔑', url: 'https://eksempel.dk', otp: 'JBSWY3DPEHPK3PXP',
      tags: ['arbejde', 'vigtig'], expires: '2031-02-03', custom: [{ key: 'PIN', value: '1234', secret: true }],
      attachments: [{ name: 'fil.txt', binary: await db.createBinary(new TextEncoder().encode('hej').buffer) }],
    })
    writeFileSync(src, new Uint8Array(await V.saveDb(db)))

    execFileSync(python, [join(import.meta.dirname, 'interop.py'), src, dst, key, pw], { stdio: 'pipe' })

    const back = await V.openDb(new Uint8Array(readFileSync(dst)).slice().buffer, creds)
    const n = V.liveEntries(back)[0]
    const d = V.draftOf(n)
    expect(d).toMatchObject({ title: 'Ørsted', username: 'bruger', password: 'hemmelig', url: 'https://python.org', tags: ['x', 'y'], expires: '2032-05-06' })
    expect(d.custom).toEqual([{ key: 'Svar', value: '42', secret: true }])
    expect(V.readTotp(n)?.digits).toBe(6)
    expect(new TextDecoder().decode(V.binaryBytes(d.attachments[0].binary))).toBe('data')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
