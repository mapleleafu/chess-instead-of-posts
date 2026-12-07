const $ = id => document.getElementById(id);
const SVG_NS = "http://www.w3.org/2000/svg";
const DAY_MS = 86400000;
const HEAT_WEEKS = 18;
const TIME_BUCKETS = [
  ["<30s", 0, 30],
  ["<1m", 30, 60],
  ["1–3m", 60, 180],
  ["3m+", 180, Infinity],
];

const state = {
  attempts: [],
  rating: DEFAULT_PUZZLE_RATING,
  startRating: DEFAULT_PUZZLE_RATING,
  period: readPeriod(),
  settings: mergeSettingsWithDefaults(null),
};

function populateLanguageSelect() {
  const select = $("languageSelect");
  if (!select) return;
  select.replaceChildren();
  const autoOpt = document.createElement("option");
  autoOpt.value = "auto";
  autoOpt.textContent = t("languageAuto", [], "Auto (Browser)");
  select.append(autoOpt);

  const locales = typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.SUPPORTED_LOCALES || [] : [];
  locales.forEach(({ code, name }) => {
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = name;
    select.append(opt);
  });
}

function updateLanguageAutoOption() {
  const autoOpt = $("languageSelect")?.querySelector('option[value="auto"]');
  if (autoOpt) {
    autoOpt.textContent = t("languageAuto", [], "Auto (Browser)");
  }
}

async function applyLanguageUI(langCode) {
  if (typeof ScrollGambitI18n === "undefined") return;
  await ScrollGambitI18n.loadLanguageOverride(langCode || "auto");
  document.documentElement.dir = ScrollGambitI18n.getUiDir();
  document.documentElement.lang = ScrollGambitI18n.getUiLocale();
  document.title = t("extName", [], "The Scroll Gambit");
  updateLanguageAutoOption();
  applyI18n(document);
  if (typeof ScrollGambitSync === "undefined" || !ScrollGambitSync.hasSyncApi()) {
    setSyncStatus(t("syncLocalOnly", [], "Local only"));
  }
}

async function loadPopupState() {
  const data = await new Promise(resolve => {
    chrome.storage.local.get(["puzzleAttempts", "userRating", "settings"], result => {
      resolve(result || {});
    });
  });
  state.attempts = (data.puzzleAttempts || [])
    .filter(a => a && a.timestamp)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  state.rating = Math.round(data.userRating?.rating ?? DEFAULT_PUZZLE_RATING);
  state.startRating = Math.round(data.userRating?.defaultPuzzleRating ?? DEFAULT_PUZZLE_RATING);
  state.settings = mergeSettingsWithDefaults(data.settings);
  await applyLanguageUI(state.settings.language);
  renderStats();
  renderSettings();
}

document.addEventListener("DOMContentLoaded", async () => {
  populateLanguageSelect();
  initNavigation();
  initPeriod();
  initSettings();
  initBackup();
  await loadPopupState();

  if (typeof ScrollGambitSync !== "undefined") {
    await ScrollGambitSync.hydrateFromSync();
    await loadPopupState();
  }
});

/* Navigation */

function initNavigation() {
  $("tabStats").addEventListener("click", () => showView("stats"));
  $("tabSettings").addEventListener("click", () => showView("settings"));
  $("resumeBtn").addEventListener("click", () => save({ extensionDisabled: false }));
  $("openLinkedIn").addEventListener("click", () => {
    chrome.tabs.create({ url: "https://www.linkedin.com/feed/" });
    window.close();
  });
}

function showView(view) {
  const isSettings = view === "settings";
  $("statsView").hidden = isSettings;
  $("settingsView").hidden = !isSettings;
  $("tabStats").setAttribute("aria-selected", String(!isSettings));
  $("tabSettings").setAttribute("aria-selected", String(isSettings));
  window.scrollTo(0, 0);
}

/* Radio groups */

function initRadioGroup(group, onPick) {
  const radios = [...group.querySelectorAll('[role="radio"]')];
  radios.forEach((radio, i) => {
    radio.addEventListener("click", () => onPick(radio));
    radio.addEventListener("keydown", e => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = radios[(i + step + radios.length) % radios.length];
      next.focus();
      onPick(next);
    });
  });
}

