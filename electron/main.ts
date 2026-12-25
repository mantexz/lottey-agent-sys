import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import initSqlJs, { type Database } from "sql.js";
import { normalizeAppData } from "../src/lib/ledger";
import { createReportWorkbook } from "./reportWorkbook";

let database: Database;
let databasePath = "";

function showSaveDialog(options: Electron.SaveDialogOptions) {
  const parent = BrowserWindow.getFocusedWindow();
  return parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options);
}

function localDateStamp() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function persistDatabase() {
  const temporaryPath = `${databasePath}.tmp`;
  fs.writeFileSync(temporaryPath, Buffer.from(database.export()));
  fs.renameSync(temporaryPath, databasePath);
}

function createAutomaticDailyBackup() {
  const backupDirectory = path.join(app.getPath("userData"), "backups");
  fs.mkdirSync(backupDirectory, { recursive: true });
  const backupPath = path.join(backupDirectory, `${localDateStamp()}.sqlite`);
  if (fs.existsSync(databasePath)) {
    fs.copyFileSync(databasePath, backupPath);
  }
}

function initializeDatabase() {
  databasePath = path.join(app.getPath("userData"), "lottery-agent.sqlite");
  const wasmPath = path.join(app.getAppPath(), "node_modules", "sql.js", "dist", "sql-wasm.wasm");

  return initSqlJs({ locateFile: () => wasmPath }).then((SQL) => {
    if (fs.existsSync(databasePath)) {
      database = new SQL.Database(new Uint8Array(fs.readFileSync(databasePath)));
    } else {
      database = new SQL.Database();
    }
    database.run(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS state_versions (
        revision INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS application_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        revision INTEGER NOT NULL REFERENCES state_versions(revision)
      );
      CREATE TABLE IF NOT EXISTS audit_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        revision INTEGER NOT NULL REFERENCES state_versions(revision),
        occurred_at TEXT NOT NULL,
        event_type TEXT NOT NULL,
        details TEXT NOT NULL
      );
    `);
    if (database.getRowsModified() > 0 || !fs.existsSync(databasePath)) persistDatabase();
  });
}

function loadState() {
  const result = database.exec(`
    SELECT state_versions.payload_json
    FROM application_state
    JOIN state_versions ON state_versions.revision = application_state.revision
    WHERE application_state.id = 1
  `);
  return result[0]?.values[0]?.[0] as string | undefined ?? null;
}

function saveState(payload: unknown) {
  if (typeof payload !== "string" || payload.length > 10_000_000) {
    throw new Error("The local data snapshot is invalid or too large.");
  }
  const parsed: unknown = JSON.parse(payload);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The local data snapshot must be an object.");
  }

  const occurredAt = new Date().toISOString();
  database.run("BEGIN IMMEDIATE");
  try {
    database.run(
      "INSERT INTO state_versions (created_at, payload_json) VALUES (?, ?)",
      [occurredAt, payload],
    );
    const revision = database.exec("SELECT last_insert_rowid()")[0].values[0][0] as number;
    database.run(
      `INSERT INTO application_state (id, revision) VALUES (1, ?)
       ON CONFLICT(id) DO UPDATE SET revision = excluded.revision`,
      [revision],
    );
    database.run(
      "INSERT INTO audit_events (revision, occurred_at, event_type, details) VALUES (?, ?, ?, ?)",
      [revision, occurredAt, "snapshot_saved", "Application data saved to the local database."],
    );
    database.run("COMMIT");
  } catch (error) {
    database.run("ROLLBACK");
    throw error;
  }
  persistDatabase();
  createAutomaticDailyBackup();
  return database.exec("SELECT revision FROM application_state WHERE id = 1")[0].values[0][0] as number;
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 680,
    backgroundColor: "#f6f5f1",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.session.on("will-download", (_event, item) => {
    if (item.getFilename().startsWith("lottery-agent-data-") && item.getFilename().endsWith(".json")) {
      item.setSaveDialogOptions({
        title: "Export portable data",
        defaultPath: path.join(app.getPath("documents"), item.getFilename()),
        filters: [{ name: "Lottery Agent data", extensions: ["json"] }],
      });
    }
  });
  if (process.env.VITE_DEV_SERVER_URL) {
    void window.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void window.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

app.whenReady().then(async () => {
  try {
    await initializeDatabase();
    createAutomaticDailyBackup();
    setInterval(createAutomaticDailyBackup, 60 * 60 * 1000);
    ipcMain.handle("state:load", () => loadState());
    ipcMain.handle("state:save", (_event, payload: unknown) => saveState(payload));
    ipcMain.handle("report:excel", async (_event, payload: unknown, date: unknown, month: unknown) => {
      if (typeof payload !== "string" || payload.length > 10_000_000 || typeof date !== "string" || typeof month !== "string") {
        throw new Error("Invalid report data.");
      }
      const normalized = normalizeAppData(JSON.parse(payload));
      if (normalized.migrated) throw new Error("Invalid report records.");
      const workbook = createReportWorkbook(normalized.data, date, month);
      const result = await showSaveDialog({
        title: "Export Excel report",
        defaultPath: path.join(app.getPath("documents"), `lottery-sales-profit-${date}.xlsx`),
        filters: [{ name: "Excel workbook", extensions: ["xlsx"] }],
      });
      if (result.canceled || !result.filePath) return null;
      const buffer = await workbook.xlsx.writeBuffer();
      fs.writeFileSync(result.filePath, Buffer.from(buffer));
      return result.filePath;
    });
    ipcMain.handle("data:export", async (_event, contents: unknown) => {
      if (typeof contents !== "string" || contents.length > 10_000_000) throw new Error("Invalid export.");
      const result = await showSaveDialog({
        title: "Export portable data",
        defaultPath: path.join(app.getPath("documents"), `lottery-agent-data-${localDateStamp()}.json`),
        filters: [{ name: "Lottery Agent data", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePath) return null;
      fs.writeFileSync(result.filePath, contents, "utf8");
      return result.filePath;
    });
    ipcMain.handle("data:open", async () => {
      const result = await dialog.showOpenDialog({
        title: "Open portable data",
        properties: ["openFile"],
        filters: [{ name: "Lottery Agent data", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePaths[0]) return null;
      const file = result.filePaths[0];
      if (fs.statSync(file).size > 10_000_000) throw new Error("Data file is too large.");
      return fs.readFileSync(file, "utf8");
    });
    ipcMain.handle("data:import", (_event, payload: unknown) => {
      if (typeof payload !== "string" || payload.length > 10_000_000) throw new Error("Invalid import.");
      const parsed: unknown = JSON.parse(payload);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid import.");
      const backupDirectory = path.join(app.getPath("userData"), "backups");
      fs.mkdirSync(backupDirectory, { recursive: true });
      if (fs.existsSync(databasePath)) {
        fs.copyFileSync(databasePath, path.join(backupDirectory, `before-import-${Date.now()}.sqlite`));
      }
      return saveState(payload);
    });
    ipcMain.handle("external:open", async (_event, address: unknown) => {
      if (typeof address !== "string") throw new Error("External link is invalid.");
      const url = new URL(address);
      const validWhatsApp =
        url.protocol === "https:" &&
        url.hostname === "wa.me" &&
        /^\/\d{8,15}$/.test(url.pathname);
      const validSms = url.protocol === "sms:" && /^\+?\d{8,15}$/.test(url.pathname);
      if (!validWhatsApp && !validSms) {
        throw new Error("Only WhatsApp reminder and SMS links can be opened.");
      }
      await shell.openExternal(url.toString());
    });
    ipcMain.handle("database:backup", async () => {
      const result = await showSaveDialog({
        title: "Save a database backup",
        defaultPath: path.join(app.getPath("documents"), `lottery-agent-backup-${localDateStamp()}.sqlite`),
        filters: [{ name: "SQLite database", extensions: ["sqlite"] }],
      });
      if (result.canceled || !result.filePath) return null;
      if (path.resolve(result.filePath).toLowerCase() === path.resolve(databasePath).toLowerCase()) {
        throw new Error("Choose a different location from the active database.");
      }
      fs.copyFileSync(databasePath, result.filePath);
      return result.filePath;
    });
    createWindow();
  } catch (error) {
    dialog.showErrorBox(
      "Lottery Agent Desk could not start",
      error instanceof Error ? error.message : "An unexpected database error occurred.",
    );
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (database && databasePath) {
    try {
      persistDatabase();
      database.close();
    } catch (error) {
      console.error("Could not persist the local database on quit.", error);
    }
  }
});
