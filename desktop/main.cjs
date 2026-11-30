const { app, BrowserWindow, desktopCapturer, ipcMain, screen, session } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let staticServer = null;

function resolveDistDir() {
  const packagedDist = path.join(__dirname, 'dist');
  if (fs.existsSync(packagedDist)) return packagedDist;
  return path.join(__dirname, '..', 'dist');
}

function startStaticServer(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      const safePath = path.normalize(reqUrl).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(distDir, safePath === '/' ? 'index.html' : safePath);

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, port: address.port });
    });
  });
}

const { spawn, execFile } = require('child_process');

let clickWatcherProc = null;
let activeWatcherHwnd = 0;
let latestLeftDown = false;
let latestWindowDipRect = null;
let latestWindowPhysRect = null;
let selectedCaptureTarget = null;
let overlayWin = null;
let overlayTickTimer = null;
let overlayPrevLeftDown = false;
let latestCursorConfig = null;
let cursorTrackerActive = false;
let cursorTrackerPaused = false;
let desiredHideOsCursor = false;
let windowsCursorMayBeHidden = false;

function shouldHideOsCursorNow() {
  return Boolean(cursorTrackerActive && !cursorTrackerPaused && desiredHideOsCursor);
}

function isCustomCursorConfig(cfg) {
  return Boolean(cfg && cfg.cursorStyle && cfg.cursorStyle !== 'system');
}

function syncWindowsCursorVisibilityFlag() {
  const hide = shouldHideOsCursorNow();
  if (hide) {
    windowsCursorMayBeHidden = true;
  }
  if (clickWatcherProc && clickWatcherProc.stdin && !clickWatcherProc.stdin.destroyed) {
    try {
      clickWatcherProc.stdin.write(hide ? 'HIDE\n' : 'SHOW\n');
    } catch {
      // ignore pipe write error
    }
  } else if (!hide && windowsCursorMayBeHidden) {
    restoreWindowsSystemCursorsFallback();
  }
}

function encodePowerShellCommand(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function restoreWindowsSystemCursorsFallback(force = false) {
  if (process.platform !== 'win32' || (!windowsCursorMayBeHidden && !force)) return;
  windowsCursorMayBeHidden = false;
  try {
    const cmd = [
      'Add-Type -TypeDefinition @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public class KadrRestore {',
      '  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, IntPtr pvParam, uint fWinIni);',
      '}',
      '"@;',
      '[KadrRestore]::SystemParametersInfo(0x0057, 0, [IntPtr]::Zero, 0) | Out-Null',
    ].join('\n');
    execFile(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-WindowStyle',
        'Hidden',
        '-EncodedCommand',
        encodePowerShellCommand(cmd),
      ],
      { windowsHide: true }
    );
  } catch {
    // ignore fallback restore error
  }
}

