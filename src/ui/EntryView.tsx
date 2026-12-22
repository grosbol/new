import { ArchiveRestore, ArrowLeft, Download, ExternalLink, Eye, EyeOff, Fingerprint, Paperclip, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { saveFile } from '../core/files'
import type { Entry } from '../core/kdbx'
import { secondsLeft, totpCode, type Totp } from '../core/otp'
import { session } from '../core/session'
import { attachments, binaryBytes, customFields, field, getOtp, groupPath, isExpired, isInside, passkey, readTotp, recycleBin, removeItem, restoreHistory, restoreItem, safeUrl } from '../core/vault'
import { fmtDate, t } from '../i18n'
import { Button, Confirm, CopyButton, IconButton, SecretText, Tag, toast, toastError } from './common'

export function EntryView({ entry, onBack, onEdit }: { entry: Entry; onBack: () => void; onEdit: () => void }) {
  const { db } = session.open!
  const [asking, setAsking] = useState(false)
  const title = field(entry, 'Title') || t('untitled')
  const inBin = isInside(entry, recycleBin(db))
  const url = field(entry, 'URL')
  const href = safeUrl(url)
  const pk = passkey(entry)
  const totp = readTotp(entry)

  const remove = () => {
    const how = removeItem(db, entry)
    void session.commit()
    onBack()
    if (how === 'recycled') {
      toast(t('movedToBin'), {
        action: {
          label: t('undo'),
          run: () => {
            if (session.open?.db !== db) return
            restoreItem(db, entry)
            void session.commit()
          },
        },
      })
    }
  }

  return (
    <article className="entry">
      <header>
        <IconButton label={t('back')} className="only-mobile" onClick={onBack}>
          <ArrowLeft size={20} />
        </IconButton>
        <Tag title={title} size={52} />
        <div className="entry-title">
          <h2>{title}</h2>
          <small>{groupPath(entry.parentGroup) || t('topFolder')}</small>
        </div>
        {inBin ? (
          <Button
            icon={<ArchiveRestore size={18} />}
            onClick={() => {
              restoreItem(db, entry)
              void session.commit()
              toast(t('restored'))
            }}
          >
            {t('restore')}
          </Button>
        ) : (
          <Button icon={<Pencil size={18} />} onClick={onEdit}>
            {t('edit')}
          </Button>
        )}
        <IconButton label={t(inBin ? 'deleteForever' : 'delete')} onClick={() => (inBin ? setAsking(true) : remove())}>
          <Trash2 size={18} />
        </IconButton>
      </header>

      {isExpired(entry) && (
        <p className="banner bad">
          {t('expired')} {fmtDate(entry.times.expiryTime)}
        </p>
      )}

      <dl className="rows">
        {field(entry, 'UserName') && <Row label={t('username')} value={field(entry, 'UserName')} />}
        {field(entry, 'Password') && <Row label={t('password')} value={field(entry, 'Password')} secret />}
        {totp && <OtpRow totp={totp} />}
        {!totp && getOtp(entry) && (
          <RowShell label={t('otp')}>
            <span className="bad">{t('otpBroken')}</span>
          </RowShell>
        )}
        {url && (
          <RowShell
            label={t('website')}
            actions={
              <>
                {href && (
                  <a className="icon" href={href} target="_blank" rel="noopener noreferrer" aria-label={t('openSite')} title={t('openSite')}>
                    <ExternalLink size={18} />
                  </a>
                )}
                <CopyButton what={t('website')} get={() => url} />
              </>
            }
          >
            {url}
          </RowShell>
        )}
        {pk && (
          <RowShell label={t('passkey')} actions={<Fingerprint size={18} aria-hidden="true" />}>
            {t('passkeyInfo', pk)}
          </RowShell>
        )}
        {customFields(entry).map((f) => (
          <Row key={f.key} label={f.key} value={f.value} secret={f.secret} />
        ))}
        {field(entry, 'Notes') && (
          <RowShell label={t('notes')} actions={<CopyButton what={t('notes')} get={() => field(entry, 'Notes')} />}>
            <span className="notes">{field(entry, 'Notes')}</span>
          </RowShell>
        )}
      </dl>

      {entry.binaries.size > 0 && (
        <section>
          <h3 className="eyebrow">{t('attachments')}</h3>
          <ul className="files">
            {attachments(entry).map((a) => (
              <li key={a.name}>
                <Paperclip size={16} />
                <span>{a.name}</span>
                <IconButton label={t('download', { what: a.name })} onClick={() => saveFile(a.name, binaryBytes(a.binary)).catch(toastError)}>
                  <Download size={18} />
                </IconButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      {entry.tags.length > 0 && (
        <p className="tags">
          {entry.tags.map((x) => (
            <span key={x} className="chip">
              {x}
            </span>
          ))}
        </p>
      )}

      {entry.history.length > 0 && !inBin && (
        <details className="history">
          <summary>
            {t('history')} ({entry.history.length})
          </summary>
          <ol reversed>
            {entry.history
              .map((h, i) => (
                <HistoryRow
                  key={i}
                  entry={h}
                  onRestore={() => {
                    restoreHistory(db, entry, i)
                    void session.commit()
                    toast(t('restored'))
                  }}
                />
              ))
              .reverse()}
          </ol>
        </details>
      )}

      <footer className="hint">
        {t('modified', { date: fmtDate(entry.times.lastModTime) })} · {t('created', { date: fmtDate(entry.times.creationTime) })}
      </footer>
      {asking && <Confirm action={t('deleteForever')} text={t('deleteForeverConfirm', { name: title })} onYes={remove} onClose={() => setAsking(false)} />}
    </article>
  )
}

function RowShell({ label, children, actions }: { label: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="row">
      <dt>{label}</dt>
      <dd>
        <span className="value">{children}</span>
        {actions && <span className="row-actions">{actions}</span>}
      </dd>
    </div>
  )
}

function Row({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useState(false)
  return (
    <RowShell
      label={label}
      actions={
        <>
          {secret && (
            <IconButton label={t(shown ? 'hide' : 'show', { what: label.toLowerCase() })} aria-pressed={shown} onClick={() => setShown(!shown)}>
              {shown ? <EyeOff size={18} /> : <Eye size={18} />}
            </IconButton>
          )}
          <CopyButton what={label} get={() => value} />
        </>
      }
    >
      {/* Altid lige mange prikker, så længden ikke afsløres */}
      {secret ? shown ? <SecretText value={value} /> : <span className="mono dots">••••••••••••</span> : value}
    </RowShell>
  )
}

function OtpRow({ totp }: { totp: Totp }) {
  const [now, setNow] = useState(Date.now)
  const [code, setCode] = useState('')
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])
  const step = Math.floor(now / 1000 / totp.period)
  const key = `${totp.secret.join()}|${totp.algorithm}|${totp.digits}|${totp.period}|${totp.steam}`
  useEffect(() => {
    let stale = false
    totpCode(totp).then((c) => !stale && setCode(c), toastError)
    return () => void (stale = true)
  }, [step, key]) // eslint-disable-line
  const left = secondsLeft(totp, now)
  const mid = Math.ceil(code.length / 2)
  return (
    <RowShell
      label={t('otp')}
      actions={
        <>
          <svg className={left <= 5 ? 'ring low' : 'ring'} viewBox="0 0 24 24" width="24" height="24" role="img" aria-label={t('secondsLeft', { s: left })}>
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="9" pathLength={totp.period} strokeDasharray={`${left} ${totp.period}`} />
          </svg>
          <CopyButton what={t('otp')} get={() => totpCode(totp)} />
        </>
      }
    >
      <span className="mono otp" translate="no">
        {totp.steam ? code : `${code.slice(0, mid)} ${code.slice(mid)}`}
      </span>
    </RowShell>
  )
}

function HistoryRow({ entry, onRestore }: { entry: Entry; onRestore: () => void }) {
  const [shown, setShown] = useState(false)
  return (
    <li>
      <div>
        <b>{fmtDate(entry.times.lastModTime)}</b>
        <small>
          {field(entry, 'Title')} · {field(entry, 'UserName')}
        </small>
        {shown && <SecretText value={field(entry, 'Password')} />}
      </div>
      <IconButton label={t(shown ? 'hide' : 'show', { what: t('password').toLowerCase() })} aria-pressed={shown} onClick={() => setShown(!shown)}>
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </IconButton>
      <Button kind="quiet" onClick={onRestore}>
        {t('restore')}
      </Button>
    </li>
  )
}
