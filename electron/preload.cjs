const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopPet", {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  startDrag: () => ipcRenderer.invoke("window:drag-start"),
  endDrag: () => ipcRenderer.invoke("window:drag-end"),
  setWindowSize: (size) => ipcRenderer.invoke("window:set-size", size),
  setIgnoreMouse: (ignore) =>
    ipcRenderer.invoke("window:set-ignore-mouse", Boolean(ignore)),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
  showWindow: () => ipcRenderer.invoke("window:show"),
  showContextMenu: () => ipcRenderer.invoke("menu:context"),
  setBusy: (busy) => ipcRenderer.invoke("pet:set-busy", Boolean(busy)),
  openDataFolder: () => ipcRenderer.invoke("app:open-data-folder"),
  quit: () => ipcRenderer.invoke("app:quit"),
  onSettingsUpdated: (callback) => {
    const listener = (_event, settings) => callback(settings);
    ipcRenderer.on("settings:updated", listener);
    return () => ipcRenderer.removeListener("settings:updated", listener);
  },
  onCommand: (callback) => {
    const listener = (_event, command) => callback(command);
    ipcRenderer.on("pet:command", listener);
    return () => ipcRenderer.removeListener("pet:command", listener);
  },
  onAmbientWalk: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("pet:ambient-walk", listener);
    return () => ipcRenderer.removeListener("pet:ambient-walk", listener);
  },
});
