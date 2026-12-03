# DEMO TECH - Phone, PC & communication POS

Independent English-language POS for a phone, computer, accessories and communication shop. The device workspace keeps records in this browser and works offline after the first load. Firebase is optional and disabled by default; no credentials or business records are included.

## Start

Use Node.js 24.14 or newer. Double-click **START-TECH-POS.cmd**. It installs dependencies and builds on the first run, then serves the app at **http://localhost:4177/**. Keep that terminal open. You can also run `npm ci`, `npm run build` and `npm run preview`.

For development, run `npm run dev:web` and open **http://localhost:5177/**. Choose **Create your store** and set a private owner PIN. Include samples to evaluate phones, a laptop, accessories, spare parts, labour, reloads and bill payments. A fresh business starts without sample stock and includes the optional repair labour service. PWA installation is optional.

`npm run dev` additionally starts the optional isolated local hub. Its demo owner PIN is **1234**. Device workspaces always use the PIN chosen at setup.

## Included workflows

- Retail and wholesale pricing, barcode search, held bills, cash/card/bank payments, discounts, receipts, returns and sales history.
- Individual serial/IMEI units, device condition, purchase cost, warranty months, sold-device history and device selection at checkout.
- Quantity stock for accessories and spare parts; purchases, suppliers, stock adjustments and low-stock alerts.
- Flexible repair/setup labour charges, mobile reload numbers, bill/account references and provider costs.
- Repair intake, technician assignment, diagnosis, parts/labour charges, status tracking and customer collection.
- Customer loan sales, part payments, installments and customer balances.
- Staff attendance, loans, advances, payroll and printable payslips.
- Expenses, cash shifts, reports, CSV exports, receipt settings, encrypted backups and restore.
- USB / serial / BLE receipt printers and scanners, LAN hardware through the local hub, connection dots and saved-device reconnect. See [hardware setup](docs/HARDWARE.md).
- Offline PWA with update prompts and optional future server-side Firebase synchronization.

Sample stock contains **two phone units and one laptop unit**, each matched to catalog stock. All sample accounts begin without historical sales. The stable labour product ID is `tech-labour`.

## Verify

Run `npm run build` and `npm test`. Browser checks use `npm run test:e2e` after a build.

## Records and backups

Each browser workspace is independent until cloud synchronization is explicitly configured. Export encrypted backups from Settings and keep a copy outside the browser. Opening the app online or installing it does not create a backup. Preserve site data until a verified backup or completed cloud synchronization exists.

Copy `.env.example` to `.env` only for the optional hub/cloud server. Firebase values are blank and `VITE_ENABLE_CLOUD=false`; add future credentials only in a separate server environment. Databases, browser storage and caches use the independent `tech-pos` namespace.

For repair advances, create the repair invoice, record the amount received and leave the remaining amount unpaid or transfer it to the customer loan ledger. Subsequent payments use the same invoice or loan collection; no duplicate repair revenue is booked.
