const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  selectFile: (options) => ipcRenderer.invoke('select-file', options),

  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),

  saveFile: (data) => ipcRenderer.invoke('save-file', data),

  getAppPath: () => ipcRenderer.invoke('get-app-path'),

  platform: process.platform,

  isElectron: true,
});