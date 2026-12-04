import QRCode from 'qrcode'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { csvRowToDocument, findDuplicateCertificateNumbers, getCsvMapping } from '@/lib/csv-import'
import { importCertificateRows } from '@/lib/admin-certificate-import'
import { downloadDrivePhoto, driveDownloadUrl, PhotoLinkError } from '@/lib/photo-link'
import { attachPhotoFromLink } from '@/lib/admin-photo-from-link'
import { bulkUploadPhotos } from '@/lib/admin-bulk'
import { createAdminCertificate, updateAdminCertificate } from '@/lib/admin-certificates'
import { certificateVerificationUrl } from '@/lib/certificate-qr'
import { toPublicCertificate } from '@/lib/public-certificate'
import { getMysqlPool } from '@/lib/mysql'
import { putR2Object } from '@/lib/r2'

vi.mock('@/lib/mysql', () => ({ getMysqlPool: vi.fn() }))
vi.mock('@/lib/r2', () => ({ putR2Object: vi.fn(), fetchR2Object: vi.fn() }))
vi.mock('@/lib/admin-certificates', async (original) => ({
  ...(await original<typeof import('@/lib/admin-certificates')>()),
  createAdminCertificate: vi.fn(),
  updateAdminCertificate: vi.fn(),
}))

const LINK = 'https://drive.google.com/uc?export=view&id=synthetic_ID-1'
const COLUMNS = ['CERTIFICATE_NO', 'Certificate_photograph', 'WEIGHT', 'CERTIFICATE_DATE', 'photo_link']

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  delete process.env.SESSION_SECRET
})

function database(rows: Record<string, unknown>[]) {
  const execute = vi.fn().mockResolvedValue([rows])
  const query = vi.fn().mockResolvedValue([COLUMNS.map((Field) => ({ Field, Type: 'varchar(64)', Null: 'YES' }))])
  vi.mocked(getMysqlPool).mockReturnValue({ execute, query } as never)
}

async function card(url: string) {
  const qr = await QRCode.toBuffer(url, { width: 320, margin: 4 })
  return sharp({ create: { width: 800, height: 500, channels: 3, background: '#ffffff' } })
    .composite([{ input: qr, left: 440, top: 140 }])
    .png()
    .toBuffer()
}

const respondWith = (body: BodyInit, init?: ResponseInit) =>
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(body, init)))

describe('CSV link mapping', () => {
  it('maps the photograph header to photo_link only for web addresses', () => {
    const headers = ['CERTIFICATE_NO', 'CERTIFICATE_PHOTOGRAPH']
    expect(csvRowToDocument(headers, ['SYN-1', LINK], COLUMNS)).toEqual({ CERTIFICATE_NO: 'SYN-1', photo_link: LINK })
    expect(csvRowToDocument(headers, ['SYN-1', 'scan.png'], COLUMNS)).toEqual({ CERTIFICATE_NO: 'SYN-1' })
    expect(getCsvMapping(headers, COLUMNS)[1]).toMatchObject({ db: 'photo_link', matched: true })
  })

  it('reports certificate numbers repeated within one file', () => {
    expect(findDuplicateCertificateNumbers(['certificate_no'], [['SYN-1'], ['syn-1'], ['SYN-2']])).toEqual(['syn-1'])
  })
})

describe('CSV import override', () => {
  const stored = { id: 7, CERTIFICATE_NO: 'SYN-1', WEIGHT: '1 g', CERTIFICATE_DATE: '01-01-2026', photo_link: null }

  it('previews without writing', async () => {
    database([stored])
    const results = await importCertificateRows([{ CERTIFICATE_NO: 'SYN-1', WEIGHT: '2 g' }], false)
    expect(results).toEqual([{ certificateNo: 'SYN-1', status: 'override' }])
    expect(updateAdminCertificate).not.toHaveBeenCalled()
  })

  it('writes only changed, non-blank fields and never the photo', async () => {
    database([stored])
    await importCertificateRows(
      [{ CERTIFICATE_NO: 'SYN-1', WEIGHT: '1 g', CERTIFICATE_DATE: '', photo_link: LINK, Certificate_photograph: 'x.png' }],
      true
    )
    expect(updateAdminCertificate).toHaveBeenCalledWith(7, { photo_link: LINK })
  })

  it('reports unchanged, new and ambiguous rows', async () => {
    database([stored])
    expect((await importCertificateRows([{ CERTIFICATE_NO: 'SYN-1', WEIGHT: '1 g' }], true))[0].status).toBe('unchanged')
    database([])
    expect((await importCertificateRows([{ CERTIFICATE_NO: 'SYN-2', WEIGHT: '' }], true))[0].status).toBe('create')
    expect(createAdminCertificate).toHaveBeenCalledWith({ CERTIFICATE_NO: 'SYN-2' })
    database([stored, stored])
    expect((await importCertificateRows([{ CERTIFICATE_NO: 'SYN-1' }], true))[0].status).toBe('failed')
  })
})

