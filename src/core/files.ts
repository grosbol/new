import { toBase64 } from './bytes'
import { isNative } from './store'

export interface Picked {
  name: string
  data: ArrayBuffer
  handle?: FileSystemFileHandle
}

type PickerWindow = Window & {
  showOpenFilePicker?(o: object): Promise<FileSystemFileHandle[]>
  showSaveFilePicker?(o: object): Promise<FileSystemFileHandle>
}
const w = window as PickerWindow
const KDBX_TYPES = [{ description: 'KeePass', accept: { 'application/x-keepass2': ['.kdbx'] } }]

export const canLinkFiles = !isNative && !!w.showSaveFilePicker

const cancelled = (e: unknown) => {
  if ((e as DOMException).name === 'AbortError') return null
  throw e
}

export function pickFile(accept = ''): Promise<Picked | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    // I dokumentet, så elementet ikke kan ryddes væk mens dialogen er åben
    input.hidden = true
    document.body.append(input)
    input.oncancel = () => {
      input.remove()
      resolve(null)
    }
    input.onchange = () => {
      const f = input.files?.[0]
      input.remove()
      if (!f) return resolve(null)
      f.arrayBuffer().then((data) => resolve({ name: f.name, data }), reject)
    }
    input.click()
  })
}

/** Giver et filhåndtag når browseren kan, så ændringer kan gemmes i samme fil. */
export async function pickVault(): Promise<Picked | null> {
  if (!canLinkFiles || !w.showOpenFilePicker) return pickFile()
  try {
    const [handle] = await w.showOpenFilePicker({ types: KDBX_TYPES })
    const f = await handle.getFile()
    return { name: f.name, data: await f.arrayBuffer(), handle }
  } catch (e) {
    return cancelled(e)
  }
}

export async function pickSaveHandle(name: string): Promise<FileSystemFileHandle | null> {
  try {
    return await w.showSaveFilePicker!({ suggestedName: name, types: KDBX_TYPES })
  } catch (e) {
    return cancelled(e)
  }
}

export const safeName = (name: string) => name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').slice(0, 100) || 'fil'

/** Web: download. Android/iOS: systemets deleark. */
export async function saveFile(name: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  if (isNative) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const { uri } = await Filesystem.writeFile({
      path: `export/${safeName(name)}`,
      data: toBase64(data),
      directory: Directory.Cache,
      recursive: true,
    })
    await Share.share({ files: [uri] }).catch(() => {})
    return
  }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = safeName(name)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Delte filer ligger i cachen, til appen starter næste gang. */
export async function clearExports(): Promise<void> {
  if (!isNative) return
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.rmdir({ path: 'export', directory: Directory.Cache, recursive: true }).catch(() => {})
}

/** Læser en QR-kode fra et billede, helt lokalt. */
export async function readQr(data: ArrayBuffer): Promise<string | null> {
  const bmp = await createImageBitmap(new Blob([data]))
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * scale))
  c.height = Math.max(1, Math.round(bmp.height * scale))
  const ctx = c.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  const { default: jsQR } = await import('jsqr')
  return jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? null
}