function parseHwndFromSourceId(sourceId) {
  if (!sourceId || typeof sourceId !== 'string') return 0;
  const parts = sourceId.split(':');
  if (parts[0] === 'window' && parts[1]) {
    const n = parseInt(parts[1], 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return 0;
}

function getTargetDisplayBounds(pt) {
  const displays = screen.getAllDisplays();
  if (selectedCaptureTarget?.isScreen && selectedCaptureTarget.displayId) {
    const match = displays.find((d) => String(d.id) === String(selectedCaptureTarget.displayId));
    if (match) return match.bounds;
  }
  if (latestWindowDipRect && latestWindowDipRect.width > 10 && latestWindowDipRect.height > 10) {
    return screen.getDisplayMatching(latestWindowDipRect).bounds;
  }
  return screen.getDisplayNearestPoint(pt || screen.getCursorScreenPoint()).bounds;
}

function createOrShowOverlayWindow(cursorConfig) {
  if (cursorConfig) latestCursorConfig = cursorConfig;
  const pt = screen.getCursorScreenPoint();
  const bounds = screen.getDisplayNearestPoint(pt).bounds;

  if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.setBounds(bounds);
    if (latestCursorConfig) {
      overlayWin.webContents.send('kadr:overlay-config', latestCursorConfig);
    }
    if (!cursorTrackerPaused) {
      overlayWin.showInactive();
    }
    return;
  }

  overlayWin = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    movable: false,
    hasShadow: false,
    show: false,
    title: 'Zoomix Studio Overlay',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'overlay-preload.cjs'),
    },
  });

  overlayWin.setIgnoreMouseEvents(true, { forward: false });
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setContentProtection(true);
  overlayWin.loadFile(path.join(__dirname, 'overlay.html'));
  overlayWin.webContents.once('did-fail-load', () => {
    desiredHideOsCursor = false;
    syncWindowsCursorVisibilityFlag();
    restoreWindowsSystemCursorsFallback(true);
  });
  const pushOverlayReady = () => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    if (latestCursorConfig) {
      overlayWin.webContents.send('kadr:overlay-config', latestCursorConfig);
    }
    overlayWin.setIgnoreMouseEvents(true, { forward: false });
    if (!cursorTrackerPaused) {
      overlayWin.setAlwaysOnTop(true, 'screen-saver');
      overlayWin.showInactive();
      overlayWin.setIgnoreMouseEvents(true, { forward: false });
      overlayWin.moveTop();
    }
  };
  overlayWin.webContents.once('did-finish-load', pushOverlayReady);
  overlayWin.once('ready-to-show', pushOverlayReady);

  overlayPrevLeftDown = false;
  if (overlayTickTimer) clearInterval(overlayTickTimer);
  overlayTickTimer = setInterval(() => {
    if (!overlayWin || overlayWin.isDestroyed()) return;
    if (cursorTrackerPaused) return;

    const curPt = screen.getCursorScreenPoint();
    let curBounds = overlayWin.getBounds();

    // Follow pointer smoothly across monitors if user moves onto another display
    if (
      curPt.x < curBounds.x ||
      curPt.x >= curBounds.x + curBounds.width ||
      curPt.y < curBounds.y ||
      curPt.y >= curBounds.y + curBounds.height
    ) {
      const nearestBounds = screen.getDisplayNearestPoint(curPt).bounds;
      if (
        nearestBounds.x !== curBounds.x ||
        nearestBounds.y !== curBounds.y ||
        nearestBounds.width !== curBounds.width ||
        nearestBounds.height !== curBounds.height
      ) {
        overlayWin.setBounds(nearestBounds);
        curBounds = nearestBounds;
      }
    }

    const justClicked = latestLeftDown && !overlayPrevLeftDown;
    overlayPrevLeftDown = latestLeftDown;

    // Keep custom cursor overlay visible everywhere whenever OS cursor is hidden,
    // so the user never loses their cursor over menus or the Stop/Pause controls.
    let visible = true;
    if (
      !shouldHideOsCursorNow() &&
      selectedCaptureTarget &&
      !selectedCaptureTarget.isScreen &&
      latestWindowDipRect &&
      latestWindowDipRect.width > 10
    ) {
      visible =
        curPt.x >= latestWindowDipRect.x &&
        curPt.x <= latestWindowDipRect.x + latestWindowDipRect.width &&
        curPt.y >= latestWindowDipRect.y &&
        curPt.y <= latestWindowDipRect.y + latestWindowDipRect.height;
    }

    overlayWin.webContents.send('kadr:overlay-state', {
      x: curPt.x - curBounds.x,
      y: curPt.y - curBounds.y,
      visible,
      justClicked,
    });
  }, 10);
}

function closeOverlayWindow() {
  if (overlayTickTimer) {
    clearInterval(overlayTickTimer);
    overlayTickTimer = null;
  }
  overlayPrevLeftDown = false;
  if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.close();
  }
  overlayWin = null;
}

