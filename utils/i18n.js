(function initScrollGambitI18n(global) {
  function getUiLocale() {
    try {
      const raw =
        (typeof chrome !== "undefined" && chrome.i18n && typeof chrome.i18n.getUILanguage === "function"
          ? chrome.i18n.getUILanguage()
          : "") ||
        (typeof navigator !== "undefined" && navigator.language) ||
        "en";
      return String(raw).replace(/_/g, "-");
    } catch {
      return "en";
    }
  }

  function getUiDir() {
    try {
      if (typeof chrome !== "undefined" && chrome.i18n && typeof chrome.i18n.getMessage === "function") {
        if (chrome.i18n.getMessage("@@bidi_dir") === "rtl") return "rtl";
        const sample = chrome.i18n.getMessage("statusSolved") || "";
        if (/[\u0590-\u05FF\u0600-\u06FF]/.test(sample)) return "rtl";
      }
      if (/^(ar|he|iw|fa|ur)\b/i.test(getUiLocale())) return "rtl";
    } catch {}
    return "ltr";
  }

  function t(key, subs = [], fallback = "") {
    if (!key) return fallback;
    try {
      if (typeof chrome !== "undefined" && chrome.i18n && typeof chrome.i18n.getMessage === "function") {
        let normalizedSubs;
        if (Array.isArray(subs)) {
          if (subs.length > 0) {
            normalizedSubs = subs.map(s => String(s));
          }
        } else if (subs !== undefined && subs !== null && subs !== "") {
          normalizedSubs = [String(subs)];
        }
        const msg = normalizedSubs ? chrome.i18n.getMessage(key, normalizedSubs) : chrome.i18n.getMessage(key);
        if (msg) return msg;
      }
    } catch {}
    return fallback || key;
  }

  function applyI18n(root = document) {
    if (!root || typeof root.querySelectorAll !== "function") return;

    root.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      const msg = t(key, [], "");
      if (msg) el.textContent = msg;
    });

    root.querySelectorAll("[data-i18n-aria]").forEach(el => {
      const key = el.getAttribute("data-i18n-aria");
      const msg = t(key, [], "");
      if (msg) el.setAttribute("aria-label", msg);
    });

    root.querySelectorAll("[data-i18n-title]").forEach(el => {
      const key = el.getAttribute("data-i18n-title");
      const msg = t(key, [], "");
      if (msg) el.setAttribute("title", msg);
    });

    root.querySelectorAll("[data-i18n-tooltip]").forEach(el => {
      const key = el.getAttribute("data-i18n-tooltip");
      const msg = t(key, [], "");
      if (msg) el.setAttribute("data-tooltip", msg);
    });
  }

  let cachedLocale = null;
  let cachedMonths = null;
  let cachedWeekdays = null;
  let cachedShortDateFormatter = null;

  function ensureDateFormatters() {
    const locale = getUiLocale();
    if (cachedLocale === locale && cachedMonths && cachedWeekdays && cachedShortDateFormatter) {
      return;
    }
    cachedLocale = locale;

    const makeFormatter = options => {
      try {
        return new Intl.DateTimeFormat(locale, options);
      } catch {
        return new Intl.DateTimeFormat("en", options);
      }
    };

    const monthFmt = makeFormatter({ month: "short", timeZone: "UTC" });
    cachedMonths = Array.from({ length: 12 }, (_, idx) => monthFmt.format(new Date(Date.UTC(2025, idx, 15))));

    const weekdayFmt = makeFormatter({ weekday: "narrow", timeZone: "UTC" });
    // 2025-01-06 is Monday -> Mon..Sun
    cachedWeekdays = Array.from({ length: 7 }, (_, idx) => weekdayFmt.format(new Date(Date.UTC(2025, 0, 6 + idx))));

    cachedShortDateFormatter = makeFormatter({ month: "short", day: "numeric" });
  }

  function formatMonthShort(monthIndex) {
    ensureDateFormatters();
    return cachedMonths[monthIndex] || "";
  }

  function formatShortDate(date) {
    ensureDateFormatters();
    const d = date instanceof Date ? date : new Date(date);
    return cachedShortDateFormatter.format(d);
  }

  function formatWeekdayLetters() {
    ensureDateFormatters();
    return cachedWeekdays.slice();
  }

  const api = {
    t,
    applyI18n,
    getUiDir,
    getUiLocale,
    formatMonthShort,
    formatShortDate,
    formatWeekdayLetters,
  };

  global.ScrollGambitI18n = api;
  global.t = t;
  global.applyI18n = applyI18n;
})(typeof globalThis !== "undefined" ? globalThis : window);
