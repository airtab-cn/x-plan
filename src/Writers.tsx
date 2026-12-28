import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, useRef, useMemo } from "react";
import { Editor, getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { TextStyle, Color } from "@tiptap/extension-text-style";
import { TableKit } from "@tiptap/extension-table";
import { EditorView, keymap } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";
import MarkdownIt from "markdown-it";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Undo2,
  Redo2,
  List,
  ListOrdered,
  Quote,
  Highlighter,
  Baseline,
  Table2,
  RemoveFormatting,
  Code,
  Heading1,
  Heading2,
  Link,
  Plus,
  Minus,
  Trash2,
} from "lucide-react";
import { Dropdown } from "./Dropdown";
import { palette, rainbow } from "./model";
import type { Book, Entry } from "./useNotebook";

const extensions = [
  StarterKit.configure({ link: false, heading: { levels: [1, 2, 3] } }),
  TextStyle,
  Color,
  Highlight.configure({ multicolor: true }),
  TableKit,
];
const schema = getSchema(extensions);
export function validateRich(body: string) {
  const json = JSON.parse(body);
  if (json.type !== "doc") throw Error("富文本内容无效");
  const node = schema.nodeFromJSON(json);
  node.check();
  node.descendants((n) => {
    for (const m of n.marks)
      if (m.attrs.color != null && !/^(#[a-f\d]{6}|rgb\([\d, ]+\))$/i.test(m.attrs.color))
        throw Error("颜色无效");
    if (n.type.name === "tableCell" || n.type.name === "tableHeader") {
      for (const size of [n.attrs.colspan, n.attrs.rowspan])
        if (!Number.isInteger(size) || size < 1 || size > 1000) throw Error("表格格式无效");
    }
  });
  return json;
}
function plainText(e: Editor) {
  return e.getText({
    blockSeparator: "\n",
    textSerializers: {
      table: ({ node }) => {
        const lines: string[] = [];
        node.forEach((row) => {
          const cells: string[] = [];
          row.forEach((c) => cells.push(c.textBetween(0, c.content.size, " ")));
          lines.push(cells.join("\t"));
        });
        return lines.join("\n");
      },
    },
  });
}
type Props = { doc: Entry; book: Book; dark: boolean };
function Rich({ doc, book }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const [ed, setEditor] = useState<Editor>();
  const [, redraw] = useState(0);
  const [picker, setPicker] = useState<"color" | "highlight" | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let editor: Editor;
    try {
      editor = new Editor({
        element: mount.current!,
        extensions,
        content: validateRich(doc.body),
        editorProps: {
          attributes: { "aria-label": "富文本正文", spellcheck: "false" },
          handleDrop: (_, ev) => !!ev.dataTransfer?.getData("application/x-xplan"),
        },
        onTransaction: () => redraw((n) => n + 1),
        onUpdate: ({ editor }) =>
          book.edit({ body: JSON.stringify(editor.getJSON()), text: plainText(editor) }),
      });
      setEditor(editor);
    } catch {
      setFailed(true);
      return;
    }
    return () => editor.destroy();
  }, [doc.id]);
  if (failed) return <div className="empty">富文本解析失败，正文已保留。可从右上角导出纯文本。</div>;

  function tool(title: string, Icon: typeof Bold, action: () => unknown, selected = false) {
    return (
      <button
        type="button"
        title={title}
        aria-label={title}
        aria-pressed={selected}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setPicker(null);
          action();
        }}
      >
        <Icon size={17} />
      </button>
    );
  }
  const c = () => ed!.chain().focus();
  return (
    <>
      {ed && (
        <div
          className="writerTools"
          onKeyDown={(e) => {
            if (e.key === "Escape") setPicker(null);
          }}
        >
          {tool("撤销", Undo2, () => c().undo().run())}
          {tool("重做", Redo2, () => c().redo().run())}
          <i />
          <Dropdown
            label="段落样式"
            options={[
              { label: "正文", value: 0 },
              { label: "标题一", value: 1 },
              { label: "标题二", value: 2 },
              { label: "标题三", value: 3 },
            ]}
            value={ed.getAttributes("heading").level ?? 0}
            onChange={(level) => (level ? c().setHeading({ level }).run() : c().setParagraph().run())}
          />
          <i />
          {tool("加粗", Bold, () => c().toggleBold().run(), ed.isActive("bold"))}
          {tool("斜体", Italic, () => c().toggleItalic().run(), ed.isActive("italic"))}
          {tool("下划线", Underline, () => c().toggleUnderline().run(), ed.isActive("underline"))}
          {tool("删除线", Strikethrough, () => c().toggleStrike().run(), ed.isActive("strike"))}
          <i />
          {tool(
            "文字颜色",
            Baseline,
            () => setPicker(picker === "color" ? null : "color"),
            !!ed.getAttributes("textStyle").color,
          )}
          {tool(
            "高亮",
            Highlighter,
            () => setPicker(picker === "highlight" ? null : "highlight"),
            ed.isActive("highlight"),
          )}
          <i />
          {tool("项目符号", List, () => c().toggleBulletList().run(), ed.isActive("bulletList"))}
          {tool(
            "编号列表",
            ListOrdered,
            () => c().toggleOrderedList().run(),
            ed.isActive("orderedList"),
          )}
          {tool("引用", Quote, () => c().toggleBlockquote().run(), ed.isActive("blockquote"))}
          <i />
          {tool("插入表格", Table2, () =>
            c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          )}
          {tool("清除格式", RemoveFormatting, () => c().unsetAllMarks().clearNodes().run())}
          {ed.isActive("table") && (
            <>
              <i />
              {tool("添加行", Plus, () => c().addRowAfter().run())}
              {tool("删除行", Minus, () => c().deleteRow().run())}
              <button onClick={() => c().addColumnAfter().run()}>加列</button>
              <button onClick={() => c().deleteColumn().run()}>删列</button>
              {tool("删除表格", Trash2, () => c().deleteTable().run())}
            </>
          )}
          {picker && (
            <div className="inkPick">
              {rainbow.map((i) => {
                const [color, bg, , label] = palette[i];
                return (
                  <button
                    key={i}
                    aria-label={label}
                    title={label}
                    style={{ background: picker === "color" ? color : bg }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (picker === "color") c().setColor(color).run();
                      else c().setHighlight({ color: bg }).run();
                      setPicker(null);
                    }}
                  />
                );
              })}
              <button
                onClick={() => {
                  if (picker === "color") c().unsetColor().run();
                  else c().unsetHighlight().run();
                  setPicker(null);
                }}
              >
                清除
              </button>
            </div>
          )}
        </div>
      )}
      <div className="paperScroll" onPointerDown={() => setPicker(null)}>
        <article className="prose">
          <Title doc={doc} book={book} next={() => ed?.commands.focus("start")} />
          <div ref={mount} />
        </article>
      </div>
    </>
  );
}
function Title({ doc, book, next }: { doc: Entry; book: Book; next?: () => void }) {
  return (
    <input
      className="docTitle"
      id="docTitle"
      aria-label="笔记标题"
      placeholder="无标题"
      value={doc.title}
      onChange={(e) => book.edit({ title: e.target.value })}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) next?.();
      }}
    />
  );
}
const md = new MarkdownIt({ html: false, linkify: false, breaks: true });
md.disable(["image"]);
md.validateLink = (url) => /^https?:\/\//i.test(url);
function Preview({ body, fail }: { body: string; fail: (s: string) => void }) {
  const html = useMemo(() => md.render(body), [body]);
  return (
    <div className="paperScroll">
      <article
        className="prose"
        onClick={(e) => {
          const a = (e.target as Element).closest("a");
          if (a) {
            e.preventDefault();
            void invoke("open_article_link", { url: a.href }).catch((err) => fail(String(err)));
          }
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
function Source({ doc, book, dark }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  useEffect(() => {
    const v = new EditorView({
      doc: doc.body,
      parent: node.current!,
      extensions: [
        basicSetup,
        markdown(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": "Markdown 源码" }),
        keymap.of([
          {
            key: "Mod-s",
            run: () => {
              void book.flush(true);
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) {
            const body = u.state.doc.toString();
            book.edit({ body, text: body });
          }
        }),
        EditorView.theme(
          {
            "&": { height: "100%" },
            ".cm-content": { padding: "20px 0", fontSize: "15px", lineHeight: "1.85" },
            ".cm-scroller": { overflow: "auto" },
            ".cm-gutters": { background: "transparent", border: "none", color: "var(--gray)" },
            ".cm-line": { padding: "0 14px" },
            ".cm-cursor": { borderLeftColor: "var(--brand)" },
          },
          { dark },
        ),
      ],
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
  }, [doc.id, dark]);
  const button = (Icon: typeof Bold, title: string, start: string, end = "") => (
    <button
      title={title}
      aria-label={title}
      onClick={() => {
        const v = view.current;
        if (!v) return;
        const { from, to } = v.state.selection.main;
        const t = v.state.sliceDoc(from, to) || "文字";
        const at = from + start.length;
        v.dispatch({
          changes: { from, to, insert: start + t + end },
          selection: { anchor: at, head: at + t.length },
        });
        v.focus();
      }}
    >
      <Icon size={17} />
    </button>
  );
  return (
    <div className="sourcePane">
      <div className="writerTools">
        {button(Heading1, "一级标题", "# ")}
        {button(Heading2, "二级标题", "## ")}
        <i />
        {button(Bold, "加粗", "**", "**")}
        {button(Italic, "斜体", "*", "*")}
        {button(Strikethrough, "删除线", "~~", "~~")}
        <i />
        {button(List, "项目符号", "- ")}
        {button(ListOrdered, "编号列表", "1. ")}
        {button(Quote, "引用", "> ")}
        {button(Link, "链接", "[", "](https://)")}
        {button(Code, "代码", String.fromCharCode(96), String.fromCharCode(96))}
        {button(Table2, "表格", "\n| 列一 | 列二 |\n| --- | --- |\n| ", " | 内容 |\n")}
      </div>
      <div className="codeMount" ref={node} />
    </div>
  );
}

export default function Writer(props: Props) {
  const { book, doc } = props;
  if (doc.kind === "rte") return <Rich {...props} />;
  if (doc.kind === "txt")
    return (
      <textarea
        className="plainDoc"
        aria-label="TXT 正文"
        value={doc.body}
        onChange={(e) => book.edit({ body: e.target.value, text: e.target.value })}
      />
    );
  return (
    <>
      {!doc.external && book.mode !== "preview" && (
        <Title
          book={book}
          doc={doc}
          next={() => document.querySelector<HTMLElement>(".cm-content")?.focus()}
        />
      )}
      <div className="mdPanes">
        {book.mode !== "preview" && <Source {...props} />}
        {book.mode !== "edit" && <Preview body={doc.body} fail={book.setError} />}
      </div>
    </>
  );
}
