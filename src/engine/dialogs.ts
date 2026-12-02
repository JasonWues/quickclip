import { NativeDialogs } from "quickclip-native";

/** Opens the OS native file dialog to select a local video file without reading bytes into memory. */
export async function pickVideoFile(): Promise<string | null> {
  try {
    return await NativeDialogs.pickVideoFile();
  } catch {
    return null;
  }
}

/** Opens the OS native folder browser to select an export output directory. */
export async function pickOutputFolder(initialDir?: string): Promise<string | null> {
  try {
    return await NativeDialogs.pickOutputFolder(initialDir ?? null);
  } catch {
    return null;
  }
}

/** Opens the OS native file dialog to pick an executable (ffmpeg / ffprobe / NVEncC64). */
export async function pickExecutableFile(title: string): Promise<string | null> {
  try {
    return await NativeDialogs.pickExecutableFile(title);
  } catch {
    return null;
  }
}

/** Reveals an exported file in Windows Explorer / Finder / file manager. */
export async function revealInFileManager(filePath: string): Promise<void> {
  if (!filePath) return;
  try {
    await NativeDialogs.revealInFileManager(filePath);
  } catch {
    // Ignore file manager launch failures.
  }
}
