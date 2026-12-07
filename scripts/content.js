const boardState = {
  board: null,
  game: null,
  isBoardLocked: false,
  selectedSquare: null,
  dragStartedOnSelected: false,
  lastDropSelectAt: 0,
  lastDropSquare: null,
};

const puzzleState = {
  moves: null,
  id: null,
  fen: null,
  currentMoveIndex: 0,
  isPuzzleMode: true,
  isBonus: false,
  isReplay: false,
  startTime: null,
  hasIncorrectMoves: false,
  rating: null,
  ratingDeviation: null,
};

const userState = {
  rating: null,
  glickoRanking: null,
  isRatingUpdated: false,
  ratingChange: null,
  streak: 0,
};

const svgIcon = (paths, className = "btn-icon") =>
  `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;

const ICONS = {
  flip: svgIcon('<path d="M7 4v16M7 20l-4-4M7 20l4-4M17 20V4M17 4l-4 4M17 4l4 4"/>'),
  hint: svgIcon('<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2v.3h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/>'),
  next: svgIcon('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  zen: svgIcon('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
  up: svgIcon('<path d="M12 19V5M5 12l7-7 7 7"/>', ""),
  down: svgIcon('<path d="M12 5v14M19 12l-7 7-7-7"/>', ""),
  check: svgIcon('<path d="M20 6 9 17l-5-5"/>', ""),
  cross: svgIcon('<path d="M18 6 6 18M6 6l12 12"/>', ""),
  eye: svgIcon('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', ""),
  eyeOff: svgIcon(
    '<path d="M9.9 4.2A9.7 9.7 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6M14.1 14.1a3 3 0 0 1-4.2-4.2M2 2l20 20"/>',
    ""
  ),
};

const templates = {};

const loadTemplate = async templateName => {
  if (templates[templateName]) {
    return templates[templateName];
  }

  try {
    const response = await fetch(chrome.runtime.getURL(`templates/${templateName}.html`));
    const html = await response.text();
    templates[templateName] = html;
    return html;
  } catch (error) {
    console.log(`Failed to load template ${templateName}:`, error);
    return "";
  }
};

const renderTemplate = (template, data) => {
  let rendered = template;

  Object.keys(data).forEach(key => {
    const regex = new RegExp(`\\{\\{${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\}\\}`, "g");
    const value = data[key];
    rendered = rendered.replace(regex, value || "");
  });

  return rendered;
};

const runtimeState = {
  renderGeneration: 0,
  activeView: null, // null | 'puzzle' | 'completion'
  activePuzzleId: null,
  activePuzzleMode: null,
  manualPlayMode: null, // null | 'replay' | 'bonus'
  isSyncing: false,
  pendingSync: false,
  pendingForceRerender: false,
  lastHref: window.location.href,
  domSyncTimer: null,
  initiateTimer: null,
  opponentMoveTimer: null,
  incorrectMoveTimer: null,
  countdownInterval: null,
};

const getCurrentPlatform = () => detectPlatformFromUrl(window.location.href);

const checkSite = () => {
  const platformId = getCurrentPlatform();
  if (!platformId) return false;
  if (!isFeedRouteForPlatform(platformId, window.location.href)) return false;
  return !isLoggedOutAuthPage(platformId);
};

const applyDocumentAttributes = settings => {
  if (window.__CIOP__?.applyDocumentAttributes) {
    window.__CIOP__.applyDocumentAttributes(settings, window.location.href);
    return;
  }
  const root = document.documentElement;
  if (!root) return;
  const merged = mergeSettingsWithDefaults(settings);
  const platformId = getCurrentPlatform();
  if (!platformId || !checkSite() || !isPlatformEnabled(merged, platformId)) {
    clearDocumentAttributes();
    return;
  }
  root.setAttribute("data-ciop-active", "true");
  root.setAttribute("data-ciop-platform", platformId);
  if (platformId === "linkedin") {
    root.setAttribute("data-ciop-hide-feed-entry", merged.hideFeedEntry ? "true" : "false");
    root.setAttribute("data-ciop-hide-dropdown", merged.hideDropdown ? "true" : "false");
    root.setAttribute("data-ciop-hide-aside", merged.hideLayoutAside ? "true" : "false");
    root.setAttribute("data-ciop-hide-sidebar", merged.hideSidebar ? "true" : "false");
  }
};

const clearDocumentAttributes = () => {
  if (window.__CIOP__?.clearDocumentAttributes) {
    window.__CIOP__.clearDocumentAttributes();
    return;
  }
  const root = document.documentElement;
  if (!root) return;
  root.removeAttribute("data-ciop-active");
  root.removeAttribute("data-ciop-platform");
  root.removeAttribute("data-ciop-hide-feed-entry");
  root.removeAttribute("data-ciop-hide-dropdown");
  root.removeAttribute("data-ciop-hide-aside");
  root.removeAttribute("data-ciop-hide-sidebar");
};

const querySelectorSafe = (selector, root = document) => {
  try {
    return root.querySelector(selector);
  } catch {
    return null;
  }
};

const querySelectorAllSafe = (selector, root = document) => {
  try {
    return [...root.querySelectorAll(selector)];
  } catch {
    return [];
  }
};

const isInsideExtensionUI = element => {
  return Boolean(element?.closest?.("#chess-container, #zenMode, #help-warning-modal"));
};

const setCiopRole = (element, role) => {
  if (!element || isInsideExtensionUI(element)) return;
  if (element.querySelector?.("#chess-container")) return;
  if (element.getAttribute("data-ciop-role") !== role) {
    element.setAttribute("data-ciop-role", role);
  }
};

const clearCiopRoles = () => {
  querySelectorAllSafe("[data-ciop-role]").forEach(el => {
    el.removeAttribute("data-ciop-role");
  });
};

const clearActiveTimers = () => {
  if (runtimeState.initiateTimer) {
    clearTimeout(runtimeState.initiateTimer);
    runtimeState.initiateTimer = null;
  }
  if (runtimeState.opponentMoveTimer) {
    clearTimeout(runtimeState.opponentMoveTimer);
    runtimeState.opponentMoveTimer = null;
  }
  if (runtimeState.incorrectMoveTimer) {
    clearTimeout(runtimeState.incorrectMoveTimer);
    runtimeState.incorrectMoveTimer = null;
  }
  if (runtimeState.countdownInterval) {
    clearInterval(runtimeState.countdownInterval);
    runtimeState.countdownInterval = null;
  }
};

const getChessMountTarget = () => {
  return getPlatformMountTarget(getCurrentPlatform());
};

const findSafeCardWrapper = (element, stopBoundary, excludedElements = []) => {
  if (!element || !stopBoundary || !stopBoundary.contains(element)) return null;

  let current = element;
  while (current.parentElement && current.parentElement !== stopBoundary && current.parentElement !== document.body) {
    const parent = current.parentElement;
    if (
      parent.matches('[data-testid="mainFeed"], [componentkey*="container-update-list_mainFeed"], main, aside') ||
      parent.querySelector('#chess-container, [role="listitem"], [componentkey*="FeedType_MAIN_FEED"], aside')
    ) {
      break;
    }
    if (excludedElements.some(other => other && other !== element && parent.contains(other))) {
      break;
    }
    current = parent;
  }

  return current;
};

const findShareBoxTrigger = root => {
  const candidates = querySelectorAllSafe('button, a, [role="button"], [componentkey*="share" i], [data-view-name*="share" i]', root);
  return candidates.find(el => {
    if (isInsideExtensionUI(el) || el.closest("aside")) return false;
    const text = (el.innerText || el.textContent || "").trim();
    if (/^Start a post\b/i.test(text)) return true;
    const aria = el.getAttribute("aria-label") || "";
    return /^Start a post\b/i.test(aria);
  });
};

const findSortByTrigger = root => {
  const candidates = querySelectorAllSafe('[role="button"][aria-expanded], button[aria-expanded], button', root);
  return candidates.find(el => {
    if (isInsideExtensionUI(el) || el.closest("aside")) return false;
    const text = (el.innerText || el.textContent || "").trim();
    return /^Sort by\b/i.test(text);
  });
};

const tagRedditElements = onFeedRoute => {
  const mainEl = document.querySelector("main#main-content, main.main, main");

  // Tag logged-out signup card / Popular Communities / Related Posts sidebars that may lack stable IDs
  querySelectorAllSafe("aside, nav, section, div", document.body).forEach(el => {
    if (isInsideExtensionUI(el) || el.id === "chess-container" || el.hasAttribute("data-ciop-role")) return;
    if (mainEl && (el === mainEl || el.contains(mainEl))) return;
    if (el.querySelector("header, reddit-header-large, shreddit-post, #chess-container")) return;
    const text = (el.textContent || "").trim();
    if (!text || text.length > 1800) return;

    const isLeftPromo = /Join the most real place on the internet/i.test(text) && el.offsetWidth > 0 && el.offsetWidth < 420;
    const isRightAside = el.tagName === "ASIDE" && (/Popular Communities|Related Answers|More posts you may like/i.test(text) || el.offsetWidth < 420);
    if (isLeftPromo || isRightAside) {
      setCiopRole(el, "sidebar-distraction");
    }
  });

  if (mainEl && document.documentElement.getAttribute("data-ciop-hide-sidebars") === "true") {
    let ancestor = mainEl.parentElement;
    while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
      const cs = getComputedStyle(ancestor);
      const cols = cs.gridTemplateColumns && cs.gridTemplateColumns !== "none" ? cs.gridTemplateColumns.trim().split(/\s+/) : [];
      const hasMultiColGrid = (cs.display === "grid" || cs.display === "inline-grid") && cols.length > 1;
      const hasLeftSidebarOffset = parseFloat(cs.paddingLeft) >= 120 || parseFloat(cs.marginLeft) >= 120;
      if (hasMultiColGrid || hasLeftSidebarOffset) {
        if (ancestor.getAttribute("data-ciop-role") !== "reddit-layout-center") {
          ancestor.setAttribute("data-ciop-role", "reddit-layout-center");
        }
      }
      ancestor = ancestor.parentElement;
    }
  }

  if (onFeedRoute && mainEl) {
    // Hide the Best / Everywhere / View sort bar row right above the feed on Reddit home
    const sortEl = querySelectorSafe('shreddit-sort-dropdown, [slot="feed-controls"]', mainEl.parentElement || document);
    if (sortEl && !isInsideExtensionUI(sortEl)) {
      let row = sortEl;
      while (
        row.parentElement &&
        row.parentElement !== mainEl &&
        row.parentElement !== document.body &&
        !row.parentElement.querySelector("#chess-container, shreddit-feed, shreddit-post")
      ) {
        row = row.parentElement;
      }
      setCiopRole(row, "sort-bar");
    }
  }
};

const tagPlatformElements = () => {
  const root = document.documentElement;
  const platformId = getCurrentPlatform();
  if (!platformId || !root.hasAttribute("data-ciop-platform")) return;

  const onFeedRoute = root.getAttribute("data-ciop-active") === "true";

  if (platformId === "linkedin" && onFeedRoute) {
    tagLinkedInElements();
    return;
  }

  if (platformId === "reddit") {
    tagRedditElements(onFeedRoute);
    return;
  }

  if (platformId === "instagram" && onFeedRoute) {
    const mainEl = document.querySelector('main[role="main"]') || document.querySelector("main");
    if (!mainEl) return;
    [...mainEl.children].forEach(child => {
      if (isInsideExtensionUI(child) || child.id === "chess-container" || child.querySelector("#chess-container")) return;
      if (child.querySelector('form#loginForm, input[name="username"]')) return;
      setCiopRole(child, "feed-extra");
    });
    querySelectorAllSafe("video", mainEl).forEach(video => {
      try {
        video.muted = true;
        if (!video.paused) video.pause();
      } catch {}
    });
    return;
  }

  if (platformId === "tiktok" && onFeedRoute) {
    const target = getChessMountTarget();
    if (target) {
      [...target.children].forEach(child => {
        if (isInsideExtensionUI(child) || child.id === "chess-container" || child.querySelector("#chess-container")) return;
        setCiopRole(child, "feed-extra");
      });
    }
    querySelectorAllSafe("video", document.body).forEach(video => {
      if (isInsideExtensionUI(video)) return;
      try {
        video.muted = true;
        if (!video.paused) video.pause();
      } catch {}
    });
  }
};

const tagLinkedInElements = () => {
  if (!checkSite() || document.documentElement.getAttribute("data-ciop-active") !== "true") return;

  const mainEl = document.querySelector("main");
  if (!mainEl) return;

  const mainFeed = mainEl.querySelector('[data-testid="mainFeed"]');
  const lazyContainer = mainEl.querySelector('[componentkey*="container-update-list_mainFeed"]');
  const feedScope = mainFeed || lazyContainer?.parentElement || mainEl;

  const shareTrigger = findShareBoxTrigger(feedScope);
  const sortTrigger = findSortByTrigger(feedScope);

  if (shareTrigger) {
    const boundary = lazyContainer?.contains(shareTrigger) ? lazyContainer : mainFeed?.contains(shareTrigger) ? mainFeed : mainEl;
    const wrapper = findSafeCardWrapper(shareTrigger, boundary, [sortTrigger]);
    setCiopRole(wrapper || shareTrigger, "feed-entry");
  }

  if (sortTrigger) {
    const boundary = lazyContainer?.contains(sortTrigger) ? lazyContainer : mainFeed?.contains(sortTrigger) ? mainFeed : mainEl;
    const wrapper = findSafeCardWrapper(sortTrigger, boundary, [shareTrigger]);
    setCiopRole(wrapper || sortTrigger, "sort-dropdown");
  }

  if (lazyContainer) {
    [...lazyContainer.children].forEach(child => {
      if (isInsideExtensionUI(child) || child.id === "chess-container" || child.querySelector("#chess-container")) return;
      const role = child.getAttribute("data-ciop-role");
      if (role === "feed-entry" || role === "sort-dropdown") return;
      if (child.querySelector('[data-ciop-role="feed-entry"], [data-ciop-role="sort-dropdown"]')) return;
      setCiopRole(child, "feed-extra");
    });
  }

  // Hide standalone "Show more feed updates" / "See new posts" buttons inside the feed column
  const feedButtons = querySelectorAllSafe('button, [role="button"]', feedScope);
  feedButtons.forEach(btn => {
    if (isInsideExtensionUI(btn) || btn.closest("aside")) return;
    if (btn.closest('[data-ciop-role="feed-entry"], [data-ciop-role="sort-dropdown"], [data-ciop-role="feed-extra"]')) return;
    const text = (btn.innerText || btn.textContent || "").trim();
    if (/^(Show more feed updates|See new posts|New posts)$/i.test(text)) {
      const boundary = lazyContainer?.contains(btn) ? lazyContainer : mainFeed?.contains(btn) ? mainFeed : mainEl;
      const wrapper = findSafeCardWrapper(btn, boundary, [shareTrigger, sortTrigger]);
      setCiopRole(wrapper || btn, "feed-extra");
    }
  });

  // Fallback tagging for localized <aside> elements inside <main>
  const feedRect = feedScope !== mainEl ? feedScope.getBoundingClientRect() : null;
  if (feedRect && feedRect.width > 0) {
    querySelectorAllSafe("aside", mainEl).forEach(aside => {
      if (aside.matches(LAYOUT_ASIDE) || aside.matches(LAYOUT_SIDEBAR) || aside.hasAttribute("data-ciop-role")) return;
      const rect = aside.getBoundingClientRect();
      if (rect.width === 0) return;
      if (rect.right <= feedRect.left + 8) {
        setCiopRole(aside, "sidebar");
      } else if (rect.left >= feedRect.right - 8) {
        setCiopRole(aside, "aside");
      }
    });
  }
};

const teardownExtensionUI = ({ clearTags = true, resetManualMode = true } = {}) => {
  runtimeState.renderGeneration++;
  clearActiveTimers();

  const zenMode = document.getElementById("zenMode");
  if (zenMode) {
    zenMode.remove();
    document.body.style.overflow = "";
    if (zenKeyHandler) {
      document.removeEventListener("keydown", zenKeyHandler);
      zenKeyHandler = null;
    }
  }

  if (boardState.board) {
    try {
      boardState.board.destroy?.();
    } catch {
      // Ignore cleanup errors if board DOM was already removed
    }
    boardState.board = null;
  }

  const existingContainer = document.getElementById("chess-container");
  if (existingContainer) {
    existingContainer.remove();
  }

  const helpModal = document.getElementById("help-warning-modal");
  if (helpModal) {
    helpModal.remove();
  }

  const legacyRestoreStyle = document.getElementById("linkedin-feed-restore");
  if (legacyRestoreStyle) {
    legacyRestoreStyle.remove();
  }

  runtimeState.activeView = null;
  runtimeState.activePuzzleId = null;
  runtimeState.activePuzzleMode = null;
  if (resetManualMode) {
    runtimeState.manualPlayMode = null;
  }

  if (clearTags) {
    clearCiopRoles();
  }
};

const restoreLinkedInFeed = () => {
  clearDocumentAttributes();
  teardownExtensionUI({ clearTags: true });
};

const getMoveColor = () =>
  boardState.game.turn() === "w" ? t("colorWhite", [], "White") : t("colorBlack", [], "Black");

const initializeUserRating = async () => {
  userState.glickoRanking = new glicko2.Glicko2({
    tau: 0.5,
    rating: DEFAULT_PUZZLE_RATING,
    rd: 200,
    vol: 0.06,
  });

  const result = await chrome.storage.local.get("userRating");
  if (result.userRating) {
    const { rating, rd, volatility } = result.userRating;
    userState.rating = userState.glickoRanking.makePlayer(rating, rd, volatility);
  } else {
    userState.rating = userState.glickoRanking.makePlayer();
    await chrome.storage.local.set({ defaultUserRating: DEFAULT_PUZZLE_RATING });
    await saveUserRating();
  }
};

const saveUserRating = async () => {
  if (!userState.rating) return;

  const ratingData = {
    rating: userState.rating.getRating(),
    rd: userState.rating.getRd(),
    volatility: userState.rating.getVol(),
    lastUpdated: new Date().toISOString(),
  };

  await chrome.storage.local.set({ userRating: ratingData });
  userState.isRatingUpdated = true;
};

const updateUserRating = async isSolved => {
  if (!userState.rating || !userState.glickoRanking) return;

  const oldRating = userState.rating.getRating();

  // Create puzzle as opponent
  const puzzle = userState.glickoRanking.makePlayer(puzzleState.rating, puzzleState.ratingDeviation, 0.06);

  // Update ratings based on result
  const matches = [[userState.rating, puzzle, isSolved ? 1 : 0]];
  userState.glickoRanking.updateRatings(matches);

  const newRating = userState.rating.getRating();
  const ratingChange = newRating - oldRating;
  userState.ratingChange = Math.round(ratingChange);

  await saveUserRating();
  updateRatingDisplay(ratingChange);
};

const updateRatingDisplay = async (ratingChange = null) => {
  if (!userState.rating) return;

  if (ratingChange) {
    userState.ratingChange = Math.round(ratingChange);
  }

  await updateRatingCards();
};

const updateRatingCards = async (hideRatingChange = false) => {
  let ratingSection = document.getElementById("rating-cards");

  if (!ratingSection) {
    const container = document.getElementById("chess-container");
    if (!container) return;

    ratingSection = document.createElement("div");
    ratingSection.id = "rating-cards";

    const chessButtons = document.getElementById("chess-buttons");
    container.insertBefore(ratingSection, chessButtons);
  }

  const userRating = Math.round(userState.rating?.getRating() || 1500);
  const headerRatingEl = document.getElementById("sg-header-rating");
  if (headerRatingEl) {
    headerRatingEl.textContent = String(userRating);
  }
  const puzzleDiff = puzzleState.rating ? getPuzzleDifficulty(puzzleState.rating) : null;
  const userTier = getUserTier(userRating);

  const ratingDiff = puzzleState.rating ? puzzleState.rating - userRating : 0;
  const difficultyClass = ratingDiff > 200 ? "very-hard" : ratingDiff > 0 ? "harder" : ratingDiff > -200 ? "easier" : "very-easy";

  const ratingChangeHtml =
    userState.ratingChange && !hideRatingChange
      ? `<span class="rating-change ${userState.ratingChange > 0 ? "positive" : "negative"}">
         ${userState.ratingChange > 0 ? ICONS.up : ICONS.down}
         <span class="change-value">${userState.ratingChange > 0 ? "+" : "−"}${Math.abs(userState.ratingChange)}</span>
       </span>`
      : "";

  const template = await loadTemplate("rating-battle-card");
  ratingSection.innerHTML = renderTemplate(template, {
    difficultyClass,
    userRating,
    userRatingRd: Math.round(userState.rating.getRd()),
    userTierColor: userTier.color,
    userTierIcon: userTier.icon,
    userTierName: t(userTier.key, [], userTier.name),
    ratingChangeHtml,
    puzzleRating: Math.round(puzzleState.rating),
    puzzleDiffColor: puzzleDiff?.color || "",
    puzzleDiffLabel: puzzleDiff?.label || "",
    difficultyIcon: getDifficultyIcon(puzzleDiff?.key),
  });
  applyI18n(ratingSection);
};

const showPuzzleRating = async (hideRatingChange = false) => {
  await updateRatingCards(hideRatingChange);
};

const getPuzzleDifficulty = rating => {
  if (!rating) return { key: "Unrated", label: t("diffUnrated", [], "Unrated"), color: "#6b7280" };
  if (rating < 800) return { key: "Beginner", label: t("diffBeginner", [], "Beginner"), color: "#10b981" };
  if (rating < 1200) return { key: "Easy", label: t("diffEasy", [], "Easy"), color: "#22c55e" };
  if (rating < 1600) return { key: "Medium", label: t("diffMedium", [], "Medium"), color: "#f59e0b" };
  if (rating < 2000) return { key: "Hard", label: t("diffHard", [], "Hard"), color: "#ef4444" };
  if (rating < 2400) return { key: "Expert", label: t("diffExpert", [], "Expert"), color: "#dc2626" };
  return { key: "Master", label: t("diffMaster", [], "Master"), color: "#7c3aed" };
};

const getKingSquare = color => {
  const board = boardState.game.board();
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = board[rank][file];
      if (piece && piece.type === "k" && piece.color === color) {
        const files = "abcdefgh";
        const ranks = "87654321";
        return files[file] + ranks[rank];
      }
    }
  }
  return null;
};

const highlightSquare = (square, isHint = false) => {
  const squareEl = document.querySelector(`#board .square-${square}`);
  if (!squareEl) return;
  const hasPiece = squareEl.querySelector(".piece-417db") !== null;
  if (isHint) {
    highlightPossibleMoves(square);
    squareEl.classList.add("hint");
  } else {
    squareEl.classList.add(hasPiece ? "move-dest" : "piece-capture");
  }
};