describe('Drive photo download', () => {
  it('accepts only Google Drive links', () => {
    const expected = 'https://drive.google.com/uc?export=download&id=synthetic_ID-1'
    expect(driveDownloadUrl(LINK)).toBe(expected)
    expect(driveDownloadUrl('https://drive.google.com/file/d/synthetic_ID-1/view')).toBe(expected)
    for (const bad of ['http://drive.google.com/uc?id=a', 'https://example.test/uc?id=a', 'https://drive.google.com/uc', 'nonsense']) {
      expect(() => driveDownloadUrl(bad)).toThrow(PhotoLinkError)
    }
  })

  it('refuses a redirect to another host without requesting it', async () => {
    respondWith('', { status: 302, headers: { location: 'https://example.test/steal' } })
    await expect(downloadDrivePhoto(LINK)).rejects.toThrow(PhotoLinkError)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('explains an unshared file and bounds the size', async () => {
    respondWith('<html>sign in</html>', { headers: { 'content-type': 'text/html' } })
    await expect(downloadDrivePhoto(LINK)).rejects.toThrow('shared')
    respondWith(new Uint8Array(8 * 1024 * 1024 + 1))
    await expect(downloadDrivePhoto(LINK)).rejects.toThrow('too large')
  })
})

describe('attach photo from link', () => {
  const row = { CERTIFICATE_NO: 'SYN-1', r2_object_key: null, photo_link: LINK }

  it('does not download when a photo or link rules it out', async () => {
    vi.stubGlobal('fetch', vi.fn())
    database([{ ...row, r2_object_key: 'certificates/kept.png' }])
    expect(await attachPhotoFromLink(7)).toEqual({ status: 'has_photo' })
    database([{ ...row, photo_link: null }])
    expect(await attachPhotoFromLink(7)).toEqual({ status: 'no_link' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("rejects another card's image before storing anything", async () => {
    database([row])
    respondWith(new Uint8Array(await card(certificateVerificationUrl('SYN-999'))))
    await expect(attachPhotoFromLink(7)).rejects.toThrow('QR code')
    expect(putR2Object).not.toHaveBeenCalled()
  })

  it('stores a matching card only while the row still has no photo', async () => {
    process.env.SESSION_SECRET = 'synthetic-test-secret'
    database([row])
    respondWith(new Uint8Array(await card(certificateVerificationUrl('SYN-1'))))
    vi.mocked(putR2Object).mockResolvedValue(new Response(null))
    expect(await attachPhotoFromLink(7)).toEqual({ status: 'uploaded' })
    expect(updateAdminCertificate).toHaveBeenCalledWith(7, expect.objectContaining({ __uploadedImage: expect.anything() }), { onlyIfNoImage: true })
  })
})

describe('bulk upload photos', () => {
  it('skips rows that cannot take a photo and keeps going after a failure', async () => {
    const upload = vi.fn()
      .mockRejectedValueOnce(new Error('QR code does not match this card'))
      .mockResolvedValue({ status: 'uploaded' })
    const summary = await bulkUploadPhotos(
      [
        { $id: '1', CERTIFICATE_NO: 'SYN-1', photo_link: LINK },
        { $id: '2', CERTIFICATE_NO: 'SYN-2', photo_link: LINK },
        { $id: '3', CERTIFICATE_NO: 'SYN-3', photo_link: LINK, $imageUrl: '/api/x' },
        { $id: '4', CERTIFICATE_NO: 'SYN-4', photo_link: null },
      ],
      upload
    )
    expect(summary).toEqual({
      uploaded: ['SYN-2'],
      hasPhoto: ['SYN-3'],
      noLink: ['SYN-4'],
      failed: [{ certificateNo: 'SYN-1', message: 'QR code does not match this card' }],
    })
    expect(upload).toHaveBeenCalledTimes(2)
  })
})

describe('public response', () => {
  it('never includes the link', () => {
    expect(JSON.stringify(toPublicCertificate({ CERTIFICATE_NO: 'SYN-1', photo_link: LINK }))).not.toContain('drive.google')
  })
})
