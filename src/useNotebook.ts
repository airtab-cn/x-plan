import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Planner } from "./model";

export type Format = "rte" | "md";
export type Mode = "edit" | "split" | "preview";
export interface Folder {
  id: string;
  name: string;
  color: number;
}
export interface Entry {
  id: string;
  title: string;
  kind: Format | "txt";
  folder: string | null;
  body: string;
  text: string;
  pinned: boolean;
  updated: number;
  revision: number;
  external?: { id: number; path: string; original: string };
}
export interface Library {
  version: number;
  folders: Folder[];
  documents: Entry[];
}
export type Backup = Planner & { library?: Library };
export type Writing = { format: Format; mode: Mode };
export interface RecentFile {
  id: number;
  path: string;
  opened: number;
}
type Dialog =
  | { type: "missing"; file: RecentFile }
  | { type: "folder"; folder?: Folder }
  | { type: "remove"; folder: Folder }
  | { type: "delete" | "export" }
  | { type: "dirty"; resolve: (ok: boolean) => void };
interface FileData {
  id: number;
  path: string;
  title: string;
  kind: "md" | "txt";
  body: string;
  pending: number;
}
const empty: Library = { version: 1, folders: [], documents: [] };
const plain = (body: string) =>
  JSON.stringify({
    type: "doc",
    content: body
      .split("\n")
      .map((text) =>
        text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" },
      ),
  });

