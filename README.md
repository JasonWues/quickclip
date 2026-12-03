# 快剪 (QuickClip)

面向桌面端（Windows / macOS / Linux）的快速视频片段截取工作台，基于 [Native Shell (NSH)](https://nsh.dev) 与 Rust 原生扩展构建，直接调用系统中的 `ffmpeg` / `ffprobe` 与 `NVEncC`（`NVEncC64` / `NVEncC`），大文件不读入内存，兼顾毫秒级无损直剪与 GPU 硬件加速重编码。

## 核心特性

### 载入与预览
- **多种快速载入方式**：拖拽文件、系统文件选择框（`Ctrl+O`）、剪贴板粘贴文件或路径（`Ctrl+V`）、手动输入路径及系统「打开方式」关联。
- **双缓冲抽帧与回退预览**：常规封装通过原生播放器流畅播放（支持 `0.5×`～`2.0×` 倍速）；暂停拖动时间轴或遇到系统不支持解码的封装/编码时，自动由 Rust + FFmpeg 两阶段抽帧（先快显关键帧、停稳后补精确帧）提供零黑屏闪烁预览。
- **元数据与 HDR 自动识别**：通过 `ffprobe` 解析分辨率、帧率、编码、码率、音频参数以及 HDR10（PQ）/ HLG 色彩信息。

### 精准定界与多片段队列
- **可视化时间轴**：Canvas 渲染时间标尺、Rust 多线程并发提取胶片带缩略图、包级关键帧菱形刻度与双滑块选区，支持手输 `HH:MM:SS.mmm` 精确入出点。
- **关键帧对齐**：支持上一/下一关键帧跳转（`Alt+←` / `Alt+→`）与一键吸附入出点至关键帧边界（`K`），提升无损直剪精度。
- **多片段批量与合并**：支持标记多个片段入队（`M`）、重命名、复制、跳转、单段即刻导出、批量全部导出（`Ctrl+Shift+E`）以及多段无损合并导出为一个文件。

### 三大导出引擎与实用处理
- **FFmpeg 无损直剪**：`-c copy` 毫秒级流复制直切，画质零损失，支持快速关键帧定位或精确时间定位。
- **FFmpeg 重编码**：支持 `h264_nvenc` / `hevc_nvenc` / `av1_nvenc`（自动探测）与 `libx264` / `libx265`，实现帧级精确导出。
- **NVEncC64 硬件加速**：直接调用独立 `NVEncC64` / `NVEncC`，支持 `--avhw` 全链路硬解硬编、H.264 / HEVC / AV1 及 VBR / CQP 码率控制。
- **按目标文件大小压缩**：内置 `8 MB` / `25 MB` / `50 MB` / `100 MB` 预设与自定义 MB，按选区时长自动计算视频与音频码率，轻松满足微信、QQ、Discord 等体积上限。
- **输出分辨率缩放**：支持 4K / 2K / 1080p / 720p / 480p 等比缩放（自动识别横竖屏短边）及自定义偶数宽高。
- **HDR 转 SDR 色调映射**：支持 Hable / Mobius / Reinhard / BT.2390 算法、PQ/HLG 自动识别、峰值亮度与高光去饱和调节（FFmpeg 与 NVEncC GPU 均支持）。
- **文件重名策略**：支持 `自动编号`（默认追加 `_1`、`_2` 防误覆盖）、`覆盖` 与 `跳过` 三种冲突处理策略。
- **实时导出日志抽屉**：可折叠底部日志面板（`Ctrl+L`），虚拟化实时输出完整命令行、重名/跳过提示及引擎诊断信息，支持一键复制与清空。
- **多语言国际化（i18n）**：基于 NSH 原生 `nsh/i18n` 与 `locales/` 构建，内置简体中文与英文，默认跟随系统语言并支持在顶栏菜单实时无刷新切换与持久化记忆。

## 快捷键

| 快捷键 | 动作 |
| --- | --- |
| `Ctrl+O` | 打开本地视频文件 |
| `Ctrl+V` | 从剪贴板粘贴视频文件或路径 |
| `Space` | 播放 / 暂停 |
| `I` / `O` | 将当前播放位置设为入点 / 出点 |
| `←` / `→` | 后退 / 前进 1 秒 |
| `Shift+←` / `Shift+→` | 后退 / 前进 1 帧 |
| `Alt+←` / `Alt+→` | 跳转至上一 / 下一视频关键帧 |
| `K` | 将当前入出点吸附至最近关键帧边界 |
| `[` / `]` | 跳转到当前入点 / 出点 |
| `M` | 将当前入出点加入片段队列 |
| `Ctrl+E` | 立即截取当前选区 |
| `Ctrl+Shift+E` | 批量导出全部片段 |
| `Ctrl+L` | 打开 / 收起实时导出日志抽屉 |
| `Ctrl+,` | 打开引擎与路径设置 |
| `Esc` | 关闭当前弹窗或菜单 |

## 运行与开发

### 前置依赖
- **运行时媒体引擎**：
  - [FFmpeg](https://ffmpeg.org/)（包含 `ffmpeg` 与 `ffprobe`，在系统 `PATH` 中或在软件「引擎设置」内手动指定路径）
  - 可选：[NVEncC64](https://github.com/rigaya/NVEnc)（NVIDIA 显卡独立硬件加速）
- **开发环境**：
  - [NSH CLI](https://nsh.dev/)（`nsh`）
  - Rust 工具链（`cargo` / `rustc`）

### 常用命令

```bash
# 编译 Rust 原生扩展并执行 TypeScript 类型检查
nsh check

# 构建前端产物与字节码
nsh build

# 运行全部测试（Rust 单元测试 + 无头 UI 与真实 FFmpeg 端到端测试）
nsh test

# 本地启动桌面端应用
nsh run
```

## 项目结构

```text
.
├── App.tsx                       # 应用入口、窗口配置、全局菜单与快捷键绑定
├── App.test.tsx                  # 端到端 UI 与真实 FFmpeg 导出集成测试
├── DESIGN.md                     # 设计规范、语义 Token 与动效清单
├── nsh.json / theme.json         # NSH 应用配置与深浅双主题语义色板
├── locales/                      # 国际化语言包（zh-CN.json / en.json，由 nsh 自动生成强类型）
├── src/
│   ├── store.ts                  # 全局响应式状态与导出调度中心
│   ├── engine/
│   │   ├── types.ts              # 媒体信息、导出配置与进度类型定义
│   │   ├── commands.ts           # FFmpeg / NVEncC 命令构建、码率规划、进度与重名解析
│   │   ├── runner.ts             # 子进程流式执行、批量/合并导出管道与帧提取封装
│   │   ├── dialogs.ts            # 系统文件选择与资源管理器定位封装
│   │   └── timecode.ts           # 时间码格式化/解析与路径 URL 转换
│   ├── features/
│   │   ├── TopBar.tsx            # 自定义桌面标题栏与媒体/引擎状态
│   │   ├── VideoStage.tsx        # 视频播放舞台、拖拽载入与双缓冲帧预览
│   │   ├── TimelineDeck.tsx      # 缩略图/关键帧时间轴 Canvas、双滑块与播控栏
│   │   ├── RightInspector.tsx    # 片段队列、导出引擎参数面板与导出进度卡片
│   │   ├── ExportLogDrawer.tsx   # 可折叠底部实时导出日志抽屉
│   │   └── Dialogs.tsx           # 引擎设置、重命名与路径输入弹窗
│   └── ui/                       # 基于 nsh/base 封装的应用自有组件库与 Lucide SVG 图标
└── ext/quickclip-native/         # Rust 原生扩展（无黑窗进程、流式取消、并发抽帧、系统弹窗）
    └── src/
        ├── lib.rs                # NativeDialogs / NativeEngine / NativeJob 导出定义
        ├── job.rs                # 子进程异步流与 FFmpeg 优雅 q 取消
        ├── media.rs              # 包级关键帧探测与多线程胶片带/预览帧提取
        ├── dialogs.rs            # rfd 系统选择器与跨平台资源管理器定位
        └── process_util.rs       # 进程超时控制与 Windows CREATE_NO_WINDOW 处理
```
