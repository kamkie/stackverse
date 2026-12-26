// Let the native TypeScript compiler read dependencies from Yarn PnP archives.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import console from "node:console";
import { API, formatDiagnostics, sortAndDeduplicateDiagnostics } from "@typescript/native/sync";
import { serverFS } from "@typescript/native/fs";
import { patchFs } from "@yarnpkg/pnpify";

patchFs();
const api = new API({
    fs: {
        fileExists: (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false,
        directoryExists: (dir) => fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false,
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
    let diagnostics = sortAndDeduplicateDiagnostics([
        ...program.getConfigFileParsingDiagnostics(),
        ...program.getProgramDiagnostics(),
        ...program.getSyntacticDiagnostics(),
        ...program.getGlobalDiagnostics(),
        ...program.getSemanticDiagnostics(),
    ]);
    if (!diagnostics.length && process.argv.includes("--emit")) {
        const result = program.emit();
        diagnostics = result.diagnostics;
        if (result.emitSkipped) process.exitCode = 1;
    }
    if (diagnostics.length) {
        console.error(
            formatDiagnostics(diagnostics, {
                getCurrentDirectory: process.cwd,
                getCanonicalFileName: (name) => name,
                getNewLine: () => "\n",
            }),
        );
        process.exitCode = 1;
    }
} finally {
    api.close();
}