function selectRadio(group, match) {
  group.querySelectorAll('[role="radio"]').forEach(radio => {
    const on = match(radio);
    radio.setAttribute("aria-checked", String(on));
    radio.tabIndex = on ? 0 : -1;
  });
}

/* Stats */

function readPeriod() {
  try {
    return localStorage.getItem("statsPeriod") || "30";
  } catch {
    return "30";
  }
}

function initPeriod() {
  const group = $("period");
  selectRadio(group, r => r.dataset.days === state.period);
  initRadioGroup(group, radio => {
    state.period = radio.dataset.days;
    selectRadio(group, r => r === radio);
    try {
      localStorage.setItem("statsPeriod", state.period);
    } catch {}
    renderStats();
  });
}

function periodWindows() {
  const all = state.attempts;
  if (state.period === "all") return { current: all, previous: null, from: all[0] ? new Date(all[0].timestamp) : new Date() };
  const days = Number(state.period);
  const from = startOfDay(new Date(Date.now() - (days - 1) * DAY_MS));
  const prevFrom = new Date(from.getTime() - days * DAY_MS);
  const time = a => new Date(a.timestamp).getTime();
  return {
    current: all.filter(a => time(a) >= from.getTime()),
    previous: all.filter(a => time(a) >= prevFrom.getTime() && time(a) < from.getTime()),
    from,
  };
}

function renderStats() {
  const empty = state.attempts.length === 0;
  $("emptyState").hidden = !empty;
  $("stats").hidden = empty;
  if (empty) {
    $("emptyRating").textContent = state.rating;
    return;
  }

  const { current, previous, from } = periodWindows();
  renderRating(current, from);
  renderKpis(current, previous);
  renderHeatmap();
  renderSolveTime(current);
}

function renderRating(attempts, from) {
  const rated = attempts.filter(a => a.isUserRatingUpdated && Number.isFinite(a.userRatingAfter));
  const now = state.rating;
  const first = rated[0];
  const start = first ? Math.round(first.userRatingAfter - (Number(first.ratingChange) || 0)) : now;
  const delta = now - start;

  $("ratingValue").textContent = now;
  const deltaEl = $("ratingDelta");
  deltaEl.textContent = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : "±0";
  deltaEl.className = `rating-delta num ${delta > 0 ? "up" : delta < 0 ? "down" : "flat"}`;
  $("chartFrom").textContent = formatDay(from);

  const todayLabel = t("labelToday", [], "Today");
  const pointsData = [
    { val: start, label: formatDay(from) },
    ...rated.slice(0, -1).map(a => ({ val: Math.round(a.userRatingAfter), label: formatDay(new Date(a.timestamp)) })),
    { val: now, label: todayLabel },
  ];
  drawRatingChart(pointsData, start, now, from);

  const tierIndex = TIER_THRESHOLDS.findLastIndex(tierItem => now >= tierItem.min);
  const tier = TIER_THRESHOLDS[Math.max(0, tierIndex)];
  const next = TIER_THRESHOLDS[tierIndex + 1];
  const tierNameText = t(tier.key, [], tier.name);
  const nextNameText = next ? t(next.key, [], next.name) : "";
  $("tierName").textContent = tierNameText;
  const pct = next ? Math.round(((now - tier.min) / (next.min - tier.min)) * 100) : 100;
  const bar = $("tierBar");
  bar.firstElementChild.style.width = `${pct}%`;
  bar.setAttribute("aria-valuenow", pct);
  bar.setAttribute(
    "aria-label",
    next ? t("ariaProgressTo", [nextNameText], `Progress to ${nextNameText}`) : t("ariaTopTitle", [tierNameText], `${tierNameText}, top title`)
  );
  const tierNextEl = $("tierNext");
  tierNextEl.replaceChildren();
  if (next) {
    const remaining = String(next.min - now);
    const sentinel = "\u0001";
    const parts = t("tierProgressTo", [sentinel, nextNameText], `${sentinel} to ${nextNameText}`).split(sentinel);
    parts.forEach((part, idx) => {
      if (part) tierNextEl.append(document.createTextNode(part));
      if (idx < parts.length - 1) {
        const strong = document.createElement("strong");
        strong.textContent = remaining;
        tierNextEl.append(strong);
      }
    });
  } else {
    tierNextEl.textContent = t("tierTopTitle", [], "Top title");
  }
}

