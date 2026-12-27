
const API_HOST =
  process.env.RAPIDAPI_HOST || "cricbuzz-cricket.p.rapidapi.com";

const API_BASE = `https://${API_HOST}`;

const cache = new Map();

const CACHE_TTL = {
  live: 30 * 1000,             // 30 seconds
  upcoming: 60 * 60 * 1000,    // 1 hour
  recent: 5 * 60 * 1000        // 5 minutes
};

async function fetchApi(path) {
  const key = process.env.RAPIDAPI_KEY;

  if (!key) {
    throw new Error("RAPIDAPI_KEY is missing in server environment");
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
    throw new Error(`Cricbuzz API error ${response.status}: ${errorText}`);
  }

  return response.json();
}

async function fetchMatches(type) {
  if (!CACHE_TTL[type]) {
    throw new Error("Invalid match category");
  }

  const cached = cache.get(type);

  if (cached && Date.now() - cached.timestamp < CACHE_TTL[type]) {
    return { ...cached.data, cached: true };
  }

  const data = await fetchApi(`/matches/v1/${type}`);

  const result = data || { typeMatches: [] };

  cache.set(type, {
    timestamp: Date.now(),
    data: result
  });

  return { ...result, cached: false };
}

// Fetch detailed live data for a selected match.
async function fetchMatchLiveData(matchId) {
  if (!matchId) {
    throw new Error("Match ID is required");
  }

  // Only one API call for now
  const miniScorecard = await fetchApi(
    `/mcenter/v1/${matchId}/miniscorecard`
  );

  return {
    matchId: String(matchId),
    fetchedAt: new Date().toISOString(),
    miniScorecard
  };
}

module.exports = {
  fetchMatches,
  fetchMatchLiveData
};
