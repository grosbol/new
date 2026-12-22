import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { addEntry, createVault, expect, test } from './helpers'

async function audit(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([])
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow, `${where} må ikke rulle vandret`).toBeLessThanOrEqual(0)
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`WCAG 2.2 AA, ${colorScheme}`, async ({ page, isMobile }, info) => {
    test.slow()
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    const shot = (n: string) => page.screenshot({ path: info.outputPath(`${n}.png`) })
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Opret hvælving' })).toBeVisible()
    await audit(page, 'start')
    await shot('1-start')
    await page.getByRole('button', { name: 'Opret hvælving' }).click()
    await page.getByLabel('Hovedadgangskode', { exact: true }).fill('sommer')
    await expect(page.locator('.meter')).toBeVisible()
    await audit(page, 'opret')
    await shot('2-opret')
    await createVault(page, 'Mine koder')
    const more: Record<string, string>[] = [
      { Titel: 'Netbank', Brugernavn: 'maja@eksempel.dk', Adgangskode: 'sommer2024', Tags: 'økonomi', Udløber: '2020-01-01' },
      { Titel: 'Webmail', Brugernavn: 'maja@eksempel.dk', Tags: 'privat' },
      { Titel: 'Forum', Brugernavn: 'maja_k', Adgangskode: 'sommer2024' },
      { Titel: 'Arbejde', Brugernavn: 'mk@eksempel.dk', Websted: 'https://intra.eksempel.dk', 'Nøgle til engangskode': 'JBSWY3DPEHPK3PXP', Noter: 'Ring til IT på 1234\nved problemer', Tags: 'arbejde, vigtig' },
    ]
    for (const e of more) {
      await addEntry(page, e)
      if (isMobile && e !== more.at(-1)) await page.goBack()
    }
    await page.getByRole('button', { name: 'Vis adgangskode' }).click()
    await expect(page.locator('.toast')).toHaveCount(0)
    await audit(page, 'post')
    await shot('3-post')
    await page.getByRole('button', { name: 'Rediger' }).click()
    await page.getByRole('button', { name: 'Tilføj felt' }).click()
    await expect(page.locator('.meter')).toBeVisible()
    await audit(page, 'rediger')
    await shot('4-rediger')
    await page.locator('form').getByRole('button', { name: 'Generator', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await audit(page, 'dialog')
    await shot('5-dialog')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Fjern Værdi' }).click()
    await page.getByRole('button', { name: 'Annuller' }).click()
    if (isMobile) {
      await page.goBack()
      await audit(page, 'liste')
      await shot('6-liste')
      await page.getByRole('button', { name: 'Vis mapper' }).click()
      await expect(page.getByRole('button', { name: 'Lås', exact: true })).toBeVisible()
      await audit(page, 'mapper')
      await shot('7-mapper')
      await page.goBack()
    }
    for (const n of ['Generator', 'Sikkerhed', 'Indstillinger']) {
      await page.getByRole('navigation', { name: 'Hovedmenu' }).getByRole('button', { name: n }).click()
      if (n === 'Sikkerhed') await expect(page.getByRole('heading', { name: 'Genbrugte' })).toBeVisible()
      await audit(page, n)
      await shot(`8-${n}`)
    }
  })
}
