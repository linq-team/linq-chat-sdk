// Sets up a bot in an empty folder the way the README says, with the README's own command and code.
// Usage: node e2e/install.mjs <new folder> [version]
// Without a version it installs this checkout, so run `pnpm build` first. With one, such as "latest",
// it installs that published version and uses the README that came with it.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const adapter = path.resolve(import.meta.dirname, "..");
const [folder, version] = process.argv.slice(2);
const bot = path.resolve(folder);
const name = "@linqapp/chat-sdk-adapter";
const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

await mkdir(bot);
await writeFile(path.join(bot, "package.json"), '{ "private": true, "type": "module" }\n');
let wanted = `${name}@${version}`;
if (!version) {
  const [{ filename }] = JSON.parse(
    run("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", bot], adapter),
  );
  wanted = "./" + filename;
}
let readme = await readFile(path.join(adapter, "README.md"), "utf8");
if (version) {
  run("npm", ["pack", wanted, "--silent"], bot);
  run("sh", ["-c", "tar xzf ./*.tgz package/README.md && rm ./*.tgz"], bot);
  readme = await readFile(path.join(bot, "package/README.md"), "utf8");
}
const code = (heading, language) =>
  [
    ...readme
      .split(`\n## ${heading}\n`)[1]
      .split("\n## ")[0]
      .matchAll(new RegExp("```" + language + "\n(.*?)```", "gs")),
  ].map(([, block]) => block);

const [install] = code("Install", "bash");
const packages = /^npm install (.+)$/m.exec(install)[1].split(" ");
const args = packages.map((wantedByReadme) => (wantedByReadme === name ? wanted : wantedByReadme));
run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--silent", ...args], bot);
await writeFile(path.join(bot, "readme-bot.ts"), code("Quick start", "ts").join("\n"));
for (const file of ["echo-bot.mjs", "serve.mjs"])
  await copyFile(path.join(import.meta.dirname, file), path.join(bot, file));
console.log("Installed " + args.join(" "));
