const { build, Platform, Arch } = require("electron-builder");
const manifest = require("../package.json");

const targets = process.argv.includes("--dir")
  ? ["dir"]
  : manifest.build.win.target.map(({ target }) => target);
const cache = process.env.electron_config_cache || process.env.ELECTRON_CACHE;

// In pinned builder 26.18.0, unpackDirName=true omits UNPACK_DIR_NAME and
// gives each portable launch its own $PLUGINSDIR. Retest on builder upgrades.
// Reuse the cache used by the Electron CLI without changing the user's profile.
// Publication is always a separate, explicit step in the tagged release job.
build({
  targets: Platform.WINDOWS.createTarget(targets, Arch.x64),
  publish: "never",
  config: cache ? { electronDownload: { cache } } : {}
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
