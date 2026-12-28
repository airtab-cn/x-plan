# X-Plan 发布指南

## 准备

在 Mac 上安装 Node.js、Xcode 命令行工具、Rust、cargo-xwin、LLVM、LLD 和 NSIS。准备 macOS 两种架构及 Windows x64 的 Rust 目标。

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin x86_64-pc-windows-msvc
npm ci
```

正式更新必须使用与客户端内置公钥配对的 [Tauri 更新签名密钥](https://v2.tauri.app/plugin/updater/)。可将私钥保存在项目外的 ~/.tauri/x-plan.key，或用 TAURI_SIGNING_PRIVATE_KEY 指定路径。有口令时设置 TAURI_SIGNING_PRIVATE_KEY_PASSWORD。密钥需单独加密备份。独立分支自行发布时请更换公钥、仓库地址和应用标识。

## 构建和检查

1. 运行 `npm version <新版本号> --no-git-tag-version`，同步修改 src-tauri/Cargo.toml 的包版本和 src-tauri/tauri.conf.json 的应用版本。保持备份格式版本独立。
2. 运行 `npm run build` 和 `cargo test --locked --manifest-path src-tauri/Cargo.toml`。如果刚改过 Cargo.toml，先运行一次不带 --locked 的测试刷新 Cargo.lock。
3. 运行 `npm run release`。脚本在 output/releases/版本号/ 下生成完整的安装包、签名和两个发布源的更新清单，不会自动上传。
4. 核对两个平台的安装包、SHA-256、签名、版本和旧数据兼容性。应用内更新签名和操作系统代码签名独立。正式分发时应配置 Apple Developer ID、公证和 Windows 代码签名。

## 同步发布

1. 在两个仓库中为同一个提交创建相同的标签，例如 `v1.2.3`。勿复用已发布的标签。
2. 两端都上传 DMG、X-Plan.app.tar.gz、Windows 安装程序、两个 .sig 文件和 SHA256SUMS.txt。将根目录的 latest.json 作为 GitHub Release 附件，将 gitee/latest.json 以 latest.json 为名作为 Gitee 发行版附件。文件名必须与各自清单中的链接一致。
3. 确认附件齐全，再将 GitHub 正式版设为 Latest。在 Gitee 发布正式版并验证附件可公开下载。两个平台各自使用最新正式版的 latest.json。
4. 匿名验证 [GitHub 更新清单](https://github.com/airtab-cn/x-plan/releases/latest/download/latest.json) 和 [Gitee 更新清单](https://gitee.com/lytcreate/x-plan/releases/download/latest/latest.json)，确认对应平台文件可下载、签名正确、旧版能直接升级且当前版本不重复提示。

从 v1.2.2 升级到 v1.2.3 后，打开五个本地文件，从「最近打开」重开第三个。检查同名文件、搜索、去重、重启保留、50 条上限、失效记录重新定位、未保存保护及清空确认。检查移除记录后原文件仍在，导出的 JSON 不含本机打开记录。

在 macOS 分别检查手动折叠、打开本地文件和小窗口分屏时，三个原生窗口按钮居中且未越过侧栏分隔线。

在「设置 → 笔记」检查 .md 默认应用反馈。macOS 等待系统回调时应防止重复点击，分别验证成功、取消、失败和重试。Windows 打开系统设置时应提示下一步，打开失败时显示错误。

在 900 × 620 窗口下检查「通用」「外观」「笔记」「数据迁移」四个标签。上传背景图片后验证透明度控件、标签栏和关闭按钮可见，确认切换标签后设置仍保留。

从 v1.1.2 或更早版本升级时，检查旧任务、清单、主题色和便利贴是否保留，普通启动是否进入随手记。切到笔记检查文件夹与清单的切换，验证 RTE 自动保存、Markdown 分屏、搜索和删除文件夹后笔记转到未归档。用新版 JSON 验证笔记、文件夹和编辑偏好能恢复，导入旧备份时检查本机笔记仍保留。

分别检查 macOS 和 Windows 安装前后的默认打开方式。只有 .md 可由用户主动选择关联。检查冷启动和运行中打开路径带空格的文件，检查 UTF-8 TXT 转副本、外部修改冲突、未保存退出和另存为。

验证启动和每 6 小时的静默检查。模拟新版本，检查侧栏展开时版本号旁的红点、收起时设置图标上的红点，以及点击版本号后的更新窗口。断网时不弹窗，更新到最新版后不再显示红点。

只发布完整包。变更数据库结构时，需要保证从所有受支持旧版本直接升级的数据迁移路径可用。
