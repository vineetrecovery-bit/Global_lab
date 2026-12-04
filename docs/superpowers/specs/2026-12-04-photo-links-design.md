# Photo links: design

**Why.** Cards already exist without photos; the owner now has one Drive link per
card and does not want to upload each image by hand.

**Goals.** Store the link, load links through the existing Import CSV, and attach
photos for selected rows from the bulk panel.

**Non-goals.** No cron or background job. No replacing an existing photo.
**Anti-goal.** A customer ever seeing a link, or seeing another card's image.

## Decisions

- `002` records the 26 attribute columns missing from the baseline. `003` adds
  `photo_link VARCHAR(2048) NULL`. Both add only what is absent.
- `photo_link` is admin-only. The public allowlist does not change.
- Import CSV: `CERTIFICATE_PHOTOGRAPH` (when an http URL) or `photo_link` fills
  `photo_link`. A matching certificate number overrides that row; blank cells keep
  stored values; the photo is never touched. Counts are shown for confirmation
  before anything is written, and again afterwards.
- Upload Photos acts on selected rows, one at a time, through one admin route.
  Google Drive links only, 8 MB limit, content-verified image, and the image's
  QR must equal the card's verification URL. A row with a photo is never changed,
  enforced in the SQL `WHERE` clause.
- A removed photo returns only if the admin runs Upload Photos again.

## Approaches

1. Cron job on Hostinger: automatic, but needs panel setup and a secret. Rejected
   by the owner.
2. Timer inside the app: unreliable across restarts. Rejected.
3. **Bulk panel action (chosen):** admin-triggered, no new infrastructure.

## Recovery

Both migrations are additive; the previous release runs unchanged against them.
Roll back by redeploying the previous code and leaving the columns in place.
Because the runner rejects unknown applied migrations, a rollback must keep the
`002`/`003` files. Imported overrides are not reversible: export before importing.
