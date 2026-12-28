use crate::message;
use serde::Serialize;
use std::{
    collections::VecDeque,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct Files {
    pending: Mutex<VecDeque<PathBuf>>,
    current: Mutex<Option<Original>>,
    dirty: AtomicBool,
}

struct Original {
    path: PathBuf,
    bytes: Vec<u8>,
    id: u64,
}
#[derive(Serialize)]
pub struct External {
    id: u64,
    path: String,
    title: String,
    kind: String,
    body: String,
    pending: usize,
}

fn extension(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "md" | "markdown" => Some("md"),
        "txt" => Some("txt"),
        _ => None,
    }
}

pub fn enqueue(app: &AppHandle, paths: impl IntoIterator<Item = PathBuf>) {
    let files = app.state::<Files>();
    if let Ok(mut queue) = files.pending.lock() {
        for path in paths {
            if extension(&path).is_some() && !queue.contains(&path) {
                queue.push_back(path);
            }
        }
        if !queue.is_empty() {
            let _ = app.emit("document-open", ());
        }
    };
}

#[tauri::command]
pub fn file_count(files: State<Files>) -> Result<usize, String> {
    Ok(files.pending.lock().map_err(message)?.len())
}

#[tauri::command]
pub async fn open_document(
    app: AppHandle,
    files: State<'_, Files>,
    pick: bool,
) -> Result<Option<External>, String> {
    let path = if pick {
        app.dialog()
            .file()
            .add_filter("Markdown / TXT", &["md", "markdown", "txt"])
            .blocking_pick_file()
            .map(|p| p.into_path().map_err(message))
            .transpose()?
    } else {
        files.pending.lock().map_err(message)?.pop_front()
    };
    let Some(path) = path else { return Ok(None) };
    let kind = extension(&path).ok_or("请选择 Markdown 或 TXT 文件")?;
    let path = path
        .canonicalize()
        .map_err(|_| "找不到文件或没有读取权限")?;
    if !path.is_file() || extension(&path) != Some(kind) {
        return Err("文件类型不匹配".into());
    }
    let bytes = fs::read(&path).map_err(message)?;
    let raw = std::str::from_utf8(&bytes)
        .map_err(|_| "暂不支持此编码，请先转换为 UTF-8。原文件未修改。")?;
    if raw.contains('\0') {
        return Err("无法打开二进制文件".into());
    }
    let body = raw
        .trim_start_matches('\u{feff}')
        .replace("\r\n", "\n")
        .replace('\r', "\n");
    let mut current = files.current.lock().map_err(message)?;
    let id = current.as_ref().map_or(1, |f| f.id + 1);
    let title = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();
    let result = External {
        id,
        path: path.to_string_lossy().to_string(),
        title,
        kind: kind.into(),
        body,
        pending: file_count(files.clone())?,
    };
    *current = Some(Original { path, bytes, id });
    Ok(Some(result))
}

fn atomic_write(path: &Path, bytes: &[u8], expected: Option<&[u8]>) -> Result<(), String> {
    let mut tmp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or("无法访问目录")?).map_err(message)?;
    tmp.write_all(bytes).map_err(message)?;
    if let Ok(meta) = fs::symlink_metadata(path) {
        if meta.is_symlink() || meta.permissions().readonly() {
            return Err("文件只读或是链接，请另存为".into());
        }
        tmp.as_file()
            .set_permissions(meta.permissions())
            .map_err(message)?;
    }
    tmp.as_file().sync_all().map_err(message)?;
    if let Some(original) = expected {
        if fs::read(path).as_deref().ok() != Some(original) {
            return Err("原文件已被修改、移动或删除，请另存为以保留编辑".into());
        }
    }
    tmp.persist(path).map_err(message)?;
    Ok(())
}

impl Original {
    fn save(&mut self, body: &str) -> Result<(), String> {
        let mut data = Vec::new();
        if self.bytes.starts_with(b"\xef\xbb\xbf") {
            data.extend_from_slice(b"\xef\xbb\xbf")
        }
        let eol = if self.bytes.windows(2).any(|s| s == b"\r\n") {
            "\r\n"
        } else if self.bytes.contains(&b'\r') {
            "\r"
        } else {
            "\n"
        };
        data.extend_from_slice(body.replace('\n', eol).as_bytes());
        atomic_write(&self.path, &data, Some(&self.bytes))?;
        self.bytes = data;
        Ok(())
    }
}

