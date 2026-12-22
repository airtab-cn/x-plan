import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Repeat2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Solar } from "lunar-typescript";
import { Modal } from "./Editor";
import {
  calendarDays,
  calendarTime,
  calendarDate,
  clock,
  colors,
  dateOf,
  dayNum,
  days,
  hhmm,
  iso,
  keyFor,
  listOf,
  minutes,
  monday,
  monthTitle,
  moveMonth,
  onCalendarDate,
  shift,
  shortDate,
  timing,
  weekday,
  weekdays,
  type Item,
  type List,
} from "./model";

function festival(day: string) {
  // The lunar library skips the Gregorian reform gap, while our date grid includes it.
  if (day >= "1582-10-05" && day <= "1582-10-14") return "";
  const [year, month, date] = day.split("-").map(Number);
  const solar = Solar.fromYmd(year, month, date);
  const lunar = solar.getLunar();
  const names = solar.getFestivals().filter((name) => !name.endsWith("日"));
  names.push(...lunar.getFestivals());
  const term = lunar.getJieQi();
  if (term === "清明") names.push("清明节");
  if (term === "冬至") names.push(term);
  return names.join(" · ").replace("元旦节", "元旦");
}

export function FestivalTag({ day }: { day: string }) {
  const name = festival(day);
  return name ? (
    <span className="festivalTag" title={name}>
      {name}
    </span>
  ) : null;
}

export function Arrows({ move }: { move: (by: number) => void }) {
  return (
    <>
      <button title="上一页" onClick={() => move(-1)}>
        <ChevronLeft size={17} />
      </button>
      <button title="下一页" onClick={() => move(1)}>
        <ChevronRight size={17} />
      </button>
    </>
  );
}

export function MiniCalendar({
  date,
  select,
  today,
}: {
  date: string;
  select: (day: string) => void;
  today: string;
}) {
  return (
    <div className="mini">
      <div className="flex">
        {monthTitle(date)}
        <span className="grow" />
        <Arrows move={(n) => select(moveMonth(date, n))} />
      </div>
      <div className="minigrid">
        {[...weekdays].map((w) => (
          <span key={w} className="gray">
            {w}
          </span>
        ))}
        {calendarDays(date).map((d) => (
          <button
            key={d}
            title={d}
            className={
              d === date
                ? "now"
                : d === today
                  ? "accent"
                  : d.slice(0, 7) !== date.slice(0, 7)
                    ? "muted"
                    : ""
            }
            onClick={() => select(d)}
          >
            {dayNum(d)}
          </button>
        ))}
      </div>
    </div>
  );
}

export type CalendarProps = {
  date: string;
  now: Date;
  lists: List[];
  items: Item[];
  open: (i: Item) => void;
  create: (d: string, h?: number) => void;
  select: (d: string) => void;
};
export type Mode = "日" | "周" | "月" | "列表";

function calendarLabel(i: Item, day: string) {
  return !i.start && calendarTime(i) ? hhmm(calendarTime(i)!) + " 创建" : timing(i, day);
}

function segment(item: Item, day: string) {
  const from = !item.start || item.date === day ? minutes(calendarTime(item)!) : 0;
  const to = !item.finish ? Math.min(from + 30, 1440) : item.end === day ? minutes(item.finish) : 1440;
  return { item, from, to, column: 0, width: 1, group: [] as Item[] };
}

// Assign independent lanes to intersecting intervals, including short events with a minimum display height.
function layout(items: Item[], day: string, limit: number) {
  const slots = items
    .filter((i) => calendarTime(i) && onCalendarDate(i, day))
    .map((i) => segment(i, day))
    .sort((a, b) => a.from - b.from);
  let lanes: number[] = [];
  const groups: (typeof slots)[] = [];
  for (const slot of slots) {
    if (lanes.every((end) => end <= slot.from)) {
      lanes = [];
      groups.push([]);
    }
    const free = lanes.findIndex((end) => end <= slot.from);
    slot.column = free < 0 ? lanes.length : free;
    lanes[slot.column] = Math.max(slot.from + 25, slot.to);
    groups[groups.length - 1].push(slot);
  }
  return groups.flatMap((group) => {
    const width = Math.max(...group.map((s) => s.column)) + 1;
    if (width <= limit) return group.map((s) => ({ ...s, width }));
    const to = Math.max(...group.map((s) => s.to));
    return [{ ...group[0], to, group: group.map((s) => s.item) }];
  });
}

