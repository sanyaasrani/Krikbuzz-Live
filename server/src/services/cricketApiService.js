
const {
  fetchSecondaryLiveMatches,
  fetchSecondaryMatch
} = require("./secondaryCricketApiService");

const API_HOST =
  process.env.RAPIDAPI_HOST || "cricbuzz-cricket.p.rapidapi.com";

const API_BASE = `https://${API_HOST}`;

const RAPIDAPI_ENABLED =
  process.env.RAPIDAPI_ENABLED === "true";

const matchListCache = new Map();
const scoreCache = new Map();
const commentaryCache = new Map();
const inFlightRequests = new Map();

let lastRequestTime = 0;
let requestQueue = Promise.resolve();
let rateLimitUntil = 0;

const CACHE_TTL = {
  live: 15 * 60 * 1000,
  upcoming: 6 * 60 * 60 * 1000,
  recent: 6 * 60 * 60 * 1000
};

const SCORE_TTL = 10 * 60 * 1000;
const COMMENTARY_TTL = 10 * 60 * 1000;

// Normalize team names for matching
function normalizeTeamName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// Extract matches from provider response
function extractMatches(data) {
  const matches = [];

  for (const typeGroup of data?.typeMatches || []) {
    for (const seriesGroup of typeGroup.seriesMatches || []) {
      const wrapper = seriesGroup.seriesAdWrapper;

      for (const item of wrapper?.matches || []) {
        if (item.matchInfo) matches.push(item);
      }
    }
  }

  return matches;
}

// Find corresponding SportScore match by team names
async function findSportScoreMatch(matchInfo) {
  if (!matchInfo) {
    throw new Error("Match information is required for fallback");
  }

  const secondaryData = await fetchSecondaryLiveMatches();
  const secondaryMatches = extractMatches(secondaryData);

  const team1 = normalizeTeamName(
    matchInfo.team1?.teamName
  );

  const team2 = normalizeTeamName(
    matchInfo.team2?.teamName
  );

  const match = secondaryMatches.find((item) => {
    const secondaryTeam1 = normalizeTeamName(
      item.matchInfo.team1?.teamName
    );

    const secondaryTeam2 = normalizeTeamName(
      item.matchInfo.team2?.teamName
    );

    return (
      (team1 === secondaryTeam1 && team2 === secondaryTeam2) ||
      (team1 === secondaryTeam2 && team2 === secondaryTeam1)
    );
  });

  if (!match?.matchInfo?.secondarySlug) {
    throw new Error("Matching SportScore live match not found");
  }

  return match.matchInfo.secondarySlug;
}

// Cricbuzz API request
async function fetchApi(path) {
  if (!RAPIDAPI_ENABLED) {
    throw new Error(
      "REAL_API_DISABLED: Real cricket data is temporarily unavailable."
    );
  }

  const key = process.env.RAPIDAPI_KEY;

  if (!key) {
    throw new Error("RAPIDAPI_KEY is missing");
  }

  if (Date.now() < rateLimitUntil) {
    throw new Error(
      "Cricbuzz API is in cooldown after a 429 response."
    );
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    headers: {
      "X-RapidAPI-Key": key,
      "X-RapidAPI-Host": API_HOST,
      "CB-TZ": "Asia/Kolkata",
      "CB-Loc": "IN"
    }
  });

  if (response.status === 204) return null;

  if (!response.ok) {
    const errorText = await response.text();

    if (response.status === 429) {
      const retryAfter = Number(
        response.headers.get("retry-after")
      );

      const cooldownMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 24 * 60 * 60 * 1000;

      rateLimitUntil = Date.now() + cooldownMs;
    }

    throw new Error(
      `Cricbuzz API error ${response.status}: ${errorText}`
    );
  }

  return response.json();
}

// Queue Cricbuzz requests
async function queuedFetch(path) {
  const request = requestQueue.then(async () => {
    const elapsed = Date.now() - lastRequestTime;
    const waitTime = Math.max(0, 1100 - elapsed);

    if (waitTime > 0) {
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }

    lastRequestTime = Date.now();

    return fetchApi(path);
  });

  requestQueue = request.catch(() => {});

  return request;
}

