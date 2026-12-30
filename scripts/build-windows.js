const fs = require("node:fs");
const path = require("node:path");
const { build, Platform, Arch, WinPackager } = require("electron-builder");
const manifest = require("../package.json");

// Builder 26.18.0 ignores nsis.include for portable targets. Extend only the
// in-memory portable template, failing closed if its cleanup contract changes.
function addPortableCleanup(source) {
  const end = /(SetOutPath \$EXEDIR\s+RMDir \/r \$INSTDIR)(\s+SectionEnd\s*)$/;
  if (manifest.build.portable.unpackDirName !== true ||
      !source.includes('StrCpy $INSTDIR "$PLUGINSDIR\\app"') || !end.test(source)) {
    throw new Error("Recheck the electron-builder per-launch portable template before building.");
  }
  const extra = fs.readFileSync(path.join(__dirname, "../build/portable-cleanup.nsh"), "utf8");
  return source.replace(end, (_, cleanup, tail) => cleanup + "\n" + extra + tail);
}

class IslandWinPackager extends WinPackager {
  createTargets(targets, mapper) {
    super.createTargets(targets, (name, factory) => {
      if (name !== "portable") return mapper(name, factory);
      return mapper(name, (outDir) => {
        const target = factory(outDir);
        const generate = target.computeFinalScript.bind(target);
        target.computeFinalScript = (source, ...args) => generate(addPortableCleanup(source), ...args);
        return target;
      });
    });
  }
}

if (require.main === module) {
  const targets = process.argv.includes("--dir")
    ? ["dir"]
    : manifest.build.win.target.map(({ target }) => target);
  const cache = process.env.electron_config_cache || process.env.ELECTRON_CACHE;
  // Reuse Electron's download cache. Only the tagged release job publishes.
  build({
    targets: Platform.WINDOWS.createTarget(targets, Arch.x64),
    platformPackagerFactory: (info) => new IslandWinPackager(info),
    publish: "never",
    config: cache ? { electronDownload: { cache } } : {}
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { addPortableCleanup };
