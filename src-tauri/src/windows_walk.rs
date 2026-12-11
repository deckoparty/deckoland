use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    env, fs,
    io::{BufRead, BufReader},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    AppHandle, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

const WALK: &str = "walk";
const NO_WINDOW: u32 = 0x0800_0000;
const SCAN: &str = include_str!("../../desktop/native/scan.ps1");
const TRAY: &str = "desktop-walk-tray";
const MAX_ITEM_AGE: Duration = Duration::from_secs(8);

#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pet {
    image: String,
    name: String,
}

#[derive(Clone, Copy, Default, Deserialize, Serialize)]
pub struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

impl Rect {
    fn valid(self) -> bool {
        [self.x, self.y, self.w, self.h]
            .iter()
            .all(|v| v.is_finite() && v.abs() <= 250_000.0)
            && self.w > 0.0
            && self.h > 0.0
    }
}

#[derive(Deserialize)]
struct SourceIcon {
    #[serde(flatten)]
    rect: Rect,
    name: String,
    exe: Option<String>,
}
#[derive(Clone, Deserialize, Serialize)]
struct WindowShape {
    #[serde(flatten)]
    rect: Rect,
    title: String,
    id: String,
}
#[derive(Deserialize)]
struct Source {
    icons: Vec<SourceIcon>,
    windows: Vec<WindowShape>,
    taskbar: Option<Rect>,
}

#[derive(Clone, Serialize)]
struct Icon {
    #[serde(flatten)]
    rect: Rect,
    name: String,
    id: Option<u64>,
}
#[derive(Clone, Default, Serialize)]
pub struct Snapshot {
    icons: Vec<Icon>,
    windows: Vec<WindowShape>,
    taskbar: Option<Rect>,
}

#[derive(Clone)]
struct Launcher {
    label: String,
    path: PathBuf,
    expires: Instant,
}
struct Session {
    id: u64,
    pet: Pet,
    process: Option<Child>,
    snapshot: Snapshot,
    launches: HashMap<u64, Launcher>,
    next_id: u64,
    launching: bool,
    hit: Vec<Rect>,
}
#[derive(Default)]
pub struct WalkState {
    sequence: AtomicU64,
    active: Mutex<Option<Session>>,
}

fn fail() -> String {
    "바탕 화면 산책을 열 수 없어요.".into()
}

fn bounded(text: &str, count: usize) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(count)
        .collect()
}

fn application(path: &Path) -> Option<PathBuf> {
    // Reject UNC/device and relative inputs before touching the filesystem.
    let raw = path.to_str()?.as_bytes();
    if raw.len() < 4
        || !raw[0].is_ascii_alphabetic()
        || raw[1] != b':'
        || !matches!(raw[2], b'\\' | b'/')
        || raw[2..].contains(&b':')
    {
        return None;
    }
    if !path.extension()?.to_str()?.eq_ignore_ascii_case("exe") {
        return None;
    }
    let allowed = ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432"]
        .into_iter()
        .filter_map(env::var_os)
        .filter_map(|p| fs::canonicalize(p).ok());
    let real = fs::canonicalize(path).ok()?;
    if !real.is_file()
        || !real.extension()?.to_str()?.eq_ignore_ascii_case("exe")
        || !allowed.into_iter().any(|base| real.starts_with(base))
    {
        return None;
    }
    if [
        "powershell",
        "pwsh",
        "cmd",
        "wscript",
        "cscript",
        "mshta",
        "rundll32",
        "regsvr32",
        "msiexec",
        "python",
        "node",
        "bash",
        "wsl",
    ]
    .contains(&real.file_stem()?.to_str()?.to_ascii_lowercase().as_str())
    {
        return None;
    }
    Some(real)
}

