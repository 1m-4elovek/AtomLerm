// Прокидываем безопасный API-мост в рендерер
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atomlerm', {checkUpdate:()=>ipcRenderer.invoke('updater:check'),downloadUpdate:(u)=>ipcRenderer.send('updater:download',u),onUpdateProgress:(cb)=>ipcRenderer.on('updater:progress',(_,d)=>cb(d)),onUpdateError:(cb)=>ipcRenderer.on('updater:error',(_,e)=>cb(e)),onUpdateDone:(cb)=>ipcRenderer.on('updater:done',(_,i)=>cb(i)),
  state: function () { return ipcRenderer.invoke('app:state'); },
  login: function (payload) { return ipcRenderer.invoke('auth:login', payload); },
  register: function (payload) { return ipcRenderer.invoke('auth:register', payload); },
  logout: function () { return ipcRenderer.invoke('auth:logout'); },
  finishOnboarding: function () { return ipcRenderer.invoke('onboarding:finish'); },
  goOnboarding: function () { ipcRenderer.send('nav:to-onboarding'); },
  goMain: function () { ipcRenderer.send('nav:to-main'); },
  goAuth: function () { ipcRenderer.send('nav:to-auth'); },
  quit: function () { ipcRenderer.send('app:quit'); }
});
