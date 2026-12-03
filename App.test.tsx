import os from "os";
import path from "path";
import process from "process";
import { expect, open, test } from "nsh/test";
import { NativeEngine } from "quickclip-native";

const DESKTOP = {
  width: 1280,
  height: 800,
  platform: "windows" as const,
  locale: "zh-CN",
};

const DESKTOP_EN = {
  width: 1280,
  height: 800,
  platform: "windows" as const,
  locale: "en-US",
};

test("renders workbench empty state and navigates inspector tabs and engine modes", async () => {
  const app = await open("./App.tsx", DESKTOP);
  await app.waitFor("拖入视频文件开始快速截取");

  // Switch right inspector from 片段队列 to 导出引擎
  await app.press("id:tab-engine");
  await app.waitFor("截取模式");
  await app.waitFor("无损直剪选项");

  // Switch to FFmpeg 重编码 and exercise Select dropdown
  await app.press("FFmpeg 编码");
  await app.waitFor("FFmpeg 编码参数");
  await app.press("label:FFmpeg 视频编码器");
  await app.press("H.264 (libx264 软件编码)");
  await app.waitFor("恒定质量 (CRF)");

  // Switch to NVEncC hardware mode
  await app.press("NVEncC");
  await app.waitFor("NVEncC 硬件编码参数");
  await app.press("CQP 恒定量化");
  await app.waitFor("CQP 值");

  // Switch back to 无损直剪, pick 720p resolution and verify auto-switch to encoding + custom resolution inputs
  await app.press("无损直剪");
  await app.waitFor("无损直剪选项");
  await app.press("label:输出分辨率预设");
  await app.press("720p HD (等比)");
  await app.waitFor("FFmpeg 编码参数");
  await app.press("label:输出分辨率预设");
  await app.press("自定义宽高…");
  await app.waitFor("宽度 (px)");
  await app.waitFor("高度 (px)");
  await app.press("label:输出分辨率预设");
  await app.press("保持原分辨率（不缩放）");

  // Switch back to 无损直剪, then toggle HDR 转 SDR and verify auto-switch to encoding + controls
  await app.press("无损直剪");
  await app.waitFor("无损直剪选项");
  await app.press("id:switch-hdr-to-sdr");
  await app.waitFor("FFmpeg 编码参数");
  await app.waitFor("色调映射算法");
  await app.press("label:HDR 转 SDR 色调映射算法");
  await app.press("Mobius — 色彩自然平衡");
  await app.press("HLG");
  await app.waitFor("参考峰值亮度");

  // Switch back to 无损直剪, then toggle 目标文件大小压缩 and verify auto-switch + presets + conflict policy
  await app.press("无损直剪");
  await app.waitFor("无损直剪选项");
  await app.press("id:switch-target-size");
  await app.waitFor("FFmpeg 编码参数");
  await app.waitFor("常用上限预设");
  await app.press("8 MB");
  await app.waitFor("text:/≈ \\d+ kbps/");
  await app.press("id:switch-target-size");

  // Exercise conflict policy segmented control
  await app.press("跳过");
  await app.waitFor("若输出目录已存在同名文件，将自动跳过该片段不重复导出。");
  await app.press("覆盖");
  await app.waitFor("若输出目录已存在同名文件，将直接覆盖原文件。");
  await app.press("自动编号");
  await app.waitFor("若输出目录已存在同名文件，自动追加 _1、_2 序号防止误覆盖。");

  // Toggle Real-time Export Log Drawer from TopBar
  await app.press("id:topbar-toggle-logs");
  await app.waitFor("实时导出日志");
  await app.waitFor("text:/暂无导出日志/");
  await app.press("id:btn-close-log-drawer");

  // Switch back to 片段队列
  await app.press("id:tab-clips");
  await app.waitFor("还没有标记片段");
});

