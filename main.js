const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  globalShortcut,
  Tray,
  Menu,
  nativeImage
} = require("electron");

const path = require("path");

let mainWindow;
let chatGPTView;
let tray;

function createTray() {
  const iconPath = path.join(__dirname, "assets", "icon.png");
  const trayIcon = nativeImage
    .createFromPath(iconPath)
    .resize({ width: 18, height: 18 });

  tray = new Tray(trayIcon);
  tray.setToolTip("Interview AI");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show / Hide Interview AI",
      click: () => toggleMainWindow()
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => app.quit()
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("click", () => toggleMainWindow());
}

function showMainWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.show();
  mainWindow.focus();
}

function hideMainWindow() {
  if (mainWindow && mainWindow.isVisible()) {
    mainWindow.hide();
  }
}

function toggleMainWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }

  if (mainWindow.isVisible()) {
    hideMainWindow();
    return;
  }

  showMainWindow();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 300,
    minHeight: 600,
    show: true,
    minimizable: true,
    closable: true,
    transparent: true,
    backgroundColor: "#00000000",
    vibrancy: "fullscreen-ui",
    alwaysOnTop: true,
    icon: path.join(__dirname, "assets", "icon.png"),

    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setAlwaysOnTop(true, "floating");

  if (process.platform === "darwin") {
    app.dock.show();
  }

  // Prevent Electron window content from appearing in screenshots/screen sharing.
  mainWindow.setContentProtection(true);

  /*
   * ---------------------------------------------------------
   * Main Interview AI UI
   * ---------------------------------------------------------
   */
  mainWindow.loadFile(path.join(__dirname, "index.html"));

  /*
   * ---------------------------------------------------------
   * ChatGPT Browser View
   * ---------------------------------------------------------
   */

  chatGPTView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.contentView.addChildView(chatGPTView);

  // Load ChatGPT
  chatGPTView.webContents.loadURL("https://chatgpt.com/");

  /*
   * Initially hide ChatGPT.
   *
   * Your index.html can later tell Electron when
   * the ChatGPT tab should be visible.
   */
  chatGPTView.setVisible(false);

  mainWindow.on("closed", () => {
    mainWindow = null;
    chatGPTView = null;
  });
}


/*
 * ---------------------------------------------------------
 * Show ChatGPT
 * ---------------------------------------------------------
 */

ipcMain.handle("chatgpt:set-bounds", (_event, bounds) => {
  if (!mainWindow || !chatGPTView || !bounds) {
    return { ok: false };
  }

  const values = [bounds.x, bounds.y, bounds.width, bounds.height].map(Number);
  if (!values.every(Number.isFinite)) {
    return { ok: false };
  }

  const [contentWidth, contentHeight] = mainWindow.getContentSize();
  const x = Math.min(contentWidth, Math.max(0, Math.round(values[0])));
  const y = Math.min(contentHeight, Math.max(0, Math.round(values[1])));
  const width = Math.min(Math.round(values[2]), contentWidth - x);
  const height = Math.min(Math.round(values[3]), contentHeight - y);

  if (width <= 0 || height <= 0) {
    return { ok: false };
  }

  chatGPTView.setBounds({ x, y, width, height });
  return { ok: true };
});

ipcMain.handle("chatgpt:show", () => {
  if (!chatGPTView) {
    return { ok: false };
  }

  chatGPTView.setVisible(true);

  return {
    ok: true
  };
});


/*
 * ---------------------------------------------------------
 * Hide ChatGPT
 * ---------------------------------------------------------
 */

ipcMain.handle("chatgpt:hide", () => {
  if (!chatGPTView) {
    return { ok: false };
  }

  chatGPTView.setVisible(false);

  return {
    ok: true
  };
});


/*
 * ---------------------------------------------------------
 * Navigate ChatGPT
 * ---------------------------------------------------------
 */

