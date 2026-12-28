use crate::{message, Database};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::State;

// Local paths are deliberately kept out of the planner and library backups.
pub fn init(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS recent_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL UNIQUE, opened INTEGER NOT NULL
    );",
    )
    .map_err(message)
}

#[derive(Serialize)]
pub struct Recent {
    id: i64,
    path: String,
    opened: i64,
}

pub fn remember(conn: &mut Connection, path: &Path, replaced: Option<i64>) -> Result<(), String> {
    let Some(path) = path.to_str() else {
        return Ok(());
    };
    let tx = conn.transaction().map_err(message)?;
    tx.execute("DELETE FROM recent_files WHERE id = ?1", [replaced])
        .map_err(message)?;
    tx.execute(
        "INSERT OR REPLACE INTO recent_files(path, opened) VALUES (?1, ?2)",
        params![path, chrono::Local::now().timestamp_millis()],
    )
    .map_err(message)?;
    tx.execute(
        "DELETE FROM recent_files WHERE id IN
         (SELECT id FROM recent_files ORDER BY id DESC LIMIT -1 OFFSET 50)",
        [],
    )
    .map_err(message)?;
    tx.commit().map_err(message)
}

pub fn lookup(conn: &Connection, id: i64) -> Result<PathBuf, String> {
    conn.query_row("SELECT path FROM recent_files WHERE id = ?1", [id], |row| {
        row.get::<_, String>(0)
    })
    .map(PathBuf::from)
    .map_err(|_| "这条打开记录已移除".into())
}

fn list(conn: &Connection) -> Result<Vec<Recent>, String> {
    let mut stmt = conn
        .prepare("SELECT id, path, opened FROM recent_files ORDER BY id DESC")
        .map_err(message)?;
    let rows = stmt
        .query_map([], |row| {
            Ok(Recent {
                id: row.get(0)?,
                path: row.get(1)?,
                opened: row.get(2)?,
            })
        })
        .map_err(message)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(message)
}

#[tauri::command]
pub fn recent_files(state: State<Database>) -> Result<Vec<Recent>, String> {
    list(&state.lock().map_err(message)?.conn)
}

#[tauri::command]
pub fn forget_recent(state: State<Database>, id: i64) -> Result<(), String> {
    state
        .lock()
        .map_err(message)?
        .conn
        .execute("DELETE FROM recent_files WHERE id = ?1", [id])
        .map_err(message)?;
    Ok(())
}

#[tauri::command]
pub fn clear_recent(state: State<Database>) -> Result<(), String> {
    state
        .lock()
        .map_err(message)?
        .conn
        .execute("DELETE FROM recent_files", [])
        .map_err(message)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_files_persist_deduplicate_and_replace_only_the_selected_path() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("test.sqlite");
        let mut conn = Connection::open(&db).unwrap();
        init(&conn).unwrap();
        for i in 0..52 {
            remember(
                &mut conn,
                &dir.path().join(i.to_string()).join("同名.md"),
                None,
            )
            .unwrap();
        }
        drop(conn);
        let mut conn = Connection::open(db).unwrap();
        init(&conn).unwrap();
        let rows = list(&conn).unwrap();
        assert_eq!(rows.len(), 50);
        assert_eq!(
            lookup(&conn, rows[49].id).unwrap(),
            dir.path().join("2").join("同名.md")
        );
        let third = lookup(&conn, rows[2].id).unwrap();
        remember(&mut conn, &third, None).unwrap();
        let latest = list(&conn).unwrap();
        assert_eq!(latest[0].path, rows[2].path);
        assert_eq!(latest[49].path, rows[49].path);
        assert!(lookup(&conn, rows[2].id).is_err());
        remember(&mut conn, Path::new(&latest[1].path), Some(latest[0].id)).unwrap();
        assert_eq!(list(&conn).unwrap().len(), 49);
        assert!(lookup(&conn, latest[0].id).is_err());
    }
}
