(() => {
  const CACHE_KEY = "sg_last_settings_v2";

  const isActiveFeedPage = (url = window.location.href) => {
    const platformId = detectPlatformFromUrl(url);
    if (!platformId) return false;
    return isFeedRouteForPlatform(platformId, url);
  };

  const readCachedSettings = () => {
    try {
      const raw = window.sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      return mergeSettingsWithDefaults(JSON.parse(raw));
    } catch {
      return null;
    }
  };

  const writeCachedSettings = settings => {
    try {
      window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(mergeSettingsWithDefaults(settings)));
    } catch {
      // Ignore restricted sessionStorage environments
    }
  };

  const clearDocumentAttributes = () => {
    const root = document.documentElement;
    if (!root) return;
    root.removeAttribute("data-ciop-active");
    root.removeAttribute("data-ciop-platform");
    root.removeAttribute("data-ciop-hide-sidebars");
    root.removeAttribute("data-ciop-hide-shorts");
    root.removeAttribute("data-ciop-hide-composers");
    root.removeAttribute("data-ciop-hide-feed-entry");
    root.removeAttribute("data-ciop-hide-dropdown");
    root.removeAttribute("data-ciop-hide-aside");
    root.removeAttribute("data-ciop-hide-sidebar");
  };

  const applyDocumentAttributes = (settings, url = window.location.href) => {
    const root = document.documentElement;
    if (!root) return;

    const merged = mergeSettingsWithDefaults(settings);
    writeCachedSettings(merged);

    const platformId = detectPlatformFromUrl(url);
    if (!platformId || !isPlatformEnabled(merged, platformId) || isLoggedOutAuthPage(platformId)) {
      clearDocumentAttributes();
      return;
    }

    const onFeedRoute = isFeedRouteForPlatform(platformId, url);

    // Layer 2 (site-wide): platform identifier & distraction toggles apply on every route of enabled platforms
    root.setAttribute("data-ciop-platform", platformId);
    root.setAttribute("data-ciop-hide-sidebars", merged.hideSidebars ? "true" : "false");
    root.setAttribute("data-ciop-hide-shorts", merged.hideShortsAndStories ? "true" : "false");
    root.setAttribute("data-ciop-hide-composers", merged.hideComposersAndSort ? "true" : "false");

    // Layer 1 (home feed): active feed replacement flag
    if (onFeedRoute) {
      root.setAttribute("data-ciop-active", "true");
    } else {
      root.removeAttribute("data-ciop-active");
    }

    if (platformId === "linkedin") {
      const hideEntry = merged.hideComposersAndSort && merged.hideFeedEntry;
      const hideDrop = merged.hideComposersAndSort && merged.hideDropdown;
      const hideAside = merged.hideSidebars && merged.hideLayoutAside;
      const hideSide = merged.hideSidebars && merged.hideSidebar;
      root.setAttribute("data-ciop-hide-feed-entry", hideEntry ? "true" : "false");
      root.setAttribute("data-ciop-hide-dropdown", hideDrop ? "true" : "false");
      root.setAttribute("data-ciop-hide-aside", hideAside ? "true" : "false");
      root.setAttribute("data-ciop-hide-sidebar", hideSide ? "true" : "false");
    } else {
      root.removeAttribute("data-ciop-hide-feed-entry");
      root.removeAttribute("data-ciop-hide-dropdown");
      root.removeAttribute("data-ciop-hide-aside");
      root.removeAttribute("data-ciop-hide-sidebar");
    }
  };

  const platformId = detectPlatformFromUrl();
  if (platformId) {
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
    isActiveFeedPage,
    detectPlatformFromUrl,
    applyDocumentAttributes,
    clearDocumentAttributes,
    readCachedSettings,
  };
})();
