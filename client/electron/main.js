const { app, BrowserWindow, Menu, dialog, ipcMain } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");

const isDev = !app.isPackaged;
const userData = app.getPath("userData");
const configFile = path.join(userData, "config.json");

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configFile, "utf8"));
  } catch {
    return {};
  }
}

function writeConfig(cfg) {
  fs.writeFileSync(configFile, JSON.stringify(cfg, null, 2));
}

function getServerUrl() {
  const cfg = readConfig();
  if (cfg.serverUrl) return cfg.serverUrl;
  if (process.env.SERVER_URL) return process.env.SERVER_URL;
  // Default production API
  return "https://alfa.jagannathconstructionnepal.com";
}

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const serverUrl = getServerUrl();

  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"), {
      query: { serverUrl },
    });
  }

  // Inject server URL into renderer
  mainWindow.webContents.on("did-finish-load", () => {
    mainWindow.webContents.executeJavaScript(
      `window.__SERVER_URL__ = ${JSON.stringify(serverUrl)};`
    ).catch(() => {});
  });
}

app.whenReady().then(() => {
  createWindow();

  // Menu
  const template = [
    {
      label: "File",
      submenu: [
        {
          label: "Open config file",
          click: () => {
            const { shell } = require("electron");
            shell.openPath(configFile);
          },
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
    {
      label: "Help",
      submenu: [
        {
          label: "Check for updates",
          click: () => autoUpdater.checkForUpdatesAndNotify(),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  // Auto-update (only in packaged app)
  if (!isDev) {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// IPC: get/set server url
ipcMain.on("get-server-url-sync", (event) => {
  event.returnValue = getServerUrl();
});
ipcMain.handle("get-server-url", () => getServerUrl());
ipcMain.handle("set-server-url", (_e, url) => {
  const cfg = readConfig();
  cfg.serverUrl = url;
  writeConfig(cfg);
  return true;
});