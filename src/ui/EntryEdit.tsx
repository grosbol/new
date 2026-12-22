import { Paperclip, Plus, QrCode, Trash2, WandSparkles, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { AppError, toAppError } from '../core/errors'
import { pickFile, readQr } from '../core/files'
import { defaultPassword, generatePassword } from '../core/generator'
import type { Entry, Group } from '../core/kdbx'
import { session } from '../core/session'
import { strength, type Score } from '../core/strength'
import { applyDraft, draftOf, emptyDraft, findEntry, normalizeOtp, recycleBin, root, sameDraft, type CustomField, type Draft } from '../core/vault'
import { t, tError } from '../i18n'
import { Button, Confirm, Field, IconButton, Meter, SecretInput, Switch, toastError, useBack } from './common'
import { GeneratorDialog } from './Generator'

type Row = CustomField & { id: number }
let rowId = 0

export function EntryEdit({ entry, groupId, leave, onClose }: { entry?: Entry; groupId: string; leave: RefObject<(then: () => void) => void>; onClose: (id: string | null) => void }) {
  const { db } = session.open!
  const [initial] = useState<Draft>(() => (entry ? draftOf(entry) : { ...emptyDraft(groupId), password: generatePassword(defaultPassword) }))
  const [d, setD] = useState<Draft>(initial)
  const [rows, setRows] = useState<Row[]>(() => initial.custom.map((c) => ({ ...c, id: rowId++ })))
  const [tags, setTags] = useState(initial.tags.join(', '))
  const [otpError, setOtpError] = useState('')
  const [score, setScore] = useState<Score | null>(null)
  const [generating, setGenerating] = useState(false)
  const [asking, setAsking] = useState<(() => void) | null>(null)
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }))

  const draft: Draft = { ...d, custom: rows.map(({ id: _, ...c }) => c), tags: tags.split(',').map((x) => x.trim()).filter(Boolean) }
  const dirty = !sameDraft(draft, initial)

  useEffect(() => {
    let stale = false
    setScore(null)
    if (d.password) void strength(d.password, [d.title, d.username]).then((s) => !stale && setScore(s), toastError)
    return () => void (stale = true)
  }, [d.password, d.title, d.username])

  const store = (x: Draft): string => {
    // Posten kan være slettet på en anden enhed imens. Så gemmes den som ny.
    const target = entry && findEntry(db, entry.uuid.id)
    const e = applyDraft(db, target, x)
    void session.commit()
    return e.uuid.id
  }
  const submit = (ev?: FormEvent) => {
    ev?.preventDefault()
    try {
      onClose(store(draft))
    } catch (e) {
      const err = toAppError(e)
      if (err.code === 'otpInvalid' || err.code === 'otpHotp') setOtpError(tError(err.code))
      else toastError(e)
    }
  }

  // Automatisk låsning midt i en redigering må ikke koste arbejde
  const latest = useRef({ draft, dirty, store })
  latest.current = { draft, dirty, store }
  useEffect(() => {
    const save = () => {
      const { draft: x, dirty: changed, store: put } = latest.current
      if (!changed) return
      let ok = true
      try {
        normalizeOtp(x)
      } catch {
        ok = false
      }
      put(ok ? x : { ...x, otp: initial.otp, notes: `${x.notes}\n${x.otp}`.trim() })
    }
    session.beforeLock = save
    return () => {
      if (session.beforeLock === save) session.beforeLock = null
    }
  }, [initial])

  const tryLeave = (then: () => void) => (dirty ? setAsking(() => then) : then())
  leave.current = tryLeave
  useEffect(() => () => void (leave.current = (then) => then()), [leave])
  const cancel = () => tryLeave(() => onClose(entry?.uuid.id ?? null))
  useBack(true, cancel)

  const scan = async () => {
    try {
      const f = await pickFile('image/*')
      if (!f) return
      const text = await readQr(f.data).catch(() => null)
      if (!text || !/^otpauth:/i.test(text)) throw new AppError('noQr')
      set({ otp: text })
      setOtpError('')
    } catch (e) {
      toastError(e)
    }
  }
  const attach = async () => {
    try {
      const f = await pickFile()
      if (!f) return
      const binary = await db.createBinary(f.data)
      setD((x) => {
        const names = new Set(x.attachments.map((a) => a.name))
        let name = f.name
        for (let i = 2; names.has(name); i++) name = f.name.replace(/(\.[^.]*)?$/, ` (${i})$1`)
        return { ...x, attachments: [...x.attachments, { name, binary }] }
      })
    } catch (e) {
      toastError(e)
    }
  }
  const setRow = (id: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  return (
    <form className="entry edit" onSubmit={submit} autoComplete="off">
      <header>
        <IconButton label={t('cancel')} onClick={cancel}>
          <X size={20} />
        </IconButton>
        <div className="entry-title">
          <h2>{t(entry ? 'edit' : 'newEntry')}</h2>
        </div>
        <Button type="submit" kind="primary">
          {t('save')}
        </Button>
      </header>

      <Field label={t('title')}>{(a) => <input {...a} autoFocus={!entry} value={d.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
      <Field label={t('username')}>
        {(a) => <input {...a} value={d.username} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(e) => set({ username: e.target.value })} />}
      </Field>
      <Field label={t('password')}>
        {(a) => (
          <SecretInput
            {...a}
            what={t('password').toLowerCase()}
            value={d.password}
            onChange={(e) => set({ password: e.target.value })}
            extra={
              <IconButton label={t('generator')} onClick={() => setGenerating(true)}>
                <WandSparkles size={18} />
              </IconButton>
            }
          />
        )}
      </Field>
      {d.password && score !== null && <Meter score={score} />}
      <Field label={t('website')}>
        {(a) => <input {...a} inputMode="url" value={d.url} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(e) => set({ url: e.target.value })} />}
      </Field>
      <Field label={t('otpSecret')} hint={t('otpHint')} error={otpError}>
        {(a) => (
          <SecretInput
            {...a}
            what={t('otpSecret').toLowerCase()}
            value={d.otp}
            onChange={(e) => {
              set({ otp: e.target.value })
              setOtpError('')
            }}
            extra={
              <IconButton label={t('scanQr')} onClick={scan}>
                <QrCode size={18} />
              </IconButton>
            }
          />
        )}
      </Field>
      <Field label={t('notes')}>{(a) => <textarea {...a} rows={4} value={d.notes} onChange={(e) => set({ notes: e.target.value })} />}</Field>
      <div className="cols">
        <Field label={t('folder')}>
          {(a) => (
            <select {...a} value={d.groupId} onChange={(e) => set({ groupId: e.target.value })}>
              {groupOptions(root(db), recycleBin(db)).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('expires')}>{(a) => <input {...a} type="date" value={d.expires} onChange={(e) => set({ expires: e.target.value })} />}</Field>
      </div>
      <Field label={t('tags')} hint={t('tagsHint')}>
        {(a) => <input {...a} value={tags} onChange={(e) => setTags(e.target.value)} />}
      </Field>

      <fieldset>
        <legend className="eyebrow">{t('customFields')}</legend>
        {rows.map((r) => (
          <div key={r.id} className="custom">
            <input aria-label={t('fieldName')} placeholder={t('fieldName')} value={r.key} onChange={(e) => setRow(r.id, { key: e.target.value })} />
            {r.secret ? (
              <SecretInput aria-label={t('fieldValue')} what={r.key || t('fieldValue')} value={r.value} onChange={(e) => setRow(r.id, { value: e.target.value })} />
            ) : (
              <input aria-label={t('fieldValue')} placeholder={t('fieldValue')} value={r.value} onChange={(e) => setRow(r.id, { value: e.target.value })} />
            )}
            <Switch label={t('secret')} checked={r.secret} onChange={(secret) => setRow(r.id, { secret })} />
            <IconButton label={t('removeWhat', { what: r.key || t('fieldValue') })} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>
              <Trash2 size={18} />
            </IconButton>
          </div>
        ))}
        <Button kind="quiet" icon={<Plus size={16} />} onClick={() => setRows([...rows, { id: rowId++, key: '', value: '', secret: true }])}>
          {t('addField')}
        </Button>
      </fieldset>

      <fieldset>
        <legend className="eyebrow">{t('attachments')}</legend>
        <ul className="files">
          {d.attachments.map((a) => (
            <li key={a.name}>
              <Paperclip size={16} />
              <span>{a.name}</span>
              <IconButton label={t('removeWhat', { what: a.name })} onClick={() => set({ attachments: d.attachments.filter((x) => x !== a) })}>
                <Trash2 size={18} />
              </IconButton>
            </li>
          ))}
        </ul>
        <Button kind="quiet" icon={<Paperclip size={16} />} onClick={attach}>
          {t('attach')}
        </Button>
      </fieldset>

      {generating && <GeneratorDialog onUse={(password) => set({ password })} onClose={() => setGenerating(false)} />}
      {asking && <Confirm action={t('discard')} text={t('discardConfirm')} onYes={asking} onClose={() => setAsking(null)} />}
    </form>
  )
}

function groupOptions(g: Group, bin: Group | undefined, path = ''): [string, string][] {
  const label = g.parentGroup ? (path ? `${path} / ${g.name}` : (g.name ?? '')) : t('topFolder')
  return [[g.uuid.id, label], ...g.groups.filter((x) => x !== bin).flatMap((x) => groupOptions(x, bin, g.parentGroup ? label : ''))]
}
