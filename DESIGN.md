# 快剪 (QuickClip) — Design System & Architecture

## 1. 产品定位与核心任务

**快剪 (QuickClip)** 是面向桌面端（Windows / macOS / Linux）的快速视频片段截取工作台，基于 Native Shell (NSH) 构建，直接调用系统内置的 `ffmpeg` / `ffprobe` 与 `NVEncC`（`NVEncC64` / `NVEncC`）。

### 核心用户任务
1. **快速载入**：通过拖拽文件、系统文件选择框、剪贴板粘贴（`Ctrl+V`）或路径输入载入本地视频，并用 `ffprobe` 解析时长、分辨率、帧率与编解码信息。
2. **精准定界**：在视频预览与时间轴上拖动播放头或入/出点滑块，使用快捷键（`Space` 播放/暂停、`I` 设入点、`O` 设出点、`←`/`→` 步进、`Shift+←`/`→` 逐帧微调）精准框定片段。
3. **多片段管理**：将选定区间加入片段队列，支持命名、重复、跳转、删除、单段即刻截取、批量全部导出、多段合并导出。
4. **灵活引擎选择**：
   - **FFmpeg 无损直剪**：`-c copy` 毫秒级直切，支持快速关键帧定位或精确时间定位。
   - **FFmpeg 重编码**：支持 `h264_nvenc` / `hevc_nvenc` / `av1_nvenc` / `libx264` / `libx265`，帧精确导出。
   - **NVEncC 硬件加速**：调用 `NVEncC64` / `NVEncC`（`--avhw`、`--seek`、`--seekto`、`--vbr-quality` / `--cqp`、`--audio-copy`），并自动探测 PATH 及支持自定义路径。

### 支持目标平台
- **主要目标：Desktop（Windows / macOS / Linux）**
  - 隐藏系统原生标题栏（`titleBar: { style: "hidden", height: 40 }`），由应用绘制与主题一致的自定义标题栏，通过 `titleBar()` 动态预留窗口控制按钮空间，保留拖拽与双击最大化能力。
  - 指针与键盘优先：所有可交互控件提供克制的 `hover:` 与即时 `active:` 反馈，所有高频剪辑操作提供键盘快捷键与可见 `focus-visible:` 焦点环。
  - 默认窗口尺寸 `1280 × 800`，最小窗口尺寸 `920 × 620`，内容区通过 `ResizablePanelGroup` 自由调节比例。

---

## 2. 视觉语言与语义 Token

所有颜色均定义于 `nsh.json` 的 `"theme"` 中，界面代码严禁出现字面量十六进制色、RGB/HSL 值或 Tailwind 调色板类名。

### 色彩角色（Light & Dark 双主题均衡）
| 语义 Token | 用途 |
| --- | --- |
| `background` / `foreground` | 主工作台底色与主文字 |
| `surface` / `surface-elevated` | 预览区背景、面板表面与高一级卡片底色 |
| `card` / `card-foreground` | 面板分组容器与卡片 |
| `popover` / `popover-foreground` | 所有浮层（`Select`、`Menu`、`Popover`、`Tooltip`、`Dialog`）统一表面 |
| `primary` / `primary-foreground` / `primary-hover` / `primary-active` | 唯一主承诺动作（如导出、打开视频）、选中范围强调 |
| `secondary` / `secondary-foreground` / `secondary-hover` | 次要按钮与低强调容器 |
| `muted` / `muted-foreground` | 次要元信息、时间轴轨道底色、禁用态文字 |
| `accent` / `accent-foreground` | 悬停洗色、选中项柔和高亮 |
| `destructive` / `destructive-foreground` / `destructive-hover` | 危险操作（删除、取消运行中的任务）与错误态 |
| `success` / `success-foreground` | 引擎就绪指示、导出完成状态 |
| `warning` / `warning-foreground` | 关键帧对齐提示、工具未检测到提醒 |
| `timeline-bg` / `timeline-segment` / `timeline-active` / `playhead` | 时间轴画布底色、已保存片段条、当前选区与播放头指示线 |
| `border` / `input` / `ring` | 1pt 分割线、输入框描边、外置键盘焦点环 |

