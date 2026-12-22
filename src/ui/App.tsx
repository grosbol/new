import { useEffect } from 'react'
import { session } from '../core/session'
import { settings } from '../core/settings'
import type { FillRequest } from '../core/autofill'
import { lang } from '../i18n'
import { Toasts, useSession, useSettings } from './common'
import { Fill } from './Fill'
import { Main } from './Main'
import { Unlock } from './Unlock'

/** Måler på uret i stedet for at stole på timere, som sættes på pause når enheden sover. */
function useAutoLock(open: boolean) {
  useEffect(() => {
    if (!open) return
    let active = Date.now()
    let hidden = document.hidden ? Date.now() : 0
    const touch = () => {
      if (!check()) active = Date.now()
    }
    const check = () => {
      const { idleMinutes, backgroundSeconds } = settings.get()
      const now = Date.now()
      const expired = (idleMinutes > 0 && now - active > idleMinutes * 60_000) || (hidden > 0 && backgroundSeconds > 0 && now - hidden > backgroundSeconds * 1000)
      if (expired) void session.lock()
      return expired
    }
    const visibility = () => {
      if (document.hidden) hidden = Date.now()
      else {
        check()
        hidden = 0
      }
    }
    const timer = setInterval(check, 1000)
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of events) window.addEventListener(e, touch, { passive: true, capture: true })
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(timer)
      for (const e of events) window.removeEventListener(e, touch, { capture: true })
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [open])
}

export function App({ request }: { request: FillRequest | null }) {
  const { open, saving } = useSession()
  const s = useSettings()
  useAutoLock(!!open)

  useEffect(() => {
    document.documentElement.lang = lang()
    if (s.theme === 'auto') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = s.theme
  }, [s.language, s.theme])

  useEffect(() => {
    if (!saving) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saving])

  return (
    <>
      {!open ? <Unlock filling={!!request} /> : request ? <Fill request={request} /> : <Main key={open.info.id} />}
      <Toasts />
    </>
  )
}
