//! macOS only: make Command-Q save the page's last edits before the app ends.
//!
//! The system's "Quit" menu item ends the process at once and never tells the page,
//! so text typed in the last moments before it (the notes autosave 0.6 seconds after
//! the last keystroke) was lost. This module swaps that one menu item for our own. Ours
//! closes the windows the way the red button does: the page's close handler
//! (`tauri-flush-on-close.ts`) saves first, and closing the last window ends the app.

use std::time::Duration;

use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind, PredefinedMenuItem};
use tauri::{AppHandle, Manager, Runtime};

const QUIT_ID: &str = "quit";

// The page waits at most 3 seconds for its save, so this is a little longer. It only
// matters when the page cannot answer at all (it hung or crashed): the app still quits.
const GRACE: Duration = Duration::from_secs(5);

/// Tauri's standard macOS menu, except that its Quit item is ours.
pub fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;

    // Find the system's Quit by its label rather than its position, and give ours the same
    // label, so the menu looks exactly as before.
    let label = PredefinedMenuItem::quit(app, None)?.text()?;

    let mut replaced = 0;
    for entry in menu.items()? {
        let MenuItemKind::Submenu(submenu) = entry else {
            continue;
        };
        for item in submenu.items()? {
            if let MenuItemKind::Predefined(predefined) = &item {
                if predefined.text()? == label {
                    submenu.remove(&item)?;
                    submenu.append(&MenuItem::with_id(
                        app,
                        QUIT_ID,
                        &label,
                        true,
                        Some("Cmd+Q"),
                    )?)?;
                    replaced += 1;
                }
            }
        }
    }
    // If a Tauri update changes the standard menu so that this finds nothing, Command-Q
    // quietly goes back to skipping the page's save. A debug build says so at start-up.
    debug_assert_eq!(
        replaced, 1,
        "the standard menu has no single Quit item to replace"
    );

    Ok(menu)
}

/// Runs for every menu click; only ours does anything.
pub fn on_menu_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    if event.id().as_ref() != QUIT_ID {
        return;
    }

    for window in app.webview_windows().values() {
        let _ = window.close();
    }

    // If the page never answers the close request, quit anyway after a grace period.
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(GRACE);
        app.exit(0);
    });
}
