import { expect, test } from "nsh/test";
import {
  buildClipCommand,
  buildClipOutputPath,
  buildConcatCommand,
  buildFfmpegHdrToSdrFilter,
  buildNumberedPath,
  calculateTargetBitrate,
  formatConcatList,
  parseFfmpegProgressLine,
  parseFfprobeJson,
  parseNvencProgressLine,
  resolveOutputResolution,
  resolveUniqueOutputPath,
  splitCliArgs,
} from "./commands";
import {
  fileUrlToPath,
  formatTimecode,
  parseTimecode,
  pathToFileUrl,
} from "./timecode";
import {
  DEFAULT_EXPORT_SETTINGS,
  DEFAULT_TOOL_PATHS,
  type ClipSegment,
} from "./types";

test("timecode formatting and parsing roundtrip", () => {
  expect(formatTimecode(0)).toBe("00:00:00.000");
  expect(formatTimecode(65.25)).toBe("00:01:05.250");
  expect(formatTimecode(3723.5)).toBe("01:02:03.500");

  expect(parseTimecode("00:01:05.250")).toBe(65.25);
  expect(parseTimecode("01:05.5")).toBe(65.5);
  expect(parseTimecode("42.5")).toBe(42.5);
  expect(parseTimecode("01：02：03.5")).toBe(3723.5);
  expect(parseTimecode("bad")).toBe(null);
  expect(parseTimecode("00:99:00")).toBe(null);
});

test("file URL and Windows path conversion", () => {
  expect(fileUrlToPath("file:///E:/Videos/My%20Clip.mp4")).toBe(
    "E:\\Videos\\My Clip.mp4",
  );
  expect(pathToFileUrl("E:\\Videos\\My Clip.mp4")).toBe(
    "file:///E:/Videos/My%20Clip.mp4",
  );
});

test("builds FFmpeg lossless copy, FFmpeg NVENC, and NVEncC commands", () => {
  const clip: ClipSegment = { id: "c1", name: "精彩瞬间", start: 10.5, end: 25.0 };
  const outPath = buildClipOutputPath(
    "E:\\Videos\\demo.mkv",
    clip,
    0,
    DEFAULT_EXPORT_SETTINGS,
  );
  expect(outPath).toBe("E:\\Videos\\demo_clip_01.mkv");

  // 1. FFmpeg Lossless Copy (fast seek before -i)
  const copyCmd = buildClipCommand(
    "E:\\Videos\\demo.mkv",
    clip,
    outPath,
    DEFAULT_EXPORT_SETTINGS,
    DEFAULT_TOOL_PATHS,
  );
  expect(copyCmd.command).toBe("ffmpeg");
  expect(copyCmd.args.indexOf("-ss")).toBeLessThan(copyCmd.args.indexOf("-i"));
  expect(copyCmd.args).toContain("-c:v");
  expect(copyCmd.args).toContain("copy");

  // 2. FFmpeg NVENC Re-encode
  const encCmd = buildClipCommand(
    "E:\\Videos\\demo.mkv",
    clip,
    "E:\\Videos\\demo_clip_01.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "ffmpeg_encode",
      ffmpegCodec: "hevc_nvenc",
      ffmpegPreset: "p5",
      ffmpegQuality: 20,
      container: "mp4",
    },
    DEFAULT_TOOL_PATHS,
  );
  expect(encCmd.args).toContain("hevc_nvenc");
  expect(encCmd.args).toContain("-cq");
  expect(encCmd.args).toContain("20");
  expect(encCmd.args).toContain("+faststart");
  // Verify `-ss 0` follows `-i` in ffmpeg_encode to strip negative-PTS pre-roll audio packets
  const iIdx = encCmd.args.indexOf("-i");
  expect(encCmd.args[iIdx + 2]).toBe("-ss");
  expect(encCmd.args[iIdx + 3]).toBe("0");

  // h264_nvenc adds `-pix_fmt yuv420p` for 10-bit source safety
  const h264NvCmd = buildClipCommand(
    "E:\\Videos\\hdr10_av1.mp4",
    clip,
    "E:\\Videos\\out.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "ffmpeg_encode",
      ffmpegCodec: "h264_nvenc",
    },
    DEFAULT_TOOL_PATHS,
  );
  expect(h264NvCmd.args).toContain("-pix_fmt");
  expect(h264NvCmd.args[h264NvCmd.args.indexOf("-pix_fmt") + 1]).toBe("yuv420p");

  // 3. NVEncC64 hardware command
  const nvCmd = buildClipCommand(
    "E:\\Videos\\demo.mkv",
    clip,
    "E:\\Videos\\demo_clip_01.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "nvencc",
      nvencCodec: "hevc",
      nvencPreset: "P4",
      nvencRateControl: "vbr",
      nvencQuality: 22,
      nvencHwDecode: true,
      audioMode: "copy",
      extraArgs: '--multipass "2pass-quarter"',
    },
    { ...DEFAULT_TOOL_PATHS, nvenccPath: "C:\\Tools\\NVEncC64.exe" },
  );
  expect(nvCmd.command).toBe("C:\\Tools\\NVEncC64.exe");
  expect(nvCmd.args).toContain("--avhw");
  expect(nvCmd.args).toContain("--seek");
  expect(nvCmd.args).toContain("00:00:10.500");
  expect(nvCmd.args).toContain("--seekto");
  expect(nvCmd.args).toContain("00:00:25.000");
  expect(nvCmd.args).toContain("--vbr-quality");
  expect(nvCmd.args).toContain("22");
  expect(nvCmd.args).toContain("--audio-copy");
  expect(nvCmd.args).toContain("2pass-quarter");
});

