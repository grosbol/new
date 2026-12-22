import { addEntry, createVault, expect, lock, PW, test, unlock } from './helpers'

test('opret, gem, lås og lås op', async ({ page, isMobile }) => {
  await createVault(page)
  await addEntry(page, { Titel: 'Netbank', Brugernavn: 'mig@eksempel.dk', Adgangskode: 'h3mmelig!', Websted: 'eksempel.dk', 'Nøgle til engangskode': 'JBSW Y3DP EHPK 3PXP' })

  const entry = page.getByRole('article')
  await expect(entry.getByText('h3mmelig!')).toHaveCount(0)
  await entry.getByRole('button', { name: 'Vis adgangskode' }).click()
  await expect(entry.locator('.secret')).toHaveText('h3mmelig!')
  await expect(entry.locator('.otp')).toHaveText(/^\d{3} \d{3}$/)
  await expect(entry.getByRole('link', { name: 'Åbn webstedet' })).toHaveAttribute('href', 'https://eksempel.dk/')

  if (isMobile) await page.goBack() // systemets tilbageknap lukker posten, ikke appen
  await expect(page.getByRole('heading', { name: 'Alle poster' })).toBeVisible()
  await lock(page)

  await unlock(page, 'forkert')
  await expect(page.getByText('Forkert hovedadgangskode')).toBeVisible()
  await unlock(page)
  await expect(page.getByRole('button', { name: /Netbank/ })).toBeVisible()

  await page.reload()
  await unlock(page)
  await page.getByRole('searchbox').fill('netb')
  await expect(page.locator('.entries li')).toHaveCount(1)
  await page.getByRole('searchbox').fill('h3mmelig')
  await expect(page.getByText('Ingen poster passer')).toBeVisible()
})

test('svage hovedadgangskoder afvises', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Opret hvælving' }).click()
  const submit = page.getByRole('button', { name: 'Opret hvælving' })
  for (const [pw, ok] of [['kort', false], ['aaaaaaaaaaaaaaaaaaaa', false], [PW, true]] as const) {
    await page.getByLabel('Hovedadgangskode', { exact: true }).fill(pw)
    await page.getByLabel('Gentag hovedadgangskoden').fill(pw)
    await (ok ? expect(submit).toBeEnabled() : expect(submit).toBeDisabled())
  }
})

test('rediger, historik, papirkurv og fortryd', async ({ page }) => {
  await createVault(page)
  await addEntry(page, { Titel: 'Forum', Adgangskode: 'gammel' })
  await page.getByRole('button', { name: 'Rediger' }).click()
  await page.getByLabel('Adgangskode', { exact: true }).fill('ny')
  await page.getByRole('button', { name: 'Annuller' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Annuller' }).click()
  await page.getByRole('button', { name: 'Gem', exact: true }).click()
  await page.getByText('Tidligere udgaver (1)').click()
  await page.locator('.history').getByRole('button', { name: 'Gendan' }).click()
  await page.locator('.rows').getByRole('button', { name: 'Vis adgangskode' }).click()
  await expect(page.locator('.rows .secret')).toHaveText('gammel')
  await page.getByRole('button', { name: 'Slet' }).click()
  await expect(page.getByText('Her er tomt endnu')).toBeVisible()
  await page.getByRole('button', { name: 'Fortryd' }).click()
  await expect(page.getByRole('button', { name: /Forum/ })).toBeVisible()
})