fn scans(app: AppHandle, id: u64, output: impl BufRead) {
    for line in output.lines().map_while(Result::ok) {
        if line.len() > 256 * 1024 {
            continue;
        }
        let Ok(source) = serde_json::from_str::<Source>(&line) else {
            continue;
        };
        let icons = source
            .icons
            .into_iter()
            .take(160)
            .filter(|icon| icon.rect.valid())
            .map(|icon| {
                (
                    icon.rect,
                    bounded(&icon.name, 80),
                    icon.exe.and_then(|p| application(Path::new(&p))),
                )
            })
            .collect::<Vec<_>>();
        let state = app.state::<WalkState>();
        let mut active = state.active.lock().unwrap();
        let Some(session) = active.as_mut().filter(|s| s.id == id) else {
            return;
        };
        let until = Instant::now() + MAX_ITEM_AGE;
        let mut found = HashMap::new();
        session.snapshot = Snapshot {
            icons: icons
                .into_iter()
                .map(|(rect, name, path)| {
                    let launch = path.map(|path| {
                        let known = session
                            .launches
                            .iter()
                            .find(|(_, item)| item.path == path && item.label == name)
                            .map(|(id, _)| *id);
                        let id = known.unwrap_or_else(|| {
                            session.next_id += 1;
                            session.next_id
                        });
                        found.insert(
                            id,
                            Launcher {
                                label: name.clone(),
                                path,
                                expires: until,
                            },
                        );
                        id
                    });
                    Icon {
                        rect,
                        name,
                        id: launch,
                    }
                })
                .collect(),
            windows: source
                .windows
                .into_iter()
                .take(160)
                .filter(|item| item.rect.valid())
                .map(|mut item| {
                    item.title = bounded(&item.title, 80);
                    item.id = bounded(&item.id, 24);
                    item
                })
                .collect(),
            taskbar: source.taskbar.filter(|rect| rect.valid()),
        };
        session.launches = found;
    }
    let state = app.state::<WalkState>();
    if let Some(session) = state.active.lock().unwrap().as_mut().filter(|s| s.id == id) {
        session.snapshot = Snapshot::default();
        session.launches.clear();
    };
}

fn scanner(app: &AppHandle, id: u64) -> Option<Child> {
    let root = env::var_os("SystemRoot")?;
    let powershell = PathBuf::from(root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let script = STANDARD.encode(
        SCAN.encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect::<Vec<_>>(),
    );
    let mut child = Command::new(powershell)
        .args([
            "-NoProfile",
            "-NoLogo",
            "-NonInteractive",
            "-Sta",
            "-EncodedCommand",
            &script,
        ])
        .env("DECKOLAND_DESKTOP_PID", std::process::id().to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(NO_WINDOW)
        .spawn()
        .ok()?;
    if let Some(stdout) = child.stdout.take() {
        let app = app.clone();
        thread::spawn(move || scans(app, id, BufReader::new(stdout)));
    }
    Some(child)
}

pub fn stop(app: &AppHandle, reopen: bool) {
    let state = app.state::<WalkState>();
    let ended = state.active.lock().unwrap().take();
    if let Some(mut session) = ended {
        if let Some(mut child) = session.process.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
    if let Some(window) = app.get_webview_window(WALK) {
        let _ = window.destroy();
    }
    if let Some(tray) = app.tray_by_id(TRAY) {
        let _ = tray.set_visible(false);
    }
    if reopen {
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.show();
            let _ = main.unminimize();
            let _ = main.set_focus();
        }
    }
}

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    app.manage(WalkState::default());
    let home = MenuItem::with_id(app, "walk-home", "집으로 돌아가기", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "walk-quit", "덱코랜드 종료", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&home, &quit])?;
    let tray = TrayIconBuilder::with_id(TRAY)
        .icon(Image::from_bytes(include_bytes!(
            "../../desktop/native/tray.png"
        ))?)
        .tooltip("덱코랜드 · 바탕 화면 산책")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "walk-home" => stop(app, true),
            "walk-quit" => {
                stop(app, false);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                stop(tray.app_handle(), true);
            }
        })
        .build(app)?;
    tray.set_visible(false)
}

fn accepted(window: &WebviewWindow, is_main: bool) -> bool {
    let path = if is_main { "/index.html" } else { "/walk.html" };
    window.label() == if is_main { "main" } else { WALK }
        && window.url().is_ok_and(|url| {
            super::window_origin(&url) && (url.path() == path || (is_main && url.path() == "/"))
        })
}

#[tauri::command]
pub async fn start_walk(window: WebviewWindow, app: AppHandle, pet: Pet) -> Result<(), String> {
    if !accepted(&window, true)
        || pet.image.len() > 500_000
        || !pet
            .image
            .strip_prefix("data:image/png;base64,")
            .is_some_and(|data| {
                data.starts_with("iVBORw0KGgo")
                    && data
                        .bytes()
                        .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'+' | b'/' | b'='))
            })
    {
        return Err(fail());
    }
    if !confirm(
        &window,
        "덱코랜드 · 바탕 화면 산책",
        "산책 중에만 이 PC의 바탕 화면 아이콘과 열린 창 이름을 읽어요. 정보는 이 기기를 벗어나지 않으며, 앱은 별도로 확인한 뒤에만 열어요. 산책을 시작할까요?",
    )
    .await?
    {
        return Err("산책을 시작하지 않았어요.".into());
    }
    let state = app.state::<WalkState>();
    let id = state.sequence.fetch_add(1, Ordering::Relaxed) + 1;
    {
        let mut active = state.active.lock().unwrap();
        if active.is_some() {
            return Ok(());
        }
        *active = Some(Session {
            id,
            pet: Pet {
                name: bounded(&pet.name, 48),
                ..pet
            },
            process: None,
            snapshot: Snapshot::default(),
            launches: HashMap::new(),
            next_id: id * 10_000,
            launching: false,
            hit: vec![],
        });
    }
    if let Err(error) = show_walk(&app, id) {
        stop(&app, true);
        return Err(error);
    }
    Ok(())
}

