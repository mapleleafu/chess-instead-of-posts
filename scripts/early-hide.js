(() => {
  const CACHE_KEY = "ciop_last_settings_v1";

  const isLinkedInFeedPage = (url = window.location.href) => {
    try {
      const parsed = new URL(url, window.location.origin);
      if (!/(^|\.)linkedin\.com$/i.test(parsed.hostname)) return false;
      const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
      return pathname === "/feed";
    } catch {
      return false;
    }
  };

  const readCachedSettings = () => {
    try {
      const raw = window.sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return null;
    }
  };

  const writeCachedSettings = settings => {
    try {
      window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore restricted sessionStorage environments
    }
  };

  const clearDocumentAttributes = () => {
    const root = document.documentElement;
    if (!root) return;
    root.removeAttribute("data-ciop-active");
    root.removeAttribute("data-ciop-hide-feed-entry");
    root.removeAttribute("data-ciop-hide-dropdown");
    root.removeAttribute("data-ciop-hide-aside");
    root.removeAttribute("data-ciop-hide-sidebar");
  };

  const applyDocumentAttributes = (settings, url = window.location.href) => {
    const root = document.documentElement;
    if (!root) return;

    const merged = { ...DEFAULT_SETTINGS, ...settings };
    writeCachedSettings(merged);

    if (!isLinkedInFeedPage(url) || merged.extensionDisabled) {
      clearDocumentAttributes();
      return;
    }

    root.setAttribute("data-ciop-active", "true");
    root.setAttribute("data-ciop-hide-feed-entry", merged.hideFeedEntry ? "true" : "false");
    root.setAttribute("data-ciop-hide-dropdown", merged.hideDropdown ? "true" : "false");
    root.setAttribute("data-ciop-hide-aside", merged.hideLayoutAside ? "true" : "false");
    root.setAttribute("data-ciop-hide-sidebar", merged.hideSidebar ? "true" : "false");
  };

  if (isLinkedInFeedPage()) {
    const cached = readCachedSettings();
    applyDocumentAttributes(cached || DEFAULT_SETTINGS);
  } else {
    clearDocumentAttributes();
  }

  chrome.storage.local.get("settings", result => {
    if (chrome.runtime?.lastError) return;
    applyDocumentAttributes(result?.settings || DEFAULT_SETTINGS);
  });

  window.__CIOP__ = {
    isLinkedInFeedPage,
    applyDocumentAttributes,
    clearDocumentAttributes,
    readCachedSettings,
  };
})();
