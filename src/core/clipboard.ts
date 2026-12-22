import { registerPlugin } from '@capacitor/core'
import { AppError } from './errors'
import { isNative } from './store'

/** Lille plugin i android/ og ios/: markerer indholdet som følsomt og rydder det, også når appen er i baggrunden. */
const SecureClipboard = registerPlugin<{ copy(o: { text: string; clearAfter: number }): Promise<void> }>('SecureClipboard')

let timer: ReturnType<typeof setTimeout> | undefined

/** @param clearAfter sekunder, 0 = ryd ikke */
export async function copyText(text: string, clearAfter: number): Promise<void> {
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', clear)
  try {
    if (isNative) return await SecureClipboard.copy({ text, clearAfter })
    await navigator.clipboard.writeText(text)
  } catch (e) {
    throw new AppError('clipboard', String(e))
  }
  if (clearAfter > 0) timer = setTimeout(clear, clearAfter * 1000)
}

function clear() {
  // Browseren tillader kun skrivning når siden har fokus, så prøv igen når brugeren vender tilbage
  document.removeEventListener('visibilitychange', clear)
  window.removeEventListener('focus', clear)
  navigator.clipboard.writeText('').catch(() => {
    document.addEventListener('visibilitychange', clear)
    window.addEventListener('focus', clear)
  })
}
