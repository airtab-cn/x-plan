import { useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { Check, Download, ImagePlus, Moon, Sun, Upload } from "lucide-react";
import { palette, rainbow, type Appearance, type Planner } from "./model";

export function ColorPicker({ value, change }: { value: number; change: (n: number) => void }) {
  return (
    <div className="flex choices">
      {rainbow.map((n) => (
        <button
          key={n}
          type="button"
          className="swatch"
          title={palette[n][3]}
          aria-label={palette[n][3]}
          aria-pressed={value === n}
          style={{ background: palette[n][0] }}
          onClick={() => change(n)}
        >
          {value === n && <Check size={16} />}
        </button>
      ))}
    </div>
  );
}

async function checkImage(src: string) {
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(src)) throw Error();
  const img = new Image();
  img.src = src;
  await img.decode();
}

function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function SettingsPanel({
  appVersion,
  setInstalling,
  planner,
  update,
  preview,
  setPreview,
  restore,
  exported,
  error,
}: {
  appVersion: string;
  setInstalling: (busy: boolean) => void;
  planner: Planner;
  update: (changes: Partial<Planner>) => Promise<void>;
  preview?: Appearance;
  setPreview: (appearance?: Appearance) => void;
  restore: (p: Planner) => void;
  exported: () => void;
  error: (reason: string) => void;
}) {
  const imageFile = useRef<HTMLInputElement>(null);
  const backupFile = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [available, setAvailable] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  async function checkUpdate() {
    setChecking(true);
    setStatus("");
    try {
      const version = await invoke<string | null>("check_update");
      setAvailable(version);
      setStatus(version ? "发现新版本 v" + version : "已是最新版本");
    } catch (e) {
      setStatus(String(e));
    } finally {
      setChecking(false);
    }
  }
  async function installUpdate() {
    setInstalling(true);
    setStatus("正在下载更新…");
    const progress = new Channel<number>();
    progress.onmessage = (value) =>
      setStatus(value < 100 ? "正在下载 " + value + "%" : "正在校验并安装…");
    try {
      await invoke("install_update", { version: available, progress });
    } catch (e) {
      setAvailable(null);
      setStatus(String(e));
    } finally {
      setInstalling(false);
    }
  }
  const { appearance: a } = planner;
  async function run(fn: () => Promise<void>) {
    setPending(true);
    error("");
    try {
      await fn();
    } catch (e) {
      error(String(e));
    } finally {
      setPending(false);
    }
  }
  const change = (patch: Partial<typeof a>) => update({ appearance: { ...a, ...patch } });
  async function upload(file: File) {
    try {
      const wallpaper = await readImage(file);
      await checkImage(wallpaper);
      await change({ wallpaper });
    } catch {
      error("无法读取背景图片，请选择 PNG、JPG 或 WebP 图片。");
    }
  }
  async function importJson(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || !Array.isArray(data.items) || !Array.isArray(data.lists)) throw Error();
      if (data.notes !== undefined && !Array.isArray(data.notes)) throw Error();
      if (data.appearance?.wallpaper != null) await checkImage(data.appearance.wallpaper);
      restore(data);
    } catch {
      error("无法读取 X-Plan 数据，请检查 JSON 文件和背景图片。");
    }
  }
  function commitSlider() {
    if (!preview) return;
    void run(async () => {
      await change(preview);
      setPreview();
    });
  }
  function slider(key: "windowTransparency" | "transparency", label: string) {
    const value = (preview ?? a)[key];
    return (
      <div className="preference">
        {label}
        <div className="flex gap">
          <input
            type="range"
            min={0}
            max={100}
            aria-label={label}
            aria-valuetext={value + "%"}
            value={value}
            onChange={(e) => setPreview({ ...a, [key]: e.target.valueAsNumber })}
            onPointerUp={commitSlider}
            onKeyUp={commitSlider}
            onBlur={commitSlider}
            onPointerCancel={commitSlider}
          />
          <output>{value}%</output>
        </div>
      </div>
    );
  }
  return (
    <fieldset className="preferences" disabled={pending}>
      <h3>外观</h3>
      <div className="preference">
        明暗模式
        <div className="tabs flex">
          {[false, true].map((dark) => (
            <button
              key={String(dark)}
              className={dark === a.dark ? "chosen" : ""}
              aria-pressed={dark === a.dark}
              onClick={() => run(() => change({ dark }))}
            >
              {dark ? <Moon size={15} /> : <Sun size={15} />}
              {dark ? "深色" : "浅色"}
            </button>
          ))}
        </div>
      </div>
      <div className="preference">
        便利贴风格
        <div className="tabs flex" role="group" aria-label="便利贴风格">
          {(["color", "paper"] as const).map((noteStyle) => (
            <button
              key={noteStyle}
              className={noteStyle === a.noteStyle ? "chosen" : ""}
              aria-pressed={noteStyle === a.noteStyle}
              onClick={() => run(() => change({ noteStyle }))}
            >
              {noteStyle === "color" ? "彩色卡片" : "简约白底"}
            </button>
          ))}
        </div>
      </div>
      <div className="preference">
        主题色
        <ColorPicker value={a.theme} change={(theme) => run(() => change({ theme }))} />
      </div>
      {slider("windowTransparency", "窗口透明度")}
      <div className="preference">
        窗口背景
        <div className="flex gap">
          {(a.wallpaper || a.windowTransparency > 0) && (
            <button
              className="control"
              onClick={() =>
                run(() => change({ wallpaper: null, transparency: 80, windowTransparency: 0 }))
              }
            >
              恢复默认背景
            </button>
          )}
          <button className="control" onClick={() => imageFile.current?.click()}>
            <ImagePlus size={16} />
            {a.wallpaper ? "更换图片" : "上传图片"}
          </button>
          <input
            ref={imageFile}
            hidden
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void run(() => upload(file));
            }}
          />
        </div>
      </div>
      {a.wallpaper && slider("transparency", "图片透明度")}
      <h3>通用</h3>
      <div className="preference">
        当前版本 v{appVersion}
        {available ? (
          <button className="control primary" onClick={() => run(installUpdate)}>
            更新并重启
          </button>
        ) : (
          <button className="control" disabled={checking} onClick={checkUpdate}>
            {checking ? "正在检查…" : "检查更新"}
          </button>
        )}
      </div>
      {status && (
        <p className="hint" role="status">
          {status}
        </p>
      )}
      {(["notifications", "background"] as const).map((key, n) => (
        <label className="preference" key={key}>
          {n ? "关闭窗口后在后台运行" : "系统提醒"}
          <input
            type="checkbox"
            checked={planner[key]}
            onChange={() => run(() => update({ [key]: !planner[key] }))}
          />
        </label>
      ))}
      <p className="hint">按本机时间提醒。完全退出后暂停，重新打开时补发最近一小时内错过的提醒。</p>
      <h3>数据迁移</h3>
      <p className="hint">用 JSON 迁移清单、任务、日程、便利贴和设置。</p>
      <div className="flex gap">
        <button className="control" onClick={() => backupFile.current?.click()}>
          <Upload size={16} />
          导入 JSON
        </button>
        <input
          ref={backupFile}
          hidden
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(() => importJson(file));
          }}
        />
        <button
          className="control primary"
          onClick={() =>
            run(async () => {
              if (await invoke("export_backup")) exported();
            })
          }
        >
          <Download size={16} />
          导出 JSON
        </button>
      </div>
    </fieldset>
  );
}
