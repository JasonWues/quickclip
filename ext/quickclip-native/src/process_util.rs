//! Cross-platform subprocess and path utilities for QuickClip.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// Configures a child process to suppress console windows on Windows.
pub fn configure_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

/// Output captured from a one-shot native command execution.
#[derive(Debug, Clone)]
pub struct RawExecOutput {
    pub code: i32,
    pub stdout: String,
    pub stderr: String,
    pub timed_out: bool,
}

/// Runs a command synchronously on a worker thread with concurrent pipe readers and optional timeout.
pub fn run_command_blocking(
    command: &str,
    args: &[String],
    timeout_ms: Option<u32>,
) -> Result<RawExecOutput, String> {
    let mut cmd = Command::new(command);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    configure_no_window(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("无法启动程序 `{command}`: {e}"))?;

    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();

    let stdout_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut pipe) = stdout_pipe {
            let _ = pipe.read_to_end(&mut buf);
        }
        String::from_utf8_lossy(&buf).into_owned()
    });

    let stderr_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut pipe) = stderr_pipe {
            let _ = pipe.read_to_end(&mut buf);
        }
        String::from_utf8_lossy(&buf).into_owned()
    });

    let deadline = timeout_ms.map(|ms| Instant::now() + Duration::from_millis(u64::from(ms)));
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if let Some(limit) = deadline
                    && Instant::now() >= limit
                {
                    timed_out = true;
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }
                std::thread::sleep(Duration::from_millis(12));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = stdout_handle.join();
                let _ = stderr_handle.join();
                return Err(format!("等待进程 `{command}` 失败: {e}"));
            }
        }
    };

    let stdout = stdout_handle.join().unwrap_or_default();
    let stderr = stderr_handle.join().unwrap_or_default();
    let code = status.and_then(|s| s.code()).unwrap_or(-1);

    Ok(RawExecOutput {
        code,
        stdout,
        stderr,
        timed_out,
    })
}

/// Converts a local filesystem path into a properly percent-encoded `file:///` URL.
pub fn path_to_file_url(path: &Path) -> String {
    let raw = path.to_string_lossy().replace('\\', "/");
    let mut out = String::with_capacity(raw.len() + 16);
    if raw.starts_with('/') {
        out.push_str("file://");
    } else {
        out.push_str("file:///");
    }

    for (idx, b) in raw.bytes().enumerate() {
        let keep_colon = b == b':' && idx == 1 && raw.as_bytes().first().is_some_and(u8::is_ascii_alphabetic);
        if b.is_ascii_alphanumeric() || matches!(b, b'/' | b'-' | b'_' | b'.' | b'~') || keep_colon {
            out.push(b as char);
        } else {
            out.push('%');
            out.push_str(&format!("{b:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_windows_path_with_spaces_and_symbols() {
        let url = path_to_file_url(Path::new(r"E:\My Videos\clip #1 (HDR).mp4"));
        assert_eq!(url, "file:///E:/My%20Videos/clip%20%231%20%28HDR%29.mp4");
    }

    #[test]
    fn converts_unix_path() {
        let url = path_to_file_url(Path::new("/tmp/quick clip/frame_01.jpg"));
        assert_eq!(url, "file:///tmp/quick%20clip/frame_01.jpg");
    }
}
