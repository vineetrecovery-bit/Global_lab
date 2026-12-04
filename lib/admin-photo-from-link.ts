// Server use-case: attach the photo behind a row's link. A row that already has a
// photo is never changed, and an image whose QR names another card is rejected.
import type { RowDataPacket } from 'mysql2'
import { thumbnailDataUrl } from '@/lib/admin-certificate-qr-fix'
import { AdminCertificateNotFoundError, updateAdminCertificate } from '@/lib/admin-certificates'
import { certificateVerificationUrl } from '@/lib/certificate-qr'
import { readCertificateQr } from '@/lib/certificate-qr-fix'
import { getMysqlPool } from '@/lib/mysql'
import { downloadDrivePhoto, PhotoLinkError } from '@/lib/photo-link'
import { putR2Object } from '@/lib/r2'
import { createUploadAttachmentToken } from '@/lib/upload-attachment'
import { objectKeyForUpload } from '@/lib/upload-key'
import { validateUploadBytes } from '@/lib/upload-validation'

export type PhotoFromLinkOutcome = { status: 'uploaded' | 'has_photo' | 'no_link' }

type SourceRow = RowDataPacket & {
  CERTIFICATE_NO: string | null
  r2_object_key: string | null
  photo_link: string | null
}

export async function attachPhotoFromLink(id: number): Promise<PhotoFromLinkOutcome> {
  const [rows] = await getMysqlPool().execute<SourceRow[]>(
    'SELECT `CERTIFICATE_NO`, `r2_object_key`, `photo_link` FROM `certificates` WHERE `id` = :id LIMIT 1',
    { id }
  )
  const row = rows[0]
  if (!row) throw new AdminCertificateNotFoundError()
  if (row.r2_object_key) return { status: 'has_photo' }
  if (!row.photo_link?.trim()) return { status: 'no_link' }
  const certificateNo = row.CERTIFICATE_NO?.trim()
  if (!certificateNo) throw new PhotoLinkError('Certificate number is required')

  const body = await downloadDrivePhoto(row.photo_link)
  const validated = validateUploadBytes(body, '', 'photo')
  const decoded = await readCertificateQr(body)
  if (!decoded) throw new PhotoLinkError('No readable QR code on the image')
  if (decoded !== certificateVerificationUrl(certificateNo)) {
    throw new PhotoLinkError('QR code does not match this card')
  }

  const name = `certificate-${certificateNo}${validated.extension}`
  const objectKey = objectKeyForUpload({ name, type: validated.contentType }, certificateNo, validated.extension)
  const put = await putR2Object({ objectKey, body, contentType: validated.contentType })
  if (!put.ok) {
    await put.body?.cancel().catch(() => undefined)
    throw new PhotoLinkError('Image upload is temporarily unavailable')
  }

  await updateAdminCertificate(
    id,
    {
      __uploadedImage: {
        objectKey,
        attachmentToken: createUploadAttachmentToken(objectKey),
        originalName: name,
        thumbnailDataUrl: await thumbnailDataUrl(body),
      },
    },
    { onlyIfNoImage: true }
  )
  return { status: 'uploaded' }
}
