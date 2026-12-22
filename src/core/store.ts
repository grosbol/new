import { Capacitor } from '@capacitor/core'
import { fromBase64, toBase64 } from './bytes'
import { AppError } from './errors'

/** Det eneste der ligger ukrypteret: navn, tidspunkt og hvordan hvælvingen kan låses op. */
export interface VaultInfo {
  id: string
  name: string
  updatedAt: number
  /** Ændres ved hver lagring, så to faner ikke overskriver hinanden */
  rev: string
  needsKeyFile: boolean
  quick?: QuickRecord
  /** iOS: hvælvingen deles med autofyld-udvidelsen */
  autofill?: boolean
  /** Kun web: en fil på disken som holdes i takt med den lokale kopi */
  file?: FileSystemFileHandle
  fileHash?: string
}

export type QuickRecord =
  | { kind: 'native' }
  | { kind: 'prf'; credentialId: Uint8Array<ArrayBuffer>; salt: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }

export interface Store {
  list(): Promise<VaultInfo[]>
  get(id: string): Promise<VaultInfo | undefined>
  read(id: string): Promise<ArrayBuffer>
  write(info: VaultInfo, data?: ArrayBuffer): Promise<void>
  remove(id: string): Promise<void>
}

export const isNative = Capacitor.isNativePlatform()

// ---- web: IndexedDB ----

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('noegleskab', 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('info', { keyPath: 'id' })
      r.result.createObjectStore('data')
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(new AppError('storage', r.error?.message))
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (info: IDBObjectStore, data: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await openIdb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(['info', 'data'], mode, { durability: 'strict' })
      const req = fn(t.objectStore('info'), t.objectStore('data'))
      t.oncomplete = () => resolve(req?.result as T)
      t.onerror = t.onabort = () => reject(new AppError('storage', t.error?.message))
    })
  } finally {
    db.close()
  }
}

const webStore: Store = {
  list: () => tx<VaultInfo[]>('readonly', (i) => i.getAll()),
  get: (id) => tx<VaultInfo | undefined>('readonly', (i) => i.get(id)),
  async read(id) {
    const d = await tx<ArrayBuffer | undefined>('readonly', (_, s) => s.get(id))
    if (!d) throw new AppError('storage', 'missing')
    return d
  },
  async write(info, data) {
    await tx<unknown>('readwrite', (i, s) => {
      if (data) s.put(data, info.id)
      i.put(info)
    })
  },
  async remove(id) {
    await tx<unknown>('readwrite', (i, s) => {
      s.delete(id)
      i.delete(id)
    })
  },
}

// ---- Android/iOS: filer i appens private mappe ----

const fs = () => import('@capacitor/filesystem')
const dataPath = (id: string) => `vaults/${id}.kdbx`
const infoPath = (id: string) => `vaults/${id}.json`

async function writeAtomic(path: string, data: string, utf8: boolean) {
  const { Filesystem, Directory, Encoding } = await fs()
  const tmp = `${path}.tmp`
  await Filesystem.writeFile({
    path: tmp,
    data,
    directory: Directory.Data,
    recursive: true,
    ...(utf8 ? { encoding: Encoding.UTF8 } : {}),
  })
  await Filesystem.rename({ from: tmp, to: path, directory: Directory.Data, toDirectory: Directory.Data })
}

const nativeStore: Store = {
  async list() {
    const { Filesystem, Directory } = await fs()
    try {
      const { files } = await Filesystem.readdir({ path: 'vaults', directory: Directory.Data })
      const infos = await Promise.all(files.filter((f) => f.name.endsWith('.json')).map((f) => this.get(f.name.slice(0, -5))))
      return infos.filter((x) => !!x)
    } catch {
      return [] // mappen findes først efter den første hvælving
    }
  },
  async get(id) {
    const { Filesystem, Directory, Encoding } = await fs()
    try {
      const r = await Filesystem.readFile({ path: infoPath(id), directory: Directory.Data, encoding: Encoding.UTF8 })
      return JSON.parse(r.data as string) as VaultInfo
    } catch {
      return undefined
    }
  },
  async read(id) {
    const { Filesystem, Directory } = await fs()
    try {
      const r = await Filesystem.readFile({ path: dataPath(id), directory: Directory.Data })
      return fromBase64(r.data as string).buffer
    } catch (e) {
      throw new AppError('storage', String(e))
    }
  },
  async write(info, data) {
    try {
      if (data) await writeAtomic(dataPath(info.id), toBase64(new Uint8Array(data)), false)
      await writeAtomic(infoPath(info.id), JSON.stringify(info), true)
    } catch (e) {
      throw new AppError('storage', String(e))
    }
  },
  async remove(id) {
    const { Filesystem, Directory } = await fs()
    for (const path of [infoPath(id), dataPath(id)]) {
      await Filesystem.deleteFile({ path, directory: Directory.Data }).catch(() => {})
    }
  },
}

export const store: Store = isNative ? nativeStore : webStore

/** Bed browseren om ikke at rydde lageret, når der mangler plads. */
export const persistStorage = () => (isNative ? undefined : navigator.storage?.persist?.().catch(() => false))
