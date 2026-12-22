import { AppError } from './errors'
import type { Argon2Job } from './argon2'
import { CryptoEngine } from './kdbx'

/** Parametrene står i den ukrypterede filheader, så en ondsindet fil må ikke kunne vælte enheden. */
export const MAX_KDF_MEMORY_KIB = 1024 * 1024
const MAX_KDF_WORK = MAX_KDF_MEMORY_KIB * 32

type Runner = (job: Argon2Job) => Promise<Uint8Array>

/** Én worker pr. kørsel: når den lukkes, frigives al den hukommelse Argon2 brugte. */
const workerRunner: Runner = (job) =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./argon2.worker.ts', import.meta.url), { type: 'module' })
    const done = (fn: () => void) => {
      worker.terminate()
      fn()
    }
    worker.onmessage = (e: MessageEvent<{ hash?: Uint8Array; error?: string }>) =>
      done(() => (e.data.hash ? resolve(e.data.hash) : reject(new AppError('kdfFailed', e.data.error))))
    worker.onerror = (e) => done(() => reject(new AppError('kdfFailed', e.message)))
    worker.postMessage(job)
  })

export function installArgon2(run: Runner = workerRunner): void {
  CryptoEngine.setArgon2Impl(async (password, salt, memory, iterations, length, parallelism, type, version) => {
    if (version !== 0x13) throw new AppError('kdfUnsupported')
    if (memory > MAX_KDF_MEMORY_KIB || memory * iterations > MAX_KDF_WORK || parallelism > 64) {
      throw new AppError('kdfTooHeavy')
    }
    const hash = await run({
      password: new Uint8Array(password),
      salt: new Uint8Array(salt),
      memory,
      iterations,
      length,
      parallelism,
      type,
    })
    return hash.slice().buffer
  })
}