export function useNotebook(
  active: boolean,
  writing: Writing,
  enter: () => void,
  message: (s: string) => void,
) {
  const [small, setSmall] = useState(window.innerWidth < 1180);
  useEffect(() => {
    const resize = () => setSmall(window.innerWidth < 1180);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const [data, setData] = useState(empty),
    [filter, setFilter] = useState("*"),
    [search, setSearch] = useState("");
  const [current, setCurrent] = useState<Entry | null>(null),
    live = useRef<Entry | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null),
    [mode, setMode] = useState<Mode>("preview");
  const [focus, setFocus] = useState(false),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState("");
  const [pending, setPending] = useState(0),
    [refresh, setRefresh] = useState(0);
  const changed = useRef(false),
    timer = useRef<number>(0),
    writingNow = useRef<Promise<void> | null>(null);
  const locked = useRef(false),
    initialized = useRef(false);
  const reload = () => setRefresh((i) => i + 1);
  function mark(value: boolean) {
    if (changed.current === value) return;
    setDirty(value);
    changed.current = value;
    void invoke("mark_dirty", { dirty: value }).catch((e) => setError(String(e)));
  }
  function select(d: Entry | null, creating = false) {
    live.current = d;
    setCurrent(d);
    setMode(creating ? "edit" : writing.mode);
    setError("");
    mark(false);
  }
  function edit(patch: Partial<Entry>) {
    const d = live.current;
    if (!d) return;
    const next = { ...d, ...patch, updated: Date.now() };
    live.current = next;
    setCurrent(next);
    mark(true);
    if (!d.external) {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 450);
    }
  }
  // One in-flight revision per document. Edits during an IPC round trip are saved next.
  async function flush(saveExternal = false): Promise<boolean> {
    clearTimeout(timer.current);
    try {
      while (changed.current && live.current) {
        if (writingNow.current) {
          await writingNow.current;
          continue;
        }
        const doc = live.current,
          external = doc.external;
        if (external && !saveExternal) return true;
        writingNow.current = (async () => {
          let patch: Partial<Entry>;
          if (external) {
            await invoke("save_file", { id: external.id, body: doc.body });
            patch = { external: { ...external, original: doc.body } };
          } else {
            patch = { revision: await invoke<number>("save_document", { document: doc }) };
          }
          const latest = live.current;
          if (latest?.id !== doc.id) return;
          live.current = { ...latest, ...patch };
          setCurrent(live.current);
          if (doc === latest) mark(false);
          if (!external) reload();
          setError("");
        })().finally(() => {
          writingNow.current = null;
        });
        await writingNow.current;
      }
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }
  async function guard() {
    if (dialog?.type === "dirty") return false;
    if (!(await flush())) return false;
    if (!changed.current) return true;
    return new Promise<boolean>((resolve) => setDialog({ type: "dirty", resolve }));
  }
  async function decide(action: "save" | "discard" | "cancel") {
    if (dialog?.type !== "dirty") return;
    if (action === "save" && !(await flush(true))) return;
    if (action === "discard") {
      const d = live.current!;
      if (d.external) select({ ...d, body: d.external.original, text: d.external.original });
    }
    setDialog(null);
    dialog.resolve(action !== "cancel");
  }
  async function run(fn: () => void | Promise<void>, copy = false) {
    if (locked.current) return;
    locked.current = true;
    try {
      if (copy || (await guard())) await fn();
    } catch (e) {
      setError(String(e));
      message(String(e));
    } finally {
      locked.current = false;
    }
  }
  async function load(id: string) {
    const d = await invoke<Entry>("get_document", { id });
    select(d);
  }
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const t = setTimeout(
      async () => {
        try {
          const result = await invoke<Library>("notebook", { search });
          if (cancelled) return;
          setData(result);
          if (!initialized.current && !live.current && !locked.current && !search) {
            initialized.current = true;
            if (result.documents.length) {
              const first = await invoke<Entry>("get_document", { id: result.documents[0].id });
              if (!cancelled && !live.current && !locked.current) select(first);
            }
          }
        } catch (e) {
          if (!cancelled) setError(String(e));
        }
      },
      search ? 120 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [active, refresh, search]);

  function reset() {
    select(null);
    setDialog(null);
    setFocus(false);
    setFilter("*");
    setSearch("");
    setData(empty);
    initialized.current = false;
    reload();
  }
  const folderId = filter === "*" ? null : filter || null;
  const matches = (d: Entry) => filter === "*" || (d.folder ?? "") === filter;
  const entries = data.documents.filter(matches);
  function choose(folder: string) {
    void run(async () => {
      setFilter(folder);
      setSearch("");
      setFocus(false);
      const next = (
        search ? (await invoke<Library>("notebook", { search: "" })).documents : data.documents
      ).find((d) => folder === "*" || (d.folder ?? "") === folder);
      if (next) await load(next.id);
      else select(null);
    });
  }
  function create(kind: Format, source?: Entry) {
    void run(async () => {
      const text = source?.body ?? "";
      const d: Entry = {
        id: crypto.randomUUID(),
        kind,
        title: source?.title.replace(/\.(md|markdown|txt)$/i, "") ?? "",
        body: kind === "rte" ? plain(text) : text,
        text,
        revision: 0,
        folder: source ? null : folderId,
        pinned: false,
        updated: Date.now(),
      };
      d.revision = await invoke<number>("save_document", { document: d });
      setSearch("");
      setFocus(false);
      if (source) setFilter("");
      select(d, !source);
      reload();
      if (source) message("副本已存入未归档");
      else requestAnimationFrame(() => document.getElementById("docTitle")?.focus());
    }, !!source);
  }
  function move(id: string, target: string | null) {
    void run(async () => {
      const d = await invoke<Entry>("get_document", { id });
      if (d.folder === target) return;
      d.folder = target;
      d.revision = await invoke<number>("save_document", { document: d });
      select(d);
      setFilter(target ?? "");
      setSearch("");
      reload();
    });
  }
  function folderSave(f: Folder) {
    void run(async () => {
      await invoke("save_folder", { ...f });
      setDialog(null);
      reload();
      if (!data.folders.some((x) => x.id === f.id)) {
        setSearch("");
        setFilter(f.id);
        select(null);
      }
    });
  }
  function remove() {
    void run(async () => {
      if (dialog?.type === "remove") {
        const id = dialog.folder.id;
        await invoke("delete_folder", { id });
        if (filter === id) setFilter("");
        if (live.current?.folder === id) await load(live.current.id);
      } else if (dialog?.type === "delete" && live.current) {
        const { id, revision } = live.current;
        await invoke("delete_document", { id, revision });
        select(null);
        const next = entries.find((d) => d.id !== id);
        if (next) await load(next.id);
      }
      setDialog(null);
      reload();
    });
  }
  async function exportDoc() {
    const d = live.current;
    if (!d) return;
    try {
      const done = await invoke<boolean>("export_file", {
        kind: d.kind === "md" ? "md" : "txt",
        title: d.title.replace(/\.(txt|md|markdown)$/i, "") || "无标题",
        body: d.text,
      });
      if (done) message("已导出文档");
    } catch (e) {
      setError(String(e));
    }
  }
  function open(pick: boolean, recent?: RecentFile) {
    if (!pick && recent && live.current?.external?.path === recent.path) return;
    void run(async () => {
      let file: FileData | null;
      try {
        file = await invoke<FileData | null>("open_document", { pick, recentId: recent?.id ?? null });
      } catch (e) {
        setPending(await invoke<number>("file_count"));
        throw e;
      }
      if (!file) {
        if (!pick && recent) setDialog({ type: "missing", file: recent });
        else if (!pick) setPending(0);
        return;
      }
      setPending(file.pending);
      enter();
      setFocus(true);
      select({
        id: "file-" + file.id,
        external: { path: file.path, id: file.id, original: file.body },
        title: file.title,
        body: file.body,
        text: file.body,
        kind: file.kind,
        revision: 0,
        folder: null,
        pinned: false,
        updated: 0,
      });
    });
  }
  const hooks = useRef({ open: () => {}, quit: () => {} });
  hooks.current = {
    open: () => {
      void invoke<number>("file_count")
        .then((n) => {
          setPending(n);
          if (n && !locked.current && !document.querySelector("dialog[open]")) open(false);
        })
        .catch((e) => message(String(e)));
    },
    quit: () =>
      void run(async () => {
        await invoke("finish_quit");
      }),
  };
  useEffect(() => {
    const opened = listen("document-open", () => hooks.current.open());
    const quit = listen("document-quit", () => hooks.current.quit());
    void opened.then(() => hooks.current.open());
    return () => {
      void opened.then((f) => f());
      void quit.then((f) => f());
    };
  }, []);
  function closeFile() {
    void run(async () => {
      select(null);
      setFocus(false);
      setSearch("");
      setFilter("*");
      initialized.current = false;
      reload();
    });
  }
  const splitNarrow = small && mode === "split" && current?.kind === "md";
  function expand() {
    if (splitNarrow) setMode("edit");
    setFocus(false);
  }
  function find() {
    expand();
    requestAnimationFrame(() => document.getElementById("bookSearch")?.focus());
  }
  return {
    wide: focus || splitNarrow,
    expand,
    find,
    data,
    filter,
    search,
    setSearch,
    entries,
    current,
    mode,
    setMode,
    focus,
    setFocus,
    dialog,
    setDialog,
    decide,
    dirty,
    error,
    setError,
    pending,
    flush,
    guard,
    run,
    reset,
    choose,
    create,
    edit,
    move,
    folderSave,
    remove,
    exportDoc,
    open,
    closeFile,
    load: (id: string) => run(() => load(id)),
  };
}
export type Book = ReturnType<typeof useNotebook>;
