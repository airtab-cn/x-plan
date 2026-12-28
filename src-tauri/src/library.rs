use crate::{message, Database};
use rusqlite::{params, Connection, Row};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize)]
struct Folder {
    id: String,
    name: String,
    color: u8,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    id: String,
    folder: Option<String>,
    title: String,
    kind: String,
    body: String,
    text: String,
    pinned: bool,
    updated: i64,
    revision: i64,
}

#[derive(Serialize, Deserialize)]
pub struct Library {
    version: u8,
    folders: Vec<Folder>,
    documents: Vec<Document>,
}

pub fn init(conn: &Connection) -> Result<(), String> {
    conn.execute_batch("PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS note_folders (
          id TEXT PRIMARY KEY CHECK(length(id)>0), name TEXT NOT NULL UNIQUE CHECK(length(trim(name))>0),
          color INTEGER NOT NULL CHECK(color BETWEEN 0 AND 6));
        CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY CHECK(length(id)>0), folder TEXT REFERENCES note_folders(id) ON DELETE SET NULL,
          title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('md','rte')),
          body TEXT NOT NULL, plain TEXT NOT NULL, pinned INTEGER NOT NULL,
          updated INTEGER NOT NULL, revision INTEGER NOT NULL CHECK(revision>0));")
        .map_err(message)
}

fn row(r: &Row) -> rusqlite::Result<Document> {
    Ok(Document {
        id: r.get(0)?,
        folder: r.get(1)?,
        title: r.get(2)?,
        kind: r.get(3)?,
        body: r.get(4)?,
        text: r.get(5)?,
        pinned: r.get(6)?,
        updated: r.get(7)?,
        revision: r.get(8)?,
    })
}

pub fn read(conn: &Connection, search: Option<&str>) -> Result<Library, String> {
    let mut folders = conn
        .prepare("SELECT id,name,color FROM note_folders ORDER BY rowid")
        .map_err(message)?;
    let folders = folders
        .query_map([], |r| {
            Ok(Folder {
                id: r.get(0)?,
                name: r.get(1)?,
                color: r.get(2)?,
            })
        })
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    let sql = if search.is_some() {
        "SELECT id,folder,title,kind,'',substr(plain,1,160),pinned,updated,revision FROM documents
         WHERE ?1='' OR instr(lower(title),lower(?1)) OR instr(lower(plain),lower(?1))
         ORDER BY pinned DESC,updated DESC,rowid DESC"
    } else {
        "SELECT id,folder,title,kind,body,plain,pinned,updated,revision FROM documents WHERE ?1='' ORDER BY rowid"
    };
    let mut query = conn.prepare(sql).map_err(message)?;
    let documents = query
        .query_map([search.unwrap_or("")], row)
        .map_err(message)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(message)?;
    Ok(Library {
        version: 1,
        folders,
        documents,
    })
}

fn validate(d: &Document) -> Result<(), String> {
    if d.kind == "rte" {
        let root: serde_json::Value =
            serde_json::from_str(&d.body).map_err(|_| "富文本内容无效")?;
        if root["type"] != "doc" || !root["content"].is_array() {
            return Err("富文本文档格式无效".into());
        }
    } else if d.kind != "md" || d.body != d.text {
        return Err("Markdown 内容无效".into());
    }
    if d.id.trim().is_empty() || d.revision < 0 || d.revision >= i64::MAX - 1 {
        return Err("笔记编号或修订号无效".into());
    }
    Ok(())
}

fn insert(conn: &Connection, d: &Document, rev: i64) -> Result<(), String> {
    validate(d)?;
    conn.execute(
        "INSERT INTO documents(id,folder,title,kind,body,plain,pinned,updated,revision)
        VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
        params![d.id, d.folder, d.title, d.kind, d.body, d.text, d.pinned, d.updated, rev],
    )
    .map_err(|_| "笔记重复或文件夹不存在，无法写入")?;
    Ok(())
}

pub fn replace(tx: &rusqlite::Transaction, library: &Library) -> Result<(), String> {
    if library.version != 1 {
        return Err("当前版本不支持此笔记备份".into());
    }
    tx.execute_batch("DELETE FROM documents; DELETE FROM note_folders;")
        .map_err(message)?;
    for f in &library.folders {
        tx.execute(
            "INSERT INTO note_folders(id,name,color) VALUES (?1,?2,?3)",
            params![f.id, f.name, f.color],
        )
        .map_err(|_| "备份中的文件夹重复或无效")?;
    }
    for d in &library.documents {
        insert(tx, d, d.revision)?;
    }
    Ok(())
}

