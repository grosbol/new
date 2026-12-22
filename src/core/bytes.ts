export type Bytes = Uint8Array<ArrayBuffer>

export function toBase64(data: Uint8Array): string {
  let s = ''
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000))
  return btoa(s)
}

export const fromBase64 = (b64: string): Bytes => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

export const toHex = (data: ArrayBuffer | Uint8Array) =>
  [...(data instanceof Uint8Array ? data : new Uint8Array(data))].map((b) => b.toString(16).padStart(2, '0')).join('')

export const sha256Hex = async (data: ArrayBuffer) => toHex(await crypto.subtle.digest('SHA-256', data))
