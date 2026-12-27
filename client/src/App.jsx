import { useEffect, useMemo, useState } from "react";
import {
  Activity, Wifi, WifiOff, Trophy, MessageCircle,
  Brain, Target, Radio, CircleDot, Send, LogOut
} from "lucide-react";
import socket, { connectSocket, disconnectSocket } from "./socket";
import "./App.css";

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

const WS_URL = API_URL.replace(/^http/, "ws");


function flattenMatches(payload) {
  const result = [];
  for (const typeGroup of payload?.typeMatches || []) {
    for (const seriesGroup of typeGroup?.seriesMatches || []) {
      const wrapper = seriesGroup?.seriesAdWrapper;
      for (const item of wrapper?.matches || []) {
        if (item?.matchInfo) {
          result.push({
            ...item,
            matchInfo: {
              ...item.matchInfo,
              seriesName: item.matchInfo.seriesName || wrapper.seriesName,
              matchType: item.matchInfo.matchType || typeGroup.matchType,
            },
          });
        }
      }
    }
  }
  return result;
}

function formatMatchDate(value) {
  if (!value) return "Date not announced";
  const date = new Date(Number(value));
  if (Number.isNaN(date.getTime())) return "Date not announced";
  return date.toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
  }) + " IST";
}

function matchScoreText(matchInfo) {
  const score = matchInfo?.matchScore;
  if (!score) return "Score details are not included in this match-list response.";
  const innings = [score.team1Score, score.team2Score].filter(Boolean);
  if (!innings.length) return "Score details are not available yet.";
  return innings.map((item) => {
    const runs = item?.inngs1?.runs ?? item?.inngs2?.runs;
    const wickets = item?.inngs1?.wickets ?? item?.inngs2?.wickets;
    const overs = item?.inngs1?.overs ?? item?.inngs2?.overs;
    return [runs != null ? `${runs}/${wickets ?? 0}` : "", overs != null ? `(${overs} ov)` : ""]
      .filter(Boolean).join(" ");
  }).filter(Boolean).join("  ·  ");
}

function App() {
  const [matchTab, setMatchTab] = useState("live");
  const [matchLists, setMatchLists] = useState({ live: [], upcoming: [], recent: [] });
  const [matchListLoading, setMatchListLoading] = useState(true);
  const [matchListError, setMatchListError] = useState("");
  const [selectedRealMatch, setSelectedRealMatch] = useState(null);
  // Use the selected Cricbuzz match ID for chat, predictions and AI.
  // The demo ID is only a fallback until a visitor selects a real match.
  const activeMatchId = String(selectedRealMatch?.matchInfo?.matchId || "demo");

  const [balls, setBalls] = useState([]);
  const [match, setMatch] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [selectedInnings, setSelectedInnings] = useState(1);
  const [scorecardLoading, setScorecardLoading] = useState(true);
  const [scorecardError, setScorecardError] = useState("");
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [token, setToken] = useState(
    () => localStorage.getItem("token") || ""
  );
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      return null;
    }
  });

  const [authMode, setAuthMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatError, setChatError] = useState("");
  const [sending, setSending] = useState(false);

  // Predictions and leaderboard states
const [activeFeature, setActiveFeature] = useState(
  () => localStorage.getItem("activeFeature") || ""
);

const [predictionData, setPredictionData] = useState(null);
const [predictedRuns, setPredictedRuns] = useState("");
const [predictionLoading, setPredictionLoading] = useState(false);
const [predictionError, setPredictionError] = useState("");
const [predictionSuccess, setPredictionSuccess] = useState("");

