// Electron-Huelle fuer FMPlays: ein Fenster mit dem ganzen Portal.
// Startet einen lokalen Server fuer dist/ und zeigt die Seiten ohne Browser-Rahmen.
const {app, BrowserWindow, Menu, shell} = require('electron');
const path = require('node:path');
const {startPortalServer} = require('./server.cjs');

let hauptFenster = null;
let server = null;

function portalOrdner() {
  return app.isPackaged ? path.join(process.resourcesPath, 'portal') : path.join(__dirname, '..', 'dist');
}

function symbolPfad() {
  return path.join(__dirname, 'icon.png');
}

function baueMenue(win, basisUrl) {
  const vorlage = [
    {
      label: 'Startseite',
      submenu: [
        {
          label: 'Startseite (Portal)',
          accelerator: 'CmdOrCtrl+H',
          click: () => {
            if (win && !win.isDestroyed()) win.loadURL(`${basisUrl}/`);
          },
        },
        {type: 'separator'},
        {
          label: 'Neu laden',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (win && !win.isDestroyed()) win.webContents.reload();
          },
        },
        {
          label: 'Vollbild',
          accelerator: 'F11',
          click: () => {
            if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
          },
        },
        {
          label: 'Zoom',
          submenu: [
            {label: 'Vergrößern', role: 'zoomIn'},
            {label: 'Verkleinern', role: 'zoomOut'},
            {label: 'Standardgröße', role: 'resetZoom'},
          ],
        },
        {type: 'separator'},
        {
          label: 'Beenden',
          accelerator: 'CmdOrCtrl+Q',
          click: () => app.quit(),
        },
      ],
    },
  ];
  const menue = Menu.buildFromTemplate(vorlage);
  Menu.setApplicationMenu(menue);
}

function starteFenster(basisUrl) {
  hauptFenster = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 560,
    title: 'FMPlays',
    icon: symbolPfad(),
    backgroundColor: '#08101c',
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  const dasFenster = hauptFenster;
  dasFenster.on('page-title-updated', (ereignis) => ereignis.preventDefault());

  // Alt+Links und F5 zusaetzlich zu den Menue-Kuerzeln.
  dasFenster.webContents.on('before-input-event', (ereignis, eingabe) => {
    if (eingabe.type !== 'keyDown') return;
    if (eingabe.alt && eingabe.key === 'ArrowLeft') {
      ereignis.preventDefault();
      if (dasFenster.webContents.navigationHistory.canGoBack()) dasFenster.webContents.navigationHistory.goBack();
    } else if (eingabe.key === 'F5') {
      ereignis.preventDefault();
      dasFenster.webContents.reload();
    }
  });

  // Keine neuen Fenster: lokale Ziele im selben Fenster, externe im Systembrowser.
  dasFenster.webContents.setWindowOpenHandler(({url}) => {
    if (url.startsWith(basisUrl)) {
      dasFenster.loadURL(url);
    } else if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return {action: 'deny'};
  });
  dasFenster.webContents.on('will-navigate', (ereignis, url) => {
    if (url.startsWith(basisUrl)) return;
    ereignis.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });

  baueMenue(dasFenster, basisUrl);
  dasFenster.loadURL(`${basisUrl}/`);
  dasFenster.on('closed', () => {
    hauptFenster = null;
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (hauptFenster) {
      if (hauptFenster.isMinimized()) hauptFenster.restore();
      hauptFenster.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      server = await startPortalServer(portalOrdner());
      starteFenster(server.url);
    } catch (fehler) {
      console.error('FMPlays konnte nicht starten:', fehler);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('activate', () => {
    if (!hauptFenster && server) starteFenster(server.url);
  });

  app.on('before-quit', () => {
    if (server) server.close();
  });
}