function startWindowsClickWatcher(hwndInt) {
  if (process.platform !== 'win32') return;
  const safeHwnd = Number.isFinite(hwndInt) && hwndInt > 0 ? Math.floor(hwndInt) : 0;
  if (clickWatcherProc && activeWatcherHwnd === safeHwnd) {
    syncWindowsCursorVisibilityFlag();
    return;
  }
  stopWindowsClickWatcher();
  activeWatcherHwnd = safeHwnd;
  try {
    const psScript = [
      'Add-Type -TypeDefinition @"',
      'using System;',
      'using System.Threading;',
      'using System.Runtime.InteropServices;',
      '[StructLayout(LayoutKind.Sequential)] public struct KRect { public int Left; public int Top; public int Right; public int Bottom; }',
      '[StructLayout(LayoutKind.Sequential)] public struct KIconInfo { public bool fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }',
      'public class KadrTracker {',
      '  [DllImport("kernel32.dll", CharSet = CharSet.Auto)] public static extern IntPtr GetModuleHandle(string lpModuleName);',
      '  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);',
      '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out KRect rect);',
      '  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out KRect pvAttribute, int cbAttribute);',
      '  [DllImport("user32.dll")] public static extern IntPtr CreateCursor(IntPtr hInst, int xHotSpot, int yHotSpot, int nWidth, int nHeight, byte[] pvANDPlane, byte[] pvXORPlane);',
      '  [DllImport("user32.dll")] public static extern IntPtr CreateIconIndirect(ref KIconInfo piconinfo);',
      '  [DllImport("gdi32.dll")] public static extern IntPtr CreateBitmap(int nWidth, int nHeight, uint cPlanes, uint cBitsPerPel, byte[] lpvBits);',
      '  [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr hObject);',
      '  [DllImport("user32.dll")] public static extern bool SetSystemCursor(IntPtr hcur, uint id);',
      '  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, IntPtr pvParam, uint fWinIni);',
      '  public static volatile bool WantHidden = false;',
      '  public static volatile bool ShouldQuit = false;',
      '  private static readonly uint[] CursorIds = new uint[] {',
      '    32512, 32513, 32514, 32515, 32516,',
      '    32642, 32643, 32644, 32645, 32646,',
      '    32648, 32649, 32650, 32651',
      '  };',
      '  private static IntPtr CreateBlankCursor() {',
      '    IntPtr hInst = GetModuleHandle(null);',
      '    byte[] andMask = new byte[128];',
      '    for (int i = 0; i < andMask.Length; i++) andMask[i] = 0xFF;',
      '    byte[] xorMask = new byte[128];',
      '    IntPtr hCur = CreateCursor(hInst, 0, 0, 32, 32, andMask, xorMask);',
      '    if (hCur != IntPtr.Zero) return hCur;',
      '    byte[] oneAnd = new byte[] { 0xFF, 0xFF, 0xFF, 0xFF };',
      '    byte[] oneXor = new byte[] { 0x00, 0x00, 0x00, 0x00 };',
      '    IntPtr hAnd = CreateBitmap(1, 1, 1, 1, oneAnd);',
      '    IntPtr hXor = CreateBitmap(1, 1, 1, 1, oneXor);',
      '    KIconInfo ii = new KIconInfo();',
      '    ii.fIcon = false;',
      '    ii.xHotspot = 0;',
      '    ii.yHotspot = 0;',
      '    ii.hbmMask = hAnd;',
      '    ii.hbmColor = hXor;',
      '    IntPtr hIcon = CreateIconIndirect(ref ii);',
      '    if (hAnd != IntPtr.Zero) DeleteObject(hAnd);',
      '    if (hXor != IntPtr.Zero) DeleteObject(hXor);',
      '    return hIcon;',
      '  }',
      '  public static void HideSystemCursors() {',
      '    foreach (uint id in CursorIds) {',
      '      IntPtr hCur = CreateBlankCursor();',
      '      if (hCur != IntPtr.Zero) {',
      '        SetSystemCursor(hCur, id);',
      '      }',
      '    }',
      '  }',
      '  public static void RestoreSystemCursors() {',
      '    SystemParametersInfo(0x0057, 0, IntPtr.Zero, 0);',
      '  }',
      '  public static void StartStdinReader() {',
      '    Thread t = new Thread(() => {',
      '      try {',
      '        string line;',
      '        while ((line = Console.ReadLine()) != null) {',
      '          string cmd = line.Trim().ToUpperInvariant();',
      '          if (cmd == "HIDE") WantHidden = true;',
      '          else if (cmd == "SHOW") WantHidden = false;',
      '          else if (cmd == "QUIT") { WantHidden = false; ShouldQuit = true; break; }',
      '        }',
      '      } catch {}',
      '      WantHidden = false;',
      '      ShouldQuit = true;',
      '    });',
      '    t.IsBackground = true;',
      '    t.Start();',
      '  }',
      '}',
      '"@',
      `$hwnd = [IntPtr]::new(${safeHwnd});`,
      `$parentPid = ${process.pid};`,
      `[KadrTracker]::WantHidden = ${shouldHideOsCursorNow() ? '$true' : '$false'};`,
      '[KadrTracker]::StartStdinReader();',
      '$prevLine = "";',
      '$isHidden = $false;',
      '$iter = 0;',
      'try {',
      '  while (-not [KadrTracker]::ShouldQuit) {',
      '    $want = [KadrTracker]::WantHidden;',
      '    if ($want -ne $isHidden) {',
      '      if ($want) { [KadrTracker]::HideSystemCursors(); $isHidden = $true }',
      '      else { [KadrTracker]::RestoreSystemCursors(); $isHidden = $false }',
      '    }',
      '    $iter++;',
      '    if (($iter % 20) -eq 0) {',
      '      $alive = Get-Process -Id $parentPid -ErrorAction SilentlyContinue;',
      '      if (-not $alive) { break }',
      '    }',
      '    if (([KadrTracker]::GetAsyncKeyState(0x01) -band 0x8000) -ne 0) { $down = 1 } else { $down = 0 }',
      '    $rectStr = "0|0|0|0";',
      '    if ($hwnd -ne [IntPtr]::Zero) {',
      '      $r = New-Object KRect;',
      '      $hr = [KadrTracker]::DwmGetWindowAttribute($hwnd, 9, [ref]$r, [System.Runtime.InteropServices.Marshal]::SizeOf($r));',
      '      if ($hr -ne 0) { $ok = [KadrTracker]::GetWindowRect($hwnd, [ref]$r); } else { $ok = $true; }',
      '      if ($ok -and $r.Right -gt $r.Left -and $r.Bottom -gt $r.Top) { $rectStr = "$($r.Left)|$($r.Top)|$($r.Right)|$($r.Bottom)" }',
      '    }',
      '    $line = "$down|$rectStr";',
      '    if ($line -ne $prevLine) { [Console]::Out.WriteLine($line); [Console]::Out.Flush(); $prevLine = $line; }',
      '    Start-Sleep -Milliseconds 12',
      '  }',
      '} finally {',
      '  [KadrTracker]::RestoreSystemCursors();',
      '}',
    ].join('\n');

    if (shouldHideOsCursorNow()) {
      windowsCursorMayBeHidden = true;
    }

    clickWatcherProc = spawn(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-WindowStyle',
        'Hidden',
        '-EncodedCommand',
        encodePowerShellCommand(psScript),
      ],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );

    if (clickWatcherProc.stderr) {
      clickWatcherProc.stderr.on('data', (errChunk) => {
        const msg = errChunk.toString().trim();
        if (msg) console.error('[Zoomix CursorWatcher stderr]', msg);
      });
    }

    clickWatcherProc.stdout.on('data', (chunk) => {
      const lines = chunk.toString().trim().split(/\r?\n/);
      const last = lines[lines.length - 1];
      if (!last) return;
      const parts = last.split('|');
      if (parts.length >= 5) {
        latestLeftDown = parts[0] === '1';
        const left = parseInt(parts[1], 10);
        const top = parseInt(parts[2], 10);
        const right = parseInt(parts[3], 10);
        const bottom = parseInt(parts[4], 10);
        if (right > left && bottom > top) {
          const physRect = { x: left, y: top, width: right - left, height: bottom - top };
          latestWindowPhysRect = physRect;
          try {
            latestWindowDipRect = screen.screenToDipRect(null, physRect);
          } catch {
            latestWindowDipRect = physRect;
          }
        }
      }
    });

    clickWatcherProc.on('exit', () => {
      clickWatcherProc = null;
      activeWatcherHwnd = 0;
      latestLeftDown = false;
    });
    clickWatcherProc.on('error', () => {
      clickWatcherProc = null;
      activeWatcherHwnd = 0;
      latestLeftDown = false;
      restoreWindowsSystemCursorsFallback();
    });
  } catch {
    clickWatcherProc = null;
    activeWatcherHwnd = 0;
    latestLeftDown = false;
    restoreWindowsSystemCursorsFallback();
  }
}

