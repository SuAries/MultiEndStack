const { contextBridge, ipcRenderer } = require('electron');

// Expose one validated operation. The renderer never receives raw IPC or cookies.
contextBridge.exposeInMainWorld('multiendstackDesktop', Object.freeze({
  request: request => ipcRenderer.invoke('multiendstack:api', request),
  diagnostics: () => ipcRenderer.invoke('multiendstack:diagnostics'),
  logPack: input => ipcRenderer.invoke('multiendstack:log-pack', input || {}),
  draftsList: () => ipcRenderer.invoke('multiendstack:drafts:list'),
  draftsSave: input => ipcRenderer.invoke('multiendstack:drafts:save', input),
  draftsDelete: input => ipcRenderer.invoke('multiendstack:drafts:delete', input),
}));
