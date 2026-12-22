// A release build on Windows should not open a console window behind the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// macOS only: Command-Q has to give the page a chance to save its last edits.
#[cfg(target_os = "macos")]
mod quit;

fn main() {
    let builder = tauri::Builder::default()
        // The two plugins the app calls from JavaScript: files (the notes folder)
        // and dialogs (save or open a backup, confirmations). What each is allowed
        // to do is written in capabilities/default.json, not here.
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init());

    #[cfg(target_os = "macos")]
    let builder = builder.menu(quit::menu).on_menu_event(quit::on_menu_event);

    builder
        .run(tauri::generate_context!())
        .expect("the desktop shell could not start");
}