test("concat command and list formatting", () => {
  const list = formatConcatList(["E:\\tmp\\p1.mp4", "E:\\tmp\\p'2.mp4"]);
  expect(list).toContain("file 'E:/tmp/p1.mp4'");
  expect(list).toContain("p'\\''2.mp4");
  const cmd = buildConcatCommand(
    "E:\\tmp\\concat.txt",
    "E:\\Videos\\demo_merged.mp4",
    DEFAULT_TOOL_PATHS,
    true,
  );
  expect(cmd.args).toContain("concat");
  expect(cmd.args).toContain("+faststart");
});

test("parses FFmpeg progress, NVEncC progress, ffprobe JSON, and CLI args", () => {
  const ff = parseFfmpegProgressLine("out_time_us=5000000", 10);
  expect(ff?.percent).toBe(50);
  const ffOutTime = parseFfmpegProgressLine("out_time=00:00:07.500000", 10);
  expect(ffOutTime?.percent).toBe(75);
  const ffSpeed = parseFfmpegProgressLine("speed=12.4x", 10);
  expect(ffSpeed?.speed).toBe("12.4x");
  expect(ffSpeed?.percent).toBe(undefined);
  const ffFps = parseFfmpegProgressLine("fps=60.5", 10);
  expect(ffFps?.fps).toBe("60.5 fps");
  expect(ffFps?.percent).toBe(undefined);

  const nv = parseNvencProgressLine(
    "[64.5%] 1500 frames: 410.25 fps, 8500 kb/s, remain 0:00:03",
  );
  expect(nv?.percent).toBe(64.5);
  expect(nv?.fps).toBe("410.25 fps");
  expect(nv?.eta).toBe("0:00:03");

  // NVEncC frame-only progress line without [xx%] falls back to duration * fps
  const nvFramesOnly = parseNvencProgressLine(
    "150 frames: 300.0 fps, 8200 kb/s",
    10,
    30,
  );
  expect(nvFramesOnly?.percent).toBe(50);
  expect(nvFramesOnly?.fps).toBe("300.0 fps");

  const info = parseFfprobeJson(
    JSON.stringify({
      format: {
        duration: "120.5",
        size: "104857600",
        bit_rate: "6960000",
        format_name: "mov,mp4,m4a",
      },
      streams: [
        {
          codec_type: "video",
          codec_name: "h264",
          width: 1920,
          height: 1080,
          avg_frame_rate: "60000/1001",
        },
        { codec_type: "audio", codec_name: "aac" },
      ],
    }),
    "E:\\Videos\\sample.mp4",
  );
  expect(info.width).toBe(1920);
  expect(info.height).toBe(1080);
  expect(info.fps).toBe(59.94);
  expect(info.videoCodec).toBe("H264");
  expect(info.audioCodec).toBe("AAC");

  expect(splitCliArgs('-threads 0 --tag "my clip"')).toEqual([
    "-threads",
    "0",
    "--tag",
    "my clip",
  ]);
});

