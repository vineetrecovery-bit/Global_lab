# Global Lab Docs

Current live docs:

- [`../Architecture.md`](../Architecture.md): durable engineering invariants and
  repository boundaries.
- [`operational-handover.md`](operational-handover.md): production deployment,
  backup, restore and retirement evidence.
- [`r2-issues.md`](r2-issues.md): R2 and certificate-image delivery issues,
  including their current resolution status.
- [`r2-task-order.md`](r2-task-order.md): dependency-aware implementation order
  and completion outcomes for the R2 work.
- [`superpowers/plans/2026-11-19-fix-certificate-qr.md`](superpowers/plans/2026-11-19-fix-certificate-qr.md):
  design and decisions for the admin **Fix QR** feature.
- Certificate OCR auto-fill (admin Add/Edit row): rules in `Architecture.md`
  invariant 13; deployment notes, measured accuracy and the schema-drift
  follow-up in [`operational-handover.md`](operational-handover.md).
- Admin row selection and bulk actions (**Bulk Fix QR**, **Download
  Certificates** zip): rules in `Architecture.md` invariant 17; deployment notes
  and smoke checks in [`operational-handover.md`](operational-handover.md).

Historical audit and migration planning files were removed after the migration
and architecture-audit work completed. The ignored local backup folder was deleted on 2026-12-04.
