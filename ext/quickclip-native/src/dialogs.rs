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

/// Reveals a file in Windows Explorer, macOS Finder, or the Linux file manager.
pub fn reveal_in_file_manager_blocking(file_path: &str) {
    let trimmed = file_path.trim();
    if trimmed.is_empty() {
        return;
    }

    #[cfg(windows)]
    {
        let normalized = trimmed.replace('/', "\\");
        let _ = Command::new("explorer.exe")
            .arg(format!("/select,{normalized}"))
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