### 排版与字号阶梯
- 界面正文：系统默认 UI 字体，`text-xs` (12pt) 辅助标签、`text-sm` (14pt) 常规控件与正文、`text-base` (16pt) 区块标题、`text-lg` (18pt) 弹窗标题。
- 数值与时间码：等宽字体 + 等宽数字（`font-mono tabular-nums`），用于时间码 `HH:MM:SS.mmm`、帧率、码率、进度百分比与命令行预览。
- 粗细限制：每屏仅使用 `font-normal`、`font-medium`、`font-semibold` 两至三级层次。

### 间距与圆角规范
- **间距阶梯**：严格使用 Tailwind 4pt 阶梯：`gap-1` (4pt 控件内部)、`gap-2` (8pt 关联控件)、`gap-3` (12pt 内容组)、`gap-4` (16pt 区块内边距)、`gap-6` (24pt 独立分区)。
- **圆角阶梯**：
  - `radius-sm` (`4px`)：小徽章、快捷键键帽、时间轴片段条
  - `radius` (`6px`)：按钮、输入框、下拉触发器、菜单项、滑块气泡
  - `radius-lg` (`10px`)：卡片容器、弹窗、视频舞台框
  - `radius-full` (`9999px`)：圆形状态点、滑块手柄、开关轨道
  - 嵌套容器遵循同心圆原则（内圆角 ≈ 外圆角 − 间距）。

### 控件尺寸规范（Desktop 指针密度）
| 尺寸 | 高度 | 水平内边距 | 字号 | 图标 |
| --- | --- | --- | --- | --- |
| `xs` | `min-h-6` (24pt) | `px-2` | `text-xs` | `12pt` |
| `sm` | `min-h-7` (28pt) | `px-2.5` | `text-xs` | `14pt` |
| `md` (默认) | `min-h-8` (32pt) | `px-3` | `text-sm` | `16pt` |
| `lg` | `min-h-10` (40pt) | `px-4` | `text-sm` | `18pt` |

图标按钮为同尺寸正方形（`size-6` / `size-7` / `size-8` / `size-10`），必须携带 `accessibilityLabel`。

### 图标体系
- 统一使用 **Lucide** 风格单色线性 SVG（`stroke-width="1.75"`, `stroke-linecap="round"`, `stroke-linejoin="round"`），集中封装在 `src/ui/Icon.tsx`，通过 `<Image src="data:image/svg+xml,..." style={{ tintColor: token(...) }} />` 随主题自动着色。
- 禁止在 GUI 中使用字符或 Emoji（`▾ › ✕ ✓ 🎬` 等）充当图标。

---

## 3. `src/ui/` 组件层规范

所有业务页面只导入 `src/ui/` 与布局原语（`View`、`Text`、`Scroll`、`List`、`Canvas`、`Video`、`Image`），不直接导入 `nsh/base` 控件，不在业务页内写色值、圆角或重绘基础交互。

