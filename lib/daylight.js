export const MOOD_OPTIONS = [
  { id: "good", label: "好", hint: "状态良好", score: 3 },
  { id: "medium", label: "中", hint: "默认状态", score: 2 },
  { id: "bad", label: "差", hint: "需要记录原因", score: 1 },
];

export const BAD_MOOD_TAGS = ["发脾气", "不舒服", "睡眠差", "压力大", "例假", "累", "其他"];

const moodMap = Object.fromEntries(MOOD_OPTIONS.map((item) => [item.id, item]));

export function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDisplayDate(date) {
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

export function withMoodMeta(entry = {}) {
  const mood = moodMap[entry.mood] || moodMap.medium;

  return {
    mood: mood.id,
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    note: typeof entry.note === "string" ? entry.note : "",
    updatedAt: entry.updatedAt || null,
    label: mood.label,
    hint: mood.hint,
    score: mood.score,
  };
}

export function createDefaultEntry() {
  return withMoodMeta({
    mood: "medium",
    tags: [],
    note: "",
  });
}

export function createMonthGrid(today, entries) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const leading = firstDay.getDay();
  const grid = [];

  for (let index = 0; index < leading; index += 1) {
    grid.push({ dateKey: null });
  }

  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    const date = new Date(year, month, day);
    const key = formatDateKey(date);
    grid.push({
      dateKey: key,
      day,
      entry: entries[key] ? withMoodMeta(entries[key]) : null,
    });
  }

  return grid;
}

export function getRecentEntries(today, entries, days) {
  const result = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    const key = formatDateKey(date);
    const entry = entries[key] ? withMoodMeta(entries[key]) : null;

    result.push({
      key,
      score: entry ? entry.score : 0,
      label: entry ? entry.label : "未记录",
      shortLabel: key.slice(5).replace("-", "/"),
      hasEntry: Boolean(entry),
    });
  }

  return result;
}

export function getReviewTags(entries) {
  const counter = {};

  Object.values(entries).forEach((entry) => {
    const normalized = withMoodMeta(entry);
    if (normalized.mood !== "bad") return;

    normalized.tags.forEach((tag) => {
      counter[tag] = (counter[tag] || 0) + 1;
    });
  });

  return Object.entries(counter)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tag, count]) => ({ tag, count }));
}

export function getOverviewStats(entries) {
  const stats = {
    total: 0,
    good: 0,
    medium: 0,
    bad: 0,
  };

  Object.values(entries).forEach((entry) => {
    const normalized = withMoodMeta(entry);
    stats.total += 1;
    stats[normalized.mood] += 1;
  });

  return stats;
}

export function serializeEntries(entries) {
  return Object.fromEntries(
    Object.entries(entries).map(([dateKey, entry]) => {
      const normalized = withMoodMeta(entry);
      return [
        dateKey,
        {
          mood: normalized.mood,
          note: normalized.note,
          tags: normalized.mood === "bad" ? normalized.tags : [],
          updatedAt: normalized.updatedAt || null,
        },
      ];
    }),
  );
}

export function normalizeImportedEntries(input) {
  const source =
    input && typeof input === "object" && !Array.isArray(input) && input.entries
      ? input.entries
      : input;

  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error("备份文件格式不对。");
  }

  const result = {};

  Object.entries(source).forEach(([dateKey, entry]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    if (!entry || typeof entry !== "object") return;

    const normalized = withMoodMeta({
      mood: typeof entry.mood === "string" ? entry.mood : "medium",
      note: typeof entry.note === "string" ? entry.note : "",
      tags: Array.isArray(entry.tags) ? entry.tags.filter((tag) => typeof tag === "string") : [],
      updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : new Date().toISOString(),
    });

    result[dateKey] = normalized.mood === "bad" ? normalized : { ...normalized, tags: [] };
  });

  return result;
}