test("detects HDR10 / HLG from ffprobe and builds FFmpeg & NVEncC HDR-to-SDR commands", () => {
  const hdrInfo = parseFfprobeJson(
    JSON.stringify({
      format: { duration: "20.0", format_name: "matroska,webm" },
      streams: [
        {
          codec_type: "video",
          codec_name: "hevc",
          width: 3840,
          height: 2160,
          avg_frame_rate: "60/1",
          color_transfer: "smpte2084",
          color_primaries: "bt2020",
          color_space: "bt2020nc",
          pix_fmt: "yuv420p10le",
        },
      ],
    }),
    "E:\\Videos\\hdr10.mkv",
  );
  expect(hdrInfo.isHdr).toBe(true);
  expect(hdrInfo.hdrFormat).toBe("HDR10");

  const hlgInfo = parseFfprobeJson(
    JSON.stringify({
      format: { duration: "10.0", format_name: "mov,mp4" },
      streams: [
        {
          codec_type: "video",
          codec_name: "hevc",
          color_transfer: "arib-std-b67",
          color_primaries: "bt2020",
          pix_fmt: "yuv420p10le",
        },
      ],
    }),
    "E:\\Videos\\iphone_hlg.mov",
  );
  expect(hlgInfo.isHdr).toBe(true);
  expect(hlgInfo.hdrFormat).toBe("HLG");

  const clip: ClipSegment = { id: "h1", name: "hdr", start: 0, end: 5 };

  // FFmpeg zscale+tonemap filter for HLG + Mobius
  const hlgFilter = buildFfmpegHdrToSdrFilter(
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "ffmpeg_encode",
      hdrToSdr: true,
      hdrTonemap: "mobius",
      hdrInputTransfer: "auto",
      hdrPeakNits: 1000,
      hdrDesat: 0.5,
    },
    "arib-std-b67",
  );
  expect(hlgFilter).toContain("tin=arib-std-b67");
  expect(hlgFilter).toContain("tonemap=tonemap=mobius:desat=0.5:peak=10");
  expect(hlgFilter).toContain("format=yuv420p");

  // FFmpeg encode command with HDR-to-SDR BT.709 tags
  const ffHdrCmd = buildClipCommand(
    "E:\\Videos\\hdr10.mkv",
    clip,
    "E:\\Videos\\hdr10_sdr.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "ffmpeg_encode",
      ffmpegCodec: "h264_nvenc",
      hdrToSdr: true,
      hdrTonemap: "hable",
      hdrPeakNits: 1000,
    },
    DEFAULT_TOOL_PATHS,
    "NVEncC64",
    "smpte2084",
  );
  expect(ffHdrCmd.args).toContain("-vf");
  expect(ffHdrCmd.args).toContain("-color_primaries");
  expect(ffHdrCmd.args).toContain("bt709");

  // NVEncC command with GPU --vpp-colorspace hdr2sdr=bt2390
  const nvHdrCmd = buildClipCommand(
    "E:\\Videos\\hdr10.mkv",
    clip,
    "E:\\Videos\\hdr10_sdr.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "nvencc",
      hdrToSdr: true,
      hdrTonemap: "bt2390",
      hdrInputTransfer: "pq",
      hdrPeakNits: 1200,
    },
    DEFAULT_TOOL_PATHS,
    "NVEncC64",
    "smpte2084",
  );
  expect(nvHdrCmd.args).toContain("--vpp-colorspace");
  const vppArg = nvHdrCmd.args[nvHdrCmd.args.indexOf("--vpp-colorspace") + 1];
  expect(vppArg).toContain("transfer=smpte2084:bt709");
  expect(vppArg).toContain("hdr2sdr=bt2390");
  expect(vppArg).toContain("source_peak=1200");
  expect(nvHdrCmd.args).toContain("--output-depth");
  expect(nvHdrCmd.args).toContain("8");
});

