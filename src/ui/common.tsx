import { Check, Copy, Eye, EyeOff, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { copyText } from '../core/clipboard'
import { toAppError } from '../core/errors'
import { session } from '../core/session'
import { settings } from '../core/settings'
import type { Score } from '../core/strength'
import { t, tError } from '../i18n'

export const useSession = () => {
  useSyncExternalStore(session.subscribe, session.snapshot)
  return session
}
export const useSettings = () => useSyncExternalStore(settings.subscribe, settings.get)

// ---- beskeder ----

interface Toast {
  id: number
  text: string
  bad?: boolean
  action?: { label: string; run: () => void }
}
let toasts: Toast[] = []
let nextId = 1
const toastListeners = new Set<() => void>()
const setToasts = (x: Toast[]) => {
  toasts = x
  for (const fn of toastListeners) fn()
}

export function toast(text: string, o: { bad?: boolean; action?: Toast['action']; sticky?: boolean } = {}) {
  const id = nextId++
  setToasts([...toasts.slice(-2), { id, text, bad: o.bad, action: o.action }])
  if (!o.sticky) setTimeout(() => setToasts(toasts.filter((x) => x.id !== id)), o.action || o.bad ? 8000 : 3500)
}
export const toastError = (e: unknown) => toast(tError(toAppError(e).code), { bad: true })

export function Toasts() {
  const list = useSyncExternalStore((fn) => (toastListeners.add(fn), () => toastListeners.delete(fn)), () => toasts)
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((x) => (
        <div key={x.id} className={x.bad ? 'toast bad' : 'toast'}>
          <span>{x.text}</span>
          {x.action && (
            <button
              onClick={() => {
                x.action!.run()
                setToasts(toasts.filter((y) => y.id !== x.id))
              }}
            >
              {x.action.label}
            </button>
          )}
          <button className="icon" aria-label={t('close')} onClick={() => setToasts(toasts.filter((y) => y.id !== x.id))}>
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}

// ---- tilbageknap (Android og browser) ----

const backStack: (() => void)[] = []
let guarded = false
const guard = () => {
  if (guarded) return
  guarded = true
  history.pushState({ guard: true }, '')
}
window.addEventListener('popstate', () => {
  guarded = false
  const top = backStack.at(-1)
  top?.()
  if (backStack.length > 1) guard()
})

/** Lader systemets tilbageknap lukke det øverste lag i stedet for appen. */
export function useBack(active: boolean, onBack: () => void) {
  const ref = useRef(onBack)
  ref.current = onBack
  useEffect(() => {
    if (!active) return
    const fn = () => {
      ref.current()
      // Laget kan vælge at blive stående, fx for at spørge først
      setTimeout(() => backStack.length && guard())
    }
    backStack.push(fn)
    guard()
    return () => void backStack.splice(backStack.indexOf(fn), 1)
  }, [active])
}

// ---- byggeklodser ----

export function Button({ kind = 'plain', icon, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'plain' | 'primary' | 'danger' | 'quiet'; icon?: ReactNode }) {
  return (
    <button type="button" {...p} className={`btn ${kind} ${p.className ?? ''}`}>
      {icon}
      {children && <span>{children}</span>}
    </button>
  )
}

export function IconButton({ label, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" title={label} aria-label={label} {...p} className={`icon ${p.className ?? ''}`}>
      {children}
    </button>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: (a: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode }) {
  const id = useId()
  const note = error || hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': note ? `${id}-n` : undefined, 'aria-invalid': error ? true : undefined })}
      {note && (
        <p id={`${id}-n`} className={error ? 'hint bad' : 'hint'}>
          {note}
        </p>
      )}
    </div>
  )
}

/** Skal kunne indsættes i (WCAG 2.2, 3.3.8), men ikke gemmes af browseren. */
export function SecretInput({ what, extra, ...p }: InputHTMLAttributes<HTMLInputElement> & { what: string; extra?: ReactNode }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="input-row">
      <input
        autoComplete="new-password"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        {...p}
        type={visible ? 'text' : 'password'}
        className="mono"
      />
      <IconButton label={t(visible ? 'hide' : 'show', { what })} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </IconButton>
      {extra}
    </div>
  )
}

export function CopyButton({ what, get }: { what: string; get: () => string | Promise<string> }) {
  const [done, setDone] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <IconButton
      label={t('copy', { what: what.toLowerCase() })}
      onClick={async () => {
        const s = settings.get().clipboardSeconds
        try {
          await copyText(await get(), s)
          setDone(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setDone(false), 1500)
          toast(t(s ? 'copiedClear' : 'copied', { what, s }))
        } catch (e) {
          toastError(e)
        }
      }}
    >
      {done ? <Check size={18} /> : <Copy size={18} />}
    </IconButton>
  )
}

/** Tal og symboler får egen farve, så koden er til at læse op. */
export function SecretText({ value }: { value: string }) {
  return (
    <span className="mono secret" translate="no">
      {(value.match(/\p{L}+|\p{N}+|[^\p{L}\p{N}]+/gu) ?? []).map((part, i) => (
        <span key={i} className={/^\p{L}/u.test(part) ? '' : /^\p{N}/u.test(part) ? 'num' : 'sym'}>
          {part}
        </span>
      ))}
    </span>
  )
}

export function Meter({ score }: { score: Score }) {
  return (
    <div className="meter" data-score={score}>
      <div aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <i key={n} className={n <= Math.max(score, 1) ? 'on' : ''} />
        ))}
      </div>
      <span>{t(`strength${score}`)}</span>
    </div>
  )
}

export function Tag({ title, size = 40 }: { title: string; size?: number }) {
  const ch = [...title.trim()][0]?.toLocaleUpperCase() ?? '?'
  return (
    <span className="keytag" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {ch}
    </span>
  )
}

export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children?: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
  }, [])
  useBack(true, onClose)
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <header>
          <h2 id={id}>{title}</h2>
          <IconButton label={t('close')} onClick={onClose}>
            <X size={20} />
          </IconButton>
        </header>
        {children}
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}

export function Confirm({ text, action, onYes, onClose }: { text: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Dialog
      title={action}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button
            kind="danger"
            onClick={() => {
              onClose()
              onYes()
            }}
          >
            {action}
          </Button>
        </>
      }
    >
      <p>{text}</p>
    </Dialog>
  )
}

export function Prompt({ title, label, initial = '', onSave, onClose }: { title: string; label: string; initial?: string; onSave: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(initial)
  const submit = () => {
    if (!v.trim()) return
    onClose()
    onSave(v.trim())
  }
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button kind="primary" disabled={!v.trim()} onClick={submit}>
            {t('save')}
          </Button>
        </>
      }
    >
      <Field label={label}>
        {(a) => <input {...a} autoFocus autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />}
      </Field>
    </Dialog>
  )
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}
