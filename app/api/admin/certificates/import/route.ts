import { NextRequest, NextResponse } from 'next/server'
import { importCertificateRows } from '@/lib/admin-certificate-import'
import { requireAdmin } from '@/lib/admin-auth'
import { jsonError, requestId } from '@/lib/http-response'

export const runtime = 'nodejs'

const MAX_ROWS = 500

export async function POST(request: NextRequest) {
  const unauthorized = requireAdmin(request)
  if (unauthorized) return unauthorized

  const rid = requestId()
  const body = (await request.json().catch(() => null)) as { rows?: unknown; apply?: unknown } | null
  const rows = body?.rows
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS || !rows.every(isRow)) {
    return jsonError(`rows must be 1 to ${MAX_ROWS} certificate objects`, 400, rid)
  }
  if (typeof body?.apply !== 'boolean') return jsonError('apply must be a boolean', 400, rid)

  return NextResponse.json(
    { results: await importCertificateRows(rows, body.apply) },
    { headers: { 'X-Request-ID': rid, 'Cache-Control': 'no-store' } }
  )
}

function isRow(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
