# X-Plan

一款面向 macOS 和 Windows 的本地日程与任务管理工具。把今天要做的事和可用时间放在同一屏，按清单颜色区分项目、会议和私人安排。无需注册，离线也能查看和编辑日程。

[下载正式版 · GitHub](https://github.com/airtab-cn/x-plan/releases/latest) · [下载正式版 · Gitee](https://gitee.com/lytcreate/x-plan/releases) · [安装与更新](#安装与更新) · [开发与构建](#开发与构建)

![今天视图中的任务清单、优先级和时间轴](docs/images/today.png)

## 安装与更新

| 系统 | v1.0.0 安装包 | 安装方法 |
| --- | --- | --- |
| macOS · Apple 芯片和 Intel | [GitHub 下载](https://github.com/airtab-cn/x-plan/releases/download/v1.0.0/X-Plan_1.0.0_universal.dmg) · [Gitee 下载](https://gitee.com/lytcreate/x-plan/releases/download/v1.0.0/X-Plan_1.0.0_universal.dmg) | 打开 DMG，把 X-Plan 拖入「应用程序」，从该目录启动 |
| Windows · x64 | [GitHub 下载](https://github.com/airtab-cn/x-plan/releases/download/v1.0.0/X-Plan_1.0.0_x64-setup.exe) · [Gitee 下载](https://gitee.com/lytcreate/x-plan/releases/download/v1.0.0/X-Plan_1.0.0_x64-setup.exe) | 运行安装程序，按提示完成安装 |

**已有旧版**　打开「设置 → 通用 → 检查更新」，确认目标版本后点「更新并重启」。从 v0.1.7 起可以跳过中间版本，直接安装最新稳定版。更早的版本请先手动安装。建议升级前在「数据迁移」中导出一次备份。

应用会校验更新包签名和目标版本。v1.0.0 检查更新时优先访问 GitHub，连接失败时尝试 Gitee。首次安装时，macOS 包使用临时签名且未经 Apple 公证，Windows 包未使用 Authenticode 签名，系统可能提示无法验证发布者。请从上方发布页下载并核对 SHA-256。

## 从一天到一周

- **先记下来。** 用「随手记」快速收集待办，稍后再设置清单、优先级、标签、截止日期和提醒。删除清单后，任务会移到「随手记」。
- **安排时间。** 在日、周、月和列表视图之间切换。给任务安排日期但没有指定时刻时，日历按创建时刻展示。设置具体时间后以所选时间为准。
- **处理重复安排。** 支持每天、每周、每月和每年重复，可单独修改某次安排。开启后台运行后，关掉窗口仍能收到系统提醒。完全退出后提醒暂停。

![周日历按清单颜色显示一周的时间安排和节日](docs/images/week.png)

## 任务详情与外观

把一项工作拆成子任务，在详情栏查看完成进度、备注和提醒。可切换深浅模式、选择主题色、上传背景图片，单独调节图片和窗口透明度。

![深色模式下查看任务备注、标签和子任务进度](docs/images/detail.png)

## 数据与隐私

日程保存在本机 SQLite 数据库。换电脑时，在「设置 → 数据迁移」导出 JSON，再到另一台电脑导入。备份包含清单、任务、日程、设置和背景图片，支持 Mac 与 Windows 互迁。

**确认导入会替换目标电脑上的现有数据。** 先备份目标电脑上的内容。数据库和导出的 JSON 没有应用层加密，请妥善保管，不要把备份上传到公开仓库。

## 常用快捷键

| 操作 | macOS | Windows |
| --- | --- | --- |
| 全局快速添加 | ⌘ Shift Space | Ctrl Shift Space |
| 新建 | ⌘ N | Ctrl N |
| 搜索 | ⌘ K | Ctrl K |
| 设置 | ⌘ , | Ctrl , |
| 保存 | ⌘ Enter | Ctrl Enter |

## 开发与构建

桌面端使用 Tauri 2、Rust 和 SQLite，界面使用 React、TypeScript 和 Vite。安装 Node.js 20+、Rust 稳定版及 [Tauri 平台依赖](https://v2.tauri.app/start/prerequisites/) 后，在项目根目录运行以下命令。

```sh
npm ci
npm run tauri dev
```

检查前端构建和 Rust 测试。

```sh
npm run build
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

[双平台打包与发布指南](RELEASE.md) · [GitHub 源码](https://github.com/airtab-cn/x-plan) · [Gitee 源码](https://gitee.com/lytcreate/x-plan)