test("opens settings dialog, more menu, appearance submenu, and UI gallery", async () => {
  const app = await open("./App.tsx", DESKTOP);
  await app.waitFor("拖入视频文件开始快速截取");

  // Open Settings Dialog and verify custom NVEncC path saves & persists cleanly
  await app.press("id:topbar-settings");
  await app.waitFor("引擎与路径设置");
  await app.waitFor("当前环境检测结果");
  await app.type("id:input-nvencc-path", "C:\\Software\\NVEncC_9.19_x64\\NVEncC64.exe");
  await app.press("role:button[保存设置]");
  await app.waitFor("引擎路径已更新", { timeout: 6000 });

  // Re-open Settings Dialog and confirm the saved path was NOT wiped
  await app.press("id:topbar-settings");
  await app.waitFor("引擎与路径设置");
  expect(app.value("id:input-nvencc-path")).toBe(
    "C:\\Software\\NVEncC_9.19_x64\\NVEncC64.exe",
  );
  if ((await NativeEngine.fileSize("C:\\Software\\NVEncC_9.19_x64\\NVEncC64.exe")) > 0) {
    await app.waitFor("text:/NVEncC \\(x64\\)/", { timeout: 6000 });
    await app.waitFor("FFmpeg + NVEncC", { timeout: 6000 });
  }
  await app.press("role:button[取消]");

  // Open More Menu -> UI Gallery
  await app.press("id:topbar-more-menu");
  await app.waitFor("查看 UI 组件库…");
  await app.press("查看 UI 组件库…");
  await app.waitFor("UI 组件库预览");
  await app.press("role:button[关闭]");

  // Open Path Dialog and verify validation on empty submit
  await app.press("id:topbar-more-menu");
  await app.press("输入视频路径…");
  await app.waitFor("通过路径打开视频");
  await app.press("role:button[载入视频]");
  await app.waitFor("请输入本地视频文件路径。");
  await app.press("role:button[取消]");
});

test("follows system locale (en-US) and switches languages at runtime via topbar menu", async () => {
  const app = await open("./App.tsx", DESKTOP_EN);
  await app.waitFor("Drop a video file to start clipping");
  await app.waitFor("Clip Queue");
  await app.waitFor("Export Engine");

  // Inspect Engine tab in English
  await app.press("id:tab-engine");
  await app.waitFor("Export Mode");
  await app.waitFor("Lossless");
  await app.waitFor("Target File Size");
  await app.waitFor("If File Exists");

  // Switch runtime language to Simplified Chinese via More Menu -> Language -> 简体中文
  await app.press("id:topbar-more-menu");
  await app.waitFor("Language");
  await app.press("Language");
  await app.waitFor("简体中文");
  await app.press("简体中文");
  await app.waitFor("拖入视频文件开始快速截取");
  await app.waitFor("截取模式");
  await app.waitFor("重名文件处理");

  // Switch back to English via More Menu -> 界面语言 -> English
  await app.press("id:topbar-more-menu");
  await app.waitFor("界面语言");
  await app.press("界面语言");
  await app.waitFor("English");
  await app.press("English");
  await app.waitFor("Drop a video file to start clipping");
  await app.waitFor("Export Mode");
});