function drawRatingChart(pointsData, start, now, from) {
  const svg = $("ratingChart");
  const tooltip = $("chartTooltip");
  const W = 352;
  const H = 104;
  const data = pointsData.length > 1 ? pointsData : [pointsData[0], { val: now, label: t("labelToday", [], "Today") }];
  const values = data.map(d => d.val);
  const lo = Math.min(...values) - 18;
  const hi = Math.max(...values) + 18;
  const y = v => 10 + ((hi - v) / (hi - lo)) * (H - 16);
  const x = i => (i * W) / (data.length - 1);
  const coords = data.map((d, i) => ({ x: x(i), y: y(d.val), ...d }));
  const pointsAttr = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  svg.replaceChildren();

  const defs = el("defs", {});
  const grad = el("linearGradient", { id: "sgAreaGrad", x1: "0", y1: "0", x2: "0", y2: "1" });
  grad.append(
    el("stop", { offset: "0%", "stop-color": "var(--hero-accent)", "stop-opacity": "0.28" }),
    el("stop", { offset: "100%", "stop-color": "var(--hero-accent)", "stop-opacity": "0.0" })
  );
  defs.append(grad);
  svg.append(defs);

  const threshold = TIER_THRESHOLDS.filter(tierItem => tierItem.min > lo && tierItem.min < hi).sort(
    (a, b) => Math.abs(a.min - now) - Math.abs(b.min - now)
  )[0];
  if (threshold) {
    const ty = y(threshold.min).toFixed(1);
    const thresholdLabel = t(threshold.key, [], threshold.name);
    svg.append(
      el("line", { x1: 0, x2: W, y1: ty, y2: ty, stroke: "rgba(244,241,234,0.18)", "stroke-dasharray": "3 4" }),
      el("text", { x: 0, y: (ty - 4).toFixed(1), "font-size": 9.5, fill: "var(--hero-muted)" }, `${thresholdLabel} ${threshold.min}`)
    );
  }

  const hoverLine = el("line", { x1: 0, x2: 0, y1: 6, y2: H, stroke: "rgba(244,241,234,0.28)", "stroke-width": 1, visibility: "hidden" });
  const hoverDot = el("circle", { cx: 0, cy: 0, r: 4, fill: "var(--hero-ink)", stroke: "var(--hero-bg)", "stroke-width": 2, visibility: "hidden" });

  svg.append(
    el("polygon", { points: `0,${H} ${pointsAttr} ${W},${H}`, fill: "url(#sgAreaGrad)" }),
    el("polyline", {
      points: pointsAttr,
      fill: "none",
      stroke: "var(--hero-accent)",
      "stroke-width": 2.25,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }),
    el("circle", { cx: W, cy: y(now).toFixed(1), r: 6.5, fill: "rgba(124,196,149,0.24)" }),
    el("circle", { cx: W, cy: y(now).toFixed(1), r: 3.5, fill: "var(--hero-accent)", stroke: "var(--hero-bg)", "stroke-width": 1.8 }),
    hoverLine,
    hoverDot
  );

  svg.onmousemove = e => {
    const rect = svg.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * W;
    let closest = coords[0];
    let minDist = Infinity;
    for (const c of coords) {
      const d = Math.abs(c.x - relX);
      if (d < minDist) {
        minDist = d;
        closest = c;
      }
    }
    hoverLine.setAttribute("x1", closest.x.toFixed(1));
    hoverLine.setAttribute("x2", closest.x.toFixed(1));
    hoverLine.setAttribute("visibility", "visible");
    hoverDot.setAttribute("cx", closest.x.toFixed(1));
    hoverDot.setAttribute("cy", closest.y.toFixed(1));
    hoverDot.setAttribute("visibility", "visible");

    tooltip.textContent = `${closest.val} · ${closest.label}`;
    tooltip.hidden = false;
    const pct = Math.max(14, Math.min(86, (closest.x / W) * 100));
    tooltip.style.left = `${pct}%`;
  };

  svg.onmouseleave = () => {
    hoverLine.setAttribute("visibility", "hidden");
    hoverDot.setAttribute("visibility", "hidden");
    tooltip.hidden = true;
  };

  svg.setAttribute(
    "aria-label",
    t("ariaRatingChart", [start, now, formatDay(from)], `Rating went from ${start} to ${now} since ${formatDay(from)}`)
  );
}