function stopWindowsClickWatcher() {
  const proc = clickWatcherProc;
  clickWatcherProc = null;
  activeWatcherHwnd = 0;
  latestLeftDown = false;
  latestWindowDipRect = null;
  latestWindowPhysRect = null;

  if (proc) {
    try {
      if (proc.stdin && !proc.stdin.destroyed) {
        proc.stdin.write('SHOW\nQUIT\n');
        proc.stdin.end();
      }
    } catch {
      // ignore pipe close error
    }
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill();
      } catch {
        // ignore kill error
      }
      restoreWindowsSystemCursorsFallback();
    }, 280);
  } else {
    restoreWindowsSystemCursorsFallback();
  }
}

ipcMain.handle('kadr:list-capture-sources', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 420, height: 240 },
    fetchWindowIcons: true,
  });

  return sources
    .filter((s) => !s.name.includes('Zoomix Studio Overlay'))
    .map((s) => ({
      id: s.id,
      name: s.name,
      displayId: s.display_id || '',
      isScreen: s.id.startsWith('screen:'),
      thumbnailDataUrl: s.thumbnail.toDataURL(),
      appIconDataUrl: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null,
    }));
});

ipcMain.handle('kadr:prepare-capture-target', async (_event, target) => {
  selectedCaptureTarget = target || null;
  latestWindowDipRect = null;
  latestWindowPhysRect = null;
  if (!target) {
    cursorTrackerActive = false;
    cursorTrackerPaused = false;
    desiredHideOsCursor = false;
    stopWindowsClickWatcher();
    closeOverlayWindow();
    return true;
  }
  const hwnd = target.isScreen ? 0 : parseHwndFromSourceId(target.sourceId);
  startWindowsClickWatcher(hwnd);
  if (hwnd > 0 && !target.isScreen && target.includeWindowPopups) {
    const deadline = Date.now() + 500;
    while (!latestWindowPhysRect && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
    }
  }
  return true;
});

