// main.js
const {
  app, BrowserWindow, ipcMain, dialog,
  Notification, Menu, Tray, nativeImage, globalShortcut
} = require('electron');
const path = require('path');
const fs = require('fs').promises;

let mainWindow;
let tray = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    title: 'Lab 8.3 - Native APIs',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile('index.html');
  mainWindow.webContents.openDevTools({ mode: 'detach' });

  // ซ่อนไป tray เมื่อกด X (ไม่ออกจากโปรแกรม)
  mainWindow.on('close', (e) => {
    if (!app.isQuiting) {
      e.preventDefault();
      mainWindow.hide();
      new Notification({ title: 'Agent Wallboard',
        body: 'แอปยังทำงานใน System Tray' }).show();
    }
  });

  // สร้าง Tray + เมนู + ช็อตคัท
  createTray();
  setupMenus();
  registerShortcuts();
}

// ========== File System APIs ==========
ipcMain.handle('open-file', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [
        { name: 'Text/CSV/JSON', extensions: ['txt', 'csv', 'json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths[0]) return { success: false, cancelled: true };
    const filePath = result.filePaths[0];
    const content = await fs.readFile(filePath, 'utf8');
    return { success: true, fileName: path.basename(filePath), filePath, content, size: content.length };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('save-file', async (e, { content, fileName = 'export.txt' }) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      defaultPath: path.join(__dirname, 'exports', fileName),
      filters: [
        { name: 'Text', extensions: ['txt'] },
        { name: 'CSV', extensions: ['csv'] },
        { name: 'JSON', extensions: ['json'] }
      ]
    });
    if (result.canceled || !result.filePath) return { success: false, cancelled: true };
    await fs.writeFile(result.filePath, content, 'utf8');
    return { success: true, fileName: path.basename(result.filePath), filePath: result.filePath };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// ========== Notifications ==========
ipcMain.handle('show-notification', (event, { title, body, urgent = false }) => {
  try {
    const icon = safeIcon('notification.png');
    const n = new Notification({
      title, body, icon, urgency: urgent ? 'critical' : 'normal', timeoutType: urgent ? 'never' : 'default'
    });
    n.on('click', () => { mainWindow.show(); mainWindow.focus(); });
    n.show();
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('notify-agent-event', (event, { agentName, eventType, details }) => {
  const map = {
    login: `🟢 ${agentName} เข้าสู่ระบบแล้ว`,
    logout: `🔴 ${agentName} ออกจากระบบแล้ว`,
    status_change: `🔄 ${agentName} เปลี่ยนสถานะเป็น ${details?.newStatus}`,
    call_received: `📞 ${agentName} รับสายใหม่`,
    call_ended: `📞 ${agentName} จบการโทร (${details?.duration}s)`
  };
  new Notification({
    title: 'Agent Wallboard Update',
    body: map[eventType] || `📊 ${agentName}: ${eventType}`,
    icon: safeIcon('notification.png')
  }).show();
  return { success: true };
});

// ========== Tray ==========
function createTray() {
  let trayIcon = safeIcon('icon.png');
  if (process.platform === 'darwin') {
    trayIcon = trayIcon.resize({ width: 16, height: 16 });
    trayIcon.setTemplateImage(true);
  }
  tray = new Tray(trayIcon);
  const contextMenu = Menu.buildFromTemplate([
    { label: '📊 แสดงหน้าหลัก', click: () => { mainWindow.show(); mainWindow.focus(); } },
    { type: 'separator' },
    {
      label: '🔄 เปลี่ยนสถานะ',
      submenu: [
        { label: '🟢 Available', click: () => changeAgentStatusFromTray('Available') },
        { label: '🔴 Busy',      click: () => changeAgentStatusFromTray('Busy') },
        { label: '🟡 Break',     click: () => changeAgentStatusFromTray('Break') }
      ]
    },
    { type: 'separator' },
    { label: '❌ ออกจากโปรแกรม', click: () => { app.isQuiting = true; app.quit(); } }
  ]);
  tray.setToolTip('Agent Wallboard');
  tray.setContextMenu(contextMenu);
  tray.on('click', () => (mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show()));
}

function changeAgentStatusFromTray(status) {
  mainWindow.webContents.send('status-changed-from-tray', {
    newStatus: status, timestamp: new Date().toISOString()
  });
  new Notification({ title: 'สถานะเปลี่ยนแล้ว', body: `เปลี่ยนเป็น ${status}`,
    icon: safeIcon('notification.png') }).show();
}

// ========== Menu & Shortcuts ==========
function setupMenus() {
  const template = [
    ...(process.platform === 'darwin' ? [{
      label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }]
    }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open…', accelerator: 'Ctrl+O', click: () => mainWindow.webContents.send('menu-open') },
        { label: 'Save…', accelerator: 'Ctrl+S', click: () => mainWindow.webContents.send('menu-save') },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'toggleDevTools' },
        { type: 'separator' },
        {
          label: 'Always On Top', type: 'checkbox',
          click: (item) => mainWindow.setAlwaysOnTop(item.checked)
        },
        { label: 'Minimize', accelerator: 'Ctrl+M', click: () => mainWindow.minimize() },
        { label: 'Toggle Fullscreen', accelerator: 'F11',
          click: () => mainWindow.setFullScreen(!mainWindow.isFullScreen()) }
      ]
    },
    {
      label: 'Status (Hotkeys)',
      submenu: [
        { label: 'Set Available (Ctrl+1)', accelerator: 'Ctrl+1', click: () => changeAgentStatusFromTray('Available') },
        { label: 'Set Busy (Ctrl+2)', accelerator: 'Ctrl+2', click: () => changeAgentStatusFromTray('Busy') },
        { label: 'Set Break (Ctrl+3)', accelerator: 'Ctrl+3', click: () => changeAgentStatusFromTray('Break') }
      ]
    }
  ];
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function registerShortcuts() {
  globalShortcut.register('Ctrl+1', () => changeAgentStatusFromTray('Available'));
  globalShortcut.register('Ctrl+2', () => changeAgentStatusFromTray('Busy'));
  globalShortcut.register('Ctrl+3', () => changeAgentStatusFromTray('Break'));
}

function safeIcon(name) {
  try {
    const p = path.join(__dirname, 'assets', name);
    const img = nativeImage.createFromPath(p);
    return img.isEmpty() ? nativeImage.createEmpty() : img;
  } catch { return nativeImage.createEmpty(); }
}

// ===== App lifecycle =====
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { /* ไม่ quit เพื่ออยู่ใน tray */ });
app.on('before-quit', () => { app.isQuiting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); });
