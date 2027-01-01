mod chrome;
mod computer_use;
mod meeting;
mod ota;
mod python_worker;
mod session;

use tauri::{Emitter, Manager, Theme};
use tauri::menu::{Menu, MenuItem, Submenu, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri_plugin_autostart::MacosLauncher;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

/// Whether the main window, created hidden, still has to be shown for this start.
/// Shown once, by whichever comes first: the page's first render or the timeout.
/// Later calls (page reload, late timeout) must not bring back a window the person
/// has hidden, and a `--minimized` start (autostart) stays in the tray.
struct StartReveal(AtomicBool);

impl StartReveal {
    fn new(mut args: impl Iterator<Item = String>) -> Self {
        Self(AtomicBool::new(!args.any(|arg| arg == "--minimized")))
    }

    /// True for the first call only, and never on a minimized start.
    fn take(&self) -> bool {
        self.0.swap(false, Ordering::SeqCst)
    }
}

fn reveal_on_start(app: &tauri::AppHandle) {
    if !app.state::<StartReveal>().take() {
        return;
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
    }
}

/// Sent by the page once React has rendered for the first time.
#[tauri::command]
async fn app_rendered(app: tauri::AppHandle) {
    reveal_on_start(&app);
}

#[tauri::command]
async fn get_autostart_enabled(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch()
        .is_enabled()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_autostart_enabled(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let autostart = app.autolaunch();
    if enabled {
        autostart.enable().map_err(|e| e.to_string())
    } else {
        autostart.disable().map_err(|e| e.to_string())
    }
}

#[tauri::command]
async fn get_system_theme(window: tauri::Window) -> Result<String, String> {
    match window.theme() {
        Ok(Theme::Dark) => Ok("dark".to_string()),
        Ok(Theme::Light) => Ok("light".to_string()),
        _ => Ok("light".to_string()),
    }
}

#[tauri::command]
async fn set_window_theme(window: tauri::Window, theme: String) -> Result<(), String> {
    let tauri_theme = match theme.as_str() {
        "dark" => Some(Theme::Dark),
        "light" => Some(Theme::Light),
        _ => None,
    };
    window.set_theme(tauri_theme).map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

fn toggle_window_visibility(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Routes custom menu item ids to the frontend. Native/standard items
/// (undo, copy, fullscreen, minimize, close, quit, …) are predefined menu
/// items that macOS/Tauri handle automatically and never reach this function.
fn handle_menu_event(app: &tauri::AppHandle, id: &str) {
    let window = app.get_webview_window("main");
    let emit = |event: &str, payload: &str| {
        if let Some(w) = &window {
            if payload.is_empty() {
                let _ = w.emit(event, ());
            } else {
                let _ = w.emit(event, payload);
            }
        }
    };
    match id {
        "new" => emit("menu-new", ""),
        // The frontend closes the open content tab, or hides the window on the Start tab.
        "close" => emit("menu-close", ""),
        "settings" => emit("menu-settings", ""),
        "reload" => emit("menu-reload", ""),
        "zoom_in" => emit("menu-zoom", "in"),
        "zoom_out" => emit("menu-zoom", "out"),
        "zoom_reset" => emit("menu-zoom", "reset"),
        "docs" => emit("menu-open-url", "https://doku.gruenerator.eu/"),
        "feedback" => emit("menu-open-url", "https://github.com/netzbegruenung/Gruenerator/issues"),
        "about" => emit("menu-about", ""),
        "check_updates" => emit("menu-check-updates", ""),
        "quit" => meeting::quit(app),
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (builder, context) = ota::install(tauri::Builder::default(), tauri::generate_context!());
    builder
        // On Windows and Linux the login callback (`gruenerator://auth/callback?…`) starts a
        // second instance with the URL as its argument. The plugin's `deep-link` feature hands
        // that argument to `on_open_url` below before this callback runs.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            // Restore only geometry. Crucially NOT decorations (would clobber the
            // native macOS title bar / traffic lights) and NOT visibility (`StartReveal`
            // + tray manage when the main window is shown).
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED
                        | tauri_plugin_window_state::StateFlags::FULLSCREEN,
                )
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(StartReveal::new(std::env::args()))
        .manage(session::ReceivedCallback::default())
        .manage(meeting::Meeting::default())
        .invoke_handler(tauri::generate_handler![
            app_rendered,
            get_autostart_enabled,
            set_autostart_enabled,
            get_system_theme,
            set_window_theme,
            get_app_version,
            session::session_load,
            session::session_save,
            session::session_clear,
            session::login_start,
            session::login_take_callback,
            computer_use::computer_use_start,
            computer_use::computer_use_action,
            computer_use::computer_use_stop,
            meeting::meeting_support,
            meeting::meeting_start,
            meeting::meeting_pause,
            meeting::meeting_stop,
            meeting::meeting_status,
            meeting::meeting_unfinished,
            meeting::meeting_read,
            meeting::meeting_discard,
            meeting::meeting_shortcut,
            meeting::meeting_watch_calls
        ])
        .setup(|app| {
            app.manage(computer_use::ComputerUseState::default());
            meeting::remove_expired_regularly(app.handle());
            #[cfg(desktop)]
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                // macOS convention: first submenu is the app menu (About / Settings /
                // Hide / Quit). On Windows/Linux those items live in the File menu.
                #[cfg(target_os = "macos")]
                let app_submenu = Submenu::with_items(
                    app,
                    "Grünerator",
                    true,
                    &[
                        &MenuItem::with_id(app, "about", "Über Grünerator", true, None::<&str>)?,
                        &PredefinedMenuItem::separator(app)?,
                        &MenuItem::with_id(app, "settings", "Einstellungen...", true, Some("CmdOrCtrl+,"))?,
                        &MenuItem::with_id(app, "check_updates", "Nach Updates suchen...", true, None::<&str>)?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::services(app, Some("Dienste"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::hide(app, Some("Grünerator ausblenden"))?,
                        &PredefinedMenuItem::hide_others(app, Some("Andere ausblenden"))?,
                        &PredefinedMenuItem::show_all(app, Some("Alle einblenden"))?,
                        &PredefinedMenuItem::separator(app)?,
                        // Not the predefined item: that one quits without asking.
                        &MenuItem::with_id(app, "quit", "Grünerator beenden", true, Some("CmdOrCtrl+Q"))?,
                    ],
                )?;

                #[cfg(target_os = "macos")]
                let file_menu = Submenu::with_items(
                    app,
                    "Datei",
                    true,
                    &[
                        &MenuItem::with_id(app, "new", "Neuer Text", true, Some("CmdOrCtrl+N"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &MenuItem::with_id(app, "close", "Schließen", true, Some("CmdOrCtrl+W"))?,
                    ],
                )?;

                #[cfg(not(target_os = "macos"))]
                let file_menu = Submenu::with_items(
                    app,
                    "Datei",
                    true,
                    &[
                        &MenuItem::with_id(app, "new", "Neuer Text", true, Some("CmdOrCtrl+N"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &MenuItem::with_id(app, "settings", "Einstellungen...", true, Some("CmdOrCtrl+,"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &MenuItem::with_id(app, "close", "Schließen", true, Some("CmdOrCtrl+W"))?,
                        &PredefinedMenuItem::quit(app, Some("Beenden"))?,
                    ],
                )?;

                let edit_menu = Submenu::with_items(
                    app,
                    "Bearbeiten",
                    true,
                    &[
                        &PredefinedMenuItem::undo(app, Some("Rückgängig"))?,
                        &PredefinedMenuItem::redo(app, Some("Wiederholen"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::cut(app, Some("Ausschneiden"))?,
                        &PredefinedMenuItem::copy(app, Some("Kopieren"))?,
                        &PredefinedMenuItem::paste(app, Some("Einfügen"))?,
                        &PredefinedMenuItem::select_all(app, Some("Alles auswählen"))?,
                    ],
                )?;

                // Native full screen item: ⌃⌘F on macOS, handled automatically.
                let view_menu = Submenu::with_items(
                    app,
                    "Ansicht",
                    true,
                    &[
                        &MenuItem::with_id(app, "reload", "Neu laden", true, Some("CmdOrCtrl+R"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &PredefinedMenuItem::fullscreen(app, Some("Vollbild"))?,
                        &PredefinedMenuItem::separator(app)?,
                        &MenuItem::with_id(app, "zoom_in", "Vergrößern", true, Some("CmdOrCtrl+Plus"))?,
                        &MenuItem::with_id(app, "zoom_out", "Verkleinern", true, Some("CmdOrCtrl+Minus"))?,
                        &MenuItem::with_id(app, "zoom_reset", "Originalgröße", true, Some("CmdOrCtrl+0"))?,
                    ],
                )?;

                // macOS-conventional Window menu (Minimize ⌘M, Zoom).
                #[cfg(target_os = "macos")]
                let window_menu = Submenu::with_items(
                    app,
                    "Fenster",
                    true,
                    &[
                        &PredefinedMenuItem::minimize(app, Some("Minimieren"))?,
                        &PredefinedMenuItem::maximize(app, Some("Zoomen"))?,
                    ],
                )?;

                #[cfg(target_os = "macos")]
                let help_menu = Submenu::with_items(
                    app,
                    "Hilfe",
                    true,
                    &[
                        &MenuItem::with_id(app, "docs", "Dokumentation", true, None::<&str>)?,
                        &MenuItem::with_id(app, "feedback", "Feedback senden", true, None::<&str>)?,
                    ],
                )?;

                #[cfg(not(target_os = "macos"))]
                let help_menu = Submenu::with_items(
                    app,
                    "Hilfe",
                    true,
                    &[
                        &MenuItem::with_id(app, "check_updates", "Nach Updates suchen...", true, None::<&str>)?,
                        &PredefinedMenuItem::separator(app)?,
                        &MenuItem::with_id(app, "docs", "Dokumentation", true, None::<&str>)?,
                        &MenuItem::with_id(app, "feedback", "Feedback senden", true, None::<&str>)?,
                        &PredefinedMenuItem::separator(app)?,
                        &MenuItem::with_id(app, "about", "Über Grünerator", true, None::<&str>)?,
                    ],
                )?;

                #[cfg(target_os = "macos")]
                let app_menu = Menu::with_items(
                    app,
                    &[&app_submenu, &file_menu, &edit_menu, &view_menu, &window_menu, &help_menu],
                )?;

                #[cfg(not(target_os = "macos"))]
                let app_menu = Menu::with_items(app, &[&file_menu, &edit_menu, &view_menu, &help_menu])?;

                // On macOS the menu is global (app-level); elsewhere it attaches to the window.
                #[cfg(target_os = "macos")]
                {
                    app.set_menu(app_menu)?;
                    app.on_menu_event(|app, event| handle_menu_event(app, event.id.as_ref()));
                }
                #[cfg(not(target_os = "macos"))]
                if let Some(main_window) = app.get_webview_window("main") {
                    let _ = main_window.set_menu(app_menu)?;
                    main_window.on_menu_event(|window, event| {
                        handle_menu_event(window.app_handle(), event.id.as_ref())
                    });
                }

                let show_hide = MenuItem::with_id(app, "tray_show_hide", "Anzeigen/Verbergen", true, None::<&str>)?;
                let separator = MenuItem::with_id(app, "tray_separator", "─────────────", false, None::<&str>)?;
                let quit = MenuItem::with_id(app, "tray_quit", "Beenden", true, None::<&str>)?;

                let tray_menu = Menu::with_items(app, &[&show_hide, &separator, &quit])?;

                let _tray = TrayIconBuilder::with_id(meeting::TRAY_ID)
                    .icon(app.default_window_icon().unwrap().clone())
                    .tooltip("Grünerator")
                    .menu(&tray_menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, event| {
                        match event.id.as_ref() {
                            "tray_show_hide" => toggle_window_visibility(app),
                            "tray_quit" => meeting::quit(app),
                            _ => {}
                        }
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            toggle_window_visibility(app);
                        }
                    })
                    .build(app)?;

                // The installers register the scheme; an AppImage has none, so it registers
                // itself. On every start, because the user may have moved the file.
                #[cfg(target_os = "linux")]
                if app.env().appimage.is_some() {
                    let handle = app.handle().clone();
                    std::thread::spawn(move || {
                        if let Err(e) = handle.deep_link().register_all() {
                            eprintln!("could not register the gruenerator:// scheme: {e}");
                        }
                    });
                }

                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        session::receive_callback(&handle, &url);
                    }
                });
                // On Windows and Linux the callback may be what started the app. The plugin
                // has read that argument before the listener above existed.
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    for url in urls {
                        session::receive_callback(app.handle(), &url);
                    }
                }

                // `create` is false in tauri.conf.json: only a window built here can take the
                // handler that restricts the Python worker.
                let main_window = tauri::WebviewWindowBuilder::from_config(
                    app.handle(),
                    &app.config().app.windows[0],
                )?
                .on_web_resource_request(python_worker::add_policy)
                .build()?;

                #[cfg(debug_assertions)]
                main_window.open_devtools();

                // The window keeps native decorations on macOS (traffic lights via
                // `titleBarStyle: "Overlay"`) and on Linux (button order/side/presence
                // come from the desktop environment, which we cannot reproduce).
                // Only Windows goes frameless and draws its own caption controls
                // (DesktopTitlebar).
                #[cfg(target_os = "windows")]
                {
                    let _ = main_window.set_decorations(false);
                }

                // The system's sidebar material (NSVisualEffectView, blending with what is
                // behind the window). It lies under the whole webview; the page is opaque
                // everywhere but in the sidebar (`.desktop-vibrancy` in layout.css).
                #[cfg(target_os = "macos")]
                {
                    use tauri::window::{Color, Effect, EffectState, EffectsBuilder};
                    let _ = main_window.set_background_color(Some(Color(0, 0, 0, 0)));
                    let _ = main_window.set_effects(
                        EffectsBuilder::new()
                            .effect(Effect::Sidebar)
                            .state(EffectState::FollowsWindowActiveState)
                            .build(),
                    );
                }

                let window_clone = main_window.clone();
                main_window.on_window_event(move |event| match event {
                    // The app lives in the tray: closing the window (red button /
                    // ⌘W / custom close control) hides it instead of destroying it,
                    // so it can be reopened from the tray or the Dock. Quit (⌘Q)
                    // still terminates the app.
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = window_clone.hide();
                    }
                    tauri::WindowEvent::ThemeChanged(theme) => {
                        let theme_str = match theme {
                            Theme::Dark => "dark",
                            Theme::Light => "light",
                            _ => "light",
                        };
                        let _ = window_clone.emit("system-theme-changed", theme_str);
                    }
                    _ => {}
                });

                // Fallback for a page that never reports its first render.
                let app_handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(3));
                    reveal_on_start(&app_handle);
                });
            }
            Ok(())
        })
        .build(context)
        .expect("error while building tauri application")
        .run(|_app_handle, _event| {
            // Reopen the window when the Dock icon is clicked (macOS) after it was
            // hidden via close-to-tray. `RunEvent::Reopen` is macOS-only.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show_main_window(_app_handle);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::StartReveal;

    fn started_with(args: &[&str]) -> StartReveal {
        StartReveal::new(args.iter().map(|arg| arg.to_string()))
    }

    #[test]
    fn reveals_the_window_once() {
        let reveal = started_with(&["gruenerator"]);
        assert!(reveal.take());
        assert!(!reveal.take());
    }

    #[test]
    fn stays_in_the_tray_when_started_minimized() {
        assert!(!started_with(&["gruenerator", "--minimized"]).take());
    }
}
