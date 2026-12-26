
const { io } = require("socket.io-client");

const socket = io("http://localhost:5000", {
  transports: ["websocket"]
});

let receivedBalls = 0;

socket.on("connect", () => {
  console.log("Connected to Krikbuzz server!");
  console.log("Socket ID:", socket.id);

  // Join demo match and request missed balls
  socket.emit("join-match", {
    matchId: "demo",
    since: 0
  });
});

// Receive missed balls
socket.on("replay-complete", (data) => {
  console.log("Replay completed!");
  console.log("Missed balls received:", data.balls.length);

  if (data.balls.length > 0) {
    console.log(
      "Latest replay sequence:",
      data.balls[data.balls.length - 1].seq
    );
  }
});

// Receive new live balls
socket.on("ball", (data) => {
  receivedBalls++;

  console.log(
    `LIVE BALL #${data.seq} | ${data.totalRuns} runs | ${
      data.isWicket ? "WICKET" : "No wicket"
    }`
  );

  console.log("Total live events received:", receivedBalls);
});

// Handle errors
socket.on("match-error", (error) => {
  console.log("Match error:", error.message);
});

socket.on("connect_error", (error) => {
  console.log("Connection error:", error.message);
});

socket.on("disconnect", (reason) => {
  console.log("Disconnected:", reason);
});
