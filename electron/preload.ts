import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("lotteryDesk", {
  loadState: () => ipcRenderer.invoke("state:load"),
  saveState: (payload: string) => ipcRenderer.invoke("state:save", payload),
  createBackup: () => ipcRenderer.invoke("database:backup"),
  openExternal: (url: string) => ipcRenderer.invoke("external:open", url),
});