ipcMain.handle('kadr:get-window-crop', () => {
  if (
    !selectedCaptureTarget ||
    selectedCaptureTarget.isScreen ||
    !selectedCaptureTarget.includeWindowPopups ||
    !latestWindowPhysRect ||
    !latestWindowDipRect ||
    latestWindowPhysRect.width < 20 ||
    latestWindowPhysRect.height < 20
  ) {
    return null;
  }

  const targetDisplay = screen.getDisplayMatching(latestWindowDipRect);
  let dispPhys;
  try {
    dispPhys = screen.dipToScreenRect(null, targetDisplay.bounds);
  } catch {
    const sf = targetDisplay.scaleFactor || 1;
    dispPhys = {
      x: Math.round(targetDisplay.bounds.x * sf),
      y: Math.round(targetDisplay.bounds.y * sf),
      width: Math.round(targetDisplay.bounds.width * sf),
      height: Math.round(targetDisplay.bounds.height * sf),
    };
  }

  const clampedLeft = Math.max(dispPhys.x, latestWindowPhysRect.x);
  const clampedTop = Math.max(dispPhys.y, latestWindowPhysRect.y);
  const clampedRight = Math.min(
    dispPhys.x + dispPhys.width,
    latestWindowPhysRect.x + latestWindowPhysRect.width
  );
  const clampedBottom = Math.min(
    dispPhys.y + dispPhys.height,
    latestWindowPhysRect.y + latestWindowPhysRect.height
  );

  const cropW = clampedRight - clampedLeft;
  const cropH = clampedBottom - clampedTop;
  if (cropW < 20 || cropH < 20) return null;

  return {
    x: Math.max(0, Math.min(1, (clampedLeft - dispPhys.x) / Math.max(1, dispPhys.width))),
    y: Math.max(0, Math.min(1, (clampedTop - dispPhys.y) / Math.max(1, dispPhys.height))),
    width: Math.max(0.02, Math.min(1, cropW / Math.max(1, dispPhys.width))),
    height: Math.max(0.02, Math.min(1, cropH / Math.max(1, dispPhys.height))),
    pixelWidth: cropW,
    pixelHeight: cropH,
  };
});

