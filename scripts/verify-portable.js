const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { addPortableCleanup } = require("./build-windows");

const lib = path.dirname(require.resolve("app-builder-lib/package.json"));
const template = fs.readFileSync(path.join(lib, "templates/nsis/portable.nsi"), "utf8");
for (const eol of ["\r\n", "\n"]) {
  const source = template.replace(/\r?\n/g, eol);
  const output = addPortableCleanup(source);
  const extra = output.slice(output.lastIndexOf("RMDir /r $INSTDIR") + "RMDir /r $INSTDIR".length);
  assert.match(extra, /!ifdef UNPACK_DIR_NAME\s+!error/);
  assert.match(extra, /StrCmp \$INSTDIR "\$PLUGINSDIR\\app" 0 islandCleanupDone/);
  assert.deepEqual(extra.match(/^\s*(?:Delete|RMDir) .+$/gm).map(line => line.trim()), [
    'Delete "$PLUGINSDIR\\app\\${APP_EXECUTABLE_FILENAME}"',
    'RMDir "$PLUGINSDIR\\app"'
  ]);
  assert.doesNotMatch(extra, /\/REBOOTOK|SetErrorLevel|\$TEMP/i);
  assert.throws(() => addPortableCleanup(output), /Recheck/);
}
assert.throws(() => addPortableCleanup(template.replaceAll("$PLUGINSDIR", "$TEMP")), /Recheck/);
console.log("Portable template: per-launch cleanup, LF/CRLF and drift guards passed.");