#[tauri::command]
pub fn save_file(files: State<Files>, id: u64, body: String) -> Result<(), String> {
    files
        .current
        .lock()
        .map_err(message)?
        .as_mut()
        .filter(|f| f.id == id)
        .ok_or("原文件已关闭，请另存为")?
        .save(&body)
}
#[tauri::command]
pub async fn export_file(
    app: AppHandle,
    title: String,
    kind: String,
    body: String,
) -> Result<bool, String> {
    let ext = match kind.as_str() {
        "md" => "md",
        "txt" => "txt",
        _ => return Err("不支持此格式".into()),
    };
    let safe = title.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    let file = app
        .dialog()
        .file()
        .add_filter("文档", &[ext])
        .set_file_name(format!("{safe}.{ext}"))
        .blocking_save_file();
    let Some(file) = file else { return Ok(false) };
    let mut path = file.into_path().map_err(message)?;
    if path.extension().is_none() {
        path.set_extension(ext);
        if path.exists() {
            return Err("添加扩展名后文件已存在，请重新选择文件名".into());
        }
    }
    if extension(&path) != Some(ext) {
        return Err(format!("请选择 .{ext} 文件"));
    }
    atomic_write(&path, body.as_bytes(), None)?;
    Ok(true)
}

#[tauri::command]
pub fn mark_dirty(files: State<Files>, dirty: bool) {
    files.dirty.store(dirty, Ordering::SeqCst);
}
pub fn guard(app: &AppHandle) -> bool {
    if app.state::<Files>().dirty.load(Ordering::SeqCst) {
        crate::reveal(app, false);
        let _ = app.emit("document-quit", ());
        return true;
    }
    false
}
#[tauri::command]
pub fn finish_quit(app: AppHandle) {
    app.state::<Files>().dirty.store(false, Ordering::SeqCst);
    app.exit(0)
}

#[tauri::command]
pub fn open_article_link(url: String) -> Result<(), String> {
    let link = tauri::Url::parse(&url).map_err(message)?;
    if !matches!(link.scheme(), "https" | "http") || !link.has_host() {
        return Err("只支持网页链接".into());
    }
    tauri_plugin_opener::open_url(link.as_str(), None::<String>).map_err(message)
}

#[tauri::command]
pub fn markdown_default() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::NSWorkspace;
        use objc2_foundation::{NSBundle, NSString};
        use objc2_uniform_type_identifiers::UTType;
        if objc2::available!(macos = 12.0) {
            let ty = UTType::typeWithIdentifier(&NSString::from_str("net.daringfireball.markdown"))
                .ok_or("请在访达的「显示简介」中选择打开方式")?;
            NSWorkspace::sharedWorkspace()
                .setDefaultApplicationAtURL_toOpenContentType_completionHandler(
                    &NSBundle::mainBundle().bundleURL(),
                    &ty,
                    None,
                );
            return Ok(());
        }
        Err(
            "请在访达中选中 .md 文件，点「显示简介 → 打开方式」，选择 X-Plan 并点「全部更改」"
                .into(),
        )
    }
    #[cfg(target_os = "windows")]
    {
        tauri_plugin_opener::open_url("ms-settings:defaultapps", None::<String>).map_err(message)
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        Err("请在系统设置中选择默认应用".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_utf8_and_refuses_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("测试 文档.MD");
        assert_eq!(extension(&path), Some("md"));
        assert!(extension(Path::new("note.md.exe")).is_none());
        let bytes = b"\xef\xbb\xbfA\r\n".to_vec();
        fs::write(&path, &bytes).unwrap();
        let mut file = Original {
            path: path.clone(),
            bytes,
            id: 1,
        };
        file.save("中文\nB").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "\u{feff}中文\r\nB");
        fs::write(&path, "external").unwrap();
        assert!(file.save("edit").is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "external");
        fs::remove_file(path).unwrap();
        assert!(file.save("edit").is_err());
    }
}
