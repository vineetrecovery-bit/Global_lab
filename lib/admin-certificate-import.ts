// Server use-case for CSV import: a matching certificate number overrides that row.
// Blank cells keep stored values and the photo is never written here.
import type { RowDataPacket } from 'mysql2'
import {
  AdminCertificateConflictError,
  AdminCertificateInputError,
  AdminCertificateNotFoundError,
  createAdminCertificate,
  updateAdminCertificate,
} from '@/lib/admin-certificates'
import { getMysqlPool } from '@/lib/mysql'

export type ImportResult = {
  certificateNo: string
  status: 'create' | 'override' | 'unchanged' | 'failed'
  message?: string
}

const NEVER_IMPORTED = new Set(['Certificate_photograph'])

// Rows run one at a time and a failed row never stops the rest.
export async function importCertificateRows(
  rows: Record<string, unknown>[],
  apply: boolean
): Promise<ImportResult[]> {
  const results: ImportResult[] = []
  for (const row of rows) results.push(await importRow(row, apply))
  return results
}

async function importRow(input: Record<string, unknown>, apply: boolean): Promise<ImportResult> {
  const data: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (NEVER_IMPORTED.has(key) || key.startsWith('__')) continue
    const text = String(value ?? '').trim()
    if (text) data[key] = text
  }
  const certificateNo = data.CERTIFICATE_NO ?? ''

  try {
    if (!certificateNo) throw new AdminCertificateInputError('CERTIFICATE_NO is required')
    const [matches] = await getMysqlPool().execute<RowDataPacket[]>(
      'SELECT * FROM `certificates` WHERE `CERTIFICATE_NO` = :certificateNo LIMIT 2',
      { certificateNo }
    )
    if (matches.length > 1) throw new AdminCertificateConflictError('Certificate number is not unique')

    const existing = matches[0]
    if (!existing) {
      if (apply) await createAdminCertificate(data)
      return { certificateNo, status: 'create' }
    }

    const changes = Object.fromEntries(
      Object.entries(data).filter(
        ([key, value]) => key !== 'CERTIFICATE_NO' && String(existing[key] ?? '').trim() !== value
      )
    )
    if (Object.keys(changes).length === 0) return { certificateNo, status: 'unchanged' }
    if (apply) await updateAdminCertificate(Number(existing.id), changes)
    return { certificateNo, status: 'override' }
  } catch (error) {
    return { certificateNo, status: 'failed', message: safeMessage(error) }
  }
}

function safeMessage(error: unknown) {
  if (
    error instanceof AdminCertificateInputError ||
    error instanceof AdminCertificateConflictError ||
    error instanceof AdminCertificateNotFoundError
  ) {
    return error.message
  }
  if ((error as { code?: string })?.code === 'ER_DATA_TOO_LONG') return 'A value is too long for its column'
  console.error('Admin certificates :: import row error:', {
    errorName: error instanceof Error ? error.name : 'UnknownError',
  })
  return 'Import failed'
}
