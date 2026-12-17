# Launch verification (December 17, 2026)
- [x] Check preview and public homepage, chart calculation, report library, and current basic security scan.
- [x] Check live Stripe key without charges; Stripe rejects the configured key as invalid.
- [ ] Remove unsupported tracking requests and align the existing email test with the current support contact; rerun tests and page checks.
- [ ] Verify sign-in pages and protected access; commit verified fixes and request publishing.
- [ ] Verify checkout and purchase-to-email/download end to end after the owner supplies a working live Stripe key and an authorized test purchase.

# Homepage LCP (December 13, 2026)
- [x] Confirm the worst page and LCP element from real-visitor metrics and a production diagnostic.
- [x] Keep report-only and PDF code out of the initial homepage load without changing catalog or checkout behavior.
- [x] Verify the homepage, chart-to-report flow, and deferred loading; inspect automatic build diagnostics and commit without publishing.

# Preview type errors (December 8, 2026)
- [x] Include existing test-price fields in bundle/admin catalog reads and narrow email JSON types to non-null values.
- [x] Run existing email tests and confirm automatic preview diagnostics; build OK, 36/37 tests pass, with an existing support-address expectation mismatch left unchanged.

# Checkout notice
- [ ] Add secure persistent notice defaults and verified-admin settings functions.
- [ ] Add notice display, settings controls, and report/bundle initiation gates.
- [ ] Test rules and verify admin save/read-back and customer checkout blocking without Stripe operations.
- [ ] Report changed files, migration status, and production activation steps; do not publish.

# Approved production delivery hardening
- [ ] Persist stable email keys, immutable retry payloads, customer names, and safe retry claims.
- [ ] Add support details, deduplicated failure alerts, and verified-admin delivery visibility.
- [ ] Run delivery/email and webhook tests; inspect automatic build diagnostics and verify admin view without payments.
- [ ] Document migration, verification limits, and manual review steps; commit without publishing.

# Complete checkout and delivery repair (uploaded November 30 brief)
- [ ] Repair current compile blocker and verify automatic production diagnostics.
- [ ] Repair payment-event handling and success-page verification; preserve catalog IDs, prices, discounts, free admin access, and checkout pause.
- [ ] Validate required chart inputs before checkout and provide customer-owned fresh PDF links.
- [ ] Harden failed-payment/ready email identity, stable retry keys, and status handling; preserve existing sender configuration.
- [ ] Add and run focused checkout/delivery regression tests and inspect ordinary-user desktop/mobile behavior.
- [ ] Reconcile actual Stripe mappings and verify test-mode payment, report, email, and download end to end (requires verified Stripe test access and test inbox).
- [ ] Write A–H audit with exact evidence, blockers, changed files, migration status, and production readiness; no publishing.