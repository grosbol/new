import { Folder, FolderPlus, HeartPulse, KeyRound, Lock, Menu, Pencil, Plus, Search, Settings as Cog, Tag as TagIcon, TimerReset, Trash2, Vault, WandSparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Entry, Group } from '../core/kdbx'
import { session } from '../core/session'
import { allTags, emptyRecycleBin, field, findEntry, getOtp, isExpired, isInside, liveEntries, matches, recycleBin, removeItem, root } from '../core/vault'
import { t, tError } from '../i18n'
import { Button, Confirm, IconButton, Prompt, Tag, toast, useBack, useSession } from './common'
import { EntryEdit } from './EntryEdit'
import { EntryView } from './EntryView'
import { Generator } from './Generator'
import { HealthView } from './HealthView'
import { SettingsView } from './SettingsView'

type View = 'vault' | 'generator' | 'health' | 'settings'
type Filter = { by: 'all' } | { by: 'otp' } | { by: 'bin' } | { by: 'group'; id: string } | { by: 'tag'; tag: string }
type Pane = { at: 'none' } | { at: 'view'; id: string } | { at: 'edit'; id: string | null }
type Ask = 'newFolder' | 'rename' | 'delete' | 'emptyBin' | null

const NAV: { id: View; icon: ReactNode }[] = [
  { id: 'vault', icon: <Vault size={20} /> },
  { id: 'generator', icon: <WandSparkles size={20} /> },
  { id: 'health', icon: <HeartPulse size={20} /> },
  { id: 'settings', icon: <Cog size={20} /> },
]

