const $ = id => document.getElementById(id);
const SVG_NS = "http://www.w3.org/2000/svg";
const DAY_MS = 86400000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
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
  settings: { ...DEFAULT_SETTINGS },
};

document.addEventListener("DOMContentLoaded", () => {
  initNavigation();
  initPeriod();
  initSettings();
  chrome.storage.local.get(["puzzleAttempts", "userRating"], data => {
    state.attempts = (data.puzzleAttempts || [])
      .filter(a => a && a.timestamp)
      .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    state.rating = Math.round(data.userRating?.rating ?? DEFAULT_PUZZLE_RATING);
    state.startRating = Math.round(data.userRating?.defaultPuzzleRating ?? DEFAULT_PUZZLE_RATING);
    renderStats();
  });
});

/* Navigation */

function initNavigation() {
  $("openSettings").addEventListener("click", () => showView("settings"));
  $("closeSettings").addEventListener("click", () => showView("stats"));
  $("openLinkedIn").addEventListener("click", () => {
    chrome.tabs.create({ url: "https://www.linkedin.com/feed/" });
    window.close();
  });
}

function showView(view) {
  const settings = view === "settings";
  $("statsView").hidden = settings;
  $("settingsView").hidden = !settings;
  window.scrollTo(0, 0);
  $(settings ? "closeSettings" : "openSettings").focus();
}

/* Radio groups: arrow keys move the selection */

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
  deltaEl.className = `rating-delta num ${delta > 0 ? "up" : delta < 0 ? "down" : "muted"}`;
  $("chartFrom").textContent = formatDay(from);

  drawRatingChart([start, ...rated.map(a => Math.round(a.userRatingAfter)).slice(0, -1), now], start, now, from);

  const tierIndex = TIER_THRESHOLDS.findLastIndex(t => now >= t.min);
  const tier = TIER_THRESHOLDS[Math.max(0, tierIndex)];
  const next = TIER_THRESHOLDS[tierIndex + 1];
  $("tierName").textContent = tier.name;
  const pct = next ? Math.round(((now - tier.min) / (next.min - tier.min)) * 100) : 100;
  const bar = $("tierBar");
  bar.firstElementChild.style.width = `${pct}%`;
  bar.setAttribute("aria-valuenow", pct);
  bar.setAttribute("aria-label", next ? `Progress to ${next.name}` : `${tier.name}, top title`);
  $("tierNext").innerHTML = next ? `<span class="num" style="color: var(--ink)">${next.min - now}</span> to ${next.name}` : "Top title";
}

function drawRatingChart(series, start, now, from) {
  const svg = $("ratingChart");
  const W = 388;
  const H = 104;
  const values = series.length > 1 ? series : [now, now];
  const lo = Math.min(...values) - 15;
  const hi = Math.max(...values) + 15;
  const y = v => 8 + ((hi - v) / (hi - lo)) * (H - 8);
  const x = i => (i * W) / (values.length - 1);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  svg.replaceChildren();
  const threshold = TIER_THRESHOLDS.filter(t => t.min > lo && t.min < hi).sort((a, b) => Math.abs(a.min - now) - Math.abs(b.min - now))[0];
  if (threshold) {
    const ty = y(threshold.min).toFixed(1);
    svg.append(
      el("line", { x1: 0, x2: W, y1: ty, y2: ty, stroke: "var(--line-strong)", "stroke-dasharray": "3 4" }),
      el("text", { x: 0, y: (ty - 4).toFixed(1), "font-size": 10, fill: "var(--muted)" }, `${threshold.name} ${threshold.min}`)
    );
  }
  svg.append(
    el("polygon", { points: `0,${H} ${points} ${W},${H}`, fill: "var(--accent-soft)" }),
    el("polyline", {
      points,
      fill: "none",
      stroke: "var(--accent)",
      "stroke-width": 2,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    }),
    el("circle", { cx: W, cy: y(now).toFixed(1), r: 4, fill: "var(--accent)", stroke: "var(--bg)", "stroke-width": 2 })
  );
  svg.setAttribute("aria-label", `Rating went from ${start} to ${now} since ${formatDay(from)}`);
}

