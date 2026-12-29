const { contextBridge, ipcRenderer } = require("electron");

function on(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("classIsland", {
  paddedWidget: true,
  getData: () => ipcRenderer.invoke("data:get"),
  saveCourses: (courses) => ipcRenderer.invoke("schedule:save", courses),
  addNote: (note) => ipcRenderer.invoke("note:add", note),
  deleteNote: (id) => ipcRenderer.invoke("note:delete", id),
  updateSettings: (settings) => ipcRenderer.invoke("settings:update", settings),
  chooseImage: () => ipcRenderer.invoke("image:choose"),
  recognizeImage: (imagePath) => ipcRenderer.invoke("ocr:recognize", imagePath),
  openManager: (section) => ipcRenderer.invoke("manager:open", section),
  closeManager: () => ipcRenderer.invoke("manager:close"),
  toggleManagerMaximize: () => ipcRenderer.invoke("manager:maximize"),
  hideWidget: () => ipcRenderer.invoke("widget:hide"),
  setWidgetMode: (mode) => ipcRenderer.invoke("widget:mode", mode),
  testNotification: () => ipcRenderer.invoke("notification:test"),
  getShortcutStatus: () => ipcRenderer.invoke("shortcuts:status"),
  onDataChanged: (callback) => on("data:changed", callback),
  onOcrProgress: (callback) => on("ocr:progress", callback),
  onManagerSection: (callback) => on("manager:section", callback),
  onWidgetAlert: (callback) => on("widget:alert", callback),
  onWidgetHover: (callback) => on("widget:hover", callback),
  onShortcutStatus: (callback) => on("shortcuts:status", callback)
});