function renderKpis(current, previous) {
  const rate = list => (list.length ? Math.round((list.filter(a => a.isSolved).length / list.length) * 100) : null);
  const avg = list => {
    const times = list.map(a => Number(a.timeSpentSeconds)).filter(Number.isFinite);
    return times.length ? Math.round(times.reduce((s, val) => s + val, 0) / times.length) : null;
  };
  const compare = previous && previous.length > 0;

  const r = rate(current);
  $("kpiRate").textContent = r === null ? "—" : `${r}%`;
  if (compare && r !== null) {
    const ptsDelta = signed(r - rate(previous));
    setSub("kpiRateSub", t("kpiPtsDelta", [ptsDelta], `${ptsDelta} pts`), r - rate(previous));
  } else {
    const solvedCount = current.filter(a => a.isSolved).length;
    setSub("kpiRateSub", t("kpiOf", [solvedCount, current.length], `${solvedCount} of ${current.length}`), 0);
  }

  const avgTime = avg(current);
  $("kpiTime").textContent = avgTime === null ? "—" : formatDuration(avgTime);
  if (compare && avgTime !== null && avg(previous) !== null) {
    const diff = avgTime - avg(previous);
    setSub("kpiTimeSub", `${signed(diff)}s`, -diff);
  } else {
    setSub("kpiTimeSub", "", 0);
  }

  const streak = currentStreak(state.attempts);
  $("kpiStreak").textContent = t("streakDays", [streak], `${streak}d`);
  const best = Math.max(streak, bestStreak(state.attempts));
  setSub("kpiStreakSub", t("kpiBest", [best], `Best ${best}d`), 0);
}

function setSub(id, text, direction) {
  const node = $(id);
  node.textContent = text;
  node.className = `kpi-sub ${direction > 0 ? "up" : direction < 0 ? "down" : ""}`;
}

function solvedDays(attempts) {
  const days = new Set();
  attempts.forEach(a => a.isSolved && days.add(startOfDay(new Date(a.timestamp)).getTime()));
  return days;
}

function currentStreak(attempts) {
  const days = solvedDays(attempts);
  let day = startOfDay(new Date());
  if (!days.has(day.getTime())) day = addDays(day, -1);
  let streak = 0;
  while (days.has(day.getTime())) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}