ipcMain.handle('kadr:update-overlay-config', (_event, cursorConfig) => {
  latestCursorConfig = cursorConfig || null;
  desiredHideOsCursor = isCustomCursorConfig(latestCursorConfig);
  syncWindowsCursorVisibilityFlag();
  if (overlayWin && !overlayWin.isDestroyed() && latestCursorConfig) {
    overlayWin.webContents.send('kadr:overlay-config', latestCursorConfig);
  }
  return true;
});

ipcMain.handle('kadr:start-cursor-tracker', (_event, cursorConfig) => {
  cursorTrackerActive = true;
  cursorTrackerPaused = false;
  latestCursorConfig = cursorConfig || latestCursorConfig;
  desiredHideOsCursor = isCustomCursorConfig(latestCursorConfig);
  const hwnd = parseHwndFromSourceId(selectedCaptureTarget?.sourceId);
  startWindowsClickWatcher(hwnd);
  syncWindowsCursorVisibilityFlag();
  createOrShowOverlayWindow(latestCursorConfig);
  return true;
});

ipcMain.handle('kadr:set-cursor-paused', (_event, paused) => {
  cursorTrackerPaused = Boolean(paused);
  syncWindowsCursorVisibilityFlag();
  if (overlayWin && !overlayWin.isDestroyed()) {
    if (cursorTrackerPaused) {
      overlayWin.hide();
    } else if (cursorTrackerActive) {
      overlayWin.showInactive();
    }
  }
  return true;
});

ipcMain.handle('kadr:stop-cursor-tracker', () => {
  cursorTrackerActive = false;
  cursorTrackerPaused = false;
  desiredHideOsCursor = false;
  stopWindowsClickWatcher();
  closeOverlayWindow();
  return true;
});

ipcMain.handle('kadr:get-cursor', () => {
  const pt = screen.getCursorScreenPoint();
  if (
    selectedCaptureTarget &&
    !selectedCaptureTarget.isScreen &&
    latestWindowDipRect &&
    latestWindowDipRect.width > 10 &&
    latestWindowDipRect.height > 10
  ) {
    const { x, y, width, height } = latestWindowDipRect;
    return {
      x: Math.max(0, Math.min(1, (pt.x - x) / Math.max(1, width))),
      y: Math.max(0, Math.min(1, (pt.y - y) / Math.max(1, height))),
      leftDown: latestLeftDown,
    };
  }

  const bounds = getTargetDisplayBounds(pt);
  return {
    x: Math.max(0, Math.min(1, (pt.x - bounds.x) / Math.max(1, bounds.width))),
    y: Math.max(0, Math.min(1, (pt.y - bounds.y) / Math.max(1, bounds.height))),
    leftDown: latestLeftDown,
  };
});