const removeHighlights = () => {
  boardState.selectedSquare = null;
  document.querySelectorAll("#board .square-55d63").forEach(square => {
    square.classList.remove("move-dest", "piece-capture", "hint", "selected");
  });
};

const highlightLastMove = (from, to) => {
  removeLastMoveHighlight();
  [from, to].forEach(square => {
    const squareEl = document.querySelector(`#board .square-${square}`);
    if (squareEl) {
      squareEl.classList.add("last-move");
    }
  });
};

const removeLastMoveHighlight = () => {
  document.querySelectorAll("#board .square-55d63").forEach(square => {
    square.classList.remove("last-move");
  });
};

const handleCheckHighlights = () => {
  removeCheckHighlight();
  if (boardState.game.in_check()) {
    const kingSquare = getKingSquare(boardState.game.turn());
    kingSquare && highlightCheck(kingSquare);
  }
};

const highlightCheck = square => {
  const squareEl = document.querySelector(`#board .square-${square}`);
  if (squareEl) squareEl.classList.add("check");
};

const removeCheckHighlight = () => {
  document.querySelectorAll("#board .square-55d63").forEach(square => {
    square.classList.remove("check");
  });
};

const savePuzzleAttempt = async options => {
  if (puzzleState.isBonus || puzzleState.isReplay) return;
  const { isSolved = false, isFinished = false } = options || {};

  if (!userState.isRatingUpdated) {
    await updateUserRating(isSolved);
  } else {
    await showPuzzleRating(true);
  }

  chrome.storage.local.get("puzzleAttempts", result => {
    const attempts = result.puzzleAttempts || [];
    const existingIndex = attempts.findIndex(attempt => attempt.puzzleId === puzzleState.id);

    const attempt = {
      puzzleMoves: puzzleState.moves,
      puzzleFen: puzzleState.fen,
      puzzleId: puzzleState.id,
      puzzleRating: puzzleState.rating,
      puzzleRatingDeviation: puzzleState.ratingDeviation,
      timeSpentSeconds: (Date.now() - puzzleState.startTime) / 1000,
      isSolved,
      timestamp: new Date().toISOString(),
      isFinished: isSolved || isFinished,
      isUserRatingUpdated: userState.isRatingUpdated,
      ratingChange: userState.ratingChange,
      userRatingAfter: userState.rating.getRating(),
    };

    if (existingIndex === -1) {
      attempts.push(attempt);
    } else if ((isSolved || isFinished) && !attempts[existingIndex].isFinished) {
      attempts[existingIndex] = { ...attempts[existingIndex], ...attempt };
    }

    chrome.storage.local.set({ puzzleAttempts: attempts });
  });
};

