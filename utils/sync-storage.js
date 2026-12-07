(() => {
  const SYNC_PREFIX = "sg_v1_";
  const KEY_META = `${SYNC_PREFIX}meta`;
  const KEY_SETTINGS = `${SYNC_PREFIX}settings`;
  const KEY_RATING = `${SYNC_PREFIX}rating`;
  const ATT_PREFIX = `${SYNC_PREFIX}att_`;
  const MAX_CHUNK_BYTES = 6800; // Safe margin under Chrome's 8192 B per-item quota
  const MAX_CHUNKS = 11; // Safe margin under Chrome's 102400 B total sync quota

  const hasSyncApi = () => Boolean(typeof chrome !== "undefined" && chrome.storage?.sync);

  const storageGet = (area, keys) =>
    new Promise(resolve => {
      try {
        area.get(keys, result => {
          if (chrome.runtime?.lastError) {
            resolve({});
            return;
          }
          resolve(result || {});
        });
      } catch {
        resolve({});
      }
    });

  const storageSet = (area, items) =>
    new Promise(resolve => {
      try {
        area.set(items, () => {
          resolve(!chrome.runtime?.lastError);
        });
      } catch {
        resolve(false);
      }
    });

  const storageRemove = (area, keys) =>
    new Promise(resolve => {
      try {
        area.remove(keys, () => resolve(!chrome.runtime?.lastError));
      } catch {
        resolve(false);
      }
    });

  const packAttempt = a => {
    if (!a || !a.timestamp) return null;
    const tsSec = Math.floor(new Date(a.timestamp).getTime() / 1000);
    if (!Number.isFinite(tsSec) || tsSec <= 0) return null;
    const flags = (a.isSolved ? 1 : 0) | (a.isFinished ? 2 : 0) | (a.isUserRatingUpdated ? 4 : 0);
    return [
      String(a.puzzleId || ""),
      tsSec,
      flags,
      Math.max(0, Math.round(Number(a.timeSpentSeconds) || 0)),
      a.puzzleRating ? Math.round(Number(a.puzzleRating)) : 0,
      Number.isFinite(Number(a.userRatingAfter)) ? Math.round(Number(a.userRatingAfter) * 10) / 10 : null,
      Number.isFinite(Number(a.ratingChange)) ? Math.round(Number(a.ratingChange)) : null,
    ];
  };

  const unpackAttempt = (tuple, puzzlesById = null) => {
    if (!Array.isArray(tuple) || tuple.length < 3) return null;
    const [puzzleId, tsSec, flags, timeSec = 0, puzzleRating = 0, userRatingAfter = null, ratingChange = null] = tuple;
    if (!Number.isFinite(tsSec) || tsSec <= 0) return null;
    const lookup = puzzleId && puzzlesById ? puzzlesById.get(String(puzzleId)) : null;
    return {
      puzzleId: puzzleId || null,
      puzzleFen: lookup?.fen || null,
      puzzleMoves: lookup?.moves || null,
      puzzleRating: puzzleRating || (lookup?.rating ? Number(lookup.rating) : null),
      puzzleRatingDeviation: lookup?.ratingDeviation ? Number(lookup.ratingDeviation) : null,
      timeSpentSeconds: Number(timeSec) || 0,
      isSolved: Boolean(flags & 1),
      isFinished: Boolean(flags & 2) || Boolean(flags & 1),
      isUserRatingUpdated: Boolean(flags & 4),
      ratingChange: ratingChange === null || ratingChange === undefined ? null : Number(ratingChange),
      userRatingAfter: userRatingAfter === null || userRatingAfter === undefined ? null : Number(userRatingAfter),
      timestamp: new Date(tsSec * 1000).toISOString(),
    };
  };

  const buildPuzzleMap = puzzles => {
    const map = new Map();
    if (!Array.isArray(puzzles)) return map;
    for (const p of puzzles) {
      if (p?.id) map.set(String(p.id), p);
    }
    return map;
  };

  const hydrateAttemptFromCatalog = (attempt, puzzlesById) => {
    if (!attempt || !puzzlesById || !attempt.puzzleId) return attempt;
    if (attempt.puzzleFen && attempt.puzzleMoves) return attempt;
    const lookup = puzzlesById.get(String(attempt.puzzleId));
    if (!lookup) return attempt;
    return {
      ...attempt,
      puzzleFen: attempt.puzzleFen || lookup.fen || null,
      puzzleMoves: attempt.puzzleMoves || lookup.moves || null,
      puzzleRating: attempt.puzzleRating || (lookup.rating ? Number(lookup.rating) : null),
      puzzleRatingDeviation: attempt.puzzleRatingDeviation || (lookup.ratingDeviation ? Number(lookup.ratingDeviation) : null),
    };
  };

  const mergeAttempts = (localAttempts = [], remoteAttempts = [], puzzlesById = null) => {
    const byKey = new Map();
    const score = a => (a?.isFinished ? 4 : 0) + (a?.isSolved ? 2 : 0) + (a?.puzzleFen ? 1 : 0);

    const ingest = list => {
      if (!Array.isArray(list)) return;
      for (const raw of list) {
        if (!raw || !raw.timestamp) continue;
        const a = hydrateAttemptFromCatalog(raw, puzzlesById);
        const key = a.puzzleId ? `id:${a.puzzleId}` : `ts:${a.timestamp}`;
        const existing = byKey.get(key);
        if (!existing) {
          byKey.set(key, a);
        } else {
          const existingScore = score(existing);
          const nextScore = score(a);
          const existingTs = new Date(existing.timestamp).getTime() || 0;
          const nextTs = new Date(a.timestamp).getTime() || 0;
          const winner = nextScore > existingScore || (nextScore === existingScore && nextTs > existingTs) ? a : existing;
          const loser = winner === a ? existing : a;
          byKey.set(key, {
            ...loser,
            ...winner,
            puzzleFen: winner.puzzleFen || loser.puzzleFen || null,
            puzzleMoves: winner.puzzleMoves || loser.puzzleMoves || null,
            puzzleRatingDeviation: winner.puzzleRatingDeviation || loser.puzzleRatingDeviation || null,
          });
        }
      }
    };

    ingest(localAttempts);
    ingest(remoteAttempts);

    return [...byKey.values()].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  };

  const mergeRatings = (localRating, remoteRating) => {
    if (!localRating && !remoteRating) return null;
    if (!localRating) return remoteRating;
    if (!remoteRating) return localRating;
    const localTs = Date.parse(localRating.lastUpdated || 0) || 0;
    const remoteTs = Date.parse(remoteRating.lastUpdated || 0) || 0;
    return remoteTs > localTs ? remoteRating : localRating;
  };

  const packRating = rating => {
    if (!rating || !Number.isFinite(Number(rating.rating))) return null;
    return {
      r: Math.round(Number(rating.rating) * 100) / 100,
      rd: Math.round((Number(rating.rd) || 200) * 100) / 100,
      v: Math.round((Number(rating.volatility) || 0.06) * 10000) / 10000,
      t: Date.parse(rating.lastUpdated || 0) || Date.now(),
    };
  };

  const unpackRating = packed => {
    if (!packed || !Number.isFinite(Number(packed.r))) return null;
    return {
      rating: Number(packed.r),
      rd: Number(packed.rd) || 200,
      volatility: Number(packed.v) || 0.06,
      lastUpdated: new Date(Number(packed.t) || Date.now()).toISOString(),
    };
  };

  const chunkPackedAttempts = attempts => {
    const packed = (attempts || [])
      .slice()
      .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
      .map(packAttempt)
      .filter(Boolean);

    // Build chunks from newest to oldest so if >11 chunks ever occur, newest history is preserved
    const chunksNewestFirst = [];
    let current = [];
    let currentBytes = 2; // "[]"

    for (let i = packed.length - 1; i >= 0; i--) {
      const tuple = packed[i];
      const tupleBytes = JSON.stringify(tuple).length + 1;
      if (current.length > 0 && currentBytes + tupleBytes > MAX_CHUNK_BYTES) {
        chunksNewestFirst.push(current.reverse());
        if (chunksNewestFirst.length >= MAX_CHUNKS) {
          current = [];
          break;
        }
        current = [tuple];
        currentBytes = 2 + tupleBytes;
      } else {
        current.push(tuple);
        currentBytes += tupleBytes;
      }
    }

    if (current.length > 0 && chunksNewestFirst.length < MAX_CHUNKS) {
      chunksNewestFirst.push(current.reverse());
    }

    return chunksNewestFirst.reverse();
  };

  let isHydratingFromSync = false;

  const pushLocalToSync = async () => {
    if (!hasSyncApi() || isHydratingFromSync) return false;

    const local = await storageGet(chrome.storage.local, ["settings", "userRating", "puzzleAttempts", "settingsUpdatedAt"]);
    const prevMeta = (await storageGet(chrome.storage.sync, [KEY_META]))[KEY_META] || { chunks: 0 };

    const payload = {};
    if (local.settings) {
      const mergedSettings = typeof mergeSettingsWithDefaults === "function" ? mergeSettingsWithDefaults(local.settings) : local.settings;
      payload[KEY_SETTINGS] = {
        ...mergedSettings,
        _updatedAt: Number(local.settingsUpdatedAt || local.settings._updatedAt || Date.now()),
      };
    }

    const packedRating = packRating(local.userRating);
    if (packedRating) {
      payload[KEY_RATING] = packedRating;
    }

    const chunks = chunkPackedAttempts(local.puzzleAttempts || []);
    chunks.forEach((chunk, idx) => {
      payload[`${ATT_PREFIX}${idx}`] = chunk;
    });
    payload[KEY_META] = {
      chunks: chunks.length,
      updatedAt: Date.now(),
    };

    const ok = await storageSet(chrome.storage.sync, payload);
    if (ok && prevMeta.chunks > chunks.length) {
      const stale = [];
      for (let i = chunks.length; i < prevMeta.chunks; i++) {
        stale.push(`${ATT_PREFIX}${i}`);
      }
      if (stale.length) await storageRemove(chrome.storage.sync, stale);
    }
    return ok;
  };

  const hydrateFromSync = async () => {
    if (!hasSyncApi()) return { synced: false, addedAttempts: 0 };

    const [syncAll, local] = await Promise.all([
      storageGet(chrome.storage.sync, null),
      storageGet(chrome.storage.local, ["settings", "userRating", "puzzleAttempts", "puzzles", "settingsUpdatedAt"]),
    ]);

    const meta = syncAll[KEY_META];
    const hasRemoteData = Boolean(meta || syncAll[KEY_SETTINGS] || syncAll[KEY_RATING]);
    if (!hasRemoteData) {
      // Seed browser sync from local if local already has user data
      if (local.settings || local.userRating || (local.puzzleAttempts && local.puzzleAttempts.length)) {
        await pushLocalToSync();
      }
      return { synced: true, addedAttempts: 0 };
    }

    const puzzlesById = buildPuzzleMap(local.puzzles);
    const remoteAttempts = [];
    const chunkCount = Math.min(MAX_CHUNKS, Number(meta?.chunks) || 0);
    for (let i = 0; i < chunkCount; i++) {
      const chunk = syncAll[`${ATT_PREFIX}${i}`];
      if (Array.isArray(chunk)) {
        for (const tuple of chunk) {
          const item = unpackAttempt(tuple, puzzlesById);
          if (item) remoteAttempts.push(item);
        }
      }
    }

    const localAttempts = Array.isArray(local.puzzleAttempts) ? local.puzzleAttempts : [];
    const mergedAttempts = mergeAttempts(localAttempts, remoteAttempts, puzzlesById);

    const remoteRating = unpackRating(syncAll[KEY_RATING]);
    const mergedRating = mergeRatings(local.userRating, remoteRating);

    const localUpdatedAt = Number(local.settingsUpdatedAt || local.settings?._updatedAt || 0);
    const remoteSettingsRaw = syncAll[KEY_SETTINGS];
    const remoteUpdatedAt = Number(remoteSettingsRaw?._updatedAt || 0);

    const localUpdate = {};
    if (remoteSettingsRaw && remoteUpdatedAt > localUpdatedAt) {
      const { _updatedAt, ...cleanRemoteSettings } = remoteSettingsRaw;
      localUpdate.settings =
        typeof mergeSettingsWithDefaults === "function" ? mergeSettingsWithDefaults(cleanRemoteSettings) : cleanRemoteSettings;
      localUpdate.settingsUpdatedAt = remoteUpdatedAt;
    }

    if (mergedRating && JSON.stringify(mergedRating) !== JSON.stringify(local.userRating || null)) {
      localUpdate.userRating = mergedRating;
    }

    const addedAttempts = Math.max(0, mergedAttempts.length - localAttempts.length);
    if (mergedAttempts.length !== localAttempts.length || JSON.stringify(mergedAttempts) !== JSON.stringify(localAttempts)) {
      localUpdate.puzzleAttempts = mergedAttempts;
    }

    if (Object.keys(localUpdate).length > 0) {
      isHydratingFromSync = true;
      try {
        await storageSet(chrome.storage.local, localUpdate);
      } finally {
        isHydratingFromSync = false;
      }
    }

    // If local had attempts or newer rating/settings that remote lacked, push merged state back to sync
    const localAhead =
      mergedAttempts.length > remoteAttempts.length ||
      (local.userRating && Date.parse(local.userRating.lastUpdated || 0) > Date.parse(remoteRating?.lastUpdated || 0)) ||
      (local.settings && localUpdatedAt > remoteUpdatedAt);
    if (localAhead) {
      await pushLocalToSync();
    }

    return { synced: true, addedAttempts };
  };

  const exportBackupData = async () => {
    const local = await storageGet(chrome.storage.local, ["settings", "userRating", "puzzleAttempts"]);
    return {
      app: "The Scroll Gambit",
      version: 1,
      exportedAt: new Date().toISOString(),
      settings:
        typeof mergeSettingsWithDefaults === "function" ? mergeSettingsWithDefaults(local.settings) : local.settings || {},
      userRating: local.userRating || null,
      puzzleAttempts: Array.isArray(local.puzzleAttempts) ? local.puzzleAttempts : [],
    };
  };

  const importBackupData = async rawData => {
    if (!rawData || typeof rawData !== "object") {
      throw new Error("Invalid backup file");
    }
    const incomingAttempts = Array.isArray(rawData.puzzleAttempts) ? rawData.puzzleAttempts : [];
    const incomingRating = rawData.userRating && Number.isFinite(Number(rawData.userRating.rating)) ? rawData.userRating : null;
    const incomingSettings = rawData.settings && typeof rawData.settings === "object" ? rawData.settings : null;

    if (!incomingAttempts.length && !incomingRating && !incomingSettings) {
      throw new Error("No Scroll Gambit data found in file");
    }

    const local = await storageGet(chrome.storage.local, ["settings", "userRating", "puzzleAttempts", "puzzles"]);
    const puzzlesById = buildPuzzleMap(local.puzzles);

    const existingAttempts = Array.isArray(local.puzzleAttempts) ? local.puzzleAttempts : [];
    const mergedAttempts = mergeAttempts(existingAttempts, incomingAttempts, puzzlesById);
    const mergedRating = mergeRatings(local.userRating, incomingRating);
    const mergedSettings = incomingSettings
      ? typeof mergeSettingsWithDefaults === "function"
        ? mergeSettingsWithDefaults(incomingSettings)
        : incomingSettings
      : local.settings;

    const update = {
      puzzleAttempts: mergedAttempts,
      settingsUpdatedAt: Date.now(),
    };
    if (mergedRating) update.userRating = mergedRating;
    if (mergedSettings) update.settings = mergedSettings;

    await storageSet(chrome.storage.local, update);
    await pushLocalToSync();

    return {
      totalAttempts: mergedAttempts.length,
      addedAttempts: Math.max(0, mergedAttempts.length - existingAttempts.length),
      rating: mergedRating ? Math.round(mergedRating.rating) : null,
    };
  };

  let syncDebounceTimer = null;
  const schedulePushToSync = (delayMs = 450) => {
    if (!hasSyncApi() || isHydratingFromSync) return;
    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    syncDebounceTimer = setTimeout(() => {
      syncDebounceTimer = null;
      pushLocalToSync();
    }, delayMs);
  };

  const api = {
    hasSyncApi,
    packAttempt,
    unpackAttempt,
    mergeAttempts,
    mergeRatings,
    pushLocalToSync,
    hydrateFromSync,
    schedulePushToSync,
    exportBackupData,
    importBackupData,
    isHydrating: () => isHydratingFromSync,
  };

  if (typeof globalThis !== "undefined") {
    globalThis.ScrollGambitSync = api;
  }
})();
