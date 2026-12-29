const fs = require("node:fs");
const path = require("node:path").win32;

const APP_ID = "cn.classisland.schedule.widget";

function status(state, message) {
  return {
    state,
    message,
    enabled: state === "enabled",
    available: state !== "unavailable" && state !== "error"
  };
}

// The portable wrapper deletes process.execPath on exit. Register the actual
// launcher, never a transient copy, the development electron.exe, or a script.
function startupTarget(app, runtime) {
  if (runtime.platform !== "win32" || !app.isPackaged) return null;
  const { PORTABLE_EXECUTABLE_FILE: file, PORTABLE_EXECUTABLE_DIR: dir } = runtime.env;
  const target = file || (dir ? null : runtime.execPath);
  if (!target || !/^[a-z]:[\\/][^"\0\r\n]+\.exe$/i.test(target)) return null;
  if (dir && path.relative(dir, path.dirname(target))) return null;
  return { path: path.normalize(target), args: ["--hidden-start"] };
}

function createStartup(app, runtime = process, isFile = (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
  const target = startupTarget(app, runtime);

  function read(requested) {
    if (!target) return status("unavailable", "请从本机的 Windows 安装版或便携版启动。");
    try {
      const login = app.getLoginItemSettings(target);
      // Another Run item can have the same path but a different name/scope.
      // A system-disabled item can also have openAtLogin === true.
      const own = login.launchItems?.find((item) => item.name === APP_ID && item.scope === "user");
      if (own || login.openAtLogin) {
        const active = own?.enabled ?? login.executableWillLaunchAtLogin;
        if (!active) return status("disabled", "Windows 已禁用启动项；打开开关可重新启用。");
        return status("enabled", login.openAtLogin
          ? "登录 Windows 后在托盘运行，到点再显示提醒。"
          : "登录时会启动；关闭再开启可恢复后台启动。");
      }
      if (requested) return status("missing", "未找到当前程序的启动项，移动或升级后请重新开启。");
      return status("off", "开启后登录 Windows 时自动在托盘运行。");
    } catch (error) {
      console.warn("读取开机启动状态失败：", error.message);
      return status("error", "读取启动项失败，请检查 Windows 启动应用设置。");
    }
  }

  // Only a deliberate switch action calls this. Merely launching, saving a
  // course or changing a theme must not override Windows' Startup Apps panel.
  function set(enabled) {
    if (typeof enabled !== "boolean") throw new TypeError("开机启动选项无效。");
    const before = read(false);
    if (!before.available) throw new Error(before.message);
    if (enabled && !isFile(target.path)) throw new Error("程序已移动，请在新位置重新打开后再设置。");
    app.setLoginItemSettings({ ...target, name: APP_ID, openAtLogin: enabled, enabled });
    const after = read(enabled);
    if (after.state !== (enabled ? "enabled" : "off")) {
      throw new Error("启动项未按预期更新，请检查 Windows 设置 → 应用 → 启动。");
    }
    return after;
  }

  return { read, set };
}

function launchIntent(argv) {
  if (argv.includes("--manager")) return "manager";
  return argv.includes("--hidden-start") ? "background" : "widget";
}

module.exports = { APP_ID, createStartup, launchIntent };
