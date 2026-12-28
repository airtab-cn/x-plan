#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod files;
mod library;
mod planner;
mod recent;
mod updates;
use chrono::{Local, NaiveDate};
use planner::{Item, Planner};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{fs, sync::Mutex, time::Duration};
use tauri::{menu::MenuBuilder, tray::TrayIconBuilder, AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;

struct Store {
    conn: Connection,
    planner: Planner,
    revision: i64,
    shortcut: bool,
}

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

impl Store {
    fn open(conn: Connection) -> Result<Self, String> {
        conn.execute_batch("CREATE TABLE IF NOT EXISTS planner (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS sent (key TEXT PRIMARY KEY, sent_at INTEGER NOT NULL);").map_err(message)?;
        library::init(&conn)?;
        recent::init(&conn)?;
        let initial = serde_json::to_string(&Planner::default()).map_err(message)?;
        conn.execute("INSERT OR IGNORE INTO planner VALUES (1,0,?1)", [initial])
            .map_err(message)?;
        let (revision, body): (i64, String) = conn
            .query_row("SELECT revision,body FROM planner WHERE id=1", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .map_err(message)?;
        let planner: Planner = serde_json::from_str(&body).map_err(message)?;
        planner.validate()?;
        Ok(Self {
            conn,
            revision,
            planner,
            shortcut: false,
        })
    }

    fn save(&mut self, revision: i64, planner: Planner) -> Result<i64, String> {
        self.restore(revision, planner, None)
    }
    fn restore(
        &mut self,
        revision: i64,
        planner: Planner,
        library: Option<library::Library>,
    ) -> Result<i64, String> {
        planner.validate()?;
        let json = serde_json::to_string(&planner).map_err(message)?;
        let tx = self.conn.transaction().map_err(message)?;
        let written = tx
            .execute(
                "UPDATE planner SET body=?1, revision=revision+1 WHERE id=1 AND revision=?2",
                params![json, revision],
            )
            .map_err(message)?;
        if written == 0 {
            return Err("日程已更新，请重新打开后再编辑".into());
        }
        if let Some(lib) = library {
            library::replace(&tx, &lib)?;
        }
        tx.commit().map_err(message)?;
        self.planner = planner;
        self.revision = revision + 1;
        Ok(self.revision)
    }

    fn notify(&self, app: &AppHandle) -> Result<(), String> {
        if !self.planner.notifications {
            return Ok(());
        }
        let now = Local::now().timestamp();
        for (key, title) in self.planner.pending(now) {
            let sent: bool = self
                .conn
                .query_row(
                    "SELECT EXISTS (SELECT 1 FROM sent WHERE key=?1)",
                    [&key],
                    |row| row.get(0),
                )
                .map_err(message)?;
            if sent {
                continue;
            }
            app.notification()
                .builder()
                .title("X-Plan · 日程提醒")
                .body(title)
                .show()
                .map_err(message)?;
            self.conn
                .execute("INSERT INTO sent VALUES (?1,?2)", params![key, now])
                .map_err(message)?;
            self.conn
                .execute("DELETE FROM sent WHERE sent_at < ?1", [now - 86400])
                .map_err(message)?;
        }
        Ok(())
    }
}
type Database = Mutex<Store>;

#[derive(Serialize)]
struct Snapshot<'a> {
    #[serde(rename = "appVersion")]
    app_version: String,
    revision: i64,
    planner: &'a Planner,
    rows: Vec<Item>,
    shortcut: bool,
}
#[tauri::command]
fn load(
    app: AppHandle,
    state: State<Database>,
    from: NaiveDate,
    until: NaiveDate,
) -> Result<serde_json::Value, String> {
    let db = state.lock().map_err(message)?;
    serde_json::to_value(Snapshot {
        app_version: app.package_info().version.to_string(),
        revision: db.revision,
        planner: &db.planner,
        rows: db.planner.view(from, until),
        shortcut: db.shortcut,
    })
    .map_err(message)
}
#[tauri::command]
fn save(state: State<Database>, revision: i64, planner: Planner) -> Result<i64, String> {
    state.lock().map_err(message)?.save(revision, planner)
}

#[tauri::command]
fn restore_backup(
    state: State<Database>,
    revision: i64,
    planner: Planner,
    library: Option<library::Library>,
) -> Result<i64, String> {
    state
        .lock()
        .map_err(message)?
        .restore(revision, planner, library)
}

#[tauri::command]
async fn export_backup(app: AppHandle, state: State<'_, Database>) -> Result<bool, String> {
    let file = app
        .dialog()
        .file()
        .set_file_name(format!("X-Plan-{}.json", Local::now().format("%Y-%m-%d")))
        .add_filter("X-Plan", &["json"])
        .blocking_save_file();
    let Some(file) = file else { return Ok(false) };
    let path = file.into_path().map_err(message)?;
    let bytes = {
        let db = state.lock().map_err(message)?;
        let mut backup = serde_json::to_value(&db.planner).map_err(message)?;
        backup["library"] =
            serde_json::to_value(library::read(&db.conn, None)?).map_err(message)?;
        serde_json::to_vec_pretty(&backup).map_err(message)?
    };
    use std::io::Write;
    let mut temp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or("无法访问目录")?).map_err(message)?;
    temp.write_all(&bytes).map_err(message)?;
    temp.as_file().sync_all().map_err(message)?;
    temp.persist(path).map_err(message)?;
    Ok(true)
}