| `src/ui/` 组件 | 封装的 `nsh/base` 原语 |
| --- | --- |
| `Icon` | `Image`（Lucide SVG data URI + `tintColor`） |
| `Button` / `IconButton` | `Button` |
| `Input` / `Textarea` / `Field` | `Input` |
| `Select` | `Select`（弹窗宽度与触发器对齐，共享浮层样式） |
| `Switch` | `Switch`（完整样式化轨道与滑块） |
| `Slider` | `Slider`（支持单值与双滑块区间、悬浮时间码气泡） |
| `Tabs` / `Tab` | `Tabs` / `Tab`（原生弹性滑动指示条） |
| `ToggleGroup` / `Toggle` | `ToggleGroup` / `Toggle`（统一外轮廓分段选择器） |
| `Toolbar` / `ToolbarGroup` / `ToolbarSeparator` | `Toolbar` / `ToolbarGroup` / `ToolbarSeparator` |
| `Menu` / `MenuItem` / `MenuSeparator` / `Submenu` | `Menu` / `MenuItem` / `MenuSeparator` / `Submenu` |
| `Popover` | `Popover` |
| `Tooltip` | `Tooltip` |
| `Dialog` | `Dialog` |
| `Progress` | `Progress` |
| `ToastHost` / `toast` | `ToastStack` / `Toast` / `ToastManager` |
| `ResizableGroup` / `ResizablePane` | `ResizablePanelGroup` / `ResizablePanel` |
| `Badge` / `Surface` / `Separator` / `Empty` / `Spinner` / `Kbd` | 语义组合件 |
| `Gallery` | 全部 `ui` 组件各变体、尺寸、状态展示页（可在浅/深色下检查） |

---

## 4. 动效规范与 Motion Inventory

### 动效 Token（`src/ui/motion.ts`）
| Token | 时长 / 参数 | 用途 |
| --- | --- | --- |
| `instant` | `120ms` (`duration-120`, `ease-out`) | 悬停洗色、边框/文字色变化 |
| `fast` | `180ms` (`duration-180`, `cubic-bezier(0.22, 1, 0.36, 1)`) | 按钮按压缩放（`0.97` / 图标按钮 `0.95`）、滑块与开关反馈 |
| `base` | `240ms` (`duration-240`, `ease-in-out`) | 播放/暂停图标切换、弹窗退场、布局过渡 |
| `slow` | `320ms` (`duration-320`, `ease-out`) | 浮层/菜单/下拉列表入场展开、空态切换 |
| `scalePress` | `0.97`（标准按钮）/ `0.95`（图标按钮） | 即时触感按压回弹 |
| `scalePopup` | `0.96` | 下拉菜单、Popover、Tooltip 起始缩放 |
| `distancePopup` | `4pt` | 浮层贴近触发器方向的微位移 |

### 屏幕动效清单（Motion Inventory — 编码前确立，完工前逐项核验）

