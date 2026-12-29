// Called by verify-installed.ps1 only in an ephemeral Windows CI profile.
// Electron hosts the probe; production startup.js chooses and checks the target.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
if (process.env.GITHUB_ACTIONS !== "true" || process.env.RUNNER_ENVIRONMENT !== "github-hosted" ||
    process.platform !== "win32" || !process.versions.electron) {
  throw new Error("Disposable GitHub-hosted Windows runner required");
}

const { app } = require("electron");
const { APP_ID, createStartup } = require("../src/main/startup");

app.whenReady().then(() => {
  const [executable, action] = process.argv.slice(-2);
  assert.ok(["enable", "disable"].includes(action));
  const relative = path.relative(process.env.LOCALAPPDATA, fs.realpathSync(executable));
  assert.ok(!relative.startsWith("..") && !path.isAbsolute(relative));
  assert.equal(path.basename(executable), "Class Island.exe");
  app.setAppUserModelId(APP_ID);
  const host = {
    isPackaged: true,
    getLoginItemSettings: options => app.getLoginItemSettings(options),
    setLoginItemSettings: options => app.setLoginItemSettings(options)
  };
  const startup = createStartup(host, { execPath: executable, env: {}, platform: "win32" });
  const enabled = action === "enable";
  const result = startup.set(enabled);
  assert.equal(result.enabled, enabled);
  console.log("Login item readback:", result.state);
  app.exit(0);
}).catch(error => {
  console.error(error);
  app.exit(1);
});
