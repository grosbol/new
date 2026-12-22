import { ArrowLeft, ChevronRight, FileKey2, Fingerprint, FolderOpen, KeyRound, LoaderCircle, Plus, Trash2, WandSparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { toAppError } from '../core/errors'
import { pickFile, pickVault, saveFile } from '../core/files'
import { defaultPassphrase, generatePassphrase } from '../core/generator'
import { removeVault, session } from '../core/session'
import { store, type VaultInfo } from '../core/store'
import { minMasterLength, strength, type Score } from '../core/strength'
import { createKeyFile, makeCredentials } from '../core/vault'
import { fmtDate, t, tError } from '../i18n'
import { Button, Confirm, Field, IconButton, Meter, SecretInput, toastError, useBack, useSession } from './common'

type View = { at: 'list' } | { at: 'create' } | { at: 'unlock'; info: VaultInfo }
export interface KeyFile {
  name: string
  data: ArrayBuffer
}

export function Unlock({ filling }: { filling: boolean }) {
  const { error } = useSession()
  const [vaults, setVaults] = useState<VaultInfo[] | null>(null)
  const [view, setView] = useState<View>({ at: 'list' })

  const refresh = useCallback(async () => {
    const list = (await store.list()).sort((a, b) => b.updatedAt - a.updatedAt)
    setVaults(list)
    return list
  }, [])
  useEffect(() => {
    refresh().then((l) => l.length === 1 && setView({ at: 'unlock', info: l[0] }), toastError)
  }, [refresh])

  const toList = () => {
    setView({ at: 'list' })
    void refresh()
  }
  useBack(view.at !== 'list', toList)

  const open = async () => {
    try {
      const f = await pickVault()
      if (!f) return
      const info = await session.import(f.name.replace(/\.kdbx$/i, ''), f.data, f.handle)
      await refresh()
      setView({ at: 'unlock', info })
    } catch (e) {
      toastError(e)
    }
  }

  return (
    <main className="door">
      <div className="door-panel">
        <div className="brand">
          <img src="/icon.svg" width="56" height="56" alt="" />
          <h1>{t('appName')}</h1>
          <p>{t('tagline')}</p>
        </div>
        {error && (
          <p className="banner bad" role="alert">
            {t('lastSaveFailed')}: {tError(error.code)}
          </p>
        )}
        {view.at === 'list' && vaults && (
          <>
            {vaults.length > 0 && (
              <section>
                <h2 className="eyebrow">{t('yourVaults')}</h2>
                <ul className="vaults">
                  {vaults.map((v) => (
                    <li key={v.id}>
                      <button onClick={() => setView({ at: 'unlock', info: v })}>
                        <KeyRound size={20} />
                        <span>
                          <b>{v.name}</b>
                          <small>{fmtDate(new Date(v.updatedAt))}</small>
                        </span>
                        <ChevronRight size={18} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {!filling && <div className="stack">
              <Button kind={vaults.length ? 'plain' : 'primary'} icon={<Plus size={18} />} onClick={() => setView({ at: 'create' })}>
                {t('createVault')}
              </Button>
              <Button icon={<FolderOpen size={18} />} onClick={open}>
                {t('openVault')}
              </Button>
            </div>}
            <p className="hint center">{t('offlineNote')}</p>
          </>
        )}
        {view.at === 'create' && <Create onBack={toList} />}
        {view.at === 'unlock' && <UnlockForm key={view.info.id} info={view.info} onBack={toList} filling={filling} />}
      </div>
    </main>
  )
}

function UnlockForm({ info, onBack, filling }: { info: VaultInfo; onBack: () => void; filling: boolean }) {
  const [password, setPassword] = useState('')
  const [keyFile, setKeyFile] = useState<KeyFile | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(tError(toAppError(e).code))
      setBusy(false)
    }
  }
  const quick = () => run(() => session.quickUnlock(info, { title: t('quickUnlock'), cancel: t('cancel') }))
  const asked = useRef(false)
  useEffect(() => {
    // Midt i et login skal biometrien komme frem af sig selv
    if (!filling || !info.quick || asked.current) return
    asked.current = true
    void quick()
  }, []) // eslint-disable-line
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => session.unlock(info, await makeCredentials(password, keyFile?.data), !!keyFile))
  }

  return (
    <form onSubmit={submit} className="stack" autoComplete="off">
      <div className="form-head">
        <IconButton label={t('back')} onClick={onBack}>
          <ArrowLeft size={20} />
        </IconButton>
        <h2>{info.name}</h2>
        {!filling && (
          <IconButton label={t('removeVault')} onClick={() => setAsking(true)}>
            <Trash2 size={18} />
          </IconButton>
        )}
      </div>
      <Field label={t('masterPassword')} error={error}>
        {(a) => <SecretInput {...a} what={t('masterPassword').toLowerCase()} autoFocus value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />}
      </Field>
      <KeyFilePicker value={keyFile} onChange={setKeyFile} />
      <Button type="submit" kind="primary" disabled={busy || (!password && !keyFile)} icon={busy ? <LoaderCircle size={18} className="spin" /> : undefined}>
        {t(busy ? 'unlocking' : 'unlock')}
      </Button>
      {info.quick && (
        <Button icon={<Fingerprint size={18} />} disabled={busy} onClick={quick}>
          {t('quickUnlock')}
        </Button>
      )}
      {asking && (
        <Confirm
          action={t('removeVault')}
          text={t('removeVaultConfirm', { name: info.name })}
          onClose={() => setAsking(false)}
          onYes={() => removeVault(info).then(onBack, toastError)}
        />
      )}
    </form>
  )
}

export function KeyFilePicker({ value, onChange, canCreate }: { value: KeyFile | null; onChange: (f: KeyFile | null) => void; canCreate?: boolean }) {
  const pick = () => pickFile().then((f) => f && onChange(f), toastError)
  const create = async () => {
    try {
      const data = (await createKeyFile()).slice()
      const name = `noegleskab-${new Date().toISOString().slice(0, 10)}.keyx`
      await saveFile(name, data)
      onChange({ name, data: data.buffer })
    } catch (e) {
      toastError(e)
    }
  }
  return (
    <div className="keyfile">
      {value ? (
        <>
          <span className="chip">
            <FileKey2 size={16} /> {value.name}
          </span>
          <Button kind="quiet" onClick={() => onChange(null)}>
            {t('removeKeyFile')}
          </Button>
        </>
      ) : (
        <>
          <Button kind="quiet" icon={<FileKey2 size={16} />} onClick={pick}>
            {t('chooseKeyFile')}
          </Button>
          {canCreate && (
            <Button kind="quiet" onClick={create}>
              {t('newKeyFile')}
            </Button>
          )}
        </>
      )}
      {canCreate && <p className="hint">{t('keyFileHint')}</p>}
    </div>
  )
}

/** Fælles for ny hvælving og skift af hovedadgangskode. */
export function MasterFields({ onReady }: { onReady: (v: { password: string; keyFile: KeyFile | null } | null) => void }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [keyFile, setKeyFile] = useState<KeyFile | null>(null)
  const [score, setScore] = useState<Score | null>(null)
  const min = minMasterLength(!!keyFile)

  useEffect(() => {
    let stale = false
    setScore(null)
    if (password) void strength(password).then((s) => !stale && setScore(s), toastError)
    return () => void (stale = true)
  }, [password])

  const long = [...password].length >= min
  const ok = long && score !== null && score >= 3 && password === repeat
  useEffect(() => {
    onReady(ok ? { password, keyFile } : null)
  }, [ok, password, keyFile]) // eslint-disable-line

  return (
    <>
      <Field label={t('masterPassword')} hint={t('minLength', { n: min })} error={long && score !== null && score < 3 ? t('tooWeak') : undefined}>
        {(a) => (
          <SecretInput
            {...a}
            what={t('masterPassword').toLowerCase()}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            extra={
              <IconButton label={t('suggest')} onClick={() => setPassword(generatePassphrase({ ...defaultPassphrase, separator: ' ' }))}>
                <WandSparkles size={18} />
              </IconButton>
            }
          />
        )}
      </Field>
      {password && score !== null && <Meter score={score} />}
      <Field label={t('repeatPassword')} error={repeat && !password.startsWith(repeat) ? t('mismatch') : undefined}>
        {(a) => <SecretInput {...a} what={t('masterPassword').toLowerCase()} value={repeat} onChange={(e) => setRepeat(e.target.value)} />}
      </Field>
      <KeyFilePicker value={keyFile} onChange={setKeyFile} canCreate />
    </>
  )
}

function Create({ onBack }: { onBack: () => void }) {
  const [name, setName] = useState(t('defaultVaultName'))
  const [ready, setReady] = useState<{ password: string; keyFile: KeyFile | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    try {
      await session.create(name.trim() || t('defaultVaultName'), await makeCredentials(ready.password, ready.keyFile?.data), !!ready.keyFile)
    } catch (err) {
      toastError(err)
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="stack" autoComplete="off">
      <div className="form-head">
        <IconButton label={t('back')} onClick={onBack}>
          <ArrowLeft size={20} />
        </IconButton>
        <h2>{t('createVault')}</h2>
      </div>
      <Field label={t('vaultName')}>{(a) => <input {...a} value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />}</Field>
      <MasterFields onReady={setReady} />
      <p className="banner">{t('noRecovery')}</p>
      <Button type="submit" kind="primary" disabled={!ready || busy} icon={busy ? <LoaderCircle size={18} className="spin" /> : undefined}>
        {t('createVault')}
      </Button>
    </form>
  )
}
