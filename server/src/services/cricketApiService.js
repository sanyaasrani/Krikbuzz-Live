
const API_HOST =
  process.env.RAPIDAPI_HOST || "cricbuzz-cricket.p.rapidapi.com";

const API_BASE = `https://${API_HOST}`;

const cache = new Map();

const CACHE_TTL = {
  live: 6 * 60 * 60 * 1000,       // 6 hours
  upcoming: 24 * 60 * 60 * 1000,  // 24 hours
  recent: 24 * 60 * 60 * 1000     // 24 hours
};

async function fetchMatches(type) {
  const key = process.env.RAPIDAPI_KEY;

  if (!key) {
    throw new Error("RAPIDAPI_KEY is missing in server/.env");
  }

  const cached = cache.get(type);

  if (cached && Date.now() - cached.timestamp < CACHE_TTL[type]) {
    return { ...cached.data, cached: true };
  }

  const response = await fetch(
    `${API_BASE}/matches/v1/${type}`,
    {
      method: "GET",
      headers: {
        "X-RapidAPI-Key": key,
        "X-RapidAPI-Host": API_HOST,
        "CB-TZ": "Asia/Kolkata",
        "CB-Loc": "IN"
      }
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Cricbuzz API error ${response.status}: ${errorText}`
    );
  }

  const data = await response.json();

  cache.set(type, {
    timestamp: Date.now(),
    data
  });

  return { ...data, cached: false };
}

module.exports = { fetchMatches };
