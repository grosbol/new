import { AppError } from './errors'
import { isNative, type QuickRecord, type VaultInfo } from './store'
import { exportHashes, importHashes, type KeyHashes } from './vault'
import type { Creds } from './kdbx'

/**
 * Hurtig oplåsning.
 *  - Android/iOS: nøglehashene ligger i Keystore/Keychain bag biometri og slettes af systemet,
 *    hvis der tilmeldes et nyt fingeraftryk eller ansigt.
 *  - Web: en adgangsnøgle med WebAuthn PRF udleder den nøgle der pakker hashene ind.
 *    Uden brugerens enhed er det gemte ubrugeligt.
 */
const bio = async () => (await import('@capgo/capacitor-native-biometric')).NativeBiometric
const nativeKey = (id: string) => `vault.${id}`
const INFO = new TextEncoder().encode('noegleskab quick unlock v1')

export async function quickAvailable(): Promise<boolean> {
  try {
    if (isNative) return (await (await bio()).isAvailable({ useFallback: false })).strongBiometryIsAvailable
    if (!window.PublicKeyCredential) return false
    const caps = await PublicKeyCredential.getClientCapabilities?.()
    if (caps && caps['extension:prf'] === false) return false
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

async function wrapKey(prf: BufferSource): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: INFO },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function evalPrf(credentialId: BufferSource, salt: BufferSource): Promise<BufferSource> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: credentialId }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: salt } } },
    },
  })) as PublicKeyCredential | null
  const first = cred?.getClientExtensionResults().prf?.results?.first
  if (!first) throw new AppError('quickUnsupported')
  return first
}

export async function enableQuick(info: VaultInfo, creds: Creds, labels: { title: string; cancel: string }): Promise<QuickRecord> {
  const payload = JSON.stringify(exportHashes(creds))
  if (isNative) {
    const { AccessControl } = await import('@capgo/capacitor-native-biometric')
    try {
      await (await bio()).setData({
        key: nativeKey(info.id),
        value: payload,
        accessControl: AccessControl.BIOMETRY_CURRENT_SET,
        title: labels.title,
        negativeButtonText: labels.cancel,
      })
    } catch (e) {
      throw new AppError('quickFailed', String(e))
    }
    return { kind: 'native' }
  }

  const salt = crypto.getRandomValues(new Uint8Array(32))
  let cred: PublicKeyCredential | null
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Nøgleskab' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: info.name, displayName: info.name },
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { residentKey: 'discouraged', userVerification: 'required' },
        extensions: { prf: { eval: { first: salt } } },
      },
    })) as PublicKeyCredential | null
  } catch (e) {
    throw new AppError('quickFailed', String(e))
  }
  if (!cred) throw new AppError('quickFailed')
  const ext = cred.getClientExtensionResults().prf
  if (!ext?.enabled && !ext?.results) throw new AppError('quickUnsupported')
  const credentialId = new Uint8Array(cred.rawId)
  const first = ext.results?.first ?? (await evalPrf(credentialId, salt).catch(rethrow))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await wrapKey(first), new TextEncoder().encode(payload))
  return { kind: 'prf', credentialId, salt, iv, data }
}

const rethrow = (e: unknown): never => {
  throw e instanceof AppError ? e : new AppError('quickFailed', String(e))
}

export async function quickCredentials(info: VaultInfo, labels: { title: string; cancel: string }): Promise<Creds> {
  const q = info.quick
  if (!q) throw new AppError('quickFailed')
  try {
    let json: string
    if (q.kind === 'native') {
      const r = await (await bio()).getSecureData({
        key: nativeKey(info.id),
        title: labels.title,
        reason: labels.title,
        negativeButtonText: labels.cancel,
        fallbackTitle: '',
      })
      json = r.value
    } else {
      const key = await wrapKey(await evalPrf(q.credentialId, q.salt))
      json = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: q.iv }, key, q.data))
    }
    return await importHashes(JSON.parse(json) as KeyHashes)
  } catch (e) {
    return rethrow(e)
  }
}

export async function forgetQuick(info: VaultInfo): Promise<void> {
  if (info.quick?.kind === 'native') await (await bio()).deleteData({ key: nativeKey(info.id) }).catch(() => {})
}
