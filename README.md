# Lottery Agent Desk

An offline-first Windows desktop application for recording lottery ticket purchases, customer distributions, seller balances and supplier payments. Records are stored locally in SQLite.

## Ticket distribution

Record incoming batches under **NLB & DLB**, including the ticket face value and the actual purchase price per ticket. Customer distributions use shared stock automatically, in receipt-date order. The Daily Entry screen shows tickets remaining as of the selected date.

Enter the price charged to the customer for each distribution. Prices can be changed per entry. For example, a ticket with a face value of Rs. 40 bought for Rs. 31.50 and distributed for Rs. 32.50 earns Rs. 1.00 in profit. A seller can pay immediately or carry a balance. Walk-in cash sales are recorded as paid in full.

Price defaults can be changed in Settings. Existing transactions retain their recorded amounts. Older records retain their original supplier assignments.

## Other workflows

- Create sellers and record opening balances, payments and ticket distributions.
- Record supplier payments and opening payables.
- Review daily and monthly reports. In **Reports**, select a date and month, then export a formatted Excel workbook (`.xlsx`) or print the compact accounting tables to PDF.
- Select English or Sinhala.
- Create a manual database backup in Settings. Automatic copies are stored in the application data folder's `backups` directory.
- In **Settings → Data and backups**, verify saved records, export all business data as a portable JSON file, or import a previous export. Import replaces current records after confirmation and creates a pre-import SQLite backup.
- View seven-day sales bar charts on Daily Entry and Reports. Switch between ticket counts and billed sales value.

## Development

Requires Node.js 22 or later and npm.

```powershell
npm install
npm run dev
```

## Checks and Windows installer

```powershell
npm test
npm run lint
npm run build
npm run dist:win
```

The installer is written to `release/`. Building the installer requires internet access for Electron and installer tooling.

## Local data

The database is saved in Electron's per-user application data folder. The app is intended for a single computer and does not synchronize records between computers. Copy a backup to a separate safe location periodically.

Before upgrading, export all data from Settings and keep the JSON file somewhere safe. In the new installation, select **Import data**, review the record counts, and confirm. The portable file includes sellers, transactions, price settings and any archived previous-version records. The app checks the file format and record references before importing.

The Excel report includes daily and monthly summaries and a seven-day sales table with formula totals. Supplier splits follow ticket allocations. Seller payments without a supplier are included in combined cash only.

