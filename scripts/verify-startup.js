const assert = require("node:assert/strict");
const { APP_ID, createStartup, launchIntent } = require("../src/main/startup");
const { build } = require("../package.json");

// A deterministic login-item host. Never call the Windows registry in tests.
const installed = "C:\\Program Files\\Class Island\\Class Island.exe";
const portable = "D:\\课程 课表\\ClassIsland.exe";
const runtime = { platform: "win32", execPath: installed, env: {} };
const wrapper = {
  ...runtime,
  execPath: "C:\\Temp\\extracted\\Class Island.exe",
  env: { PORTABLE_EXECUTABLE_FILE: portable, PORTABLE_EXECUTABLE_DIR: "D:\\课程 课表" }
};

function loginHost() {
  return {
    isPackaged: true,
    reads: [],
    writes: [],
    getLoginItemSettings(options) {
      this.reads.push(options);
      const own = this.item?.path === options.path ? this.item : null;
      return {
        openAtLogin: Boolean(own?.openAtLogin),
        // A second HKLM entry for the same binary must not mask our disabled entry.
        executableWillLaunchAtLogin: true,
        launchItems: [
          { name: APP_ID, scope: "machine", enabled: true },
          ...(own ? [{ name: own.name, scope: "user", enabled: own.enabled }] : [])
        ]
      };
    },
    setLoginItemSettings(update) {
      this.writes.push(update);
      this.item = update.openAtLogin ? update : null;
    }
  };
}

assert.equal(APP_ID, build.appId);
assert.equal(launchIntent([]), "widget");
assert.equal(launchIntent(["ClassIsland.exe", "--hidden-start"]), "background");
assert.equal(launchIntent(["--hidden-start", "--manager"]), "manager");
assert.equal(launchIntent(["--original-process-start-time=1", "--manager"]), "manager");

for (const [processInfo, expected] of [[runtime, installed], [wrapper, portable]]) {
  const host = loginHost();
  const startup = createStartup(host, processInfo, (file) => file === expected);
  assert.equal(startup.read(false).state, "off");
  assert.equal(startup.read(true).state, "missing");
  assert.equal(host.writes.length, 0);
  assert.equal(startup.set(true).enabled, true);
  assert.deepEqual(host.writes, [{
    name: "cn.classisland.schedule.widget", path: expected, args: ["--hidden-start"], openAtLogin: true, enabled: true
  }]);
  assert.deepEqual(host.reads.at(-1), { path: expected, args: ["--hidden-start"] });
  host.item.enabled = false;
  assert.equal(startup.read(true).state, "disabled");
  assert.equal(startup.read(true).enabled, false);
  assert.equal(host.writes.length, 1);
  assert.equal(startup.set(true).state, "enabled");
  assert.equal(startup.set(false).state, "off");
  assert.equal(host.writes.at(-1).openAtLogin, false);
  assert.equal(host.item, null);
  assert.throws(() => startup.set("false"), /无效/);
}

for (const [processInfo, packaged] of [
  [runtime, false],
  [{ ...runtime, platform: "linux" }, true],
  [{ ...wrapper, env: { PORTABLE_EXECUTABLE_DIR: "D:\\移动" } }, true],
  [{ ...wrapper, env: { PORTABLE_EXECUTABLE_FILE: "ClassIsland.exe" } }, true],
  [{ ...wrapper, env: { PORTABLE_EXECUTABLE_FILE: "D:\\test.cmd" } }, true],
  [{ ...wrapper, env: { ...wrapper.env, PORTABLE_EXECUTABLE_DIR: "D:\\Other" } }, true]
]) {
  const host = loginHost();
  host.isPackaged = packaged;
  const startup = createStartup(host, processInfo);
  assert.equal(startup.read(true).available, false);
  assert.throws(() => startup.set(true));
  assert.equal(host.reads.length + host.writes.length, 0);
}

const moved = loginHost();
assert.throws(() => createStartup(moved, wrapper, () => false).set(true), /已移动/);
assert.equal(moved.writes.length, 0);
const blocked = loginHost();
blocked.setLoginItemSettings = () => {}; // Simulate a silently ignored write.
assert.throws(() => createStartup(blocked, runtime, () => true).set(true), /未按预期更新/);
const denied = loginHost();
denied.getLoginItemSettings = () => { throw new Error("mock read denial"); };
const warn = console.warn;
const warnings = [];
try {
  console.warn = (...args) => warnings.push(args.join(" "));
  assert.equal(createStartup(denied, runtime).read(true).state, "error");
} finally {
  console.warn = warn;
}
assert.match(warnings[0], /mock read denial/);
assert.equal(denied.writes.length, 0);

console.log("Startup checks passed: installed/portable paths, explicit opt-in, Windows overrides, errors and launch intents.");