const checkPuzzleSolved = async (fen, puzzleId) => {
  if (!fen || !puzzleId) return false;

  return new Promise(resolve => {
    chrome.storage.local.get("puzzleAttempts", result => {
      const attempts = result.puzzleAttempts || [];
      resolve(attempts.find(attempt => attempt.puzzleId === puzzleId || attempt.puzzleFen === fen));
    });
  });
};

const checkIsLastMove = () => {
  return puzzleState.currentMoveIndex === puzzleState.moves.length - 1;
};

const putMark = (square, correct = true, animate = true) => {
  const squareEl = document.querySelector(`#board .square-${square}`);
  if (!squareEl) return;

  const existingMark = squareEl.querySelector(".mark");
  if (existingMark) existingMark.remove();

  const mark = document.createElement("div");
  mark.className = "mark";
  mark.classList.add(correct ? "correct" : "incorrect");
  if (!animate) mark.classList.add("no-animation");
  mark.innerHTML = correct ? "✓" : "✗";

  squareEl.appendChild(mark);
};

const removeMarks = () => {
  document.querySelectorAll("#board .mark").forEach(mark => mark.remove());
};

const toggleLockBoard = (lockBoard = null) => {
  const chessPieces = document.querySelectorAll(".piece-417db");
  if (!chessPieces) return;

  boardState.isBoardLocked = lockBoard !== null ? lockBoard : !boardState.isBoardLocked;
  chessPieces.forEach(piece => {
    piece.style.pointerEvents = boardState.isBoardLocked ? "none" : "auto";
  });

  updateButtonStates();
};

const playSound = async soundName => {
  const settings = await getSettings();
  await audioManager.playSound(soundName, settings);
};

const updateBoardPosition = (fen, animate = true) => {
  boardState.board.position(fen, animate ? { animate: true } : false);
};

const updateStatus = (text, tone = "neutral") => {
  const status = document.getElementById("status");
  if (!status) return;

  status.textContent = text;
  status.dataset.tone = tone;
};

const updateTurnIndicator = color => {
  const dot = document.getElementById("sg-turn-dot");
  if (dot) {
    dot.dataset.turn = color === "Black" || color === "b" ? "b" : "w";
  }
};

const updateStatusText = () => {
  if (puzzleState.isPuzzleMode) return;

  const moveColor = getMoveColor();

  if (boardState.game.in_checkmate()) {
    updateStatus(t("gameOverCheckmate", [moveColor], `Game over, ${moveColor} is in checkmate.`));
  } else if (boardState.game.in_draw()) {
    updateStatus(t("gameOverDraw", [], "Game over, drawn position"));
  } else if (boardState.game.in_check()) {
    updateStatus(t("sideInCheck", [moveColor], `${moveColor} is in check.`));
  } else {
    updateStatus(
      boardState.game.turn() === "w" ? t("whiteToMove", [], "White to move") : t("blackToMove", [], "Black to move")
    );
  }
};

const loadPuzzlesFromCSV = async () => {
  const response = await fetch(chrome.runtime.getURL("static/puzzles.csv"));
  const csvText = await response.text();
  const lines = csvText
    .split("\n")
    .slice(1)
    .filter(line => line.trim());

  const puzzles = lines.map(line => {
    const [id, fen, moves, rating, ratingDeviation] = line.split(",");
    return {
      id,
      fen,
      moves,
      rating: parseInt(rating) || null,
      ratingDeviation: parseInt(ratingDeviation) || null,
    };
  });

  await chrome.storage.local.set({ puzzles, totalPuzzles: puzzles.length });

  return { puzzles, totalPuzzles: puzzles.length };
};

const computeCurrentStreak = attempts => {
  if (!Array.isArray(attempts) || attempts.length === 0) return 0;
  const DAY_MS = 86400000;
  const startOfDay = d => {
    const dt = new Date(d);
    dt.setHours(0, 0, 0, 0);
    return dt.getTime();
  };
  const solvedDays = new Set();
  attempts.forEach(a => {
    if (a?.isSolved && a.timestamp) solvedDays.add(startOfDay(a.timestamp));
  });
  let day = startOfDay(Date.now());
  if (!solvedDays.has(day)) day -= DAY_MS;
  let streak = 0;
  while (solvedDays.has(day)) {
    streak++;
    day -= DAY_MS;
  }
  return streak;
};

