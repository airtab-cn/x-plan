import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  X,
  CalendarDays,
  Clock3,
  Bell,
  MapPin,
  Repeat2,
  List as ListIcon,
  Inbox,
  Flag,
  Hash,
  Check,
  Pencil,
  Trash2,
  Plus,
  CalendarClock,
} from "lucide-react";
import {
  colors,
  flagColors,
  iso,
  hhmm,
  inbox,
  listOf,
  shift,
  timing,
  shortDate,
  type Item,
  type List,
} from "./model";
import { Dropdown } from "./Dropdown";

export const modifier = navigator.platform.includes("Mac") ? "⌘" : "Ctrl";
const repeats = { none: "不重复", daily: "每天", weekly: "每周", monthly: "每月", yearly: "每年" };
const priorities = ["无", "低", "中", "高"];
const priorityIcon = <Flag fill="currentColor" style={{ color: flagColors[3] }} />;
const alerts = [0, 5, 10, 15, 30, 60, 1440];
const alertText = (m: number | null) =>
  m === null ? "不提醒" : m === 0 ? "准时" : m === 1440 ? "提前 1 天" : "提前 " + m + " 分钟";

export function Modal({ close, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // showModal focuses the first control by default, even on destructive prompts.
    const active = document.activeElement;
    if (active instanceof HTMLElement && dialog.contains(active)) active.blur();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}
export function CheckBox({ done, toggle }: { done: boolean; toggle: () => void }) {
  return (
    <button
      type="button"
      title={done ? "恢复任务" : "标记完成"}
      aria-pressed={done}
      className={"check " + (done ? "checked" : "")}
      onClick={toggle}
    >
      {done && <Check size={14} />}
    </button>
  );
}
function field(icon: ReactNode, name: string, value: ReactNode) {
  return (
    <div className="line">
      {icon}
      <span className="label">{name}</span>
      {value}
    </div>
  );
}

type Context = { lists: List[]; item: Item; close: () => void };
export function Detail({
  lists,
  item: i,
  close,
  today,
  update,
  edit,
  remove,
}: { today: string; update: (updated: Item) => void; edit: () => void; remove: () => void } & Context) {
  const list = listOf(lists, i);
  const [step, setStep] = useState("");
  return (
    <section className="detail">
      <div className="section">
        {i.event ? (
          <span>日程</span>
        ) : (
          <>
            <CheckBox
              done={!!i.done}
              toggle={() => update({ ...i, done: i.done ? null : Date.now() })}
            />
            <span>{i.done ? "已完成" : "标记完成"}</span>
          </>
        )}
        <span className="grow" />
        <button title="编辑" onClick={edit}>
          <Pencil />
        </button>
        <button title="删除" onClick={remove}>
          <Trash2 />
        </button>
        <button title="关闭详情" onClick={close}>
          <X />
        </button>
      </div>
      <h2>{i.title}</h2>
      {field(<CalendarDays />, "时间", i.date ? timing(i, today) : "未安排")}
      {i.due && field(<CalendarClock />, "截止", shortDate(i.due))}
      {field(<Bell />, "提醒", alertText(i.reminder))}
      {field(<Repeat2 />, "重复", repeats[i.repeat])}
      {i.place && field(<MapPin />, "地点", i.place)}
      {!i.event && field(priorityIcon, "优先级", priorities[i.priority])}
      {field(
        <ListIcon />,
        "清单",
        <>
          <i className="point" style={colors(list.color)} />
          {list.name}
        </>,
      )}
      {i.tags.length > 0 &&
        field(
          <Hash />,
          "标签",
          <div className="tags">
            {i.tags.map((t) => (
              <span key={t} className="tag">
                # {t}
              </span>
            ))}
          </div>,
        )}
      <hr />
      <h3>备注</h3>
      <p>{i.notes || "暂无备注"}</p>
      {!i.event && (
        <>
          <hr />
          <div className="section">
            <h3>子任务</h3>
            <small>
              {i.steps.filter((s) => s.done).length} / {i.steps.length}
            </small>
          </div>
          {i.steps.map((s, index) => (
            <div key={index} className="line">
              <CheckBox
                done={s.done}
                toggle={() =>
                  update({
                    ...i,
                    steps: i.steps.map((entry, n) => (n === index ? { ...s, done: !s.done } : entry)),
                  })
                }
              />
              <span className={"grow " + (s.done ? "finished" : "")}>{s.title}</span>
              <button
                title="移除子任务"
                onClick={() => update({ ...i, steps: i.steps.filter((_, n) => index !== n) })}
              >
                <X size={15} />
              </button>
            </div>
          ))}
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              if (step.trim()) {
                update({ ...i, steps: [...i.steps, { title: step.trim(), done: false }] });
                setStep("");
              }
            }}
          >
            <button title="添加子任务">
              <Plus />
            </button>
            <input placeholder="添加子任务" value={step} onChange={(e) => setStep(e.target.value)} />
          </form>
        </>
      )}
    </section>
  );
}

