const { contextBridge, ipcRenderer } = require("electron");
const fs = require("fs");
const path = require("path");

let texts = null;
try {
  texts = JSON.parse(
    fs.readFileSync(path.join(__dirname, "wish-text.json"), "utf8"),
  );
} catch (err) {
  console.warn("[preload] wish-text.json not loaded", err);
}

contextBridge.exposeInMainWorld("wishApp", {
  texts,
  close: () => ipcRenderer.send("wish-close"),
});
