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

const MATCH_ID = "demo";

function App() {
  const [balls, setBalls] = useState([]);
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

  // Load match and native WebSocket
  useEffect(() => {
    let ws;
    let cancelled = false;
    let reconnectTimer;

    const connectWebSocket = (since) => {
      if (cancelled) return;

      ws = new WebSocket(
  `${WS_URL}/ws?matchId=${MATCH_ID}&since=${since}`
);

      ws.onopen = () => {
        if (!cancelled) {
          setConnected(true);
          setError("");
        }
      };

      ws.onmessage = (event) => {
        if (cancelled) return;

        try {
          const message = JSON.parse(event.data);

          if (message.type === "ball") {
            setBalls((previous) => {
              const combined = new Map();
              previous.forEach((ball) => combined.set(ball.seq, ball));
              combined.set(message.seq, message);

              return [...combined.values()].sort(
                (a, b) => a.seq - b.seq
              );
            });
          }
        } catch (err) {
          console.error("Invalid WebSocket message:", err);
        }
      };

      ws.onerror = () => {
        if (!cancelled) setError("Live scoreboard connection failed");
      };

      ws.onclose = () => {
        if (cancelled) return;
        setConnected(false);

        reconnectTimer = setTimeout(() => {
          const lastSeq = balls.reduce(
            (max, ball) => Math.max(max, ball.seq || 0), 0
          );
          connectWebSocket(lastSeq);
        }, 3000);
      };
    };

    const loadMatch = async () => {
      try {
        const response = await fetch(
          `${API_URL}/api/matches/${MATCH_ID}/balls?since=0`
        );

        if (!response.ok) throw new Error("Could not load match data");

        const data = await response.json();
        if (cancelled) return;

        const initialBalls = data.balls || [];
        setBalls(initialBalls);
        setLoading(false);

        const lastSeq = initialBalls.reduce(
          (max, ball) => Math.max(max, ball.seq || 0), 0
        );

        connectWebSocket(lastSeq);
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
          setLoading(false);
        }
      }
    };

    loadMatch();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, []);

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
        const response = await fetch(`${API_URL}/api/chat`, {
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
      socket.emit("join-match", {
        matchId: MATCH_ID,
        since: 0,
      });
    };

    const handleIncoming = (payload) => {
      if (payload?.chat) addMessage(payload.chat);
    };

    socket.on("connect", joinRoom);
    socket.on("new-chat-message", handleIncoming);

    connectSocket();

    if (socket.connected) joinRoom();

    loadChat();

    return () => {
  active = false;

  socket.off("connect", joinRoom);
  socket.off("new-chat-message", handleIncoming);

};
  }, [token, user]);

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
          matchId: MATCH_ID,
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
      `${API_URL}/api/predictions/next?matchId=${MATCH_ID}`,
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
        matchId: MATCH_ID,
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
      `${API_URL}/api/predictions/leaderboard?matchId=${MATCH_ID}`,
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
}, [token]);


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
        body: JSON.stringify({ question }),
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
      (ball) =>
        (ball.innings || 1) === innings &&
        (ball.cycle || 1) === cycle
    );

    const runs = current.reduce(
      (sum, ball) => sum + (ball.totalRuns || 0), 0
    );

    const wickets = current.filter((ball) => ball.isWicket).length;
    const legalBalls = current.filter(
      (ball) => ball.isLegal !== false
    ).length;

    return {
      runs,
      wickets,
      legalBalls,
      overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      runRate: legalBalls
        ? ((runs / legalBalls) * 6).toFixed(2)
        : "0.00",
      innings,
    };
  }, [balls]);

  const recentBalls = [...balls].reverse().slice(0, 12);

  return (
    <div className="app">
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
          {connected ? "LIVE CONNECTED" : "CONNECTING"}
          <span className={`status-dot ${connected ? "" : "offline"}`} />
        </div>
      </header>

      <main className="container">
        <div className="page-heading">
          <div>
            <p className="eyebrow">YOUR HOME FOR CRICKET</p>
            <h1>Match <span>Centre.</span></h1>
            <p className="subtitle">
              Every ball. Every moment. In real time.
            </p>
          </div>
          <div className="live-pill"><span /> LIVE MATCH</div>
        </div>

        <section className="score-card" id="score">
          <div className="score-top">
            <div>
              <span className="live-tag"><span /> LIVE</span>
              <span className="match-type"> DEMO MATCH · T20</span>
            </div>
            <span className="match-id">MATCH #DEMO</span>
          </div>

          <div className="teams">
            <div className="team">
              <div className="team-flag">🇮🇳</div>
              <div><h2>India</h2><p>HOME TEAM</p></div>
            </div>

            <div className="score-display">
              {loading ? <h2>Loading...</h2> : (
                <>
                  <h2>{stats.runs}<span>/{stats.wickets}</span></h2>
                  <p>{stats.overs} <span>OVERS</span></p>
                </>
              )}
            </div>

            <div className="team team-right">
              <div><h2>Australia</h2><p>AWAY TEAM</p></div>
              <div className="team-flag">🇦🇺</div>
            </div>
          </div>

          <div className="score-bottom">
            <span>INNINGS {stats.innings}</span>
            <span>RUN RATE <strong>{stats.runRate}</strong></span>
            <span>LEGAL BALLS <strong>{stats.legalBalls}</strong></span>
          </div>
        </section>

        {error && <div className="error-message">{error}</div>}

        <section className="stats-grid">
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
        </section>

        <div className="content-grid">
          <section className="panel commentary" id="commentary">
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
          </section>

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
    <p>Predict the next over's runs.</p>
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
              <div><h3>Fan Chat</h3><p>Discuss every moment live.</p></div>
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
              <div><h3>Ask the Match AI</h3><p>Get answers from match data.</p></div>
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