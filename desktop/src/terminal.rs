use crate::workspace::ProcessTree;
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use std::{
    io::{Read, Write},
    path::PathBuf,
    sync::Mutex,
    thread,
};

struct Session {
    _tree: ProcessTree,
    input: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
}
#[derive(Default)]
pub struct Terminal(Mutex<Option<Session>>);
impl Terminal {
    pub fn busy(&self) -> bool {
        self.0.lock().unwrap().is_some()
    }
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        cols: cols.clamp(2, 500),
        rows: rows.clamp(2, 250),
        ..Default::default()
    }
}
fn error(e: impl ToString) -> String {
    e.to_string()
}
fn open(
    path: PathBuf,
    cols: u16,
    rows: u16,
    send: impl Fn(Vec<u8>) + Send + 'static,
) -> Result<Session, String> {
    if !path.is_absolute() || !path.is_dir() {
        return Err("Choose a project folder.".into());
    }
    let pair = native_pty_system()
        .openpty(size(cols, rows))
        .map_err(error)?;
    let mut reader = pair.master.try_clone_reader().map_err(error)?;
    let input = pair.master.take_writer().map_err(error)?;
    let tree = ProcessTree::new()?;
    let mut cmd = CommandBuilder::new(
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows folder unavailable")?)
            .join("System32")
            .join("cmd.exe"),
    );
    cmd.arg("/d");
    cmd.env("PATH", hatchdesk::runtimes::search(&path));
    cmd.cwd(path);
    let mut child = pair.slave.spawn_command(cmd).map_err(error)?;
    let result = child
        .as_raw_handle()
        .ok_or_else(|| "Missing terminal handle".to_string())
        .and_then(|h| tree.attach_handle(h));
    if let Err(e) = result {
        let _ = child.kill();
        return Err(e);
    }
    drop(pair.slave);
    thread::spawn(move || {
        let mut buffer = [0; 8192];
        while let Ok(n) = reader.read(&mut buffer) {
            if n == 0 {
                break;
            }
            send(buffer[..n].to_vec())
        }
        send(vec![]);
    });
    Ok(Session {
        _tree: tree,
        input,
        master: pair.master,
    })
}
#[tauri::command]
pub fn terminal_open(
    state: tauri::State<Terminal>,
    path: PathBuf,
    cols: u16,
    rows: u16,
    output: tauri::ipc::Channel<Vec<u8>>,
) -> Result<(), String> {
    let mut active = state.0.lock().unwrap();
    if active.is_some() {
        return Err("Close the other terminal first.".into());
    }
    *active = Some(open(path, cols, rows, move |data| {
        let _ = output.send(data);
    })?);
    Ok(())
}
#[tauri::command]
pub fn terminal_control(
    state: tauri::State<Terminal>,
    action: String,
    data: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> Result<(), String> {
    let mut active = state.0.lock().unwrap();
    if action == "close" {
        active.take();
        return Ok(());
    }
    let terminal = active.as_mut().ok_or("Terminal closed")?;
    match action.as_str() {
        "resize" => terminal
            .master
            .resize(size(cols.unwrap_or(80), rows.unwrap_or(24)))
            .map_err(error),
        "write" => terminal
            .input
            .write_all(data.unwrap_or_default().as_bytes())
            .map_err(error),
        "interrupt" => terminal.input.write_all(&[3]).map_err(error),
        _ => Err("Unknown terminal action".into()),
    }
}

#[test]
fn interactive_session() {
    let (tx, rx) = std::sync::mpsc::channel();
    let mut session = open(std::env::temp_dir(), 80, 25, move |data| {
        let _ = tx.send(data);
    })
    .unwrap();
    thread::sleep(std::time::Duration::from_millis(500));
    session.master.resize(size(92, 30)).unwrap();
    session
        .input
        .write_all(b"\x1b[1;1R@echo off\recho HATCH-%OS%\r")
        .unwrap();
    let mut text = String::new();
    for _ in 0..40 {
        if let Ok(data) = rx.recv_timeout(std::time::Duration::from_millis(150)) {
            text.push_str(&String::from_utf8_lossy(&data));
        }
        if text.contains("HATCH-Windows_NT") {
            break;
        }
    }
    assert!(text.contains("HATCH-Windows_NT"), "{text:?}");
    session
        .input
        .write_all(b"ping -n 30 127.0.0.1 >nul\r")
        .unwrap();
    thread::sleep(std::time::Duration::from_millis(300));
    session.input.write_all(&[3]).unwrap();
    thread::sleep(std::time::Duration::from_millis(250));
    session.input.write_all(b"echo resumed\r").unwrap();
    for _ in 0..40 {
        if let Ok(data) = rx.recv_timeout(std::time::Duration::from_millis(150)) {
            text.push_str(&String::from_utf8_lossy(&data));
        }
        if text.contains("resumed") {
            return;
        }
    }
    panic!("Interrupt failed {text:?}")
}
