// Run the native TypeScript 7 compiler against a test suite's Yarn PnP graph.
// Load both packages from the suite so its lockfile selects the compiler.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const load = createRequire(path.resolve("package.json"));
const { API, formatDiagnostics, sortAndDeduplicateDiagnostics } = load("typescript/sync");
const { serverFS } = load("typescript/fs");

// PnPify exposes the dependency tree to Node's fs without installing node_modules.
// Keep virtual paths intact so imports inside dependencies resolve their own peers.
load("@yarnpkg/pnpify").patchFs();
const api = new API({
  fs: {
    fileExists: file => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false,
    directoryExists: dir => fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false,
    readFile(file) {
      try {
        return fs.readFileSync(file, "utf8");
      } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
      }
    },
    realpath: serverFS.identity,
    getAccessibleEntries: serverFS.useOS,
    stat: serverFS.useOS,
    writeFile: serverFS.useOS,
    removeFile: serverFS.useOS,
  },
});

try {
  const config = path.resolve("tsconfig.json");
  const snapshot = api.createSnapshot({ openProjects: [config] });
  const { program } = snapshot.getConfiguredProject(config);
  const diagnostics = sortAndDeduplicateDiagnostics([
    ...program.getConfigFileParsingDiagnostics(),
    ...program.getProgramDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getGlobalDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ]);
  if (diagnostics.length) {
    console.error(formatDiagnostics(diagnostics, {
      getCurrentDirectory: process.cwd,
      getCanonicalFileName: name => name,
      getNewLine: () => "\n",
    }));
    process.exitCode = 1;
  }
} finally {
  api.close();
}