// Cache with stale fallback and request deduplication
async function getCached({ cache, key, ttl, fetcher }) {
  const cached = cache.get(key);
  const now = Date.now();

  if (cached && now - cached.timestamp < ttl) {
    return {
      ...cached.data,
      cached: true,
      stale: false
    };
  }

  if (inFlightRequests.has(key)) {
    const data = await inFlightRequests.get(key);

    return {
      ...data,
      cached: true
    };
  }

  const request = (async () => {
    try {
      const data = await fetcher();
      const result = data || {};

      cache.set(key, {
        timestamp: Date.now(),
        data: result
      });

      return result;

    } catch (error) {
      if (cached) {
        console.warn(
          `Serving stale data for ${key}: ${error.message}`
        );

        return {
          ...cached.data,
          cached: true,
          stale: true
        };
      }

      throw error;
    }
  })();

  inFlightRequests.set(key, request);

  try {
    const result = await request;

    if (result.stale) return result;

    return {
      ...result,
      cached: false,
      stale: false
    };

  } finally {
    inFlightRequests.delete(key);
  }
}

// MATCH LISTS
async function fetchMatches(type) {
  if (!CACHE_TTL[type]) {
    throw new Error("Invalid match category");
  }

  return getCached({
    cache: matchListCache,
    key: `matches:${type}`,
    ttl: CACHE_TTL[type],

    fetcher: async () => {
      try {
        const data = await queuedFetch(`/matches/v1/${type}`);

        return {
          ...(data || { typeMatches: [] }),
          source: "cricbuzz",
          isDemo: false
        };

      } catch (primaryError) {
        console.warn("Cricbuzz match list failed:", primaryError.message);

        if (type !== "live") throw primaryError;

        try {
          const secondaryData = await fetchSecondaryLiveMatches();

          return {
            ...secondaryData,
            source: "sportscore",
            isDemo: false
          };

        } catch (secondaryError) {
          throw new Error(
            `Both APIs failed. Cricbuzz: ${primaryError.message}. SportScore: ${secondaryError.message}`
          );
        }
      }
    }
  });
}

// LIVE SCORE
async function fetchMatchLiveData(matchId, matchInfo = null) {
  if (!matchId) {
    throw new Error("Match ID is required");
  }

  const id = String(matchId);

  return getCached({
    cache: scoreCache,
    key: `score:${id}`,
    ttl: SCORE_TTL,

    fetcher: async () => {
      try {
        const miniScorecard = await queuedFetch(
          `/mcenter/v1/${encodeURIComponent(id)}/miniscorecard`
        );

        return {
          matchId: id,
          fetchedAt: new Date().toISOString(),
          miniScorecard,
          source: "cricbuzz",
          isDemo: false
        };

      } catch (primaryError) {
        console.warn("Cricbuzz score failed:", primaryError.message);

        try {
          const slug = await findSportScoreMatch(matchInfo);

          const secondaryData = await fetchSecondaryMatch(slug);

          if (!secondaryData?.match) {
            throw new Error("SportScore match data unavailable");
          }

          return {
            matchId: slug,
            fetchedAt: new Date().toISOString(),
            miniScorecard: secondaryData.match,
            source: "sportscore",
            isDemo: false
          };

        } catch (secondaryError) {
          throw new Error(
            `Both score APIs failed. Cricbuzz: ${primaryError.message}. SportScore: ${secondaryError.message}`
          );
        }
      }
    }
  });
}

// BALL-BY-BALL COMMENTARY
async function fetchMatchCommentary(
  matchId,
  inningsId,
  timestamp,
  matchInfo = null
) {
  if (!matchId) {
    throw new Error("Match ID is required");
  }

  const id = String(matchId);
  const innings = inningsId ? String(inningsId) : "";
  const time = timestamp ? String(timestamp) : "";

  const key = `commentary:${id}:${innings}:${time}`;

  return getCached({
    cache: commentaryCache,
    key,
    ttl: COMMENTARY_TTL,

    fetcher: async () => {
      try {
        if (!innings) {
          throw new Error("Cricbuzz innings ID is required");
        }

        const params = new URLSearchParams({
          iid: innings
        });

        if (time) params.set("tms", time);

        const data = await queuedFetch(
          `/mcenter/v1/${encodeURIComponent(id)}/comm?${params.toString()}`
        );

        return {
          ...data,
          source: "cricbuzz",
          isDemo: false
        };

      } catch (primaryError) {
        console.warn("Cricbuzz commentary failed:", primaryError.message);

        try {
          const slug = await findSportScoreMatch(matchInfo);
          const data = await fetchSecondaryMatch(slug);

          const incidents = data?.match?.incidents || [];

          if (!incidents.length) {
            throw new Error("Ball-by-ball commentary unavailable");
          }

          return {
            commentary: incidents,
            source: "sportscore",
            isDemo: false
          };

        } catch (secondaryError) {
          throw new Error(
            `Commentary unavailable. Cricbuzz: ${primaryError.message}. SportScore: ${secondaryError.message}`
          );
        }
      }
    }
  });
}

module.exports = {
  fetchMatches,
  fetchMatchLiveData,
  fetchMatchCommentary
};