#[tauri::command]
pub fn notebook(state: State<Database>, search: String) -> Result<Library, String> {
    read(&state.lock().map_err(message)?.conn, Some(search.trim()))
}

#[tauri::command]
pub fn get_document(state: State<Database>, id: String) -> Result<Document, String> {
    state.lock().map_err(message)?.conn.query_row(
        "SELECT id,folder,title,kind,body,plain,pinned,updated,revision FROM documents WHERE id=?1",
        [id],row).map_err(message)
}

fn write(conn: &Connection, d: &Document) -> Result<i64, String> {
    if d.revision == 0 {
        insert(conn, d, 1)?;
        return Ok(1);
    }
    validate(d)?;
    let n = conn
        .execute(
            "UPDATE documents SET folder=?2,title=?3,body=?4,plain=?5,pinned=?6,updated=?7,
      revision=revision+1 WHERE id=?1 AND revision=?8 AND kind=?9",
            params![
                d.id, d.folder, d.title, d.body, d.text, d.pinned, d.updated, d.revision, d.kind
            ],
        )
        .map_err(message)?;
    if n != 1 {
        return Err("笔记已被修改，请先导出当前内容".into());
    }
    Ok(d.revision + 1)
}

#[tauri::command]
pub fn save_document(state: State<Database>, document: Document) -> Result<i64, String> {
    write(&state.lock().map_err(message)?.conn, &document)
}

#[tauri::command]
pub fn delete_document(state: State<Database>, id: String, revision: i64) -> Result<(), String> {
    if state
        .lock()
        .map_err(message)?
        .conn
        .execute(
            "DELETE FROM documents WHERE id=?1 AND revision=?2",
            params![id, revision],
        )
        .map_err(message)?
        != 1
    {
        return Err("笔记已更新，请重新打开".into());
    }
    Ok(())
}

#[tauri::command]
pub fn save_folder(
    state: State<Database>,
    id: String,
    name: String,
    color: u8,
) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("请输入文件夹名称".into());
    }
    state.lock().map_err(message)?.conn.execute(
        "INSERT INTO note_folders(id,name,color) VALUES (?1,?2,?3) ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color",
        params![id,name.trim(),color]).map_err(|_|"文件夹名称重复或无效")?;
    Ok(())
}

fn remove_folder(conn: &mut Connection, id: &str) -> Result<(), String> {
    let tx = conn.transaction().map_err(message)?;
    tx.execute(
        "UPDATE documents SET folder=NULL,revision=revision+1 WHERE folder=?1",
        [id],
    )
    .map_err(message)?;
    tx.execute("DELETE FROM note_folders WHERE id=?1", [id])
        .map_err(message)?;
    tx.commit().map_err(message)
}

#[tauri::command]
pub fn delete_folder(state: State<Database>, id: String) -> Result<(), String> {
    remove_folder(&mut state.lock().map_err(message)?.conn, &id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{planner::Planner, Store};
    #[test]
    fn archive_search_and_transactional_restore() {
        let mut db = Store::open(Connection::open_in_memory().unwrap()).unwrap();
        db.conn
            .execute("INSERT INTO note_folders VALUES ('a','资料',4)", [])
            .unwrap();
        let mut doc = Document {
            id: "d".into(),
            folder: Some("a".into()),
            title: "标题".into(),
            kind: "md".into(),
            body: "正文\nTest".into(),
            text: "正文\nTest".into(),
            pinned: true,
            updated: 42,
            revision: 0,
        };
        doc.revision = write(&db.conn, &doc).unwrap();
        assert_eq!(read(&db.conn, Some("test")).unwrap().documents.len(), 1);
        let original = read(&db.conn, None).unwrap();
        remove_folder(&mut db.conn, "a").unwrap();
        assert!(write(&db.conn, &doc).is_err());
        assert!(read(&db.conn, None).unwrap().documents[0].folder.is_none());
        db.restore(0, Planner::default(), Some(original)).unwrap();
        db.restore(1, Planner::default(), None).unwrap();
        let mut bad = read(&db.conn, None).unwrap();
        assert_eq!(bad.documents[0].folder.as_deref(), Some("a"));
        bad.folders.clear();
        assert!(db.restore(2, Planner::default(), Some(bad)).is_err());
        assert_eq!(db.revision, 2);
        assert_eq!(
            read(&db.conn, None).unwrap().documents[0].body,
            "正文\nTest"
        );
        assert_eq!(db.save(2, Planner::default()), Ok(3));
    }
}
