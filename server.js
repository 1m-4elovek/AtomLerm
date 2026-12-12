var CLIENT_ID = '';
var CLIENT_SECRET = '';
CLIENT_ID = '';
CLIENT_SECRET = '';
const express = require('express');
const fs = require('fs');

const app = express();
app.use(express.json());


const path = require('path');
const os = require('os');
const DATA_STORE_DIR = path.join(process.env.APPDATA || os.homedir(), 'atomlerm-desktop', 'atomlerm');
if (!fs.existsSync(DATA_STORE_DIR)) fs.mkdirSync(DATA_STORE_DIR, { recursive: true });
['donors.json', 'da_token.json', 'da_config.json', 'font_settings.json'].forEach(function(f) {
  const dst = path.join(DATA_STORE_DIR, f);
  if (fs.existsSync('./' + f) && !fs.existsSync(dst)) {
    try { fs.copyFileSync('./' + f, dst); } catch (e) {}
  }
});
const DB_FILE = path.join(DATA_STORE_DIR, 'donors.json');
const PID_FILE = path.join(DATA_STORE_DIR, 'server.pid');
const TOKEN_FILE = path.join(DATA_STORE_DIR, 'da_token.json');
const CONFIG_FILE = path.join(DATA_STORE_DIR, 'da_config.json');
const FONT_SETTINGS_FILE = path.join(DATA_STORE_DIR, 'font_settings.json');

app.get('/api/da-config', function (req, res) {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      return res.json({ ok: true, clientId: cfg.clientId || '', clientSecret: cfg.clientSecret || '' });
    }
  } catch (e) {}
  res.json({ ok: true, clientId: '', clientSecret: '' });
});

app.post('/api/da-config', function (req, res) {
  const clientId = String(req.body.clientId || '').trim();
  const clientSecret = String(req.body.clientSecret || '').trim();

  if (!clientId || !clientSecret) {
    return res.status(400).json({ ok: false, error: 'Укажите Client ID и Client Secret' });
  }

  const cfg = {
    clientId: clientId,
    clientSecret: clientSecret,
    redirectUri: 'http://127.0.0.1:3000/callback'
  };

  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
    // Если в server.js используются переменные или функция загрузки конфига — обнови их:
    CLIENT_ID = clientId; CLIENT_SECRET = clientSecret;
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.use(function(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});


const PORT = 3000;



// === НАСТРОЙКИ ДОНАТОВ ===
let minDonationAmount = 50;
const APP_SETTINGS_FILE = './app_settings.json';
const OVERLAY_SETTINGS_FILE = './overlay_settings.json';
let overlaySettings = { enabled: true, text: 'АУКЦИОН В ПРЯМОМ ЭФИРЕ', font: 'Russo One', size: 42, color: '#ffffff', weight: 800, align: 'center', background: 'transparent', shadow: true };
let panelSettings = { accent: '#8b5cf6', pageBg: '#0b0d12', sidebarBg: '#0d1017', cardBg: '#171c28', sidebarWidth: 240, radius: 16 };
try { if (fs.existsSync(APP_SETTINGS_FILE)) { const v = JSON.parse(fs.readFileSync(APP_SETTINGS_FILE, 'utf8')); if (Number.isFinite(v.minDonationAmount)) minDonationAmount = Math.max(1, Math.min(1000000, Math.floor(v.minDonationAmount))); if (v.panel && typeof v.panel === 'object') panelSettings = Object.assign(panelSettings, v.panel); } } catch (e) { console.log('[Настройки] Не удалось загрузить app_settings.json:', e.message); }
try { if (fs.existsSync(OVERLAY_SETTINGS_FILE)) overlaySettings = Object.assign(overlaySettings, JSON.parse(fs.readFileSync(OVERLAY_SETTINGS_FILE, 'utf8'))); } catch (e) { console.log('[Текст] Не удалось загрузить overlay_settings.json:', e.message); }
function saveAppSettings() { const tmp = APP_SETTINGS_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ minDonationAmount, panel: panelSettings }, null, 2), 'utf8'); fs.renameSync(tmp, APP_SETTINGS_FILE); }
function saveOverlaySettings() { const tmp = OVERLAY_SETTINGS_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(overlaySettings, null, 2), 'utf8'); fs.renameSync(tmp, OVERLAY_SETTINGS_FILE); }
CLIENT_ID = '23343';
CLIENT_SECRET = process.env.DA_CLIENT_SECRET || '';
try {
  if (fs.existsSync(CONFIG_FILE)) {
    const localConfig = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    if (typeof localConfig.clientSecret === 'string') CLIENT_SECRET = localConfig.clientSecret.trim();
  }
} catch (err) {
  console.log('[Настройки] Не удалось прочитать da_config.json:', err.message);
}
const REDIRECT_URI = 'http://127' + '.0.0' + '.1:3000/callback';
const DA_API = 'https://' + 'www.donationalerts' + '.com';
const GFONTS_BASE = 'https://' + 'fonts.googleapis' + '.com/css2?family=';

let donors = {};
let pendingDonors = {};
let processedIds = new Set();
let lastMegaDonor = { name: '', time: 0 };

// Настройки шрифтов списка
let fontSettings = {
  mainFont: 'Segoe UI',
  customCssUrl: '',
  customMainFamily: '',
  customSpecialFamily: '',
  specialFont: 'Lobster',
  specialColor: '#ffffff',
  applyToNick: true,
  applyToArrow: false,
  applyToAmount: false,
  onlyLetters: ''
};

if (fs.existsSync(FONT_SETTINGS_FILE)) {
  try {
    const savedFonts = JSON.parse(fs.readFileSync(FONT_SETTINGS_FILE, 'utf8'));
    if (savedFonts && typeof savedFonts === 'object') Object.assign(fontSettings, savedFonts);
  } catch (err) {
    console.log('[Шрифты] Не удалось прочитать сохранённые настройки:', err.message);
  }
}

// Восстанавливаем ВСЕ данные, а не только ID обработанных донатов.
try {
  if (fs.existsSync(DB_FILE)) {
    const saved = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (saved && typeof saved === 'object') {
      donors = saved.donors && typeof saved.donors === 'object' ? saved.donors : {};
      pendingDonors = saved.pendingDonors && typeof saved.pendingDonors === 'object' ? saved.pendingDonors : {};
      processedIds = new Set(Array.isArray(saved.processedIds) ? saved.processedIds.map(String) : []);
    }
  }
} catch (err) {
  console.error('[База] Не удалось загрузить donors.json:', err.message);
  console.error('[База] Исходный файл не перезаписан. Исправьте JSON или восстановите резервную копию.');
  process.exit(1);
}

function saveDB() {
  // Ограничиваем размер истории: старые ID уже не нужны для свежей ленты DA.
  if (processedIds.size > 5000) {
    processedIds = new Set(Array.from(processedIds).slice(-5000));
  }
  const data = { donors, pendingDonors, processedIds: Array.from(processedIds) };
  const tempFile = DB_FILE + '.tmp';
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempFile, DB_FILE);
}

function resetAuctionList() {
  donors = {};
  pendingDonors = {};
  lastMegaDonor = { name: '', time: 0 };
  timer.isFinished = false;
  timer.isStarted = false;
  saveDB();
}

// === НАСТРОЙКИ ТАЙМЕРА И ПРЕДУПРЕЖДЕНИЯ ПОД НИМ ===
let timer = {
  defaultSec: 600,
  remainingSec: 600,
  isRunning: false,
  isStarted: false,
  isFinished: false,
  autoAddEnabled: true,
  secPerRuble: 1,
  addSeconds: 60,
  onlyWhenLessThan: 120,
  minDonationForTimer: 10,
  lastAddedBadge: { text: '', time: 0 },
  warnSec: 60,
  warnText: 'ПОСЛЕДНИЙ ШАНС ПЕРЕБИТЬ!',
  warnColor: '#ff4d4d',
  warnFont: 'Russo One'
};

setInterval(function() {
  if (timer.isRunning && timer.remainingSec > 0) {
    timer.remainingSec -= 1;
    if (timer.remainingSec <= 0) {
      timer.remainingSec = 0;
      timer.isRunning = false;
      timer.isFinished = true;
      console.log('[Финал] Время вышло! Победитель получил корону.');
    }
  }
}, 1000);

function triggerTimerDonationBonus(amount) {
  if (!timer.autoAddEnabled) return;
  if (amount < timer.minDonationForTimer) return;

  let added = 0;
  if (timer.onlyWhenLessThan === 0) {
    added = Math.round(amount * timer.secPerRuble);
  } else {
    if (timer.remainingSec > timer.onlyWhenLessThan) return;
    added = timer.addSeconds;
  }

  if (added <= 0) return;
  timer.remainingSec += added;
  timer.isFinished = false;

  const badgeText = added >= 60
    ? '+' + Math.floor(added / 60) + ' мин' + (added % 60 > 0 ? ' ' + (added % 60) + ' с' : '')
    : '+' + added + ' сек.';

  timer.lastAddedBadge = { text: badgeText, time: Date.now() };
  console.log('[Таймер] Донат ' + amount + ' руб. -> добавлено ' + badgeText);
}

// === АВТОРИЗАЦИЯ И БЫСТРЫЙ СБРОС ===
app.get('/login', function(req, res) {
/* dynamic-da-reload */
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const fresh = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (fresh.clientId) CLIENT_ID = String(fresh.clientId).trim();
    if (fresh.clientSecret) CLIENT_SECRET = String(fresh.clientSecret).trim();
      if (typeof DA_CONFIG !== 'undefined') Object.assign(DA_CONFIG, fresh);
      if (typeof config !== 'undefined') Object.assign(config, fresh);
    }
  } catch (e) {}
  if (!CLIENT_SECRET && fs.existsSync(CONFIG_FILE)) {
    try {
      const c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (c.clientId) CLIENT_ID = String(c.clientId).trim();
      if (c.clientSecret) CLIENT_SECRET = String(c.clientSecret).trim();
    } catch (e) {}
  }
  if (!CLIENT_SECRET) return res.status(503).send('Не задан clientSecret. Заполните da_config.json по образцу da_config.example.json и перезапустите сервер.');
  const url = DA_API + '/oauth/authorize?client_id=' + CLIENT_ID + '&redirect_uri=' + encodeURIComponent(REDIRECT_URI) + '&response_type=code&scope=oauth-donation-index';
  res.redirect(url);
});

app.get('/callback', async function(req, res) {
/* dynamic-da-reload */
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const fresh = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (fresh.clientId) CLIENT_ID = String(fresh.clientId).trim();
    if (fresh.clientSecret) CLIENT_SECRET = String(fresh.clientSecret).trim();
      if (typeof DA_CONFIG !== 'undefined') Object.assign(DA_CONFIG, fresh);
      if (typeof config !== 'undefined') Object.assign(config, fresh);
    }
  } catch (e) {}

  const code = req.query.code;
  if (!code) return res.send('Ошибка: код авторизации не получен.');

  const response = await fetch(DA_API + '/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
      code: code
    })
  });

  const data = await response.json();
  if (data.access_token) {
    fs.writeFileSync(TOKEN_FILE, JSON.stringify(data, null, 2));
    res.send('Готово! Авторизация успешна, эту вкладку можно закрыть.');
  } else {
    res.send('Ошибка получения токена: ' + JSON.stringify(data));
  }
});

app.get('/reset', function(req, res) {
  resetAuctionList();
  console.log('[Сброс] Список донатеров очищен!');
  res.send('Список донатеров успешно очищен!');
});

