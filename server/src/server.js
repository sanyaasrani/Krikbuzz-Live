
require("dotenv").config();

const dns = require("node:dns");
const express = require("express");
const http = require("http");
const cors = require("cors");
const helmet = require("helmet");

const { Server } = require("socket.io");
const { WebSocketServer, WebSocket } = require("ws");

// Routes
const chatRoutes = require("./routes/chatRoutes");
const predictionRoutes = require("./routes/predictionRoutes");
const createMatchRouter = require("./routes/matchRoutes");
const authRoutes = require("./routes/authRoutes");

// Services
const { initializeSocket } = require("./services/socketService");
const { startDemoSimulator } = require("./services/matchService");

const {
  fetchMatchLiveData
} = require("./services/cricketApiService");

// Database
const connectDB = require("./config/db");

// DNS
dns.setServers([
  "8.8.8.8",
  "8.8.4.4"
]);

const app = express();
const server = http.createServer(app);

const CLIENT_URL =
  process.env.CLIENT_URL ||
  "https://krikbuzz-live-nine-sigma.vercel.app";

// Socket.IO
const io = new Server(server, {
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ["polling", "websocket"],
  pingInterval: 25000,
  pingTimeout: 20000
});

initializeSocket(io);

io.engine.on("connection_error", (err) => {
  console.error("SOCKET ENGINE ERROR:", {
    code: err.code,
    message: err.message,
    context: err.context
  });
});

// Native WebSocket
const wss = new WebSocketServer({
  server,
  path: "/ws"
});

// Middleware
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        connectSrc: [
          "'self'",
          "https://krikbuzz-live-h9ce.onrender.com",
          "wss://krikbuzz-live-h9ce.onrender.com"
        ]
      }
    }
  })
);

app.use(cors({
  origin: CLIENT_URL,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  credentials: true
}));

app.use(express.json());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/matches", createMatchRouter(io));
app.use("/api/predictions", predictionRoutes);
app.use("/api/chat", chatRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    socketIO: true,
    database: "connected"
  });
});

app.get("/test-route", (req, res) => {
  res.json({
    message: "Correct server.js is running!"
  });
});

app.get("/", (req, res) => {
  res.send("Welcome to Krikbuzz Live API!");
});

// Socket.IO connections
io.on("connection", (socket) => {
  console.log("Fan connected:", socket.id);

  // =====================================
  // DEMO MATCH CHAT / BALL REPLAY
  // =====================================

  socket.on("join-match", async ({ matchId, since = 0 } = {}) => {
    if (
      typeof matchId !== "string" ||
      !Number.isSafeInteger(since) ||
      since < 0
    ) {
      socket.emit("match-error", {
        message: "Invalid match subscription"
      });
      return;
    }

    socket.join(`match:${matchId}`);

    try {
      const Match = require("./models/Match");
      const Ball = require("./models/Ball");

      const match = await Match.findOne({
        matchId
      }).lean();

      if (!match) {
        socket.emit("match-error", {
          message: "Match not found"
        });
        return;
      }

      const currentCycle = Number(match.cycle || 1);

      const missedBalls = await Ball.find({
        matchId,
        cycle: currentCycle,
        seq: { $gt: since }
      })
        .sort({ seq: 1 })
        .limit(500)
        .lean();

      socket.emit("replay-complete", {
        balls: missedBalls,
        cycle: currentCycle
      });

    } catch (error) {
      console.error("Replay error:", error.message);

      socket.emit("match-error", {
        message: "Could not replay missed balls"
      });
    }
  });

  // =====================================
  // REAL CRICBUZZ MATCH SUBSCRIPTION
  // =====================================

  socket.on("watch-cricket-match", async (matchId) => {
    if (!matchId || !/^\d+$/.test(String(matchId))) {
      socket.emit("cricket-live-score-error", {
        matchId: String(matchId || ""),
        message: "Invalid Cricbuzz match ID"
      });
      return;
    }

    const id = String(matchId);

    try {
      socket.join(`cricket:${id}`);

      console.log(
        `Cricbuzz match subscription: ${id}`
      );

      // Fetch initial score through the shared cache.
      const liveData = await fetchMatchLiveData(id);

      if (socket.connected) {
        socket.emit("cricket-live-score", liveData);
      }

    } catch (error) {
      console.error(
        "Cricbuzz score error:",
        error.message
      );

      socket.emit("cricket-live-score-error", {
        matchId: id,
        message: error.message
      });
    }
  });

  // Unsubscribe from real match
  socket.on("unwatch-cricket-match", (matchId) => {
    if (!matchId) return;

    const id = String(matchId);

    socket.leave(`cricket:${id}`);

    console.log(
      `Stopped watching Cricbuzz match: ${id}`
    );
  });

  socket.on("disconnect", (reason) => {
    console.log(
      "Fan disconnected:",
      socket.id,
      "| Reason:",
      reason
    );
  });
});

// =====================================
// NATIVE WEBSOCKET
// =====================================

wss.on("connection", async (ws, req) => {
  const url = new URL(
    req.url,
    `http://${req.headers.host}`
  );

  const matchId = url.searchParams.get("matchId");

  const since = Number(
    url.searchParams.get("since") || 0
  );

  if (
    !matchId ||
    !Number.isSafeInteger(since) ||
    since < 0
  ) {
    ws.close(1008, "Invalid match subscription");
    return;
  }

  console.log(`WebSocket connected: ${matchId}`);

  const {
    registerClient,
    finishReplay
  } = require("./services/websocketService");

  ws.matchId = matchId;
  ws.lastSeq = since;
  ws.replaying = true;
  ws.pendingBalls = [];

  registerClient(ws);

  try {
    const Match = require("./models/Match");
    const Ball = require("./models/Ball");

    const match = await Match.findOne({
      matchId
    }).lean();

    if (!match) {
      ws.close(1008, "Match not found");
      return;
    }

    ws.cycle = Number(match.cycle || 1);

    const missedBalls = await Ball.find({
      matchId,
      cycle: ws.cycle,
      seq: { $gt: since }
    })
      .sort({ seq: 1 })
      .limit(500)
      .lean();

    if (ws.readyState !== WebSocket.OPEN) return;

    finishReplay(ws, missedBalls);

    console.log(
      `Replayed ${missedBalls.length} balls to ${matchId}`
    );

  } catch (error) {
    console.error(
      "WebSocket replay error:",
      error.message
    );

    if (ws.readyState === WebSocket.OPEN) {
      ws.close(1011, "Replay failed");
    }
  }
});

// =====================================
// START SERVER
// =====================================

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await connectDB();

    server.listen(PORT, () => {
      console.log("----------------------------------");
      console.log("KRIKBUZZ LIVE SERVER STARTED");
      console.log(`Port: ${PORT}`);
      console.log(`Client: ${CLIENT_URL}`);
      console.log("Socket.IO: Ready");
      console.log("Native WebSocket: Ready");
      console.log("MongoDB: Connected");
      console.log("----------------------------------");

      // Preserve demo simulator
      startDemoSimulator(io);
    });

  } catch (error) {
    console.error(
      "Server startup failed:",
      error.message
    );

    process.exit(1);
  }
}

startServer();