export function Editor({
  item,
  lists,
  close,
  save,
  existing,
  series,
  today,
  saveError,
}: Context & {
  save: (i: Item) => void;
  existing: boolean;
  series: boolean;
  today: string;
  saveError: string;
}) {
  const [draft, set] = useState(item);
  const [tags, setTags] = useState(item.tags.join(" "));
  const [error, setError] = useState("");
  const patch = (values: Partial<Item>) => set((d) => ({ ...d, ...values }));
  const single = existing && item.repeat !== "none" && !series;
  const isTimed = !!draft.start;
  function changeDate(date: string) {
    if (!date) {
      patch({ date: null, end: null, start: null, finish: null, reminder: null, repeat: "none" });
      return;
    }
    const end = draft.end && draft.end !== draft.date && draft.end > date ? draft.end : date;
    patch({ date, end });
  }
  function submit() {
    if (!draft.title.trim()) {
      setError("请填写标题");
      return;
    }
    if (draft.event && !draft.date) {
      setError("请选择日程日期");
      return;
    }
    if (
      draft.date &&
      (!draft.end ||
        draft.end < draft.date ||
        (draft.end === draft.date && draft.start && draft.finish && draft.finish <= draft.start))
    ) {
      setError("结束时间应晚于开始时间，跨天请修改结束日期");
      return;
    }
    const cleanTags = [...new Set(tags.split(/[，,\s#]+/).filter(Boolean))];
    const now = new Date();
    save({
      ...draft,
      createdAt: existing ? draft.createdAt : iso(now) + "T" + now.toTimeString().slice(0, 8),
      title: draft.title.trim(),
      tags: cleanTags,
      skip: draft.repeat === "none" ? [] : draft.skip,
    });
  }
  return (
    <Modal close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.requestSubmit();
          }
        }}
      >
        <div className="flex">
          {existing ? (
            <h3>
              {series ? "编辑整个系列" : single ? "仅编辑本次" : draft.event ? "编辑日程" : "编辑任务"}
            </h3>
          ) : (
            <div className="tabs flex">
              {["任务", "日程"].map((t, n) => (
                <button
                  type="button"
                  key={t}
                  className={draft.event === !!n ? "chosen" : ""}
                  onClick={() => {
                    if (!n) patch({ event: false });
                    else
                      patch({
                        event: true,
                        due: null,
                        date: draft.date || today,
                        end: draft.end || today,
                        start: draft.start || "09:00:00",
                        finish: draft.finish || "10:00:00",
                      });
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          <span className="grow" />
          <button title="关闭" type="button" onClick={close}>
            <X />
          </button>
        </div>
        <input
          className="editorTitle"
          placeholder={draft.event ? "日程标题" : "任务标题"}
          required
          value={draft.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
        <textarea
          rows={2}
          placeholder="添加备注…"
          value={draft.notes}
          onChange={(e) => patch({ notes: e.target.value })}
        />
        <hr />
        {field(
          <CalendarDays />,
          "日期",
          <>
            <input
              type="date"
              aria-label="开始日期"
              value={draft.date || ""}
              min="0001-01-01"
              max="9999-12-31"
              onChange={(e) => changeDate(e.target.value)}
              required={draft.event}
            />
            {draft.date && (
              <>
                –
                <input
                  type="date"
                  aria-label="结束日期"
                  value={draft.end || ""}
                  min={draft.date}
                  max="9999-12-31"
                  required
                  onChange={(e) => patch({ end: e.target.value })}
                />
                <label className="flex">
                  {draft.event ? "全天" : "指定时间"}
                  <input
                    type="checkbox"
                    checked={draft.event ? !isTimed : isTimed}
                    onChange={() =>
                      patch(
                        isTimed
                          ? { start: null, finish: null }
                          : { start: "09:00:00", finish: "10:00:00" },
                      )
                    }
                  />
                </label>
              </>
            )}
          </>,
        )}
        {draft.start &&
          draft.finish &&
          field(
            <Clock3 />,
            "时间",
            <>
              <input
                type="time"
                aria-label="开始时间"
                required
                value={hhmm(draft.start)}
                onChange={(e) => {
                  const value = e.target.value;
                  if (!value) return;
                  const start = value + ":00";
                  const next = (Number(value.slice(0, 2)) + 1) % 24;
                  patch(
                    draft.date === draft.end && draft.finish && start >= draft.finish
                      ? {
                          start,
                          finish: String(next).padStart(2, "0") + start.slice(2),
                          end: next === 0 ? shift(draft.date!, 1) : draft.date,
                        }
                      : { start },
                  );
                }}
              />
              –
              <input
                type="time"
                aria-label="结束时间"
                required
                value={hhmm(draft.finish)}
                onChange={(e) => {
                  if (e.target.value) patch({ finish: e.target.value + ":00" });
                }}
              />
            </>,
          )}
        {!draft.event &&
          field(
            <CalendarClock />,
            "截止",
            <input
              type="date"
              aria-label="截止日期"
              max="9999-12-31"
              value={draft.due || ""}
              onChange={(e) => patch({ due: e.target.value || null })}
            />,
          )}
        {field(
          <MapPin />,
          "地点",
          <input
            placeholder="添加地点"
            value={draft.place}
            onChange={(e) => patch({ place: e.target.value })}
          />,
        )}
        {draft.date &&
          field(
            <Bell />,
            "提醒",
            <>
              <Dropdown
                label="提醒"
                value={draft.reminder}
                options={[null, ...alerts].map((value) => ({ value, label: alertText(value) }))}
                onChange={(reminder) => patch({ reminder })}
              />
              {!isTimed && <small>按 09:00 提醒</small>}
            </>,
          )}
        {draft.date &&
          !single &&
          !draft.done &&
          field(
            <Repeat2 />,
            "重复",
            <Dropdown
              label="重复"
              value={draft.repeat}
              options={(Object.keys(repeats) as Item["repeat"][]).map((value) => ({
                value,
                label: repeats[value],
              }))}
              onChange={(repeat) => patch({ repeat })}
            />,
          )}
        {field(
          <ListIcon />,
          "清单",
          <Dropdown
            label="清单"
            value={draft.list}
            options={[inbox, ...lists].map((l) => ({
              value: l.id,
              label: l.name,
              icon: l.id ? <i className="point" style={colors(l.color)} /> : <Inbox size={16} />,
            }))}
            onChange={(list) => patch({ list })}
          />,
        )}
        {!draft.event &&
          field(
            priorityIcon,
            "优先级",
            <Dropdown
              label="优先级"
              value={draft.priority}
              options={priorities.map((label, value) => ({
                value,
                label,
                icon:
                  value > 0 ? (
                    <Flag size={14} fill={flagColors[value]} color={flagColors[value]} />
                  ) : null,
              }))}
              onChange={(priority) => patch({ priority })}
            />,
          )}
        {field(
          <Hash />,
          "标签",
          <input placeholder="用空格分隔标签" value={tags} onChange={(e) => setTags(e.target.value)} />,
        )}
        {saveError && <p className="error">{saveError}</p>}
        <hr />
        <div className="flex gap">
          {error && <small className="error">{error}</small>}
          <span className="grow" />
          <button type="button" className="control" onClick={close}>
            取消
          </button>
          <button className="control primary">
            {existing ? "保存" : draft.event ? "创建日程" : "创建任务"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
