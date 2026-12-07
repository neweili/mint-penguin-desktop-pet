const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const WINDOW_WIDTH = 420;
const WINDOW_HEIGHT = 560;
const PROJECT_ROOT = path.join(__dirname, "..");
const APP_ICON = path.join(
  PROJECT_ROOT,
  "desktop-pet-assets",
  "exports",
  "system",
  "app-icon-256.png",
);
const TRAY_ICON = path.join(
  PROJECT_ROOT,
  "desktop-pet-assets",
  "exports",
  "system",
  "tray-icon-64.png",
);

let mainWindow = null;
let tray = null;
let dragState = null;
let dragTimer = null;
let wanderTimer = null;
let wanderAnimationTimer = null;
let positionSaveTimer = null;
let isQuitting = false;
let petBusy = false;

const DEFAULT_SETTINGS = {
  alwaysOnTop: true,
  wanderEnabled: true,
  soundEnabled: true,
  autoLaunch: false,
  remindersEnabled: true,
  petSize: 230,
  uiScale: 0.9,
};

let settings = { ...DEFAULT_SETTINGS };

if (process.env.MINT_PENGUIN_USER_DATA) {
  app.setPath("userData", process.env.MINT_PENGUIN_USER_DATA);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

app.setAppUserModelId("com.lkw.mintpenguin");
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");

function dataFile(name) {
  return path.join(app.getPath("userData"), name);
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporaryFile = `${file}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(value, null, 2), "utf8");
  fs.renameSync(temporaryFile, file);
}

function loadSettings() {
  const stored = readJson(dataFile("settings.json"), {});
  settings = normaliseSettings({ ...DEFAULT_SETTINGS, ...stored });
  return settings;
}

function persistSettings() {
  writeJson(dataFile("settings.json"), settings);
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function normaliseSettings(candidate) {
  const petSize = Number(candidate.petSize);
  const uiScale = Number(candidate.uiScale);
  return {
    ...candidate,
    petSize: Math.round(
      clamp(Number.isFinite(petSize) ? petSize : DEFAULT_SETTINGS.petSize, 120, 360) / 10,
    ) * 10,
    uiScale: Math.round(
      clamp(Number.isFinite(uiScale) ? uiScale : DEFAULT_SETTINGS.uiScale, 0.7, 1.15) * 20,
    ) / 20,
  };
}

function isPositionUsable(position) {
  if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return false;
  return screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    const overlapWidth =
      Math.min(position.x + WINDOW_WIDTH, area.x + area.width) -
      Math.max(position.x, area.x);
    const overlapHeight =
      Math.min(position.y + WINDOW_HEIGHT, area.y + area.height) -
      Math.max(position.y, area.y);
    return overlapWidth >= 100 && overlapHeight >= 100;
  });
}

function defaultPosition() {
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: area.x + area.width - WINDOW_WIDTH - 24,
    y: area.y + area.height - WINDOW_HEIGHT - 10,
  };
}

function getInitialPosition() {
  const saved = readJson(dataFile("window-state.json"), null);
  return isPositionUsable(saved) ? saved : defaultPosition();
}

function saveWindowPosition() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const [x, y] = mainWindow.getPosition();
  writeJson(dataFile("window-state.json"), { x, y });
}

function schedulePositionSave() {
  clearTimeout(positionSaveTimer);
  positionSaveTimer = setTimeout(saveWindowPosition, 450);
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.showInactive();
  mainWindow.setSkipTaskbar(true);
}

function hideWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.hide();
}

function toggleWindow() {
  if (mainWindow?.isVisible()) hideWindow();
  else showWindow();
}

function sendToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.webContents.isLoadingMainFrame()) {
    mainWindow.webContents.once("did-finish-load", () => {
      mainWindow?.webContents.send(channel, payload);
    });
    return;
  }
  mainWindow.webContents.send(channel, payload);
}

function applyAlwaysOnTop() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setAlwaysOnTop(settings.alwaysOnTop, "floating");
}

function applyLoginItemSetting() {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({
    openAtLogin: settings.autoLaunch,
    path: app.getPath("exe"),
  });
}

function updateSettings(patch = {}) {
  const next = normaliseSettings({ ...settings, ...patch });
  const changedKeys = Object.keys(next).filter((key) => next[key] !== settings[key]);
  settings = next;
  persistSettings();
  if (changedKeys.includes("alwaysOnTop")) applyAlwaysOnTop();
  if (changedKeys.includes("autoLaunch")) applyLoginItemSetting();
  if (changedKeys.includes("wanderEnabled")) restartWandering();
  rebuildTrayMenu();
  sendToRenderer("settings:updated", settings);
  return settings;
}

function action(label, command) {
  return {
    label,
    click: () => {
      showWindow();
      sendToRenderer("pet:command", command);
    },
  };
}

function rebuildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: mainWindow?.isVisible() ? "隐藏小团" : "显示小团",
        click: toggleWindow,
      },
      action("查看状态", "open-panel"),
      action("摸摸小团", "pet"),
      action("喂点东西", "feed"),
      { type: "separator" },
      {
        label: "始终置顶",
        type: "checkbox",
        checked: settings.alwaysOnTop,
        click: (menuItem) => updateSettings({ alwaysOnTop: menuItem.checked }),
      },
      {
        label: "自由走动",
        type: "checkbox",
        checked: settings.wanderEnabled,
        click: (menuItem) => updateSettings({ wanderEnabled: menuItem.checked }),
      },
      {
        label: "互动音效",
        type: "checkbox",
        checked: settings.soundEnabled,
        click: (menuItem) => updateSettings({ soundEnabled: menuItem.checked }),
      },
      {
        label: "开机启动",
        type: "checkbox",
        checked: settings.autoLaunch,
        click: (menuItem) => updateSettings({ autoLaunch: menuItem.checked }),
      },
      { type: "separator" },
      {
        label: "打开数据目录",
        click: () => shell.openPath(app.getPath("userData")),
      },
      {
        label: "退出",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function createTray() {
  let trayImage = nativeImage.createFromPath(TRAY_ICON);
  if (trayImage.isEmpty()) {
    trayImage = nativeImage.createFromPath(APP_ICON);
  }
  tray = new Tray(trayImage.resize({ width: 20, height: 20 }));
  tray.setToolTip("薄荷围巾企鹅 · 小团");
  tray.on("click", toggleWindow);
  tray.on("double-click", showWindow);
  rebuildTrayMenu();
}

function createWindow() {
  const position = getInitialPosition();
  mainWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    x: position.x,
    y: position.y,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: settings.alwaysOnTop,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: false,
    title: "小团",
    icon: APP_ICON,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAlwaysOnTop(settings.alwaysOnTop, "floating");
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.loadFile(path.join(PROJECT_ROOT, "src", "index.html"));

  mainWindow.once("ready-to-show", () => {
    showWindow();
    sendToRenderer("settings:updated", settings);
  });

  mainWindow.on("move", schedulePositionSave);
  mainWindow.on("show", () => {
    mainWindow?.setIgnoreMouseEvents(true, { forward: true });
    rebuildTrayMenu();
  });
  mainWindow.on("hide", rebuildTrayMenu);
  mainWindow.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    hideWindow();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event) => event.preventDefault());
}

function stopDragging() {
  if (dragTimer) {
    clearInterval(dragTimer);
    dragTimer = null;
  }
  const result = { moved: Boolean(dragState?.moved) };
  dragState = null;
  schedulePositionSave();
  return result;
}

function startDragging() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  cancelWanderAnimation();
  const [windowX, windowY] = mainWindow.getPosition();
  const cursor = screen.getCursorScreenPoint();
  dragState = {
    windowX,
    windowY,
    cursorX: cursor.x,
    cursorY: cursor.y,
    moved: false,
  };

  clearInterval(dragTimer);
  dragTimer = setInterval(() => {
    if (!dragState || !mainWindow || mainWindow.isDestroyed()) return;
    const point = screen.getCursorScreenPoint();
    const deltaX = point.x - dragState.cursorX;
    const deltaY = point.y - dragState.cursorY;
    if (Math.abs(deltaX) + Math.abs(deltaY) > 5) dragState.moved = true;
    const area = screen.getDisplayNearestPoint(point).workArea;
    const nextX = clamp(
      dragState.windowX + deltaX,
      area.x - WINDOW_WIDTH + 100,
      area.x + area.width - 100,
    );
    const nextY = clamp(
      dragState.windowY + deltaY,
      area.y,
      area.y + area.height - 110,
    );
    mainWindow.setPosition(Math.round(nextX), Math.round(nextY), false);
  }, 16);
}

function cancelWanderAnimation() {
  if (wanderAnimationTimer) {
    clearInterval(wanderAnimationTimer);
    wanderAnimationTimer = null;
  }
}

function animateWindowTo(targetX, targetY) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  cancelWanderAnimation();
  const [startX, startY] = mainWindow.getPosition();
  const stepCount = 26;
  let step = 0;
  wanderAnimationTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || dragState) {
      cancelWanderAnimation();
      return;
    }
    step += 1;
    const progress = Math.min(1, step / stepCount);
    const eased = 1 - Math.pow(1 - progress, 3);
    mainWindow.setPosition(
      Math.round(startX + (targetX - startX) * eased),
      Math.round(startY + (targetY - startY) * eased),
      false,
    );
    if (progress >= 1) cancelWanderAnimation();
  }, 28);
}

function wanderOnce() {
  if (
    !settings.wanderEnabled ||
    !mainWindow?.isVisible() ||
    dragState ||
    petBusy
  ) {
    return;
  }

  const bounds = mainWindow.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const direction = Math.random() < 0.5 ? -1 : 1;
  const distance = 36 + Math.round(Math.random() * 64);
  let targetX = bounds.x + direction * distance;
  if (targetX < area.x + 20) targetX = bounds.x + distance;
  if (targetX + bounds.width > area.x + area.width - 20) {
    targetX = bounds.x - distance;
  }
  targetX = clamp(targetX, area.x - 40, area.x + area.width - bounds.width + 40);
  const targetY = clamp(
    bounds.y + Math.round((Math.random() - 0.5) * 20),
    area.y,
    area.y + area.height - bounds.height,
  );
  sendToRenderer("pet:ambient-walk", {
    direction: targetX < bounds.x ? "left" : "right",
    duration: 1050,
  });
  animateWindowTo(targetX, targetY);
}

function scheduleWander() {
  clearTimeout(wanderTimer);
  wanderTimer = null;
  if (!settings.wanderEnabled) return;
  wanderTimer = setTimeout(() => {
    wanderOnce();
    scheduleWander();
  }, 14000 + Math.round(Math.random() * 12000));
}

function restartWandering() {
  clearTimeout(wanderTimer);
  cancelWanderAnimation();
  scheduleWander();
}

function showContextMenu() {
  if (!mainWindow) return;
  Menu.buildFromTemplate([
    action("查看状态", "open-panel"),
    action("摸摸小团", "pet"),
    action("喂点东西", "feed"),
    action("让小团休息", "sleep"),
    { type: "separator" },
    {
      label: "隐藏小团",
      click: hideWindow,
    },
    {
      label: "退出",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]).popup({ window: mainWindow });
}

function registerIpc() {
  ipcMain.handle("settings:get", () => settings);
  ipcMain.handle("settings:update", (_event, patch) => updateSettings(patch));
  ipcMain.handle("window:drag-start", () => {
    startDragging();
    return true;
  });
  ipcMain.handle("window:drag-end", () => stopDragging());
  ipcMain.handle("window:set-size", (_event, requested) => {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    const width = Math.round(clamp(Number(requested?.width) || WINDOW_WIDTH, 300, 520));
    const height = Math.round(clamp(Number(requested?.height) || WINDOW_HEIGHT, 360, 760));
    const current = mainWindow.getBounds();
    if (current.width === width && current.height === height) return current;
    const display = screen.getDisplayMatching(current).workArea;
    const x = clamp(
      current.x + Math.round((current.width - width) / 2),
      display.x - 40,
      display.x + display.width - width + 40,
    );
    const y = clamp(
      current.y + current.height - height,
      display.y,
      display.y + display.height - height,
    );
    const next = {
      x: Math.round(x),
      y: Math.round(y),
      width,
      height,
    };
    mainWindow.setBounds(next, true);
    schedulePositionSave();
    return mainWindow.getBounds();
  });
  ipcMain.handle("window:set-ignore-mouse", (_event, ignore) => {
    if (!mainWindow || dragState) return;
    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });
  ipcMain.handle("window:hide", () => hideWindow());
  ipcMain.handle("window:show", () => showWindow());
  ipcMain.handle("menu:context", () => showContextMenu());
  ipcMain.handle("pet:set-busy", (_event, busy) => {
    petBusy = Boolean(busy);
  });
  ipcMain.handle("app:quit", () => {
    isQuitting = true;
    app.quit();
  });
  ipcMain.handle("app:open-data-folder", () => shell.openPath(app.getPath("userData")));
}

app.on("second-instance", () => {
  showWindow();
});

app.whenReady().then(() => {
  loadSettings();
  registerIpc();
  createWindow();
  createTray();
  applyLoginItemSetting();
  scheduleWander();

  app.on("activate", () => {
    if (!mainWindow) createWindow();
    showWindow();
  });
});

app.on("before-quit", () => {
  isQuitting = true;
  saveWindowPosition();
  clearTimeout(positionSaveTimer);
  clearTimeout(wanderTimer);
  clearInterval(dragTimer);
  cancelWanderAnimation();
});

app.on("window-all-closed", () => {
  // The tray keeps the companion available until the user explicitly quits.
});
