// main.js —— 诊断 + 修复版
// 目标：让"看似卡住"的透明置顶窗口变得可观测、可定位，并修正加载路径与置顶层级问题
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");

// ★ 调试开关：想看窗口是否正常渲染时，把 DEBUG_VISIBLE 设为 true
// 会临时关掉透明/无边框/鼠标穿透，弹出一个普通可见窗口来验证页面是否加载成功
const DEBUG_VISIBLE = false;

function createWin() {
  const win = new BrowserWindow({
    width: 1920,
    height: 1080,
    frame: !DEBUG_VISIBLE,           // 调试时显示标题栏
    transparent: !DEBUG_VISIBLE,     // 调试时改为不透明
    backgroundColor: DEBUG_VISIBLE ? "#1a1a2e" : "#00000000",
    alwaysOnTop: true,
    skipTaskbar: !DEBUG_VISIBLE,     // 调试时出现在任务栏
    resizable: false,
    show: false,                     // 先隐藏，等渲染就绪再显示，避免白/黑屏闪烁
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  // 需要鼠标点击推进和文字扰动：不再让窗口穿透鼠标
  win.setIgnoreMouseEvents(false);

  // ★ 关键修正 1：用 __dirname 绝对路径加载，杜绝"相对工作目录找不到 index.html"导致的空白/无内容
  const htmlPath = path.join(__dirname, "index.html");
  win.loadFile(htmlPath).then(() => {
    console.log("[main] loadFile 已发出请求：", htmlPath);
  });

  // ★ 关键修正 2：页面渲染成功 / 失败都打印日志，终端不再是"一片安静"
  win.webContents.on("did-finish-load", () => {
    console.log("[main] 页面加载完成 ✓  地址 =", win.webContents.getURL());
  });
  win.webContents.on("did-fail-load", (e, code, desc, url) => {
    console.error("[main] 页面加载失败 ✗  code =", code, desc, "url =", url);
  });
  win.webContents.on("render-process-gone", (e, details) => {
    console.error("[main] 渲染进程崩溃：", details);
  });
  // 捕获页面里的 JS 报错（Three.js 抛错也能在这里看到）
  win.webContents.on("console-message", (e, level, message, line, source) => {
    if (level >= 2) console.error("[renderer]", source + ":" + line, message);
  });

  // 等首帧渲染出来再显示窗口，透明置顶窗口在 Windows 上尤其需要这一步
  win.once("ready-to-show", () => {
    console.log("[main] ready-to-show，准备显示窗口");
    win.show();
    // ★ 关键修正 3：Windows 上透明窗口的置顶层级用 screen-saver 才稳定，
    // 普通 true 容易被其它顶层窗口压住或透明合成异常
    win.setAlwaysOnTop(true, "screen-saver");
    win.focusable = true;
  });

  // 调试时打开 DevTools，方便看前端 console 与网络
  if (DEBUG_VISIBLE) win.webContents.openDevTools();

  win.on("closed", () => console.log("[main] 窗口已关闭"));
}

ipcMain.on("wish-close", (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) win.close();
});

app.whenReady().then(() => {
  console.log("[main] app ready，Electron", process.versions.electron, "启动中…");
  createWin();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWin();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("ready", () => {
  // 兼容极少数旧环境：透明窗口需关闭 GPU 透明相关抖动时可取消下行注释
  // app.commandLine.appendSwitch("disable-gpu-compositing");
});
