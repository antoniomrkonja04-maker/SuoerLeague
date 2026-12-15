// Preload bridge: exposes a minimal, typed IPC surface to the launcher renderer.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('slLauncher', {
  bootstrap: () => ipcRenderer.invoke('launcher:bootstrap'),
  configGet: () => ipcRenderer.invoke('launcher:config:get'),
  configSet: (patch) => ipcRenderer.invoke('launcher:config:set', patch),
  versionCheck: () => ipcRenderer.invoke('launcher:version:check'),
  updateRun: () => ipcRenderer.invoke('launcher:update:run'),
  openWebapp: () => ipcRenderer.invoke('launcher:webapp:open'),
  openExternal: (url) => ipcRenderer.invoke('launcher:open-external', url),
  onProgress: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('launcher:progress', listener);
    return () => ipcRenderer.removeListener('launcher:progress', listener);
  },
  onUpdateProgress: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('launcher:update-progress', listener);
    return () => ipcRenderer.removeListener('launcher:update-progress', listener);
  },
  onBootstrapDone: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('launcher:bootstrap-done', listener);
    return () => ipcRenderer.removeListener('launcher:bootstrap-done', listener);
  },
  onDeepLink: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('launcher:deep-link', listener);
    return () => ipcRenderer.removeListener('launcher:deep-link', listener);
  },
});