function renderKpis(current, previous) {
  const rate = list => (list.length ? Math.round((list.filter(a => a.isSolved).length / list.length) * 100) : null);
  const avg = list => {
    const times = list.map(a => Number(a.timeSpentSeconds)).filter(Number.isFinite);
    return times.length ? Math.round(times.reduce((s, t) => s + t, 0) / times.length) : null;
  };
  const compare = previous && previous.length > 0;

  const r = rate(current);
  $("kpiRate").textContent = r === null ? "—" : `${r}%`;
  if (compare && r !== null) {
    setSub("kpiRateSub", `${signed(r - rate(previous))} pts`, r - rate(previous));
  } else {
    setSub("kpiRateSub", `${current.filter(a => a.isSolved).length} of ${current.length}`, 0);
  }

  const t = avg(current);
  $("kpiTime").textContent = t === null ? "—" : formatDuration(t);
  if (compare && t !== null && avg(previous) !== null) {
    const diff = t - avg(previous);
    setSub("kpiTimeSub", `${signed(diff)}s`, -diff);
  } else {
    setSub("kpiTimeSub", "per puzzle", 0);
  }

  const streak = currentStreak(state.attempts);
  $("kpiStreak").textContent = `${streak} ${streak === 1 ? "day" : "days"}`;
  setSub("kpiStreakSub", `best ${Math.max(streak, bestStreak(state.attempts))}`, 0);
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
  heat.replaceChildren();
  months.replaceChildren(document.createElement("span"));

  ["M", "", "W", "", "F", "", "S"].forEach((label, row) => {
    const span = document.createElement("span");
    span.className = "heat-day";
    span.style.gridRow = String(row + 1);
    span.style.gridColumn = "1";
    span.textContent = label;
    heat.append(span);
  });

  let activeDays = 0;
  for (let i = 0; i < HEAT_WEEKS * 7; i++) {
    const date = addDays(first, i);
    const day = byDay.get(date.getTime());
    const cell = document.createElement("span");
    cell.className = "heat-cell";
    cell.style.gridRow = String((i % 7) + 1);
    cell.style.gridColumn = String(Math.floor(i / 7) + 2);
    const label = formatDay(date);
    if (date > today) {
      cell.dataset.s = "future";
    } else if (day?.solved) {
      cell.dataset.s = String(Math.min(3, day.solved));
      cell.title = `${label}: ${day.solved} solved`;
      activeDays++;
    } else if (day?.missed) {
      cell.dataset.s = "miss";
      cell.title = `${label}: missed`;
    } else {
      cell.title = `${label}: no puzzle`;
    }
    if (date.getTime() === today.getTime()) cell.classList.add("today");
    heat.append(cell);
  }

  for (let w = 0; w < HEAT_WEEKS; w++) {
    const monday = addDays(first, w * 7);
    const span = document.createElement("span");
    if (w === 0 || monday.getMonth() !== addDays(monday, -7).getMonth()) span.textContent = MONTHS[monday.getMonth()];
    months.append(span);
  }

  heat.setAttribute("aria-label", `Solved puzzles on ${activeDays} of the last ${HEAT_WEEKS} weeks' days`);
}

function renderSolveTime(attempts) {
  const times = attempts.map(a => Number(a.timeSpentSeconds)).filter(Number.isFinite);
  const counts = TIME_BUCKETS.map(([, min, max]) => times.filter(t => t >= min && t < max).length);
  $("timeCount").textContent = `${times.length} ${times.length === 1 ? "puzzle" : "puzzles"}`;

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
};

function initSettings() {
  chrome.storage.local.get("settings", data => {
    state.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
    renderSettings();
  });

  Object.entries(SWITCHES).forEach(([id, { key }]) => {
    $(id).addEventListener("click", () => save({ [key]: !state.settings[key] }));
  });

  initRadioGroup($("puzzleMode"), radio => save({ puzzleMode: radio.dataset.mode }));

  $("mute").addEventListener("click", () => save({ soundsDisabled: !state.settings.soundsDisabled }));
  $("volume").addEventListener("input", e => {
    state.settings.soundVolume = Number(e.target.value);
    $("volumeOut").textContent = `${e.target.value}%`;
  });
  $("volume").addEventListener("change", e => save({ soundVolume: Number(e.target.value), soundsDisabled: false }));

  document.querySelectorAll("#hideList .check").forEach(check => {
    check.addEventListener("click", () => save({ [check.dataset.key]: !state.settings[check.dataset.key] }));
  });
}

function save(patch) {
  state.settings = { ...state.settings, ...patch };
  chrome.storage.local.set({ settings: state.settings });
  renderSettings();
}

function renderSettings() {
  const s = state.settings;
  Object.entries(SWITCHES).forEach(([id, { key, invert }]) => {
    $(id).setAttribute("aria-checked", String(invert ? !s[key] : Boolean(s[key])));
  });

  const on = !s.extensionDisabled;
  $("master").classList.toggle("paused", !on);
  $("masterLabel").textContent = on ? "Chess Instead of Posts is on" : "Paused · LinkedIn shows as normal";
  const body = $("settingsBody");
  body.classList.toggle("paused", !on);
  body.inert = !on;

  selectRadio($("puzzleMode"), r => r.dataset.mode === (s.puzzleMode || "adaptive"));

  const muted = Boolean(s.soundsDisabled);
  $("sound").classList.toggle("muted", muted);
  $("mute").setAttribute("aria-pressed", String(muted));
  $("muteWaves").setAttribute("d", muted ? "m22 9-6 6M16 9l6 6" : "M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14");
  $("volume").value = s.soundVolume;
  $("volumeOut").textContent = muted ? "Off" : `${s.soundVolume}%`;

  document.querySelectorAll("#hideList .check").forEach(check => {
    check.setAttribute("aria-checked", String(Boolean(s[check.dataset.key])));
  });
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
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

function formatDuration(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function signed(n) {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0";
}