fn reveal(app: &AppHandle, quick: bool) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        if quick {
            let _ = window.emit("quick-add", ());
        }
    }
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            files::enqueue(
                app,
                args.into_iter()
                    .skip(1)
                    .map(|arg| std::path::Path::new(&cwd).join(arg)),
            );
            reveal(app, false)
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(files::Files::default())
        .manage(updates::PendingUpdate::default())
        .invoke_handler(tauri::generate_handler![
            load,
            save,
            export_backup,
            restore_backup,
            library::notebook,
            library::get_document,
            library::save_document,
            library::delete_document,
            library::save_folder,
            library::delete_folder,
            files::file_count,
            files::open_document,
            recent::recent_files,
            recent::forget_recent,
            recent::clear_recent,
            files::save_file,
            files::export_file,
            files::markdown_default,
            files::open_article_link,
            files::mark_dirty,
            files::finish_quit,
            updates::open_repository,
            updates::check_update,
            updates::install_update
        ])
        .setup(|app| {
            files::enqueue(
                app.handle(),
                std::env::args_os().skip(1).map(std::path::PathBuf::from),
            );
            let dir = app.path().app_data_dir()?;
            fs::create_dir_all(&dir)?;
            let mut db = Store::open(Connection::open(dir.join("planner.sqlite3"))?)?;
            db.shortcut = app
                .global_shortcut()
                .on_shortcut("CommandOrControl+Shift+Space", |app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        reveal(app, true);
                    }
                })
                .is_ok();
            app.manage(Mutex::new(db));
            let menu = MenuBuilder::new(app)
                .text("open", "打开 X-Plan")
                .text("new", "快速添加")
                .separator()
                .text("quit", "退出 X-Plan")
                .build()?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => reveal(app, false),
                    "new" => reveal(app, true),
                    "quit" => app.exit(0),
                    _ => (),
                })
                .build(app)?;
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                if let Ok(db) = handle.state::<Database>().lock() {
                    if let Err(error) = db.notify(&handle) {
                        eprintln!("提醒失败: {error}");
                    }
                }
                std::thread::sleep(Duration::from_secs(10));
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window
                    .state::<Database>()
                    .lock()
                    .is_ok_and(|db| db.planner.background)
                {
                    api.prevent_close();
                    let _ = window.hide();
                } else if files::guard(window.app_handle()) {
                    api.prevent_close();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("X-Plan 启动失败")
        .run(|_app, _event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = &_event {
                if files::guard(_app) {
                    api.prevent_exit();
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls, .. } = &_event {
                files::enqueue(_app, urls.iter().filter_map(|url| url.to_file_path().ok()));
                reveal(_app, false);
            }
            #[cfg(target_os = "macos")]
            if matches!(_event, tauri::RunEvent::Reopen { .. }) {
                reveal(_app, false);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portable_json_round_trip_and_invalid_import() {
        let legacy: Planner = serde_json::from_str(
            r#"{"version":1,"lists":[],"items":[],"notifications":true,"background":false}"#,
        )
        .unwrap();
        let mut data = serde_json::to_value(legacy).unwrap();
        assert_eq!(data["appearance"]["theme"], 0);
        assert_eq!(data["appearance"]["noteStyle"], "paper");
        assert_eq!(data["notes"], serde_json::json!([]));
        data["appearance"] = serde_json::json!({
            "theme":6,"dark":true,"transparency":39,
            "wallpaper":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        });
        let old: Planner = serde_json::from_value(data.clone()).unwrap();
        let old = serde_json::to_value(old).unwrap();
        assert_eq!(old["appearance"]["windowTransparency"], 0);
        assert_eq!(old["appearance"]["noteStyle"], "paper");
        data["appearance"]["windowTransparency"] = 27.into();
        data["appearance"]["noteStyle"] = "color".into();
        data["notes"] = serde_json::json!([{
            "id":"n","title":"常用地址","body":"第一行\n第二行","tags":["工作","常用"],
            "color":5,"pinned":true,"updatedAt":1797935511000_i64
        }]);
        data["lists"] = serde_json::json!([{"id":"l","name":"会议","color":6}]);
        data["items"] = serde_json::json!([{
            "id":"i","list":"l","title":"周报","createdAt":"2026-12-22T23:58:12",
            "date":"2026-12-23","end":"2026-12-23","event":false,"repeat":"weekly",
            "skip":[],"priority":2,"tags":["项目"],"notes":"保留","place":"","steps":[],
            "start":null,"finish":null,"due":null,"reminder":null,"done":null
        }]);
        let mut source = Store::open(Connection::open_in_memory().unwrap()).unwrap();
        source
            .save(0, serde_json::from_value(data.clone()).unwrap())
            .unwrap();
        let exported = serde_json::to_vec_pretty(&source.planner).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("portable.sqlite3");
        let mut target = Store::open(Connection::open(&path).unwrap()).unwrap();
        target
            .save(0, serde_json::from_slice(&exported).unwrap())
            .unwrap();
        for (field, invalid) in [
            ("/notes/0/color", 7),
            ("/appearance/theme", 7),
            ("/lists/0/color", 7),
            ("/appearance/transparency", 101),
            ("/appearance/windowTransparency", 101),
        ] {
            let mut bad = data.clone();
            *bad.pointer_mut(field).unwrap() = invalid.into();
            assert!(target
                .save(1, serde_json::from_value(bad).unwrap())
                .is_err());
        }
        let mut duplicate = data.clone();
        duplicate["notes"] = serde_json::json!([data["notes"][0], data["notes"][0]]);
        assert!(target
            .save(1, serde_json::from_value(duplicate).unwrap())
            .is_err());
        let mut bad_style = data.clone();
        bad_style["appearance"]["noteStyle"] = "unknown".into();
        assert!(serde_json::from_value::<Planner>(bad_style).is_err());
        drop(target);
        let restored = Store::open(Connection::open(path).unwrap()).unwrap();
        assert_eq!(serde_json::to_value(restored.planner).unwrap(), data);
    }

    #[test]
    fn stale_write_cannot_overwrite_saved_state() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.sqlite3");
        let mut db = Store::open(Connection::open(&path).unwrap()).unwrap();
        let mut planner = Planner::default();
        planner.background = false;
        assert_eq!(db.save(0, planner), Ok(1));
        assert!(db.save(0, Planner::default()).is_err());
        let reopened = Store::open(Connection::open(path).unwrap()).unwrap();
        assert!(!reopened.planner.background);
    }
}
