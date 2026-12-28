import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Backup, Writing } from "./useNotebook";
import { Channel, invoke } from "@tauri-apps/api/core";
import {
  Check,
  Database,
  Download,
  ImagePlus,
  Moon,
  NotebookPen,
  Palette,
  Settings2,
  Sun,
  Upload,
} from "lucide-react";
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

export function useUpdates(guard: () => Promise<boolean>) {
  const busy = useRef(false);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [available, setAvailable] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [retry, setRetry] = useState(false);

  const check = useCallback(async (silent: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    try {
      const version = await invoke<string | null>("check_update");
      setAvailable(version);
      setRetry(false);
      setStatus(version ? "发现新版本 v" + version : silent ? "" : "已是最新版本");
    } catch (e) {
      if (!silent) setStatus(String(e));
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void check(true);
    const timer = setInterval(() => void check(true), 6 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, [check]);

  async function install() {
    if (!available || busy.current || !(await guard())) return;
    busy.current = true;
    setInstalling(true);
    setStatus("正在下载更新…");
    try {
      const progress = new Channel<number>();
      progress.onmessage = (value) =>
        setStatus(value < 100 ? "正在下载 " + value + "%" : "正在校验并安装…");
      await invoke("install_update", { version: available, progress });
    } catch (e) {
      // The backend consumes the pending update even if the download fails.
      setRetry(true);
      setStatus(String(e));
    } finally {
      busy.current = false;
      setInstalling(false);
    }
  }
  return { available, checking, installing, status, retry, check, install };
}

export function VersionControls({
  version,
  updates,
}: {
  version: string;
  updates: ReturnType<typeof useUpdates>;
}) {
  const { available, checking, installing, status, retry, check, install } = updates;
  return (
    <>
      <div className="preference">
        当前版本 v{version}
        {available && !retry ? (
          <button className="control primary" disabled={checking || installing} onClick={install}>
            {installing ? "正在更新…" : "更新并重启"}
          </button>
        ) : (
          <button className="control" disabled={checking} onClick={() => check(false)}>
            {checking ? "正在检查…" : "检查更新"}
          </button>
        )}
      </div>
      {status && (
        <p className="hint" role="status">
          {status}
        </p>
      )}
    </>
  );
}

const defaultAppMessages = {
  pending: "请按系统提示确认。",
  set: "已将 X-Plan 设为 .md 文件的默认打开应用。",
  cancelled: "已取消，默认打开方式未更改。",
  opened: "已打开系统设置，请搜索 .md 并选择 X-Plan。",
};

export function SettingsPanel({
  versionControls,
  installing,
  planner,
  update,
  preview,
  setPreview,
  restore,
  exported,
  flush,
  error,
}: {
  versionControls: ReactNode;
  installing: boolean;
  planner: Planner;
  update: (changes: Partial<Planner>) => Promise<void>;
  preview?: Appearance;
  setPreview: (appearance?: Appearance) => void;
  restore: (p: Backup) => void;
  flush: () => Promise<boolean>;
  exported: () => void;
  error: (reason: string) => void;
}) {
  const [category, setCategory] = useState(0);
  const imageFile = useRef<HTMLInputElement>(null);
  const backupFile = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const { appearance: a } = planner;
  const writing = planner.writing ?? { format: "rte", mode: "preview" };
  const setWriting = (patch: Partial<Writing>) =>
    run(() => update({ writing: { ...writing, ...patch } }));
  const mac = navigator.platform.startsWith("Mac");
  const [defaultApp, setDefaultApp] = useState<keyof typeof defaultAppMessages | { error: string }>();
  const waiting = defaultApp === "pending";
  const defaultButton = mac
    ? waiting
      ? "正在设置…"
      : "设为默认应用"
    : waiting
      ? "正在打开…"
      : "打开系统设置";
  async function requestDefault() {
    setDefaultApp("pending");
    try {
      setDefaultApp(await invoke<"set" | "cancelled" | "opened">("markdown_default"));
    } catch (e) {
      setDefaultApp({ error: (mac ? "设置失败，" : "无法打开系统设置，") + String(e) });
    }
  }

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
      if (data.library !== undefined) {
        const lib = data.library;
        if (lib?.version !== 1 || !Array.isArray(lib.folders) || !Array.isArray(lib.documents))
          throw Error();
        const { validateRich } = await import("./Writers");
        for (const doc of lib.documents) if (doc.kind === "rte") validateRich(doc.body);
      }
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
  const categories = [
    [
      "通用",
      Settings2,
      <>
        <h3>提醒与后台</h3>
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
        <h3>软件更新</h3>
        {versionControls}
      </>,
    ],
    [
      "外观",
      Palette,
      <>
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
      </>,
    ],
    [
      "笔记",
      NotebookPen,
      <>
        <div className="preference">
          新建笔记格式
          <div className="tabs flex">
            {(["rte", "md"] as const).map((format) => (
              <button
                key={format}
                className={writing.format === format ? "chosen" : ""}
                aria-pressed={writing.format === format}
                onClick={() => setWriting({ format })}
              >
                {format === "md" ? "Markdown" : "RTE"}
              </button>
            ))}
          </div>
        </div>
        <div className="preference">
          Markdown 显示模式
          <div className="tabs flex">
            {(["edit", "split", "preview"] as const).map((mode, i) => (
              <button
                key={mode}
                className={writing.mode === mode ? "chosen" : ""}
                aria-pressed={writing.mode === mode}
                onClick={() => setWriting({ mode })}
              >
                {["编辑", "分屏", "预览"][i]}
              </button>
            ))}
          </div>
        </div>
        <h3>系统默认应用</h3>
        <div className="preference">
          Markdown 文档（.md）
          <button className="control" disabled={waiting} onClick={requestDefault}>
            {defaultButton}
          </button>
        </div>
        <p className="hint defaultAppStatus" role="status" aria-live="polite">
          {typeof defaultApp === "object" ? (
            <span className="error">{defaultApp.error}</span>
          ) : defaultApp ? (
            <span className={defaultApp === "set" ? "flex defaultAppSuccess" : ""}>
              {defaultApp === "set" && <Check size={16} />}
              {defaultAppMessages[defaultApp]}
            </span>
          ) : mac ? (
            "按 macOS 提示确认。也可以在访达的「显示简介 → 打开方式」中选择 X-Plan，点击「全部更改」。"
          ) : (
            "在 Windows 默认应用设置中搜索 .md，再选择 X-Plan。"
          )}
        </p>
      </>,
    ],
    [
      "数据迁移",
      Database,
      <>
        <div className="preference">
          <h3>从备份恢复</h3>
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
        </div>
        <p className="hint">选择 X-Plan 导出的 JSON 文件。确认导入后将替换本机数据，建议先导出备份。</p>
        <div className="preference">
          <h3>备份到本机</h3>
          <button
            className="control primary"
            onClick={() =>
              run(async () => {
                if ((await flush()) && (await invoke("export_backup"))) exported();
              })
            }
          >
            <Download size={16} />
            导出 JSON
          </button>
        </div>
        <p className="hint">
          清单、任务、日程、便利贴、笔记和设置会保存到一个 JSON 文件，支持 Mac 与 Windows 互迁。
        </p>
      </>,
    ],
  ] as const;
  return (
    <>
      <div className="settingsTabs flex" role="tablist" aria-label="设置分类">
        {categories.map(([name, Icon], i) => (
          <button
            key={name}
            id={"settings-tab-" + i}
            role="tab"
            aria-selected={category === i}
            aria-controls={"settings-panel-" + i}
            tabIndex={category === i ? 0 : -1}
            disabled={installing}
            onClick={() => {
              setCategory(i);
              error("");
            }}
            onKeyDown={(e) => {
              const count = categories.length;
              const keys: Record<string, number> = {
                ArrowLeft: (i + count - 1) % count,
                ArrowRight: (i + 1) % count,
                Home: 0,
                End: count - 1,
              };
              const next = keys[e.key];
              if (next === undefined) return;
              e.preventDefault();
              const tab = document.getElementById("settings-tab-" + next)!;
              tab.focus();
              tab.click();
            }}
          >
            <Icon size={17} />
            {name}
          </button>
        ))}
      </div>
      <fieldset className="preferences" disabled={pending || installing}>
        {categories.map(([name, , content], i) => (
          <section
            key={name}
            role="tabpanel"
            id={"settings-panel-" + i}
            aria-labelledby={"settings-tab-" + i}
            hidden={i !== category}
          >
            {content}
          </section>
        ))}
      </fieldset>
    </>
  );
}
