# Lottery Agent Desk

An offline-first Windows desktop application for recording lottery ticket deliveries, sales, customer credit, and payments. The application stores its SQLite database on the computer and does not require an online account or hosted service.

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