export function Main() {
  const s = useSession()
  const { db, info } = s.open!
  const [view, setView] = useState<View>('vault')
  const [filter, setFilter] = useState<Filter>({ by: 'all' })
  const [pane, setPane] = useState<Pane>({ at: 'none' })
  const [query, setQuery] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [ask, setAsk] = useState<Ask>(null)
  const editing = pane.at === 'edit'
  /** Redigeringen afgør selv om den må lukkes */
  const leave = useRef<(then: () => void) => void>((then) => then())
  const go = (then: () => void) => (editing ? leave.current(then) : then())

  const bin = recycleBin(db)
  const group = filter.by === 'group' ? db.getGroup(filter.id) : undefined
  const entries = useMemo(() => {
    const pool = filter.by === 'bin' ? (bin ? [...bin.allEntries()] : []) : liveEntries(db)
    return pool
      .filter((e) => {
        if (filter.by === 'group') return isInside(e, group)
        if (filter.by === 'tag') return e.tags.includes(filter.tag)
        if (filter.by === 'otp') return !!getOtp(e)
        return true
      })
      .filter((e) => matches(e, query))
      .map((e) => ({ e, title: field(e, 'Title') }))
      .sort((a, b) => a.title.localeCompare(b.title, 'da', { numeric: true, sensitivity: 'base' }))
      .map((x) => x.e)
  }, [db, s.version, filter, query]) // eslint-disable-line

  const current = pane.at === 'none' || !pane.id ? undefined : findEntry(db, pane.id)
  const showPane = pane.at === 'edit' ? pane.id === null || !!current : pane.at === 'view' && !!current
  const choose = (f: Filter) =>
    go(() => {
      setFilter(f)
      setPane({ at: 'none' })
      setView('vault')
      setDrawer(false)
    })

  useBack(view !== 'vault', () => setView('vault'))
  useBack(view === 'vault' && pane.at === 'view', () => setPane({ at: 'none' }))
  useBack(drawer, () => setDrawer(false))

  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, dialog')
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  const heading =
    filter.by === 'all' ? t('allEntries') : filter.by === 'otp' ? t('withOtp') : filter.by === 'bin' ? t('recycleBin') : filter.by === 'tag' ? `#${filter.tag}` : (group?.name ?? '')
  const newGroupId = (group ?? root(db)).uuid.id
  const create = () => setPane({ at: 'edit', id: null })

  const nav = NAV.map((n) => (
    <button key={n.id} className="nav-item" aria-current={view === n.id ? 'page' : undefined} onClick={() => go(() => (setPane((p) => (p.at === 'edit' ? { at: 'none' } : p)), setView(n.id)))}>
      {n.icon}
      <span>{t(n.id)}</span>
    </button>
  ))

  return (
    <div className="shell" data-view={view} data-pane={view === 'vault' && showPane ? 'detail' : 'list'}>
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
      <aside className="sidebar" data-open={drawer}>
        <div className="side-head">
          <img src="/icon.svg" width="32" height="32" alt="" />
          <div>
            <b>{info.name}</b>
            <small aria-live="polite">{s.saving ? t('saving') : s.error ? t('lastSaveFailed') : t('saved')}</small>
          </div>
          <IconButton label={t('lock')} onClick={() => session.lock()}>
            <Lock size={18} />
          </IconButton>
        </div>
        <nav aria-label={t('nav')} className="side-nav">
          {nav}
        </nav>
        <nav aria-label={t('folders')} className="tree">
          <TreeItem icon={<KeyRound size={16} />} label={t('allEntries')} on={view === 'vault' && filter.by === 'all'} count={liveEntries(db).length} onClick={() => choose({ by: 'all' })} />
          <TreeItem icon={<TimerReset size={16} />} label={t('withOtp')} on={view === 'vault' && filter.by === 'otp'} onClick={() => choose({ by: 'otp' })} />
          <div className="tree-head">
            <h2 className="eyebrow">{t('folders')}</h2>
            <IconButton label={t('newFolder')} onClick={() => setAsk('newFolder')}>
              <FolderPlus size={16} />
            </IconButton>
          </div>
          {root(db).groups.filter((g) => g !== bin).map((g) => (
            <GroupNode key={g.uuid.id} group={g} depth={0} current={view === 'vault' && filter.by === 'group' ? filter.id : ''} onPick={(id) => choose({ by: 'group', id })} />
          ))}
          {allTags(db).length > 0 && <h2 className="eyebrow">{t('tags')}</h2>}
          {allTags(db).map((tag) => (
            <TreeItem key={tag} icon={<TagIcon size={16} />} label={tag} on={view === 'vault' && filter.by === 'tag' && filter.tag === tag} onClick={() => choose({ by: 'tag', tag })} />
          ))}
          {bin && <TreeItem className="bin" icon={<Trash2 size={16} />} label={t('recycleBin')} on={view === 'vault' && filter.by === 'bin'} count={[...bin.allEntries()].length || undefined} onClick={() => choose({ by: 'bin' })} />}
        </nav>
      </aside>

      <main className="content">
        <Status />
        {view === 'vault' ? (
          <div className="panes">
            <section className="list" aria-label={heading}>
              <header>
                <div className="list-title">
                  <IconButton label={t('showFolders')} className="only-narrow" onClick={() => setDrawer(true)}>
                    <Menu size={20} />
                  </IconButton>
                  <h1>{heading}</h1>
                  {group && (
                    <>
                      <IconButton label={t('renameFolder')} onClick={() => setAsk('rename')}>
                        <Pencil size={16} />
                      </IconButton>
                      <IconButton label={t('deleteFolder')} onClick={() => setAsk('delete')}>
                        <Trash2 size={16} />
                      </IconButton>
                    </>
                  )}
                  {filter.by === 'bin' && entries.length > 0 && (
                    <Button kind="quiet" onClick={() => setAsk('emptyBin')}>
                      {t('emptyBin')}
                    </Button>
                  )}
                  {filter.by !== 'bin' && (
                    <Button kind="primary" className="new" icon={<Plus size={18} />} aria-label={t('newEntry')} onClick={() => go(create)}>
                      {t('newEntry')}
                    </Button>
                  )}
                </div>
                <div className="search">
                  <Search size={18} aria-hidden="true" />
                  <input ref={searchRef} type="search" enterKeyHint="search" placeholder={t('search')} aria-label={t('search')} value={query} autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
                  {query && (
                    <IconButton label={t('clearSearch')} onClick={() => setQuery('')}>
                      <X size={16} />
                    </IconButton>
                  )}
                </div>
              </header>
              {entries.length ? (
                <ul className="entries">
                  {entries.map((e) => (
                    <EntryRow key={e.uuid.id} entry={e} on={current === e} onClick={() => go(() => setPane({ at: 'view', id: e.uuid.id }))} />
                  ))}
                </ul>
              ) : (
                <div className="empty">
                  <p>
                    <b>{t(query ? 'noHits' : filter.by === 'bin' ? 'binEmpty' : 'noEntries')}</b>
                  </p>
                  {!query && filter.by !== 'bin' && <p>{t('noEntriesHint')}</p>}
                </div>
              )}
            </section>
            <section className="detail">
              {pane.at === 'edit' && showPane ? (
                <EntryEdit
                  key={pane.id ?? 'new'}
                  entry={current}
                  groupId={newGroupId}
                  leave={leave}
                  onClose={(id) => setPane(id ? { at: 'view', id } : { at: 'none' })}
                />
              ) : pane.at === 'view' && current ? (
                <EntryView key={pane.id} entry={current} onBack={() => setPane({ at: 'none' })} onEdit={() => setPane({ at: 'edit', id: pane.id })} />
              ) : (
                <div className="empty wide">
                  <Vault size={40} strokeWidth={1.25} />
                  <p>{t('pickEntry')}</p>
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="page">
            <h1>{t(view)}</h1>
            {view === 'generator' && <Generator />}
            {view === 'health' && (
              <HealthView
                onOpen={(id) => {
                  setView('vault')
                  setFilter({ by: 'all' })
                  setQuery('')
                  setPane({ at: 'view', id })
                }}
              />
            )}
            {view === 'settings' && <SettingsView />}
          </div>
        )}
      </main>

      <nav className="tabbar" aria-label={t('nav')}>
        {nav}
      </nav>

      {ask === 'newFolder' && (
        <Prompt
          title={t('newFolder')}
          label={t('folderName')}
          onClose={() => setAsk(null)}
          onSave={(name) => {
            const g = db.createGroup(group ?? root(db), name)
            void session.commit()
            choose({ by: 'group', id: g.uuid.id })
          }}
        />
      )}
      {ask === 'rename' && group && (
        <Prompt
          title={t('renameFolder')}
          label={t('folderName')}
          initial={group.name}
          onClose={() => setAsk(null)}
          onSave={(name) => {
            group.name = name
            group.times.update()
            void session.commit()
          }}
        />
      )}
      {ask === 'delete' && group && (
        <Confirm
          action={t('deleteFolder')}
          text={t('deleteFolderConfirm', { name: group.name ?? '' })}
          onClose={() => setAsk(null)}
          onYes={() => {
            removeItem(db, group)
            void session.commit()
            choose({ by: 'all' })
            toast(t('movedToBin'))
          }}
        />
      )}
      {ask === 'emptyBin' && (
        <Confirm
          action={t('emptyBin')}
          text={t('emptyBinConfirm')}
          onClose={() => setAsk(null)}
          onYes={() => {
            emptyRecycleBin(db)
            setPane({ at: 'none' })
            void session.commit()
          }}
        />
      )}
    </div>
  )
}

/** Lagringsfejl og filadgang skal ses, uanset hvor i appen man er. */
function Status() {
  const s = useSession()
  if (s.error) {
    return (
      <div className="banner bad" role="alert">
        <span>
          {t('lastSaveFailed')}: {tError(s.error.code)}
        </span>
        <Button onClick={() => s.commit()}>{t('retry')}</Button>
      </div>
    )
  }
  if (s.fileState === 'needsPermission') {
    return (
      <div className="banner" role="status">
        <span>{t('fileNeedsPermission')}</span>
        <Button onClick={() => s.syncFile(true)}>{t('grantAccess')}</Button>
      </div>
    )
  }
  return null
}

function TreeItem({ icon, label, on, count, onClick, depth = 0, className = '' }: { icon: ReactNode; label: string; on: boolean; count?: number; onClick: () => void; depth?: number; className?: string }) {
  return (
    <button className={`tree-item ${className}`} style={{ paddingInlineStart: 12 + depth * 16 }} aria-current={on ? 'true' : undefined} onClick={onClick}>
      {icon}
      <span>{label}</span>
      {count !== undefined && <small>{count}</small>}
    </button>
  )
}

function GroupNode({ group, depth, current, onPick }: { group: Group; depth: number; current: string; onPick: (id: string) => void }) {
  return (
    <>
      <TreeItem icon={<Folder size={16} />} label={group.name || t('untitled')} depth={depth} on={current === group.uuid.id} count={[...group.allEntries()].length || undefined} onClick={() => onPick(group.uuid.id)} />
      {group.groups.map((g) => (
        <GroupNode key={g.uuid.id} group={g} depth={depth + 1} current={current} onPick={onPick} />
      ))}
    </>
  )
}

function EntryRow({ entry, on, onClick }: { entry: Entry; on: boolean; onClick: () => void }) {
  const title = field(entry, 'Title') || t('untitled')
  return (
    <li>
      <button aria-current={on ? 'true' : undefined} onClick={onClick}>
        <Tag title={title} />
        <span className="who">
          <b>{title}</b>
          <small>{field(entry, 'UserName') || field(entry, 'URL')}</small>
        </span>
        {isExpired(entry) && <span className="pill bad">{t('expired')}</span>}
        {getOtp(entry) && <TimerReset size={16} aria-label={t('otp')} />}
      </button>
    </li>
  )
}