const showPostSolveBar = ({
  label = t("bonusSolved", [], "Bonus solved"),
  buttonLabel = t("nextBonus", [], "Next bonus"),
} = {}) => {
  const container = document.getElementById("chess-container");
  if (!container || container.querySelector(".sg-bonus-bar")) return;
  const bar = document.createElement("div");
  bar.className = "sg-bonus-bar";
  const labelSpan = document.createElement("span");
  labelSpan.textContent = label;
  const nextBtn = document.createElement("button");
  nextBtn.id = "nextBonusBtn";
  nextBtn.type = "button";
  nextBtn.className = "chess-btn";
  nextBtn.textContent = buttonLabel;
  bar.append(labelSpan, nextBtn);
  const buttons = document.getElementById("chess-buttons");
  container.insertBefore(bar, buttons);
  nextBtn.addEventListener("click", async () => {
    const settings = await getSettings();
    await startBonusPuzzle(settings);
  });
};

const initiatePuzzle = () => {
  if (!puzzleState.moves || puzzleState.moves.length === 0) return;

  const generation = runtimeState.renderGeneration;
  const isPlayerWhite = boardState.game.turn() === "b";
  toggleLockBoard(true);
  updateTurnIndicator(isPlayerWhite ? "w" : "b");
  updateStatus(isPlayerWhite ? t("whiteToMove", [], "White to move") : t("blackToMove", [], "Black to move"));

  if (runtimeState.initiateTimer) {
    clearTimeout(runtimeState.initiateTimer);
  }

  runtimeState.initiateTimer = setTimeout(() => {
    runtimeState.initiateTimer = null;
    if (generation !== runtimeState.renderGeneration || !document.getElementById("chess-container")) return;
    makeOpponentMove(puzzleState.moves[0]);
    toggleLockBoard(false);
  }, 700);
};

const makeOpponentMove = moveString => {
  if (!moveString) return;

  const from = moveString.slice(0, 2);
  const to = moveString.slice(2, 4);
  executeMove(from, to, true);
  puzzleState.currentMoveIndex++;

  updateButtonStates();
};

const validateUserMove = move => {
  const expectedMove = puzzleState.moves[puzzleState.currentMoveIndex];
  const userMoveString = move.from + move.to;

  if (userMoveString === expectedMove) {
    putMark(move.to, true);
    puzzleState.currentMoveIndex++;
    updateButtonStates();

    if (puzzleState.currentMoveIndex >= puzzleState.moves.length) {
      playConfettiEffect();
      playSound("Victory");
      updateStatus(t("statusSolved", [], "Solved"), "success");
      puzzleState.isPuzzleMode = false;
      toggleLockBoard(false);
      toggleZenModeManually(false);
      if (puzzleState.isBonus) {
        showPostSolveBar({
          label: t("bonusSolved", [], "Bonus solved"),
          buttonLabel: t("nextBonus", [], "Next bonus"),
        });
      } else if (puzzleState.isReplay) {
        showPostSolveBar({
          label: t("replaySolved", [], "Replay solved"),
          buttonLabel: t("bonusPuzzle", [], "Bonus puzzle"),
        });
      } else if (!puzzleState.hasIncorrectMoves) {
        savePuzzleAttempt({ isSolved: true });
      }
      return true;
    }

    updateStatus(t("statusBestMove", [], "Best move"), "success");
    const generation = runtimeState.renderGeneration;
    if (runtimeState.opponentMoveTimer) {
      clearTimeout(runtimeState.opponentMoveTimer);
    }
    runtimeState.opponentMoveTimer = setTimeout(() => {
      runtimeState.opponentMoveTimer = null;
      if (generation !== runtimeState.renderGeneration || !document.getElementById("chess-container")) return;
      makeOpponentMove(puzzleState.moves[puzzleState.currentMoveIndex]);
    }, 500);
    return true;
  } else {
    playSound("Error");
    putMark(move.to, false);
    updateStatus(t("statusTryAgain", [], "Try again"), "error");

    if (!puzzleState.hasIncorrectMoves) {
      puzzleState.hasIncorrectMoves = true;
      savePuzzleAttempt({ isSolved: false });
    }
    return false;
  }
};

const handleIncorrectMove = (move, originalHighlights) => {
  const generation = runtimeState.renderGeneration;
  toggleLockBoard(true);
  highlightLastMove(move.from, move.to);

  if (runtimeState.incorrectMoveTimer) {
    clearTimeout(runtimeState.incorrectMoveTimer);
  }

  runtimeState.incorrectMoveTimer = setTimeout(() => {
    runtimeState.incorrectMoveTimer = null;
    if (generation !== runtimeState.renderGeneration || !document.getElementById("chess-container")) return;
    boardState.game.undo();
    updateBoardPosition(boardState.game.fen());
    removeMarks();
    removeHighlights();
    removeLastMoveHighlight();
    highlightLastMove(...originalHighlights);
    handleCheckHighlights();
    updateStatusText();
    toggleLockBoard(false);
  }, 1000);
};

const executeMove = (from, to, animate = true) => {
  removeHighlights();
  const move = boardState.game.move({ from, to, promotion: "q" });
  if (!move) return null;

  move.captured ? playSound("Capture") : playSound("Move");

  removeMarks();

  if (animate) {
    updateBoardPosition(boardState.game.fen(), true);
  }

  handleCheckHighlights();
  highlightLastMove(from, to);
  updateStatusText();

  return move;
};

const makeMove = (from, to, options = {}) => {
  if (!document.getElementById("chess-container")) return "snapback";
  const { isUserMove = false, animate = true } = options;

  const originalHighlights = getHighlightedSquares();
  const move = executeMove(from, to, animate);
  if (!move) return "snapback";

  if (puzzleState.isPuzzleMode && isUserMove) {
    toggleLockBoard(true);
    const isCorrect = validateUserMove(move);

    if (!isCorrect) {
      handleIncorrectMove(move, originalHighlights);
      return;
    }

    toggleLockBoard(false);
  }

  return;
};

const onDragStart = (square, piece) => {
  if (boardState.game.game_over() || boardState.isBoardLocked) return false;

  // Only pick up pieces for the side to move
  if ((boardState.game.turn() === "w" && piece.search(/^b/) !== -1) || (boardState.game.turn() === "b" && piece.search(/^w/) !== -1)) {
    return false;
  }

  boardState.dragStartedOnSelected = boardState.selectedSquare === square;
  boardState.selectedSquare = null;
  highlightPossibleMoves(square);
  return true;
};

const attachClickToMove = () => {
  const boardEl = document.getElementById("board");
  if (!boardEl || boardEl.dataset.clickBound === "true") return;
  boardEl.dataset.clickBound = "true";

  boardEl.addEventListener("click", e => {
    if (!boardState.game || boardState.isBoardLocked || boardState.game.game_over()) return;
    const squareEl = e.target.closest?.(".square-55d63");
    if (!squareEl) return;
    const match = squareEl.className.match(/square-([a-h][1-8])/);
    if (!match) return;
    const clickedSquare = match[1];
    if (clickedSquare === boardState.lastDropSquare && Date.now() - boardState.lastDropSelectAt < 80) return;

    if (boardState.selectedSquare) {
      if (boardState.selectedSquare === clickedSquare) {
        removeHighlights();
        return;
      }

      const legalMoves = boardState.game.moves({ square: boardState.selectedSquare, verbose: true });
      const isLegalTarget = legalMoves.some(m => m.to === clickedSquare);
      if (isLegalTarget) {
        const from = boardState.selectedSquare;
        removeHighlights();
        makeMove(from, clickedSquare, { isUserMove: true, animate: true });
        return;
      }
    }

    const piece = boardState.game.get(clickedSquare);
    if (piece && piece.color === boardState.game.turn()) {
      highlightPossibleMoves(clickedSquare);
      boardState.selectedSquare = clickedSquare;
      squareEl.classList.add("selected");
    } else {
      removeHighlights();
    }
  });
};

const highlightPossibleMoves = square => {
  if (boardState.isBoardLocked || boardState.game.game_over()) return;

  removeHighlights();

  const moves = boardState.game.moves({ square, verbose: true });
  if (!moves.length) return;

  moves.forEach(move => highlightSquare(move.to));
};

const onDrop = (from, to) => {
  if (boardState.game.game_over() || boardState.isBoardLocked) return "snapback";

  // Clicking own piece without dragging toggles click-to-move selection
  if (from === to) {
    const wasSelected = boardState.dragStartedOnSelected;
    boardState.dragStartedOnSelected = false;
    boardState.lastDropSelectAt = Date.now();
    boardState.lastDropSquare = from;
    if (wasSelected) {
      removeHighlights();
    } else {
      highlightPossibleMoves(from);
      boardState.selectedSquare = from;
      document.querySelector(`#board .square-${from}`)?.classList.add("selected");
    }
    return "snapback";
  }

  boardState.dragStartedOnSelected = false;
  if (to === "offboard") {
    removeHighlights();
    return "snapback";
  }

  const result = makeMove(from, to, { isUserMove: true, animate: false });
  return result === "snapback" ? "snapback" : undefined;
};

const onSnapEnd = () => {
  updateBoardPosition(boardState.game.fen(), false);
};

const getHighlightedSquares = () => {
  const squares = [];
  document.querySelectorAll("#board .last-move").forEach(square => {
    const match = square.className.match(/square-([a-h][1-8])/);
    if (match) squares.push(match[1]);
  });
  return squares;
};

const getMarksOnSquares = () => {
  const marks = {};
  document.querySelectorAll("#board .mark").forEach(mark => {
    const match = mark.parentElement.className.match(/square-([a-h][1-8])/);
    if (match) {
      marks[match[1]] = mark.classList.contains("correct") ? "correct" : "incorrect";
    }
  });
  return marks;
};

