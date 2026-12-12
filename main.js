const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

require('./server.js');

const RENDERER = path.join(__dirname, 'renderer');
const DATA_DIR = path.join(app.getPath('userData'), 'atomlerm');
const USERS_FILE = path.join(DATA_DIR, 'users.enc');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

let authWin = null;
let onboardingWin = null;
let mainWin = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readUsers() {
  ensureDir();
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    const raw = fs.readFileSync(USERS_FILE);
    if (safeStorage.isEncryptionAvailable()) {
      return JSON.parse(safeStorage.decryptString(raw));
    }
    return JSON.parse(raw.toString('utf8'));
  } catch (e) {
    console.error('[Auth] Error reading users:', e.message);
    return [];
  }
}

function writeUsers(users) {
  ensureDir();
  const payload = JSON.stringify(users);
  const data = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(payload)
    : payload;
  const tmp = USERS_FILE + '.tmp';
  fs.writeFileSync(tmp, data, { mode: 0o600 });
  fs.renameSync(tmp, USERS_FILE);
}

function readSettings() {
  try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); }
  catch (e) { return {}; }
}

function writeSettings(s) {
  ensureDir();
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2), 'utf8');
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 32).toString('hex');
}

ipcMain.handle('app:bootstrap', function () {
  const users = readUsers();
  const settings = readSettings();
  return {
    hasUsers: users.length > 0,
    onboarded: Boolean(settings.onboarded),
    user: settings.currentUser || null
  };
});

ipcMain.handle('auth:register', async function (event, payload) {
  const name = String(payload.name || '').trim();
  const login = String(payload.login || '').trim().toLowerCase();
  const password = String(payload.password || '');

  if (!name || name.length < 2) return { ok: false, error: 'Введите имя (минимум 2 символа).' };
  if (!/^[a-z0-9_.-]{3,32}$/.test(login)) return { ok: false, error: 'Логин: 3–32 символа, латиница/цифры/._-' };
  if (password.length < 6) return { ok: false, error: 'Пароль должен быть не короче 6 символов.' };

  const users = readUsers();
  if (users.some(function (u) { return u.login === login; })) {
    return { ok: false, error: 'Такой логин уже занят.' };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  users.push({ id: crypto.randomBytes(8).toString('hex'), name: name, login: login, salt: salt, hash: hashPassword(password, salt) });
  writeUsers(users);

  const user = { name: name, login: login };
  const settings = readSettings();
  settings.currentUser = user;
  writeSettings(settings);

  const clientId = String(payload.clientId || '').trim();
  const clientSecret = String(payload.clientSecret || '').trim();
  if (clientId && clientSecret) {
    try {
      await fetch('http://127.0.0.1:3000/api/da-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: clientId, clientSecret: clientSecret })
      });
    } catch (e) {
      console.error('[DA Config] Save error:', e.message);
    }
  }

  return { ok: true, user: user };
});

