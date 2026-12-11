#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod roaming;
#[cfg(any(target_os = "macos", windows))]
mod updates;
#[cfg(target_os = "windows")]
mod windows_walk;

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{MenuBuilder, SubmenuBuilder},
    webview::NewWindowResponse,
    AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder,
};

const ONLINE: &str = "https://land.decko.party/";
static PET_OPENING: AtomicBool = AtomicBool::new(false);

fn window_origin(url: &Url) -> bool {
    url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && matches!(
            (url.scheme(), url.host_str()),
            ("tauri", Some("localhost")) | ("http", Some("tauri.localhost"))
        )
}

fn open_online() {
    // The application never navigates a webview to an external page, and no JS
    // command or opener permission is registered. Only this fixed URL can leave.
    if let Err(message) = tauri_plugin_opener::open_url(ONLINE, None::<&str>) {
        eprintln!("Could not open the default browser: {message}");
    }
}

fn game_window(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window("main") {
        window.show()?;
        let _ = window.unminimize();
        return window.set_focus();
    }
    #[cfg(target_os = "windows")]
    let (width, height, min_width, min_height) = (492.0, 680.0, 370.0, 520.0);
    #[cfg(not(target_os = "windows"))]
    let (width, height, min_width, min_height) = (1280.0, 800.0, 700.0, 480.0);
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("덱코랜드")
        .inner_size(width, height)
        .min_inner_size(min_width, min_height)
        .center()
        .on_navigation(|url| {
            if url.as_str() == ONLINE {
                open_online();
                return false;
            }
            window_origin(url) && matches!(url.path(), "/" | "/index.html")
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()?;
    Ok(())
}

fn pet_window(app: &AppHandle) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window("pet") {
        window.show()?;
        let _ = window.unminimize();
        return window.set_focus();
    }
    if PET_OPENING.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let opened = WebviewWindowBuilder::new(app, "pet", WebviewUrl::App("pet.html".into()))
        .title("작은 덱코")
        .inner_size(158.0, 140.0)
        .resizable(false)
        .maximizable(false)
        .always_on_top(true)
        .center()
        .on_navigation(|url| window_origin(url) && url.path() == "/pet.html")
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build();
    PET_OPENING.store(false, Ordering::SeqCst);
    opened.map(|_| ())
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "windows")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        windows_walk::start_walk,
        windows_walk::get_walk_info,
        windows_walk::get_walk_scan,
        windows_walk::set_walk_hit,
        windows_walk::go_home,
        windows_walk::open_item,
    ]);
    let app = builder
        .menu(|app| {
            let menu = SubmenuBuilder::new(app, "덱코랜드")
                .text("open-game", "혼자 마을")
                .text("open-online", "온라인 마을 · 브라우저")
                .text("open-pet", "작은 덱코 띄우기")
                .text("roam-start", "덱코 산책 시작·계속")
                .text("roam-pause", "덱코 산책 잠시 멈추기")
                .text("roam-stop", "산책하는 덱코 닫기")
                .separator()
                .quit_with_text("덱코랜드 종료")
                .build()?;
            MenuBuilder::new(app).item(&menu).build()
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open-online" => open_online(),
            "roam-start" => roaming::command(app, roaming::Command::Start),
            "roam-pause" => roaming::command(app, roaming::Command::Pause),
            "roam-stop" => roaming::command(app, roaming::Command::Stop),
            id @ ("open-game" | "open-pet") => {
                // On Windows a WebView2 window must not be built synchronously
                // from the running window callback.
                let app = app.clone();
                let pet = id == "open-pet";
                std::thread::spawn(move || {
                    if let Err(message) = if pet {
                        pet_window(&app)
                    } else {
                        game_window(&app)
                    } {
                        eprintln!("Could not open a Deckoland window: {message}");
                    }
                });
            }
            _ => {}
        })
        .on_window_event(|window, event| {
            #[cfg(target_os = "windows")]
            if window.label() == "walk"
                && matches!(event, tauri::WindowEvent::CloseRequested { .. })
            {
                windows_walk::stop(window.app_handle(), true);
            }
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                #[cfg(target_os = "windows")]
                windows_walk::stop(window.app_handle(), false);
                roaming::command(window.app_handle(), roaming::Command::Stop);
            }
        })
        .setup(|app| {
            game_window(app.handle())?;
            roaming::install(app.handle().clone());
            #[cfg(target_os = "windows")]
            windows_walk::install(app.handle())?;
            #[cfg(any(target_os = "macos", windows))]
            updates::start(app)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("could not start Deckoland desktop");

    app.run(|app, event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen {
            has_visible_windows: false,
            ..
        } = event
        {
            let _ = game_window(app);
        }
        #[cfg(target_os = "windows")]
        if let tauri::RunEvent::Exit = event {
            windows_walk::stop(app, false);
        }
        #[cfg(any(target_os = "macos", windows))]
        if let tauri::RunEvent::Exit = event {
            updates::on_exit(app);
        }
        #[cfg(not(any(target_os = "macos", windows)))]
        let _ = (app, event);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_local_packaged_origins_may_load_in_webviews() {
        for raw in ["tauri://localhost/", "http://tauri.localhost/pet.html"] {
            assert!(window_origin(&Url::parse(raw).unwrap()), "{raw}");
        }
        for raw in [
            ONLINE,
            "https://tauri.localhost/",
            "http://tauri.localhost:8787/",
            "http://tauri.localhost.example/",
            "http://user@tauri.localhost/",
            "file:///tmp/index.html",
        ] {
            assert!(!window_origin(&Url::parse(raw).unwrap()), "{raw}");
        }
    }
}