const formatPuzzleDuration = secs => {
  if (!secs && secs !== 0) return "—";
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r}s`;
  return `${m}m ${r.toString().padStart(2, "0")}s`;
};

const createCompletionMessage = async (puzzle, mutationDetected) => {
  const mountTarget = getChessMountTarget();
  if (!mountTarget) return;

  removeExistingElements();
  const renderGen = runtimeState.renderGeneration;
  injectStyles();

  const container = document.createElement("div");
  container.id = "chess-container";
  container.dir = typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.getUiDir() : "ltr";
  container.dataset.surfaceTheme = detectHostDarkSurface() ? "dark" : "light";
  applyContainerStyles(container);
  container.classList.add("completion-container");

  const difficulty = getPuzzleDifficulty(puzzle.puzzleRating);
  const userRating = Math.round(userState.rating?.getRating() || 1500);
  const isSuccess = !!puzzle?.isSolved;
  const timeSpent = formatPuzzleDuration(puzzle?.timeSpentSeconds);
  const ratingDelta = puzzle?.ratingChange ? Math.round(puzzle.ratingChange) : null;
  const userTier = getUserTier(userRating);

  const statusIcon = isSuccess ? ICONS.check : ICONS.cross;
  const statusTitle = isSuccess ? t("puzzleSolved", [], "Puzzle Solved") : t("puzzleMissed", [], "Puzzle Missed");
  const puzzleRatingRounded = Math.round(puzzle.puzzleRating) || "—";
  const streakSub = userState.streak > 0 ? t("streakLabel", [userState.streak], `${userState.streak}d streak`) : "";

  const ratingDeltaHtml =
    ratingDelta !== null
      ? `<span class="delta-chip ${ratingDelta >= 0 ? "delta-up" : "delta-down"}">${ratingDelta >= 0 ? "+" + ratingDelta : "−" + Math.abs(ratingDelta)}</span>`
      : "";

  const template = await loadTemplate("completion-message");
  if (renderGen !== runtimeState.renderGeneration || !checkSite()) return;
  container.innerHTML = renderTemplate(template, {
    logoUrl: chrome.runtime.getURL("static/images/icons/logo-small.svg"),
    statusClass: isSuccess ? "success" : "failed",
    statusIcon,
    statusTitle,
    userRating,
    userTierColor: userTier.color,
    userTierIcon: userTier.icon,
    userTierName: t(userTier.key, [], userTier.name),
    ratingDeltaHtml,
    puzzleRating: puzzleRatingRounded,
    difficultyColor: difficulty.color,
    difficultyLabel: difficulty.label,
    timeSpent,
    streakSub,
  });
  applyI18n(container);

  mountTarget.appendChild(container);
  runtimeState.activeView = "completion";

  updateNextPuzzleCountdown();
  runtimeState.countdownInterval = setInterval(updateNextPuzzleCountdown, 1000);

  function updateNextPuzzleCountdown() {
    const el = document.getElementById("nextInfo");
    if (!el) {
      if (runtimeState.countdownInterval) {
        clearInterval(runtimeState.countdownInterval);
        runtimeState.countdownInterval = null;
      }
      return;
    }
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const tomorrow = new Date(now);
    tomorrow.setHours(24, 0, 0, 0);
    const diff = Math.max(0, Math.floor((tomorrow - now) / 1000));
    const elapsedPct = Math.min(100, Math.max(0, ((now - startOfToday) / 86400000) * 100));
    const fillEl = document.getElementById("sg-countdown-fill");
    if (fillEl) {
      fillEl.style.width = `${elapsedPct.toFixed(1)}%`;
    }
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    const timeStr = `${h}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
    el.textContent = t("nextIn", [timeStr], `Next in ${timeStr}`);
    if (diff === 0 && runtimeState.countdownInterval) {
      clearInterval(runtimeState.countdownInterval);
      runtimeState.countdownInterval = null;
    }
  }

  const solveAgainBtn = container.querySelector("#solveAgainBtn");
  if (solveAgainBtn) {
    solveAgainBtn.addEventListener("click", async () => {
      runtimeState.manualPlayMode = "replay";
      const settings = await getSettings();
      await setupPuzzle(puzzle, settings, true, { isBonus: false, isReplay: true });
    });
  }

  const bonusBtn = container.querySelector("#bonusPuzzleBtn");
  if (bonusBtn) {
    bonusBtn.addEventListener("click", async () => {
      runtimeState.manualPlayMode = "bonus";
      const settings = await getSettings();
      await startBonusPuzzle(settings);
    });
  }
};

const startBonusPuzzle = async settings => {
  runtimeState.manualPlayMode = "bonus";
  const puzzles = await ensurePuzzlesLoaded();
  if (!puzzles?.length) return;
  const target = userState.rating?.getRating() || DEFAULT_PUZZLE_RATING;
  const candidates = puzzles.filter(p => p.id !== puzzleState.id && p.rating && Math.abs(p.rating - target) <= 220);
  const pool = candidates.length > 0 ? candidates : puzzles;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  await setupPuzzle(formatPuzzle(picked), settings, true, { isBonus: true, isReplay: false });
};

const playConfettiEffect = () => {
  const boardEl = document.getElementById("board");
  if (!boardEl) return;

  if (getComputedStyle(boardEl).position === "static") {
    boardEl.style.position = "relative";
  }

  let overlay = boardEl.querySelector("#confetti-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "confetti-overlay";
    overlay.style.position = "absolute";
    overlay.style.inset = "0";
    overlay.style.pointerEvents = "none";
    overlay.style.overflow = "visible";
    overlay.style.zIndex = "10000";
    boardEl.appendChild(overlay);
  }

  const COUNT = 42;
  for (let i = 0; i < COUNT; i++) {
    const piece = document.createElement("div");
    piece.className = "board-confetti";
    const hue = 180 + Math.floor(Math.random() * 160); // broader color range
    const size = 6 + Math.random() * 6;
    piece.style.width = `${size}px`;
    piece.style.height = `${size * 1.4}px`;
    piece.style.left = Math.random() * 100 + "%";
    piece.style.top = "0%";
    piece.style.background = `hsl(${hue} 80% 55%)`;
    piece.style.opacity = (0.55 + Math.random() * 0.45).toString();
    piece.style.animationDelay = (Math.random() * 0.4).toFixed(2) + "s";
    piece.style.animationDuration = (2 + Math.random() * 1.6).toFixed(2) + "s";
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    overlay.appendChild(piece);
  }

  setTimeout(() => {
    overlay?.remove();
  }, 4000);
};

const applyContainerStyles = container => {
  container.style.cssText = "";
};

const createChessboard = async (fenCode, settings = {}) => {
  const mountTarget = getChessMountTarget();
  if (!mountTarget) return false;

  removeExistingElements();

  const ChessConstructor = typeof Chess !== "undefined" ? Chess : window.Chess;
  if (!ChessConstructor || typeof window.Chessboard === "undefined") {
    const generation = runtimeState.renderGeneration;
    setTimeout(() => {
      if (generation === runtimeState.renderGeneration && checkSite()) {
        syncPage({ forceRerender: true });
      }
    }, 500);
    return false;
  }

  const container = createBoardContainer(settings);
  if (DEBUG_MODE) await createDebugButtons(container);
  injectStyles();
  mountTarget.appendChild(container);

  initializeGame(fenCode);
  setupBoard(fenCode);
  attachClickToMove();
  attachEventListeners();
  updateButtonStates();
  runtimeState.activeView = "puzzle";
  return true;
};

const createDebugButtons = async container => {
  const template = await loadTemplate("debug-buttons");
  const debugDiv = document.createElement("div");
  debugDiv.innerHTML = template;

  container.appendChild(debugDiv);

  const logStateBtn = debugDiv.querySelector("#logStateBtn");
  const resetAttemptsBtn = debugDiv.querySelector("#resetAttemptsBtn");
  const removeDebugBtn = debugDiv.querySelector("#removeDebugBtn");
  const generateDataBtn = debugDiv.querySelector("#generateDataBtn");

  if (logStateBtn) {
    logStateBtn.addEventListener("click", () => {
      console.log("~ boardState: ", { ...boardState });
      console.log("~ puzzleState: ", { ...puzzleState });
      console.log("~ userState: ", { ...userState });
    });
  }

  if (resetAttemptsBtn) {
    resetAttemptsBtn.addEventListener("click", async () => {
      await chrome.storage.local.remove("puzzleAttempts");
      puzzleState.hasIncorrectMoves = false;
      userState.isRatingUpdated = false;
      console.log("~ Puzzle attempts deleted.");

      await chrome.storage.local.remove("userRating");
      userState.rating = null;
    });
  }

  if (generateDataBtn) {
    generateDataBtn.addEventListener("click", async () => {
      try {
        const { puzzles, finalRating } = await generatePuzzleDataSet(200);

        await chrome.storage.local.set({ puzzleAttempts: puzzles });
        await chrome.storage.local.get("userRating", result => {
          const updatedUserRating = { ...result.userRating, rating: finalRating };
          chrome.storage.local.set({ userRating: updatedUserRating });
        });

        console.log(`✅ Generated and saved ${puzzles.length} test puzzle attempts`);
        generateDataBtn.textContent = "✅ Generated!";

        setTimeout(() => {
          generateDataBtn.textContent = "Generate Test Data";
        }, 2000);
      } catch (error) {
        console.log("Failed to generate test data:", error);
        generateDataBtn.textContent = "❌ Failed";

        setTimeout(() => {
          generateDataBtn.textContent = "Generate Test Data";
        }, 2000);
      }
    });
  }

  if (removeDebugBtn) {
    removeDebugBtn.addEventListener("click", async () => {
      debugDiv.remove();
    });
  }
};

const removeExistingElements = () => {
  teardownExtensionUI({ clearTags: false, resetManualMode: false });
};

