const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('maxworksDesktop', { onOpen: f => { ipcRenderer.removeAllListeners('open'); ipcRenderer.on('open', (_, d) => f(d)); ipcRenderer.send('ready'); } });
