import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { suggests } from '../src/core/autofill'
import { applyDraft, createDb, emptyDraft, field, liveEntries, makeCredentials, openDb, root, saveDb } from '../src/core/vault'

// Hvælvingen som AutofillTest.java bruger. Slet filen og kør testen for at lave den forfra.
const DIR = 'android/app/src/androidTest/assets'

it('Android-testens hvælving kan åbnes og har den rigtige post', async () => {
  if (!existsSync(`${DIR}/vault.bin`)) {
    const db = createDb('Test', await makeCredentials('testkode'))
    const add = (title: string, password: string, url: string) =>
      applyDraft(db, undefined, { ...emptyDraft(root(db).uuid.id), title, username: 'maja', password, url })
    add('Den rigtige', 'h3mmelig', 'androidapp://app.noegleskab.test')
    add('En anden', 'forkert', 'https://eksempel.dk')
    mkdirSync(DIR, { recursive: true })
    writeFileSync(`${DIR}/vault.bin`, new Uint8Array(await saveDb(db)))
  }
  const db = await openDb(new Uint8Array(readFileSync(`${DIR}/vault.bin`)).buffer as ArrayBuffer, await makeCredentials('testkode'))
  const app = 'app.noegleskab.test'
  const hits = liveEntries(db).filter((e) => suggests(e, { app, label: app, trusted: false, wantsOtp: false }))
  expect(hits.map((e) => field(e, 'Title'))).toEqual(['Den rigtige'])
})