| 界面状态变化 | 动效方案与工具 | 使用的 Token | 减弱动态效果 (`motion-reduce` / `reduceMotion()`) |
| --- | --- | --- | --- |
| 按钮 / 图标按钮悬停与按压 | CSS/NSH 原生 `transition`：悬停背景洗色，按压缩放至 `0.97` / `0.95` | `instant` (120ms) 颜色，`fast` (180ms) soft-settle 变换 | `motion-reduce:transition-none motion-reduce:active:scale-100` |
| 列表行 / 菜单项悬停与按压 | 原生背景色过渡（不缩放，不挤压邻居） | `instant` (120ms), `ease-out` | `motion-reduce:transition-none` |
| 播放 ↔ 暂停图标切换 | 独立 `createMotion` 图标交换（旧图标缩小淡出、新图标放大淡入） | `base` (240ms), `ease-in-out` | 立即切换图标，无缩放/淡入过渡 |
| 右侧面板 Tab 切换（片段队列 ↔ 导出引擎） | `nsh/base` `Tabs` 原生弹性滑动 `indicatorClass` | 原生 spring 指示条 | NSH 原生遵循系统减少动效设置，直接跳转 |
| 引擎 / 编码器分段选择 (`ToggleGroup`) | 背景与文字色平滑过渡，外轮廓一体不变形 | `instant` (120ms) | `motion-reduce:transition-none` |
| 下拉菜单 / `Select` / `Popover` / `Tooltip` 开关 | `popupStartingClass` / `popupEndingClass`：自触发方向微移 `4pt` + `scale-95` + `opacity-0` 展开与收回 | 入场 `fast` (180ms) `ease-out`，退场 `instant` (120ms) `ease-in` | `motion-reduce:transition-none` 立即显隐 |
| 设置弹窗 / 组件库弹窗 / 重命名弹窗 | `Dialog` `animation="fade"` 淡入淡出 | NSH 原生 dialog fade | 立即显隐 |
| 文件拖入高亮（Drag & Drop） | 舞台边框色与背景洗色平滑过渡 | `instant` (120ms), `ease-out` | 立即变色 |
| 片段加入 / 删除队列 | `LayoutAnimation.configureNext`（200ms `easeInEaseOut`）在列表变更前触发 | `fast` (180–200ms) | `if (!reduceMotion())` 跳过，直接更新 |
| HDR 转 SDR / 目标体积参数区展开与收起 | `LayoutAnimation.configureNext`（180ms `easeInEaseOut`）随开关平滑展开或折叠 | `fast` (180ms) | `if (!reduceMotion())` 跳过，直接显隐 |
| 实时导出日志抽屉展开 / 收起 | `LayoutAnimation.configureNext`（180ms `easeInEaseOut`）在底部平滑展开/折叠日志抽屉 | `fast` (180ms) | `if (!reduceMotion())` 跳过，直接显隐 |
| 时间轴双滑块拖动与时间码气泡 | 滑块手柄跟随指针 1:1 无延迟；时间码气泡按 `group-hover` / `group-data-dragging` 淡入淡出 | 拖动 1:1 无缓动；气泡 `instant` (120ms) `opacity` | 气泡即时显隐 |
| 导出进度条与运行中指示 | `Progress` 宽度随进度更新 + 运行中旋转 `Spinner` (`animate-spin`) | 进度平滑反映实时帧率（不做虚假缓动） | 进度实时更新，Spinner 静止显示状态图标 |
| Toast 通知入场与划出 | `ToastStack` 原生堆叠弹簧 + `startingClass`/`endingClass` 淡入滑入 | `ToastStack` 原生 motion | 即时出现与消失 |
| 时间码实时跳动（播放中高频刷新） | **无动效**（理由：每秒多次更新的等宽数字，加动效会造成拖影与干扰精准定位） | 无 | 无 |

---

## 5. 键盘快捷键与无障碍契约

| 快捷键 | 动作 | 生效范围 |
| --- | --- | --- |
| `Ctrl+O` (`mod+o`) | 打开本地视频文件… | 全局 |
| `Ctrl+V` (`mod+v`) | 从剪贴板粘贴视频文件 | 非文本编辑态 |
| `Space` | 播放 / 暂停 | 非文本编辑态（`overFocused: "pointer"`） |
| `I` | 将当前播放位置设为入点 | 非文本编辑态 |
| `O` | 将当前播放位置设为出点 | 非文本编辑态 |
| `←` / `→` | 后退 / 前进 1 秒 | 非文本编辑态 |
| `Shift+←` / `Shift+→` | 后退 / 前进 1 帧（按视频 FPS 计算） | 非文本编辑态 |
| `Alt+←` / `Alt+→` | 跳转到上一 / 下一视频关键帧 | 非文本编辑态 |
| `K` | 将当前入出点吸附至最近关键帧边界 | 非文本编辑态 |
| `[` / `]` | 跳转到当前入点 / 出点 | 非文本编辑态 |
| `M` | 将当前入出点加入片段列表 | 非文本编辑态 |
| `Ctrl+E` (`mod+e`) | 立即截取当前片段 | 全局 |
| `Ctrl+Shift+E` (`mod+shift+e`) | 批量导出全部片段 | 全局 |
| `Ctrl+L` (`mod+l`) | 打开 / 收起实时导出日志抽屉 | 全局 |
| `Ctrl+,` (`mod+,`) | 打开引擎与路径设置… | 全局 |
| `Escape` | 关闭最顶层弹窗 / 菜单 / 取消重命名 | 浮层原生处理 |
