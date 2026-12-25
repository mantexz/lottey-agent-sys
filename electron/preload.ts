import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("lotteryDesk", {
  loadState: () => ipcRenderer.invoke("state:load"),
  saveState: (payload: string) => ipcRenderer.invoke("state:save", payload),
  createBackup: () => ipcRenderer.invoke("database:backup"),
  exportData: (contents: string) => ipcRenderer.invoke("data:export", contents),
  openData: () => ipcRenderer.invoke("data:open"),
  importData: (payload: string) => ipcRenderer.invoke("data:import", payload),
  exportReportWorkbook: (payload: string, date: string, month: string) => ipcRenderer.invoke("report:excel", payload, date, month),
  openExternal: (url: string) => ipcRenderer.invoke("external:open", url),
});
