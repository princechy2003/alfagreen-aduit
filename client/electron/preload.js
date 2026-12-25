const { contextBridge, ipcRenderer } = require("electron");

let serverUrl = "";
try {
  serverUrl = ipcRenderer.sendSync("get-server-url-sync");
} catch {
  serverUrl = "";
}

contextBridge.exposeInMainWorld("__SERVER_URL__", serverUrl);
contextBridge.exposeInMainWorld("electronAPI", {
  getServerUrl: () => ipcRenderer.invoke("get-server-url"),
  setServerUrl: (url) => ipcRenderer.invoke("set-server-url", url),
  isElectron: true,
});