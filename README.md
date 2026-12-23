# Lottery Agent Desk

An offline-first Windows desktop application for recording lottery ticket deliveries, sales, customer credit, and payments. The application stores its SQLite database on the computer and does not require an online account or hosted service.

## Implemented workflows

- **Winning tickets:** reject duplicate lottery/draw/serial records, refer prizes above the configured limit to the board, record supplier handovers, and apply customer/supplier credit only after confirmation.
- **Supplier accounts:** opening balances, delivery costs, returns, cash payments, supplier-linked deposits, and credited winning tickets appear in a calculated ledger.
- **Bank and cash:** record deposits by bank account, optionally link them to a supplier, and enter cash expenses.
- **Day close:** calculate expected cash from opening cash and the day's recorded inflows/outflows. A variance requires a note. Closing blocks new daily entries until the owner reopens the day with a recorded reason.
- **Reports:** review daily, weekly, monthly-to-date, or custom date ranges; download an Excel-compatible CSV or use the print dialog to save a PDF.
- **Customer reminders:** prepare a balance reminder and open WhatsApp or SMS on the computer. The app does not send messages automatically.
- **Languages:** English, Sinhala, Tamil, or English with Sinhala can be selected. Translations cover the main navigation and many workflow labels; some detailed forms and notices remain in English.
- **Offline use:** app records remain on this computer and continue to work without an online account or service.

Supplier handover receipts currently store a receipt reference and the receiving representative's name; photo attachments are not implemented yet. Excel export is CSV rather than a native `.xlsx` workbook.

## Development

Requirements: Node.js 22 or later and npm.

```powershell
npm install
npm run dev
```

The development command starts the desktop window and its local Vite development server.

## Build a Windows installer

```powershell
npm run dist:win
```

The NSIS installer is written to `release/`. The current build is `release/Lottery Agent Desk Setup 0.1.0.exe` (64-bit). Building requires internet access to download Electron and installer tooling; the generated installer includes the runtime for end users.

## Checks

```powershell
npm test
npm run lint
npm run build
```

## Local data and backups

The SQLite database is saved in Electron's per-user application data folder. Daily copies are kept in its `backups` subfolder; a manual **Create backup** action is available in Settings. Copy a backup to another safe location periodically, especially before changing computers.

This is a single-computer application. The local database is not synchronized to other computers.
