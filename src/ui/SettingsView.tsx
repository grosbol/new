import { useEffect, useState, type ReactNode } from 'react'
import { autofill, isIos } from '../core/autofill'
import { canLinkFiles, pickFile, pickSaveHandle, safeName, saveFile } from '../core/files'
import { quickAvailable } from '../core/quick'
import { isNative } from '../core/store'
import { session } from '../core/session'
import { settings, type Settings } from '../core/settings'
import { cipherName, KDF_DEFAULT, kdfInfo, makeCredentials, setKdf } from '../core/vault'
import { t, type Key } from '../i18n'
import { Button, Dialog, toast, toastError, useSession, useSettings } from './common'
import { MasterFields, type KeyFile } from './Unlock'

export function SettingsView() {
  const s = useSession()
  const { db, info } = s.open!
  const [quick, setQuick] = useState<boolean | null>(null)
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => void quickAvailable().then(setQuick), [])

  const run = async (fn: () => Promise<unknown>, done?: Key) => {
    setBusy(true)
    try {
      if ((await fn()) !== false && done && !session.error) toast(t(done))
    } catch (e) {
      toastError(e)
    }
    setBusy(false)
  }
  const kdf = kdfInfo(db)
  const fileName = `${safeName(info.name)}.kdbx`

  return (
    <>
      <Section title={t('security')}>
        <Choice k="idleMinutes" label={t('idleLock')} options={[1, 5, 15, 60, 0]} unit="min" />
        <Choice k="backgroundSeconds" label={t('backgroundLock')} options={[30, 60, 300, 0]} unit="sec" />
        <Choice k="clipboardSeconds" label={t('clearClipboard')} options={[10, 30, 60, 0]} unit="sec" />
        <Item title={t('quickLabel')} hint={quick === false && !info.quick ? t('quickMissing') : t('quickHint')}>
          <Button
            disabled={busy || (!info.quick && !quick)}
            onClick={() => run(() => s.setQuick(!info.quick, { title: t('quickUnlock'), cancel: t('cancel') }), info.quick ? undefined : 'quickOn')}
          >
            {t(info.quick ? 'turnOff' : 'turnOn')}
          </Button>
        </Item>
        {isNative && <AutofillItem />}
        <Item title={t('changeMaster')}>
          <Button onClick={() => setChanging(true)}>{t('edit')}</Button>
        </Item>
      </Section>

      <Section title={t('filesSync')}>
        <Item title={t('exportCopy')} hint={t('exportHint')}>
          <Button disabled={busy} onClick={() => run(async () => saveFile(fileName, new Uint8Array(await s.exportCopy())))}>
            {t('exportCopy')}
          </Button>
        </Item>
        <Item title={t('mergeCopy')} hint={t('mergeHint')}>
          <Button
            disabled={busy}
            onClick={() =>
              run(async () => {
                const f = await pickFile()
                return f ? s.mergeFile(f.data) : false
              }, 'merged')
            }
          >
            {t('mergeCopy')}
          </Button>
        </Item>
        {canLinkFiles && (
          <Item
            title={info.file ? t('linkedTo', { name: info.file.name }) : t('linkFile')}
            hint={info.file ? t(s.fileState === 'synced' ? 'fileSynced' : s.fileState === 'error' ? 'fileError' : 'fileNeedsPermission') : t('linkHint')}
          >
            <Button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const h = await pickSaveHandle(fileName)
                  if (h) await s.linkFile(h)
                })
              }
            >
              {t('linkFile')}
            </Button>
          </Item>
        )}
      </Section>

      <Section title={t('encryption')}>
        <Item
          title={t('encFormat', { v: `${db.versionMajor}.${db.versionMinor}`, c: cipherName(db) })}
          hint={kdf.memoryMiB ? t('encKdf', { name: kdf.name, m: kdf.memoryMiB, i: kdf.iterations!, p: kdf.parallelism! }) : t('encOld', { name: kdf.name })}
        >
          {(!kdf.modern || kdf.name !== 'Argon2id') && (
            <Button
              disabled={busy}
              onClick={() =>
                run(() => {
                  setKdf(db, KDF_DEFAULT)
                  return s.commit()
                }, 'encUpgraded')
              }
            >
              {t('encUpgrade')}
            </Button>
          )}
        </Item>
      </Section>

      <Section title={t('appearance')}>
        <Pick k="theme" label={t('theme')} options={[['auto', t('auto')], ['light', t('light')], ['dark', t('dark')]]} />
        <Pick k="language" label={t('language')} options={[['auto', t('auto')], ['da', 'Dansk'], ['en', 'English']]} />
      </Section>
      {changing && <ChangeMaster onClose={() => setChanging(false)} />}
    </>
  )
}

function AutofillItem() {
  const s = useSession()
  const [status, setStatus] = useState({ supported: true, enabled: false })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const read = () => void autofill.status().then(setStatus, () => {})
    read()
    // Brugeren kommer tilbage fra systemets indstillinger
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [])
  const on = !!s.open!.info.autofill
  const toggle = async () => {
    setBusy(true)
    try {
      await s.setAutofill(!on)
      if (!on && !status.enabled) toast(t('autofillOn'), { action: { label: t('openSettings'), run: () => void autofill.openSettings() } })
    } catch (e) {
      toastError(e)
    }
    setBusy(false)
  }
  const hint = !status.supported ? t('quickMissing') : isIos ? t('autofillIos') : t(status.enabled ? 'autofillActive' : 'autofillAndroid')
  return (
    <Item title={t('autofill')} hint={hint}>
      <Button disabled={busy || !status.supported} onClick={() => (isIos ? toggle() : autofill.openSettings().catch(toastError))}>
        {t(!isIos ? 'openSettings' : on ? 'turnOff' : 'turnOn')}
      </Button>
    </Item>
  )
}

function ChangeMaster({ onClose }: { onClose: () => void }) {
  const [ready, setReady] = useState<{ password: string; keyFile: KeyFile | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!ready) return
    setBusy(true)
    try {
      await session.changeCredentials(await makeCredentials(ready.password, ready.keyFile?.data), !!ready.keyFile)
      toast(t('masterChanged'))
      onClose()
    } catch (e) {
      toastError(e)
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={t('changeMaster')}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button kind="primary" disabled={!ready || busy} onClick={save}>
            {t('save')}
          </Button>
        </>
      }
    >
      <div className="stack">
        <MasterFields onReady={setReady} />
        <p className="hint">{t('keepKeyFileNote')}</p>
      </div>
    </Dialog>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings">
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  )
}

function Item({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="setting">
      <div>
        <b>{title}</b>
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </div>
  )
}

function Choice({ k, label, options, unit }: { k: 'idleMinutes' | 'backgroundSeconds' | 'clipboardSeconds'; label: string; options: number[]; unit: 'min' | 'sec' }) {
  const text = (n: number) => (n === 0 ? t('never') : unit === 'sec' && n > 60 ? t('min', { n: n / 60 }) : t(unit, { n }))
  return <Pick k={k} label={label} options={options.map((n) => [String(n), n ? t('after', { n: text(n) }) : text(n)])} number />
}

function Pick({ k, label, options, number }: { k: keyof Settings; label: string; options: [string, string][]; number?: boolean }) {
  const s = useSettings()
  return (
    <label className="setting">
      <b>{label}</b>
      <select value={String(s[k])} onChange={(e) => settings.set({ [k]: number ? Number(e.target.value) : e.target.value })}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}
