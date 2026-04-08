"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import {
  BAD_MOOD_TAGS,
  MOOD_OPTIONS,
  createDefaultEntry,
  createMonthGrid,
  formatDateKey,
  formatDisplayDate,
  getOverviewStats,
  getRecentEntries,
  getReviewTags,
  normalizeImportedEntries,
  serializeEntries,
  withMoodMeta,
} from "../lib/daylight";
import {
  deleteEntryFromDb,
  getAllEntriesFromDb,
  replaceEntriesInDb,
  saveEntryToDb,
} from "../lib/indexed-db";

const BACKUP_VERSION = 2;

function MoodMark({ mood, className }) {
  const paths = {
    good: "M4 20 L12 12 L22 12",
    medium: "M4 16 L22 16",
    bad: "M4 12 L12 20 L22 20",
  };

  return (
    <span className={className} aria-hidden="true">
      <svg viewBox="0 0 26 26" focusable="false">
        <path d={paths[mood] || paths.medium} />
      </svg>
    </span>
  );
}

export function DailyLogApp() {
  const importInputRef = useRef(null);
  const [today, setToday] = useState(null);
  const [activeView, setActiveView] = useState("record");
  const [entries, setEntries] = useState({});
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedMood, setSelectedMood] = useState("medium");
  const [selectedTags, setSelectedTags] = useState([]);
  const [note, setNote] = useState("");
  const [saveMessage, setSaveMessage] = useState("默认心情是“中”，有需要再改。");
  const [storageMessage, setStorageMessage] = useState("");
  const [saveLoading, setSaveLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [installMessage, setInstallMessage] = useState("如需像应用一样打开，可在这里安装到主屏幕。");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setToday(new Date());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const onBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPromptEvent(event);
      setInstallMessage("现在可以添加到主屏幕。");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
  }, []);

  const todayKey = useMemo(() => (today ? formatDateKey(today) : ""), [today]);

  const hydrateForm = (entry) => {
    const normalized = entry ? withMoodMeta(entry) : createDefaultEntry();
    setSelectedMood(normalized.mood);
    setSelectedTags(normalized.mood === "bad" ? normalized.tags : []);
    setNote(normalized.note);
  };

  useEffect(() => {
    if (!today || ready) return;

    let cancelled = false;

    const loadEntries = async () => {
      try {
        const rows = await getAllEntriesFromDb();
        if (cancelled) return;

        const initialEntries = Object.fromEntries(
          rows.map((row) => [
            row.entry_date,
            withMoodMeta({
              mood: row.mood,
              note: row.note || "",
              tags: row.tags || [],
              updatedAt: row.updatedAt,
            }),
          ]),
        );

        setEntries(initialEntries);
        setSelectedDate(todayKey);
        hydrateForm(initialEntries[todayKey]);
      } catch {
        if (cancelled) return;
        setStorageMessage("本地数据库没有打开成功，不过页面仍然可以继续用。");
        setSelectedDate(todayKey);
        hydrateForm();
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    };

    loadEntries();

    return () => {
      cancelled = true;
    };
  }, [ready, today, todayKey]);

  const monthGrid = useMemo(() => (today ? createMonthGrid(today, entries) : []), [today, entries]);
  const recentEntries = useMemo(() => (today ? getRecentEntries(today, entries, 14) : []), [today, entries]);
  const reviewTags = useMemo(() => getReviewTags(entries), [entries]);
  const overviewStats = useMemo(() => getOverviewStats(entries), [entries]);
  const selectedEntry = selectedDate ? entries[selectedDate] : null;
  const isEditingToday = selectedDate === todayKey;
  const hasSelectedEntry = Boolean(selectedEntry);

  const startEditingDate = (dateKey) => {
    setSelectedDate(dateKey);
    hydrateForm(entries[dateKey]);
    setActiveView("record");
    setSaveMessage(dateKey === todayKey ? "正在记录今天。" : "正在编辑这一天的记录。");
  };

  const toggleTag = (tag) => {
    setSelectedTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  };

  const handleMoodSelect = (moodId) => {
    setSelectedMood(moodId);
    if (moodId !== "bad") {
      setSelectedTags([]);
    }
  };

  const saveCurrentEntry = async () => {
    if (!selectedDate) return;

    const nextEntry = withMoodMeta({
      mood: selectedMood,
      tags: selectedMood === "bad" ? selectedTags : [],
      note: note.trim(),
      updatedAt: new Date().toISOString(),
    });

    setEntries((current) => ({
      ...current,
      [selectedDate]: nextEntry,
    }));
    setSaveMessage(isEditingToday ? "今天的记录已保存。" : "这一天的记录已保存。");
    setSaveLoading(true);

    try {
      await saveEntryToDb(selectedDate, nextEntry);
      setStorageMessage("已写入本地数据库。");
    } catch {
      setSaveMessage("页面里已经更新，但本地数据库写入失败。");
      setStorageMessage("请先导出备份，避免数据丢失。");
    } finally {
      setSaveLoading(false);
    }
  };

  const deleteCurrentEntry = async () => {
    if (!selectedDate || !entries[selectedDate]) return;
    if (!window.confirm("确定删除这一天的记录吗？")) return;

    const nextEntries = { ...entries };
    delete nextEntries[selectedDate];
    setEntries(nextEntries);
    hydrateForm();
    setSaveMessage("这一天的记录已删除。");

    try {
      await deleteEntryFromDb(selectedDate);
      setStorageMessage("本地数据库里的记录也已删除。");
    } catch {
      setStorageMessage("页面里已删除，但本地数据库删除失败。");
    }
  };

  const exportBackup = () => {
    const payload = {
      app: "family-daily-log",
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      entries: serializeEntries(entries),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `daily-log-backup-${todayKey.replaceAll("-", "")}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    setStorageMessage("备份文件已导出。");
  };

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (
      Object.keys(entries).length > 0 &&
      !window.confirm("导入会覆盖当前所有本地记录，确定继续吗？")
    ) {
      event.target.value = "";
      return;
    }

    setImportLoading(true);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const importedEntries = normalizeImportedEntries(parsed);

      await replaceEntriesInDb(importedEntries);
      setEntries(importedEntries);
      setSelectedDate(todayKey);
      hydrateForm(importedEntries[todayKey]);
      setStorageMessage("备份导入完成。");
      setSaveMessage(importedEntries[todayKey] ? "今天已有记录，已载入。" : "今天还没有记录。");
    } catch {
      setStorageMessage("备份文件读取失败。");
    } finally {
      setImportLoading(false);
      event.target.value = "";
    }
  };

  const installApp = async () => {
    if (installPromptEvent) {
      await installPromptEvent.prompt();
      const outcome = await installPromptEvent.userChoice;
      setInstallPromptEvent(null);
      setInstallMessage(
        outcome.outcome === "accepted" ? "已发起安装。" : "稍后也可以从浏览器菜单添加到主屏幕。",
      );
      return;
    }

    setInstallMessage("如果浏览器没弹窗，请从菜单里选择“添加到主屏幕”或“安装应用”。");
  };

  if (!today || !ready) {
    return (
      <div className="page-shell">
        <div className="ambient ambient-a" />
        <div className="ambient ambient-b" />
        <div className="loading-shell layered">
          <div className="panel loading-card">
            <p className="eyebrow">记录</p>
            <p className="loading-copy">正在打开本地记录…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-shell">
      <div className="ambient ambient-a" />
      <div className="ambient ambient-b" />

      <main className="view-stack layered">
        <h1 className="sr-only">每日记录</h1>
        {activeView === "record" && (
          <section className="view panel">
            <div className="account-card">
              <div className="account-row">
                <div>
                  <p className="kicker">日期</p>
                  <h3 className="account-title">
                    {selectedDate ? formatDisplayDate(new Date(`${selectedDate}T00:00:00`)) : "今天"}
                  </h3>
                </div>
                <span className="mini-pill">{isEditingToday ? "今天" : "历史记录"}</span>
              </div>
              <div className="account-actions">
                {!isEditingToday ? (
                  <button className="text-button" type="button" onClick={() => startEditingDate(todayKey)}>
                    回到今天
                  </button>
                ) : null}
              </div>
              {storageMessage ? <p className="helper-text">{storageMessage}</p> : null}
            </div>

            <div className="section-heading">
              <div>
                <p className="kicker">录入</p>
                <h2>这一天整体心情</h2>
              </div>
            </div>

            <div className="mood-grid mood-grid-compact">
              {MOOD_OPTIONS.map((item) => (
                <button
                  key={item.id}
                  className={clsx("mood-option", `mood-tone-${item.id}`, selectedMood === item.id && "is-selected")}
                  type="button"
                  onClick={() => handleMoodSelect(item.id)}
                >
                  <MoodMark mood={item.id} className={clsx("mood-mark", `mood-tone-${item.id}`)} />
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </button>
              ))}
            </div>

            {selectedMood === "bad" && (
              <div className="field">
                <span className="field-label">如果心情差，具体标签</span>
                <div className="chip-row">
                  {BAD_MOOD_TAGS.map((tag) => (
                    <button
                      key={tag}
                      className={clsx("tag-chip", selectedTags.includes(tag) && "is-selected")}
                      type="button"
                      onClick={() => toggleTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="field">
              <span className="field-label">备注</span>
              <textarea
                className="note-input"
                rows={6}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="写点当天情况、原因或观察。"
              />
            </label>

            <div className="today-footer">
              <button className="primary-button" type="button" onClick={saveCurrentEntry} disabled={saveLoading}>
                {saveLoading ? "正在保存..." : "保存记录"}
              </button>
              {hasSelectedEntry ? (
                <button className="danger-button" type="button" onClick={deleteCurrentEntry}>
                  删除这一天
                </button>
              ) : null}
              <p className="save-note">{saveMessage}</p>
            </div>
          </section>
        )}

        {activeView === "calendar" && (
          <section className="view panel">
            <div className="section-heading">
              <div>
                <p className="kicker">日历</p>
                <h2>{today.getMonth() + 1} 月</h2>
              </div>
              <p className="section-note">点某一天即可编辑</p>
            </div>

            <div className="weekday-row">
              <span>日</span>
              <span>一</span>
              <span>二</span>
              <span>三</span>
              <span>四</span>
              <span>五</span>
              <span>六</span>
            </div>

            <div className="calendar-grid">
              {monthGrid.map((item, index) => (
                <button
                  key={`${item.dateKey ?? "empty"}-${index}`}
                  type="button"
                  disabled={!item.dateKey}
                  className={clsx(
                    "calendar-day",
                    !item.dateKey && "is-empty",
                    item.entry && "has-entry",
                    item.entry && `mood-${item.entry.mood}`,
                    selectedDate === item.dateKey && "is-selected",
                  )}
                  onClick={() => item.dateKey && startEditingDate(item.dateKey)}
                >
                  {item.dateKey ? (
                    <>
                      <span>{item.day}</span>
                      <small>{item.entry ? item.entry.label : ""}</small>
                    </>
                  ) : null}
                </button>
              ))}
            </div>

            <div className="detail-card">
              <p className="detail-date">
                {selectedDate ? formatDisplayDate(new Date(`${selectedDate}T00:00:00`)) : "点开某一天看看"}
              </p>
              <p className="detail-mood">
                {selectedEntry ? (
                  <>
                    <MoodMark
                      mood={selectedEntry.mood}
                      className={clsx("mood-mark", "mood-mark-detail", `mood-tone-${selectedEntry.mood}`)}
                    />
                    <strong>{selectedEntry.label}</strong>
                  </>
                ) : (
                  "还没有记录"
                )}
              </p>
              <p className="detail-reason">{selectedEntry?.note || "这一天还没有备注。"}</p>
              <div className="detail-tags">
                {(selectedEntry?.tags || []).map((tag) => (
                  <span key={tag} className="detail-tag">
                    {tag}
                  </span>
                ))}
              </div>
              <div className="account-actions">
                {selectedDate ? (
                  <button className="text-button" type="button" onClick={() => startEditingDate(selectedDate)}>
                    编辑这一天
                  </button>
                ) : null}
              </div>
            </div>
          </section>
        )}

        {activeView === "review" && (
          <section className="view panel">
            <div className="section-heading">
              <div>
                <p className="kicker">回看</p>
                <h2>最近情况</h2>
              </div>
              <p className="section-note">按记录汇总</p>
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <strong>{overviewStats.total}</strong>
                <span>已记录天数</span>
              </div>
              <div className="stat-card">
                <strong>{overviewStats.good}</strong>
                <span>心情好</span>
              </div>
              <div className="stat-card">
                <strong>{overviewStats.medium}</strong>
                <span>心情中</span>
              </div>
              <div className="stat-card">
                <strong>{overviewStats.bad}</strong>
                <span>心情差</span>
              </div>
            </div>

            <div className="review-card">
              <div className="review-head">
                <h3>最近 14 天</h3>
                <span>未记录的不算</span>
              </div>
              <div className="trend-bars">
                {recentEntries.map((item) => (
                  <div key={item.key} className="trend-bar-wrap">
                    <div
                      className={clsx("trend-bar", !item.hasEntry && "is-empty")}
                      style={{ height: `${item.hasEntry ? 30 + item.score * 24 : 24}px` }}
                      title={item.label}
                    />
                    <small>{item.shortLabel}</small>
                  </div>
                ))}
              </div>
            </div>

            <div className="review-card">
              <div className="review-head">
                <h3>心情差时常见标签</h3>
                <span>仅统计“差”</span>
              </div>
              <div className="review-tags">
                {reviewTags.length ? (
                  reviewTags.map((item) => (
                    <span key={item.tag} className="review-tag">
                      <strong>{item.tag}</strong> · {item.count}
                    </span>
                  ))
                ) : (
                  <span className="review-tag">还没有“差”的标签记录。</span>
                )}
              </div>
            </div>

            <div className="review-card">
              <div className="review-head">
                <h3>设备</h3>
                <span>PWA</span>
              </div>
              <p className="helper-text">这是设备设置，不放在首页主操作区。</p>
              <div className="account-actions">
                <button className="text-button" type="button" onClick={installApp}>
                  添加到主屏幕
                </button>
              </div>
              <p className="helper-text">{installMessage}</p>
            </div>

            <div className="review-card">
              <div className="review-head">
                <h3>备份</h3>
                <span>JSON</span>
              </div>
              <p className="helper-text">建议偶尔导出一次，换设备或清缓存时更稳妥。</p>
              <div className="account-actions">
                <button className="text-button" type="button" onClick={exportBackup}>
                  导出备份
                </button>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  disabled={importLoading}
                >
                  {importLoading ? "导入中..." : "导入备份"}
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  hidden
                  onChange={handleImport}
                />
              </div>
            </div>
          </section>
        )}
      </main>

      <nav className="bottom-nav">
        {[
          { id: "record", icon: "01", label: "记录" },
          { id: "calendar", icon: "02", label: "日历" },
          { id: "review", icon: "03", label: "回看" },
        ].map((item) => (
          <button
            key={item.id}
            className={clsx("nav-item", activeView === item.id && "is-active")}
            type="button"
            onClick={() => setActiveView(item.id)}
          >
            <span>{item.icon}</span>
            <strong>{item.label}</strong>
          </button>
        ))}
      </nav>
    </div>
  );
}
