import { readFile } from 'node:fs/promises'
import { addEntry, createVault, expect, lock, PW, saved, test, unlock } from './helpers'

test('låser efter inaktivitet og gemmer den halve redigering', async ({ page }) => {
  await page.clock.install()
  await createVault(page)
  await page.getByRole('button', { name: 'Ny post' }).click()
  await page.getByLabel('Titel').fill('Halvfærdig')
  await page.clock.fastForward('04:50')
  await expect(page.getByLabel('Titel')).toBeVisible()
  await page.clock.fastForward('00:15')
  await expect(page.getByRole('button', { name: 'Lås op', exact: true })).toBeVisible()
  await unlock(page)
  await expect(page.getByRole('button', { name: /Halvfærdig/ })).toBeVisible()
})

test('udklipsholderen ryddes', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.clock.install()
  await createVault(page)
  await addEntry(page, { Titel: 'A', Adgangskode: 'kopi-mig' })
  await page.getByRole('button', { name: 'Kopiér adgangskode' }).click()
  await expect(page.getByText('Ryddes om 30 sek.')).toBeVisible()
  const read = () => page.evaluate(() => navigator.clipboard.readText())
  expect(await read()).toBe('kopi-mig')
  await page.clock.fastForward(31_000)
  await expect.poll(read).toBe('')
})

test('biometrisk oplåsning med WebAuthn PRF', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, hasPrf: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  await createVault(page)
  await page.getByRole('button', { name: 'Indstillinger' }).click()
  await page.getByRole('button', { name: 'Slå til' }).click()
  await expect(page.getByText('Biometrisk oplåsning er slået til')).toBeVisible()

  // Hverken kode eller hash må ligge læsbart i lageret
  const leaked = await page.evaluate(async (pw) => {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pw)))]
    const needles = [pw, btoa(String.fromCharCode(...hash))]
    const db = await new Promise<IDBDatabase>((r) => (indexedDB.open('noegleskab').onsuccess = (e) => r((e.target as IDBOpenDBRequest).result)))
    const rows = await new Promise<{ quick: { data: ArrayBuffer } }[]>((r) => (db.transaction('info').objectStore('info').getAll().onsuccess = (e) => r((e.target as IDBRequest).result)))
    db.close()
    const text = JSON.stringify(rows) + new TextDecoder('latin1').decode(rows[0].quick.data) + JSON.stringify(localStorage)
    return needles.some((n) => text.includes(n))
  }, PW)
  expect(leaked).toBe(false)

  await lock(page)
  await page.getByRole('button', { name: 'Lås op med biometri' }).click()
  await expect(page.getByRole('heading', { name: 'Alle poster' })).toBeVisible()
})

test('skift af hovedadgangskode', async ({ page }) => {
  await createVault(page)
  await page.getByRole('button', { name: 'Indstillinger' }).click()
  await page.locator('.setting', { hasText: 'Skift hovedadgangskode' }).getByRole('button').click()
  const dialog = page.getByRole('dialog')
  const next = 'traktor violin sne kompas honning'
  await dialog.getByLabel('Hovedadgangskode', { exact: true }).fill(next)
  await dialog.getByLabel('Gentag hovedadgangskoden').fill(next)
  await dialog.getByRole('button', { name: 'Gem', exact: true }).click()
  await expect(page.getByText('Hovedadgangskoden er skiftet')).toBeVisible()
  await lock(page)
  await unlock(page)
  await expect(page.getByText('Forkert hovedadgangskode')).toBeVisible()
  await unlock(page, next)
  await expect(page.getByRole('heading', { name: 'Alle poster' })).toBeVisible()
})

