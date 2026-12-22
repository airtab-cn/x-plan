use std::{sync::Mutex, time::Duration};
use tauri::{ipc::Channel, AppHandle, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

const REPOSITORY: &str = "https://github.com/airtab-cn/x-plan";
const MIRROR: &str = "https://gitee.com/lytcreate/x-plan";
pub type PendingUpdate = Mutex<Option<Update>>;

#[tauri::command]
pub fn open_repository() -> Result<(), String> {
    tauri_plugin_opener::open_url(REPOSITORY, None::<&str>)
        .map_err(|_| format!("无法打开浏览器，请访问 {REPOSITORY}"))
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<Option<String>, String> {
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(15))
        .version_comparator(|current, release| {
            release.version.pre.is_empty() && release.version.cmp_precedence(&current).is_gt()
        })
        .build()
        .map_err(|_| "无法初始化更新服务")?;
    let update = updater.check().await.map_err(|err| match err {
        Error::ReleaseNotFound => "暂未获取到发布信息，请稍后重试",
        Error::TargetsNotFound(_) | Error::TargetNotFound(_) => "最新版本未提供适合本机的安装包",
        Error::Reqwest(_) => "无法连接更新服务，请检查网络后重试",
        _ => "更新信息无效，请稍后重试",
    })?;
    if let Some(ref release) = update {
        if ![REPOSITORY, MIRROR].iter().any(|repo| {
            let prefix = format!("{repo}/releases/download/v{}/", release.version);
            release.download_url.as_str().starts_with(&prefix)
        }) {
            return Err("更新包来源与发布版本不符".into());
        }
    }
    let version = update.as_ref().map(|u| u.version.clone());
    *pending.lock().map_err(super::message)? = update;
    Ok(version)
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
    version: String,
    progress: Channel<u8>,
) -> Result<(), String> {
    // Only install the exact package offered by the preceding check.
    let mut update = pending
        .lock()
        .map_err(super::message)?
        .take()
        .filter(|u| u.version == version)
        .ok_or("请重新检查更新")?;
    update.timeout = Some(Duration::from_secs(180));
    let mut received = 0u64;
    let mut last = 0;
    update
        .download_and_install(
            |chunk, total| {
                received += chunk as u64;
                if let Some(total) = total.filter(|&size| size > 0) {
                    let percent = (received * 100 / total).min(100) as u8;
                    if percent != last {
                        last = percent;
                        let _ = progress.send(percent);
                    }
                }
            },
            || {},
        )
        .await
        .map_err(|err| match err {
            Error::Minisign(_)
            | Error::Base64(_)
            | Error::SignatureUtf8(_)
            | Error::SignedVersionMismatch { .. }
            | Error::MissingSignedVersion => "更新包签名或版本校验失败，已停止安装",
            Error::Reqwest(_) | Error::Network(_) => "下载失败，请检查网络后重试",
            _ => "安装失败，请检查安装目录权限或从发布页手动下载",
        })?;
    app.restart()
}