const createBoardContainer = (settings = {}) => {
  const container = document.createElement("div");
  container.id = "chess-container";
  container.dir = typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.getUiDir() : "ltr";
  container.dataset.boardTheme = settings.boardTheme || DEFAULT_SETTINGS.boardTheme;
  container.dataset.surfaceTheme = detectHostDarkSurface() ? "dark" : "light";

  const logoUrl = chrome.runtime.getURL("static/images/icons/logo-small.svg");
  const currentRating = Math.round(userState.rating?.getRating() || DEFAULT_PUZZLE_RATING);
  const metaParts = [];
  if (puzzleState.isBonus) metaParts.push(`<span class="sg-meta-item sg-meta-bonus" data-i18n="modeBonus">Bonus</span>`);
  else if (puzzleState.isReplay) metaParts.push(`<span class="sg-meta-item" data-i18n="modeReplay">Replay</span>`);
  if (userState.streak > 0) metaParts.push(`<span class="sg-meta-item num" id="sg-header-streak" data-i18n-title="kpiStreak"></span>`);
  metaParts.push(`<span class="sg-meta-item sg-meta-rating num" id="sg-header-rating" data-i18n-title="labelRating">${currentRating}</span>`);

  container.innerHTML = `
    <div class="sg-header">
      <div class="sg-brand">
        <img class="sg-brand-mark" src="${logoUrl}" alt="" />
        <span class="sg-brand-name" data-i18n="extName">The Scroll Gambit</span>
      </div>
      <div class="sg-header-meta">${metaParts.join('<span class="sg-meta-sep" aria-hidden="true">·</span>')}</div>
    </div>
    <div class="sg-status-bar">
      <div class="sg-turn-group">
        <span class="sg-turn-dot" id="sg-turn-dot" data-turn="w" aria-hidden="true"></span>
        <div id="status" role="status"></div>
      </div>
    </div>
    <div class="sg-board-stage">
      <div class="sg-board-mat">
        <div id="board"></div>
      </div>
    </div>
    <div id="chess-buttons">
      <div class="sg-btn-group">
        <button id="flipBtn" type="button" class="chess-btn" data-tooltip="Flip board" data-i18n-tooltip="tipFlip">
          ${ICONS.flip}<span data-i18n="btnFlip">Flip</span>
        </button>
        <button id="zenBtn" type="button" class="chess-btn" data-tooltip="Enter distraction-free zen mode" data-i18n-tooltip="tipZen">
          ${ICONS.zen}<span data-i18n="btnZen">Zen</span>
        </button>
      </div>
      <div class="sg-btn-group">
        <button id="hintBtn" type="button" class="chess-btn chess-btn--help" data-tooltip="Get a hint for the next move" data-i18n-tooltip="tipHint">
          ${ICONS.hint}<span data-i18n="btnHint">Hint</span>
        </button>
        <button id="viewNextBtn" type="button" class="chess-btn chess-btn--help" data-tooltip="Show the next move in the solution" data-i18n-tooltip="tipSolution">
          ${ICONS.next}<span data-i18n="btnSolution">Solution</span>
        </button>
      </div>
    </div>
  `;

  const streakEl = container.querySelector("#sg-header-streak");
  if (streakEl) {
    streakEl.textContent = t("streakDays", [userState.streak], `${userState.streak}d`);
  }
  applyI18n(container);

  return container;
};

const injectStyles = () => {
  if (document.getElementById("chess-dynamic-vars")) return;
  const style = document.createElement("style");
  style.id = "chess-dynamic-vars";
  style.textContent = `:root { --chess-green:#22c55e; --chess-red:#ef4444; }`;
  document.head.appendChild(style);
};

const initializeGame = fenCode => {
  const ChessConstructor = Chess || window.Chess;
  boardState.game = new ChessConstructor();
  boardState.game.load(fenCode);
};

const setupBoard = fenCode => {
  const orientation = fenCode.includes(" w ") ? "black" : "white";

  const config = {
    draggable: true,
    position: boardState.game.fen(),
    onDragStart,
    onDrop,
    snapbackSpeed: 0,
    onSnapEnd,
    orientation,
    pieceTheme: piece => chrome.runtime.getURL(`static/images/chessPieces/${piece}.png`),
  };

  boardState.board = window.Chessboard("board", config);
};

const attachEventListeners = () => {
  const addButtonFeedback = (buttonId, handler, options = {}) => {
    const { feedbackType = "pulse", showLoading = false } = options;

    const button = document.getElementById(buttonId);
    if (!button) return;

    button.addEventListener("click", async e => {
      if (button.classList.contains("loading") || button.classList.contains("disabled")) {
        return;
      }

      if (showLoading) {
        button.classList.add("loading");
        const originalText = button.innerHTML;

        button.classList.add(feedbackType);

        if (navigator.vibrate) {
          navigator.vibrate(10);
        }

        try {
          await handler(e);
        } catch (error) {
          button.classList.remove("loading", feedbackType);
          button.classList.add("error-shake");
          setTimeout(() => button.classList.remove("error-shake"), 500);
          throw error;
        } finally {
          button.classList.remove("loading", feedbackType);
          button.innerHTML = originalText;
        }
      } else {
        button.classList.add(feedbackType);

        if (navigator.vibrate) {
          navigator.vibrate(10);
        }

        try {
          await handler(e);
        } catch (error) {
          button.classList.remove(feedbackType);
          button.classList.add("error-shake");
          setTimeout(() => button.classList.remove("error-shake"), 500);
          throw error;
        }

        setTimeout(() => {
          button.classList.remove(feedbackType);
        }, 850);
      }
    });

    button.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        button.click();
      }
    });

    button.addEventListener("mousedown", e => {
      e.preventDefault();
    });
  };

  addButtonFeedback("flipBtn", flipBoard, {
    feedbackType: "pulse",
  });

  addButtonFeedback("zenBtn", toggleZenMode, {
    feedbackType: "pulse",
  });

  addButtonFeedback("hintBtn", hintMove, {
    feedbackType: "success-glow",
    showLoading: true,
  });

  addButtonFeedback("viewNextBtn", viewNextMove, {
    feedbackType: "success-glow",
    showLoading: true,
  });
};

const updateButtonStates = () => {
  const hintBtn = document.getElementById("hintBtn");
  const viewNextBtn = document.getElementById("viewNextBtn");
  const flipBtn = document.getElementById("flipBtn");
  const zenBtn = document.getElementById("zenBtn");

  if (!hintBtn || !viewNextBtn || !flipBtn || !zenBtn) return;

  const canShowHint = puzzleState.isPuzzleMode && puzzleState.currentMoveIndex < puzzleState.moves.length && !boardState.isBoardLocked;
  const canViewNext = puzzleState.isPuzzleMode && puzzleState.currentMoveIndex < puzzleState.moves.length && !boardState.isBoardLocked;

  if (canShowHint) {
    hintBtn.classList.remove("disabled");
    hintBtn.setAttribute("data-tooltip", t("tipHint", [], "Get a hint for the next move"));
  } else {
    hintBtn.classList.add("disabled");
    hintBtn.setAttribute(
      "data-tooltip",
      boardState.isBoardLocked ? t("tipBoardLocked", [], "Board is locked") : t("tipNoHints", [], "No hints available")
    );
  }

  if (canViewNext) {
    viewNextBtn.classList.remove("disabled");
    viewNextBtn.setAttribute("data-tooltip", t("tipSolution", [], "Show the next move in the solution"));
  } else {
    viewNextBtn.classList.add("disabled");
    viewNextBtn.setAttribute(
      "data-tooltip",
      boardState.isBoardLocked ? t("tipBoardLocked", [], "Board is locked") : t("tipNoMoreMoves", [], "No more moves available")
    );
  }

  flipBtn.setAttribute("data-tooltip", t("tipFlip", [], "Flip board"));
  zenBtn.classList.remove("disabled");
  zenBtn.setAttribute("data-tooltip", t("tipZen", [], "Enter distraction-free zen mode"));

  [hintBtn, viewNextBtn, flipBtn, zenBtn].forEach(btn => {
    btn.setAttribute("aria-disabled", String(btn.classList.contains("disabled")));
  });
};

const showButtonNotification = (buttonId, message, type = "success") => {
  const button = document.getElementById(buttonId);
  if (!button) return;

  const existingNotification = button.querySelector(".btn-notification");
  if (existingNotification) {
    existingNotification.remove();
  }

  const notification = document.createElement("div");
  notification.className = `btn-notification btn-notification-${type}`;
  notification.setAttribute("role", "status");
  notification.textContent = message;

  const successColor = "#16a34a";
  const errorColor = "#dc2626";

  notification.style.cssText = `
    position: absolute;
    top: -32px;
    left: 50%;
    transform: translateX(-50%);
    background: ${type === "success" ? successColor : errorColor};
    color: white;
    padding: 6px 10px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    z-index: 1001;
    animation: notificationSlideIn 0.2s ease-out forwards;
    pointer-events: none;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  `;

  button.style.position = "relative";
  button.appendChild(notification);

  setTimeout(() => {
    if (notification.parentNode) {
      notification.style.animation = "notificationSlideOut 0.2s ease-in forwards";
      setTimeout(() => {
        if (notification.parentNode) {
          notification.remove();
        }
      }, 200);
    }
  }, 2000);
};

const showHelpWarningModal = async () => {
  return new Promise(async resolve => {
    const modal = document.createElement("div");
    modal.id = "help-warning-modal";
    modal.dir = typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.getUiDir() : "ltr";
    const previousFocus = document.activeElement;

    const template = await loadTemplate("help-warning-modal");
    modal.innerHTML = template;
    applyI18n(modal);
    document.body.appendChild(modal);

    const cancelBtn = modal.querySelector("#help-cancel");
    const confirmBtn = modal.querySelector("#help-confirm");

    const close = result => {
      modal.remove();
      previousFocus?.focus?.();
      resolve(result);
    };

    if (cancelBtn && confirmBtn) {
      cancelBtn.onclick = () => close(false);

      confirmBtn.onclick = async () => {
        await chrome.storage.local.set({ helpWarningShown: true });
        close(true);
      };

      cancelBtn.focus();
    }

    modal.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(false);
      } else if (e.key === "Tab" && cancelBtn && confirmBtn) {
        const target = document.activeElement === confirmBtn && !e.shiftKey ? cancelBtn : document.activeElement === cancelBtn && e.shiftKey ? confirmBtn : null;
        if (target) {
          e.preventDefault();
          target.focus();
        }
      }
    });

    modal.onclick = e => {
      if (e.target === modal) close(false);
    };
  });
};

const addModalAnimations = () => {
  if (!document.getElementById("modal-animations")) {
    const style = document.createElement("style");
    style.id = "modal-animations";
    style.textContent = `
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes slideIn {
        from { 
          opacity: 0;
          transform: translateY(-20px);
        }
        to { 
          opacity: 1;
          transform: translateY(0);
        }
      }
    `;
    document.head.appendChild(style);
  }
};