test("resolves output resolutions (landscape, portrait, custom) for FFmpeg and NVEncC", () => {
  const clip: ClipSegment = { id: "r1", name: "res", start: 0, end: 4 };

  // Landscape 4K -> 1080p
  const land = resolveOutputResolution(
    { resolutionPreset: "1080p", customWidth: 1920, customHeight: 1080 },
    { width: 3840, height: 2160 },
  );
  expect(land?.ffmpegScaleFilter).toBe("scale=-2:1080:flags=lanczos");
  expect(land?.nvencOutputRes).toBe("-2x1080");
  expect(land?.displayLabel).toBe("1920×1080");

  // Portrait 9:16 2160x3840 -> 1080p scales short side to 1080x1920
  const port = resolveOutputResolution(
    { resolutionPreset: "1080p", customWidth: 1920, customHeight: 1080 },
    { width: 2160, height: 3840 },
  );
  expect(port?.ffmpegScaleFilter).toBe("scale=1080:-2:flags=lanczos");
  expect(port?.nvencOutputRes).toBe("1080x-2");
  expect(port?.displayLabel).toBe("1080×1920");

  // Custom width-only auto height
  const customW = resolveOutputResolution(
    { resolutionPreset: "custom", customWidth: 1280, customHeight: 0 },
    { width: 1920, height: 1080 },
  );
  expect(customW?.ffmpegScaleFilter).toBe("scale=1280:-2:flags=lanczos");
  expect(customW?.nvencOutputRes).toBe("1280x-2");
  expect(customW?.displayLabel).toBe("1280×720");

  // FFmpeg combined scale + HDR-to-SDR puts scale before zscale
  const ffBoth = buildClipCommand(
    "E:\\Videos\\4k_hdr.mkv",
    clip,
    "E:\\Videos\\1080p_sdr.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "ffmpeg_encode",
      resolutionPreset: "1080p",
      hdrToSdr: true,
    },
    DEFAULT_TOOL_PATHS,
    "NVEncC64",
    "smpte2084",
    { width: 3840, height: 2160 },
  );
  const vfVal = ffBoth.args[ffBoth.args.indexOf("-vf") + 1];
  expect(vfVal.startsWith("scale=-2:1080:flags=lanczos,zscale=")).toBe(true);

  // NVEncC uses --output-res + --vpp-resize spline36
  const nvRes = buildClipCommand(
    "E:\\Videos\\4k.mp4",
    clip,
    "E:\\Videos\\720p.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "nvencc",
      resolutionPreset: "720p",
    },
    DEFAULT_TOOL_PATHS,
    "NVEncC64",
    null,
    { width: 3840, height: 2160 },
  );
  expect(nvRes.args).toContain("--output-res");
  expect(nvRes.args[nvRes.args.indexOf("--output-res") + 1]).toBe("-2x720");
  expect(nvRes.args).toContain("--vpp-resize");
  expect(nvRes.args[nvRes.args.indexOf("--vpp-resize") + 1]).toBe("spline36");
});