// === ПРОВЕРКА ДОНАТОВ ИЗ DA ===
let isFirstRun = processedIds.size === 0;

async function checkDonations() {
  if (!fs.existsSync(TOKEN_FILE)) return;
  const tokenData = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));

  try {
    const res = await fetch(DA_API + '/api/v1/alerts/donations', {
      headers: { 'Authorization': 'Bearer ' + tokenData.access_token }
    });
    const json = await res.json();
    if (!json.data) return;

    if (isFirstRun) {
      json.data.forEach(function(d) { processedIds.add(String(d.id)); });
      isFirstRun = false;
      saveDB();
      console.log('[OK] Связь с DA установлена. Ожидаю новые донаты...');
      return;
    }

    const listRev = json.data.slice().reverse();
    for (let i = 0; i < listRev.length; i++) {
      const d = listRev[i];
      const donationId = String(d.id);
      if (processedIds.has(donationId)) continue;
      processedIds.add(donationId);

      const username = (d.username || 'Аноним').trim();
      const amount = parseFloat(d.amount_in_user_currency || d.amount);

      if (timer.onlyWhenLessThan === 0) {
        if (!timer.isFinished) {
          triggerTimerDonationBonus(amount);
          console.log('[Продление стрима] ' + username + ': +' + amount + ' руб.');
        }
        saveDB();
        continue;
      }

      if (timer.isFinished) {
        console.log('[Таймер завершён] Донат от ' + username + ' не добавлен в текущий список.');
        saveDB();
        continue;
      }

      if (!timer.isStarted) {
        console.log('[Ожидание старта] Ставка от ' + username + ' (' + amount + ' руб.) пропущена.');
        saveDB();
        continue;
      }

      const isSingleMega = amount >= (minDonationAmount * 2);

      if (donors[username] !== undefined) {
        donors[username] += amount;
        if (isSingleMega) lastMegaDonor = { name: username, time: Date.now() };
        triggerTimerDonationBonus(amount);
        console.log('[Добавлено] ' + username + ': +' + amount + ' руб. (Всего: ' + donors[username] + ' руб.)');
      } else {
        const accumulated = (pendingDonors[username] || 0) + amount;
        if (accumulated >= minDonationAmount) {
          donors[username] = accumulated;
          delete pendingDonors[username];
          if (isSingleMega) lastMegaDonor = { name: username, time: Date.now() };
          triggerTimerDonationBonus(accumulated);
          console.log('[Прошёл порог!] ' + username + ': +' + amount + ' руб. (Всего: ' + donors[username] + ' руб.)');
        } else {
          pendingDonors[username] = accumulated;
          console.log('[Накопление] ' + username + ': +' + amount + ' руб. (' + accumulated + '/' + minDonationAmount + ' руб.)');
        }
      }
      saveDB();
    }
  } catch (err) {
    console.log('[Ошибка сети]', err.message);
  }
}

setInterval(checkDonations, 3000);

