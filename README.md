# Lottery Agent Desk

An offline-first Windows desktop application for recording lottery ticket deliveries, sales, customer credit, and payments. The application stores its SQLite database on the computer and does not require an online account or hosted service.

## Phase 2 workflows

- **Winning tickets:** reject duplicate lottery/draw/serial records, refer prizes above the configured limit to the board, record supplier handovers, and apply customer/supplier credit only after confirmation.
- **Supplier accounts:** opening balances, delivery costs, returns, cash payments, supplier-linked deposits, and credited winning tickets appear in a calculated ledger.
- **Bank and cash:** record deposits by bank account, optionally link them to a supplier, and enter cash expenses.
- **Day close:** calculate expected cash from opening cash and the day's recorded inflows/outflows. A variance requires a note. Closing blocks new daily entries until the owner reopens the day with a recorded reason.

Supplier handover receipts currently store a receipt reference and the receiving representative's name; photo attachments are not implemented yet.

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

The NSIS installer is written to `release/`. An internet connection is needed to install npm dependencies and download Electron's Windows runtime during setup/build.

## Checks

```powershell
npm test
npm run lint
npm run build
```

## Local data and backups

The SQLite database is saved in Electron's per-user application data folder. Daily copies are kept in its `backups` subfolder; a manual **Create backup** action is available in Settings. Copy a backup to another safe location periodically, especially before changing computers.

This is a single-computer application. The local database is not synchronized to other computers.