ipcMain.handle("chatgpt:navigate", async (_event, url) => {
  if (!chatGPTView) {
    return {
      ok: false,
      error: "ChatGPT view is not available"
    };
  }

  try {
    const parsedUrl = new URL(url);

    /*
     * Only allow ChatGPT.
     *
     * You can expand this later if you want a
     * general-purpose browser.
     */
    if (
      parsedUrl.protocol !== "https:" ||
      !(
        parsedUrl.hostname === "chatgpt.com" ||
        parsedUrl.hostname.endsWith(".chatgpt.com")
      )
    ) {
      return {
        ok: false,
        error: "Only chatgpt.com URLs are allowed"
      };
    }

    await chatGPTView.webContents.loadURL(parsedUrl.toString());

    return {
      ok: true
    };
  } catch (error) {
    return {
      ok: false,
      error: error.message
    };
  }
});


/*
 * ---------------------------------------------------------
 * Browser Controls
 * ---------------------------------------------------------
 */

ipcMain.handle("chatgpt:back", () => {
  if (!chatGPTView) {
    return false;
  }

  if (chatGPTView.webContents.canGoBack()) {
    chatGPTView.webContents.goBack();
    return true;
  }

  return false;
});


ipcMain.handle("chatgpt:forward", () => {
  if (!chatGPTView) {
    return false;
  }

  if (chatGPTView.webContents.canGoForward()) {
    chatGPTView.webContents.goForward();
    return true;
  }

  return false;
});


ipcMain.handle("chatgpt:reload", () => {
  if (!chatGPTView) {
    return false;
  }

  chatGPTView.webContents.reload();

  return true;
});


/*
 * ---------------------------------------------------------
 * Get Current ChatGPT URL
 * ---------------------------------------------------------
 */

ipcMain.handle("chatgpt:url", () => {
  if (!chatGPTView) {
    return "";
  }

  return chatGPTView.webContents.getURL();
});


/*
 * ---------------------------------------------------------
 * Backend Health
 * ---------------------------------------------------------
 */

ipcMain.handle("health", async () => {
  try {
    const response = await fetch(
      "http://127.0.0.1:8000/health"
    );

    return await response.json();
  } catch (error) {
    return {
      ok: false,
      error: error.message
    };
  }
});

ipcMain.handle("window:minimize", () => {
  if (mainWindow) {
    mainWindow.minimize();
    return { ok: true };
  }

  return { ok: false, error: "Window is not available" };
});

ipcMain.handle("window:close", () => {
  if (mainWindow) {
    mainWindow.close();
    return { ok: true };
  }

  return { ok: false, error: "Window is not available" };
});

ipcMain.handle("window:toggle", () => {
  toggleMainWindow();
  return { ok: true };
});

/*
 * ---------------------------------------------------------
 * Interview AI
 * ---------------------------------------------------------
 */

ipcMain.handle("ask-ai", async (_event, question) => {
  try {
    const response = await fetch(
      "http://127.0.0.1:8000/api/interview/answer",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          question
        })
      }
    );

    if (!response.ok) {
      throw new Error(
        `Backend returned ${response.status}`
      );
    }

    return await response.json();

  } catch (error) {
    throw new Error(error.message);
  }
});


/*
 * ---------------------------------------------------------
 * Electron Lifecycle
 * ---------------------------------------------------------
 */

app.whenReady().then(() => {
  createWindow();
  createTray();

  const shortcuts = process.platform === "darwin"
    ? [
        "CommandOrControl+Shift+O",
        "CommandOrControl+Alt+O",
        "CommandOrControl+Shift+Space"
      ]
    : [
        "Control+Shift+O",
        "Control+Alt+O",
        "Control+Shift+Space"
      ];

  shortcuts.forEach((shortcut) => {
    const registered = globalShortcut.register(shortcut, () => {
      toggleMainWindow();
    });

    if (!registered) {
      console.warn(`Failed to register shortcut: ${shortcut}`);
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
