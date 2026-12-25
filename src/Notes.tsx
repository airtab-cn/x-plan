import { useEffect, useState } from "react";
import {
  ArrowDownWideNarrow,
  Copy,
  Hash,
  PenLine,
  Pin,
  PinOff,
  Plus,
  Search,
  SearchX,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "./Editor";
import { ColorPicker } from "./Settings";
import { colors, iso, pad, shift, shortDate, type Appearance, type Note } from "./model";
import "./notes.css";

type Props = {
  notes: Note[];
  style: Appearance["noteStyle"];
  save: (notes: Note[], after?: () => void) => void;
  message: (text: string) => void;
  error: string;
  clearError: () => void;
};

function timestamp(ms: number) {
  const date = new Date(ms);
  const day = iso(date);
  const today = iso(new Date());
  const time = pad(date.getHours()) + ":" + pad(date.getMinutes());
  if (day === today) return "今天 " + time;
  if (day === shift(today, -1)) return "昨天 " + time;
  return today.slice(0, 4) === day.slice(0, 4) ? shortDate(day) : day;
}

function snippet(body: string, keyword: string) {
  const i = body.toLowerCase().indexOf(keyword);
  if (i <= 0) return body;
  const start = body.lastIndexOf("\n", i - 1) + 1;
  return i - start > 20 ? "…" + body.slice(i - 12) : body.slice(start);
}

export default function Notes({ notes, style, save, message, error, clearError }: Props) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [byTitle, setByTitle] = useState(false);
  const [selected, select] = useState("");
  const [draft, setDraft] = useState<Note>();
  const [deleting, setDeleting] = useState(false);
  const tags = [...new Set(notes.flatMap((n) => n.tags))];
  const active = tags.includes(tag) ? tag : "";
  const keyword = query.trim().replace(/^#/, "").toLowerCase();
  const results = notes
    .filter(
      (n) =>
        (!active || n.tags.includes(active)) &&
        (!keyword || [n.title, n.body, ...n.tags].some((t) => t.toLowerCase().includes(keyword))),
    )
    .sort((a, b) => (byTitle ? a.title.localeCompare(b.title, "zh") : b.updatedAt - a.updatedAt));
  const current = results.find((n) => n.id === selected);
  const pinned = results.filter((n) => n.pinned);
  const other = results.filter((n) => !n.pinned);

  function highlight(text: string) {
    if (!keyword) return text;
    const lower = text.toLowerCase();
    const parts = [];
    let start = 0;
    for (let i = lower.indexOf(keyword); i >= 0; i = lower.indexOf(keyword, start)) {
      parts.push(text.slice(start, i), <mark key={i}>{text.slice(i, i + keyword.length)}</mark>);
      start = i + keyword.length;
    }
    return [...parts, text.slice(start)];
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (selected) select("");
      else if (query) setQuery("");
      else setTag("");
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [selected, query]);

  function close() {
    setDraft(undefined);
    setDeleting(false);
    clearError();
  }
  function create() {
    setDraft({
      id: crypto.randomUUID(),
      title: "",
      body: "",
      tags: active ? [active] : [],
      color: 5,
      pinned: false,
      updatedAt: 0,
    });
  }
  function pin(note: Note) {
    save(
      notes.map((n) => (n.id === note.id ? { ...n, pinned: !n.pinned } : n)),
      () => message(note.pinned ? "已取消置顶" : "已置顶"),
    );
  }
  function submit(note: Note) {
    const updated = { ...note, updatedAt: Date.now() };
    save([updated, ...notes.filter((n) => n.id !== note.id)], () => {
      if (!note.updatedAt) {
        setQuery("");
        setTag("");
        select("");
      }
      close();
      message("便利贴已保存");
    });
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      message("已复制正文");
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.append(el);
      el.select();
      const ok = document.execCommand("copy");
      el.remove();
      message(ok ? "已复制正文" : "请选中正文后手动复制");
    }
  }
  function group(label: string, list: Note[]) {
    if (!list.length) return null;
    return (
      <section>
        <div className="noteCap flex">
          {label === "置顶" && <Pin size={17} />}
          <h2>{label}</h2>
          <span>{list.length}</span>
        </div>
        <div className="noteGrid">
          {list.map((n) => (
            <article
              key={n.id}
              className={"noteCard" + (current === n ? " selected" : "")}
              style={colors(n.color)}
            >
              <button
                className="noteOpen"
                aria-label={n.title}
                onClick={() => select(current === n ? "" : n.id)}
              >
                <strong className="truncate">{highlight(n.title)}</strong>
                <span className="notePreview">
                  {highlight(snippet(n.body, keyword).replace(/\n+/g, "\n"))}
                </span>
                <span className="noteMeta flex">
                  {n.tags.slice(0, 2).map((t) => (
                    <span key={t} className="noteBadge truncate">
                      # {highlight(t)}
                    </span>
                  ))}
                  <time>{timestamp(n.updatedAt)}</time>
                </span>
              </button>
              <button
                className="notePin"
                title={n.pinned ? "取消置顶" : "置顶"}
                aria-pressed={n.pinned}
                onClick={() => pin(n)}
              >
                <Pin size={17} fill={n.pinned ? "currentColor" : "none"} />
              </button>
            </article>
          ))}
        </div>
      </section>
    );
  }

  return (
    <main className={"notes " + style}>
      <header data-tauri-drag-region="">
        <h1>便利贴</h1>
        <div className="grow" data-tauri-drag-region="" />
        <label className="noteSearch flex">
          <Search size={18} />
          <input
            className="grow"
            id="noteSearch"
            aria-label="搜索便利贴"
            placeholder="搜索标题、正文或标签"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              select("");
            }}
          />
          {query && (
            <button
              title="清空搜索"
              onClick={() => {
                setQuery("");
                select("");
              }}
            >
              <X size={16} />
            </button>
          )}
        </label>
        <button id="newNote" className="control primary" onClick={create}>
          <Plus />
          新建便利贴
        </button>
      </header>
      <div className="noteTools flex">
        <div className="noteFilters flex grow">
          {["", ...tags].map((t) => (
            <button
              key={t}
              aria-pressed={t === active}
              onClick={() => {
                setTag(t);
                select("");
              }}
            >
              {t || "全部"}
            </button>
          ))}
        </div>
        <button className="flex" title="切换排序" onClick={() => setByTitle(!byTitle)}>
          <ArrowDownWideNarrow />
          {byTitle ? "标题排序" : "最近编辑"}
        </button>
      </div>
      <div className="noteSplit">
        <div className="noteBoard" key={JSON.stringify([active, keyword, byTitle])}>
          {!results.length ? (
            <div className="noteEmpty">
              {notes.length ? (
                <>
                  <SearchX />
                  <h2>没有找到相关便利贴</h2>
                  <button
                    className="control"
                    onClick={() => {
                      setTag("");
                      setQuery("");
                    }}
                  >
                    查看全部
                  </button>
                </>
              ) : (
                <>
                  <StickyNote />
                  <h2>还没有便利贴</h2>
                  <p>把常用地址、开票信息或灵感记在这里，随时搜索查看。</p>
                  <button className="control" onClick={create}>
                    新建第一张便利贴
                  </button>
                </>
              )}
            </div>
          ) : keyword ? (
            group("搜索结果", results)
          ) : (
            <>
              {group("置顶", pinned)}
              {group(pinned.length ? "其他便利贴" : active || "全部便利贴", other)}
            </>
          )}
        </div>
        {current && (
          <section className="noteReader" key={current.id} style={colors(current.color)}>
            <div className="noteReaderHead flex">
              <i />
              {timestamp(current.updatedAt)} 编辑
              <span className="grow" />
              <button title={current.pinned ? "取消置顶" : "置顶"} onClick={() => pin(current)}>
                {current.pinned ? <PinOff /> : <Pin />}
              </button>
              <button title="删除便利贴" onClick={() => setDeleting(true)}>
                <Trash2 />
              </button>
              <button title="关闭详情" onClick={() => select("")}>
                <X />
              </button>
            </div>
            <h2>{highlight(current.title)}</h2>
            <div className="noteTags flex">
              {current.tags.map((t) => (
                <span key={t}># {highlight(t)}</span>
              ))}
            </div>
            <p>{highlight(current.body)}</p>
            <div className="flex gap">
              {current.body && (
                <button className="control" onClick={() => copy(current.body)}>
                  <Copy />
                  复制正文
                </button>
              )}
              <button className="control" onClick={() => setDraft(current)}>
                <PenLine />
                编辑
              </button>
            </div>
          </section>
        )}
      </div>
      {draft && <NoteEditor note={draft} close={close} submit={submit} error={error} />}
      {current && deleting && (
        <Modal close={close}>
          <h2>删除便利贴</h2>
          <p className="deletePrompt">确定删除「{current.title}」吗？此操作无法撤销。</p>
          {error && <p className="error">{error}</p>}
          <div className="actions flex gap">
            <button className="control" onClick={close}>
              取消
            </button>
            <button
              className="control danger"
              onClick={() =>
                save(
                  notes.filter((n) => n !== current),
                  () => {
                    select("");
                    close();
                  },
                )
              }
            >
              确认删除
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}

function NoteEditor({
  note,
  close,
  submit,
  error,
}: {
  note: Note;
  close: () => void;
  submit: (n: Note) => void;
  error: string;
}) {
  const [draft, setDraft] = useState(note);
  const [tags, setTags] = useState(note.tags.join(" "));
  return (
    <Modal close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.title.trim())
            submit({
              ...draft,
              title: draft.title.trim(),
              tags: [...new Set(tags.split(/[，,\s#]+/).filter(Boolean))],
            });
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.requestSubmit();
          }
        }}
      >
        <div className="dialogHead flex">
          <h2 className="grow">{note.updatedAt ? "编辑便利贴" : "新建便利贴"}</h2>
          <button type="button" title="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <div className="noteSheet" style={colors(draft.color)}>
          <input
            aria-label="标题"
            required
            placeholder="标题"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <textarea
            aria-label="正文"
            placeholder="写下想记住的内容…"
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          />
        </div>
        <div className="notePalette flex">
          <ColorPicker value={draft.color} change={(color) => setDraft({ ...draft, color })} />
          <div className="grow" />
          <button
            className="flex"
            type="button"
            aria-pressed={draft.pinned}
            onClick={() => setDraft({ ...draft, pinned: !draft.pinned })}
          >
            <Pin fill={draft.pinned ? "currentColor" : "none"} />
            置顶
          </button>
        </div>
        <label className="noteTagInput flex">
          <Hash size={17} />
          <input
            className="grow"
            placeholder="添加标签，用空格分隔"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="flex gap actions">
          <button type="button" className="control" onClick={close}>
            取消
          </button>
          <button className="control primary" disabled={!draft.title.trim()}>
            保存
          </button>
        </div>
      </form>
    </Modal>
  );
}