test("calculates target file size bitrates and builds FFmpeg & NVEncC VBR commands", () => {
  // 25 MB for 60 seconds with AAC audio (~3277 kbps total -> 192k audio -> ~3084k video)
  const plan = calculateTargetBitrate({
    targetSizeMb: 25,
    durationSec: 60,
    audioMode: "aac",
  });
  expect(plan).not.toBe(null);
  expect(plan!.audioBitrateKbps).toBe(192);
  expect(plan!.videoBitrateKbps).toBeGreaterThan(2800);
  expect(plan!.videoBitrateKbps).toBeLessThan(3300);
  expect(plan!.tooTight).toBe(false);

  // Tight budget: 8 MB for 600s scales AAC down and marks tooTight
  const tight = calculateTargetBitrate({
    targetSizeMb: 8,
    durationSec: 600,
    audioMode: "aac",
  });
  expect(tight!.audioBitrateKbps).toBe(64);
  expect(tight!.tooTight).toBe(true);
  expect(tight!.videoBitrateKbps).toBe(100);

  // Audio none reserves 0 kbps for audio
  const silent = calculateTargetBitrate({
    targetSizeMb: 10,
    durationSec: 20,
    audioMode: "none",
  });
  expect(silent!.audioBitrateKbps).toBe(0);

  const clip: ClipSegment = { id: "t1", name: "target", start: 0, end: 30 };

  // FFmpeg libx264 uses -b:v / -maxrate / -bufsize instead of -crf
  const ffTarget = buildClipCommand(
    "E:\\Videos\\demo.mp4",
    clip,
    "E:\\Videos\\demo_8mb.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "ffmpeg_encode",
      ffmpegCodec: "libx264",
      targetSizeEnabled: true,
      targetSizeMb: 8,
      audioMode: "aac",
    },
    DEFAULT_TOOL_PATHS,
  );
  expect(ffTarget.args).not.toContain("-crf");
  expect(ffTarget.args).toContain("-b:v");
  expect(ffTarget.args).toContain("-maxrate");
  expect(ffTarget.args).toContain("-bufsize");

  // NVEncC uses --vbr <kbps> / --max-bitrate / --vbv-bufsize instead of --vbr-quality
  const nvTarget = buildClipCommand(
    "E:\\Videos\\demo.mp4",
    clip,
    "E:\\Videos\\demo_8mb.mp4",
    {
      ...DEFAULT_EXPORT_SETTINGS,
      mode: "nvencc",
      targetSizeEnabled: true,
      targetSizeMb: 8,
      audioMode: "aac",
    },
    DEFAULT_TOOL_PATHS,
  );
  expect(nvTarget.args).not.toContain("--vbr-quality");
  expect(nvTarget.args).not.toContain("--cqp");
  expect(nvTarget.args).toContain("--vbr");
  expect(nvTarget.args).toContain("--max-bitrate");
  expect(nvTarget.args).toContain("--vbv-bufsize");
});

test("resolves unique numbered output paths on filename conflict", async () => {
  expect(buildNumberedPath("E:\\Videos\\demo_clip_01.mp4", 1)).toBe(
    "E:\\Videos\\demo_clip_01_1.mp4",
  );
  expect(buildNumberedPath("E:\\Videos\\demo_clip_01.mp4", 3)).toBe(
    "E:\\Videos\\demo_clip_01_3.mp4",
  );

  const existing = new Set([
    "e:/videos/demo_clip_01.mp4",
    "e:/videos/demo_clip_01_1.mp4",
  ]);
  const exists = async (p: string) =>
    existing.has(p.replace(/\\/g, "/").toLowerCase());
  const reserved = new Set<string>();

  const first = await resolveUniqueOutputPath(
    "E:\\Videos\\demo_clip_01.mp4",
    exists,
    reserved,
  );
  expect(first).toBe("E:\\Videos\\demo_clip_01_2.mp4");

  // Second request for the same base path in the same batch avoids clobbering _2
  const second = await resolveUniqueOutputPath(
    "E:\\Videos\\demo_clip_01.mp4",
    exists,
    reserved,
  );
  expect(second).toBe("E:\\Videos\\demo_clip_01_3.mp4");
});
