// Vite collects JS package licenses. Include the project and the Rust crates linked into WASM.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const metadata = JSON.parse(execFileSync("cargo", [
  "metadata", "--locked", "--format-version", "1", "--filter-platform", "wasm32-unknown-unknown",
], { encoding: "utf8" }));
const notices = [["Logic Grids", readFileSync("LICENSE", "utf8")]];
for (const pkg of metadata.packages) {
  if (metadata.workspace_members.includes(pkg.id)) continue;
  if (!pkg.license?.split(" OR ").includes("MIT")) {
    throw new Error(`Review the license for ${pkg.name} before bundling it`);
  }
  const license = readFileSync(join(dirname(pkg.manifest_path), "LICENSE-MIT"), "utf8");
  notices.push([`${pkg.name} ${pkg.version}`, license]);
}
for (const [name, text] of notices) {
  appendFileSync("apps/web/dist/licenses.md", `\n## ${name}\n\n${text.trim()}\n`);
}
