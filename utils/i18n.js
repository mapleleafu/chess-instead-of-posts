(function initScrollGambitI18n(global) {
  const SUPPORTED_LOCALES = [
    { code: "en", name: "English" },
    { code: "en_GB", name: "English (UK)" },
    { code: "en_US", name: "English (US)" },
    { code: "id", name: "Bahasa Indonesia" },
    { code: "ms", name: "Bahasa Melayu" },
    { code: "ca", name: "Català" },
    { code: "cs", name: "Čeština" },
    { code: "da", name: "Dansk" },
    { code: "de", name: "Deutsch" },
    { code: "et", name: "Eesti" },
    { code: "es", name: "Español" },
    { code: "es_419", name: "Español (Latinoamérica)" },
    { code: "fil", name: "Filipino" },
    { code: "fr", name: "Français" },
    { code: "hr", name: "Hrvatski" },
    { code: "it", name: "Italiano" },
    { code: "sw", name: "Kiswahili" },
    { code: "lv", name: "Latviešu" },
    { code: "lt", name: "Lietuvių" },
    { code: "hu", name: "Magyar" },
    { code: "nl", name: "Nederlands" },
    { code: "no", name: "Norsk" },
    { code: "pl", name: "Polski" },
    { code: "pt_BR", name: "Português (Brasil)" },
    { code: "pt_PT", name: "Português (Portugal)" },
    { code: "ro", name: "Română" },
    { code: "sk", name: "Slovenčina" },
    { code: "sl", name: "Slovenščina" },
    { code: "fi", name: "Suomi" },
    { code: "sv", name: "Svenska" },
    { code: "vi", name: "Tiếng Việt" },
    { code: "tr", name: "Türkçe" },
    { code: "el", name: "Ελληνικά" },
    { code: "bg", name: "Български" },
    { code: "ru", name: "Русский" },
    { code: "sr", name: "Српски" },
    { code: "uk", name: "Українська" },
    { code: "he", name: "עברית" },
    { code: "ar", name: "العربية" },
    { code: "fa", name: "فارسی" },
    { code: "am", name: "አማርኛ" },
    { code: "mr", name: "मराठी" },
    { code: "hi", name: "हिन्दी" },
    { code: "bn", name: "বাংলা" },
    { code: "gu", name: "ગુજરાતી" },
    { code: "ta", name: "தமிழ்" },
    { code: "te", name: "తెలుగు" },
    { code: "kn", name: "ಕನ್ನಡ" },
    { code: "ml", name: "മലയാളം" },
    { code: "th", name: "ไทย" },
    { code: "ja", name: "日本語" },
    { code: "zh_CN", name: "简体中文" },
    { code: "zh_TW", name: "繁體中文" },
    { code: "ko", name: "한국어" },
  ];

  const SUPPORTED_LOCALE_CODES = new Set(SUPPORTED_LOCALES.map(item => item.code));
  const RTL_LOCALES = new Set(["ar", "he", "fa"]);

  let overrideLocale = null;
  let overrideMessages = null;
  const localeCache = new Map();
  let loadSeq = 0;

  let cachedLocale = null;
  let cachedMonths = null;
  let cachedWeekdays = null;
  let cachedShortDateFormatter = null;

  function resetDateFormatters() {
    cachedLocale = null;
    cachedMonths = null;
    cachedWeekdays = null;
    cachedShortDateFormatter = null;
  }

  async function loadLanguageOverride(langCode = "auto") {
    const seq = ++loadSeq;
    const code = typeof langCode === "string" ? langCode.trim() : "auto";

    if (!code || code === "auto" || !SUPPORTED_LOCALE_CODES.has(code)) {
      overrideLocale = null;
      overrideMessages = null;
      resetDateFormatters();
      return "auto";
    }

    if (localeCache.has(code)) {
      if (seq !== loadSeq) return overrideLocale || "auto";
      overrideLocale = code;
      overrideMessages = localeCache.get(code);
      resetDateFormatters();
      return code;
    }

    try {
      const url = chrome.runtime.getURL(`_locales/${code}/messages.json`);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json = await response.json();
      localeCache.set(code, json);
      if (seq !== loadSeq) return overrideLocale || "auto";
      overrideLocale = code;
      overrideMessages = json;
      resetDateFormatters();
      return code;
    } catch {
      if (seq !== loadSeq) return overrideLocale || "auto";
      overrideLocale = null;
      overrideMessages = null;
      resetDateFormatters();
      return "auto";
    }
  }

  function getUiLocale() {
    if (overrideLocale) {
      return overrideLocale.replace(/_/g, "-");
    }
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
    if (overrideLocale) {
      return RTL_LOCALES.has(overrideLocale) ? "rtl" : "ltr";
    }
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

  function normalizeSubs(subs) {
    if (Array.isArray(subs)) {
      return subs.map(s => String(s));
    }
    if (subs !== undefined && subs !== null && subs !== "") {
      return [String(subs)];
    }
    return [];
  }

  function expandDollarSubs(str, normalizedSubs) {
    return str.replace(/\$\$|\$([1-9])/g, (match, digit) => {
      if (match === "$$") return "$";
      const idx = Number(digit) - 1;
      return idx < normalizedSubs.length ? normalizedSubs[idx] : "";
    });
  }

  function formatOverrideMessage(entry, normalizedSubs) {
    if (!entry || typeof entry.message !== "string") return "";
    const phMap = new Map();
    if (entry.placeholders && typeof entry.placeholders === "object") {
      for (const [name, spec] of Object.entries(entry.placeholders)) {
        if (spec && typeof spec.content === "string") {
          phMap.set(name.toLowerCase(), expandDollarSubs(spec.content, normalizedSubs));
        }
      }
    }
    return entry.message.replace(/\$\$|\$([A-Za-z0-9_@]+)\$|\$([1-9])/g, (match, name, digit) => {
      if (match === "$$") return "$";
      if (name) {
        const lower = name.toLowerCase();
        if (phMap.has(lower)) return phMap.get(lower);
        return match;
      }
      if (digit) {
        const idx = Number(digit) - 1;
        return idx < normalizedSubs.length ? normalizedSubs[idx] : "";
      }
      return match;
    });
  }

  function t(key, subs = [], fallback = "") {
    if (!key) return fallback;
    const normalizedSubs = normalizeSubs(subs);

    if (overrideMessages && Object.prototype.hasOwnProperty.call(overrideMessages, key)) {
      const formatted = formatOverrideMessage(overrideMessages[key], normalizedSubs);
      if (formatted) return formatted;
    }

    try {
      if (typeof chrome !== "undefined" && chrome.i18n && typeof chrome.i18n.getMessage === "function") {
        const msg = normalizedSubs.length > 0 ? chrome.i18n.getMessage(key, normalizedSubs) : chrome.i18n.getMessage(key);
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
    SUPPORTED_LOCALES,
    loadLanguageOverride,
    getOverrideLocale: () => overrideLocale || "auto",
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
