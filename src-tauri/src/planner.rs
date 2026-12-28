use chrono::{Datelike, Days, Local, Months, NaiveDate, NaiveDateTime, NaiveTime, TimeZone};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Serialize, Deserialize, Clone)]
pub struct List {
    id: String,
    name: String,
    color: u8,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Repeat {
    None,
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Serialize, Deserialize, Clone)]
struct Step {
    title: String,
    done: bool,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Item {
    pub id: String,
    #[serde(rename = "createdAt")]
    created_at: Option<NaiveDateTime>,
    pub title: String,
    event: bool,
    list: String,
    date: Option<NaiveDate>,
    end: Option<NaiveDate>,
    start: Option<NaiveTime>,
    finish: Option<NaiveTime>,
    due: Option<NaiveDate>,
    reminder: Option<u32>,
    repeat: Repeat,
    skip: Vec<NaiveDate>,
    priority: u8,
    tags: Vec<String>,
    notes: String,
    place: String,
    steps: Vec<Step>,
    done: Option<i64>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Note {
    id: String,
    title: String,
    body: String,
    tags: Vec<String>,
    color: u8,
    pinned: bool,
    updated_at: u64,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
enum NoteStyle {
    Color,
    #[default]
    Paper,
}

#[derive(Serialize, Deserialize)]
struct Appearance {
    #[serde(default, rename = "noteStyle")]
    note_style: NoteStyle,
    theme: u8,
    dark: bool,
    wallpaper: Option<String>,
    transparency: u8,
    #[serde(default, rename = "windowTransparency")]
    window_transparency: u8,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            note_style: NoteStyle::default(),
            theme: 0,
            dark: false,
            wallpaper: None,
            transparency: 80,
            window_transparency: 0,
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Writing {
    pub format: Format,
    pub mode: DisplayMode,
}
#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Format {
    #[default]
    Rte,
    Md,
}
#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum DisplayMode {
    Edit,
    Split,
    #[default]
    Preview,
}
impl Default for Writing {
    fn default() -> Self {
        Self {
            format: Format::Rte,
            mode: DisplayMode::Preview,
        }
    }
}
#[derive(Serialize, Deserialize)]
pub struct Planner {
    #[serde(default)]
    pub writing: Writing,
    version: u8,
    #[serde(default)]
    appearance: Appearance,
    lists: Vec<List>,
    items: Vec<Item>,
    #[serde(default)]
    notes: Vec<Note>,
    pub notifications: bool,
    pub background: bool,
}

impl Default for Planner {
    fn default() -> Self {
        let lists = ["工作", "个人", "学习", "运动"]
            .into_iter()
            .enumerate()
            .map(|(i, name)| List {
                id: format!("list-{i}"),
                name: name.into(),
                color: i as u8,
            })
            .collect();
        Self {
            version: 1,
            writing: Writing::default(),
            appearance: Appearance::default(),
            lists,
            items: vec![],
            notes: vec![],
            notifications: true,
            background: true,
        }
    }
}

impl Item {
    fn validate(&self) -> bool {
        if self.title.trim().is_empty()
            || self.id.is_empty()
            || self.priority > 3
            || self.reminder.is_some_and(|m| m > 1440)
        {
            return false;
        }
        if self.event && (self.date.is_none() || self.done.is_some() || self.due.is_some()) {
            return false;
        }
        let Some(date) = self.date else {
            return self.repeat == Repeat::None
                && self.start.is_none()
                && self.end.is_none()
                && self.finish.is_none()
                && self.reminder.is_none();
        };
        let Some(end) = self.end else { return false };
        if end < date || self.start.is_some() != self.finish.is_some() {
            return false;
        }
        if date == end && self.start.is_some() && self.finish <= self.start {
            return false;
        }
        self.repeat == Repeat::None || self.done.is_none()
    }

    // Anchor each month to the original date so January 31 recovers March 31 after February.
    fn instances(&self, from: NaiveDate, until: NaiveDate, mut visit: impl FnMut(Item) -> bool) {
        let Some(anchor) = self.date else { return };
        let span = self.end.unwrap_or(anchor).signed_duration_since(anchor);
        let first = from
            .checked_sub_signed(span)
            .unwrap_or(NaiveDate::MIN)
            .max(anchor);
        if first > until {
            return;
        }
        let days = (first - anchor).num_days() as u64;
        let months = ((first.year() - anchor.year()) * 12 + first.month() as i32
            - anchor.month() as i32) as u32;
        let mut index = match self.repeat {
            Repeat::Daily => days as u32,
            Repeat::Weekly => (days / 7) as u32,
            Repeat::Monthly => months,
            Repeat::Yearly => months / 12,
            Repeat::None => 0,
        };
        let skipped: HashSet<_> = self.skip.iter().copied().collect();
        loop {
            let next = match self.repeat {
                Repeat::Daily => anchor.checked_add_days(Days::new(index as u64)),
                Repeat::Weekly => anchor.checked_add_days(Days::new(7 * index as u64)),
                Repeat::Monthly => anchor.checked_add_months(Months::new(index)),
                Repeat::Yearly => anchor.checked_add_months(Months::new(12 * index)),
                Repeat::None => Some(anchor),
            };
            let Some(day) = next else { break };
            if day > until {
                break;
            }
            if day >= first && !skipped.contains(&day) {
                let mut item = self.clone();
                item.date = Some(day);
                item.end = day.checked_add_signed(span);
                item.due = self
                    .due
                    .and_then(|due| due.checked_add_signed(day - anchor));
                if !visit(item) {
                    break;
                }
            }
            if self.repeat == Repeat::None {
                break;
            }
            index += 1;
        }
    }

    fn alert_at(&self) -> Option<i64> {
        let minutes = self.reminder?;
        let time = self.start.unwrap_or(NaiveTime::from_hms_opt(9, 0, 0)?);
        let local = self.date?.and_time(time);
        Some(Local.from_local_datetime(&local).earliest()?.timestamp() - 60 * minutes as i64)
    }
}

impl Planner {
    pub fn validate(&self) -> Result<(), String> {
        if self.appearance.theme >= 7
            || self.appearance.transparency > 100
            || self.appearance.window_transparency > 100
        {
            return Err("主题色或背景透明度无效".into());
        }
        if let Some(image) = &self.appearance.wallpaper {
            if !image.starts_with("data:image/png;base64,")
                && !image.starts_with("data:image/jpeg;base64,")
                && !image.starts_with("data:image/webp;base64,")
            {
                return Err("背景图片格式无效".into());
            }
        }
        let mut note_ids = HashSet::new();
        for note in &self.notes {
            if note.id.trim().is_empty()
                || !note_ids.insert(&note.id)
                || note.title.trim().is_empty()
                || note.color >= 7
                || note.updated_at > 8_640_000_000_000_000
            {
                return Err("便利贴信息无效，请检查标题、颜色或编辑时间".into());
            }
        }
        let mut lists = HashSet::new();
        let mut ids = HashSet::new();
        if self.version != 1
            || self.lists.iter().any(|l| {
                l.name.trim().is_empty() || l.color >= 7 || l.id.is_empty() || !lists.insert(&l.id)
            })
        {
            return Err("清单或备份版本无效".into());
        }
        for item in &self.items {
            if !item.validate()
                || (!item.list.is_empty() && !lists.contains(&item.list))
                || !ids.insert(&item.id)
            {
                return Err(format!("请检查「{}」的日期、时间或所属清单", item.title));
            }
        }
        Ok(())
    }

    pub fn view(&self, from: NaiveDate, until: NaiveDate) -> Vec<Item> {
        let mut result = vec![];
        for item in &self.items {
            if item.repeat == Repeat::None {
                result.push(item.clone());
            } else {
                item.instances(from, until, |i| {
                    result.push(i);
                    true
                });
                // A list also needs the next occurrence when a series falls outside the calendar.
                if let Some(next) = until.succ_opt() {
                    item.instances(next, NaiveDate::MAX, |i| {
                        if i.date <= Some(until) {
                            return true;
                        }
                        result.push(i);
                        false
                    });
                }
            }
        }
        result
    }

    pub fn pending(&self, now: i64) -> Vec<(String, String)> {
        let mut result = vec![];
        let today = Local.timestamp_opt(now, 0).unwrap().date_naive();
        for item in self
            .items
            .iter()
            .filter(|i| i.reminder.is_some() && i.done.is_none())
        {
            item.instances(today - Days::new(1), today + Days::new(1), |occurrence| {
                if let Some(at) = occurrence.alert_at() {
                    if (now - 3600..=now).contains(&at) {
                        result.push((format!("{}:{at}", item.id), item.title.clone()));
                    }
                }
                true
            });
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> Planner {
        serde_json::from_value(serde_json::json!({
            "version":1,"lists":[],"notifications":true,"background":true,
            "items":[{"id":"a","event":false,"title":"月报","list":"","date":"2026-01-31","end":"2026-02-01","start":"23:00:00","finish":"00:30:00","due":"2026-02-02","reminder":15,"repeat":"monthly","skip":["2026-04-30"],"priority":0,"tags":[],"notes":"","place":"","steps":[]}]
        })).unwrap()
    }
    #[test]
    fn recurring_across_months_and_skips() {
        let p = fixture();
        p.validate().unwrap();
        let view = p.view("2026-03-01".parse().unwrap(), "2026-04-30".parse().unwrap());
        assert_eq!(view.len(), 3);
        assert_eq!(view[2].date.unwrap().to_string(), "2026-05-31");
        assert_eq!(view[0].date.unwrap().to_string(), "2026-02-28");
        assert_eq!(view[1].date.unwrap().to_string(), "2026-03-31");
        assert_eq!(view[1].due.unwrap().to_string(), "2026-04-02");
    }
    #[test]
    fn alert_window_and_time_order() {
        let mut p = fixture();
        let at = p.items[0].alert_at().unwrap();
        assert!(p.pending(at - 1).is_empty());
        assert_eq!(p.pending(at + 600).len(), 1);
        assert!(p.pending(at + 3601).is_empty());
        p.items[0].end = p.items[0].date;
        assert!(p.validate().is_err());
    }
}
