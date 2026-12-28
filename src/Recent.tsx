import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { History, Search, X, HardDrive, FileText, FileCode2, ChevronDown } from "lucide-react";
import type { Book, RecentFile } from "./useNotebook";
import { iso, pad, shift, shortDate } from "./model";
import "./recent.css";

const windows = navigator.platform.startsWith("Win");
export function displayPath(path: string) {
  if (!windows) return path;
  return path.replace(/^\\\\\?\\UNC\\/i, "\\\\").replace(/^\\\\\?\\/, "");
}
function metadata(file: RecentFile, today: string) {
  const path = displayPath(file.path);
  const cut = path.lastIndexOf(windows ? "\\" : "/");
  const title = path.slice(cut + 1);
  const dir = path.slice(0, windows && cut === 2 ? 3 : Math.max(1, cut));
  const date = new Date(file.opened),
    day = iso(date);
  const group =
    day === today
      ? "今天"
      : day === shift(today, -1)
        ? "昨天"
        : day >= shift(today, -6)
          ? "最近 7 天"
          : "更早";
  const stamp =
    group === "今天" || group === "昨天"
      ? pad(date.getHours()) + ":" + pad(date.getMinutes())
      : day.slice(0, 4) === today.slice(0, 4)
        ? shortDate(day)
        : day;
  return { file, title, dir, path, group, stamp };
}

export default function Recent({ book, mini = false }: { book: Book; mini?: boolean }) {
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [list, setList] = useState<RecentFile[]>([]);
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const current = book.current?.external?.path;
  function toggle() {
    if (pos) {
      setPos(null);
      return;
    }
    const r = trigger.current!.getBoundingClientRect();
    setQuery("");
    setConfirm(false);
    setList([]);
    setPos({
      left: Math.min(innerWidth - 450, Math.max(12, Math.round(r.left) - (mini ? 28 : 0))),
      top: Math.round(r.bottom) + 9,
      maxHeight: Math.min(655, innerHeight - Math.round(r.bottom) - 25),
    });
  }
  useEffect(() => {
    if (!pos) return;
    let cancelled = false;
    function hide() {
      setPos(null);
    }
    function outside(e: PointerEvent) {
      if (!panel.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node))
        hide();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        hide();
        trigger.current?.focus();
      }
    }
    invoke<RecentFile[]>("recent_files")
      .then((rows) => {
        if (!cancelled) setList(rows);
      })
      .catch((e) => {
        if (!cancelled) {
          hide();
          book.setError(String(e));
        }
      });
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", hide);
    return () => {
      cancelled = true;
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", hide);
    };
  }, [pos, current]);
  async function remove(id?: number) {
    try {
      if (id === undefined) await invoke("clear_recent");
      else await invoke("forget_recent", { id });
      setList((rows) => (id === undefined ? [] : rows.filter((r) => r.id !== id)));
      setConfirm(false);
    } catch (e) {
      setPos(null);
      book.setError(String(e));
    }
  }
  function open(file: RecentFile) {
    setPos(null);
    book.open(false, file);
  }
  const term = query.trim().toLowerCase();
  const today = iso(new Date());
  const shown = pos
    ? list.map((f) => metadata(f, today)).filter((r) => r.path.toLowerCase().includes(term))
    : [];
  function highlight(s: string) {
    const n = s.toLowerCase().indexOf(term);
    return n < 0 || !term ? (
      s
    ) : (
      <>
        {s.slice(0, n)}
        <mark>{s.slice(n, n + term.length)}</mark>
        {s.slice(n + term.length)}
      </>
    );
  }
  return (
    <>
      <button
        ref={trigger}
        className={"recentToggle flex " + (mini ? "recentMini" : "")}
        title="最近打开"
        aria-label="最近打开"
        aria-expanded={!!pos}
        onClick={toggle}
      >
        <History size={mini ? 19 : 17} />
        {!mini && (
          <>
            <span>最近打开</span>
            <ChevronDown size={14} />
          </>
        )}
      </button>
      {pos &&
        createPortal(
          <div ref={panel} className="recentBox" style={pos} role="region" aria-label="最近打开的文件">
            <div className="recentHeading flex">
              <strong>最近打开</strong>
              <span className="grow" />
              <button className="flex" onClick={() => setPos(null)} title="收起">
                <X size={17} />
              </button>
            </div>
            <label className="recentFind flex">
              <Search size={16} />
              <input
                placeholder="搜索文件名或路径"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing && shown.length)
                    open(shown[0].file);
                }}
              />
              {query && (
                <button className="flex" title="清空搜索" onClick={() => setQuery("")}>
                  <X size={15} />
                </button>
              )}
            </label>
            <div className="recentScroll" key={term}>
              {["今天", "昨天", "最近 7 天", "更早"].map((day) => {
                const rows = shown.filter((r) => r.group === day);
                if (!rows.length) return null;
                return (
                  <div key={day}>
                    <div className="recentDay">{day}</div>
                    {rows.map(({ file, title, dir, path, stamp }) => {
                      const txt = /\.txt$/i.test(title);
                      return (
                        <div className="recentRow" key={file.id}>
                          <button className="recentFile flex" onClick={() => open(file)} title={path}>
                            <span className={"recentGlyph " + (txt ? "txt" : "md")}>
                              {txt ? <FileText size={20} /> : <FileCode2 size={20} />}
                            </span>
                            <span className="recentCopy grow">
                              <span className="flex">
                                <b className="truncate">{highlight(title)}</b>
                                {current === file.path && <small>当前</small>}
                              </span>
                              <span className="recentDir truncate">
                                <bdi dir="ltr">{highlight(dir)}</bdi>
                              </span>
                            </span>
                            <time>{stamp}</time>
                          </button>
                          <button
                            className="recentRemove"
                            title="从记录中移除"
                            onClick={() => remove(file.id)}
                          >
                            <X size={15} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              {!shown.length && (
                <div className="recentEmpty">
                  <History size={26} />
                  {list.length ? "没有找到匹配的文件" : "暂无打开记录"}
                </div>
              )}
            </div>
            <div className="recentBottom flex">
              {confirm ? (
                <>
                  <span>仅清空记录，保留本地文件</span>
                  <span className="grow" />
                  <button onClick={() => setConfirm(false)}>取消</button>
                  <button className="danger" onClick={() => remove()}>
                    确认清空
                  </button>
                </>
              ) : (
                <>
                  <span className="flex recentPrivacy">
                    <HardDrive size={15} />
                    仅保存在本机
                  </span>
                  <span className="grow" />
                  {list.length > 0 && <button onClick={() => setConfirm(true)}>清空记录</button>}
                </>
              )}
            </div>
          </div>,
          trigger.current!.closest(".app")!,
        )}
    </>
  );
}
