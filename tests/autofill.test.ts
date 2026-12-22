import { expect, it } from 'vitest'
import { hostMatches, publishedItems, suggests, type FillRequest } from '../src/core/autofill'
import { createDb, applyDraft, emptyDraft, makeCredentials, removeItem, root } from '../src/core/vault'

const chrome = (host: string, scheme = 'https'): FillRequest => ({ host, scheme, app: 'com.android.chrome', label: 'Chrome', trusted: true, wantsOtp: false })

it.each([
  ['eksempel.dk', 'eksempel.dk', true],
  ['eksempel.dk', 'login.eksempel.dk', true],
  ['eksempel.dk', 'WWW.Eksempel.dk.', true],
  ['login.eksempel.dk', 'eksempel.dk', false],
  ['eksempel.dk', 'ondeksempel.dk', false],
  ['eksempel.dk', 'eksempel.dk.ond.com', false],
  ['dk', 'eksempel.dk', false],
  ['1.2', '9.1.2', false],
])('hostMatches(%s, %s) = %s', (saved, asked, ok) => expect(hostMatches(saved, asked)).toBe(ok))

it('foreslår kun poster til det rigtige sted', async () => {
  const db = createDb('T', await makeCredentials('x'))
  const add = (url: string, extra = '') =>
    applyDraft(db, undefined, { ...emptyDraft(root(db).uuid.id), title: url, password: 'p', url, custom: extra ? [{ key: 'KP2A_URL_1', value: extra, secret: false }] : [] })
  const site = add('https://www.eksempel.dk/login', 'https://andet.dk')
  const app = add('androidapp://dk.bank.app')
  const plain = add('http://router.lan')

  expect(suggests(site, chrome('eksempel.dk'))).toBe(true)
  expect(suggests(site, chrome('id.andet.dk'))).toBe(true)
  expect(suggests(site, chrome('eksempel.dk', 'http'))).toBe(false)
  expect(suggests(plain, chrome('router.lan', 'http'))).toBe(true)
  // En app der ikke er en kendt browser, kan påstå hvad som helst om domænet
  expect(suggests(site, { ...chrome('eksempel.dk'), app: 'ond.app', trusted: false })).toBe(false)
  const bank = { app: 'dk.bank.app', label: 'Bank', trusted: false, wantsOtp: false }
  expect(suggests(app, bank)).toBe(true)
  expect(suggests(app, { ...bank, app: 'dk.bank.app.falsk' })).toBe(false)

  removeItem(db, app)
  expect(publishedItems(db).map((i) => i.hosts)).toEqual([['eksempel.dk', 'andet.dk'], []])
})
