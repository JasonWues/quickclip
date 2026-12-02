//! Native OS file/folder pickers (`rfd`) and file manager reveal helpers.

use std::path::Path;
use std::process::{Command, Stdio};

/// Opens a native OS file picker for local video files.
pub fn pick_video_file_blocking() -> Option<String> {
    rfd::FileDialog::new()
        .set_title("选择视频文件")
        .add_filter(
            "视频文件",
            &[
                "mp4", "mkv", "mov", "avi", "webm", "ts", "m2ts", "flv", "m4v", "wmv", "mpg",
                "mpeg",
            ],
        )
        .add_filter("所有文件", &["*"])
        .pick_file()
        .map(|p| p.to_string_lossy().into_owned())
}

/// Opens a native OS folder browser for choosing the export directory.
pub fn pick_output_folder_blocking(initial_dir: Option<String>) -> Option<String> {
    let mut dialog = rfd::FileDialog::new().set_title("选择导出输出目录");
    if let Some(dir) = initial_dir {
        let trimmed = dir.trim();
        if !trimmed.is_empty() {
            let path = Path::new(trimmed);
            if path.is_dir() {
                dialog = dialog.set_directory(path);
            }
        }
    }
    dialog
        .pick_folder()
        .map(|p| p.to_string_lossy().into_owned())
}

/// Opens a native OS file picker for choosing an executable binary (`ffmpeg` / `ffprobe` / `NVEncC64`).
pub fn pick_executable_file_blocking(title: &str) -> Option<String> {
    let mut dialog = rfd::FileDialog::new().set_title(title);
    #[cfg(windows)]
    {
        dialog = dialog.add_filter("可执行文件", &["exe"]);
    }
    dialog = dialog.add_filter("所有文件", &["*"]);
    dialog
        .pick_file()
        .map(|p| p.to_string_lossy().into_owned())
}

/// Builds the raw Windows `explorer.exe` argument string for revealing a file or opening a folder.
///
/// Using `CommandExt::raw_arg` avoids Rust's default quoting of `"/select,path"` (quote before
/// `/select,`), which causes `explorer.exe` to fail on paths with spaces and fall back to Documents.
#[cfg(any(windows, test))]
pub fn build_windows_explorer_raw_arg(file_path: &str, select_file: bool) -> String {
    let clean = file_path.trim().replace('/', "\\").replace('"', "");
    if select_file {
        format!("/select,\"{clean}\"")
    } else {
        format!("\"{clean}\"")
    }
}

/// Reveals a file in Windows Explorer, macOS Finder, or the Linux file manager.
pub fn reveal_in_file_manager_blocking(file_path: &str) {
    let trimmed = file_path.trim();
    if trimmed.is_empty() {
        return;
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        let normalized = trimmed.replace('/', "\\");
        let path = Path::new(&normalized);
        let raw_arg = if path.is_file() {
            build_windows_explorer_raw_arg(&normalized, true)
        } else if path.is_dir() {
            build_windows_explorer_raw_arg(&normalized, false)
        } else if let Some(parent) = path.parent().filter(|p| p.is_dir()) {
            build_windows_explorer_raw_arg(&parent.to_string_lossy(), false)
        } else {
            build_windows_explorer_raw_arg(&normalized, true)
        };

        let _ = Command::new("explorer.exe")
            .raw_arg(raw_arg)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }

    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("open")
            .args(["-R", trimmed])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(parent) = Path::new(trimmed).parent() {
            let _ = Command::new("xdg-open")
                .arg(parent)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_explorer_select_arg_preserving_double_spaces() {
        let path = r"C:\Users\Metatron\Videos\NVIDIA\SEKIRO  SHADOWS DIE TWICE\clip 01.mp4";
        assert_eq!(
            build_windows_explorer_raw_arg(path, true),
            r#"/select,"C:\Users\Metatron\Videos\NVIDIA\SEKIRO  SHADOWS DIE TWICE\clip 01.mp4""#
        );
        assert_eq!(
            build_windows_explorer_raw_arg(
                r"C:\Users\Metatron\Videos\NVIDIA\SEKIRO  SHADOWS DIE TWICE",
                false
            ),
            r#""C:\Users\Metatron\Videos\NVIDIA\SEKIRO  SHADOWS DIE TWICE""#
        );
    }
}
