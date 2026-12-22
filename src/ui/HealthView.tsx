import { ChevronRight, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { checkBreaches, checkHealth, type Health } from '../core/health'
import type { Entry } from '../core/kdbx'
import { session } from '../core/session'
import { field } from '../core/vault'
import { fmtDate, fmtNumber, t } from '../i18n'
import { Button, Tag, toastError } from './common'

export function HealthView({ onOpen }: { onOpen: (id: string) => void }) {
  const { db } = session.open!
  const [h, setH] = useState<Health | null>(null)
  const [breaches, setBreaches] = useState<Awaited<ReturnType<typeof checkBreaches>> | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let stale = false
    checkHealth(db).then((x) => !stale && setH(x), toastError)
    return () => void (stale = true)
  }, [db])

  const good = h && !h.weak.length && !h.reused.length && !h.expired.length
  return (
    <>
      <p className="lead">{t('healthIntro')}</p>
      {!h && <p role="status">{t('checking')}</p>}
      {good && (
        <div className="good">
          <ShieldCheck size={32} strokeWidth={1.5} />
          <div>
            <b>{t('healthGood')}</b>
            <p>{t('healthGoodHint', { n: h.checked })}</p>
          </div>
        </div>
      )}
      {h && <Findings title={t('weak')} items={h.weak.map((e) => [e, field(e, 'UserName')])} onOpen={onOpen} />}
      {h && <Findings title={t('reused')} items={h.reused.flatMap((g) => g.map((e): [Entry, string] => [e, t('sharedBy', { n: g.length })]))} onOpen={onOpen} />}
      {h && <Findings title={t('expiredPlural')} items={h.expired.map((e) => [e, fmtDate(e.times.expiryTime)])} onOpen={onOpen} />}

      <section className="card">
        <h2>{t('breachTitle')}</h2>
        <p>{t('breachIntro')}</p>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              setBreaches(await checkBreaches(db))
            } catch (e) {
              toastError(e)
            }
            setBusy(false)
          }}
        >
          {t(busy ? 'checking' : 'breachRun')}
        </Button>
        {breaches?.length === 0 && <p role="status">{t('breachNone')}</p>}
      </section>
      {breaches && <Findings title={t('breached')} items={breaches.map((b) => [b.entry, t('breachCount', { n: fmtNumber(b.count) })])} onOpen={onOpen} />}
    </>
  )
}

function Findings({ title, items, onOpen }: { title: string; items: [Entry, string][]; onOpen: (id: string) => void }) {
  if (!items.length) return null
  return (
    <section>
      <h2>
        {title} <span className="pill bad">{items.length}</span>
      </h2>
      <ul className="entries boxed">
        {items.map(([e, note]) => (
          <li key={e.uuid.id}>
            <button onClick={() => onOpen(e.uuid.id)}>
              <Tag title={field(e, 'Title')} />
              <span className="who">
                <b>{field(e, 'Title') || t('untitled')}</b>
                <small>{note}</small>
              </span>
              <ChevronRight size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
