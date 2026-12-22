import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { defaultPassphrase, defaultPassword, generatePassphrase, generatePassword, passphraseBits, passwordBits } from '../core/generator'
import { t } from '../i18n'
import { Button, CopyButton, Dialog, Field, IconButton, SecretText, Switch } from './common'

// Valgene huskes mens appen kører. Det genererede gør ikke.
const memory = { mode: 'password' as 'password' | 'passphrase', pw: defaultPassword, pp: defaultPassphrase }

export function Generator({ onUse }: { onUse?: (v: string) => void }) {
  const [mode, setMode] = useState(memory.mode)
  const [pw, setPw] = useState(memory.pw)
  const [pp, setPp] = useState(memory.pp)
  const make = useCallback(() => (mode === 'password' ? generatePassword(pw) : generatePassphrase(pp)), [mode, pw, pp])
  const [value, setValue] = useState(make)
  useEffect(() => {
    Object.assign(memory, { mode, pw, pp })
    setValue(make())
  }, [make, mode, pw, pp])

  const only = (k: 'lower' | 'upper' | 'digits' | 'symbols') => pw[k] && [pw.lower, pw.upper, pw.digits, pw.symbols].filter(Boolean).length === 1
  const bits = Math.floor(mode === 'password' ? passwordBits(pw) : passphraseBits(pp))

  return (
    <div className="generator">
      <div className="generated">
        <output aria-label={t('password')}>
          <SecretText value={value} />
        </output>
        <div className="row-actions">
          <IconButton label={t('generate')} onClick={() => setValue(make())}>
            <RefreshCw size={18} />
          </IconButton>
          <CopyButton what={t('password')} get={() => value} />
        </div>
      </div>
      <p className="hint">{t('bits', { n: bits })}</p>
      <div className="segmented" role="radiogroup" aria-label={t('generator')}>
        {(['password', 'passphrase'] as const).map((m) => (
          <label key={m}>
            <input type="radio" name="gen-mode" checked={mode === m} onChange={() => setMode(m)} />
            <span>{t(m === 'password' ? 'typePassword' : 'typePassphrase')}</span>
          </label>
        ))}
      </div>
      {mode === 'password' ? (
        <>
          <Range label={t('length')} min={8} max={64} value={pw.length} onChange={(length) => setPw({ ...pw, length })} />
          {(['lower', 'upper', 'digits', 'symbols'] as const).map((k) => (
            <Switch key={k} label={t(k)} checked={pw[k]} onChange={(v) => !only(k) && setPw({ ...pw, [k]: v })} />
          ))}
          <Switch label={t('readable')} checked={pw.readable} onChange={(readable) => setPw({ ...pw, readable })} />
        </>
      ) : (
        <>
          <Range label={t('wordCount')} min={4} max={12} value={pp.words} onChange={(words) => setPp({ ...pp, words })} />
          <Field label={t('separator')}>
            {(a) => <input {...a} className="mono short" maxLength={3} value={pp.separator} autoComplete="off" onChange={(e) => setPp({ ...pp, separator: e.target.value })} />}
          </Field>
          <Switch label={t('capitalize')} checked={pp.capitalize} onChange={(capitalize) => setPp({ ...pp, capitalize })} />
          <Switch label={t('addNumber')} checked={pp.number} onChange={(number) => setPp({ ...pp, number })} />
          <p className="hint">{t('passphraseNote')}</p>
        </>
      )}
      {onUse && (
        <Button kind="primary" onClick={() => onUse(value)}>
          {t('usePassword')}
        </Button>
      )}
    </div>
  )
}

function Range({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label className="range">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <b className="mono">{value}</b>
    </label>
  )
}

export function GeneratorDialog({ onUse, onClose }: { onUse: (v: string) => void; onClose: () => void }) {
  return (
    <Dialog title={t('generator')} onClose={onClose}>
      <Generator
        onUse={(v) => {
          onUse(v)
          onClose()
        }}
      />
    </Dialog>
  )
}