fn show_walk(app: &AppHandle, id: u64) -> Result<(), String> {
    let monitors = app.available_monitors().map_err(|_| fail())?;
    let (mut x0, mut y0, mut x1, mut y1) = (i32::MAX, i32::MAX, i32::MIN, i32::MIN);
    for m in &monitors {
        let (p, s) = (m.position(), m.size());
        x0 = x0.min(p.x);
        y0 = y0.min(p.y);
        x1 = x1.max(p.x.saturating_add(s.width as i32));
        y1 = y1.max(p.y.saturating_add(s.height as i32));
    }
    if x1 <= x0 || y1 <= y0 {
        return Err(fail());
    }
    let walk = WebviewWindowBuilder::new(app, WALK, WebviewUrl::App("walk.html".into()))
        .title("덱코랜드 · 바탕 화면 산책")
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(false)
        .on_navigation(|url| super::window_origin(url) && url.path() == "/walk.html")
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()
        .map_err(|_| fail())?;
    walk.set_position(PhysicalPosition::new(x0, y0))
        .map_err(|_| fail())?;
    walk.set_size(PhysicalSize::new((x1 - x0) as u32, (y1 - y0) as u32))
        .map_err(|_| fail())?;
    walk.set_ignore_cursor_events(true).map_err(|_| fail())?;
    app.tray_by_id(TRAY)
        .ok_or_else(fail)?
        .set_visible(true)
        .map_err(|_| fail())?;
    walk.show().map_err(|_| fail())?;
    if let Some(main) = app.get_webview_window("main") {
        main.hide().map_err(|_| fail())?;
    }
    let state = app.state::<WalkState>();
    let mut active = state.active.lock().unwrap();
    let session = active.as_mut().filter(|s| s.id == id).ok_or_else(fail)?;
    session.process = scanner(app, id);
    if session.process.is_none() {
        return Err(fail());
    }
    drop(active);
    let app = app.clone();
    thread::spawn(move || {
        let mut listening = false;
        loop {
            thread::sleep(Duration::from_millis(30));
            let state = app.state::<WalkState>();
            let active = state.active.lock().unwrap();
            let Some(session) = active.as_ref().filter(|s| s.id == id) else {
                return;
            };
            let Some(walk) = app.get_webview_window(WALK) else {
                return;
            };
            let Ok(p) = walk.cursor_position() else {
                continue;
            };
            let hit = session
                .hit
                .iter()
                .any(|r| p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
            drop(active);
            if hit != listening {
                if walk.set_ignore_cursor_events(!hit).is_err() {
                    stop(&app, true);
                    return;
                }
                listening = hit;
            }
        }
    });
    Ok(())
}

#[derive(Serialize)]
pub struct Info {
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    scale: f64,
    primary: Rect,
    image: String,
    name: String,
}

#[tauri::command]
pub fn get_walk_info(
    window: WebviewWindow,
    app: AppHandle,
    state: State<'_, WalkState>,
) -> Result<Info, String> {
    if !accepted(&window, false) {
        return Err(fail());
    }
    let pos = window.outer_position().map_err(|_| fail())?;
    let size = window.outer_size().map_err(|_| fail())?;
    let primary = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| Rect {
            x: m.position().x.into(),
            y: m.position().y.into(),
            w: m.size().width.into(),
            h: m.size().height.into(),
        })
        .unwrap_or(Rect {
            x: pos.x.into(),
            y: pos.y.into(),
            w: size.width.into(),
            h: size.height.into(),
        });
    let active = state.active.lock().unwrap();
    let s = active.as_ref().ok_or_else(fail)?;
    Ok(Info {
        x: pos.x,
        y: pos.y,
        w: size.width,
        h: size.height,
        scale: window.scale_factor().unwrap_or(1.0),
        primary,
        image: s.pet.image.clone(),
        name: s.pet.name.clone(),
    })
}

#[tauri::command]
pub fn get_walk_scan(
    window: WebviewWindow,
    state: State<'_, WalkState>,
) -> Result<Snapshot, String> {
    if !accepted(&window, false) {
        return Err(fail());
    }
    state
        .active
        .lock()
        .unwrap()
        .as_ref()
        .map(|s| s.snapshot.clone())
        .ok_or_else(fail)
}

