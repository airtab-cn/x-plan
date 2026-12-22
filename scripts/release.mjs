import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

const read = (path) => readFileSync(path, "utf8").trim();
const config = JSON.parse(read("src-tauri/tauri.conf.json"));
const { version } = config;
if (
  version !== JSON.parse(read("package.json")).version ||
  version !== read("src-tauri/Cargo.toml").match(/^version = "(.+)"$/m)?.[1]
) {
  throw Error("请统一 package.json、Cargo.toml 和 tauri.conf.json 中的版本号");
}

if (!process.argv.includes("--from-builds")) {
  const env = {
    ...process.env,
    PATH: [
      join(homedir(), ".cargo/bin"),
      "/opt/homebrew/opt/llvm@21/bin",
      "/opt/homebrew/opt/lld@21/bin",
      process.env.PATH,
    ].join(":"),
    TAURI_SIGNING_PRIVATE_KEY:
      process.env.TAURI_SIGNING_PRIVATE_KEY || join(homedir(), ".tauri/x-plan.key"),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? "",
  };
  const build = (...args) =>
    execFileSync("tauri", ["build", "--ci", ...args], { env, stdio: "inherit" });
  build(
    "--target",
    "universal-apple-darwin",
    "--bundles",
    "app,dmg",
    "--config",
    JSON.stringify({ bundle: { macOS: { signingIdentity: env.APPLE_SIGNING_IDENTITY || "-" } } }),
  );
  build("--runner", "cargo-xwin", "--target", "x86_64-pc-windows-msvc", "--bundles", "nsis");
}

const mac = "src-tauri/target/universal-apple-darwin/release/bundle";
const win = "src-tauri/target/x86_64-pc-windows-msvc/release/bundle";
const dmg = `${mac}/dmg/X-Plan_${version}_universal.dmg`;
const archive = `${mac}/macos/X-Plan.app.tar.gz`;
const exe = `${win}/nsis/X-Plan_${version}_x64-setup.exe`;
const repo = config.plugins.updater.endpoints[0].split("/releases/")[0];
function artifact(path) {
  const signature = read(path + ".sig");
  const lines = Buffer.from(signature, "base64").toString().split(/\r?\n/);
  const comment = lines.find((line) => line.startsWith("trusted comment:"));
  if (!comment?.split("\t").includes("version:" + version)) {
    throw Error(`${path} 的更新签名未包含正确的版本号`);
  }
  return { url: `${repo}/releases/download/v${version}/${basename(path)}`, signature };
}
const darwin = artifact(archive);
const platforms = {
  "darwin-aarch64": darwin,
  "darwin-x86_64": darwin,
  "windows-x86_64": artifact(exe),
};
const out = join("output/releases", version);
mkdirSync(out, { recursive: true });
for (const path of [dmg, archive, archive + ".sig", exe, exe + ".sig"]) {
  copyFileSync(path, join(out, basename(path)));
}
const manifest = JSON.stringify({ version, platforms }, null, 2) + "\n";
writeFileSync(join(out, "latest.json"), manifest);
mkdirSync(join(out, "gitee"), { recursive: true });
writeFileSync(join(out, "gitee/latest.json"), manifest.replaceAll(repo, "https://gitee.com/lytcreate/x-plan"));
const checksums = [dmg, exe, archive].map((path) => {
  const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
  return `${hash}  ${basename(path)}`;
});
writeFileSync(join(out, "SHA256SUMS.txt"), checksums.join("\n") + "\n");
console.log(`已生成 v${version} 发布文件及两份更新清单，见 ${out}`);
