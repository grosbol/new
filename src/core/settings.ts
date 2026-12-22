import { isNative } from './store'

export interface Settings {
  language: 'auto' | 'da' | 'en'
  theme: 'auto' | 'light' | 'dark'
  /** Minutter uden aktivitet, 0 = aldrig */
  idleMinutes: number
  /** Sekunder i baggrunden, 0 = aldrig */
  backgroundSeconds: number
  /** Sekunder før udklipsholderen ryddes, 0 = aldrig */
  clipboardSeconds: number
}

const KEY = 'noegleskab.settings'
const defaults: Settings = {
  language: 'auto',
  theme: 'auto',
  idleMinutes: 5,
  backgroundSeconds: isNative ? 60 : 300,
  clipboardSeconds: 30,
}

function load(): Settings {
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }
  } catch {
    return defaults
  }
}

let current = load()
const listeners = new Set<() => void>()

export const settings = {
  get: () => current,
  set(patch: Partial<Settings>) {
    current = { ...current, ...patch }
    localStorage.setItem(KEY, JSON.stringify(current))
    for (const fn of listeners) fn()
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
}