async function createWindow() {
  const distDir = resolveDistDir();
  const { server, port } = await startStaticServer(distDir);
  staticServer = server;

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#0B0D12',
    title: 'Zoomix Studio',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  // Enable getDisplayMedia() inside Electron desktop window with selected window/screen target
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
      });

      let matched = null;
      if (
        selectedCaptureTarget &&
        !selectedCaptureTarget.isScreen &&
        selectedCaptureTarget.includeWindowPopups &&
        latestWindowDipRect &&
        latestWindowDipRect.width > 20 &&
        latestWindowDipRect.height > 20
      ) {
        const targetDisplay = screen.getDisplayMatching(latestWindowDipRect);
        matched =
          sources.find(
            (s) => s.id.startsWith('screen:') && String(s.display_id) === String(targetDisplay.id)
          ) || sources.find((s) => s.id.startsWith('screen:')) || null;
      }

      if (!matched) {
        matched =
          (selectedCaptureTarget?.sourceId &&
            sources.find((s) => s.id === selectedCaptureTarget.sourceId)) ||
          sources[0];
      }

      if (!matched) {
        callback({});
        return;
      }

      const wantAudio =
        selectedCaptureTarget?.includeSystemAudio !== undefined
          ? Boolean(selectedCaptureTarget.includeSystemAudio)
          : Boolean(request.audioRequested);

      callback(wantAudio ? { video: matched, audio: 'loopback' } : { video: matched });
    } catch {
      callback({});
    }
  });

  let allowWindowClose = false;
  let closeFlushStarted = false;

  win.on('close', (event) => {
    if (allowWindowClose) {
      stopWindowsClickWatcher();
      closeOverlayWindow();
      return;
    }

    event.preventDefault();
    if (closeFlushStarted) return;
    closeFlushStarted = true;

    const finalizeClose = () => {
      if (allowWindowClose) return;
      allowWindowClose = true;
      stopWindowsClickWatcher();
      closeOverlayWindow();
      if (!win.isDestroyed()) {
        win.close();
      }
    };

    const fallbackTimer = setTimeout(() => {
      ipcMain.removeListener('kadr:app-close-ready', onReady);
      finalizeClose();
    }, 600);

    const onReady = () => {
      clearTimeout(fallbackTimer);
      finalizeClose();
    };

    ipcMain.once('kadr:app-close-ready', onReady);
    try {
      if (!win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
        win.webContents.send('kadr:app-before-close');
      } else {
        clearTimeout(fallbackTimer);
        ipcMain.removeListener('kadr:app-close-ready', onReady);
        finalizeClose();
      }
    } catch {
      clearTimeout(fallbackTimer);
      ipcMain.removeListener('kadr:app-close-ready', onReady);
      finalizeClose();
    }
  });

  win.on('closed', () => {
    cursorTrackerActive = false;
    desiredHideOsCursor = false;
    stopWindowsClickWatcher();
    closeOverlayWindow();
    restoreWindowsSystemCursorsFallback(true);
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  win.loadURL(`http://127.0.0.1:${port}`);
}

app.whenReady().then(() => {
  restoreWindowsSystemCursorsFallback(true);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  cursorTrackerActive = false;
  desiredHideOsCursor = false;
  stopWindowsClickWatcher();
  closeOverlayWindow();
});

app.on('will-quit', () => {
  cursorTrackerActive = false;
  desiredHideOsCursor = false;
  restoreWindowsSystemCursorsFallback();
});

process.on('SIGINT', () => {
  cursorTrackerActive = false;
  desiredHideOsCursor = false;
  stopWindowsClickWatcher();
  restoreWindowsSystemCursorsFallback();
  app.quit();
});

process.on('SIGTERM', () => {
  cursorTrackerActive = false;
  desiredHideOsCursor = false;
  stopWindowsClickWatcher();
  restoreWindowsSystemCursorsFallback();
  app.quit();
});

app.on('window-all-closed', () => {
  cursorTrackerActive = false;
  desiredHideOsCursor = false;
  stopWindowsClickWatcher();
  closeOverlayWindow();
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
