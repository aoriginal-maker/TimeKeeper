# 时序 · Timekeeper

时序是一个简体中文 Windows 桌面应用，提供闹铃、任务日历、思维导图、AI 日报和工作台。支持 Windows 11 x64，使用便携版运行。

## 使用

从仓库的 Releases 页面下载 Windows x64 ZIP，解压整个文件夹并运行 `Timekeeper.exe`。关闭窗口后，时序会留在系统托盘继续提醒。通过托盘可以打开主窗口或退出。希望 Windows 登录后自动开始提醒时，请在「设置」中开启登录启动。

- **提醒与日历**支持单次、每日、工作日闹铃，以及可按年重复的任务或生日提醒。当天首次使用电脑时可查看未完成的日历任务，闹铃也支持延后 5 分钟。
- **思维导图**支持多个节点连到共同下游、单节点多图，以及横向或纵向布局。导图可离线编辑。
- **快捷应用、加速器、AI 助手**初始为空。点击「添加快捷入口」，选择本机的 `.exe` 或 `.lnk`。显示名称取自文件名，可以随时移除入口。
- **工作台**提供可自动保存的草图和本地图片展示。代码导入可选用本机安装的 VS Code 或 IAR Embedded Workbench for Arm；已有工程配置会优先复用。生成 IAR 工程需要本机的官方模板，设备和调试配置可在 IAR 中按硬件设置。
- **日报**从 AIHOT、InBrief、Anthropic、Google AI 和 OpenAI 的公开信源读取当日资讯，按北京时间分成四栏。翻译在本机运行，条目可跳转原始来源。

## 本地数据

公开版使用 `%APPDATA%\Timekeeper-OpenSource`，开发版使用 `%APPDATA%\Timekeeper-OpenSource-dev`。两者分别保存日程、导图与图片、日报缓存、快捷入口、草图和展示图片。快捷入口保存本机绝对路径，换电脑后应重新添加。需要备份时，先从托盘退出，再复制整个数据目录。

应用关机或休眠期间无法弹出提醒。恢复运行后会补发尚未提醒的到期任务。日程、导图和快捷入口使用 JSON，并保留上一个可用版本作为备份。

## 从源码运行

需要 Windows x64、Git 和 Node.js 22.12 或以上版本。

```powershell
npm.cmd ci
npm.cmd start
npm.cmd run check
npm.cmd run test:ui
```

开发版可直接启动。需要启用日报离线翻译时，再运行 `npm.cmd run models:prepare` 并重启。模型权重约 113 MB，从固定的上游版本获取，下载完成后校验 SHA-256。界面测试使用固定数据，可通过 `npm.cmd run test:feeds` 独立检查线上信源。

## 打包与发布

运行 `npm.cmd run package`，构建带离线翻译模型的 Windows 便携版，输出到 `dist/Timekeeper-win32-x64`。重新打包会暂存新成品，并在替换完成前保留旧包。若 Windows 正在使用目标目录中的程序，请先从托盘退出该程序。

GitHub Actions 会运行代码检查、单元测试和 Electron 界面测试。推送和 `package.json` 版本相符的 `vX.Y.Z` 标签时，打包工作流会验证成品并生成 ZIP 与 SHA-256 校验文件。将这两个文件添加到相应 GitHub Release 即可。首次发布可使用 `v1.0.0`。便携包当前未签名。

## 代码结构

| 目录              | 职责                                           |
| ----------------- | ---------------------------------------------- |
| `src/domain`      | 日期计算、闹铃、任务、提醒和导图规则           |
| `src/application` | 应用用例、状态与刷新流程                       |
| `src/storage`     | 本地 JSON 校验、原子写入和配图存储             |
| `src/desktop`     | Electron、Windows 系统集成、快捷入口与代码导入 |
| `src/news`        | 外部信源解析、离线翻译和缓存                   |
| `src/ui`          | 桌面页面、画板和提醒弹窗                       |
| `test` / `e2e`    | 单元、回归与 Electron 界面测试                 |

[参与开发](CONTRIBUTING.md) · [MIT 许可证](LICENSE) · [第三方组件](THIRD_PARTY_NOTICES.md)