ipcMain.handle('auth:login', function (event, payload) {
  const login = String(payload.login || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const users = readUsers();
  const found = users.find(function (u) { return u.login === login; });
  if (!found) return { ok: false, error: 'Пользователь не найден.' };
  if (hashPassword(password, found.salt) !== found.hash) {
    return { ok: false, error: 'Неверный пароль.' };
  }
  const user = { name: found.name, login: found.login };
  const settings = readSettings();
  settings.currentUser = user;
  writeSettings(settings);
  return { ok: true, user: user };
});

ipcMain.handle('auth:logout', function () {
  const settings = readSettings();
  delete settings.currentUser;
  writeSettings(settings);
  return { ok: true };
});

ipcMain.handle('onboarding:finish', function () {
  const settings = readSettings();
  settings.onboarded = true;
  writeSettings(settings);
  return { ok: true };
});

ipcMain.on('app:quit', function () {
  app.quit();
});

function createAuthWindow() {
  authWin = new BrowserWindow({
    width: 460,
    height: 720,
    minWidth: 420,
    minHeight: 620,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#07080d',
    title: 'AtomLerm — Вход',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  authWin.loadFile(path.join(RENDERER, 'auth.html'));
  authWin.on('closed', function () { authWin = null; });
}

function createOnboardingWindow() {
  onboardingWin = new BrowserWindow({
    width: 860,
    height: 600,
    minWidth: 760,
    minHeight: 520,
    resizable: true,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#07080d',
    title: 'AtomLerm — Добро пожаловать',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  onboardingWin.loadFile(path.join(RENDERER, 'onboarding.html'));
  onboardingWin.on('closed', function () { onboardingWin = null; });
}

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1080,
    minHeight: 680,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#07080d',
    title: 'AtomLerm Desktop',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWin.loadFile(path.join(RENDERER, 'app.html'));
  mainWin.on('closed', function () { mainWin = null; });
}

ipcMain.on('nav:to-onboarding', function () {
  if (authWin) { authWin.close(); authWin = null; }
  createOnboardingWindow();
});

ipcMain.on('nav:to-main', function () {
  if (onboardingWin) { onboardingWin.close(); onboardingWin = null; }
  if (authWin) { authWin.close(); authWin = null; }
  createMainWindow();
});

ipcMain.on('nav:to-auth', function () {
  if (mainWin) { mainWin.close(); mainWin = null; }
  createAuthWindow();
});

const { spawn } = require('child_process');
function cmpVer(a,b){a=String(a).replace(/^v/i,'').split('.').map(Number);b=String(b).replace(/^v/i,'').split('.').map(Number);for(let i=0;i<Math.max(a.length,b.length);i++){if((a[i]||0)>(b[i]||0))return 1;if((a[i]||0)<(b[i]||0))return -1;}return 0;}
ipcMain.handle('updater:check',async function(){try{const r=await fetch('https://api.github.com/repos/Blinksi/atomlerm-desktop/releases/latest',{headers:{'User-Agent':'AtomLerm'}});if(!r.ok)return{available:false};const d=await r.json(),v=String(d.tag_name||'').replace(/^v/i,'');if(!v||cmpVer(v,app.getVersion())<=0)return{available:false};const a=(d.assets||[]).find(x=>x.name.toLowerCase().endsWith('.exe'));if(!a)return{available:false};return{available:true,version:v,notes:d.body||'Доступна новая версия.',downloadUrl:a.browser_download_url};}catch(e){return{available:false};}});
ipcMain.on('updater:download',async function(ev,url){try{const tmp=path.join(app.getPath('temp'),'AtomLerm_upd.exe');const r=await fetch(url,{headers:{'User-Agent':'AtomLerm'}});if(!r.ok||!r.body)throw new Error('HTTP '+r.status);const tot=Number(r.headers.get('content-length'))||0;let dl=0,lt=Date.now(),lb=0;const ws=fs.createWriteStream(tmp),rd=r.body.getReader();while(true){const{done,value}=await rd.read();if(done)break;ws.write(Buffer.from(value));dl+=value.length;const now=Date.now();if(now-lt>=250||dl===tot){const sp=((dl-lb)/((now-lt)/1000))||0;lt=now;lb=dl;ev.sender.send('updater:progress',{percent:tot>0?Math.min(100,Math.round(dl/tot*100)):0,downloaded:dl,total:tot,speed:sp});}}await new Promise(ok=>ws.end(ok));const cur=process.env.PORTABLE_EXECUTABLE_FILE||process.execPath;if(path.basename(cur).toLowerCase()==='electron.exe'){ev.sender.send('updater:done',{dev:true,path:tmp});return;}const bat=path.join(app.getPath('temp'),'upd_atom.bat');fs.writeFileSync(bat,'@echo off\r\ntimeout /t 2 /nobreak > nul\r\n:l\r\nmove /y "'+tmp+'" "'+cur+'" > nul 2>&1\r\nif errorlevel 1 (timeout /t 1 /nobreak > nul & goto l)\r\nstart "" "'+cur+'"\r\ndel "%~f0"','utf8');spawn('cmd.exe',['/c',bat],{detached:true,stdio:'ignore'}).unref();app.quit();}catch(e){ev.sender.send('updater:error',e.message);}});

app.setPath('userData', path.join(app.getPath('appData'), 'atomlerm-desktop'));
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', function () {
    const win = mainWin || authWin || onboardingWin;
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

app.whenReady().then(function () {
  ipcMain.handle('app:state', function () {
    const users = readUsers();
    const settings = readSettings();
    return {
      hasUsers: users.length > 0,
      onboarded: Boolean(settings.onboarded),
      user: settings.currentUser || null
    };
  });
  createAuthWindow();
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', function () {
  if (BrowserWindow.getAllWindows().length === 0) createAuthWindow();
});