test('læktjek sender kun fem tegn', async ({ page }) => {
  const urls: string[] = []
  await page.route('https://api.pwnedpasswords.com/**', (r) => {
    urls.push(r.request().url())
    // SHA-1('password') = 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8
    return r.fulfill({ body: '1E4C9B93F3F0682250B6CF8331B7EE68FD8:12345\r\n00000000000000000000000000000000000:0', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
  })
  await createVault(page)
  await addEntry(page, { Titel: 'Lækket', Adgangskode: 'password' })
  await page.getByRole('button', { name: 'Sikkerhed' }).click()
  await expect(page.getByRole('heading', { name: 'Svage' })).toBeVisible()
  expect(urls).toEqual([])
  await page.getByRole('button', { name: 'Tjek for læk' }).click()
  await expect(page.getByText('Set 12.345 gange i læk')).toBeVisible()
  expect(urls).toEqual(['https://api.pwnedpasswords.com/range/5BAA6'])
})

test('to faner overskriver ikke hinanden', async ({ page, context }) => {
  await createVault(page)
  const other = await context.newPage()
  await other.goto('/')
  await unlock(other)
  await addEntry(page, { Titel: 'Fra fane 1' })
  await addEntry(other, { Titel: 'Fra fane 2' })
  await expect(other.locator('.entries li')).toHaveCount(2)
})

test('holder en fil på disken i takt', async ({ playwright, baseURL }, info) => {
  // En rigtig profil i stedet for inkognito, hvor Chromium 153 går ned når et OPFS-håndtag gemmes
  const context = await playwright.chromium.launchPersistentContext(info.outputPath('profile'), { baseURL, locale: 'da-DK' })
  const page = context.pages()[0]
  // OPFS giver rigtige filhåndtag uden systemets dialog
  await page.addInitScript(() => {
    const get = async () => (await navigator.storage.getDirectory()).getFileHandle('v.kdbx', { create: true })
    Object.assign(window, { showSaveFilePicker: get, showOpenFilePicker: async () => [await get()] })
  })
  await createVault(page)
  await page.getByRole('button', { name: 'Indstillinger' }).click()
  await page.getByRole('button', { name: 'Knyt til en fil' }).click()
  await expect(page.getByText('Fil opdateret')).toBeVisible()
  const read = () => page.evaluate(async () => {
    const f = await (await (await navigator.storage.getDirectory()).getFileHandle('v.kdbx')).getFile()
    return [...new Uint8Array(await f.arrayBuffer())]
  })
  const before = await read()
  expect(before.slice(0, 4)).toEqual([0x03, 0xd9, 0xa2, 0x9a])
  await page.getByRole('button', { name: 'Koder', exact: true }).click()
  await addEntry(page, { Titel: 'Ny' })
  await expect.poll(read).not.toEqual(before)

  // Fjern den lokale kopi og åbn filen igen
  await lock(page)
  await page.getByRole('button', { name: 'Fjern fra denne enhed' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Fjern fra denne enhed' }).click()
  await page.getByRole('button', { name: 'Åbn KeePass-fil' }).click()
  await unlock(page)
  await expect(page.getByRole('button', { name: /Ny.*/ }).first()).toBeVisible()
  await expect(page.locator('.entries li')).toHaveCount(1)
  await saved(page)
  await context.close()
})

test('en gemt kopi kan åbnes, også når der gemmes imens', async ({ page }) => {
  await createVault(page)
  await page.getByRole('button', { name: 'Ny post' }).click()
  await page.getByLabel('Titel').fill('Med i kopien')
  await page.getByRole('button', { name: 'Gem', exact: true }).click()
  await page.getByRole('button', { name: 'Indstillinger' }).click()
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Gem en kopi' }).click()
  const copy = await readFile(await (await wait).path())
  await lock(page)
  await page.getByRole('button', { name: 'Fjern fra denne enhed' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Fjern fra denne enhed' }).click()
  await page.evaluate(() => Object.assign(window, { showOpenFilePicker: undefined }))
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Åbn KeePass-fil' }).click()
  await (await chooser).setFiles({ name: 'kopi.kdbx', mimeType: 'application/octet-stream', buffer: copy })
  await unlock(page)
  await expect(page.getByRole('button', { name: /Med i kopien/ })).toBeVisible()
})

test('virker uden net', async ({ page, context }) => {
  await createVault(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(async () => (await caches.keys()).length > 0)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await unlock(page)
  await expect(page.getByRole('heading', { name: 'Alle poster' })).toBeVisible()
})
