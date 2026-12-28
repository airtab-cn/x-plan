import type { CSSProperties } from "react";

export interface List {
  id: string;
  name: string;
  color: number;
}
export interface Item {
  createdAt: string | null;
  id: string;
  title: string;
  event: boolean;
  list: string;
  date: string | null;
  end: string | null;
  start: string | null;
  finish: string | null;
  due: string | null;
  reminder: number | null;
  repeat: "none" | "daily" | "weekly" | "monthly" | "yearly";
  skip: string[];
  priority: number;
  tags: string[];
  notes: string;
  place: string;
  steps: { title: string; done: boolean }[];
  done: number | null;
}
export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  color: number;
  pinned: boolean;
  updatedAt: number;
}
export interface Appearance {
  noteStyle: "color" | "paper";
  theme: number;
  dark: boolean;
  wallpaper: string | null;
  transparency: number;
  windowTransparency: number;
}
export interface Planner {
  writing: import("./useNotebook").Writing;
  appearance: Appearance;
  version: number;
  lists: List[];
  items: Item[];
  notes: Note[];
  notifications: boolean;
  background: boolean;
}
export interface Snapshot {
  appVersion: string;
  planner: Planner;
  rows: Item[];
  revision: number;
  shortcut: boolean;
}
// Keep the first four IDs stable for existing lists and backups.
export const palette = [
  ["#1E90FF", "#91cdff", "#073865", "蓝"],
  ["#00D65B", "#7eebbb", "#07482d", "绿"],
  ["#8B28FF", "#c6a6ff", "#36136c", "紫"],
  ["#FF7100", "#ffbb78", "#642a05", "橙"],
  ["#FF173B", "#ff9cae", "#6a1021", "赤"],
  ["#FFD400", "#ffe575", "#584000", "黄"],
  ["#00D2E8", "#74edf2", "#064953", "青"],
];
export const rainbow = [4, 3, 5, 1, 6, 0, 2];
export const flagColors = ["", palette[0][0], palette[3][0], palette[4][0]];
export const inbox: List = { id: "", name: "随手记", color: 0 };
export const listOf = (lists: List[], item: Item) => lists.find((l) => l.id === item.list) ?? inbox;
export function colors(index: number) {
  const [c, bg, fg] = palette[index];
  return { "--c": c, "--bg": bg, "--fg": fg } as CSSProperties;
}
export const weekdays = "一二三四五六日";
export const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
export const dateOf = (day: string) => new Date(day + "T12:00:00");
export const dayNum = (day: string) => Number(day.slice(-2));
export const monthTitle = (day: string) => day.slice(0, 4) + " 年 " + Number(day.slice(5, 7)) + " 月";
export const shortDate = (day: string) => Number(day.slice(5, 7)) + " 月 " + dayNum(day) + " 日";
export const weekday = (day: string) => weekdays[(dateOf(day).getDay() + 6) % 7];
export function shift(day: string, count: number) {
  const d = dateOf(day);
  d.setDate(d.getDate() + count);
  return iso(d);
}
export function moveMonth(day: string, count: number) {
  const d = dateOf(day);
  d.setMonth(d.getMonth() + count, 1);
  return iso(d);
}
export const days = (first: string, length: number) => Array.from({ length }, (_, i) => shift(first, i));
export const monday = (day: string) => shift(day, -((dateOf(day).getDay() + 6) % 7));
export function calendarDays(day: string) {
  const first = monday(moveMonth(day, 0));
  const next = moveMonth(day, 1);
  return days(first, shift(first, 35) < next ? 42 : 35);
}
export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const hhmm = (time: string) => time.slice(0, 5);
export const clock = (mins: number) => pad(Math.floor(mins / 60)) + ":" + pad(mins % 60);
export const keyFor = (i: Item) => i.id + "@" + i.date;
export const onDate = (i: Item, d: string) =>
  Boolean(
    i.date &&
      i.date <= d &&
      i.end &&
      i.end >= d &&
      !(i.end === d && i.date < d && i.finish === "00:00:00"),
  );
export const planned = (i: Item, d: string) => onDate(i, d) || i.due === d;
// Creation time is a display fallback only. Never write it into scheduled times or reminders.
export const calendarTime = (i: Item) => i.start ?? (!i.event ? i.createdAt?.slice(11, 19) : undefined);
export const calendarDate = (i: Item) => i.date ?? (!i.event ? i.createdAt?.slice(0, 10) : undefined);
export const onCalendarDate = (i: Item, day: string) =>
  i.date ? onDate(i, day) : calendarDate(i) === day;
export const order = (a: Item, b: Item) =>
  (a.date ?? a.due ?? "9999").localeCompare(b.date ?? b.due ?? "9999") ||
  (calendarTime(a) ?? "24").localeCompare(calendarTime(b) ?? "24") ||
  b.priority - a.priority;
export function timing(i: Item, day: string) {
  if (!i.date) return i.due ? (i.due === day ? "今天" : shortDate(i.due)) + "截止" : "";
  const when = i.date === day ? "" : shortDate(i.date) + " ";
  const until = i.end && i.end !== i.date ? shortDate(i.end) + " " : "";
  if (!i.start || !i.finish) {
    const time = calendarTime(i);
    return when + (until ? "至 " + until : "") + (time ? hhmm(time) + " 创建" : "全天");
  }
  return when + hhmm(i.start) + " – " + until + hhmm(i.finish);
}
export function blank(list: string, date: string | null, event = false, hour?: number): Item {
  return {
    id: crypto.randomUUID(),
    createdAt: null,
    title: "",
    event,
    list,
    date,
    end: hour === 23 && date ? shift(date, 1) : date,
    start: hour == null ? null : clock(hour * 60) + ":00",
    finish: hour == null ? null : clock(((hour + 1) % 24) * 60) + ":00",
    due: null,
    reminder: null,
    repeat: "none",
    skip: [],
    priority: 0,
    tags: [],
    notes: "",
    place: "",
    steps: [],
    done: null,
  };
}
// A changed occurrence is detached from its series. Keep the original date excluded even if moved.
export function replace(items: Item[], original: Item, updated: Item | null, series = false): Item[] {
  const source = items.find((i) => i.id === original.id);
  if (!source) return updated ? [...items, updated] : items;
  if (!series && source.repeat !== "none" && original.date) {
    const rest = items.map((i) => (i === source ? { ...i, skip: [...i.skip, original.date!] } : i));
    if (updated) rest.push({ ...updated, id: crypto.randomUUID(), repeat: "none", skip: [] });
    return rest;
  }
  if (!updated) return items.filter((i) => i !== source);
  return items.map((i) => (i === source ? updated : i));
}
