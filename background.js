if (typeof importScripts === "function" && typeof ScrollGambitSync === "undefined") {
  importScripts("utils/constants.js", "utils/platforms.js", "utils/sync-storage.js");
}

function parseCSV(csv) {
  const lines = csv.split("\n");
  return lines
    .slice(1) // skip header
    .filter(line => line.trim())
    .map(line => {
      const [id, fen, moves, rating, ratingDeviation] = line.split(",");
      return {
        id,
        fen,
        moves,
        rating: parseInt(rating, 10) || null,
        ratingDeviation: parseInt(ratingDeviation, 10) || null,
      };
    });
}

async function ensureCatalogAndSync() {
  try {
    const existing = await new Promise(resolve => chrome.storage.local.get(["puzzles", "totalPuzzles"], resolve));
    if (!existing?.puzzles?.length) {
      const response = await fetch(chrome.runtime.getURL("static/puzzles.csv"));
      const csv = await response.text();
      const puzzles = parseCSV(csv);
      await new Promise(resolve => chrome.storage.local.set({ puzzles, totalPuzzles: puzzles.length }, resolve));
    }
  } catch (err) {
    console.warn("Failed to load puzzle catalog:", err);
  }

  if (typeof ScrollGambitSync !== "undefined") {
    await ScrollGambitSync.hydrateFromSync();
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureCatalogAndSync();
});

if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    ensureCatalogAndSync();
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (typeof ScrollGambitSync === "undefined") return;

  if (areaName === "local") {
    if (ScrollGambitSync.isHydrating()) return;
    if (changes.settings || changes.userRating || changes.puzzleAttempts) {
      ScrollGambitSync.schedulePushToSync(450);
    }
  } else if (areaName === "sync") {
    const hasSyncKey = Object.keys(changes).some(k => k.startsWith("sg_v1_"));
    if (hasSyncKey) {
      ScrollGambitSync.hydrateFromSync();
    }
  }
});
