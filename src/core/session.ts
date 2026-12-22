import { autofill, publish } from './autofill'
import { sha256Hex } from './bytes'
import { AppError, toAppError } from './errors'
import type { Creds, Db } from './kdbx'
import { enableQuick, forgetQuick, quickCredentials } from './quick'
import { isNative, persistStorage, store, type VaultInfo } from './store'
import { createDb, mergeDb, openDb, saveDb } from './vault'

export type FileState = 'none' | 'synced' | 'needsPermission' | 'error'

export interface OpenVault {
  info: VaultInfo
  db: Db
}

type Listener = () => void

/**
 * Den oplåste hvælving. Alt der ændrer databasen kalder commit(), som krypterer og gemmer.
 * Lagringer samles, så hurtige ændringer ikke kører Argon2 mere end nødvendigt.
 */
class Session {
  open: OpenVault | null = null
  version = 0
  saving = false
  error: AppError | null = null
  fileState: FileState = 'none'
  /** Kaldes før låsning, så en halvfærdig redigering bliver gemt i stedet for tabt */
  beforeLock: (() => void) | null = null

  private listeners = new Set<Listener>()
  private dirty = false
  private running: Promise<void> | null = null
  /** Nøglen til det der ligger på disken. Afviger fra db.credentials lige under et kodeskift. */
  private diskCreds: Creds | null = null

  subscribe = (fn: Listener) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  snapshot = () => this.version

  private emit() {
    this.version++
    for (const fn of this.listeners) fn()
  }

  private start(info: VaultInfo, db: Db) {
    this.open = { info, db }
    this.diskCreds = db.credentials
    this.error = null
    this.dirty = false
    this.fileState = info.file ? 'needsPermission' : 'none'
    this.emit()
  }

  async create(name: string, creds: Creds, needsKeyFile: boolean): Promise<void> {
    const db = createDb(name, creds)
    const info = newInfo(name, needsKeyFile)
    await store.write(info, await saveDb(db))
    void persistStorage()
    this.start(info, db)
  }

  /** Gemmer en krypteret kopi. Filen åbnes først når brugeren låser op. */
  async import(name: string, data: ArrayBuffer, file?: FileSystemFileHandle): Promise<VaultInfo> {
    const head = new DataView(data)
    if (data.byteLength < 12 || head.getUint32(0, true) !== 0x9aa2d903) throw new AppError('notKdbx')
    const info: VaultInfo = { ...newInfo(name, false), file, fileHash: file && (await sha256Hex(data)) }
    await store.write(info, data)
    void persistStorage()
    return info
  }

  async unlock(info: VaultInfo, creds: Creds, usedKeyFile: boolean): Promise<void> {
    await this.running // en lagring fra før låsningen skal være færdig
    const db = await openDb(await store.read(info.id), creds)
    const name = db.meta.name || info.name
    if (name !== info.name || info.needsKeyFile !== usedKeyFile) {
      info = { ...info, name, needsKeyFile: usedKeyFile }
      await store.write(info)
    }
    this.start(info, db)
    // Indhenter ændret biometri og en udvidelse der først er slået til i iOS bagefter
    if (info.autofill) void publish(db).catch(() => {})
    if (this.open?.info.file) await this.syncFile(true)
  }

  async quickUnlock(info: VaultInfo, labels: { title: string; cancel: string }): Promise<void> {
    await this.unlock(info, await quickCredentials(info, labels), info.needsKeyFile)
  }

  async lock(): Promise<void> {
    if (!this.open) return
    try {
      this.beforeLock?.()
    } catch {
      // En ugyldig kladde må ikke forhindre låsning
    }
    this.beforeLock = null
    const pending = this.running
    this.open = null
    this.diskCreds = null
    this.emit()
    await pending
  }

  /** Kald efter enhver ændring af databasen. */
  commit(): Promise<void> {
    if (!this.open) return Promise.resolve()
    this.dirty = true
    this.emit()
    const target = this.open
    this.running ??= this.drain(target, this.diskCreds!).finally(() => {
      this.running = null
      this.saving = false
      this.emit()
    })
    return this.running
  }

  private async drain(v: OpenVault, creds: Creds) {
    this.saving = true
    this.emit()
    while (this.dirty) {
      this.dirty = false
      try {
        await locked(v.info.id, () => this.persist(v, creds))
        creds = v.db.credentials
        if (this.open === v) this.diskCreds = creds
        this.error = null
      } catch (e) {
        this.error = toAppError(e)
        return
      }
    }
  }

  private async persist(v: OpenVault, creds: Creds) {
    // En anden fane kan have gemt imens
    const stored = await store.get(v.info.id)
    if (stored && stored.rev !== v.info.rev) {
      await this.mergeBytes(v.db, await store.read(v.info.id), creds)
      v.info = { ...stored }
    }
    let canWrite = v.info.file ? await permitted(v.info.file, false) : false
    let fileError: AppError | null = null
    if (canWrite) {
      try {
        await this.pullFile(v, creds)
      } catch (e) {
        // Overskriv ikke en fil vi ikke kan læse, men gem stadig den lokale kopi
        fileError = toAppError(e)
        canWrite = false
      }
    }

    const data = await saveDb(v.db)
    v.info = { ...v.info, name: v.db.meta.name || v.info.name, rev: crypto.randomUUID(), updatedAt: Date.now() }
    await store.write(v.info, data)
    if (v.info.autofill) await publish(v.db).catch(() => {})

    if (v.info.file) {
      this.fileState = fileError ? 'error' : canWrite ? await this.pushFile(v, data) : 'needsPermission'
    }
    if (fileError) throw fileError
  }

