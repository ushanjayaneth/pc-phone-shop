# DEMO TECH validation

Verified on 11 November 2026 (Asia/Colombo) using isolated sample workspaces.

- `npm run build` passes TypeScript and produces the frontend and PWA service worker (51 precached files, approximately 1.36 MB).
- `npm test`: **255 passed, 0 failed**. This includes the original transaction, offline replica, encrypted backup, payroll and permissions checks plus the technology-shop checks. Evidence: `artifacts/direct-cart-unit.log`.
- Nine browser workflows passed in the complete run. Evidence is in `artifacts/direct-cart-browser-verified.log`. Product clicks add directly, parts-only sales require no repair charge, and Add repair charge edits the amount within the cart.
- Serialized product clicks allocate the next available unit. The actual serial or IMEI can be changed from the cart. Scans received during saved-cart loading are buffered until the draft is ready.
- Wholesale/retail pricing, held-bill resume, precise stock reduction, selected phone IMEI and captured warranty were verified through the real browser UI.
- Mobile at 390 x 844 created a spare-part plus flexible-labour invoice offline, recorded payment, reopened saved records offline and had no horizontal page overflow.
- Repair intake, atomic parts/labour invoice linking, partial cash and customer loan installments, payment-gated collection and conflicting offline invoices were tested.
- Product barcode and individual IMEI keyboard scans added matching items directly to the cart. A mocked WebUSB printer connected from Settings, reopened after reload and received the actual sale receipt as ESC/POS bytes. No physical printer was accessed.
- Direct-device parser/controller tests cover WebUSB writes/unplug/failure, serial reconnect and scanner framing, BLE notifications/cleanup, saved preferences and private LAN target validation. All 14 hardware/parser checks passed as part of the unit suite.
- Actual local and hub sample seeds contain exactly two phone units, one laptop and matching stock, three flexible services, and no fabricated historical sales.
- Shared-cloud tests use isolated memory persistence and verify distinct receipts merge while competing sales of the same serial are rejected. Backups preserve device history and reject inconsistent counts and references.

## Delivery limits

Firebase remains blank and disabled, as requested for this template. No production Firebase account, credentials or business data was accessed. Different devices remain independent until the same shop cloud connection is configured.

Hardware browser tests use mocks. Actual printer/scanner acceptance still needs the shop's model, documented protocol, OS/browser permissions and a test print. Green means the supported direct channel is open or the LAN TCP port responded; it does not confirm physical paper output. OS browser printers and keyboard scanners cannot expose continuous connection state to a normal website and are marked unverified.

LAN hardware requires the optional local branch hub. USB/serial/BLE support varies by browser and hardware. Direct receipts use filtered ASCII ESC/POS; styled Unicode receipts use OS/browser printing. No cash-drawer pulse is emitted.

Card/bank entries record independently approved payments; they do not authorize a bank transaction. Reload/bill-payment entries do not send transactions to providers. Browser storage is quota-limited; retain verified encrypted backups outside the browser and complete configured cloud uploads before clearing site data.
