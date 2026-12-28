import { lazy, Suspense, useEffect, useState, type DragEvent } from "react";
import {
  ArrowDownWideNarrow,
  CheckCheck,
  ChevronRight,
  Columns2,
  Eye,
  FileCode2,
  FileDown,
  FilePenLine,
  Files,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Maximize2,
  Minimize2,
  Pencil,
  PencilLine,
  Pin,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "./Editor";
import { ColorPicker } from "./Settings";
import { Dropdown } from "./Dropdown";
import Recent, { displayPath } from "./Recent";
import { palette, shortDate, iso, pad } from "./model";
import type { Book, Entry } from "./useNotebook";
import "./notebook.css";
const Writer = lazy(() => import("./Writers"));
const dragType = "application/x-xplan";
const label = { rte: "RTE", md: "MD", txt: "TXT" };
function timestamp(ms: number) {
  const d = new Date(ms);
  return iso(d) === iso(new Date())
    ? "今天 " + pad(d.getHours()) + ":" + pad(d.getMinutes())
    : shortDate(iso(d));
}
function Badge({ d }: { d: Entry }) {
  return <span className={"docKind " + d.kind}>{label[d.kind]}</span>;
}
export function Folders({ book: b, collapsed }: { book: Book; collapsed: boolean }) {
  const [over, setOver] = useState<string | null>(null);
  const folders = [
    { id: "*", name: "全部笔记", color: 0 },
    { id: "", name: "未归档", color: 0 },
    ...b.data.folders,
  ];
  function drop(e: DragEvent, id: string) {
    setOver(null);
    const key = e.dataTransfer.getData(dragType);
    if (key && id !== "*") {
      e.preventDefault();
      b.move(key, id || null);
    }
  }
  return (
    <>
      <div className="group flex">
        {!collapsed && "笔记文件夹"}
        <span className="grow" />
        <button title="新建文件夹" onClick={() => b.setDialog({ type: "folder" })}>
          <FolderPlus size={17} />
        </button>
      </div>
      {folders.map((f) => {
        const color = palette[f.color][0];
        return (
          <div
            key={f.id}
            className={"folderRow" + (over === f.id && f.id !== "*" ? " dropHere" : "")}
            onDragOver={(e) => {
              if (f.id !== "*" && e.dataTransfer.types.includes(dragType)) {
                e.preventDefault();
                setOver(f.id);
              }
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => drop(e, f.id)}
          >
            <button
              className={"nav" + (!b.current?.external && b.filter === f.id ? " sel" : "")}
              title={f.name}
              aria-label={f.name}
              onClick={() => b.choose(f.id)}
            >
              {f.id === "*" ? (
                <Files />
              ) : !f.id ? (
                <FileText />
              ) : (
                <Folder style={{ color }} fill={color} size={18} />
              )}
              {!collapsed && (
                <>
                  <span className="truncate">{f.name}</span>
                  <span className="grow" />
                  <span className="count">
                    {b.data.documents.filter((d) => f.id === "*" || (d.folder ?? "") === f.id).length}
                  </span>
                </>
              )}
            </button>
            {!collapsed && f.id && f.id !== "*" && (
              <div className="folderActions">
                <button
                  title="重命名或更改颜色"
                  onClick={() => b.setDialog({ type: "folder", folder: f })}
                >
                  <Pencil size={15} />
                </button>
                <button title="删除文件夹" onClick={() => b.setDialog({ type: "remove", folder: f })}>
                  <Trash2 size={15} />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
export function NotebookDialog({ book: b }: { book: Book }) {
  const d = b.dialog;
  const folder = d?.type === "folder" ? d.folder : undefined;
  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState(folder?.color ?? b.data.folders.length % 7);
  if (!d) return null;
  const close = () => {
    if (d.type === "dirty") void b.decide("cancel");
    else b.setDialog(null);
  };
  if (d.type === "missing") {
    return (
      <Modal close={close}>
        <div className="dialogHead flex">
          <h2>找不到原文件</h2>
          <span className="grow" />
          <button title="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <p className="docConfirm">{displayPath(d.file.path)}</p>
        <p className="hint">文件可能已移动、改名或无法访问。重新定位后将更新这条记录。</p>
        <div className="flex gap actions">
          <button className="control" onClick={close}>
            取消
          </button>
          <button
            className="control primary"
            onClick={() => {
              close();
              b.open(true, d.file);
            }}
          >
            重新定位
          </button>
        </div>
      </Modal>
    );
  }
  const title =
    d.type === "folder"
      ? folder
        ? "编辑文件夹"
        : "新建文件夹"
      : d.type === "delete"
        ? "删除笔记"
        : d.type === "remove"
          ? "删除文件夹"
          : d.type === "export"
            ? "导出为 TXT"
            : "保存对文件的修改？";
  const submit = () => b.folderSave({ name: name.trim(), color, id: folder?.id ?? crypto.randomUUID() });
  return (
    <Modal close={close}>
      <div className="dialogHead flex">
        <h2>{title}</h2>
        <span className="grow" />
        <button title="关闭" onClick={close}>
          <X />
        </button>
      </div>
      {d.type === "folder" ? (
        <>
          <input
            className="folderName"
            placeholder="文件夹名称"
            aria-label="文件夹名称"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && name.trim() && !e.nativeEvent.isComposing) submit();
            }}
          />
          <ColorPicker value={color} change={setColor} />
        </>
      ) : (
        <p className="docConfirm">
          {d.type === "remove"
            ? "删除「" + d.folder.name + "」后，里面的笔记将移到「未归档」。"
            : d.type === "delete"
              ? "确定删除「" + (b.current?.title || "无标题") + "」？此操作无法撤销。"
              : d.type === "dirty"
                ? "「" + b.current?.title + "」有未保存的修改。"
                : "TXT 仅保留文字和换行。原 RTE 笔记和排版会保留。"}
        </p>
      )}
      {b.error && <p className="error">{b.error}</p>}
      <div className="flex gap actions">
        <button className="control" onClick={close}>
          取消
        </button>
        {d.type === "folder" ? (
          <button className="control primary" disabled={!name.trim()} onClick={submit}>
            {folder ? "保存" : "创建"}
          </button>
        ) : d.type === "export" ? (
          <button
            className="control primary"
            onClick={() => {
              close();
              void b.exportDoc();
            }}
          >
            导出纯文本
          </button>
        ) : d.type === "dirty" ? (
          <>
            <button className="control danger" onClick={() => b.decide("discard")}>
              放弃修改
            </button>
            <button className="control primary" onClick={() => b.decide("save")}>
              保存
            </button>
          </>
        ) : (
          <button className="control danger" onClick={b.remove}>
            确认删除
          </button>
        )}
      </div>
    </Modal>
  );
}

function Shelf({ book: b }: { book: Book }) {
  const [menu, setMenu] = useState(false),
    [sort, setSort] = useState(false);
  const name = (id: string | null) => b.data.folders.find((f) => f.id === id)?.name ?? "未归档";
  useEffect(() => {
    if (!menu) return;
    const outside = (e: Event) => {
      if (!(e.target as Element).closest(".bookCreate")) setMenu(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", key);
    };
  }, [menu]);
  return (
    <section className="docList">
      <div className="flex listHead">
        <h2 className="truncate">{b.filter === "*" ? "全部笔记" : name(b.filter)}</h2>
        <small>{b.entries.length}</small>
        <span className="grow" />
        <Recent book={b} mini />
        <button title="打开本地文件" onClick={() => b.open(true)}>
          <FolderOpen size={20} />
        </button>
        <div className="bookCreate">
          <button
            className="primary"
            title="新建笔记"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Plus size={20} />
          </button>
          {menu && (
            <div className="createMenu" onClick={() => setMenu(false)}>
              <button onClick={() => b.create("rte")}>
                <FilePenLine size={18} color="#00B970" />
                RTE 笔记
              </button>
              <button onClick={() => b.create("md")}>
                <FileCode2 size={18} color="#1E90FF" />
                Markdown 笔记
              </button>
              <button onClick={() => b.setDialog({ type: "folder" })}>
                <FolderPlus size={18} color="#FF7100" />
                新建文件夹
              </button>
            </div>
          )}
        </div>
      </div>
      <label className="flex docSearch">
        <Search size={16} />
        <input
          id="bookSearch"
          placeholder="搜索标题或正文"
          value={b.search}
          onChange={(e) => b.setSearch(e.target.value)}
        />
        {b.search && (
          <button title="清空搜索" onClick={() => b.setSearch("")}>
            <X size={15} />
          </button>
        )}
      </label>
      <button className="flex docSort" onClick={() => setSort(!sort)}>
        <ArrowDownWideNarrow size={15} />
        {sort ? "按标题排序" : "最近修改"}
      </button>
      <div className="docEntries">
        {!b.entries.length && <p>{b.search ? "没有匹配的笔记" : "还没有笔记，点击 + 新建"}</p>}
        {(sort
          ? [...b.entries].sort(
              (x, y) => Number(y.pinned) - Number(x.pinned) || x.title.localeCompare(y.title, "zh-CN"),
            )
          : b.entries
        ).map((d) => (
          <button
            key={d.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(dragType, d.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            className={"docItem" + (d.id === b.current?.id ? " docActive" : "")}
            onClick={() => {
              if (d.id !== b.current?.id) void b.load(d.id);
            }}
          >
            <span className="flex">
              <strong className="truncate">{d.title || "无标题"}</strong>
              <span className="grow" />
              {d.pinned && <Pin fill="var(--brand)" color="var(--brand)" size={15} />}
            </span>
            <span className="docExcerpt truncate">
              {d.text.replace(/^# .*?\n+/, "").trim() || "暂无正文"}
            </span>
            <span className="flex docMeta">
              <Badge d={d} />
              <span className="truncate">{name(d.folder)}</span>
              <span className="grow" />
              <time>{timestamp(d.updated)}</time>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
export default function Notebook({
  book: b,
  dark,
  format,
}: {
  book: Book;
  dark: boolean;
  format: "rte" | "md";
}) {
  const d = b.current;
  const ext = d?.external;
  const folder = b.data.folders.find((f) => f.id === d?.folder);
  const wide = b.wide;
  const toggle = () => {
    if (wide) b.expand();
    else b.setFocus(true);
  };
  const exportDoc = () => (d?.kind === "rte" ? b.setDialog({ type: "export" }) : void b.exportDoc());
  return (
    <main className="notebook">
      {!wide && <Shelf book={b} />}
      <section className="writer">
        {b.error && (
          <div className="bookError flex">
            {b.error}
            <span className="grow" />
            <button onClick={() => b.setError("")}>
              <X size={16} />
            </button>
          </div>
        )}
        {d ? (
          <>
            <header data-tauri-drag-region="">
              <div className="crumb flex">
                {ext ? (
                  <HardDrive size={17} />
                ) : (
                  <>
                    <Folder
                      size={16}
                      fill={folder ? palette[folder.color][0] : "none"}
                      color={folder ? palette[folder.color][0] : "currentColor"}
                    />
                    <Dropdown
                      label="移动至文件夹"
                      value={d.folder}
                      options={[
                        { label: "未归档", value: null },
                        ...b.data.folders.map((f) => ({ value: f.id, label: f.name })),
                      ]}
                      onChange={(id) => b.move(d.id, id)}
                    />
                  </>
                )}
                <ChevronRight size={14} />
                <b className="truncate" title={d.title}>
                  {d.title || "无标题"}
                </b>
              </div>
              {ext && <Recent book={b} />}
              <span className="grow" />
              {d.kind === "md" ? (
                <div className="tabs flex">
                  {(
                    [
                      ["edit", "编辑", PencilLine],
                      ["split", "分屏", Columns2],
                      ["preview", "预览", Eye],
                    ] as const
                  ).map(([id, name, Icon]) => (
                    <button
                      key={id}
                      className={b.mode === id ? "chosen" : ""}
                      onClick={() => b.setMode(id)}
                    >
                      <Icon size={15} />
                      {name}
                    </button>
                  ))}
                </div>
              ) : (
                <Badge d={d} />
              )}
              {ext ? (
                <>
                  <button
                    className="control"
                    onClick={() => b.create(d.kind === "txt" ? "rte" : "md", d)}
                  >
                    <FolderInput size={16} />
                    {d.kind === "txt" ? "创建 RTE 副本" : "存入笔记"}
                  </button>
                  <button className="control primary" onClick={() => b.flush(true)}>
                    <Save size={16} />
                    保存
                  </button>
                  <button title="另存为" onClick={exportDoc}>
                    <FileDown />
                  </button>
                  <button title="关闭文件" onClick={b.closeFile}>
                    <X />
                  </button>
                </>
              ) : (
                <>
                  <button
                    title={d.pinned ? "取消置顶" : "置顶"}
                    onClick={() => b.edit({ pinned: !d.pinned })}
                  >
                    <Pin fill={d.pinned ? "var(--brand)" : "none"} />
                  </button>
                  <button title={d.kind === "rte" ? "导出为 TXT" : "导出 Markdown"} onClick={exportDoc}>
                    <FileDown />
                  </button>
                  <button title="删除笔记" onClick={() => b.setDialog({ type: "delete" })}>
                    <Trash2 />
                  </button>
                  <button title={wide ? "返回笔记列表" : "专注模式"} onClick={toggle}>
                    {wide ? <Minimize2 /> : <Maximize2 />}
                  </button>
                </>
              )}
            </header>
            {ext && (
              <div className="filePath flex">
                <FolderOpen size={15} />
                <span className="truncate" title={displayPath(ext.path)}>
                  {displayPath(ext.path)}
                </span>
                <span className="grow" />
                {d.kind === "txt" ? "TXT 只保留文字和换行" : "保存将更新原文件"}
              </div>
            )}
            <Suspense fallback={<div className="empty">正在打开文档…</div>}>
              <Writer key={d.id} doc={d} book={b} dark={dark} />
            </Suspense>
            <footer className="flex docStatus">
              {ext ? <HardDrive size={15} /> : <CheckCheck size={16} color="#00B970" />}
              {b.dirty ? (
                <button onClick={() => b.flush(true)}>
                  {ext ? "未保存" : b.error ? "保存失败，点击重试" : "正在保存…"}
                </button>
              ) : ext ? (
                "本地文件"
              ) : (
                "已自动保存"
              )}
              <span className="grow" />
              {d.text.replace(/\s/g, "").length} 字符 <span>{ext ? "UTF-8" : ""}</span>{" "}
              {d.kind === "md" ? "Markdown" : label[d.kind]}
            </footer>
          </>
        ) : (
          <div className="noDoc">
            <FilePenLine size={38} />
            <h2>开始记录</h2>
            <div className="flex gap">
              <button className="control primary" onClick={() => b.create(format)}>
                新建 {format.toUpperCase()} 笔记
              </button>
              <button className="control" onClick={() => b.open(true)}>
                打开本地文件
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
