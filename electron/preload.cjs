const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    list: (filters) => ipcRenderer.invoke('entries:list', filters),
    running: () => ipcRenderer.invoke('entries:running'),
    start: () => ipcRenderer.invoke('entries:start'),
    stop: () => ipcRenderer.invoke('entries:stop'),
    update: (id, fields) => ipcRenderer.invoke('entries:update', id, fields),
    remove: (id) => ipcRenderer.invoke('entries:delete', id),
    projects: () => ipcRenderer.invoke('projects:list'),
    renameProject: (from, to) => ipcRenderer.invoke('projects:rename', from, to),
});
