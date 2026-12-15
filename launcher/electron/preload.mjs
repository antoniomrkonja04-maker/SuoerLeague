// Preload bridge: exposes a typed IPC surface for the Unified Desktop Launcher.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('slLauncher', {
  bootstrap: () => ipcRenderer.invoke('launcher:bootstrap'),
  configGet: () => ipcRenderer.invoke('launcher:config:get'),
  configSet: (patch) => ipcRenderer.invoke('launcher:config:set', patch),
  pickExe: () => ipcRenderer.invoke('launcher:pick-exe'),
  versionCheck: () => ipcRenderer.invoke('launcher:version:check'),
  updateRun: () => ipcRenderer.invoke('launcher:update:run'),
  webappView: (opts) => ipcRenderer.invoke('launcher:webapp:view', opts),
  openWebapp: () => ipcRenderer.invoke('launcher:webapp:open'),
  openExternal: (url) => ipcRenderer.invoke('launcher:open-external', url),
  authMe: () => ipcRenderer.invoke('launcher:auth:me'),
  authLogin: (username, password) => ipcRenderer.invoke('launcher:auth:login', { username, password }),
  authRegister: (username, password) => ipcRenderer.invoke('launcher:auth:register', { username, password }),
  authLogout: () => ipcRenderer.invoke('launcher:auth:logout'),
  matchRequest: (method, pathname, body) => ipcRenderer.invoke('launcher:match:request', { method, pathname, body }),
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
