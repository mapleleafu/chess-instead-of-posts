const LINKEDIN_FEED_SELECTORS = [
  '.scaffold-finite-scroll__content[data-finite-scroll-hotkey-context="FEED"]',
  ".scaffold-finite-scroll",
  '[componentkey*="container-update-list_mainFeed"]',
  '[componentkey*="FeedType_MAIN_FEED"]',
  '[data-testid="mainFeed"] [role="listitem"]',
  '[data-testid="mainFeed"] [role="progressbar"]',
].join(", ");

const LINKEDIN_FEED_SELECTOR = LINKEDIN_FEED_SELECTORS;
const LINKEDIN_FEED_ENTRY = ".share-box-feed-entry__closed-share-box";
const LINKEDIN_FEED_DROPDOWN = ".artdeco-dropdown:has(.feed-index-sort-border)";

const LAYOUT_ASIDE =
  '.scaffold-layout__aside, aside[aria-label="Aside"], aside[aria-label*="Aside" i], aside[aria-label*="LinkedIn News" i]';
const LAYOUT_SIDEBAR =
  '.scaffold-layout__sidebar, aside[aria-label="Sidebar"], aside[aria-label*="Sidebar" i]';
const POST_CLASS_NAME = LINKEDIN_FEED_SELECTORS;

const RELEASE_DATE = new Date("2025-08-01").getTime();
const DEFAULT_PUZZLE_RATING = 1500;
const DEBUG_MODE = false;

const DEFAULT_ENABLED_PLATFORMS = {
  linkedin: true,
  x: true,
  facebook: true,
  instagram: true,
  reddit: true,
  youtube: true,
  tiktok: true,
};

const DEFAULT_SETTINGS = {
  extensionDisabled: false,
  dailyPuzzlesDisabled: false,
  puzzleMode: "adaptive", // 'adaptive', 'daily'
  boardTheme: "club", // 'club', 'walnut', 'editorial'
  language: "auto", // 'auto' or Chrome Web Store locale code
  soundVolume: 30,
  soundsDisabled: false,
  autoZenMode: false,
  hideSidebars: true,
  hideShortsAndStories: true,
  hideComposersAndSort: true,
  hideFeedEntry: true,
  hideDropdown: true,
  hideLayoutAside: true,
  hideSidebar: true,
  enabledPlatforms: { ...DEFAULT_ENABLED_PLATFORMS },
};

const SOUND_PATHS = {
  Move: "static/sounds/Move.mp3",
  Capture: "static/sounds/Capture.mp3",
  Victory: "static/sounds/Victory.mp3",
  Error: "static/sounds/Error.mp3",
};

const TIER_THRESHOLDS = [
  { min: 0, max: 1199, icon: "🎯", color: "#94a3b8", name: "Beginner", key: "tierBeginner" },
  { min: 1200, max: 1399, icon: "🥉", color: "#cd7f32", name: "Novice", key: "tierNovice" },
  { min: 1400, max: 1599, icon: "🥈", color: "#c0c0c0", name: "Intermediate", key: "tierIntermediate" },
  { min: 1600, max: 1799, icon: "🥇", color: "#ffd700", name: "Advanced", key: "tierAdvanced" },
  { min: 1800, max: 1999, icon: "💎", color: "#b91c1c", name: "Expert", key: "tierExpert" },
  { min: 2000, max: 2199, icon: "⚔️", color: "#7c3aed", name: "Master", key: "tierMaster" },
  { min: 2200, max: 2399, icon: "🏆", color: "#0891b2", name: "International Master", key: "tierIM" },
  { min: 2400, max: Infinity, icon: "👑", color: "#dc2626", name: "Grandmaster", key: "tierGM" },
];

const DIFFICULTY_ICONS = {
  Beginner: "🌱",
  Easy: "⚡",
  Medium: "🔥",
  Hard: "💪",
  Expert: "🚀",
  Master: "🏆",
};
