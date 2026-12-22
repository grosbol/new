export type ErrorCode =
  | 'wrongKey'
  | 'notKdbx'
  | 'corrupt'
  | 'unsupported'
  | 'kdfFailed'
  | 'kdfUnsupported'
  | 'kdfTooHeavy'
  | 'changedElsewhere'
  | 'differentVault'
  | 'storage'
  | 'otpInvalid'
  | 'otpHotp'
  | 'noQr'
  | 'quickUnsupported'
  | 'quickFailed'
  | 'breachOffline'
  | 'clipboard'
  | 'unknown'

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'AppError'
  }
}

/** Oversætter kdbxweb-fejl til koder som brugerfladen kan vise på brugerens sprog. */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e
  const code = (e as { code?: unknown } | null)?.code
  const msg = e instanceof Error ? e.message : String(e)
  switch (code) {
    case 'InvalidKey':
      return new AppError('wrongKey')
    case 'BadSignature':
      return new AppError('notKdbx')
    case 'FileCorrupt':
      return new AppError('corrupt', msg)
    case 'InvalidVersion':
    case 'Unsupported':
      return new AppError('unsupported', msg)
    case 'MergeError':
      return new AppError('differentVault', msg)
  }
  return new AppError('unknown', msg)
}