// === НАСТРОЙКИ МИНИМАЛЬНОГО ДОНАТА, ТЕКСТА И ВНЕШНЕГО ВИДА ===
app.get('/api/app-settings', function(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ minDonationAmount: minDonationAmount, panel: panelSettings });
});
app.post('/api/app-settings', function(req, res) {
  const b = req.body || {};
  if (Number.isFinite(b.minDonationAmount)) minDonationAmount = Math.max(1, Math.min(1000000, Math.floor(b.minDonationAmount)));
  if (b.panel && typeof b.panel === 'object') {
    const p = b.panel;
    const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    if (hex(p.accent)) panelSettings.accent = p.accent;
    if (hex(p.pageBg)) panelSettings.pageBg = p.pageBg;
    if (hex(p.sidebarBg)) panelSettings.sidebarBg = p.sidebarBg;
    if (hex(p.cardBg)) panelSettings.cardBg = p.cardBg;
    if (Number.isFinite(p.sidebarWidth)) panelSettings.sidebarWidth = Math.max(180, Math.min(360, Math.round(p.sidebarWidth)));
    if (Number.isFinite(p.radius)) panelSettings.radius = Math.max(6, Math.min(28, Math.round(p.radius)));
  }
  saveAppSettings();
  res.json({ ok: true, minDonationAmount, panel: panelSettings });
});
app.get('/api/overlay', function(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.json(overlaySettings);
});
app.post('/api/overlay', function(req, res) {
  const b = req.body || {};
  if (typeof b.enabled === 'boolean') overlaySettings.enabled = b.enabled;
  if (typeof b.text === 'string') overlaySettings.text = b.text.slice(0, 1000);
  if (typeof b.font === 'string') overlaySettings.font = b.font.slice(0, 100);
  if (Number.isFinite(b.size)) overlaySettings.size = Math.max(10, Math.min(160, Math.round(b.size)));
  if (typeof b.color === 'string' && /^#[0-9a-f]{6}$/i.test(b.color)) overlaySettings.color = b.color;
  if (Number.isFinite(b.weight)) overlaySettings.weight = [400,500,600,700,800,900].includes(b.weight) ? b.weight : 800;
  if (['left','center','right'].includes(b.align)) overlaySettings.align = b.align;
  if (typeof b.background === 'string' && /^(transparent|#[0-9a-f]{6})$/i.test(b.background)) overlaySettings.background = b.background;
  if (typeof b.shadow === 'boolean') overlaySettings.shadow = b.shadow;
  saveOverlaySettings();
  res.json({ ok: true, settings: overlaySettings });
});
app.get('/text', function(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link id="overlayFontLink" rel="stylesheet" href=""><style>
  html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden}body{display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box}#overlay{width:100%;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.15;font-family:Arial,sans-serif;font-weight:800;text-align:center}
  </style></head><body><div id="overlay"></div><script>
  async function update(){try{const r=await fetch('/api/overlay?t='+Date.now());const s=await r.json();const el=document.getElementById('overlay');el.style.display=s.enabled?'block':'none';let t=s.text||'';const tr=await fetch('/api/timer?t='+Date.now()).then(x=>x.json());const dr=await fetch('/api/donors?t='+Date.now()).then(x=>x.json());const fmt=n=>{n=Math.max(0,n|0);return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};const top=(dr.list||[]).slice(0,3).map((x,i)=>(i+1)+'. '+x.name+' — '+x.sum+' ₽').join('  |  ');t=t.replace(/\\{timer\\}/g,fmt(tr.remainingSec)).replace(/\\{donors\\}/g,String((dr.list||[]).length)).replace(/\\{top\\}/g,top).replace(/\\{minimum\\}/g,String(tr.minDonationAmount||'—'));el.textContent=t;el.style.fontFamily='"'+(s.font||'Arial').replace(/["\\\\]/g,'')+'",Arial,sans-serif';el.style.fontSize=(s.size||42)+'px';el.style.color=s.color||'#fff';el.style.fontWeight=s.weight||800;el.style.textAlign=s.align||'center';el.style.background=s.background||'transparent';el.style.textShadow=s.shadow?'2px 3px 7px #000':'none';}catch(e){}}setInterval(update,700);update();
  </script></body></html>`);
});

// === API РЕДАКТИРОВАНИЯ СПИСКА И ШРИФТОВ ===
app.get('/api/fonts', function(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.json(fontSettings);
});

app.post('/api/fonts', function(req, res) {
  const b = req.body;
  if (typeof b.mainFont === 'string') fontSettings.mainFont = b.mainFont;
  if (typeof b.customCssUrl === 'string') {
    const value = b.customCssUrl.trim().slice(0, 2048);
    fontSettings.customCssUrl = (/^https?:\/\//i.test(value) || /^[a-z][a-z0-9 +_-]*$/i.test(value)) ? value : '';
  }
  if (typeof b.customMainFamily === 'string') fontSettings.customMainFamily = b.customMainFamily.trim();
  if (typeof b.customSpecialFamily === 'string') fontSettings.customSpecialFamily = b.customSpecialFamily.trim();
  if (typeof b.specialFont === 'string') fontSettings.specialFont = b.specialFont;
  if (typeof b.specialColor === 'string') fontSettings.specialColor = b.specialColor;
  if (typeof b.applyToNick === 'boolean') fontSettings.applyToNick = b.applyToNick;
  if (typeof b.applyToArrow === 'boolean') fontSettings.applyToArrow = b.applyToArrow;
  if (typeof b.applyToAmount === 'boolean') fontSettings.applyToAmount = b.applyToAmount;
  if (typeof b.onlyLetters === 'string') fontSettings.onlyLetters = b.onlyLetters;
  fs.writeFileSync(FONT_SETTINGS_FILE, JSON.stringify(fontSettings, null, 2), 'utf8');
  console.log('[Шрифты] Настройки обновлены и сохранены');
  res.json(fontSettings);
});

app.get('/api/admin/donors', function(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    donors: donors,
    pendingDonors: pendingDonors,
    minAmount: minDonationAmount
  });
});

app.post('/api/admin/donors', function(req, res) {
  const b = req.body;

  if (b.action === 'upsert') {
    const name = String(b.name || '').trim();
    const sum = parseFloat(b.sum);
    const type = b.type || 'active';
    if (name && !isNaN(sum)) {
      if (type === 'pending') {
        if (sum >= minDonationAmount) {
          donors[name] = sum;
          delete pendingDonors[name];
        } else if (sum <= 0) {
          delete pendingDonors[name];
        } else {
          pendingDonors[name] = sum;
        }
      } else {
        if (sum <= 0) {
          delete donors[name];
        } else {
          donors[name] = sum;
          delete pendingDonors[name];
        }
      }
      saveDB();
    }
  }

  if (b.action === 'rename') {
    const oldName = String(b.oldName || '').trim();
    const newName = String(b.newName || '').trim();
    const type = b.type || 'active';
    if (oldName && newName && oldName !== newName) {
      if (type === 'pending' && pendingDonors[oldName] !== undefined) {
        pendingDonors[newName] = (pendingDonors[newName] || 0) + pendingDonors[oldName];
        delete pendingDonors[oldName];
} else if (donors[oldName] !== undefined) {
donors[newName] = (donors[newName] || 0) + donors[oldName];
delete donors[oldName];
}
saveDB();
}
}
if (b.action === 'merge') {
const source = String(b.sourceName || '').trim();
const target = String(b.targetName || '').trim();
if (source && target && source !== target) {
let movedSum = 0;
if (donors[source] !== undefined) { movedSum += donors[source]; delete donors[source]; }
if (pendingDonors[source] !== undefined) { movedSum += pendingDonors[source]; delete pendingDonors[source]; }
if (movedSum > 0) {
if (donors[target] !== undefined) {
donors[target] += movedSum;
} else if (pendingDonors[target] !== undefined) {
const total = pendingDonors[target] + movedSum;
if (total >= minDonationAmount) {
donors[target] = total;
delete pendingDonors[target];
} else {
pendingDonors[target] = total;
}
} else {
donors[target] = movedSum;
}
}
saveDB();
}
}
if (b.action === 'delete') {
const name = String(b.name || '').trim();
delete donors[name];
delete pendingDonors[name];
saveDB();
}
res.json({ ok: true });
});
// === API И СТРАНИЦА СПИСКА ДОНАТЕРОВ ===
app.get('/api/donors', function(req, res) {
res.setHeader('Cache-Control', 'no-store');
const mainList = Object.keys(donors).map(function(name) { return { name: name, sum: donors[name], suffix: '', isLateNew: false }; }).sort(function(a, b) { return b.sum - a.sum; });
const showAuctionTitle = timer.isStarted && timer.onlyWhenLessThan > 0;
res.json({ list: mainList, mega: lastMegaDonor, isFinished: timer.isFinished, showTitle: showAuctionTitle, fonts: fontSettings });
});
const L = '\x3C';
const R = '\x3E';
app.get('/', function(req, res) {
res.setHeader('Content-Type', 'text/html; charset=utf-8');
const html = [
L + '!DOCTYPE html' + R,
L + 'html lang="ru"' + R,
L + 'head' + R,
L + 'meta charset="UTF-8"' + R,
L + 'link rel="preconnect" href="https://fonts.googleapis.com"' + R,
L + 'link rel="preconnect" href="https://fonts.gstatic.com" crossorigin' + R,
L + 'link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"' + R,
L + 'link id="customFontLink" rel="stylesheet" href=""' + R,
L + 'style' + R,
'body { margin: 0; padding: 18px 25px 15px 25px; font-family: "Segoe UI", Arial, sans-serif; font-size: 26px; font-weight: bold; color: #ffffff; background: transparent; overflow: hidden; }',
'#auctionHeader { display: none; font-size: 32px; font-weight: 900; color: #ffd700; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 34px; padding-left: 8px; text-shadow: 2px 2px 5px rgba(0,0,0,0.95), 0 0 14px rgba(255, 174, 0, 0.5); }',
'.row { position: relative; margin-bottom: 12px; text-shadow: 2px 2px 4px rgba(0,0,0,0.9); display: block; white-space: nowrap; padding: 2px 8px; transition: transform 0.3s, filter 0.3s; }',
'.amount { color: #ffd700; }',
'.special-char { display: inline-block; }',
'.row.winner { transform: scale(1.08); filter: drop-shadow(0 0 12px rgba(255, 215, 0, 0.85)); }',
'.crown { position: absolute; top: -34px; left: 12px; font-size: 32px; filter: drop-shadow(0 0 10px #ffd700); animation: crownFloat 1.6s ease-in-out infinite; pointer-events: none; }',
'@keyframes crownFloat { 0%, 100% { transform: translateY(0) rotate(-6deg) scale(1); } 50% { transform: translateY(-6px) rotate(4deg) scale(1.12); } }',
'.row.animate { animation: slideInGlow 0.7s cubic-bezier(0.22, 1, 0.36, 1) forwards; }',
'@keyframes slideInGlow { 0% { opacity: 0; transform: translateX(-70px) scale(0.95); filter: brightness(2.5) drop-shadow(0 0 18px #ffae00); } 50% { opacity: 1; transform: translateX(8px) scale(1.03); filter: brightness(1.8) drop-shadow(0 0 14px #ff7b00); } 100% { opacity: 1; transform: translateX(0) scale(1); filter: brightness(1) drop-shadow(0 0 0 transparent); } }',
'.row.mega-animate { animation: megaTextReveal 1.2s ease-out forwards; }',
'@keyframes megaTextReveal { 0% { opacity: 0; transform: translateX(-40px) scale(0.95); } 25% { opacity: 1; transform: translateX(0) scale(1.08); filter: brightness(3); } 100% { opacity: 1; transform: translateX(0) scale(1); filter: brightness(1); } }',
'.row-flash { position: absolute; inset: -14px -26px; border-radius: 30px; pointer-events: none; z-index: 10; background: radial-gradient(ellipse at center, rgba(255,255,255,1) 0%, rgba(255,240,150,0.98) 35%, rgba(255,166,0,0.85) 65%, rgba(255,102,0,0) 100%); box-shadow: 0 0 25px #ffffff, 0 0 45px #ffae00; animation: textCoverFlash 1.15s cubic-bezier(0.16, 1, 0.3, 1) forwards; }',
'@keyframes textCoverFlash { 0% { opacity: 0; transform: scaleX(0.2) scaleY(0.5); } 18% { opacity: 1; transform: scaleX(1.08) scaleY(1.25); } 45% { opacity: 1; transform: scaleX(1.05) scaleY(1.15); } 100% { opacity: 0; transform: scaleX(1.25) scaleY(0.8); } }',
'.spark { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: #fff5b8; box-shadow: 0 0 8px #ffae00, 0 0 14px #ff5500; pointer-events: none; z-index: 5; animation: sparkFly 0.8s ease-out forwards; }',
'.spark.mega { width: 9px; height: 9px; background: #ffffff; box-shadow: 0 0 12px #ffffff, 0 0 22px #ffae00, 0 0 32px #ff4500; }',
'@keyframes sparkFly { 0% { opacity: 1; transform: translate(0, 0) scale(1.2); } 100% { opacity: 0; transform: translate(var(--tx), var(--ty)) scale(0.1); } }',
L + '/style' + R,
L + '/head' + R,
L + 'body' + R,
L + 'div id="auctionHeader"' + R + 'Аукционеры' + L + '/div' + R,
L + 'div id="list"' + R + L + '/div' + R,
L + 'script' + R,
'var GF_URL = "' + GFONTS_BASE + '";',
'var prevSnapshot = "";',
'var prevData = {};',
'var prevFinished = false;',
'var lastTriggeredMegaTime = 0;',
'function applyOverlayFontSource(raw, family) {',
'  var link = document.getElementById("customFontLink");',
'  var style = document.getElementById("customFontFace");',
'  var isFile = (raw.indexOf("http://") === 0 || raw.indexOf("https://") === 0) && /(woff2?|ttf|otf)(?:[?#]|$)/i.test(raw);',
'  if (isFile) {',
'    if (link) link.removeAttribute("href");',
'    if (!style) { style = document.createElement("style"); style.id = "customFontFace"; document.head.appendChild(style); }',
'    var safeFamily = String(family || "CustomFont").replace(/["\\\\]/g, "");',
'    var safeUrl = raw.replace(/["]/g, "");',
'    style.textContent = "@font-face{font-family:\\"" + safeFamily + "\\";src:url(\\"" + safeUrl + "\\");font-display:swap}";',
'  } else {',
'    if (style) style.textContent = "";',
'    if (link) link.href = raw ? ((raw.indexOf("http://") === 0 || raw.indexOf("https://") === 0) ? raw : GF_URL + encodeURIComponent(raw).replace(/%20/g, "+") + "&display=swap") : "";',
'  }',
'}',
'function renderPart(container, text, isZoneActive, fCfg, defaultColor) {',
'  if (!isZoneActive) {',
'    container.appendChild(document.createTextNode(text));',
'    return;',
'  }',
'  var filterLetters = (fCfg.onlyLetters || "").replace(/\\s+/g, "");',
'  if (!filterLetters) {',
'    var spAll = document.createElement("span");',
'    spAll.style.fontFamily = fCfg.customSpecialFamily || fCfg.specialFont;',
'    if (fCfg.specialColor && fCfg.specialColor !== "#ffffff") spAll.style.color = fCfg.specialColor;',
'    else if (defaultColor) spAll.style.color = defaultColor;',
'    spAll.textContent = text;',
'    container.appendChild(spAll);',
'    return;',
'  }',
'  for (var i = 0; i ' + L + ' text.length; i++) {',
'    var ch = text.charAt(i);',
'    if (filterLetters.indexOf(ch) !== -1) {',
'      var sp = document.createElement("span");',
'      sp.className = "special-char";',
'      sp.style.fontFamily = fCfg.customSpecialFamily || fCfg.specialFont;',
'      if (fCfg.specialColor && fCfg.specialColor !== "#ffffff") sp.style.color = fCfg.specialColor;',
'      sp.textContent = ch;',
'      container.appendChild(sp);',
'    } else {',
'      container.appendChild(document.createTextNode(ch));',
'    }',
'  }',
'}',
'function spawnSparks(rowEl, isMega) {',
'  var count = isMega ? 45 : 18;',
'  for (var i = 0; i ' + L + ' count; i++) {',
'    var spark = document.createElement("div");',
'    spark.className = isMega ? "spark mega" : "spark";',
'    spark.style.left = (Math.random() * (isMega ? 160 : 60)) + "px";',
'    spark.style.top = (Math.random() * 26) + "px";',
'    var tx = (isMega ? 60 : 40) + Math.random() * (isMega ? 240 : 140);',
'    var ty = (Math.random() - 0.5) * (isMega ? 120 : 70);',
'    spark.style.setProperty("--tx", tx + "px");',
'    spark.style.setProperty("--ty", ty + "px");',
'    spark.style.animationDuration = ((isMega ? 0.65 : 0.45) + Math.random() * 0.5) + "s";',
'    rowEl.appendChild(spark);',
'    (function(el) { setTimeout(function() { el.remove(); }, 1200); })(spark);',
'  }',
'}',
'async function update() {',
'  try {',
'    var res = await fetch("/api/donors?t=" + Date.now());',
'    var payload = await res.json();',
'    var list = payload.list || [];',
'    var mega = payload.mega || {};',
'    var showTitle = Boolean(payload.showTitle);',
'    var fCfg = payload.fonts || { mainFont: "Segoe UI", customCssUrl: "", customMainFamily: "", customSpecialFamily: "", specialFont: "Lobster", specialColor: "#ffffff", applyToNick: true, applyToArrow: false, applyToAmount: false, onlyLetters: "" };',
'    var isFinished = Boolean(payload.isFinished);',
'    var snap = JSON.stringify({ list: list, isFinished: isFinished, showTitle: showTitle, fonts: fCfg });',
'    if (snap === prevSnapshot) return;',
'    var hdr = document.getElementById("auctionHeader");',
'    hdr.style.display = showTitle ? "block" : "none";',
'    var rawFont = (fCfg.customCssUrl || "").trim();',
'    applyOverlayFontSource(rawFont, fCfg.customMainFamily || fCfg.mainFont);',
'    document.body.style.fontFamily = fCfg.customMainFamily || ((rawFont && rawFont.indexOf("http://") !== 0 && rawFont.indexOf("https://") !== 0) ? rawFont : fCfg.mainFont);',
'    var listEl = document.getElementById("list");',
'    var isNewMega = mega.time && mega.time ' + R + ' lastTriggeredMegaTime;',
'    if (isNewMega) lastTriggeredMegaTime = mega.time;',
'    listEl.innerHTML = "";',
'    var currentMap = {};',
'    for (var j = 0; j ' + L + ' list.length; j++) {',
'      var item = list[j];',
'      currentMap[item.name] = item.sum + item.suffix;',
'      var row = document.createElement("div");',
'      row.className = "row";',
'      var nameWrap = document.createElement("span");',
'      renderPart(nameWrap, item.name, fCfg.applyToNick, fCfg, "#ffffff");',
'      var arrowWrap = document.createElement("span");',
'      renderPart(arrowWrap, " -" + String.fromCharCode(62) + " ", fCfg.applyToArrow, fCfg, "#ffffff");',
'      var amtSpan = document.createElement("span");',
'      amtSpan.className = "amount";',
'      renderPart(amtSpan, item.sum + " ₽", fCfg.applyToAmount, fCfg, "#ffd700");',
'      row.appendChild(nameWrap);',
'      row.appendChild(arrowWrap);',
'      row.appendChild(amtSpan);',
'      if (isFinished && j === 0 && !item.isLateNew) {',
'        row.classList.add("winner");',
'        var crown = document.createElement("div");',
'        crown.className = "crown";',
'        crown.textContent = "♛";',
'        row.appendChild(crown);',
'        if (!prevFinished) spawnSparks(row, true);',
'      }',
'      if (prevData[item.name] === undefined) {',
'        var isThisRowMega = isNewMega && mega.name === item.name;',
'        if (isThisRowMega) {',
'          row.classList.add("mega-animate");',
'          var flash = document.createElement("div");',
'          flash.className = "row-flash";',
'          row.appendChild(flash);',
'          (function(fl) { setTimeout(function() { fl.remove(); }, 1200); })(flash);',
'        } else {',
'          row.classList.add("animate");',
'        }',
'        spawnSparks(row, isThisRowMega);',
'      }',
'      listEl.appendChild(row);',
'    }',
'    prevSnapshot = snap;',
'    prevData = currentMap;',
'    prevFinished = isFinished;',
'  } catch (e) { console.error(e); }',
'}',
'setInterval(update, 1000); update();',
L + '/script' + R,
L + '/body' + R,
L + '/html' + R
].join('\n');
res.send(html);
});
// === API, ВИДЖЕТ И ПУЛЬТ УПРАВЛЕНИЯ АУКЦИОНОМ И ТАЙМЕРОМ ===
app.get('/api/timer', function(req, res) {
res.setHeader('Cache-Control', 'no-store');
res.json(Object.assign({}, timer, { donorsCount: Object.keys(donors).length, minDonationAmount: minDonationAmount }));
});
app.post('/api/timer', function(req, res) {
const b = req.body;
if (b.action === 'resetListOnly') resetAuctionList();
if (b.action === 'fullResetAuction') {
resetAuctionList();
timer.isRunning = false;
timer.remainingSec = timer.defaultSec;
}
if (b.action === 'startAuction') {
if (timer.remainingSec <= 0) timer.remainingSec = timer.defaultSec;
timer.isFinished = false;
timer.isStarted = true;
timer.isRunning = true;
}
if (typeof b.remainingSec === 'number') {
const val = Math.max(0, Math.floor(b.remainingSec));
timer.remainingSec = val;
timer.defaultSec = val > 0 ? val : timer.defaultSec;
if (val > 0) timer.isFinished = false;
}
if (typeof b.addDelta === 'number') {
timer.remainingSec = Math.max(0, timer.remainingSec + Math.floor(b.addDelta));
if (timer.remainingSec > 0) timer.isFinished = false;
}
if (typeof b.isRunning === 'boolean') {
if (b.isRunning && timer.remainingSec <= 0) timer.remainingSec = timer.defaultSec;
timer.isRunning = b.isRunning;
if (b.isRunning && timer.remainingSec > 0) {
timer.isFinished = false;
timer.isStarted = true;
}
}
if (typeof b.autoAddEnabled === 'boolean') timer.autoAddEnabled = b.autoAddEnabled;
if (typeof b.secPerRuble === 'number') timer.secPerRuble = Math.max(0.01, b.secPerRuble);
if (typeof b.addSeconds === 'number') timer.addSeconds = Math.max(1, Math.floor(b.addSeconds));
if (typeof b.onlyWhenLessThan === 'number') timer.onlyWhenLessThan = Math.max(0, Math.floor(b.onlyWhenLessThan));
if (typeof b.minDonationForTimer === 'number') timer.minDonationForTimer = Math.max(1, Math.floor(b.minDonationForTimer));
if (typeof b.warnSec === 'number') timer.warnSec = Math.max(0, Math.floor(b.warnSec));
if (typeof b.warnText === 'string') timer.warnText = b.warnText;
if (typeof b.warnColor === 'string') timer.warnColor = b.warnColor;
if (typeof b.warnFont === 'string') timer.warnFont = b.warnFont;
res.json(Object.assign({}, timer, { donorsCount: Object.keys(donors).length, minDonationAmount: minDonationAmount }));
});
app.get('/timer', function(req, res) {
res.setHeader('Content-Type', 'text/html; charset=utf-8');
const html = [
L + '!DOCTYPE html' + R,
L + 'html lang="ru"' + R,
L + 'head' + R,
L + 'meta charset="UTF-8"' + R,
L + 'link rel="preconnect" href="https://fonts.googleapis.com"' + R,
L + 'link rel="preconnect" href="https://fonts.gstatic.com" crossorigin' + R,
L + 'link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"' + R,
L + 'link id="warnFontLink" rel="stylesheet" href=""' + R,
L + 'style' + R,
'body { margin: 0; padding: 15px 25px; font-family: "Segoe UI", Arial, sans-serif; background: transparent; overflow: hidden; }',
'#timer-wrap { position: relative; display: inline-block; }',
'#clock { font-size: 56px; font-weight: 900; color: #ffffff; text-shadow: 3px 3px 6px rgba(0,0,0,0.95); letter-spacing: 2px; transition: color 0.3s; }',
'#clock.urgent { color: #ff4d4d; animation: pulseUrgent 1s infinite; }',
'@keyframes pulseUrgent { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.05); } }',
'#warnTextBox { display: none; margin-top: 6px; font-size: 24px; font-weight: 900; text-shadow: 2px 2px 5px rgba(0,0,0,0.95); animation: warnPulse 1.2s ease-in-out infinite; }',
'@keyframes warnPulse { 0%, 100% { opacity: 1; transform: translateY(0); } 50% { opacity: 0.78; transform: translateY(-2px); } }',
'.bonus-pop { position: absolute; left: 100%; margin-left: 15px; white-space: nowrap; top: 10px; font-size: 28px; font-weight: bold; color: #ffd700; text-shadow: 2px 2px 4px #000; animation: popUp 1.5s ease-out forwards; }',
'@keyframes popUp { 0% { opacity: 0; transform: translateY(15px) scale(0.8); } 20% { opacity: 1; transform: translateY(0) scale(1.1); } 100% { opacity: 0; transform: translateY(-25px) scale(1); } }',
L + '/style' + R,
L + '/head' + R,
L + 'body' + R,
L + 'div id="timer-wrap"' + R,
L + 'div id="clock"' + R + '10:00' + L + '/div' + R,
L + 'div id="warnTextBox"' + R + L + '/div' + R,
L + '/div' + R,
L + '/div' + R,
L + 'script' + R,
'var GF_URL = "' + GFONTS_BASE + '";',
'var lastBadgeTime = 0;',
'function formatTime(sec) {',
'  var h = Math.floor(sec / 3600);',
'  var m = Math.floor((sec % 3600) / 60);',
'  var s = sec % 60;',
'  var mm = String(m).padStart(2, "0");',
'  var ss = String(s).padStart(2, "0");',
'  return h ' + R + ' 0 ? (h + ":" + mm + ":" + ss) : (mm + ":" + ss);',
'}',
'async function tick() {',
'  try {',
'    var res = await fetch("/api/timer?t=" + Date.now());',
'    var data = await res.json();',
'    var clockEl = document.getElementById("clock");',
'    clockEl.textContent = formatTime(data.remainingSec);',
'    if (data.remainingSec ' + R + ' 0 && data.remainingSec ' + L + '= 60 && data.isRunning) clockEl.classList.add("urgent");',
'    else clockEl.classList.remove("urgent");',
'    var wBox = document.getElementById("warnTextBox");',
'    var shouldWarn = data.isRunning && data.warnSec ' + R + ' 0 && data.remainingSec ' + R + ' 0 && data.remainingSec ' + L + '= data.warnSec && (data.warnText || "").trim() !== "";',
'    if (shouldWarn) {',
'      var wf = (data.warnFont || "Russo One").trim();',
'      var wLink = document.getElementById("warnFontLink");',
'      var wCss = GF_URL + encodeURIComponent(wf) + "&display=swap";',
'      if (wLink && wLink.getAttribute("href") !== wCss) wLink.setAttribute("href", wCss);',
'      wBox.style.display = "block";',
'      wBox.style.fontFamily = wf;',
'      wBox.style.color = data.warnColor || "#ff4d4d";',
'      wBox.textContent = data.warnText;',
'    } else {',
'      wBox.style.display = "none";',
'    }',
'    if (data.lastAddedBadge && data.lastAddedBadge.time ' + R + ' lastBadgeTime) {',
'      lastBadgeTime = data.lastAddedBadge.time;',
'      var pop = document.createElement("div");',
'      pop.className = "bonus-pop";',
'      pop.textContent = data.lastAddedBadge.text;',
'      document.getElementById("timer-wrap").appendChild(pop);',
'      (function(el) { setTimeout(function() { el.remove(); }, 1600); })(pop);',
'    }',
'  } catch (e) {}',
'}',
'setInterval(tick, 500); tick();',
L + '/script' + R,
L + '/body' + R,
L + '/html' + R
].join('\n');
res.send(html);
});
app.get('/control', function(req, res) {
res.setHeader('Content-Type', 'text/html; charset=utf-8');
const html = [
L + '!DOCTYPE html' + R,
L + 'html lang="ru"' + R,
L + 'head' + R,
L + 'meta charset="UTF-8"' + R,
L + 'title' + R + 'Пульт стрима' + L + '/title' + R,
L + 'link rel="preconnect" href="https://fonts.googleapis.com"' + R,
L + 'link rel="preconnect" href="https://fonts.gstatic.com" crossorigin' + R,
L + 'link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"' + R,
L + 'style' + R,
'body { margin:0; font-family:Inter,Segoe UI,Arial,sans-serif; background:var(--page-bg); color:#e9edf5; display:flex; min-height:100vh; background-image:radial-gradient(circle at 0% 0%,rgba(124,58,237,.13),transparent 30%),radial-gradient(circle at 100% 100%,rgba(249,115,22,.08),transparent 30%); }',
':root { --panel:#131722; --panel2:#191e2b; --line:#272e3d; --muted:#929bad; --accent:#8b5cf6; --accent2:#a78bfa; --green:#22c55e; --red:#ef4444; --page-bg:#0b0d12; --sidebar-bg:#0d1017; --card-bg:#171c28; --sidebar-width:240px; --card-radius:16px; }',
'* { box-sizing:border-box; }',
'.sidebar { width:var(--sidebar-width); background:var(--sidebar-bg); border-right:1px solid var(--line); padding:22px 14px; display:flex; flex-direction:column; gap:8px; flex-shrink:0; backdrop-filter:blur(14px); }',
'.brand { font-size:17px; font-weight:900; letter-spacing:1.4px; color:#c4b5fd; padding:8px 12px 18px; border-bottom:1px solid var(--line); margin-bottom:8px; }',
'.nav-btn { text-align:left; padding:12px 14px; border-radius:11px; background:transparent; color:var(--muted); font-size:13px; font-weight:700; border:1px solid transparent; cursor:pointer; display:flex; justify-content:space-between; align-items:center; transition:.18s ease; }',
'.nav-btn:hover { background:#1a2030; color:#fff; border-color:#2c3446; transform:translateX(2px); }',
'.nav-btn.active { background:color-mix(in srgb,var(--accent) 22%,transparent); color:#ddd6fe; border-color:var(--accent); box-shadow:inset 3px 0 var(--accent); }',
'.main { flex:1; padding:28px clamp(16px,3vw,36px); max-width:1000px; }',
'.tab-page { display:none; } .tab-page.active { display:block; animation:pageIn .18s ease; } @keyframes pageIn { from{opacity:.4;transform:translateY(4px)} to{opacity:1;transform:none} }',
'.header-bar { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:22px; }',
'.header-bar h2 { margin:0; font-size:clamp(20px,2vw,26px); font-weight:800; letter-spacing:-.5px; color:#f4f6fb; }',
'.status-badge { font-size:11px; padding:7px 11px; border-radius:999px; background:#202635; font-weight:700; white-space:nowrap; border:1px solid var(--line); }',
'.status-open { color:#86efac; border-color:#14532d; background:#10251b; } .status-wait { color:#fcd34d; border-color:#713f12; background:#261d11; } .status-closed { color:#fca5a5; border-color:#7f1d1d; background:#291416; }',
'.card { background:var(--card-bg); border:1px solid var(--line); padding:20px; border-radius:var(--card-radius); margin-bottom:16px; box-shadow:0 8px 24px rgba(0,0,0,.16); }',
'.card-title { font-size:11px; text-transform:uppercase; letter-spacing:1.25px; color:#a5afc1; margin-bottom:15px; font-weight:800; }',
'.big-time { font-size:clamp(42px,6vw,62px); font-weight:900; text-align:center; margin:10px 0 18px; color:#86efac; letter-spacing:2px; font-variant-numeric:tabular-nums; text-shadow:0 0 28px rgba(34,197,94,.1); }',
'.row { display:flex; gap:10px; margin-bottom:12px; align-items:center; flex-wrap:wrap; }',
'input[type="number"], input[type="text"], input[type="color"], select { padding:10px 12px; border-radius:9px; border:1px solid #343c4d; background:#0e121a; color:#f3f4f6; font-size:14px; outline:none; transition:border-color .15s,box-shadow .15s; }',
'input[type="number"] { width:82px; } input[type="color"] { width:46px; height:40px; padding:3px; cursor:pointer; }',
'input:focus,select:focus { border-color:#8b5cf6; box-shadow:0 0 0 3px rgba(139,92,246,.14); }',
'button { padding:10px 15px; border:1px solid #343c4d; border-radius:9px; font-size:13px; font-weight:750; cursor:pointer; background:#252c3a; color:#f4f6fb; transition:transform .12s,background .12s,border-color .12s; }',
'button:hover { background:#30394a; border-color:#46516a; transform:translateY(-1px); } button:active { transform:translateY(0); }',
'button.primary { background:linear-gradient(135deg,#8b5cf6,#7045d6); color:#fff; border-color:#8b5cf6; } button.primary:hover { background:linear-gradient(135deg,#9b70ff,#8054e5); }',
'button.start { background:#14532d; border-color:#166534; color:#bbf7d0; } button.pause { background:#5f1d25; border-color:#7f1d1d; color:#fecaca; } button.danger { background:#431a20; border-color:#70252f; color:#fca5a5; }',
'button.sm { padding:7px 9px; font-size:11px; } button.mode-btn { flex:1; padding:13px; } button.mode-btn.active { background:rgba(139,92,246,.22); border-color:#8b5cf6; color:#ddd6fe; box-shadow:0 0 18px rgba(139,92,246,.1); }',
'label { flex:1; font-size:13px; color:#c3cad7; }',
'.check-box { display:flex; align-items:center; gap:9px; background:#0e121a; border:1px solid #2b3342; padding:11px 12px; border-radius:10px; cursor:pointer; font-size:13px; flex:1; min-width:140px; } .check-box input { accent-color:#8b5cf6; }',
'.hint { font-size:12px; color:#8994a7; margin:2px 0 12px; line-height:1.5; }',
'.donor-item { display:flex; gap:7px; align-items:center; background:#0e121a; border:1px solid #242c3a; padding:9px; border-radius:10px; margin-bottom:7px; }',
'.tag-pending { font-size:10px; background:#392817; border:1px solid #63451e; color:#fcd34d; padding:4px 7px; border-radius:6px; white-space:nowrap; } .tag-late { font-size:10px; background:#202838; border:1px solid #364256; color:#cbd5e1; padding:4px 7px; border-radius:6px; white-space:nowrap; }',
'.preview-box { background:#0b0e14; border:1px dashed #46516a; padding:20px; border-radius:12px; font-size:26px; font-weight:bold; text-align:center; margin-top:12px; }',
'@media(max-width:760px) { body{display:block;} .sidebar{width:100%;padding:12px;flex-direction:row;align-items:center;overflow-x:auto;border-right:0;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5;} .brand{display:none;} .nav-btn{white-space:nowrap;padding:10px 12px;} .main{padding:16px 12px;max-width:none;} .header-bar{align-items:flex-start;flex-direction:column;} .card{padding:15px;border-radius:13px;} .row>*{max-width:100%;} .donor-item{flex-wrap:wrap;} .donor-item input[type=text]{min-width:100px!important;} }',
'@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.01ms!important;transition-duration:.01ms!important;}}',
L + '/style' + R,
L + '/head' + R,
L + 'body' + R,
// БОКОВОЕ МЕНЮ
L + 'div class="sidebar"' + R,
L + 'div class="brand"' + R + 'AtomLerm' + L + '/div' + R,
L + 'button id="nav-tab1" class="nav-btn active" onclick="openTab(this.dataset.tab)" data-tab="tab1"' + R + 'Аукцион / Таймер' + L + '/button' + R,
L + 'button id="nav-tab2" class="nav-btn" onclick="openTab(this.dataset.tab)" data-tab="tab2"' + R + 'Редактор списка (' + L + 'span id="sideCnt"' + R + '0' + L + '/span' + R + ')' + L + '/button' + R,
L + 'button id="nav-tab3" class="nav-btn" onclick="openTab(this.dataset.tab)" data-tab="tab3"' + R + 'Шрифты' + L + '/button' + R,
L + 'button id="nav-tab4" class="nav-btn" onclick="openTab(this.dataset.tab)" data-tab="tab4"' + R + 'Минимальный донат' + L + '/button' + R,
L + 'button id="nav-tab5" class="nav-btn" onclick="openTab(this.dataset.tab)" data-tab="tab5"' + R + 'Текст для OBS' + L + '/button' + R,
L + 'button id="nav-tab6" class="nav-btn" onclick="openTab(this.dataset.tab)" data-tab="tab6"' + R + 'Оформление пульта' + L + '/button' + R,
L + '/div' + R,
// ОСНОВНАЯ ОБЛАСТЬ
L + 'div class="main"' + R,
L + 'div class="header-bar"' + R,
L + 'h2 id="pageTitle"' + R + 'Аукцион / Таймер' + L + '/h2' + R,
L + 'span id="statusBadge" class="status-badge status-wait"' + R + 'Ожидает запуска' + L + '/span' + R,
L + '/div' + R,
// ВКЛАДКА 1: АУКЦИОН И ТАЙМЕР
L + 'div id="tab1" class="tab-page active"' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Режим работы' + L + '/div' + R,
L + 'div class="row" style="margin-bottom: 0;"' + R,
L + 'button id="modeAuction" class="mode-btn active" onclick="setMode(this.dataset.m)" data-m="auction"' + R + 'Аукцион (со списком)' + L + '/button' + R,
L + 'button id="modeDonate" class="mode-btn" onclick="setMode(this.dataset.m)" data-m="donate"' + R + 'Продление стрима (без списка)' + L + '/button' + R,
L + '/div' + R + L + '/div' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Управление аукционом' + L + '/div' + R,
L + 'div class="row" style="margin-bottom: 0;"' + R,
L + 'button class="start" style="flex: 1;" onclick="send({action:this.dataset.act})" data-act="startAuction"' + R + 'Запустить аукцион' + L + '/button' + R,
L + 'button class="danger" onclick="send({action:this.dataset.act})" data-act="fullResetAuction"' + R + 'Полный сброс' + L + '/button' + R,
L + 'button onclick="send({action:this.dataset.act})" data-act="resetListOnly"' + R + 'Очистить список' + L + '/button' + R,
L + '/div' + R + L + '/div' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Таймер' + L + '/div' + R,
L + 'div class="big-time" id="preview"' + R + '10:00' + L + '/div' + R,
L + 'div class="row" style="justify-content: center;"' + R,
L + 'button class="start" onclick="send({ isRunning: true })"' + R + 'Старт' + L + '/button' + R,
L + 'button class="pause" onclick="send({ isRunning: false })"' + R + 'Пауза' + L + '/button' + R,
L + 'button onclick="send({ addDelta: 60 })"' + R + '+1 мин' + L + '/button' + R,
L + 'button onclick="send({ addDelta: -60 })"' + R + '-1 мин' + L + '/button' + R,
L + '/div' + R,
L + 'div class="row" style="margin-top: 14px; margin-bottom: 0;"' + R,
L + 'label' + R + 'Вписать время:' + L + '/label' + R,
L + 'input type="number" id="setMin" value="10" min="0"' + R + ' мин ' +
L + 'input type="number" id="setSec" value="0" min="0" max="59"' + R + ' сек ' +
L + 'button class="primary" onclick="setCustomTime()"' + R + 'Задать' + L + '/button' + R,
L + '/div' + R + L + '/div' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Предупреждение под таймером (в конце времени)' + L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Показывать, когда осталось меньше (0 = выкл):' + L + '/label' + R,
L + 'input type="number" id="warnSecInp" value="60" min="0"' + R + ' сек',
L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Текст под таймером:' + L + '/label' + R,
L + 'input type="text" id="warnTextInp" value="ПОСЛЕДНИЙ ШАНС ПЕРЕБИТЬ!" style="width: 240px;"' + R,
L + '/div' + R,
L + 'div class="row" style="margin-bottom: 0;"' + R,
L + 'label' + R + 'Шрифт и цвет текста:' + L + '/label' + R,
L + 'input type="text" id="warnFontInp" value="Russo One" placeholder="Имя шрифта" style="width: 165px;"' + R,
L + 'input type="color" id="warnColorInp" value="#ff4d4d"' + R,
L + 'button class="primary" onclick="saveWarnSettings()"' + R + 'Сохранить' + L + '/button' + R,
L + '/div' + R + L + '/div' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Правила продления от донатов' + L + '/div' + R,
L + 'div class="row"' + R + L + 'label' + R + L + 'input type="checkbox" id="autoAdd" checked onchange="saveSettings()"' + R + ' Автопродление от донатов' + L + '/label' + R + L + '/div' + R,
L + 'div id="donateRow" style="display: none;"' + R,
L + 'div class="row"' + R + L + 'label' + R + 'Сколько секунд даёт 1 ₽:' + L + '/label' + R + L + 'input type="number" id="secPerRub" value="1" step="0.1" min="0.01" onchange="saveSettings()"' + R + ' сек' + L + '/div' + R,
L + 'div class="hint"' + R + 'Например: 60 = 1 мин за 1 ₽, 0.5 = 30 сек за 100 ₽' + L + '/div' + R,
L + '/div' + R,
L + 'div id="auctionBlock"' + R,
L + 'div class="row"' + R + L + 'label' + R + 'Сколько секунд добавлять за ставку:' + L + '/label' + R + L + 'input type="number" id="addSec" value="60" min="1" onchange="saveSettings()"' + R + ' сек' + L + '/div' + R,
L + 'div class="row"' + R + L + 'label' + R + 'Продлевать, если осталось меньше:' + L + '/label' + R + L + 'input type="number" id="lessThan" value="120" min="1" onchange="saveSettings()"' + R + ' сек' + L + '/div' + R,
L + '/div' + R,
L + 'div class="row" style="margin-bottom: 0;"' + R + L + 'label' + R + 'Минимальный донат для таймера:' + L + '/label' + R + L + 'input type="number" id="minDon" value="10" min="1" onchange="saveSettings()"' + R + ' руб.' + L + '/div' + R,
L + '/div' + R,
L + '/div' + R,
// ВКЛАДКА 2: РЕДАКТОР СПИСКА
L + 'div id="tab2" class="tab-page"' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Добавить участника вручную' + L + '/div' + R,
L + 'div class="row" style="margin-bottom: 0;"' + R,
L + 'input type="text" id="newDonorName" placeholder="Ник участника" style="flex: 1;"' + R,
L + 'input type="number" id="newDonorSum" placeholder="Сумма ₽" value="1000" min="1" style="width: 100px;"' + R,
L + 'button class="start" onclick="addManualDonor()"' + R + 'Добавить' + L + '/button' + R,
L + '/div' + R + L + '/div' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Объединить двух донатеров (если ошибся в нике)' + L + '/div' + R,
L + 'div class="row" style="margin-bottom: 0;"' + R,
L + 'select id="mergeFrom" style="flex: 1;"' + R + L + 'option value=""' + R + 'Кого перенести...' + L + '/option' + R + L + '/select' + R,
L + 'span' + R + 'в' + L + '/span' + R,
L + 'select id="mergeTo" style="flex: 1;"' + R + L + 'option value=""' + R + 'К кому прибавить...' + L + '/option' + R + L + '/select' + R,
L + 'button class="primary" onclick="mergeDonors()"' + R + 'Объединить' + L + '/button' + R,
L + '/div' + R + L + '/div' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Текущий список и накопления' + L + '/div' + R,
L + 'div id="editorList"' + R + L + '/div' + R,
L + '/div' + R,
L + '/div' + R,
// ВКЛАДКА 3: ШРИФТЫ
L + 'div id="tab3" class="tab-page"' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Базовый шрифт списка' + L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Выбрать из готовых:' + L + '/label' + R,
L + 'select id="mainFontSel" style="width: 220px;" onchange="renderFontPreview()"' + R,
L + 'option value="Segoe UI"' + R + 'Segoe UI (Стандартный)' + L + '/option' + R,
L + 'option value="Montserrat"' + R + 'Montserrat (Жирный)' + L + '/option' + R,
L + 'option value="Russo One"' + R + 'Russo One (Игровой)' + L + '/option' + R,
L + 'option value="Oswald"' + R + 'Oswald (Узкий высокий)' + L + '/option' + R,
L + 'option value="Comfortaa"' + R + 'Comfortaa (Округлый)' + L + '/option' + R,
L + 'option value="Lobster"' + R + 'Lobster (Рукописный)' + L + '/option' + R,
L + 'option value="Caveat"' + R + 'Caveat (От руки)' + L + '/option' + R,
L + 'option value="Pacifico"' + R + 'Pacifico (Каллиграфия)' + L + '/option' + R,
L + 'option value="Press Start 2P"' + R + 'Press Start 2P (Пиксельный)' + L + '/option' + R,
L + 'option value="Rubik Glitch"' + R + 'Rubik Glitch (Глич)' + L + '/option' + R,
L + 'option value="Rubik Wet Paint"' + R + 'Rubik Wet Paint (Подтёки краски)' + L + '/option' + R,
L + 'option value="Rubik Burned"' + R + 'Rubik Burned (Огонь)' + L + '/option' + R,
L + 'option value="Rubik Bubbles"' + R + 'Rubik Bubbles (Пузыри)' + L + '/option' + R,
L + 'option value="Underdog"' + R + 'Underdog (Сказочный)' + L + '/option' + R,
L + '/select' + R,
L + 'input type="text" id="customMainFamilyInp" placeholder="Локальное / CSS family (необязательно)" style="width: min(100%, 280px); margin-left: 8px;" oninput="renderFontPreview()"' + R,
L + '/div' + R,
L + 'div class="row" style="margin-bottom: 0;"' + R,
L + 'label' + R + 'Название шрифта или ссылка на источник:' + L + '/label' + R,
L + 'input type="text" id="customCssUrlInp" placeholder="Например: Roboto или https://fonts.googleapis.com/css2?..." style="width: min(100%, 420px);" oninput="renderFontPreview()"' + R,
L + 'div class="hint"' + R + 'Можно указать название Google Fonts (например, Manrope), полный CSS URL Google Fonts или ссылку на CSS-файл с @font-face. Для локального шрифта укажи его семейство в поле рядом с базовым шрифтом. Если используешь внешний CSS, укажи точное имя семейства в этом поле.' + L + '/div' + R,
L + '/div' + R + L + '/div' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Особый шрифт — выберите, что именно им писать' + L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Шрифт и цвет для выбранных частей:' + L + '/label' + R,
L + 'select id="specialFontSel" style="width: 170px;" onchange="renderFontPreview()"' + R,
L + 'option value="Lobster"' + R + 'Lobster (Рукописный)' + L + '/option' + R,
L + 'option value="Rubik Glitch"' + R + 'Rubik Glitch (Глич)' + L + '/option' + R,
L + 'option value="Rubik Wet Paint"' + R + 'Rubik Wet Paint (Подтёки)' + L + '/option' + R,
L + 'option value="Rubik Burned"' + R + 'Rubik Burned (Огонь)' + L + '/option' + R,
L + 'option value="Rubik Bubbles"' + R + 'Rubik Bubbles (Пузыри)' + L + '/option' + R,
L + 'option value="Press Start 2P"' + R + 'Press Start 2P (Пиксели)' + L + '/option' + R,
L + 'option value="Caveat"' + R + 'Caveat (От руки)' + L + '/option' + R,
L + 'option value="Russo One"' + R + 'Russo One (Игровой)' + L + '/option' + R,
L + 'option value="Courier New"' + R + 'Courier New (Печатный)' + L + '/option' + R,
L + '/select' + R,
L + 'input type="text" id="customSpecialFamilyInp" placeholder="Локальное / CSS family (необязательно)" style="width: min(100%, 280px); margin-left: 8px;" oninput="renderFontPreview()"' + R,
L + 'input type="color" id="specialColorInp" value="#ffffff" onchange="renderFontPreview()"' + R,
L + '/div' + R,
L + 'div class="row"' + R,
L + 'label class="check-box"' + R + L + 'input type="checkbox" id="chkNick" checked onchange="renderFontPreview()"' + R + ' Ники участников' + L + '/label' + R,
L + 'label class="check-box"' + R + L + 'input type="checkbox" id="chkArrow" onchange="renderFontPreview()"' + R + ' Стрелка -' + R + L + '/label' + R,
L + '/div' + R,
L + 'div class="row"' + R,
L + 'label class="check-box"' + R + L + 'input type="checkbox" id="chkAmount" onchange="renderFontPreview()"' + R + ' Сумма (1000 ₽)' + L + '/label' + R,

L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Ограничить только этими буквами (пусто = весь выбранный блок):' + L + '/label' + R,
L + 'input type="text" id="onlyLettersInp" placeholder="Напр: а о е или пусто" style="width: 220px;" oninput="renderFontPreview()"' + R,
L + '/div' + R,
L + 'div class="preview-box" id="fontPreviewBox"' + R + 'Игрок_777 - 5000 ₽' + L + '/div' + R,
L + 'div class="row" style="margin-top: 14px; margin-bottom: 0; justify-content: flex-end;"' + R,
L + 'button onclick="resetFonts()"' + R + 'Сбросить в стандарт' + L + '/button' + R,
L + 'button class="primary" onclick="saveFonts()"' + R + 'Применить на стрим' + L + '/button' + R,
L + '/div' + R + L + '/div' + R,
L + '/div' + R,
// ВКЛАДКА 4: МИНИМАЛЬНЫЙ ДОНАТ
L + 'div id="tab4" class="tab-page"' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Минимальная сумма для попадания в список' + L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Минимальный донат:' + L + '/label' + R,
L + 'input type="number" id="minDonationInp" min="1" max="1000000" step="1" value="50"' + R,
L + 'span' + R + '₽' + L + '/span' + R,
L + 'button class="primary" onclick="saveMinDonation()"' + R + 'Сохранить' + L + '/button' + R,
L + '/div' + R,
L + 'div class="hint"' + R + 'Суммы ниже порога будут накапливаться. Когда сумма одного участника достигнет порога, он появится в списке. Изменение применяется сразу, без редактирования server.js.' + L + '/div' + R,
L + 'div class="preview-box" id="minPreview"' + R + 'Минимум: 50 ₽' + L + '/div' + R,
L + '/div' + R,
L + '/div' + R,
// ВКЛАДКА 5: ТЕКСТОВЫЙ OBS-ВИДЖЕТ
L + 'div id="tab5" class="tab-page"' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Текстовый виджет для OBS' + L + '/div' + R,
L + 'div class="row"' + R,
L + 'label class="check-box"' + R + L + 'input type="checkbox" id="overlayEnabled" checked' + R + ' Показывать текст' + L + '/label' + R,
L + 'label' + R + 'Размер:' + L + ' <input type="number" id="overlaySize" min="10" max="160" value="42"> px' + L + '/label' + R,
L + 'input type="color" id="overlayColor" value="#ffffff"' + R,
L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Текст / шаблон:' + L + '/label' + R,
L + '/div' + R,
L + 'textarea id="overlayText" rows="4" style="width:100%;padding:12px;border-radius:10px;border:1px solid #343c4d;background:#0e121a;color:#f3f4f6;font:14px Inter,Arial;resize:vertical"' + R + 'АУКЦИОН В ПРЯМОМ ЭФИРЕ' + L + '/textarea' + R,
L + 'div class="hint"' + R + 'Переменные: {timer} — время таймера, {donors} — количество участников, {top} — первые три места, {minimum} — минимальный донат. Можно собрать собственную строку, например: ДО КОНЦА {timer} | УЧАСТНИКОВ: {donors}' + L + '/div' + R,
L + 'div class="row"' + R,
L + 'label' + R + 'Шрифт:' + L + ' <input type="text" id="overlayFont" value="Russo One" style="width:180px">' + L + '/label' + R,
L + 'label' + R + 'Выравнивание:' + L + ' <select id="overlayAlign"><option value="left">Слева</option><option value="center" selected>По центру</option><option value="right">Справа</option></select>' + L + '/label' + R,
L + 'label' + R + 'Фон:' + L + ' <input type="text" id="overlayBg" value="transparent" style="width:130px">' + L + '/label' + R,
L + '/div' + R,
L + 'div class="row"' + R,
L + 'label class="check-box"' + R + L + 'input type="checkbox" id="overlayShadow" checked' + R + ' Тень текста' + L + '/label' + R,
L + 'button class="primary" onclick="saveOverlay()"' + R + 'Сохранить текст' + L + '/button' + R,
L + '/div' + R,
L + 'div class="preview-box" id="overlayPreview"' + R + 'АУКЦИОН В ПРЯМОМ ЭФИРЕ' + L + '/div' + R,
L + 'div class="card-title" style="margin-top:18px"' + R + 'Добавить в OBS' + L + '/div' + R,
L + 'div class="row"' + R + L + 'input id="overlayUrl" type="text" readonly value="http://127.0.0.1:3000/text" style="flex:1"' + R + L + 'button onclick="copyOverlayUrl()"' + R + 'Копировать URL' + L + '/button' + R + L + '/div' + R,
L + 'div class="hint"' + R + 'В OBS добавь источник «Браузер» и вставь этот адрес. Текст обновляется автоматически, фон прозрачный.' + L + '/div' + R,
L + '/div' + R,
L + '/div' + R,
// ВКЛАДКА 6: ОФОРМЛЕНИЕ ПУЛЬТА
L + 'div id="tab6" class="tab-page"' + R,
L + 'div class="card"' + R,
L + 'div class="card-title"' + R + 'Цветовая схема' + L + '/div' + R,
L + 'div class="row"' + R + 'Акцент <input type="color" id="panelAccent" value="#8b5cf6"> Фон страницы <input type="color" id="panelPageBg" value="#0b0d12"> Фон меню <input type="color" id="panelSidebarBg" value="#0d1017"> Фон карточек <input type="color" id="panelCardBg" value="#171c28">' + L + '/div' + R,
L + 'div class="card-title"' + R + 'Размеры интерфейса' + L + '/div' + R,
L + 'div class="row"' + R + L + 'label' + R + 'Ширина бокового меню:' + L + ' <input type="number" id="panelSidebarWidth" min="180" max="360" value="240"> px' + L + '/label' + R + L + 'label' + R + 'Скругление карточек:' + L + ' <input type="number" id="panelRadius" min="6" max="28" value="16"> px' + L + '/label' + R + L + '/div' + R,
L + 'div class="row"' + R + L + 'button class="primary" onclick="savePanelAppearance()"' + R + 'Сохранить оформление' + L + '/button' + R + L + 'button onclick="resetPanelAppearance()"' + R + 'Сбросить' + L + '/button' + R + L + '/div' + R,
L + 'div class="hint"' + R + 'Изменения применяются к самому пульту и сохраняются после перезапуска сервера.' + L + '/div' + R,
L + '/div' + R,
L + '/div' + R,
L + 'script' + R,
'var GF_URL = "' + GFONTS_BASE + '";',
'var currentMode = "auction";',
'var lastEditorSnap = "";',
'function resolveFontCss(value) {',
'  var raw = (value || "").trim();',
'  if (!raw) return "";',
'  if (raw.indexOf("http://") === 0 || raw.indexOf("https://") === 0) return raw;',
'  return GF_URL + encodeURIComponent(raw).replace(/%20/g, "+") + "&display=swap";',
'}',
'function applyFontSource(raw, family, linkId, styleId) {',
'  var link = document.getElementById(linkId);',
'  var style = document.getElementById(styleId);',
'  var isFile = (raw.indexOf("http://") === 0 || raw.indexOf("https://") === 0) && /(woff2?|ttf|otf)(?:[?#]|$)/i.test(raw);',
'  if (isFile) {',
'    if (link) link.removeAttribute("href");',
'    if (!style) { style = document.createElement("style"); style.id = styleId; document.head.appendChild(style); }',
'    var safeFamily = String(family || "CustomFont").replace(/["\\\\]/g, "");',
'    var safeUrl = raw.replace(/["]/g, "");',
'    style.textContent = "@font-face{font-family:\\"" + safeFamily + "\\";src:url(\\"" + safeUrl + "\\");font-display:swap}";',
'  } else {',
'    if (style) style.textContent = "";',
'    if (link) link.href = resolveFontCss(raw);',
'  }',
'}',
'var titles = { tab1: "Аукцион / Таймер", tab2: "Редактор списка", tab3: "Шрифты", tab4: "Минимальный донат", tab5: "Текст для OBS", tab6: "Оформление пульта" };',
'function openTab(tabId) {',
'  var pages = document.querySelectorAll(".tab-page");',
'  for (var i = 0; i ' + L + ' pages.length; i++) pages[i].classList.remove("active");',
'  var btns = document.querySelectorAll(".nav-btn");',
'  for (var j = 0; j ' + L + ' btns.length; j++) btns[j].classList.remove("active");',
'  document.getElementById(tabId).classList.add("active");',
'  document.getElementById("nav-" + tabId).classList.add("active");',
'  document.getElementById("pageTitle").textContent = titles[tabId] || "";',
'}',
'function formatTime(sec) {',
'  var h = Math.floor(sec / 3600);',
'  var m = Math.floor((sec % 3600) / 60);',
'  var s = sec % 60;',
'  var mm = String(m).padStart(2, "0");',
'  var ss = String(s).padStart(2, "0");',
'  return h ' + R + ' 0 ? (h + ":" + mm + ":" + ss) : (mm + ":" + ss);',
'}',
'async function send(payload) {',
'  await fetch("/api/timer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });',
'  refresh();',
'  refreshEditor(true);',
'}',
'async function adminPost(payload) {',
'  await fetch("/api/admin/donors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });',
'  refresh();',
'  refreshEditor(true);',
'}',
'function saveWarnSettings() {',
'  send({',
'    warnSec: parseInt(document.getElementById("warnSecInp").value) || 0,',
'    warnText: document.getElementById("warnTextInp").value,',
'    warnFont: document.getElementById("warnFontInp").value.trim() || "Russo One",',
'    warnColor: document.getElementById("warnColorInp").value',
'  });',
'}',
'function getFontForm() {',
'  return {',
'    mainFont: document.getElementById("mainFontSel").value,',
'    customCssUrl: document.getElementById("customCssUrlInp").value.trim(),',
'    customMainFamily: document.getElementById("customMainFamilyInp").value.trim(),',
'    customSpecialFamily: document.getElementById("customSpecialFamilyInp").value.trim(),',
'    specialFont: document.getElementById("specialFontSel").value,',
'    specialColor: document.getElementById("specialColorInp").value,',
'    applyToNick: document.getElementById("chkNick").checked,',
'    applyToArrow: document.getElementById("chkArrow").checked,',
'    applyToAmount: document.getElementById("chkAmount").checked,',
'    onlyLetters: document.getElementById("onlyLettersInp").value',
'  };',
'}',
'function previewPart(container, text, isActive, cfg, baseColor) {',
'  if (!isActive) {',
'    var s0 = document.createElement("span"); s0.style.color = baseColor; s0.textContent = text; container.appendChild(s0); return;',
'  }',
'  var letters = (cfg.onlyLetters || "").replace(/\\s+/g, "");',
'  if (!letters) {',
'    var s1 = document.createElement("span"); s1.style.fontFamily = cfg.customSpecialFamily || cfg.specialFont;',
'    s1.style.color = (cfg.specialColor && cfg.specialColor !== "#ffffff") ? cfg.specialColor : baseColor;',
'    s1.textContent = text; container.appendChild(s1); return;',
'  }',
'  for (var i = 0; i ' + L + ' text.length; i++) {',
'    var ch = text.charAt(i);',
'    var sp = document.createElement("span");',
'    if (letters.indexOf(ch) !== -1) {',
'      sp.style.fontFamily = cfg.customSpecialFamily || cfg.specialFont;',
'      sp.style.color = (cfg.specialColor && cfg.specialColor !== "#ffffff") ? cfg.specialColor : baseColor;',
'    } else { sp.style.color = baseColor; }',
'    sp.textContent = ch; container.appendChild(sp);',
'  }',
'}',
'function renderFontPreview() {',
'  var cfg = getFontForm();',
'  var box = document.getElementById("fontPreviewBox");',
'  box.innerHTML = "";',
'  var raw = (cfg.customCssUrl || "").trim();',
'  if (raw) {',
'    var pLink = document.getElementById("previewFontLink");',
'    if (!pLink) {',
'      pLink = document.createElement("link");',
'      pLink.id = "previewFontLink";',
'      pLink.rel = "stylesheet";',
'      document.head.appendChild(pLink);',
'    }',
'    applyFontSource(raw, cfg.customMainFamily || cfg.mainFont, "previewFontLink", "previewFontFace");',
'    box.style.fontFamily = cfg.customMainFamily || ((raw.indexOf("http://") === 0 || raw.indexOf("https://") === 0) ? cfg.mainFont : raw);',
'  } else { box.style.fontFamily = cfg.customMainFamily || cfg.mainFont; }',
'  previewPart(box, "Игрок_777", cfg.applyToNick, cfg, "#ffffff");',
'  previewPart(box, " -" + String.fromCharCode(62) + " ", cfg.applyToArrow, cfg, "#ffffff");',
'  previewPart(box, "5000 ₽", cfg.applyToAmount, cfg, "#ffd700");',

'}',
'async function loadFonts() {',
'  var res = await fetch("/api/fonts");',
'  var f = await res.json();',
'  document.getElementById("mainFontSel").value = f.mainFont || "Segoe UI";',
'  document.getElementById("customCssUrlInp").value = f.customCssUrl || "";',
'  document.getElementById("customMainFamilyInp").value = f.customMainFamily || "";',
'  document.getElementById("customSpecialFamilyInp").value = f.customSpecialFamily || "";',
'  document.getElementById("specialFontSel").value = f.specialFont || "Lobster";',
'  document.getElementById("specialColorInp").value = f.specialColor || "#ffffff";',
'  document.getElementById("chkNick").checked = Boolean(f.applyToNick);',
'  document.getElementById("chkArrow").checked = Boolean(f.applyToArrow);',
'  document.getElementById("chkAmount").checked = Boolean(f.applyToAmount);',

'  document.getElementById("onlyLettersInp").value = f.onlyLetters || "";',
'  renderFontPreview();',
'}',
'async function saveFonts() {',
'  await fetch("/api/fonts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(getFontForm()) });',
'}',
'function resetFonts() {',
'  document.getElementById("mainFontSel").value = "Segoe UI";',
'  document.getElementById("customCssUrlInp").value = "";',
'  document.getElementById("customMainFamilyInp").value = "";',
'  document.getElementById("customSpecialFamilyInp").value = "";',
'  document.getElementById("specialFontSel").value = "Lobster";',
'  document.getElementById("specialColorInp").value = "#ffffff";',
'  document.getElementById("chkNick").checked = false;',
'  document.getElementById("chkArrow").checked = false;',
'  document.getElementById("chkAmount").checked = false;',

'  document.getElementById("onlyLettersInp").value = "";',
'  renderFontPreview();',
'  saveFonts();',
'}',
'function addManualDonor() {',
'  var n = document.getElementById("newDonorName").value.trim();',
'  var s = parseFloat(document.getElementById("newDonorSum").value) || 0;',
'  if (!n || s ' + L + '= 0) return;',
'  document.getElementById("newDonorName").value = "";',
'  adminPost({ action: "upsert", name: n, sum: s, type: "active" });',
'}',
'function mergeDonors() {',
'  var src = document.getElementById("mergeFrom").value;',
'  var dst = document.getElementById("mergeTo").value;',
'  if (!src || !dst || src === dst) return;',
'  adminPost({ action: "merge", sourceName: src, targetName: dst });',
'}',
'function setMode(mode) {',
'  currentMode = mode;',
'  if (mode === "donate") send({ onlyWhenLessThan: 0 });',
'  else {',
'    var threshold = parseInt(document.getElementById("lessThan").value) || 120;',
'    send({ onlyWhenLessThan: threshold });',
'  }',
'}',
'function setCustomTime() {',
'  var m = parseInt(document.getElementById("setMin").value) || 0;',
'  var s = parseInt(document.getElementById("setSec").value) || 0;',
'  send({ remainingSec: m * 60 + s });',
'}',
'function saveSettings() {',
'  var lessVal = currentMode === "donate" ? 0 : (parseInt(document.getElementById("lessThan").value) || 120);',
'  send({',
'    autoAddEnabled: document.getElementById("autoAdd").checked,',
'    secPerRuble: parseFloat(document.getElementById("secPerRub").value) || 1,',
'    addSeconds: parseInt(document.getElementById("addSec").value) || 60,',
'    onlyWhenLessThan: lessVal,',
'    minDonationForTimer: parseInt(document.getElementById("minDon").value) || 10',
'  });',
'}',
'async function refreshEditor(force) {',
'  var res = await fetch("/api/admin/donors?t=" + Date.now());',
'  var d = await res.json();',
'  var snap = JSON.stringify(d);',
'  if (!force && snap === lastEditorSnap) return;',
'  if (!force && document.activeElement && document.activeElement.closest("#editorList")) return;',
'  lastEditorSnap = snap;',
'  var allEntries = [];',
'  Object.keys(d.donors).forEach(function(k) { allEntries.push({ name: k, sum: d.donors[k], type: "active" }); });',
'  Object.keys(d.pendingDonors).forEach(function(k) { allEntries.push({ name: k, sum: d.pendingDonors[k], type: "pending" }); });',

'  var fromSel = document.getElementById("mergeFrom");',
'  var toSel = document.getElementById("mergeTo");',
'  var prevFrom = fromSel.value; var prevTo = toSel.value;',
'  fromSel.innerHTML = ""; toSel.innerHTML = "";',
'  var opt0a = document.createElement("option"); opt0a.value = ""; opt0a.textContent = "Кого перенести..."; fromSel.appendChild(opt0a);',
'  var opt0b = document.createElement("option"); opt0b.value = ""; opt0b.textContent = "К кому прибавить..."; toSel.appendChild(opt0b);',
'  for (var i = 0; i ' + L + ' allEntries.length; i++) {',
'    var o1 = document.createElement("option"); o1.value = allEntries[i].name; o1.textContent = allEntries[i].name + " (" + allEntries[i].sum + " ₽)"; fromSel.appendChild(o1);',
'    var o2 = document.createElement("option"); o2.value = allEntries[i].name; o2.textContent = allEntries[i].name + " (" + allEntries[i].sum + " ₽)"; toSel.appendChild(o2);',
'  }',
'  fromSel.value = prevFrom; toSel.value = prevTo;',
'  var box = document.getElementById("editorList");',
'  box.innerHTML = "";',
'  if (allEntries.length === 0) {',
'    box.textContent = "Список пока пуст";',
'    return;',
'  }',
'  allEntries.forEach(function(item) {',
'    var row = document.createElement("div"); row.className = "donor-item";',
'    var nameInp = document.createElement("input"); nameInp.type = "text"; nameInp.value = item.name; nameInp.style.flex = "1"; nameInp.style.minWidth = "90px";',
'    var sumInp = document.createElement("input"); sumInp.type = "number"; sumInp.value = item.sum; sumInp.style.width = "75px";',
'    if (item.type === "pending") { var t1 = document.createElement("span"); t1.className = "tag-pending"; t1.textContent = "копит"; row.appendChild(t1); }',

'    var btnMinus = document.createElement("button"); btnMinus.className = "sm"; btnMinus.textContent = "-100";',
'    btnMinus.onclick = function() { adminPost({ action: "upsert", name: item.name, sum: Math.max(0, item.sum - 100), type: item.type }); };',
'    var btnPlus = document.createElement("button"); btnPlus.className = "sm"; btnPlus.textContent = "+100";',
'    btnPlus.onclick = function() { adminPost({ action: "upsert", name: item.name, sum: item.sum + 100, type: item.type }); };',
'    var btnSave = document.createElement("button"); btnSave.className = "sm primary"; btnSave.textContent = "OK";',
'    btnSave.onclick = function() {',
'      var nn = nameInp.value.trim();',
'      var ns = parseFloat(sumInp.value) || 0;',
'      if (nn && nn !== item.name) adminPost({ action: "rename", oldName: item.name, newName: nn, type: item.type }).then(function() { adminPost({ action: "upsert", name: nn, sum: ns, type: item.type }); });',
'      else adminPost({ action: "upsert", name: item.name, sum: ns, type: item.type });',
'    };',
'    var btnDel = document.createElement("button"); btnDel.className = "sm danger"; btnDel.textContent = "X";',
'    btnDel.onclick = function() { adminPost({ action: "delete", name: item.name }); };',
'    row.appendChild(nameInp); row.appendChild(sumInp); row.appendChild(btnMinus); row.appendChild(btnPlus); row.appendChild(btnSave); row.appendChild(btnDel);',
'    box.appendChild(row);',
'  });',
'}',
'async function refresh() {',
'  var res = await fetch("/api/timer");',
'  var d = await res.json();',
'  document.getElementById("preview").textContent = formatTime(d.remainingSec) + (d.isRunning ? "" : (d.isFinished ? " (Финал)" : " (Пауза)"));',
'  document.getElementById("sideCnt").textContent = d.donorsCount || 0;',
'  var badge = document.getElementById("statusBadge");',
'  if (d.isFinished) { badge.textContent = "Время завершено"; badge.className = "status-badge status-closed"; }',
'  else if (!d.isStarted) { badge.textContent = "Ожидает старта (ставки закрыты)"; badge.className = "status-badge status-wait"; }',
'  else { badge.textContent = "Ставки открыты"; badge.className = "status-badge status-open"; }',
'  currentMode = d.onlyWhenLessThan === 0 ? "donate" : "auction";',
'  document.getElementById("modeDonate").classList.toggle("active", currentMode === "donate");',
'  document.getElementById("modeAuction").classList.toggle("active", currentMode === "auction");',
'  document.getElementById("donateRow").style.display = currentMode === "donate" ? "block" : "none";',
'  document.getElementById("auctionBlock").style.display = currentMode === "auction" ? "block" : "none";',
'  if (document.activeElement.tagName !== "INPUT") {',
'    document.getElementById("autoAdd").checked = d.autoAddEnabled;',
'    document.getElementById("secPerRub").value = d.secPerRuble;',
'    document.getElementById("addSec").value = d.addSeconds;',
'    if (d.onlyWhenLessThan ' + R + ' 0) document.getElementById("lessThan").value = d.onlyWhenLessThan;',
'    document.getElementById("minDon").value = d.minDonationForTimer;',
'    document.getElementById("warnSecInp").value = d.warnSec;',
'    document.getElementById("warnTextInp").value = d.warnText || "";',
'    document.getElementById("warnFontInp").value = d.warnFont || "Russo One";',
'    document.getElementById("warnColorInp").value = d.warnColor || "#ff4d4d";',
'  }',
'}',
'async function saveMinDonation(){var n=Math.max(1,Math.min(1000000,parseInt(document.getElementById("minDonationInp").value)||50));await fetch("/api/app-settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({minDonationAmount:n})});document.getElementById("minDonationInp").value=n;document.getElementById("minPreview").textContent="Минимум: "+n+" ₽";} ',
'async function loadNewSettings(){try{var a=await fetch("/api/app-settings").then(r=>r.json());document.getElementById("minDonationInp").value=a.minDonationAmount;document.getElementById("minPreview").textContent="Минимум: "+a.minDonationAmount+" ₽";var p=a.panel||{};document.getElementById("panelAccent").value=p.accent||"#8b5cf6";document.getElementById("panelPageBg").value=p.pageBg||"#0b0d12";document.getElementById("panelSidebarBg").value=p.sidebarBg||"#0d1017";document.getElementById("panelCardBg").value=p.cardBg||"#171c28";document.getElementById("panelSidebarWidth").value=p.sidebarWidth||240;document.getElementById("panelRadius").value=p.radius||16;applyPanel(p);}catch(e){}try{var o=await fetch("/api/overlay").then(r=>r.json());document.getElementById("overlayEnabled").checked=o.enabled;document.getElementById("overlayText").value=o.text||"";document.getElementById("overlayFont").value=o.font||"Russo One";document.getElementById("overlaySize").value=o.size||42;document.getElementById("overlayColor").value=o.color||"#ffffff";document.getElementById("overlayAlign").value=o.align||"center";document.getElementById("overlayBg").value=o.background||"transparent";document.getElementById("overlayShadow").checked=o.shadow!==false;updateOverlayPreview();}catch(e){}}',
'function updateOverlayPreview(){var e=document.getElementById("overlayPreview");if(!e)return;e.textContent=document.getElementById("overlayText").value;e.style.fontFamily=document.getElementById("overlayFont").value||"Arial";e.style.fontSize=(parseInt(document.getElementById("overlaySize").value)||42)+"px";e.style.color=document.getElementById("overlayColor").value;e.style.textAlign=document.getElementById("overlayAlign").value;e.style.textShadow=document.getElementById("overlayShadow").checked?"2px 3px 7px #000":"none";}',
'async function saveOverlay(){var v={enabled:document.getElementById("overlayEnabled").checked,text:document.getElementById("overlayText").value,font:document.getElementById("overlayFont").value,size:parseInt(document.getElementById("overlaySize").value)||42,color:document.getElementById("overlayColor").value,weight:800,align:document.getElementById("overlayAlign").value,background:document.getElementById("overlayBg").value.trim()||"transparent",shadow:document.getElementById("overlayShadow").checked};await fetch("/api/overlay",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(v)});updateOverlayPreview();}',
'function copyOverlayUrl(){var e=document.getElementById("overlayUrl");e.select();document.execCommand("copy");}',
'function applyPanel(p){var r=document.documentElement.style;r.setProperty("--accent",p.accent||"#8b5cf6");r.setProperty("--accent2",p.accent||"#a78bfa");r.setProperty("--page-bg",p.pageBg||"#0b0d12");r.setProperty("--sidebar-bg",p.sidebarBg||"#0d1017");r.setProperty("--card-bg",p.cardBg||"#171c28");r.setProperty("--sidebar-width",(p.sidebarWidth||240)+"px");r.setProperty("--card-radius",(p.radius||16)+"px");}',
'async function savePanelAppearance(){var p={accent:document.getElementById("panelAccent").value,pageBg:document.getElementById("panelPageBg").value,sidebarBg:document.getElementById("panelSidebarBg").value,cardBg:document.getElementById("panelCardBg").value,sidebarWidth:parseInt(document.getElementById("panelSidebarWidth").value)||240,radius:parseInt(document.getElementById("panelRadius").value)||16};await fetch("/api/app-settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({panel:p})});applyPanel(p);}',
'function resetPanelAppearance(){document.getElementById("panelAccent").value="#8b5cf6";document.getElementById("panelPageBg").value="#0b0d12";document.getElementById("panelSidebarBg").value="#0d1017";document.getElementById("panelCardBg").value="#171c28";document.getElementById("panelSidebarWidth").value=240;document.getElementById("panelRadius").value=16;savePanelAppearance();}',
'["overlayText","overlayFont","overlaySize","overlayColor","overlayAlign","overlayBg","overlayShadow"].forEach(function(id){var e=document.getElementById(id);if(e)e.addEventListener("input",updateOverlayPreview);});',
'loadNewSettings();',
'setInterval(refresh, 1000); refresh();',
'setInterval(function() { refreshEditor(false); }, 2000); refreshEditor(true);',
'loadFonts();',
L + '/script' + R,
L + '/body' + R,
L + '/html' + R
].join('\n');
res.send(html);
});
fs.writeFileSync(PID_FILE, String(process.pid));
process.on('exit', function() {
  try { if (fs.existsSync(PID_FILE) && fs.readFileSync(PID_FILE, 'utf8').trim() === String(process.pid)) fs.unlinkSync(PID_FILE); } catch (_) {}
});

app.listen(PORT, '127.0.0.1', function() {
console.log('Сервер запущен!');
console.log('1. Список донатеров: http://127.0.0.1:' + PORT);
console.log('2. Виджет таймера:   http://127.0.0.1:' + PORT + '/timer');
console.log('3. Единый пульт:     http://127.0.0.1:' + PORT + '/control');
});