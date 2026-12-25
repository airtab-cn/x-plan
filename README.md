# X-Plan

一款面向 macOS 和 Windows 的本地日程、任务与便利贴工具。把今天要做的事和可用时间放在同一屏，按清单颜色区分项目、会议和私人安排。无需注册，离线也能查看和编辑日程。

[下载正式版 · GitHub](https://github.com/airtab-cn/x-plan/releases/latest) · [下载正式版 · Gitee](https://gitee.com/lytcreate/x-plan/releases) · [安装与更新](#安装与更新) · [开发与构建](#开发与构建)

![今天视图中的任务清单、优先级和时间轴](docs/images/today.png)

## 安装与更新

| 系统 | v1.1.2 安装包 | 安装方法 |
| --- | --- | --- |
| macOS · Apple 芯片和 Intel | [GitHub 下载](https://github.com/airtab-cn/x-plan/releases/download/v1.1.2/X-Plan_1.1.2_universal.dmg) · [Gitee 下载](https://gitee.com/lytcreate/x-plan/releases/download/v1.1.2/X-Plan_1.1.2_universal.dmg) | 打开 DMG，把 X-Plan 拖入「应用程序」，从该目录启动 |
| Windows · x64 | [GitHub 下载](https://github.com/airtab-cn/x-plan/releases/download/v1.1.2/X-Plan_1.1.2_x64-setup.exe) · [Gitee 下载](https://gitee.com/lytcreate/x-plan/releases/download/v1.1.2/X-Plan_1.1.2_x64-setup.exe) | 运行安装程序，按提示完成安装 |

**新版提醒**　从 v1.1.1 起，应用启动时和运行期间每隔 6 小时会静默检查更新。发现新版本时，左下角版本号旁会出现红点，悬停可查看新版本号，点击可打开更新窗口。侧栏收起时，红点显示在设置图标上。只有点击「更新并重启」后才会下载安装。

**已有旧版**　打开「设置 → 通用 → 检查更新」，确认目标版本后点「更新并重启」。从 v0.1.7 起可以跳过中间版本，直接安装最新稳定版。更早的版本请先手动安装。建议升级前在「数据迁移」中导出一次备份。

应用会校验更新包签名和目标版本。从 v1.0.0 起，检查更新时优先访问 GitHub，连接失败时尝试 Gitee。首次安装时，macOS 包使用临时签名且未经 Apple 公证，Windows 包未使用 Authenticode 签名，系统可能提示无法验证发布者。请从上方发布页下载并核对 SHA-256。

## 便利贴

启动应用默认进入「随手记」，用来快速添加待办。侧栏第一项「便利贴」适合长期保存开票信息、常用地址和会议模板。便利贴没有完成状态，不计入待办，也不会出现在日历或提醒中。

1. 在「便利贴」页点击「新建便利贴」，填写标题和正文，选择颜色、标签和是否置顶。
2. 在页面顶部搜索标题、正文或标签，匹配内容会高亮。点开卡片可在右侧阅读、复制正文或编辑，关闭详情后保留搜索结果。
3. 在「设置 → 外观 → 便利贴风格」选择 **简约白底** 或 **彩色卡片**。新安装和未保存风格的旧数据默认使用简约白底，升级会沿用已保存的风格。切换风格不会改动内容、颜色和置顶状态。两种风格均支持深色模式。

![简约白底用色条和标签区分便利贴](docs/images/notes-paper.png)

![彩色卡片按置顶与其他便利贴分组](docs/images/notes.png)

## 从一天到一周

- **先记下来。** 用「随手记」快速收集待办，稍后再设置清单、优先级、标签、截止日期和提醒。删除清单后，任务会移到「随手记」。
- **安排时间。** 在日、周、月和列表视图之间切换。给任务安排日期但没有指定时刻时，日历按创建时刻展示。设置具体时间后以所选时间为准。
- **处理重复安排。** 支持每天、每周、每月和每年重复，可单独修改某次安排。开启后台运行后，关掉窗口仍能收到系统提醒。完全退出后提醒暂停。

![周日历按清单颜色显示一周的时间安排和节日](docs/images/week.png)

## 任务详情与外观

把一项工作拆成子任务，在详情栏查看完成进度、备注和提醒。在「设置 → 外观」可切换深浅模式、选择主题色、上传背景图片，单独调节图片和窗口透明度。

v1.1.2 更新了赤、橙、黄、绿、青、蓝、紫七种主色，蓝色保留道奇蓝。已有清单、日历标记和便利贴会沿用原来的颜色类别，无需重新选择。

![深色模式下查看任务备注、标签和子任务进度](docs/images/detail.png)

## 数据与隐私

日程和便利贴保存在本机 SQLite 数据库。换电脑时，在「设置 → 数据迁移」导出 JSON，再到另一台电脑导入。备份包含清单、任务、日程、便利贴、外观设置和背景图片，支持 Mac 与 Windows 互迁。两台电脑都请使用 v1.1.0 或更高版本，以保留便利贴。

**确认导入会替换目标电脑上的现有数据。** 旧备份中没有便利贴，导入后便利贴列表会清空。请先备份目标电脑上的内容。数据库和导出的 JSON 没有应用层加密，请妥善保管，不要把备份上传到公开仓库。

## 常用快捷键

| 操作 | macOS | Windows |
| --- | --- | --- |
| 全局快速添加 | ⌘ Shift Space | Ctrl Shift Space |
| 新建 | ⌘ N | Ctrl N |
| 搜索 | ⌘ K | Ctrl K |
| 设置 | ⌘ , | Ctrl , |
| 保存 | ⌘ Enter | Ctrl Enter |

在便利贴页面，新建和搜索快捷键分别用于新建便利贴和聚焦页内搜索框。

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
