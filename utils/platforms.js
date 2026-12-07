const SUPPORTED_PLATFORMS = [
  { id: "linkedin", name: "LinkedIn", homeUrl: "https://www.linkedin.com/feed/" },
  { id: "x", name: "X", homeUrl: "https://x.com/home" },
  { id: "facebook", name: "Facebook", homeUrl: "https://www.facebook.com/" },
  { id: "instagram", name: "Instagram", homeUrl: "https://www.instagram.com/" },
  { id: "reddit", name: "Reddit", homeUrl: "https://www.reddit.com/" },
  { id: "youtube", name: "YouTube", homeUrl: "https://www.youtube.com/" },
  { id: "tiktok", name: "TikTok", homeUrl: "https://www.tiktok.com/" },
];

const mergeSettingsWithDefaults = settings => {
  const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  merged.enabledPlatforms = {
    ...DEFAULT_ENABLED_PLATFORMS,
    ...(settings?.enabledPlatforms || {}),
  };
  return merged;
};

const detectPlatformFromUrl = (url = window.location.href) => {
  try {
    const parsed = new URL(url, window.location.origin);
    const host = parsed.hostname.toLowerCase();
    if (/(^|\.)linkedin\.com$/.test(host)) return "linkedin";
    if (/(^|\.)(x|twitter)\.com$/.test(host)) return "x";
    if (/(^|\.)facebook\.com$/.test(host)) return "facebook";
    if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
    if (/(^|\.)reddit\.com$/.test(host)) return "reddit";
    if (/(^|\.)youtube\.com$/.test(host)) return "youtube";
    if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
    return null;
  } catch {
    return null;
  }
};

const isFeedRouteForPlatform = (platformId, url = window.location.href) => {
  if (!platformId) return false;
  try {
    const parsed = new URL(url, window.location.origin);
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";

    switch (platformId) {
      case "linkedin":
        return pathname === "/feed";
      case "x":
        return pathname === "/home";
      case "facebook":
        return pathname === "/";
      case "instagram":
        return pathname === "/" || pathname === "/reels";
      case "reddit":
        return (
          pathname === "/" ||
          /^\/(best|hot|new|rising|top)$/i.test(pathname) ||
          /^\/r\/(popular|all)(\/(best|hot|new|rising|top))?$/i.test(pathname)
        );
      case "youtube":
        return pathname === "/";
      case "tiktok":
        return pathname === "/" || /^\/(foryou|following|explore)$/i.test(pathname);
      default:
        return false;
    }
  } catch {
    return false;
  }
};

const isPlatformEnabled = (settings, platformId) => {
  if (!platformId) return false;
  const merged = mergeSettingsWithDefaults(settings);
  if (merged.extensionDisabled) return false;
  return merged.enabledPlatforms[platformId] !== false;
};

const isLoggedOutAuthPage = platformId => {
  if (typeof document === "undefined" || !document.body) return false;
  if (platformId === "facebook") {
    const hasLogin = Boolean(
      document.querySelector('form[action*="login"], #login_form, input[data-testid="royal_email"], input[name="email"][type="text"]')
    );
    const hasFeed = Boolean(document.querySelector('[role="feed"], [data-pagelet="Feed"]'));
    return hasLogin && !hasFeed;
  }
  if (platformId === "instagram") {
    const hasLogin = Boolean(document.querySelector('form#loginForm, input[name="username"]'));
    const hasFeed = Boolean(document.querySelector("main article"));
    return hasLogin && !hasFeed;
  }
  return false;
};

const getPlatformMountTarget = platformId => {
  if (typeof document === "undefined") return null;

  switch (platformId) {
    case "linkedin": {
      const mainEl = document.querySelector("main");
      if (!mainEl) return null;
      const mainFeed = mainEl.querySelector('[data-testid="mainFeed"]');
      if (mainFeed && !mainFeed.matches('[componentkey*="container-update-list_mainFeed"]')) {
        return mainFeed;
      }
      const lazyContainer = mainEl.querySelector('[componentkey*="container-update-list_mainFeed"]');
      if (lazyContainer?.parentElement && mainEl.contains(lazyContainer.parentElement) && lazyContainer.parentElement !== mainEl) {
        return lazyContainer.parentElement;
      }
      return mainEl;
    }

    case "x":
      return document.querySelector('[data-testid="primaryColumn"]') || document.querySelector("main");

    case "facebook":
      return document.querySelector('div[role="main"]') || document.querySelector("main");

    case "instagram":
      return document.querySelector('main[role="main"]') || document.querySelector("main");

    case "reddit":
      return (
        document.querySelector("main#main-content") ||
        document.querySelector("main.main") ||
        document.querySelector("main") ||
        document.querySelector('div.content[role="main"]')
      );

    case "youtube":
      return (
        document.querySelector('ytd-browse[page-subtype="home"] #primary') ||
        document.querySelector('ytd-browse[page-subtype="home"]') ||
        document.querySelector("ytd-page-manager") ||
        document.querySelector("main")
      );

    case "tiktok":
      return (
        document.querySelector("#main-content-homepage_hot") ||
        document.querySelector("#main-content-homepage_follow") ||
        document.querySelector("#main-content-explore_page") ||
        document.querySelector('[data-e2e="recommend-list-item-container"]')?.parentElement ||
        document.querySelector("main") ||
        document.querySelector("#app")
      );

    default:
      return document.querySelector("main");
  }
};

const detectHostDarkSurface = () => {
  if (typeof document === "undefined") return false;
  const html = document.documentElement;
  if (
    html?.hasAttribute("dark") ||
    html?.getAttribute("data-theme") === "dark" ||
    html?.classList.contains("theme-dark") ||
    document.body?.classList.contains("dark-mode")
  ) {
    return true;
  }

  const parseBg = el => {
    if (!el) return null;
    const bg = getComputedStyle(el).backgroundColor;
    const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    if (alpha < 0.2) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  };

  const rgb = parseBg(document.body) || parseBg(document.documentElement);
  if (!rgb) return false;
  const luminance = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  return luminance < 115;
};