const viewNextMove = async () => {
  if (!puzzleState.isPuzzleMode || puzzleState.currentMoveIndex >= puzzleState.moves.length || boardState.isBoardLocked) return;

  const { helpWarningShown } = await chrome.storage.local.get("helpWarningShown");

  if (!puzzleState.isBonus && !puzzleState.isReplay && !helpWarningShown && !userState.isRatingUpdated) {
    addModalAnimations();
    const proceed = await showHelpWarningModal();
    if (!proceed) return;
  }

  const nextMove = puzzleState.moves[puzzleState.currentMoveIndex];
  if (nextMove) {
    const from = nextMove.slice(0, 2);
    const to = nextMove.slice(2, 4);
    const isLastMove = checkIsLastMove();

    puzzleState.hasIncorrectMoves = true;
    makeMove(from, to, { isUserMove: true, animate: true });
    savePuzzleAttempt({ isSolved: false, isFinished: isLastMove });
  }
};

const hintMove = async () => {
  if (!puzzleState.isPuzzleMode || puzzleState.currentMoveIndex >= puzzleState.moves.length || boardState.isBoardLocked) return;

  const { helpWarningShown } = await chrome.storage.local.get("helpWarningShown");

  if (!puzzleState.isBonus && !puzzleState.isReplay && !helpWarningShown && !userState.isRatingUpdated) {
    addModalAnimations();
    const proceed = await showHelpWarningModal();
    if (!proceed) return;
  }

  const nextMove = puzzleState.moves[puzzleState.currentMoveIndex];
  if (nextMove) {
    const from = nextMove.slice(0, 2);
    highlightSquare(from, true);

    puzzleState.hasIncorrectMoves = true;
    savePuzzleAttempt({ isSolved: false });
  }
};

const flipBoard = () => {
  const highlightedSquares = getHighlightedSquares();
  const marks = getMarksOnSquares();

  boardState.board.flip();

  if (highlightedSquares.length) {
    highlightLastMove(...highlightedSquares);
  }

  Object.entries(marks).forEach(([square, correct]) => {
    putMark(square, correct === "correct", false);
  });
};

const toggleZenModeManually = shouldEnable => {
  const zenMode = document.getElementById("zenMode");
  const isZenModeActive = !!zenMode;

  if (shouldEnable && !isZenModeActive) {
    toggleZenMode();
  } else if (!shouldEnable && isZenModeActive) {
    toggleZenMode();
  }
};

const toggleZenControls = (eyeToggle, forceState = null) => {
  if (!document.getElementById("zenMode")) return;

  const buttonsDiv = document.getElementById("chess-buttons");
  const statusBar = document.querySelector("#chess-container .sg-status-bar");
  const headerBar = document.querySelector("#chess-container .sg-header");
  const ratingCards = document.getElementById("rating-cards");

  const currentlyVisible = !buttonsDiv?.classList.contains("hidden");
  const shouldShow = forceState !== null ? forceState : !currentlyVisible;

  const toggleText = shouldShow ? t("zenHide", [], "Hide") : t("zenControls", [], "Controls");
  eyeToggle.innerHTML = `${shouldShow ? ICONS.eyeOff : ICONS.eye}<span></span>`;
  eyeToggle.querySelector("span").textContent = toggleText;
  eyeToggle.setAttribute(
    "aria-label",
    shouldShow ? t("zenHideControlsAria", [], "Hide controls") : t("zenShowControlsAria", [], "Show controls")
  );
  eyeToggle.setAttribute("aria-pressed", String(shouldShow));

  [buttonsDiv, statusBar, headerBar, ratingCards].forEach(el => {
    if (el) el.classList.toggle("hidden", !shouldShow);
  });

  return shouldShow;
};

let zenKeyHandler = null;

const toggleZenMode = () => {
  const zenMode = document.getElementById("zenMode");
  const chessContainer = document.getElementById("chess-container");
  const buttonsDiv = document.getElementById("chess-buttons");
  const statusBar = document.querySelector("#chess-container .sg-status-bar");
  const headerBar = document.querySelector("#chess-container .sg-header");
  const ratingCards = document.getElementById("rating-cards");

  if (zenMode) {
    const mountTarget = getChessMountTarget();
    if (mountTarget && chessContainer) {
      mountTarget.appendChild(chessContainer);
    }
    zenMode.remove();
    document.body.style.overflow = "";

    if (zenKeyHandler) {
      document.removeEventListener("keydown", zenKeyHandler);
      zenKeyHandler = null;
    }

    [buttonsDiv, statusBar, headerBar, ratingCards].forEach(el => {
      if (el) el.classList.remove("zen-controls", "hidden");
    });
  } else {
    if (!chessContainer) return;

    const zenContainer = document.createElement("div");
    zenContainer.id = "zenMode";
    zenContainer.dir = typeof ScrollGambitI18n !== "undefined" ? ScrollGambitI18n.getUiDir() : "ltr";

    const footerBar = document.createElement("div");
    footerBar.className = "zen-footer-bar";

    const eyeToggle = document.createElement("button");
    eyeToggle.className = "zen-toggle";
    eyeToggle.type = "button";
    eyeToggle.addEventListener("click", () => {
      toggleZenControls(eyeToggle);
    });

    const hintSpan = document.createElement("span");
    hintSpan.className = "zen-hint";
    hintSpan.textContent = "Esc";

    footerBar.append(eyeToggle, hintSpan);
    zenContainer.append(chessContainer, footerBar);
    document.body.appendChild(zenContainer);
    document.body.style.overflow = "hidden";

    [buttonsDiv, statusBar, headerBar, ratingCards].forEach(el => {
      if (el) el.classList.add("zen-controls");
    });

    toggleZenControls(eyeToggle, false);

    zenKeyHandler = e => {
      if (e.key === "Escape" && document.getElementById("zenMode")) {
        toggleZenMode();
      }
    };
    document.addEventListener("keydown", zenKeyHandler);

    zenContainer.addEventListener("click", e => {
      if (e.target === zenContainer) {
        toggleZenMode();
      }
    });
  }
};

const applyGeneralSettings = settings => {
  applyDocumentAttributes(settings);
  tagLinkedInElements();
};

const applyPuzzleSettings = (settings, mutationDetected = false) => {
  if (settings?.autoZenMode && !mutationDetected) {
    toggleZenModeManually(true);
  }
};

const setupPuzzle = async (puzzle, settings = {}, mutationDetected = false, options = {}) => {
  puzzleState.moves = puzzle.puzzleMoves?.split?.(" ") || puzzle.puzzleMoves || [];
  puzzleState.id = puzzle.puzzleId || null;
  puzzleState.fen = puzzle.puzzleFen || null;
  puzzleState.rating = puzzle.puzzleRating || null;
  puzzleState.ratingDeviation = puzzle.puzzleRatingDeviation || null;
  userState.isRatingUpdated = puzzle?.isUserRatingUpdated || false;
  userState.ratingChange = puzzle?.ratingChange || null;
  puzzleState.isPuzzleMode = true;
  puzzleState.isBonus = Boolean(options.isBonus);
  puzzleState.isReplay = Boolean(options.isReplay);
  puzzleState.startTime = Date.now();
  puzzleState.currentMoveIndex = 0;
  puzzleState.hasIncorrectMoves = false;

  const mounted = await createChessboard(puzzle.puzzleFen, settings);
  if (!mounted) return false;

  runtimeState.activePuzzleId = puzzleState.id;
  runtimeState.activePuzzleMode = settings.puzzleMode || DEFAULT_SETTINGS.puzzleMode;
  initiatePuzzle();
  applyPuzzleSettings(settings, mutationDetected);
  return true;
};

const getSettings = async () => {
  const { settings } = await chrome.storage.local.get("settings");
  const mergedSettings = mergeSettingsWithDefaults(settings);

  if (!settings || !settings.enabledPlatforms || Object.keys(settings).length < Object.keys(DEFAULT_SETTINGS).length) {
    await chrome.storage.local.set({ settings: mergedSettings });
  }

  return mergedSettings;
};

const ensurePuzzlesLoaded = async () => {
  let { puzzles, totalPuzzles } = await chrome.storage.local.get(["puzzles", "totalPuzzles"]);

  if (!puzzles || !totalPuzzles) {
    for (let retry = 0; retry < 3 && !puzzles; retry++) {
      await new Promise(resolve => setTimeout(resolve, 500));
      ({ puzzles, totalPuzzles } = await chrome.storage.local.get(["puzzles", "totalPuzzles"]));
    }

    if (!puzzles) {
      ({ puzzles } = await loadPuzzlesFromCSV());
    }
  }

  return puzzles;
};

const getPuzzleForToday = data => {
  const todaysPuzzle = getTodaysPuzzleAttempt(data.puzzleAttempts);

  if (todaysPuzzle) {
    return { puzzle: todaysPuzzle, alreadySolved: todaysPuzzle.isFinished };
  }

  const puzzle = data.settings.puzzleMode === "adaptive" ? getAdaptivePuzzle(data) : getDailyPuzzle(data.puzzles);
  const formattedPuzzle = formatPuzzle(puzzle);

  return { puzzle: formattedPuzzle, alreadySolved: false };
};

const formatPuzzle = puzzle => {
  return {
    puzzleId: puzzle.id,
    puzzleFen: puzzle.fen,
    puzzleMoves: puzzle.moves,
    puzzleRating: puzzle.rating,
    puzzleRatingDeviation: puzzle.ratingDeviation,
  };
};

const getTodaysPuzzleAttempt = puzzleAttempts => {
  const today = new Date().setHours(0, 0, 0, 0);

  return puzzleAttempts.find(attempt => {
    const attemptDate = new Date(attempt.timestamp).setHours(0, 0, 0, 0);
    return attemptDate === today;
  });
};

const getAdaptivePuzzle = data => {
  const targetRating = data.userRating?.rating || DEFAULT_PUZZLE_RATING;
  const solvedIds = new Set(data.puzzleAttempts.map(a => a.puzzleId).filter(Boolean));
  const unsolvedPuzzles = data.puzzles.filter(p => !solvedIds.has(p.id) && p.rating);

  if (unsolvedPuzzles.length === 0) {
    return getDailyPuzzle(data.puzzles);
  }

  return unsolvedPuzzles.reduce((closest, puzzle) => {
    const currentDiff = Math.abs(puzzle.rating - targetRating);
    const closestDiff = Math.abs(closest.rating - targetRating);
    return currentDiff < closestDiff ? puzzle : closest;
  });
};