const [leaderboard, setLeaderboard] = useState([]);
const [leaderboardLoading, setLeaderboardLoading] = useState(false);
const [leaderboardError, setLeaderboardError] = useState("");

  // Ask the Match AI states
  const [askQuestion, setAskQuestion] = useState("");
  const [askAnswer, setAskAnswer] = useState("");
  const [askError, setAskError] = useState("");
  const [askLoading, setAskLoading] = useState(false);

  // Keep messages unique
  const addMessage = (message) => {
    if (!message) return;

    setMessages((previous) => {
      const id = String(message._id || message.id || "");

      if (id && previous.some(
        (item) => String(item._id || item.id || "") === id
      )) {
        return previous;
      }

      return [...previous, message].slice(-50);
    });
  };


  // Load real match listings from the backend. The backend cache protects the 200-call API quota.
  useEffect(() => {
    let cancelled = false;
    const loadMatchList = async (tab, showLoader = true) => {
      if (showLoader) setMatchListLoading(true);
      setMatchListError("");
      try {
        const response = await fetch(`${API_URL}/api/matches/${tab}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || `Could not load ${tab} matches`);
        const matches = flattenMatches(data);
        if (!cancelled) {
          setMatchLists((previous) => ({ ...previous, [tab]: matches }));
          setSelectedRealMatch((current) => {
            if (current && matches.some((item) => String(item.matchInfo.matchId) === String(current.matchInfo.matchId))) {
              return matches.find((item) => String(item.matchInfo.matchId) === String(current.matchInfo.matchId));
            }
            return tab === matchTab ? (matches[0] || null) : current;
          });
        }
      } catch (err) {
        if (!cancelled) setMatchListError(err.message || "Unable to load matches");
      } finally {
        if (!cancelled && showLoader) setMatchListLoading(false);
      }
    };
    loadMatchList(matchTab);
    // Refresh the backend-cached response periodically; this does not call RapidAPI on every refresh.
    const timer = setInterval(() => loadMatchList(matchTab, false), 60 * 1000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [matchTab]);

  // The old demo-only WebSocket scoreboard and scorecard polling are disabled.
  // Real match listings are loaded from /api/matches/{live,upcoming,recent} above.

  // Login or signup
  const handleAuth = async (event) => {
    event.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    try {
      const endpoint = authMode === "login" ? "login" : "signup";

      const response = await fetch(`${API_URL}/api/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          authMode === "login"
            ? { email, password }
            : { name, email, password }
        ),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Authentication failed");
      }

      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));

      setToken(data.token);
      setUser(data.user);
      setPassword("");
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  // Connect chat socket and load chat history after login
  useEffect(() => {
    if (!token || !user) {
      disconnectSocket();
      setMessages([]);
      return;
    }

    let active = true;

    const loadChat = async () => {
      try {
        const response = await fetch(`${API_URL}/api/chat?matchId=${encodeURIComponent(activeMatchId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Chat load failed");

        if (active) setMessages(data.messages || []);
      } catch (err) {
        if (active) setChatError(err.message);
      }
    };

    const joinRoom = () => {
      setConnected(true);
      socket.emit("join-match", {
        matchId: activeMatchId,
        since: 0,
      });
    };

    const handleIncoming = (payload) => {
      if (payload?.chat) addMessage(payload.chat);
    };
    const handleSocketDisconnect = () => setConnected(false);

    socket.on("connect", joinRoom);
    socket.on("new-chat-message", handleIncoming);
    socket.on("disconnect", handleSocketDisconnect);

    connectSocket();

    if (socket.connected) joinRoom();

    loadChat();

    return () => {
  active = false;

  socket.off("connect", joinRoom);
  socket.off("new-chat-message", handleIncoming);

};
  }, [token, user, activeMatchId]);

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    disconnectSocket();
    setToken("");
    setUser(null);
    setMessages([]);
    setChatError("");
  };

  // Send chat message
  const sendChat = async (event) => {
    event.preventDefault();

    const message = chatInput.trim();
    if (!message || sending) return;

    setSending(true);
    setChatError("");

    try {
      const response = await fetch(`${API_URL}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          matchId: activeMatchId,
          message,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.reason || data.message || "Message failed");
      }

      addMessage(data.chat);
      setChatInput("");
    } catch (err) {
      setChatError(err.message);
    } finally {
      setSending(false);
    }
  };

  const openPredictions = async () => {
  setActiveFeature("predictions");
  setPredictionError("");
  setPredictionSuccess("");
  setPredictionData(null);
  setPredictedRuns("");
  setPredictionLoading(true);

  scrollToPanel("prediction-panel");


  try {
    const response = await fetch(
      `${API_URL}/api/predictions/next?matchId=${activeMatchId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Could not load prediction.");
    }

    setPredictionData(data);

    if (data.existingPrediction) {
      setPredictedRuns(
        String(data.existingPrediction.predictedRuns)
      );
    }
  } catch (err) {
    setPredictionError(err.message);
  } finally {
    setPredictionLoading(false);
  }
};
const submitPrediction = async () => {
  if (!token) {
    setPredictionError("Please login first to submit a prediction.");
    return;
  }

  const runs = Number(predictedRuns);

  if (predictedRuns === "" || !Number.isInteger(runs) || runs < 0 || runs > 36) {
    setPredictionError("Enter a valid prediction between 0 and 36.");
    return;
  }

  setPredictionLoading(true);
  setPredictionError("");
  setPredictionSuccess("");

  try {
    const response = await fetch(`${API_URL}/api/predictions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        matchId: activeMatchId,
        predictedRuns: runs,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Prediction submission failed.");
    }

    setPredictionSuccess("Your prediction has been submitted!");
    await openPredictions();
  } catch (err) {
    setPredictionError(err.message);
  } finally {
    setPredictionLoading(false);
  }
};

const openLeaderboard = async () => {
  setActiveFeature("leaderboard");
  setLeaderboardError("");
  setLeaderboard([]);
  setLeaderboardLoading(true);

  scrollToPanel("leaderboard-panel");

  try {
    const response = await fetch(
      `${API_URL}/api/predictions/leaderboard?matchId=${activeMatchId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Could not load leaderboard."
      );
    }

    setLeaderboard(
      Array.isArray(data) ? data : data.leaderboard || []
    );
  } catch (err) {
    setLeaderboardError(err.message);
  } finally {
    setLeaderboardLoading(false);
  }
};

const scrollToPanel = (panelId) => {
  setTimeout(() => {
    document.getElementById(panelId)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, 300);
};

 useEffect(() => {
  if (!activeFeature) return;

  const timer = setTimeout(() => {
    const panel = document.getElementById("active-feature-panel");

    if (panel) {
      panel.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, 100);

  return () => clearTimeout(timer);
}, [activeFeature]);

useEffect(() => {
  if (activeFeature) {
    localStorage.setItem("activeFeature", activeFeature);
  } else {
    localStorage.removeItem("activeFeature");
  }
}, [activeFeature]);


useEffect(() => {
  if (!token) return;

  openPredictions();
  openLeaderboard();
}, [token, activeMatchId]);


  // Ask a question using live match context
  const askMatchAI = async (event) => {
    event.preventDefault();

    const question = askQuestion.trim();
    if (!question || askLoading) return;

    if (!token) {
      setAskError("Please login first to use Ask the Match AI.");
      return;
    }

    setAskLoading(true);
    setAskError("");
    setAskAnswer("");

    try {
      const response = await fetch(`${API_URL}/api/matches/ask`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          question,
          matchId: activeMatchId,
          matchData: selectedRealMatch,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || data.error || "Could not get an answer.");
      }

      if (!data.answer) {
        throw new Error("The AI returned an empty answer. Please try again.");
      }

      setAskAnswer(data.answer);
    } catch (err) {
      setAskError(err.message || "Something went wrong. Please try again.");
    } finally {
      setAskLoading(false);
    }
  };

  const chooseSuggestedQuestion = (question) => {
    setAskQuestion(question);
    setAskError("");
    document.getElementById("ask-ai-panel")?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  };

  const stats = useMemo(() => {
    // Match document is authoritative; the ball feed is a fallback for
    // older backend responses that only return { balls }.
    if (match) {
      const legalBalls = Number(match.legalBalls || 0);
      const runs = Number(match.runs || 0);
      return {
        runs,
        wickets: Number(match.wickets || 0),
        legalBalls,
        overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
        runRate: legalBalls ? ((runs / legalBalls) * 6).toFixed(2) : "0.00",
        innings: Number(match.innings || 1),
      };
    }

    if (!balls.length) {
      return {
        runs: 0, wickets: 0, legalBalls: 0,
        overs: "0.0", runRate: "0.00", innings: 1,
      };
    }

    const latest = balls[balls.length - 1];
    const innings = latest.innings || 1;
    const cycle = latest.cycle || 1;
    const current = balls.filter(
      (ball) => (ball.innings || 1) === innings && (ball.cycle || 1) === cycle
    );
    const runs = current.reduce((sum, ball) => sum + (ball.totalRuns || 0), 0);
    const wickets = current.filter((ball) => ball.isWicket).length;
    const legalBalls = current.filter((ball) => ball.isLegal !== false).length;

    return {
      runs,
      wickets,
      legalBalls,
      overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      runRate: legalBalls ? ((runs / legalBalls) * 6).toFixed(2) : "0.00",
      innings,
    };
  }, [balls, match]);

  const inningsRows = useMemo(() => {
    const completed = Array.isArray(match?.inningsScores) ? match.inningsScores : [];
    const rows = [...completed];
    const currentInnings = Number(match?.innings || stats.innings || 1);
    const alreadyIncluded = rows.some((item) => Number(item.innings) === currentInnings);

    if (match && !alreadyIncluded) {
      rows.push({
        innings: currentInnings,
        battingTeam: match.battingTeam || (currentInnings === 1 ? match.teamA || "India" : match.teamB || "Australia"),
        runs: Number(match.runs || 0),
        wickets: Number(match.wickets || 0),
        legalBalls: Number(match.legalBalls || 0),
      });
    }
    return rows.sort((a, b) => Number(a.innings) - Number(b.innings));
  }, [match, stats.innings]);

  const selectedScore = scorecard?.innings?.find(
    (item) => item.innings === selectedInnings
  );

  // Commentary shows only the newest delivery; cumulative totals come from match.
  const recentBalls = balls;

  return (
    <div className="app">
      <style>{`
        .detailed-scorecard { margin-top: 24px; overflow: hidden; }
        .scorecard-tabs { display:flex; gap:10px; margin:22px 0; flex-wrap:wrap; }
        .scorecard-tab { border:1px solid rgba(255,255,255,.12); background:#111a29; color:#aab5c5; border-radius:9px; padding:11px 20px; cursor:pointer; font-weight:600; }
        .scorecard-tab.active { background:#a3e635; color:#10170a; border-color:#a3e635; }
        .scorecard-tab:disabled { opacity:.4; cursor:not-allowed; }
        .detailed-score-heading { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:18px; background:#111a29; border-radius:12px; margin-bottom:22px; }
        .detailed-score-heading h3 { margin:0 0 6px; }
        .detailed-score-heading p { margin:0; color:#a3e635; font-weight:700; }
        .detailed-score-heading > span { color:#aab5c5; font-size:13px; }
        .scorecard-section-title { font-size:17px; margin:20px 0 12px; }
        .scorecard-table-wrapper { width:100%; overflow-x:auto; }
        .player-score-table { width:100%; border-collapse:collapse; min-width:420px; text-align:right; }
        .player-score-table th { color:#a3e635; background:#111a29; font-size:12px; padding:13px 10px; white-space:nowrap; }
        .player-score-table td { padding:13px 10px; border-bottom:1px solid rgba(255,255,255,.08); font-size:13px; white-space:nowrap; }
        .player-score-table th:first-child, .player-score-table td:first-child { text-align:left; }
        .player-score-table td:first-child { min-width:135px; }
        .dismissal { display:block; color:#8491a4; font-size:11px; margin-top:4px; }
        .scorecard-extras, .scorecard-total { display:flex; justify-content:space-between; gap:12px; padding:14px 5px; border-bottom:1px solid rgba(255,255,255,.08); font-size:13px; }
        .scorecard-extras span { color:#aab5c5; text-align:right; }
        .scorecard-total { font-size:15px; color:#a3e635; }
        .bowling-table { margin-top:18px; }
        @media (max-width:600px) { .player-score-table th, .player-score-table td { padding:11px 8px; font-size:12px; } .detailed-score-heading { padding:14px; } }
      `}</style>
      <header className="navbar">
        <div className="brand">
          <div className="brand-icon">K</div>
          <span>KRIK<span className="brand-green">BUZZ</span></span>
          <span className="live-label">LIVE</span>
        </div>

        <nav>
          <a className="active" href="#score">Matches</a>
          <a href="#commentary">Commentary</a>
          <a href="#chat">Fan Chat</a>
        </nav>

        <div className="connection">
          {connected ? <Wifi size={16} /> : <WifiOff size={16} />}
          {connected ? "CHAT CONNECTED" : "CHAT OFFLINE"}
          <span className={`status-dot ${connected ? "" : "offline"}`} />
        </div>
      </header>

      <main className="container">
        <div className="page-heading">
          <div>
            <p className="eyebrow">YOUR HOME FOR CRICKET</p>
            <h1>Match <span>Centre.</span></h1>
            <p className="subtitle">
              Live, upcoming and completed cricket matches.
            </p>
          </div>
          <div className="live-pill"><span /> LIVE MATCH</div>
        </div>

        <section className="real-match-centre panel" id="score">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">LIVE CRICKET DATA</p>
              <h2>Match Centre</h2>
            </div>
            <span className="match-source-label">CRICBUZZ DATA</span>
          </div>

          <div className="match-tabs" role="tablist" aria-label="Match categories">
            {[{ id: "live", label: "Live" }, { id: "upcoming", label: "Upcoming" }, { id: "recent", label: "Recent" }].map((tab) => (
              <button key={tab.id} type="button" role="tab" aria-selected={matchTab === tab.id}
                className={`match-tab ${matchTab === tab.id ? "active" : ""}`}
                onClick={() => { setMatchTab(tab.id); setSelectedRealMatch(null); }}>
                {tab.label}
                <span>{matchLists[tab.id].length}</span>
              </button>
            ))}
          </div>

          {matchListLoading ? <p className="empty-state">Loading {matchTab} matches...</p> : null}
          {matchListError ? <p className="chat-error">{matchListError}</p> : null}
          {!matchListLoading && !matchListError && matchLists[matchTab].length === 0 ? (
            <p className="empty-state">No {matchTab} matches returned by the cricket API right now.</p>
          ) : null}

          <div className="real-match-layout">
            <div className="real-match-list">
              {matchLists[matchTab].map((item) => {
                const info = item.matchInfo;
                const id = String(info.matchId);
                const selected = String(selectedRealMatch?.matchInfo?.matchId) === id;
                return (
                  <button type="button" key={id} className={`real-match-item ${selected ? "selected" : ""}`}
                    onClick={() => setSelectedRealMatch(item)}>
                    <div className="real-match-item-top">
                      <span>{info.matchType || info.matchFormat || "CRICKET"} · {info.seriesName || "Series"}</span>
                      <span className={`match-state ${matchTab}`}>{info.state || info.stateTitle || matchTab}</span>
                    </div>
                    <div className="real-team-row"><strong>{info.team1?.teamName || "Team 1"}</strong><span>{info.team1?.teamSName || ""}</span></div>
                    <div className="real-team-row"><strong>{info.team2?.teamName || "Team 2"}</strong><span>{info.team2?.teamSName || ""}</span></div>
                    <p className="real-match-status">{info.status || "Match details"}</p>
                  </button>
                );
              })}
            </div>

            {selectedRealMatch?.matchInfo ? (() => {
              const info = { ...selectedRealMatch.matchInfo, matchScore: selectedRealMatch.matchScore };
              return (
                <div className="selected-match-details">
                  <p className="eyebrow">SELECTED MATCH</p>
                  <h3>{info.team1?.teamName || "Team 1"} <span>vs</span> {info.team2?.teamName || "Team 2"}</h3>
                  <p className="selected-series">{info.seriesName || "Cricket match"} · {info.matchDesc || info.matchFormat || "Match"}</p>
                  <div className="selected-match-score">{matchScoreText(info)}</div>
                  <p className="selected-match-result">{info.status || info.stateTitle || info.state || "Status unavailable"}</p>
                  <div className="selected-match-meta">
                    <span><strong>Venue</strong>{info.venueInfo?.ground || "To be announced"}{info.venueInfo?.city ? `, ${info.venueInfo.city}` : ""}</span>
                    <span><strong>Start time</strong>{formatMatchDate(info.startDate)}</span>
                    <span><strong>Format</strong>{info.matchFormat || info.matchType || "—"}</span>
                  </div>
                </div>
              );
            })() : (
              <div className="selected-match-details match-placeholder">
                <p className="eyebrow">MATCH DETAILS</p>
                <p>Select a match from the list to see its details.</p>
              </div>
            )}
          </div>
          <p className="match-data-note">Match listings are fetched through the backend cache. Refresh frequency is limited by the free API quota, so scores may not update ball by ball.</p>
        </section>

        {false && match && (
          <section className="panel interactive-panel scorecard-panel" aria-label="Match scorecard">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">MATCH SUMMARY</p>
                <h2>Innings Scorecard</h2>
              </div>
              <span className="match-id">{match.status === "completed" ? "RESULT" : "T20"}</span>
            </div>

            <div className="innings-score-list">
              {inningsRows.map((inningsRow) => {
                const legal = Number(inningsRow.legalBalls || 0);
                const overs = `${Math.floor(legal / 6)}.${legal % 6}`;
                return (
                  <div className="innings-score-row" key={inningsRow.innings}>
                    <div>
                      <strong>{inningsRow.battingTeam || `Innings ${inningsRow.innings}`}</strong>
                      <span>Innings {inningsRow.innings}</span>
                    </div>
                    <strong className="innings-total">
                      {inningsRow.runs}/{inningsRow.wickets}
                    </strong>
                    <span className="innings-overs">{overs} overs</span>
                  </div>
                );
              })}
            </div>

            {match.target != null && match.status !== "completed" && (
              <p className="scorecard-note">
                {match.teamB || "Chasing team"} need {Math.max(0, Number(match.target) - stats.runs)} runs
                from {Math.max(0, 120 - stats.legalBalls)} legal balls.
              </p>
            )}
            {match.result && (
              <p className="scorecard-result">{match.result}</p>
            )}
          </section>
        )}

        {/* Detailed player-wise scorecard */}
        {false && <section className="panel interactive-panel detailed-scorecard">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">PLAYER STATISTICS</p>
              <h2>Full Scorecard</h2>
            </div>
            <Trophy className="heading-icon" />
          </div>

          {scorecardLoading ? (
            <p className="empty-state">Loading player statistics...</p>
          ) : scorecardError ? (
            <p className="chat-error">{scorecardError}</p>
          ) : (
            <>
              <div className="scorecard-tabs">
                {[1, 2].map((inningsNumber) => {
                  const inningsItem = scorecard?.innings?.find(
                    (item) => item.innings === inningsNumber
                  );
                  const teamName = inningsItem?.battingTeam ||
                    (inningsNumber === 1 ? match?.teamA : match?.teamB) ||
                    `Innings ${inningsNumber}`;

                  return (
                    <button
                      key={inningsNumber}
                      type="button"
                      className={selectedInnings === inningsNumber
                        ? "scorecard-tab active"
                        : "scorecard-tab"}
                      onClick={() => setSelectedInnings(inningsNumber)}
                      disabled={!inningsItem}
                    >
                      {teamName}
                    </button>
                  );
                })}
              </div>

              {!selectedScore ? (
                <p className="empty-state">Scorecard for this innings is not available yet.</p>
              ) : (
                <>
                  <div className="detailed-score-heading">
                    <div>
                      <h3>{selectedScore.battingTeam}</h3>
                      <p>
                        {selectedScore.runs}/{selectedScore.wickets}
                        {" · "}{selectedScore.overs} overs
                      </p>
                    </div>
                    <span>{selectedScore.extras?.total || 0} Extras</span>
                  </div>

                  <div className="scorecard-table-wrapper">
                    <h3 className="scorecard-section-title">Batting</h3>
                    <table className="player-score-table">
                      <thead>
                        <tr>
                          <th>Batter</th><th>R</th><th>B</th>
                          <th>4s</th><th>6s</th><th>SR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedScore.batting || []).map((player) => (
                          <tr key={player.player}>
                            <td>
                              <strong>{player.player}</strong>
                              <small className="dismissal">
                                {player.out
                                  ? `Out · ${player.dismissal || "Dismissed"}`
                                  : "Not out"}
                              </small>
                            </td>
                            <td>{player.runs}</td>
                            <td>{player.balls}</td>
                            <td>{player.fours}</td>
                            <td>{player.sixes}</td>
                            <td>{Number(player.strikeRate || 0).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="scorecard-extras">
                    <strong>Extras</strong>
                    <span>
                      {selectedScore.extras?.total || 0} (Wd: {selectedScore.extras?.wides || 0}
                      {" · "}Nb: {selectedScore.extras?.noBalls || 0}
                      {" · "}B: {selectedScore.extras?.byes || 0}
                      {" · "}LB: {selectedScore.extras?.legByes || 0})
                    </span>
                  </div>

                  <div className="scorecard-total">
                    <strong>Total</strong>
                    <strong>
                      {selectedScore.runs}/{selectedScore.wickets} ({selectedScore.overs})
                    </strong>
                  </div>

                  <div className="scorecard-table-wrapper bowling-table">
                    <h3 className="scorecard-section-title">Bowling</h3>
                    <table className="player-score-table">
                      <thead>
                        <tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Eco</th></tr>
                      </thead>
                      <tbody>
                        {(selectedScore.bowling || []).map((player) => (
                          <tr key={player.player}>
                            <td><strong>{player.player}</strong></td>
                            <td>{player.overs}</td>
                            <td>{player.runs}</td>
                            <td>{player.wickets}</td>
                            <td>{Number(player.economy || 0).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </section>}

        {error && <div className="error-message">{error}</div>}

        {false && <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-icon green"><Activity /></div>
            <p>TOTAL RUNS</p><h2>{stats.runs}</h2>
            <span>Current innings</span>
          </div>
          <div className="stat-card">
            <div className="stat-icon red"><Target /></div>
            <p>WICKETS</p><h2>{stats.wickets}</h2>
            <span>Wickets fallen</span>
          </div>
          <div className="stat-card">
            <div className="stat-icon blue"><Radio /></div>
            <p>RUN RATE</p><h2>{stats.runRate}</h2>
            <span>Runs per over</span>
          </div>
          <div className="stat-card">
            <div className="stat-icon purple"><CircleDot /></div>
            <p>TOTAL BALLS</p><h2>{stats.legalBalls}</h2>
            <span>Legal deliveries</span>
          </div>
        </section>}

        <p className="match-data-note">Note: Live / Upcoming / Recent listings use real cricket API data. Fan predictions and Ask the Match are still linked to the existing demo match until their backend is migrated to selected real match IDs.</p>

        <div className="content-grid">
          {false && <section className="panel commentary" id="commentary">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">FOLLOW THE ACTION</p>
                <h2>Ball by Ball</h2>
              </div>
              <span className="live-pill small"><span /> LIVE</span>
            </div>

            {loading ? (
              <p className="empty-state">Loading deliveries...</p>
            ) : recentBalls.length === 0 ? (
              <p className="empty-state">Waiting for the first delivery...</p>
            ) : (
              <div className="ball-list">
                {recentBalls.map((ball) => (
                  <div className="ball-item" key={ball.seq}>
                    <div className="ball-number">#{ball.seq}</div>
                    <div className="ball-details">
                      <strong>
                        {ball.isWicket ? "WICKET!" : `${ball.totalRuns} RUNS`}
                      </strong>
                      <p>{ball.commentary || "A new delivery has been bowled!"}</p>
                    </div>
                    <span className={`ball-result ${
                      ball.isWicket ? "wicket" :
                      ball.totalRuns === 4 ? "four" :
                      ball.totalRuns === 6 ? "six" : ""
                    }`}>
                      {ball.isWicket ? "W" : ball.totalRuns}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>}

          <section className="panel features" id="features">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">MORE THAN JUST SCORES</p>
                <h2>Fan Zone</h2>
              </div>
              <Trophy className="heading-icon" />
            </div>

            <button
  type="button"
  className="feature-item"
  onClick={() => {
  console.log("PREDICTIONS CLICKED");
  openPredictions();
}}
>
  <div className="feature-icon prediction">
    <Target />
  </div>
  <div>
    <h3>Predictions</h3>
    <p>Demo prediction feature (real-match integration pending).</p>
  </div>
</button>
            <button
  type="button"
  className="feature-item"
  onClick={() => {
  console.log("LEADERBOARD CLICKED");
  openLeaderboard();
}}
>
  <div className="feature-icon leaderboard">
    <Trophy />
  </div>
  <div>
    <h3>Leaderboard</h3>
    <p>Compete with other cricket fans.</p>
  </div>
</button>
            <a className="feature-item" href="#chat">
              <div className="feature-icon chat"><MessageCircle /></div>
              <div><h3>Fan Chat</h3><p>Chat with other cricket fans.</p></div>
            </a>
            <button
              type="button"
              className="feature-item"
              onClick={() => {
                document.getElementById("ask-ai-panel")?.scrollIntoView({
                  behavior: "smooth",
                  block: "center",
                });
              }}
            >
              <div className="feature-icon ai"><Brain /></div>
              <div><h3>Ask the Match AI</h3><p>Ask questions about match data.</p></div>
            </button>
          </section>
        </div>

                
          
<section
  className="panel interactive-panel"
  id="prediction-panel"
>
  <div className="panel-heading">
    <div>
      <p className="eyebrow">FAN CHALLENGE</p>
      <h2>Predict the Next Over</h2>
    </div>
    <Target size={25} />
  </div>

  <p className="prediction-description">
    How many runs will be scored in the upcoming over?
  </p>

  {predictionLoading && (
    <p className="prediction-status">Loading prediction...</p>
  )}

  {predictionError && (
    <p className="chat-error">{predictionError}</p>
  )}

  {predictionSuccess && (
    <p className="success-message">{predictionSuccess}</p>
  )}

  {predictionData && (
    <>
      <div className="prediction-controls">
        <input
          className="prediction-input"
          type="number"
          min="0"
          max="36"
          placeholder="Runs (0–36)"
          value={predictedRuns}
          onChange={(e) => setPredictedRuns(e.target.value)}
          disabled={Boolean(predictionData.existingPrediction)}
        />

        <button
          type="button"
          className="prediction-submit"
          onClick={submitPrediction}
          disabled={
            predictionLoading ||
            Boolean(predictionData.existingPrediction)
          }
        >
          {predictionData.existingPrediction
            ? "Prediction Submitted"
            : "Submit Prediction"}
        </button>
      </div>

      {predictionData.existingPrediction && (
        <p className="prediction-status">
          Your prediction:{" "}
          <strong>
            {predictionData.existingPrediction.predictedRuns ?? predictedRuns} runs
          </strong>
        </p>
      )}
    </>
  )}
</section>

        
        
<section
  className="panel interactive-panel"
  id="leaderboard-panel"
>
  <div className="panel-heading">
    <div>
      <p className="eyebrow">TOP FANS</p>
      <h2>Leaderboard</h2>
    </div>
    <Trophy size={25} />
  </div>

  {leaderboardLoading && (
    <p className="prediction-status">
      Loading leaderboard...
    </p>
  )}

  {leaderboardError && (
    <p className="chat-error">{leaderboardError}</p>
  )}

  {!leaderboardLoading && !leaderboardError && (
    leaderboard.length === 0 ? (
      <p className="empty-state">
        No scores yet. Be the first to predict!
      </p>
    ) : (
      <div className="leaderboard-list">
        {[...leaderboard]
          .sort((a, b) => {
            const pointsA = Number(
              a.points ?? a.score ?? a.totalPoints ?? 0
            );
            const pointsB = Number(
              b.points ?? b.score ?? b.totalPoints ?? 0
            );
            return pointsB - pointsA;
          })
          .map((item, index, sortedList) => {
            const points = Number(
              item.points ?? item.score ?? item.totalPoints ?? 0
            );

            const previousPoints =
              index > 0
                ? Number(
                    sortedList[index - 1].points ??
                    sortedList[index - 1].score ??
                    sortedList[index - 1].totalPoints ??
                    0
                  )
                : null;

            const rank =
              previousPoints === points
                ? Number(
                    sortedList[index - 1].displayRank
                  )
                : index + 1;

            // Competition ranking: 1, 1, 3
            sortedList[index].displayRank = rank;

            return (
              <div
                className="leaderboard-row"
                key={item._id || item.userId || item.id || index}
              >
                <span className="leaderboard-rank">
                  #{rank}
                </span>

                <strong>
                  {item.name ||
                    item.userName ||
                    item.username ||
                    "Fan"}
                </strong>

                <span className="leaderboard-points">
                  {points} points
                </span>
              </div>
            );
          })}
      </div>
    )
  )}
</section>


        <section className="panel interactive-panel ask-ai-panel" id="ask-ai-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">AI-POWERED MATCH INSIGHTS</p>
              <h2><Brain size={23} /> Ask the Match AI</h2>
            </div>
            <span className="live-pill small">LIVE DATA</span>
          </div>

          <p className="prediction-description">
            Ask questions about recent deliveries, the current score, run rate,
            wickets or match momentum. Answers are generated using the match data.
          </p>

          <div className="ask-suggestions">
            <button type="button" onClick={() => chooseSuggestedQuestion("Summarise the recent deliveries")}>
              Recent deliveries
            </button>
            <button type="button" onClick={() => chooseSuggestedQuestion("How is the batting team performing?")}>
              Batting analysis
            </button>
            <button type="button" onClick={() => chooseSuggestedQuestion("What is the current match situation?")}>
              Match situation
            </button>
          </div>

          <form className="chat-compose ask-ai-compose" onSubmit={askMatchAI}>
            <input
              value={askQuestion}
              onChange={(e) => {
                setAskQuestion(e.target.value);
                if (askError) setAskError("");
              }}
              placeholder="Ask anything about this match..."
              maxLength={300}
              disabled={askLoading}
              required
            />
            <button
              className="chat-send"
              type="submit"
              disabled={askLoading || !askQuestion.trim()}
            >
              <Brain size={17} />
              {askLoading ? "Thinking..." : "Ask AI"}
            </button>
          </form>

          {!token && (
            <p className="prediction-status">Login to ask the Match AI a question.</p>
          )}

          {askError && <p className="chat-error">{askError}</p>}

          {askLoading && (
            <div className="ask-ai-answer">
              <p className="eyebrow">ANALYSING MATCH DATA</p>
              <p className="prediction-status">The AI is preparing your answer...</p>
            </div>
          )}

          {askAnswer && !askLoading && (
            <div className="ask-ai-answer">
              <p className="eyebrow">MATCH AI RESPONSE</p>
              <p>{askAnswer}</p>
            </div>
          )}
        </section>

        <section className="panel chat-panel" id="chat">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">CONNECT WITH FANS</p>
              <h2><MessageCircle size={22} /> Fan Chat</h2>
            </div>
            {user && (
              <button className="chat-logout" onClick={logout}>
                <LogOut size={15} /> Logout
              </button>
            )}
          </div>

          {!user ? (
            <form className="auth-form" onSubmit={handleAuth}>
              <h3>{authMode === "login" ? "Welcome back, fan!" : "Join the fan community"}</h3>
              <p className="auth-subtitle">
                Login or create an account to join the live conversation.
              </p>

              {authMode === "signup" && (
                <input
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              )}

              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <input
                type="password"
                placeholder="Password (minimum 8 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />

              {authError && <p className="chat-error">{authError}</p>}

              <button className="chat-send" disabled={authLoading}>
                {authLoading ? "Please wait..." :
                  authMode === "login" ? "Login" : "Create account"}
              </button>

              <p className="auth-switch">
                {authMode === "login" ? "New to Krikbuzz? " : "Already registered? "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === "login" ? "signup" : "login");
                    setAuthError("");
                  }}
                >
                  {authMode === "login" ? "Sign up" : "Login"}
                </button>
              </p>
            </form>
          ) : (
            <>
              <p className="chat-welcome">
                Logged in as <strong>{user.name}</strong>. Share your match thoughts!
              </p>

              <div className="chat-messages">
                {messages.length === 0 ? (
                  <p className="empty-state">No messages yet. Start the conversation!</p>
                ) : messages.map((message, index) => (
                  <div
                    className="chat-message"
                    key={message._id || message.id || index}
                  >
                    <div className="chat-avatar">
                      {(message.userId?.name || user.name || "F")[0].toUpperCase()}
                    </div>
                    <div className="chat-message-content">
                      <strong>{message.userId?.name || user.name}</strong>
                      <p>{message.message}</p>
                    </div>
                  </div>
                ))}
              </div>

              {chatError && <p className="chat-error">{chatError}</p>}

              <form className="chat-compose" onSubmit={sendChat}>
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Share your thoughts about the match..."
                  maxLength={500}
                />
                <button className="chat-send" disabled={sending || !chatInput.trim()}>
                  <Send size={17} />
                  {sending ? "Sending" : "Send"}
                </button>
              </form>
              <p className="chat-hint">Messages are checked by AI moderation before appearing.</p>
            </>
          )}
        </section>

        <footer>
          <div className="brand footer-brand">
            <div className="brand-icon">K</div>
            <span>KRIK<span className="brand-green">BUZZ</span></span>
          </div>
          <p>Built for the love of cricket. © 2026 Krikbuzz Live.</p>
          <span className="footer-status">
            {connected ? "● Systems operational" : "● Reconnecting"}
          </span>
        </footer>
      </main>
    </div>
  );
}

export default App;