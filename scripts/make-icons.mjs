// Laver alle app-ikoner ud fra public/icon.svg
import { chromium } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'

const svg = readFileSync('public/icon.svg', 'utf8')
const square = svg.replace('rx="112" ', '')
const mark = svg.replace(/<rect[^>]*>/, '')
const browser = await chromium.launch()
const page = await browser.newPage()

async function render(path, size, art, { scale = 1, bg = 'transparent', round = false } = {}) {
  await page.setViewportSize({ width: size, height: size })
  const s = Math.round(size * scale)
  await page.setContent(
    `<style>body{margin:0;height:100vh;display:grid;place-items:center;background:${bg};${round ? 'border-radius:50%;overflow:hidden' : ''}}svg{width:${s}px;height:${s}px}html{background:transparent}</style>${art}`,
  )
  await page.screenshot({ path, omitBackground: bg === 'transparent' || round })
}

const GREEN = '#14302a'
await render('public/icon-192.png', 192, svg)
await render('public/icon-512.png', 512, svg)
await render('public/icon-180.png', 180, square, { bg: GREEN })
await render('public/icon-maskable-512.png', 512, mark, { bg: GREEN, scale: 0.8 })

const res = 'android/app/src/main/res'
if (existsSync(res)) {
  for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    await render(`${res}/mipmap-${d}/ic_launcher.png`, 48 * k, svg)
    await render(`${res}/mipmap-${d}/ic_launcher_round.png`, 48 * k, mark, { bg: GREEN, scale: 0.8, round: true })
    await render(`${res}/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, mark, { scale: 0.62 })
  }
}
const ios = 'ios/App/App/Assets.xcassets'
if (existsSync(ios)) {
  await render(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, square, { bg: GREEN })
  for (const n of ['', '-1', '-2']) await render(`${ios}/Splash.imageset/splash-2732x2732${n}.png`, 2732, mark, { bg: GREEN, scale: 0.2 })
}
await browser.close()