const getDailyPuzzle = puzzles => {
  const today = new Date().setHours(0, 0, 0, 0);
  const daysSinceRelease = Math.floor((today - RELEASE_DATE) / (1000 * 60 * 60 * 24));
  const puzzleIndex = daysSinceRelease % puzzles.length;
  return puzzles[puzzleIndex];
};

const loadAllData = async () => {
  const [settings, { puzzleAttempts = [] }, { userRating }, puzzles] = await Promise.all([
    getSettings(),
    chrome.storage.local.get("puzzleAttempts"),
    chrome.storage.local.get("userRating"),
    ensurePuzzlesLoaded(),
  ]);

  return { settings, puzzleAttempts, userRating, puzzles };
};

const syncPage = async ({ forceRerender = false, isInitialMount = false } = {}) => {
  if (runtimeState.isSyncing) {
    runtimeState.pendingSync = true;
    runtimeState.pendingForceRerender = runtimeState.pendingForceRerender || forceRerender;
    return;
  }

  runtimeState.isSyncing = true;
  const generation = runtimeState.renderGeneration;

  try {
    const platformId = getCurrentPlatform();
    if (!platformId) {
      clearDocumentAttributes();
      if (document.getElementById("chess-container") || document.getElementById("zenMode")) {
        teardownExtensionUI({ clearTags: true });
      }
      return;
    }

    const data = await loadAllData();
    if (generation !== runtimeState.renderGeneration) return;

    if (typeof ScrollGambitI18n !== "undefined") {
      await ScrollGambitI18n.loadLanguageOverride(data.settings.language);
      if (generation !== runtimeState.renderGeneration) return;
    }

    applyDocumentAttributes(data.settings);

    if (!isPlatformEnabled(data.settings, platformId) || isLoggedOutAuthPage(platformId)) {
      restoreLinkedInFeed();
      return;
    }

    // Non-feed route (e.g. Reddit post thread, YouTube /watch, X profile):
    // keep Layer 2 site-wide sidebar/Shorts hiding active, remove any chess board.
    if (!checkSite()) {
      if (document.getElementById("chess-container") || document.getElementById("zenMode")) {
        teardownExtensionUI({ clearTags: false });
      }
      tagPlatformElements();
      return;
    }

    tagPlatformElements();

    if (data.settings?.dailyPuzzlesDisabled) {
      teardownExtensionUI({ clearTags: false });
      return;
    }

    const mountTarget = getChessMountTarget();
    if (!mountTarget) return;

    const { puzzle, alreadySolved } = getPuzzleForToday(data);
    const puzzleAttempt = data.puzzleAttempts.find(
      a => (puzzle.puzzleId && a.puzzleId === puzzle.puzzleId) || (puzzle.puzzleFen && a.puzzleFen === puzzle.puzzleFen)
    );
    const shouldShowCompletion = Boolean(alreadySolved || puzzleAttempt?.isFinished);
    const targetView = shouldShowCompletion ? "completion" : "puzzle";

    const existingContainer = document.getElementById("chess-container");
    if (forceRerender) {
      runtimeState.manualPlayMode = null;
    }

    const isHoldingManualPuzzle =
      !forceRerender &&
      Boolean(runtimeState.manualPlayMode) &&
      Boolean(existingContainer?.isConnected) &&
      runtimeState.activeView === "puzzle";
    const isHoldingJustSolvedDaily =
      !forceRerender &&
      Boolean(existingContainer?.isConnected) &&
      runtimeState.activeView === "puzzle" &&
      !puzzleState.isPuzzleMode &&
      runtimeState.activePuzzleId === puzzle.puzzleId &&
      runtimeState.activePuzzleMode === data.settings.puzzleMode;

    if (isHoldingManualPuzzle || isHoldingJustSolvedDaily) {
      if (!document.getElementById("zenMode") && existingContainer.parentElement !== mountTarget) {
        mountTarget.appendChild(existingContainer);
      }
      return;
    }

    const isSamePuzzle =
      runtimeState.activePuzzleId === puzzle.puzzleId && runtimeState.activePuzzleMode === data.settings.puzzleMode;

    if (!forceRerender && existingContainer?.isConnected && runtimeState.activeView === targetView && (targetView === "completion" || isSamePuzzle)) {
      if (!document.getElementById("zenMode") && existingContainer.parentElement !== mountTarget) {
        mountTarget.appendChild(existingContainer);
      }
      return;
    }

    userState.streak = computeCurrentStreak(data.puzzleAttempts);
    await initializeUserRating();
    if (generation !== runtimeState.renderGeneration || !checkSite()) return;

    if (shouldShowCompletion) {
      const completedPuzzle = alreadySolved ? puzzle : puzzleAttempt;
      await createCompletionMessage(completedPuzzle, !isInitialMount);
      runtimeState.activePuzzleId = completedPuzzle.puzzleId || puzzle.puzzleId || null;
      runtimeState.activePuzzleMode = data.settings.puzzleMode;
      return;
    }

    await setupPuzzle(puzzle, data.settings, !isInitialMount);
  } finally {
    runtimeState.isSyncing = false;
    if (runtimeState.pendingSync) {
      const nextForce = runtimeState.pendingForceRerender;
      runtimeState.pendingSync = false;
      runtimeState.pendingForceRerender = false;
      syncPage({ forceRerender: nextForce });
    }
  }
};

const handleUrlChangeImmediate = () => {
  const currentHref = window.location.href;
  if (currentHref === runtimeState.lastHref) return false;
  runtimeState.lastHref = currentHref;
  runtimeState.manualPlayMode = null;

  const cached = window.__CIOP__?.readCachedSettings?.() || DEFAULT_SETTINGS;
  applyDocumentAttributes(cached);

  if (!checkSite()) {
    if (document.getElementById("chess-container") || document.getElementById("zenMode")) {
      teardownExtensionUI({ clearTags: false });
    }
  }
  return true;
};

const scheduleDomSync = ({ immediateUrlCheck = false } = {}) => {
  const urlChangedNow = immediateUrlCheck ? handleUrlChangeImmediate() : false;
  if (runtimeState.domSyncTimer) return;
  runtimeState.domSyncTimer = setTimeout(() => {
    runtimeState.domSyncTimer = null;
    const urlChangedLater = handleUrlChangeImmediate();

    if (!getCurrentPlatform()) {
      clearDocumentAttributes();
      if (document.getElementById("chess-container") || document.getElementById("zenMode")) {
        teardownExtensionUI({ clearTags: true });
      }
      return;
    }

    syncPage({ isInitialMount: urlChangedNow || urlChangedLater });
  }, 60);
};

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes.settings) return;

  const oldSettings = mergeSettingsWithDefaults(changes.settings.oldValue);
  const newSettings = mergeSettingsWithDefaults(changes.settings.newValue);
  const platformId = getCurrentPlatform();

  applyDocumentAttributes(newSettings);

  if (!platformId || !isPlatformEnabled(newSettings, platformId) || isLoggedOutAuthPage(platformId)) {
    restoreLinkedInFeed();
    return;
  }

  if (!checkSite()) {
    if (document.getElementById("chess-container") || document.getElementById("zenMode")) {
      teardownExtensionUI({ clearTags: false });
    }
    tagPlatformElements();
    return;
  }

  if (newSettings.dailyPuzzlesDisabled) {
    tagPlatformElements();
    teardownExtensionUI({ clearTags: false });
    return;
  }

  const wasEnabled = isPlatformEnabled(oldSettings, platformId);
  const puzzleModeChanged = oldSettings.puzzleMode !== newSettings.puzzleMode;
  const autoZenChanged = oldSettings.autoZenMode !== newSettings.autoZenMode;
  const boardThemeChanged = oldSettings.boardTheme !== newSettings.boardTheme;
  const languageChanged = oldSettings.language !== newSettings.language;

  const container = document.getElementById("chess-container");
  if (boardThemeChanged && container) {
    container.dataset.boardTheme = newSettings.boardTheme || DEFAULT_SETTINGS.boardTheme;
  }

  if (autoZenChanged && container && runtimeState.activeView === "puzzle") {
    toggleZenModeManually(Boolean(newSettings.autoZenMode && puzzleState.isPuzzleMode));
  }

  if (languageChanged && typeof ScrollGambitI18n !== "undefined") {
    ScrollGambitI18n.loadLanguageOverride(newSettings.language)
      .catch(() => {})
      .finally(() => {
        syncPage({
          forceRerender: true,
          isInitialMount: Boolean(!wasEnabled || oldSettings.dailyPuzzlesDisabled),
        });
      });
    return;
  }

  syncPage({
    forceRerender: puzzleModeChanged,
    isInitialMount: Boolean(!wasEnabled || oldSettings.dailyPuzzlesDisabled),
  });
});

const observer = new MutationObserver(mutations => {
  const urlChanged = handleUrlChangeImmediate();
  if (!urlChanged && !getCurrentPlatform()) return;

  let relevant = urlChanged;
  if (!relevant) {
    const isExtNode = node =>
      node?.nodeType === 1 &&
      (node.id === "chess-container" || node.id === "zenMode" || node.id === "help-warning-modal" || isInsideExtensionUI(node));
    for (const mutation of mutations) {
      if (isInsideExtensionUI(mutation.target)) continue;
      const changedNodes = [...mutation.addedNodes, ...mutation.removedNodes];
      if (changedNodes.some(n => !isExtNode(n))) {
        relevant = true;
        break;
      }
    }
  }

  if (relevant) {
    scheduleDomSync();
  }
});

if (document.body) {
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}

window.addEventListener("popstate", () => scheduleDomSync({ immediateUrlCheck: true }));
window.addEventListener("hashchange", () => scheduleDomSync({ immediateUrlCheck: true }));
window.navigation?.addEventListener?.("navigatesuccess", () => scheduleDomSync({ immediateUrlCheck: true }));

syncPage({ isInitialMount: true });
