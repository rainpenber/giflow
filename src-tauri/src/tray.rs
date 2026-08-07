//! System tray: menu + click handling. Runs in the main process (WebView stays resident;
//! closing to tray only hides the window, see `hide_main_window` / `show_main_window` in lib.rs).

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::AppHandle;

const ICON_PNG: &[u8] = include_bytes!("../icons/32x32.png");

/// Build and register the tray icon + menu. Call once during `setup()`.
pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let icon = Image::from_bytes(ICON_PNG)?;
    let show_item = MenuItem::with_id(app, "show", "打开主窗口", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

    TrayIconBuilder::new()
        .icon(icon)
        .tooltip("Giflow")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            let opens_window = matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } | TrayIconEvent::DoubleClick {
                    button: MouseButton::Left,
                    ..
                }
            );
            if opens_window {
                crate::show_main_window_impl(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => crate::show_main_window_impl(app),
            "quit" => {
                tracing::info!("tray: quit requested");
                app.exit(0);
            }
            _ => {}
        })
        .build(app)?;

    Ok(())
}
