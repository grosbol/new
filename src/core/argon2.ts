import { argon2d, argon2id } from 'hash-wasm'

export interface Argon2Job {
  password: Uint8Array
  salt: Uint8Array
  /** KiB */
  memory: number
  iterations: number
  length: number
  parallelism: number
  /** 0 = Argon2d, 2 = Argon2id */
  type: number
}

export function runArgon2(job: Argon2Job): Promise<Uint8Array> {
  const fn = job.type === 2 ? argon2id : argon2d
  return fn({
    password: job.password,
    salt: job.salt,
    memorySize: job.memory,
    iterations: job.iterations,
    hashLength: job.length,
    parallelism: job.parallelism,
    outputType: 'binary',
  })
}
