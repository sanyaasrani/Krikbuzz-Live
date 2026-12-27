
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

// Database
const connectDB = require("./config/db");

// DNS configuration
dns.setServers([
  "8.8.8.8",
  "8.8.4.4"
]);

// Initialize Express
const app = express();

// Create HTTP server
const server = http.createServer(app);

// Client URL
const CLIENT_URL =
  process.env.CLIENT_URL || "https://krikbuzz-live-nine-sigma.vercel.app";

// Initialize Socket.IO
const io = new Server(server, {
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"]
  },
  transports: ["polling", "websocket"],
  pingInterval: 25000,
  pingTimeout: 20000
});

// Initialize Socket.IO service
initializeSocket(io);

// Socket.IO engine error listener
io.engine.on("connection_error", (err) => {
  console.log("SOCKET ENGINE ERROR:", {
    code: err.code,
    message: err.message,
    context: err.context
  });
});

// Initialize native WebSocket
const wss = new WebSocketServer({
  server,
  path: "/ws"
});

// Security middleware
app.use(helmet());

// Security middleware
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

// CORS
app.use(cors({
  origin: CLIENT_URL,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  credentials: true
}));

// Body parser
app.use(express.json());

// API routes
app.use("/api/auth", authRoutes);

app.use("/api/matches", createMatchRouter(io));

app.use("/api/predictions", predictionRoutes);

app.use("/api/chat", chatRoutes);

// Prediction debug route
app.get("/api/predictions/debug-test", (req, res) => {
  console.log("Prediction debug-test route hit");

  res.status(200).json({
    message: "Prediction route area working!"
  });
});

// Test route
app.get("/test-route", (req, res) => {
  res.json({
    message: "Correct server.js is running!"
  });
});

// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    status: "ok"
  });
});

// Home route
app.get("/", (req, res) => {
  res.send("Welcome to Krikbuzz Live API!");
});

// Socket.IO connection
io.on("connection", (socket) => {
  console.log("Fan connected:", socket.id);

  // Join match room and replay missed balls
  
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

  const room = `match:${matchId}`;
  socket.join(room);

  try {
    const Match = require("./models/Match");
    const Ball = require("./models/Ball");

    const match = await Match.findOne({ matchId }).lean();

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
    console.error("Socket.IO replay error:", error.message);

    socket.emit("match-error", {
      message: "Could not replay missed balls"
    });
  }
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

// Native WebSocket connection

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

    // Set current match cycle before replay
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
      `Replayed ${missedBalls.length} current-cycle balls to ${matchId}`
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

// Start server
const PORT = process.env.PORT || 5000;

const startServer = async () => {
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

      // Start automatic demo match
      startDemoSimulator(io);
    });

  } catch (error) {
    console.error(
      "Server startup failed:",
      error.message
    );

    process.exit(1);
  }
};

startServer();