test("loads a real video via Rust native engine, extracts keyframes & filmstrip, and exports with ffmpeg", async () => {
  // Check whether ffmpeg is available via the unrestricted Rust native engine.
  let hasFfmpeg = false;
  try {
    const probe = await NativeEngine.runCommand("ffmpeg", ["-version"], 4000);
    hasFfmpeg = probe.code === 0;
  } catch {
    hasFfmpeg = false;
  }
  if (!hasFfmpeg) return;

  const baseTmp =
    process.dataDir ?? process.env.TEMP ?? process.env.TMP ?? os.homedir();
  const tmpDir = path.join(baseTmp, `quickclip-test-${Date.now()}`);
  await NativeEngine.mkdirAll(tmpDir);
  const sampleVideo = path.join(tmpDir, "demo.mp4");

  try {
    const gen = await NativeEngine.runCommand(
      "ffmpeg",
      [
        "-hide_banner",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x1e293b:s=320x180:r=30:d=3",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=3",
        "-c:v",
        "libx264",
        "-g",
        "30",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        sampleVideo,
      ],
      15000,
    );
    expect(gen.code).toBe(0);

    // Directly verify Rust keyframe & filmstrip extraction
    const keyframes = await NativeEngine.extractKeyframes(sampleVideo, "ffprobe");
    expect(keyframes.length).toBeGreaterThanOrEqual(2);

    const filmstrip = await NativeEngine.extractFilmstrip(
      sampleVideo,
      "ffmpeg",
      3,
      6,
      path.join(tmpDir, "strip"),
      null,
    );
    expect(filmstrip.length).toBe(6);

    const app = await open("./App.tsx", DESKTOP);
    await app.waitFor("拖入视频文件开始快速截取");

    // Load the generated video through the Open Path Dialog
    await app.press("id:topbar-more-menu");
    await app.press("输入视频路径…");
    await app.waitFor("通过路径打开视频");
    await app.type("label:视频文件路径", sampleVideo);
    await app.press("role:button[载入视频]");

    // Verify ffprobe populated real resolution & filename
    await app.waitFor("demo.mp4", { timeout: 8000 });
    await app.waitFor("text:/320×180/");

    // Exercise keyframe jump & snap buttons in the timeline toolbar
    await app.press("id:btn-next-keyframe");
    await app.press("id:btn-prev-keyframe");
    await app.waitUntil(() => true, { timeout: 500 });
    await app.press("id:btn-snap-keyframes");
    await app.waitFor("已吸附至关键帧边界", { timeout: 5000 });

    // Add first clip to queue
    await app.press("id:btn-add-clip");
    await app.waitFor("片段 01");

    // Add second clip to queue so Merge becomes enabled
    await app.press("id:btn-add-clip");
    await app.waitFor("片段 02");

    // Run real lossless batch export via Rust NativeJob + ffmpeg
    await app.press("id:btn-export-all");
    await app.waitFor("导出完成", { timeout: 15000 });

    const out1 = path.join(tmpDir, "demo_clip_01.mp4");
    const out2 = path.join(tmpDir, "demo_clip_02.mp4");
    expect(await NativeEngine.fileSize(out1)).toBeGreaterThan(0);
    expect(await NativeEngine.fileSize(out2)).toBeGreaterThan(0);

    // Run real merge export via Rust NativeJob + ffmpeg concat demuxer
    await app.press("id:btn-merge-export");
    await app.waitFor("text:/已合并 2 个片段/", { timeout: 15000 });

    const merged = path.join(tmpDir, "demo_merged.mp4");
    expect(await NativeEngine.fileSize(merged)).toBeGreaterThan(0);

    // Re-export merge under default "rename" conflict policy -> creates demo_merged_1.mp4
    await app.press("id:btn-merge-export");
    await app.waitFor("text:/demo_merged_1\\.mp4/", { timeout: 15000 });
    const mergedRenamed = path.join(tmpDir, "demo_merged_1.mp4");
    expect(await NativeEngine.fileSize(mergedRenamed)).toBeGreaterThan(0);

    // Open log drawer from ExportProgressCard and verify real command + rename log lines
    await app.press("id:btn-toggle-log-card");
    await app.waitFor("实时导出日志");
    await app.waitFor("text:/\\[重名自动编号\\]/");
    await app.press("id:btn-clear-logs");
    await app.waitFor("text:/暂无导出日志/");
    await app.press("id:btn-close-log-drawer");

    // Switch conflict policy to "skip" and re-export merge -> skips existing demo_merged.mp4
    await app.press("id:tab-engine");
    await app.press("跳过");
    await app.press("id:tab-clips");
    await app.press("id:btn-merge-export");
    await app.waitFor("目标文件已存在，已跳过导出", { timeout: 10000 });

    // Restore rename policy and test target-size compression with libx264
    await app.press("id:tab-engine");
    await app.press("自动编号");
    await app.press("id:switch-target-size");
    await app.press("label:FFmpeg 视频编码器");
    await app.press("H.264 (libx264 软件编码)");
    await app.press("8 MB");
    await app.press("id:tab-clips");
    await app.press("id:btn-quick-export");
    await app.waitFor("导出完成", { timeout: 20000 });
    const targetOut = path.join(tmpDir, "demo_clip_01_1.mp4");
    expect(await NativeEngine.fileSize(targetOut)).toBeGreaterThan(0);
  } finally {
    await NativeEngine.removeDirAll(tmpDir);
  }
});
