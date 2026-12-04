# Photo Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Store a photo link per card, override cards by CSV, attach photos from links in bulk.

**Architecture:** Two additive migrations; server use-cases for import and photo-from-link; browser bulk loop.

**Tech Stack:** Next.js App Router, mysql2, sharp, jsqr, vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-photo-links-design.md`

## Global Constraints

- Synthetic fixtures only; never log links, keys or file contents.
- Public responses stay allowlisted. No commits or pushes without the owner asking.

## Review Focus

1. Drive returns an HTML page (file not shared): clear message, nothing attached.
2. Redirect to a non-Drive host: refused.
3. Same certificate number twice in one CSV: import disabled.
4. Blank CSV cell on an existing card: stored value kept.
5. Photo added between check and save: the existing photo wins.

## Tasks

- [ ] 1. `migrations/002_add_certificate_attribute_columns.sql`, `003_add_photo_link.sql`; run twice on a disposable MySQL, including a database that already has the columns.
- [ ] 2. `lib/csv-import.ts` link mapping and `findDuplicateCertificateNumbers(headers, rows): string[]`.
- [ ] 3. `lib/admin-certificate-import.ts` `importCertificateRows(rows, apply): ImportResult[]` with status `create|override|unchanged|failed`; route `POST /api/admin/certificates/import`.
- [ ] 4. `lib/photo-link.ts` (Drive URL parsing and bounded download), `lib/admin-photo-from-link.ts` `attachPhotoFromLink(id)`; `updateAdminCertificate(id, input, { onlyIfNoImage })`; route `POST /api/admin/certificates/[id]/photo-from-link`.
- [ ] 5. `lib/admin-bulk.ts` `bulkUploadPhotos`, `lib/admin.ts` clients, admin panel UI.
- [ ] 6. Docs, then `npm run verify:local`.

Each of tasks 2-5 starts with a failing test in `tests/`.
