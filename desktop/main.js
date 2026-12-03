import { app, BrowserWindow, Menu, shell } from 'electron';

const site = new URL(process.env.AFISHA_SITE_URL || 'http://127.0.0.1:5198');
const localDemo = site.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(site.hostname);
if (site.protocol !== 'https:' && !localDemo) throw new Error('Укажите HTTPS-адрес афиши.');

function openExternal(value) {
  const url = new URL(value);
  if (url.protocol === 'https:' || url.protocol === 'http:') void shell.openExternal(url.href);
}

function createWindow() {
  const window = new BrowserWindow({
    title: 'Разнобой',
    width: 1280,
    height: 850,
    minWidth: 420,
    backgroundColor: '#000',
    webPreferences: {
      partition: 'persist:raznoboy',
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin === site.origin) return;
    event.preventDefault();
    openExternal(url);
  });
  window.webContents.on('will-redirect', (event, url) => {
    if (new URL(url).origin !== site.origin) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Разнобой',
      submenu: [
        { label: 'Афиша', accelerator: 'CmdOrCtrl+1', click: () => window.loadURL(new URL('/', site).href) },
        { label: 'Профиль', accelerator: 'CmdOrCtrl+2', click: () => window.loadURL(new URL('/profile', site).href) },
        { role: 'reload', label: 'Обновить' },
      ],
    },
  ]));
  void window.loadURL(site.href);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
