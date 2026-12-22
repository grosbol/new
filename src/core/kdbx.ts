import kdbxweb from 'kdbxweb'
import type * as K from 'kdbxweb'

// kdbxweb er en UMD-pakke, så værdier hentes via default-eksporten og typer separat.
export const { Kdbx, KdbxUuid, Credentials, ProtectedValue, Consts, CryptoEngine, ByteUtils, KdbxError, Int64 } =
  kdbxweb as unknown as typeof K

export type Db = K.Kdbx
export type Entry = K.KdbxEntry
export type Group = K.KdbxGroup
export type Creds = K.KdbxCredentials
export type FieldValue = K.KdbxEntryField
export type Binary = K.KdbxBinary | K.KdbxBinaryWithHash
