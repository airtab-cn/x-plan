import { useCallback, useEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowDownWideNarrow,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  CircleCheckBig,
  Github,
  Hash,
  Inbox,
  Keyboard,
  ListFilter,
  PanelLeft,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  StickyNote,
  NotebookPen,
  Trash2,
  X,
} from "lucide-react";
import { Arrows, Calendar, FestivalTag, MiniCalendar, Timeline, type Mode } from "./Calendar";
import { Detail, Editor, Modal, modifier } from "./Editor";
import Notes from "./Notes";
import Notebook, { Folders, NotebookDialog } from "./Notebook";
import { useNotebook, type Backup } from "./useNotebook";
import Tasks from "./Tasks";
import { ColorPicker, SettingsPanel, useUpdates, VersionControls } from "./Settings";
import {
  blank,
  colors,
  inbox,
  iso,
  keyFor,
  monthTitle,
  moveMonth,
  palette,
  planned,
  replace,
  shift,
  shortDate,
  weekday,
  type Appearance,
  type Planner,
  type Item,
  type Snapshot,
} from "./model";
import "./style.css";

type Dialog =
  | "settings"
  | "updates"
  | "shortcuts"
  | "newList"
  | "search"
  | "deleteList"
  | "delete"
  | "scope"
  | "restore";
type Draft = { item: Item; original?: Item; series?: boolean };
const nav = [
  ["便利贴", StickyNote],
  ["笔记", NotebookPen],
  [inbox.name, Inbox],
  ["今天", CalendarCheck2],
  ["最近 7 天", CalendarRange],
  ["日历", CalendarDays],
  ["已完成", CircleCheckBig],
] as const;
const modes: Mode[] = ["日", "周", "月", "列表"];

