export type CsvMapping = {
  csv: string
  db?: string
  matched: boolean
}

const PHOTO_COLUMN = 'Certificate_photograph'
const LINK_COLUMN = 'photo_link'

export function getCsvMapping(headers: string[], columnKeys: string[]): CsvMapping[] {
  return headers.map((header) => {
    const matched = findColumnKey(header, columnKeys)
    return { csv: header, db: matched, matched: !!matched }
  })
}

export function csvRowToDocument(
  headers: string[],
  row: string[],
  columnKeys: string[]
): Record<string, unknown> {
  const doc: Record<string, unknown> = {}

  headers.forEach((header, index) => {
    const matchedKey = findColumnKey(header, columnKeys)
    if (!matchedKey || matchedKey === PHOTO_COLUMN) return
    const value = row[index]?.trim() || ''
    // A photograph cell is only a link when it is a web address; file names are ignored.
    if (matchedKey === LINK_COLUMN && isPhotoHeader(header) && !/^https?:\/\//i.test(value)) return
    doc[matchedKey] = value
  })

  return doc
}

// Certificate numbers compare case-insensitively in the database.
export function findDuplicateCertificateNumbers(headers: string[], rows: string[][]): string[] {
  const column = headers.findIndex((header) => header.toLowerCase().trim() === 'certificate_no')
  if (column < 0) return []
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const row of rows) {
    const value = row[column]?.trim().toLowerCase()
    if (!value) continue
    if (seen.has(value)) duplicates.add(row[column].trim())
    seen.add(value)
  }
  return [...duplicates]
}

function isPhotoHeader(header: string) {
  return header.toLowerCase().trim() === PHOTO_COLUMN.toLowerCase()
}

function findColumnKey(header: string, columnKeys: string[]) {
  if (isPhotoHeader(header) && columnKeys.includes(LINK_COLUMN)) return LINK_COLUMN
  const normalized = header.toLowerCase().trim()
  return columnKeys.find((key) => key.toLowerCase() === normalized)
}