  private async mergeBytes(db: Db, data: ArrayBuffer, creds: Creds) {
    let remote: Db
    try {
      remote = await openDb(data, creds)
    } catch (e) {
      const err = toAppError(e)
      throw err.code === 'wrongKey' ? new AppError('changedElsewhere') : err
    }
    mergeDb(db, remote)
  }

  // ---- fil på disken (File System Access API) ----

  private async pullFile(v: OpenVault, creds: Creds): Promise<void> {
    const data = await readHandle(v.info.file!)
    if (data.byteLength && (await sha256Hex(data)) !== v.info.fileHash) await this.mergeBytes(v.db, data, creds)
  }

  private async pushFile(v: OpenVault, data: ArrayBuffer): Promise<FileState> {
    try {
      const w = await v.info.file!.createWritable()
      await w.write(data)
      await w.close()
      v.info = { ...v.info, fileHash: await sha256Hex(data) }
      await store.write(v.info)
      return 'synced'
    } catch {
      return 'error'
    }
  }

  /** Henter ændringer fra den tilknyttede fil og skriver tilbage. ask kræver et klik fra brugeren. */
  async syncFile(ask: boolean): Promise<void> {
    const v = this.open
    if (!v?.info.file) return
    try {
      if (!(await permitted(v.info.file, ask))) {
        this.fileState = 'needsPermission'
        this.emit()
        return
      }
      const hash = v.info.fileHash
      const same =
        !!hash &&
        (await sha256Hex(await readHandle(v.info.file))) === hash &&
        (await sha256Hex(await store.read(v.info.id))) === hash
      if (!same) return await this.commit()
      this.fileState = 'synced'
      this.emit()
    } catch (e) {
      this.fileState = 'error'
      this.error = toAppError(e)
      this.emit()
    }
  }

  async linkFile(file: FileSystemFileHandle): Promise<void> {
    if (!this.open) return
    this.open.info = { ...this.open.info, file, fileHash: undefined }
    await store.write(this.open.info)
    await this.syncFile(true)
  }

  /** Fletter en kopi af samme hvælving ind, fx fra telefonen. */
  async mergeFile(data: ArrayBuffer): Promise<void> {
    if (!this.open) return
    await this.mergeBytes(this.open.db, data, this.diskCreds!)
    await this.commit()
  }

  /**
   * Den senest gemte krypterede fil. Kald aldrig saveDb() ved siden af en lagring: begge skifter
   * salt i samme header, og så passer nøgle og header ikke sammen.
   */
  async exportCopy(): Promise<ArrayBuffer> {
    const v = this.open
    if (!v) throw new AppError('unknown')
    await this.commit()
    if (this.error) throw this.error
    return store.read(v.info.id)
  }

  // ---- indstillinger for hvælvingen ----

  async changeCredentials(creds: Creds, usesKeyFile: boolean): Promise<void> {
    const v = this.open
    if (!v) return
    await this.running
    const old = v.db.credentials
    v.db.credentials = creds
    v.db.meta.keyChanged = new Date()
    await this.commit()
    if (this.error) {
      v.db.credentials = old
      throw this.error
    }
    await forgetQuick(v.info)
    v.info = { ...v.info, needsKeyFile: usesKeyFile, quick: undefined }
    await store.write(v.info)
    this.emit()
  }

  /** iOS: kun én hvælving ad gangen kan bruges til autofyld. */
  async setAutofill(on: boolean): Promise<void> {
    const v = this.open
    if (!v) return
    if (on) await publish(v.db)
    else await autofill.clear()
    for (const other of await store.list()) {
      if (other.id !== v.info.id && other.autofill) await store.write({ ...other, autofill: undefined })
    }
    v.info = { ...v.info, autofill: on || undefined }
    await store.write(v.info)
    this.emit()
  }

  async setQuick(on: boolean, labels: { title: string; cancel: string }): Promise<void> {
    const v = this.open
    if (!v) return
    if (on) v.info = { ...v.info, quick: await enableQuick(v.info, v.db.credentials, labels) }
    else {
      await forgetQuick(v.info)
      v.info = { ...v.info, quick: undefined }
    }
    await store.write(v.info)
    this.emit()
  }
}

const newInfo = (name: string, needsKeyFile: boolean): VaultInfo => ({
  id: crypto.randomUUID(),
  name,
  updatedAt: Date.now(),
  rev: crypto.randomUUID(),
  needsKeyFile,
})

const readHandle = async (h: FileSystemFileHandle) => (await h.getFile()).arrayBuffer()

const locked = <T>(id: string, fn: () => Promise<T>): Promise<T> =>
  !isNative && navigator.locks ? (navigator.locks.request(`vault-${id}`, fn) as Promise<T>) : fn()

type PermissionHandle = FileSystemFileHandle & {
  queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>
}

async function permitted(h: PermissionHandle, ask: boolean): Promise<boolean> {
  if (!h.queryPermission) return false
  if ((await h.queryPermission({ mode: 'readwrite' })) === 'granted') return true
  if (!ask || !h.requestPermission) return false
  return (await h.requestPermission({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted'
}

export async function removeVault(info: VaultInfo): Promise<void> {
  await forgetQuick(info)
  if (info.autofill) await autofill.clear()
  await store.remove(info.id)
}

export const session = new Session()
