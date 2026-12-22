import { runArgon2, type Argon2Job } from './argon2'

self.onmessage = async (e: MessageEvent<Argon2Job>) => {
  try {
    self.postMessage({ hash: await runArgon2(e.data) })
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) })
  }
}
