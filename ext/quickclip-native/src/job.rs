//! Streaming subprocess job with live stdout/stderr callbacks and graceful FFmpeg cancellation.

use std::io::{Read, Write};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

use crate::process_util::configure_no_window;

/// Events sent from background process threads back to the engine-thread async task.
pub enum JobEvent {
    Stdout(String),
    Stderr(String),
    Exit {
        ok: bool,
        cancelled: bool,
        code: Option<i32>,
        error: Option<String>,
    },
}

/// Shared cancellation and graceful-stdin handle for a running `NativeJob`.
pub struct JobControl {
    cancelled: AtomicBool,
    graceful_q: bool,
    q_sent: AtomicBool,
    stdin: Mutex<Option<ChildStdin>>,
}

impl JobControl {
    /// Creates a fresh job control handle.
    pub fn new(graceful_q: bool) -> Self {
        Self {
            cancelled: AtomicBool::new(false),
            graceful_q,
            q_sent: AtomicBool::new(false),
            stdin: Mutex::new(None),
        }
    }

    /// Requests cancellation, immediately sending `q\n` to FFmpeg stdin when graceful mode is enabled.
    pub fn request_cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        if self.graceful_q {
            self.send_graceful_q();
        }
    }

    fn attach_stdin(&self, stdin: Option<ChildStdin>) {
        if let Ok(mut slot) = self.stdin.lock() {
            *slot = stdin;
        }
        // If cancel arrived before stdin was attached, send `q\n` right away.
        if self.cancelled.load(Ordering::SeqCst) && self.graceful_q {
            self.send_graceful_q();
        }
    }

    fn send_graceful_q(&self) {
        if self.q_sent.swap(true, Ordering::SeqCst) {
            return;
        }
        if let Ok(mut slot) = self.stdin.lock()
            && let Some(mut stdin) = slot.take()
        {
            let _ = stdin.write_all(b"q\n");
            let _ = stdin.flush();
        }
    }

    fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }
}

/// Spawns the child process on a background thread and streams stdout/stderr/exit events over `mpsc`.
pub fn spawn_job_thread(
    command: String,
    args: Vec<String>,
    control: Arc<JobControl>,
) -> mpsc::Receiver<JobEvent> {
    let (tx, rx) = mpsc::channel();

    std::thread::spawn(move || {
        if control.is_cancelled() {
            let _ = tx.send(JobEvent::Exit {
                ok: false,
                cancelled: true,
                code: None,
                error: None,
            });
            return;
        }

        let mut cmd = Command::new(&command);
        cmd.args(&args)
            .stdin(if control.graceful_q {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        configure_no_window(&mut cmd);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                let _ = tx.send(JobEvent::Exit {
                    ok: false,
                    cancelled: false,
                    code: None,
                    error: Some(format!("无法启动程序 `{command}`: {e}")),
                });
                return;
            }
        };

        control.attach_stdin(child.stdin.take());
        let stdout_pipe = child.stdout.take();
        let stderr_pipe = child.stderr.take();

        let tx_out = tx.clone();
        let out_thread = std::thread::spawn(move || {
            if let Some(mut pipe) = stdout_pipe {
                let mut buf = [0u8; 4096];
                while let Ok(n) = pipe.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    let chunk = String::from_utf8_lossy(&buf[..n]).into_owned();
                    if tx_out.send(JobEvent::Stdout(chunk)).is_err() {
                        break;
                    }
                }
            }
        });

        let tx_err = tx.clone();
        let err_thread = std::thread::spawn(move || {
            if let Some(mut pipe) = stderr_pipe {
                let mut buf = [0u8; 4096];
                while let Ok(n) = pipe.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    let chunk = String::from_utf8_lossy(&buf[..n]).into_owned();
                    if tx_err.send(JobEvent::Stderr(chunk)).is_err() {
                        break;
                    }
                }
            }
        });

        let mut cancel_started: Option<Instant> = None;
        let status = loop {
            match child.try_wait() {
                Ok(Some(st)) => break Ok(st),
                Ok(None) => {
                    if control.is_cancelled() {
                        if control.graceful_q {
                            control.send_graceful_q();
                            let start = *cancel_started.get_or_insert_with(Instant::now);
                            if start.elapsed() >= Duration::from_millis(900) {
                                let _ = child.kill();
                                let _ = child.wait();
                                break Err(None);
                            }
                        } else {
                            let _ = child.kill();
                            let _ = child.wait();
                            break Err(None);
                        }
                    }
                    std::thread::sleep(Duration::from_millis(20));
                }
                Err(e) => {
                    let _ = child.kill();
                    break Err(Some(format!("等待进程 `{command}` 异常: {e}")));
                }
            }
        };

        let _ = out_thread.join();
        let _ = err_thread.join();

        let was_cancelled = control.is_cancelled();
        let event = match status {
            Ok(st) => {
                let code = st.code();
                if was_cancelled {
                    JobEvent::Exit {
                        ok: false,
                        cancelled: true,
                        code,
                        error: None,
                    }
                } else {
                    JobEvent::Exit {
                        ok: st.success(),
                        cancelled: false,
                        code,
                        error: if st.success() {
                            None
                        } else {
                            Some(format!("进程退出码 {}", code.unwrap_or(-1)))
                        },
                    }
                }
            }
            Err(err_msg) => JobEvent::Exit {
                ok: false,
                cancelled: was_cancelled,
                code: None,
                error: if was_cancelled { None } else { err_msg },
            },
        };
        let _ = tx.send(event);
    });

    rx
}