#[tauri::command]
pub fn set_walk_hit(
    window: WebviewWindow,
    state: State<'_, WalkState>,
    rects: Vec<Rect>,
) -> Result<(), String> {
    if !accepted(&window, false)
        || rects.len() > 2
        || rects
            .iter()
            .any(|r| !r.valid() || r.w > 1100. || r.h > 850.)
    {
        return Err(fail());
    }
    let mut active = state.active.lock().unwrap();
    active.as_mut().ok_or_else(fail)?.hit = rects;
    Ok(())
}

#[tauri::command]
pub fn go_home(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    if !accepted(&window, false) {
        return Err(fail());
    }
    stop(&app, true);
    Ok(())
}

#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(hwnd: isize, text: *const u16, caption: *const u16, style: u32) -> i32;
}

async fn confirm(window: &WebviewWindow, caption: &str, text: &str) -> Result<bool, String> {
    let caption: Vec<u16> = caption.encode_utf16().chain(Some(0)).collect();
    let text: Vec<u16> = text.encode_utf16().chain(Some(0)).collect();
    let hwnd = window.hwnd().map_err(|_| fail())?.0 as isize;
    tauri::async_runtime::spawn_blocking(move || {
        // YES/NO with explicit confirmation, default No. Modal to the parent window.
        unsafe {
            MessageBoxW(
                hwnd,
                text.as_ptr(),
                caption.as_ptr(),
                0x0004 | 0x0100 | 0x40000,
            ) == 6
        }
    })
    .await
    .map_err(|_| fail())
}

#[tauri::command]
pub async fn open_item(window: WebviewWindow, app: AppHandle, id: u64) -> Result<bool, String> {
    if !accepted(&window, false) {
        return Err(fail());
    }
    let state = app.state::<WalkState>();
    let (session_id, launch) = {
        let mut active = state.active.lock().unwrap();
        let s = active.as_mut().ok_or_else(fail)?;
        if s.launching {
            return Ok(false);
        }
        let launch = s
            .launches
            .get(&id)
            .filter(|item| item.expires > Instant::now())
            .ok_or_else(fail)?
            .clone();
        s.launching = true;
        (s.id, launch)
    };
    let approved = confirm(
        &window,
        "덱코랜드 · 앱 열기",
        &format!("바탕 화면의 ‘{}’ 앱을 열까요?", launch.label),
    )
    .await;
    let mut active = state.active.lock().unwrap();
    let Some(session) = active.as_mut().filter(|s| s.id == session_id) else {
        return Ok(false);
    };
    session.launching = false;
    if !approved? {
        return Ok(false);
    }
    if !session.launches.remove(&id).is_some_and(|item| {
        item.expires > Instant::now() && item.label == launch.label && item.path == launch.path
    }) {
        return Ok(false);
    }
    let raw = launch
        .path
        .to_str()
        .and_then(|p| p.strip_prefix(r"\\?\"))
        .ok_or_else(fail)?;
    let path = application(Path::new(raw))
        .filter(|p| p == &launch.path)
        .ok_or_else(fail)?;
    let parent = path.parent().ok_or_else(fail)?;
    // CreateProcess with the validated executable path and no user arguments. No ShellExecute/runas.
    Ok(Command::new(&path).current_dir(parent).spawn().is_ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_network_shell_data_and_relative_launch_targets() {
        for target in [
            r"\\server\share\App.exe",
            r"C:\App.exe:stream",
            "https://example.com",
            "shell:AppsFolder",
            "App.exe",
            r"C:\Files\play.bat",
            r"C:\Files\play.lnk",
            r"C:\Files\note.txt",
            r"C:\Files\link.url",
        ] {
            assert!(application(Path::new(target)).is_none(), "{target}");
        }
    }

    #[test]
    fn display_snapshots_cannot_serialize_internal_executable_paths() {
        let input: Source = serde_json::from_str(r#"{"icons":[{"name":"앱","x":1,"y":2,"w":16,"h":17,"exe":"C:/not-shared.exe"}],"windows":[],"taskbar":null}"#).unwrap();
        let mut out = Snapshot::default();
        out.icons = input
            .icons
            .into_iter()
            .map(|i| Icon {
                name: i.name,
                rect: i.rect,
                id: Some(23),
            })
            .collect();
        let wire = serde_json::to_string(&out).unwrap();
        assert!(wire.contains("앱"));
        assert!(wire.contains("23"));
        assert!(!wire.contains("not-shared.exe"));
    }
}
