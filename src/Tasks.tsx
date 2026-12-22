import { useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ArrowDownWideNarrow,
  Repeat2,
  Flag,
  Clock3,
  Plus,
} from "lucide-react";
import { CheckBox } from "./Editor";
import {
  colors,
  flagColors,
  palette,
  days,
  dayNum,
  keyFor,
  listOf,
  monday,
  order,
  planned,
  shift,
  timing,
  weekday,
  type Item,
  type List,
} from "./model";

type Props = {
  items: Item[];
  lists: List[];
  selected: Item | null;
  day: string;
  today: string;
  all: Item[];
  selectDay?: (d: string) => void;
  open: (i: Item) => void;
  toggle: (i: Item) => void;
  create: () => void;
  completed: boolean;
};

export default function Tasks({
  items,
  lists,
  selected,
  day,
  today,
  all,
  selectDay,
  open,
  toggle,
  create,
  completed,
}: Props) {
  const [priority, setPriority] = useState(false);
  const [closed, collapse] = useState<string[]>([]);
  function row(i: Item) {
    const l = listOf(lists, i);
    const time = timing(i, selectDay ? day : today);
    return (
      <div
        key={keyFor(i)}
        className={
          "row " +
          (i.done ? "done " : "") +
          (selected && keyFor(i) === keyFor(selected) ? "selected" : "")
        }
      >
        {i.event ? (
          <button title="日程详情" onClick={() => open(i)}>
            <CalendarDays size={19} color={palette[l.color][0]} />
          </button>
        ) : (
          <CheckBox done={!!i.done} toggle={() => toggle(i)} />
        )}
        <button className="grow rowContent" onClick={() => open(i)}>
          <span className="rowTitle truncate">{i.title}</span>
          <span className="meta">
            {time && (
              <>
                <Clock3 size={13} />
                <span>{time}</span>
                {i.repeat !== "none" && <Repeat2 size={14} />}
                <em />
              </>
            )}
            {i.due && i.date && (
              <>
                <span>{i.due} 截止</span>
                <em />
              </>
            )}
            <i className="point" style={colors(l.color)} />
            {l.name}
            {i.tags.length > 0 && (
              <>
                <em />
                <span className="truncate"># {i.tags.join("  # ")}</span>
              </>
            )}
          </span>
        </button>
        {!!i.priority && <Flag size={16} style={{ color: flagColors[i.priority] }} />}
      </div>
    );
  }
  function section(title: string, rows: Item[], done = false) {
    if (!rows.length && done && !completed) return null;
    const hidden = closed.includes(title);
    return (
      <section key={title}>
        <div className={"section " + (done ? "gray" : "")}>
          <button
            className="flex gap"
            onClick={() => collapse(hidden ? closed.filter((s) => s !== title) : [...closed, title])}
          >
            {hidden ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            <h3>{title}</h3>
            <small>{rows.length}</small>
          </button>
          <span className="grow" />
          {!done && (
            <button
              title={priority ? "按时间排序" : "按优先级排序"}
              aria-pressed={priority}
              onClick={() => setPriority(!priority)}
            >
              <ArrowDownWideNarrow />
            </button>
          )}
        </div>
        {!hidden && rows.map(row)}
      </section>
    );
  }
  const pending = items
    .filter((i) => !i.done)
    .sort(priority ? (a, b) => b.priority - a.priority || order(a, b) : order);
  const done = items.filter((i) => i.done).sort((a, b) => b.done! - a.done!);
  return (
    <div className="tasks">
      {selectDay && (
        <div className="weekBand flex">
          <button title="上周" onClick={() => selectDay(shift(day, -7))}>
            <ChevronLeft />
          </button>
          {days(monday(day), 7).map((d) => (
            <button key={d} className={"day " + (d === day ? "on" : "")} onClick={() => selectDay(d)}>
              周{weekday(d)}
              <b>{dayNum(d)}</b>
              <span className="dots">
                {[...new Set(all.filter((i) => planned(i, d)).map((i) => listOf(lists, i).color))].map(
                  (n) => (
                    <i key={n} style={colors(n)} />
                  ),
                )}
              </span>
            </button>
          ))}
          <button title="下周" onClick={() => selectDay(shift(day, 7))}>
            <ChevronRight />
          </button>
        </div>
      )}
      {!completed && (
        <>
          {section("待办事项", pending)}
          <button className="add flex" onClick={create}>
            <Plus />
            添加任务
          </button>
        </>
      )}
      {section("已完成", done, true)}
    </div>
  );
}