function App() {
  const [now, setNow] = useState(new Date());
  const today = iso(now);
  const [date, setDate] = useState(today);
  const [page, setPage] = useState(inbox.name);
  const [mode, setMode] = useState<Mode>("周");
  const [sidebarHidden, setCollapsed] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [tagHidden, setTagHidden] = useState(false);
  const [query, setQuery] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filter, setFilter] = useState("全部");
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<Item | null>(null);
  const [listName, setListName] = useState("");
  const [color, setColor] = useState(0);
  const [preview, setPreview] = useState<Appearance>();
  const [backup, setBackup] = useState<Backup>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const writing = snapshot?.planner.writing ?? { format: "rte", mode: "preview" };
  const inBook = page === "笔记";
  const book = useNotebook(
    inBook,
    writing,
    () => {
      setPage("笔记");
      setSelected(null);
    },
    setMessage,
  );
  const collapsed = sidebarHidden || (inBook && book.wide);
  const updates = useUpdates(book.guard);
  const { available, installing } = updates;
  const updateHint = available ? "发现新版本 v" + available : "";
  const saving = useRef(false);
  const request = useRef(0);
  const calendar = page === "日历";
  const start = moveMonth(date, 0);
  const refresh = useCallback(async () => {
    const token = ++request.current;
    const from = [shift(start, -7), shift(today, -7)].sort()[0];
    const until = [shift(moveMonth(start, 1), 14), shift(today, 7)].sort()[1];
    try {
      const loaded = await invoke<Snapshot>("load", { from, until });
      if (token === request.current) setSnapshot(loaded);
    } catch (e) {
      setError(String(e));
    }
  }, [start, today]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  const previous = useRef(today);
  useEffect(() => {
    if (date === previous.current) setDate(today);
    previous.current = today;
  }, [today, date]);
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timeout);
  }, [message]);
  const close = () => {
    if (installing) return;
    setDialog(null);
    setDeletingId("");
    setPreview(undefined);
    setBackup(undefined);
    setDraft(null);
    setError("");
  };
  function go(target: string) {
    if (inBook && target !== page) {
      void book.run(() => navigate(target));
      return;
    }
    navigate(target);
  }
  function navigate(target: string) {
    setPage(target);
    setSelected(null);
    setFilter("全部");
    setShowFilters(false);
    setDate(today);
    close();
  }
  function create(day?: string, hour?: number, event = calendar) {
    if (dialog || draft || !snapshot || document.querySelector("dialog[open]")) return;
    const list = page.startsWith("list:") ? page.slice(5) : "";
    const when = day ?? (page === "今天" || calendar || page === "最近 7 天" ? date : null);
    const item = blank(list, when, event, event ? (hour ?? 9) : undefined);
    if (page.startsWith("#")) item.tags = [page.slice(1)];
    setDraft({ item });
  }
  const quick = useRef(() => {});
  quick.current = () => create(undefined, undefined, false);
  useEffect(() => {
    const unlisten = listen("quick-add", () => quick.current());
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape" && !draft && !dialog) {
        setSelected(null);
        setError("");
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "Space") {
        e.preventDefault();
        quick.current();
        return;
      }
      if (!snapshot || dialog || draft || !(e.metaKey || e.ctrlKey)) return;
      if (inBook && ["k", "n", "o", "s"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        switch (e.key.toLowerCase()) {
          case "k":
            book.find();
            break;
          case "n":
            book.create(writing.format);
            break;
          case "o":
            book.open(true);
            break;
          case "s":
            void book.flush(true);
            break;
        }
        return;
      }
      switch (e.key.toLowerCase()) {
        case "k":
          e.preventDefault();
          if (page === "便利贴") document.getElementById("noteSearch")?.focus();
          else setDialog("search");
          break;
        case "n":
          e.preventDefault();
          if (page === "便利贴") document.getElementById("newNote")?.click();
          else create();
          break;
        case ",":
          e.preventDefault();
          setDialog("settings");
          break;
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!snapshot) return <div className="empty">{error || "正在打开 X-Plan…"}</div>;
  const { rows, planner, revision, shortcut, appVersion } = snapshot;
  const { lists, items } = planner;
  const appearance = preview ?? planner.appearance;
  async function save(next: Planner, after?: () => void) {
    if (saving.current) return;
    saving.current = true;
    try {
      if (dialog === "restore" && backup) {
        if (!(await book.guard())) return;
        const { library, ...data } = backup;
        await invoke("restore_backup", {
          revision,
          planner: { ...data, writing: data.writing ?? writing },
          library: library ?? null,
        });
        book.reset();
      } else await invoke("save", { revision, planner: next });
      await refresh();
      if (dialog !== "settings") close();
      after?.();
    } catch (e) {
      setError(String(e));
    } finally {
      saving.current = false;
    }
  }
  function change(i: Item, updated: Item | null, series = false) {
    void save({ ...planner, items: replace(items, i, updated, series) }, () => {
      if (selected && keyFor(selected) === keyFor(i))
        setSelected(series || i.repeat !== "none" ? null : updated);
    });
  }
  function toggle(i: Item) {
    change(i, { ...i, done: i.done ? null : Date.now() });
  }
  function selectDay(d: string) {
    setSelected(null);
    setDate(d);
    if (calendar) setMode("日");
  }
  function open(i: Item) {
    setSelected(i);
  }
  const activeList = lists.find((l) => "list:" + l.id === page);
  const nextWeek = shift(today, 6);
  const overdue = (i: Item) => !i.done && !i.event && (i.due ?? i.end ?? "9999") < today;
  function matches(i: Item, view: string) {
    switch (view) {
      case "今天":
        return planned(i, date);
      case inbox.name:
        return i.list === inbox.id;
      case "最近 7 天":
        return !!(
          (i.date && i.date <= nextWeek && i.end && i.end >= today) ||
          (i.due && i.due >= today && i.due <= nextWeek)
        );
      case "已完成":
        return !!i.done;
      case "逾期":
        return overdue(i);
      case "搜索":
        return (i.title + " " + i.notes + " " + i.tags.join(" "))
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      default:
        return view.startsWith("#") ? i.tags.includes(view.slice(1)) : "list:" + i.list === view;
    }
  }
  // Show the next occurrence once in collection views, while date views show each instance.
  const seen = new Set<string>();
  const collection = rows.filter((i) => {
    if (i.repeat === "none") return true;
    if (i.end! < today || seen.has(i.id)) return false;
    seen.add(i.id);
    return true;
  });
  const count = (view: string) =>
    (view === "最近 7 天" || view === "今天" ? rows : collection).filter(
      (i) => !i.done && (view === "今天" ? planned(i, today) : matches(i, view)),
    ).length;
  function passesFilter(i: Item) {
    if (calendar && hidden.includes(i.list)) return false;
    if (filter === "高优先级") return i.priority === 3;
    if (filter === "未完成") return !i.done;
    if (filter === "仅日程") return i.event;
    if (filter === "仅任务") return !i.event;
    return true;
  }
  const filtered = rows.filter(passesFilter);
  const shown = (
    ["今天", "最近 7 天"].includes(page) ? filtered : collection.filter(passesFilter)
  ).filter((i) => matches(i, page));
  const title = calendar
    ? monthTitle(date)
    : (activeList?.name ??
      (page === "今天" && date !== today
        ? shortDate(date)
        : page === "搜索"
          ? "搜索 · " + query
          : page));
  const tags = [...new Set(items.flatMap((i) => i.tags))];
  const details = selected && (
    <Detail
      key={keyFor(selected)}
      item={selected}
      lists={lists}
      today={today}
      close={() => setSelected(null)}
      update={(i) => change(selected, i)}
      edit={() =>
        selected.repeat === "none"
          ? setDraft({ item: selected, original: selected })
          : setDialog("scope")
      }
      remove={() => setDialog("delete")}
    />
  );
  const newButton = (
    <button className="control primary" onClick={() => create()}>
      <Plus />
      新建
    </button>
  );
  const actions = (content: ReactNode) => (
    <div className="flex gap actions">
      <button className="control" type="button" onClick={close}>
        取消
      </button>
      {content}
    </div>
  );
  const versionControls = <VersionControls version={appVersion} updates={updates} />;
  function dialogContent() {
    switch (dialog) {
      case "newList":
        return (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = listName.trim();
              if (!name || lists.some((l) => l.name === name)) {
                setError("请输入不重复的清单名");
                return;
              }
              const id = crypto.randomUUID();
              void save({ ...planner, lists: [...lists, { name, color, id }] }, () => {
                setListName("");
                if (!calendar) go("list:" + id);
              });
            }}
          >
            <input
              className="textField"
              value={listName}
              required
              placeholder="清单名称"
              onChange={(e) => setListName(e.target.value)}
            />
            <ColorPicker value={color} change={setColor} />
            {actions(<button className="control primary">创建清单</button>)}
          </form>
        );
      case "search":
        return (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(String(new FormData(e.currentTarget).get("query")).trim());
              go("搜索");
            }}
          >
            <input
              name="query"
              className="textField"
              placeholder="搜索任务、日程、标签或备注"
              defaultValue={query}
            />
            {actions(<button className="control primary">搜索</button>)}
          </form>
        );
      case "deleteList": {
        const list = lists.find((l) => l.id === deletingId);
        if (!list) return null;
        const total = items.filter((i) => i.list === list.id).length;
        function removeList() {
          void save(
            {
              ...planner,
              lists: lists.filter((l) => l.id !== deletingId),
              items: items.map((i) => (i.list === deletingId ? { ...i, list: inbox.id } : i)),
            },
            () => {
              setHidden((ids) => ids.filter((id) => id !== deletingId));
              if (activeList?.id === deletingId) go(inbox.name);
              else if (selected?.list === deletingId) setSelected(null);
            },
          );
        }
        return (
          <>
            <p className="deletePrompt">确定删除清单「{list.name}」吗？</p>
            {total > 0 && (
              <p className="hint">
                其中的 {total} 条记录会移至「{inbox.name}」，仍可搜索或按日期查看。
              </p>
            )}
            {actions(
              <button className="control danger" onClick={removeList}>
                确认删除
              </button>,
            )}
          </>
        );
      }
      case "shortcuts":
        return [
          ["快速添加", shortcut ? modifier + " Shift Space" : "快捷键被占用"],
          ["新建", modifier + " N"],
          ["搜索", modifier + " K"],
          ["设置", modifier + " ,"],
          ["在笔记中打开本地文件", modifier + " O"],
          ["保存文档", modifier + " S"],
          ["保存", modifier + " Enter"],
        ].map(([name, key]) => (
          <div className="option" key={name}>
            {name}
            <kbd>{key}</kbd>
          </div>
        ));
      case "updates":
        return <div className="preferences">{versionControls}</div>;
      case "settings":
        return (
          <SettingsPanel
            versionControls={versionControls}
            installing={installing}
            planner={planner}
            update={(patch) => save({ ...planner, ...patch })}
            preview={preview}
            setPreview={setPreview}
            error={setError}
            restore={(p) => {
              setBackup(p);
              setDialog("restore");
            }}
            flush={() => book.flush()}
            exported={() => {
              close();
              setMessage("已导出全部数据和设置");
            }}
          />
        );
      case "restore":
        return (
          <>
            <p>
              将导入 {backup!.lists.length} 个清单和 {backup!.items.length} 条任务与日程、
              {backup!.notes?.length ?? 0} 张便利贴，替换现有日程、清单、便利贴、设置和背景图片。
              {backup!.library
                ? "笔记库将替换为 " +
                  backup!.library.folders.length +
                  " 个文件夹和 " +
                  backup!.library.documents.length +
                  " 篇笔记。"
                : "旧备份未包含笔记库，现有笔记和文件夹将保留。"}
            </p>
            {actions(
              <button
                className="control danger"
                onClick={() =>
                  void save(backup!, () => {
                    setHidden([]);
                    go(inbox.name);
                    setMessage("已导入全部数据和设置");
                  })
                }
              >
                确认导入
              </button>,
            )}
          </>
        );
      case "scope":
        return (
          selected && (
            <>
              <button
                className="option"
                onClick={() => {
                  close();
                  setDraft({ item: selected, original: selected });
                }}
              >
                仅编辑本次
              </button>
              <button
                className="option"
                onClick={() => {
                  close();
                  setDraft({
                    item: items.find((i) => i.id === selected.id)!,
                    original: selected,
                    series: true,
                  });
                }}
              >
                编辑整个系列
              </button>
            </>
          )
        );
      case "delete":
        return (
          selected && (
            <>
              <p>确定删除「{selected.title}」吗？</p>
              {actions(
                <>
                  {selected.repeat !== "none" && (
                    <button className="control" onClick={() => change(selected, null)}>
                      跳过本次
                    </button>
                  )}
                  <button className="control danger" onClick={() => change(selected, null, true)}>
                    {selected.repeat === "none" ? "删除" : "删除整个系列"}
                  </button>
                </>,
              )}
            </>
          )
        );
    }
  }
  return (
    <div
      className={
        "app" +
        (navigator.platform.startsWith("Mac") ? " mac" : "") +
        (appearance.dark ? " dark" : "") +
        (appearance.wallpaper && appearance.transparency < 100 ? " pictured" : "")
      }
      style={
        {
          "--brand": palette[appearance.theme][0],
          "--window-opacity": 1 - appearance.windowTransparency / 100,
          "--on-brand": [0, 2, 4].includes(appearance.theme) ? "white" : "#142238",
        } as CSSProperties
      }
    >
      <div className="windowBackground" aria-hidden="true">
        {appearance.wallpaper && (
          <img
            className="wallpaper"
            alt=""
            src={appearance.wallpaper}
            style={{ opacity: 1 - appearance.transparency / 100 }}
          />
        )}
      </div>
      <aside className={collapsed ? "railNav" : ""}>
        <div className="top" data-tauri-drag-region="">
          <span className="grow" data-tauri-drag-region="" />
          <button
            title={collapsed ? "展开侧栏" : "收起侧栏"}
            onClick={() => {
              if (inBook && book.wide) book.expand();
              setCollapsed(!collapsed);
            }}
          >
            <PanelLeft />
          </button>
        </div>
        <div className="sideScroll">
          <button
            className="search flex"
            title="搜索"
            aria-label="搜索"
            onClick={() => {
              if (inBook) book.find();
              else setDialog("search");
            }}
          >
            <Search size={17} />
            {!collapsed && "搜索"}
          </button>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              title={name}
              aria-label={name}
              className={"nav " + (page === name ? "sel" : "")}
              onClick={() => go(name)}
            >
              <Icon size={19} />
              {!collapsed && name}
              <span className="grow" />
              <span className="count">
                {(!["便利贴", "笔记", "日历", "已完成"].includes(name) && count(name)) || ""}
              </span>
            </button>
          ))}
          {collection.some(overdue) && (
            <button
              title="逾期"
              aria-label="逾期"
              className={"nav " + (page === "逾期" ? "sel" : "")}
              onClick={() => go("逾期")}
            >
              <ArrowDownWideNarrow />
              {!collapsed && "逾期"}
              <span className="grow" />
              <span className="error">{count("逾期")}</span>
            </button>
          )}
          {inBook ? (
            <Folders book={book} collapsed={collapsed} />
          ) : (
            <>
              <div className="group flex">
                {!collapsed && (calendar ? "日历分类" : "我的清单")}
                <span className="grow" />
                <button title="新建清单" onClick={() => setDialog("newList")}>
                  <Plus />
                </button>
              </div>
              {lists.map((l) => (
                <div className="listRow" key={l.id}>
                  <button
                    title={l.name}
                    aria-label={l.name}
                    className={"nav " + (activeList === l ? "sel" : "")}
                    onClick={() =>
                      calendar
                        ? setHidden(
                            hidden.includes(l.id)
                              ? hidden.filter((id) => id !== l.id)
                              : [...hidden, l.id],
                          )
                        : go("list:" + l.id)
                    }
                  >
                    {calendar ? (
                      <span
                        className="check checked"
                        style={{ background: palette[l.color][0], width: 16, height: 16 }}
                      >
                        {!hidden.includes(l.id) && <Check size={13} />}
                      </span>
                    ) : (
                      <i className="point" style={colors(l.color)} />
                    )}
                    <span className="truncate">{l.name}</span>
                    <span className="grow" />
                    {!calendar && <span className="count">{count("list:" + l.id) || ""}</span>}
                  </button>
                  {!collapsed && (
                    <button
                      className="deleteList"
                      title={`删除清单「${l.name}」`}
                      onClick={() => {
                        setDeletingId(l.id);
                        setDialog("deleteList");
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
              {calendar
                ? !collapsed && <MiniCalendar date={date} today={today} select={setDate} />
                : tags.length > 0 && (
                    <>
                      <button
                        className="group flex"
                        title="标签"
                        aria-expanded={!tagHidden}
                        onClick={() => setTagHidden(!tagHidden)}
                      >
                        {!collapsed && "标签"}
                        <span className="grow" />
                        <ChevronDown size={15} />
                      </button>
                      {!tagHidden &&
                        tags.map((t) => (
                          <button
                            key={t}
                            title={"#" + t}
                            aria-label={"#" + t}
                            className={"nav " + (page === "#" + t ? "sel" : "")}
                            onClick={() => go("#" + t)}
                          >
                            <Hash />
                            <span className="truncate">{t}</span>
                          </button>
                        ))}
                    </>
                  )}
            </>
          )}
        </div>
        <div className="bottom flex">
          <button
            title={collapsed && updateHint ? updateHint : "设置"}
            aria-label={collapsed && updateHint ? "设置，" + updateHint : "设置"}
            className={collapsed && available ? "flex updateDot" : "flex"}
            onClick={() => setDialog("settings")}
          >
            <Settings />
            {!collapsed && "设置"}
          </button>
          {!collapsed && (
            <button
              className={available ? "appVersion updateDot" : "appVersion"}
              title={updateHint || "软件更新"}
              aria-label={"当前版本 v" + appVersion + "，" + (updateHint || "软件更新")}
              onClick={() => setDialog("updates")}
            >
              v{appVersion}
            </button>
          )}
          <span className="grow" />
          {!collapsed && (
            <button
              role="link"
              title="项目仓库"
              aria-label="项目仓库"
              onClick={() => invoke("open_repository").catch((err) => setError(String(err)))}
            >
              <Github />
            </button>
          )}
          <button title="键盘快捷键" onClick={() => setDialog("shortcuts")}>
            <Keyboard />
          </button>
        </div>
      </aside>
      {inBook ? (
        <Notebook book={book} dark={appearance.dark} format={writing.format} />
      ) : page === "便利贴" ? (
        <Notes
          notes={planner.notes}
          style={appearance.noteStyle}
          save={(notes, after) => save({ ...planner, notes }, after)}
          message={setMessage}
          error={error}
          clearError={() => setError("")}
        />
      ) : (
        <main>
          <header data-tauri-drag-region="">
            <div className="title">
              <h1 className="truncate">{title}</h1>
              {page === "今天" && (
                <span>
                  {date === today && shortDate(date)}　星期{weekday(date)}
                </span>
              )}
            </div>
            {calendar && (
              <div className="tools">
                <Arrows
                  move={(n) =>
                    setDate(
                      mode === "周"
                        ? shift(date, n * 7)
                        : mode === "日"
                          ? shift(date, n)
                          : moveMonth(date, n),
                    )
                  }
                />
                <button className="control" onClick={() => setDate(today)}>
                  今天
                </button>
              </div>
            )}
            <span className="grow" data-tauri-drag-region="" />
            <div className="tools">
              {calendar && (
                <div className="tabs flex">
                  {modes.map((m) => (
                    <button key={m} className={mode === m ? "chosen" : ""} onClick={() => setMode(m)}>
                      {m}
                    </button>
                  ))}
                </div>
              )}
              <button
                className="flex filterButton"
                title="筛选"
                aria-label="筛选"
                aria-expanded={showFilters}
                onClick={() => setShowFilters(!showFilters)}
              >
                {!showFilters && filter !== "全部" && <small className="accent">{filter}</small>}
                {calendar ? <SlidersHorizontal /> : <ListFilter size={20} />}
              </button>
              <i className="vline" />
              {newButton}
            </div>
          </header>
          {showFilters && (
            <div className="filters flex" role="group" aria-label="筛选条件">
              {["全部", "未完成", "高优先级", "仅任务", "仅日程"].map((f) => (
                <button
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => {
                    setFilter(f);
                    setSelected(null);
                  }}
                >
                  {f}
                </button>
              ))}
              <span className="grow" />
              <button title="收起筛选" onClick={() => setShowFilters(false)}>
                <X size={16} />
              </button>
            </div>
          )}
          {calendar ? (
            <>
              <Calendar
                {...{ date, now, lists, mode, open, create, select: selectDay, items: filtered }}
              />
              {selected && <div className="drawer">{details}</div>}
            </>
          ) : (
            <div className="workspace">
              <Tasks
                key={page}
                {...{
                  lists,
                  items: shown,
                  selected,
                  day: date,
                  today,
                  all: rows,
                  selectDay: page === "今天" ? selectDay : undefined,
                  open,
                  toggle,
                  create: () => create(),
                  completed: page === "已完成",
                }}
              />
              {details ?? (
                <section className="schedule">
                  <div className="section">
                    <h3>{date === today ? "今日时间轴" : shortDate(date)}</h3>
                    <FestivalTag day={date} />
                    <span className="grow" />
                    <button
                      title="查看日历"
                      onClick={() => {
                        setPage("日历");
                        setMode("日");
                      }}
                    >
                      <CalendarDays />
                    </button>
                  </div>
                  <Timeline
                    {...{
                      items: filtered,
                      lists,
                      now,
                      dates: [date],
                      open,
                      create: (d, h) => create(d, h, true),
                    }}
                  />
                </section>
              )}
            </div>
          )}
        </main>
      )}
      {book.pending > 0 && (
        <button className="pendingDoc control" onClick={() => book.open(false)}>
          打开待处理文件（{book.pending}）
        </button>
      )}
      {book.dialog && <NotebookDialog book={book} />}
      {draft && (
        <Editor
          {...{
            lists,
            close,
            today,
            saveError: error,
            item: draft.item,
            existing: !!draft.original,
            series: !!draft.series,
            save: (i) => change(draft.original ?? i, i, draft.series),
          }}
        />
      )}
      {dialog && (
        <Modal key={dialog} close={close}>
          <div className="dialogHead flex">
            <h2>
              {
                {
                  settings: "设置",
                  updates: "软件更新",
                  newList: "新建清单",
                  shortcuts: "键盘快捷键",
                  search: "搜索",
                  deleteList: "删除清单",
                  delete: "删除",
                  scope: "重复日程",
                  restore: "导入 JSON",
                }[dialog]
              }
            </h2>
            <span className="grow" />
            <button title="关闭" disabled={installing} onClick={close}>
              <X />
            </button>
          </div>
          {dialogContent()}
          {error && <p className="error">{error}</p>}
        </Modal>
      )}
      {((!dialog && !draft && error) || message) && (
        <button
          className="toast"
          onClick={() => {
            setError("");
            setMessage("");
          }}
        >
          {error || message}
        </button>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