function bestStreak(attempts) {
  const days = [...solvedDays(attempts)].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  days.forEach((day, i) => {
    run = i > 0 && Math.round((day - days[i - 1]) / DAY_MS) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

function renderHeatmap() {
  const today = startOfDay(new Date());
  const mondayOffset = (today.getDay() + 6) % 7;
  const first = addDays(today, -mondayOffset - (HEAT_WEEKS - 1) * 7);

  const byDay = new Map();
  state.attempts.forEach(a => {
    const key = startOfDay(new Date(a.timestamp)).getTime();
    const day = byDay.get(key) || { solved: 0, missed: 0 };
    a.isSolved ? day.solved++ : day.missed++;
    byDay.set(key, day);
  });

  const heat = $("heat");
  const months = $("heatMonths");
  const readout = $("heatReadout");
  heat.replaceChildren();
  months.replaceChildren(document.createElement("span"));

  const weekdayLetters =
    typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.formatWeekdayLetters() : ["M", "T", "W", "T", "F", "S", "S"];
  weekdayLetters.forEach((letter, row) => {
    const span = document.createElement("span");
    span.className = "heat-day";
    span.style.gridRow = String(row + 1);
    span.style.gridColumn = "1";
    span.textContent = row % 2 === 0 ? letter : "";
    heat.append(span);
  });

  let totalSolved = 0;
  let totalMissed = 0;
  for (let i = 0; i < HEAT_WEEKS * 7; i++) {
    const date = addDays(first, i);
    const day = byDay.get(date.getTime());
    const cell = document.createElement("span");
    cell.className = "heat-cell";
    cell.style.gridRow = String((i % 7) + 1);
    cell.style.gridColumn = String(Math.floor(i / 7) + 2);
    const label = formatDay(date);
    let summary = t("heatNoPuzzle", [label], `${label} · No puzzle`);
    if (date > today) {
      cell.dataset.s = "future";
      summary = "";
    } else if (day?.solved) {
      cell.dataset.s = String(Math.min(3, day.solved));
      summary = t("heatSolvedCount", [label, day.solved], `${label} · ${day.solved} solved`);
      totalSolved += day.solved;
    } else if (day?.missed) {
      cell.dataset.s = "miss";
      summary = t("heatMissed", [label], `${label} · Missed`);
      totalMissed += day.missed;
    }
    if (summary) {
      cell.title = summary;
      cell.addEventListener("mouseenter", () => {
        readout.textContent = summary;
      });
    }
    if (date.getTime() === today.getTime()) cell.classList.add("today");
    heat.append(cell);
  }

  const defaultSummary = t("heatSummary", [totalSolved, totalMissed], `${totalSolved} solved · ${totalMissed} missed`);
  readout.textContent = defaultSummary;
  heat.onmouseleave = () => {
    readout.textContent = defaultSummary;
  };

  for (let w = 0; w < HEAT_WEEKS; w++) {
    const monday = addDays(first, w * 7);
    const span = document.createElement("span");
    if (w === 0 || monday.getMonth() !== addDays(monday, -7).getMonth()) {
      span.textContent =
        typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.formatMonthShort(monday.getMonth()) : "";
    }
    months.append(span);
  }

  heat.setAttribute(
    "aria-label",
    t("ariaHeatmap", [totalSolved, HEAT_WEEKS], `Solved ${totalSolved} puzzles over the last ${HEAT_WEEKS} weeks`)
  );
}

function renderSolveTime(attempts) {
  const times = attempts.map(a => Number(a.timeSpentSeconds)).filter(Number.isFinite);
  const counts = TIME_BUCKETS.map(([, min, max]) => times.filter(val => val >= min && val < max).length);
  $("timeCount").textContent =
    times.length === 1 ? t("puzzleCountOne", [], "1 puzzle") : t("puzzleCountMany", [times.length], `${times.length} puzzles`);

  const bar = $("timeBar");
  bar.replaceChildren(
    ...counts.map((n, i) => {
      const seg = document.createElement("span");
      seg.className = `t${i}`;
      seg.style.flex = `${n} 1 0`;
      seg.hidden = n === 0;
      return seg;
    })
  );
  bar.setAttribute("aria-label", TIME_BUCKETS.map(([label], i) => `${label}: ${counts[i]}`).join(", "));

  $("timeKey").replaceChildren(
    ...TIME_BUCKETS.map(([label], i) => {
      const item = document.createElement("div");
      item.innerHTML = `<span class="swatch t${i}"></span><span class="muted">${label}</span><span class="num">${counts[i]}</span>`;
      return item;
    })
  );
}

/* Settings */

const SWITCHES = {
  extensionOn: { key: "extensionDisabled", invert: true },
  dailyOn: { key: "dailyPuzzlesDisabled", invert: true },
  zenOn: { key: "autoZenMode", invert: false },
  sidebarsOn: { key: "hideSidebars", invert: false },
  shortsOn: { key: "hideShortsAndStories", invert: false },
  composersOn: { key: "hideComposersAndSort", invert: false },
};

function initSettings() {
  Object.entries(SWITCHES).forEach(([id, { key }]) => {
    $(id).addEventListener("click", () => {
      const next = !state.settings[key];
      const patch = { [key]: next };
      if (key === "hideSidebars") {
        patch.hideLayoutAside = next;
        patch.hideSidebar = next;
      } else if (key === "hideComposersAndSort") {
        patch.hideFeedEntry = next;
        patch.hideDropdown = next;
      }
      save(patch);
    });
  });

  initRadioGroup($("puzzleMode"), radio => save({ puzzleMode: radio.dataset.mode }));
  initRadioGroup($("boardTheme"), radio => save({ boardTheme: radio.dataset.theme }));

  $("mute").addEventListener("click", () => save({ soundsDisabled: !state.settings.soundsDisabled }));
  $("volume").addEventListener("input", e => {
    state.settings.soundVolume = Number(e.target.value);
    $("volumeOut").textContent = `${e.target.value}%`;
  });
  $("volume").addEventListener("change", e => save({ soundVolume: Number(e.target.value), soundsDisabled: false }));

  document.querySelectorAll("#platformList .surface-tile").forEach(tile => {
    tile.addEventListener("click", () => {
      const id = tile.dataset.platform;
      const nextPlatforms = {
        ...state.settings.enabledPlatforms,
        [id]: !state.settings.enabledPlatforms[id],
      };
      save({ enabledPlatforms: nextPlatforms });
    });
  });

  $("languageSelect")?.addEventListener("change", async e => {
    const val = e.target.value || "auto";
    save({ language: val });
    await applyLanguageUI(val);
    renderStats();
    renderSettings();
  });
}

function save(patch) {
  state.settings = mergeSettingsWithDefaults({ ...state.settings, ...patch });
  chrome.storage.local.set({ settings: state.settings, settingsUpdatedAt: Date.now() });
  renderSettings();
}

function setSyncStatus(text, tone = "") {
  const el = $("syncStatus");
  if (!el) return;
  el.textContent = text;
  el.className = `sheet-meta${tone ? ` ${tone}` : ""}`;
}

function initBackup() {
  if (typeof ScrollGambitSync === "undefined" || !ScrollGambitSync.hasSyncApi()) {
    setSyncStatus(t("syncLocalOnly", [], "Local only"));
  }

  $("exportBackup")?.addEventListener("click", async () => {
    try {
      const payload = await ScrollGambitSync.exportBackupData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const a = document.createElement("a");
      a.href = url;
      a.download = `the-scroll-gambit-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSyncStatus(t("statusExported", [payload.puzzleAttempts.length], `Exported ${payload.puzzleAttempts.length} puzzles`), "ok");
    } catch {
      setSyncStatus(t("statusExportFailed", [], "Export failed"), "err");
    }
  });

  const fileInput = $("importFile");
  $("importBackup")?.addEventListener("click", () => {
    if (fileInput) {
      fileInput.value = "";
      fileInput.click();
    }
  });

  fileInput?.addEventListener("change", async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await ScrollGambitSync.importBackupData(parsed);
      await loadPopupState();
      setSyncStatus(t("statusMerged", [res.totalAttempts], `Merged ${res.totalAttempts} puzzles`), "ok");
    } catch {
      setSyncStatus(t("statusInvalidBackup", [], "Invalid backup file"), "err");
    }
  });
}

function renderSettings() {
  const s = state.settings;
  Object.entries(SWITCHES).forEach(([id, { key, invert }]) => {
    $(id).setAttribute("aria-checked", String(invert ? !s[key] : Boolean(s[key])));
  });

  const on = !s.extensionDisabled;
  $("pausedBanner").hidden = on;
  const body = $("settingsBody");
  body.classList.toggle("paused", !on);
  body.inert = !on;

  selectRadio($("puzzleMode"), r => r.dataset.mode === (s.puzzleMode || "adaptive"));
  selectRadio($("boardTheme"), r => r.dataset.theme === (s.boardTheme || "club"));

  const muted = Boolean(s.soundsDisabled);
  $("sound").classList.toggle("muted", muted);
  $("mute").setAttribute("aria-pressed", String(muted));
  $("muteWaves").setAttribute("d", muted ? "m22 9-6 6M16 9l6 6" : "M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14");
  $("volume").value = s.soundVolume;
  $("volumeOut").textContent = muted ? t("soundOff", [], "Off") : `${s.soundVolume}%`;

  document.querySelectorAll("#platformList .surface-tile").forEach(tile => {
    const enabled = s.enabledPlatforms?.[tile.dataset.platform] !== false;
    tile.setAttribute("aria-checked", String(enabled));
  });

  const langSelect = $("languageSelect");
  if (langSelect) {
    langSelect.value = s.language || "auto";
  }
}

/* Helpers */

function el(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  if (text) node.textContent = text;
  return node;
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function formatDay(date) {
  return typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.formatShortDate(date) : date.toLocaleDateString();
}

function formatDuration(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function signed(n) {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0";
}
