import { NextRequest, NextResponse } from 'next/server'
import {
  AdminCertificateInputError,
  AdminCertificateNotFoundError,
  AdminCertificateRevisionConflictError,
} from '@/lib/admin-certificates'
import { attachPhotoFromLink } from '@/lib/admin-photo-from-link'
import { requireAdmin } from '@/lib/admin-auth'
import { QrFixError } from '@/lib/certificate-qr-fix'
import { jsonError, requestId } from '@/lib/http-response'
import { PhotoLinkError } from '@/lib/photo-link'
import { UploadValidationError } from '@/lib/upload-validation'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const unauthorized = requireAdmin(request)
  if (unauthorized) return unauthorized

  const rid = requestId()
  const match = request.nextUrl.pathname.match(/\/api\/admin\/certificates\/(\d+)\/photo-from-link$/)
  const id = match ? Number(match[1]) : 0
  if (!id) return jsonError('Invalid certificate id', 400, rid)

  try {
    return NextResponse.json(await attachPhotoFromLink(id), {
      headers: { 'X-Request-ID': rid, 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    if (error instanceof AdminCertificateNotFoundError) return jsonError(error.message, 404, rid)
    if (error instanceof AdminCertificateRevisionConflictError) return jsonError(error.message, 409, rid)
    if (
      error instanceof PhotoLinkError ||
      error instanceof QrFixError ||
      error instanceof UploadValidationError ||
      error instanceof AdminCertificateInputError
    ) {
      return jsonError(error.message, 422, rid)
    }
    console.error('Admin certificates :: photo-from-link error:', {
      requestId: rid,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    })
    return jsonError('Failed to upload the photo', 500, rid)
  }
}
