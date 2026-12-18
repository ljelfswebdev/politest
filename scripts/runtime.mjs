// npm may be started in a shell still using Node 18. Select this checkout's
// pinned nvm installation locally without changing the user's shell or aliases.
import { readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join, dirname, delimiter } from "node:path";
const pin = readFileSync(new URL("../.nvmrc", import.meta.url), "utf8").trim();
const [major, minor] = process.versions.node.split(".").map(Number);
let node = process.execPath;
if (major < 22 || (major === 22 && minor < 13) || !globalThis.crypto?.subtle) {
  const installed = join(
    process.env.NVM_DIR || join(homedir(), ".nvm"),
    "versions",
    "node",
    "v" + pin,
    "bin",
    "node",
  );
  if (!existsSync(installed) || installed === node) {
    console.error(
      "Politest · Node " + process.version + " · usa Node " + pin + " (nvm install && nvm use).",
    );
    process.exit(1);
  }
  node = installed;
  console.log("Politest · Node " + process.version + " → " + pin + " (nvm)");
}
const child = spawn(node, process.argv.slice(2), {
  stdio: "inherit",
  env: { ...process.env, PATH: dirname(node) + delimiter + process.env.PATH },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", (err) => {
  console.error(err.code);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1);
});
