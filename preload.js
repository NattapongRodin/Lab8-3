// preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nativeAPI', {
  // File
  openFile: () => ipcRenderer.invoke('open-file'),
  saveFile: (content, fileName) => ipcRenderer.invoke('save-file', { content, fileName }),

  // Notifications
  showNotification: (title, body, urgent=false) =>
    ipcRenderer.invoke('show-notification', { title, body, urgent }),
  notifyAgentEvent: (agentName, eventType, details={}) =>
    ipcRenderer.invoke('notify-agent-event', { agentName, eventType, details }),

  // Tray
  onStatusChangedFromTray: (cb) =>
    ipcRenderer.on('status-changed-from-tray', (_, data) => cb?.(data)),
  hideToTray: () => ipcRenderer.send('hide-to-tray'),
  showApp: () => ipcRenderer.send('show-app'),

  // Menu → Renderer actions
  onMenuOpen: (cb) => ipcRenderer.on('menu-open', cb),
  onMenuSave: (cb) => ipcRenderer.on('menu-save', cb)
});
