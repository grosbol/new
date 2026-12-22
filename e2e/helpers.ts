import { test as base, expect, type Page } from '@playwright/test'

export const PW = 'lampe fjord sejler ugle kaktus'

/** Enhver konsolfejl eller CSP-overtrædelse får testen til at fejle. */
export const test = base.extend<{ clean: void }>({
  clean: [
    async ({ page }, use) => {
      const problems: string[] = []
      page.on('pageerror', (e) => problems.push(String(e)))
      page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(m.text()) && problems.push(m.text()))
      await use()
      expect(problems).toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

export async function createVault(page: Page, name = 'Test') {
  await page.goto('/')
  await page.getByRole('button', { name: 'Opret hvælving' }).click()
  await page.getByLabel('Navn på hvælvingen').fill(name)
  await page.getByLabel('Hovedadgangskode', { exact: true }).fill(PW)
  await page.getByLabel('Gentag hovedadgangskoden').fill(PW)
  await page.getByRole('button', { name: 'Opret hvælving' }).click()
  await expect(page.getByRole('heading', { name: 'Alle poster' })).toBeVisible()
}

export async function addEntry(page: Page, f: Record<string, string>) {
  await page.getByRole('button', { name: 'Ny post' }).click()
  for (const [label, value] of Object.entries(f)) await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByRole('button', { name: 'Gem', exact: true }).click()
  await expect(page.getByRole('article').getByRole('heading', { name: f.Titel })).toBeVisible()
  await saved(page)
}

export const saved = (page: Page) => expect(page.locator('.side-head small')).toHaveText('Gemt')

export async function unlock(page: Page, pw = PW) {
  await page.getByLabel('Hovedadgangskode', { exact: true }).fill(pw)
  await page.getByRole('button', { name: 'Lås op', exact: true }).click()
}

/** På mobil ligger sidepanelet bag menuknappen. */
export async function lock(page: Page) {
  const menu = page.getByRole('button', { name: 'Vis mapper' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('button', { name: 'Lås', exact: true }).click()
}
