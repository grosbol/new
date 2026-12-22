import { Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { autofill, suggests, type FillRequest } from '../core/autofill'
import type { Entry } from '../core/kdbx'
import { totpCode } from '../core/otp'
import { session } from '../core/session'
import { field, liveEntries, matches, readTotp } from '../core/vault'
import { t } from '../i18n'
import { IconButton, Tag, toastError, useBack } from './common'

/** Vises når Android har åbnet appen for at udfylde et login. */
export function Fill({ request }: { request: FillRequest }) {
  const { db } = session.open!
  const [query, setQuery] = useState('')
  const cancel = () => void autofill.cancel()
  useBack(true, cancel)
  const all = useMemo(
    () => liveEntries(db).sort((a, b) => field(a, 'Title').localeCompare(field(b, 'Title'), 'da', { sensitivity: 'base' })),
    [db],
  )
  const suggested = all.filter((e) => suggests(e, request))
  const found = query ? all.filter((e) => matches(e, query)) : []
  const target = request.trusted && request.host ? request.host : request.label

  const choose = async (e: Entry) => {
    try {
      const totp = readTotp(e)
      await autofill.fill({
        username: field(e, 'UserName'),
        password: field(e, 'Password'),
        otp: request.wantsOtp && totp ? await totpCode(totp) : '',
      })
    } catch (err) {
      toastError(err)
    }
  }
  const list = (entries: Entry[]) => (
    <ul className="entries boxed">
      {entries.map((e) => (
        <li key={e.uuid.id}>
          <button onClick={() => choose(e)}>
            <Tag title={field(e, 'Title')} />
            <span className="who">
              <b>{field(e, 'Title') || t('untitled')}</b>
              <small>{field(e, 'UserName')}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )

  return (
    <main className="page fill">
      <header className="form-head">
        <h1>{t('fillIn', { target })}</h1>
        <IconButton label={t('cancel')} onClick={cancel}>
          <X size={20} />
        </IconButton>
      </header>
      {request.trusted && request.host && <p className="hint">{t('fillVia', { app: request.label })}</p>}
      {request.scheme === 'http' && <p className="banner bad">{t('fillInsecure')}</p>}
      {request.host && !request.trusted && <p className="banner">{t('fillUntrusted', { app: request.label, host: request.host })}</p>}
      {!query && (suggested.length ? list(suggested) : <p>{t('fillNone')}</p>)}
      <div className="search">
        <Search size={18} aria-hidden="true" />
        <input type="search" value={query} autoComplete="off" aria-label={t('search')} placeholder={t('search')} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {query && (found.length ? list(found) : <p>{t('noHits')}</p>)}
      {!suggested.length && <p className="hint">{t(request.trusted ? 'fillHintSite' : 'fillHintApp', { app: request.app })}</p>}
    </main>
  )
}