export function Timeline({
  items,
  lists,
  now,
  open,
  create,
  dates,
}: { dates: string[] } & Pick<CalendarProps, "items" | "lists" | "now" | "open" | "create">) {
  const ref = useRef<HTMLDivElement>(null);
  const [overlap, setOverlap] = useState<Item[]>([]);
  const hour = 59;
  const current = dates.indexOf(iso(now));
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const first = dates[0];
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = hour * 8 - 16;
  }, [first]);
  return (
    <div className="scrollGrid" ref={ref}>
      {overlap.length > 0 && (
        <Modal close={() => setOverlap([])}>
          <div className="dialogHead flex">
            <h2 className="grow">重叠日程</h2>
            <button title="关闭" onClick={() => setOverlap([])}>
              <X />
            </button>
          </div>
          {overlap.map((i) => (
            <button
              key={keyFor(i)}
              className="option gap"
              onClick={() => {
                setOverlap([]);
                open(i);
              }}
            >
              <i className="point" style={colors(listOf(lists, i).color)} />
              <span className="grow truncate">{i.title}</span>
              <small>{calendarLabel(i, iso(now))}</small>
            </button>
          ))}
        </Modal>
      )}
      <div className="grid" style={{ "--hour": hour + "px", height: hour * 24 + 1 } as CSSProperties}>
        <div className="rail">
          {Array.from({ length: 25 }, (_, h) => (
            <span
              key={h}
              className="axis"
              style={{
                top: h * hour,
                visibility: current >= 0 && Math.abs(nowMinutes - h * 60) < 18 ? "hidden" : "visible",
              }}
            >
              {clock(60 * h)}
            </span>
          ))}
          {current >= 0 && (
            <span className="current" style={{ top: (nowMinutes * hour) / 60 }}>
              {clock(nowMinutes)}
            </span>
          )}
        </div>
        {dates.map((d, index) => (
          <div
            key={d}
            className={"timeCol " + (dates.length > 1 && index >= 5 ? "weekend" : "")}
            onDoubleClick={(e) => {
              if (e.target === e.currentTarget)
                create(d, Math.min(23, Math.floor(e.nativeEvent.offsetY / hour)));
            }}
          >
            {layout(items, d, dates.length > 1 ? 2 : 4).map(
              ({ item: i, from, to, column, width, group }) => {
                const height = Math.max(21, ((to - from) * hour) / 60 - 4);
                return (
                  <button
                    className={"block " + (i.done ? "finished" : "")}
                    key={keyFor(i)}
                    title={
                      group.length
                        ? group.map((entry) => entry.title).join("、")
                        : i.title + " " + calendarLabel(i, d)
                    }
                    onClick={() => (group.length ? setOverlap(group) : open(i))}
                    style={{
                      ...colors(listOf(lists, i).color),
                      top: Math.min(24 * hour - height, (from * hour) / 60 + 2),
                      height,
                      left: "calc(" + (column * 100) / width + "% + 3px)",
                      width: "calc(" + 100 / width + "% - 6px)",
                      paddingTop: height < 40 ? 1 : 7,
                    }}
                  >
                    <span className="eventTitle">
                      <span className="truncate">
                        {group.length
                          ? group.length + " 项日程"
                          : (i.start ? "" : clock(from) + " ") + i.title}
                      </span>
                      {!group.length && i.repeat !== "none" && <Repeat2 size={13} />}
                    </span>
                    {height > 47 && i.start && (
                      <small className="truncate">
                        {clock(from)} – {clock(to)}
                      </small>
                    )}
                  </button>
                );
              },
            )}
            {current === index && <div className="live" style={{ top: (nowMinutes * hour) / 60 }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Calendar({
  mode,
  date,
  items,
  lists,
  now,
  open,
  create,
  select,
}: { mode: Mode } & CalendarProps) {
  const today = iso(now);
  const visible = items.filter(calendarDate);
  const forDay = (day: string) =>
    visible
      .filter((i) => onCalendarDate(i, day))
      .sort(
        (a, b) =>
          (calendarTime(a) ?? "").localeCompare(calendarTime(b) ?? "") || b.priority - a.priority,
      );
  const chip = (i: Item) => (
    <button
      key={keyFor(i)}
      title={i.title + " " + calendarLabel(i, date)}
      className={"chip " + (i.done ? "finished" : "")}
      style={colors(listOf(lists, i).color)}
      onClick={(e) => {
        e.stopPropagation();
        open(i);
      }}
    >
      <i />
      {calendarTime(i) && <time>{hhmm(calendarTime(i)!)}</time>}
      <span className="truncate">{i.title}</span>
    </button>
  );
  if (mode === "月")
    return (
      <div className="months">
        {[...weekdays].map((w) => (
          <div key={w} className="weekday">
            星期{w}
          </div>
        ))}
        {calendarDays(date).map((d, index) => {
          const events = forDay(d);
          return (
            <div
              key={d}
              className={"cell " + (index % 7 >= 5 ? "weekend " : "") + (today === d ? "today" : "")}
              onDoubleClick={(e) => {
                if (e.target === e.currentTarget) create(d);
              }}
            >
              <div className="celltime">
                <button
                  className={
                    "num " + (today === d ? "now" : d.slice(0, 7) !== date.slice(0, 7) ? "muted" : "")
                  }
                  onClick={() => select(d)}
                >
                  {dayNum(d)}
                </button>
                <FestivalTag day={d} />
                <button className="newDay" title={"新建 " + d} onClick={() => create(d)}>
                  ＋
                </button>
              </div>
              {events.slice(0, 3).map(chip)}
              {events.length > 3 && (
                <button className="extra" onClick={() => select(d)}>
                  +{events.length - 3} 项
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  if (mode === "列表") {
    const month = days(moveMonth(date, 0), dateOf(shift(moveMonth(date, 1), -1)).getDate()).filter(
      (d) => forDay(d).length > 0 || festival(d),
    );
    return (
      <div className="agenda">
        {month.length ? (
          month.map((d) => (
            <section key={d}>
              <button className="agendaDate flex" onClick={() => select(d)}>
                {shortDate(d)}　周{weekday(d)}
                <FestivalTag day={d} />
              </button>
              {forDay(d).map(chip)}
            </section>
          ))
        ) : (
          <p className="empty">本月暂无日程</p>
        )}
      </div>
    );
  }
  const dates = mode === "日" ? [date] : days(monday(date), 7);
  return (
    <div className="cal" style={{ "--columns": dates.length } as CSSProperties}>
      <div className="days">
        <div />
        {dates.map((d) => (
          <button key={d} className={"dhead " + (today === d ? "accent" : "")} onClick={() => select(d)}>
            周{weekday(d)}
            <b className={today === d ? "now" : ""}>{dayNum(d)}</b>
            <FestivalTag day={d} />
          </button>
        ))}
      </div>
      <div className="days allday">
        <div className="gray">全天</div>
        {dates.map((d) => (
          <div key={d} onDoubleClick={() => create(d)}>
            {forDay(d)
              .filter((i) => !calendarTime(i))
              .map(chip)}
          </div>
        ))}
      </div>
      <Timeline {...{ items: visible, lists, dates, open, now, create }} />
    </div>
  );
}
