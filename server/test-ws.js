
const WebSocket = require("ws");

const ws = new WebSocket(
  "ws://localhost:5000/ws?matchId=demo&since=0"
);

let ballCount = 0;

ws.on("open", () => {
  console.log("WebSocket connected successfully!");
});

ws.on("message", (data) => {
  const message = JSON.parse(data.toString());

  if (message.type === "ball") {
    ballCount++;

    console.log(
      `Ball received | Seq: ${message.seq} | Runs: ${message.totalRuns}`
    );
  }

  if (message.type === "replay-complete") {
    console.log("Replay completed!");
    console.log("Last sequence:", message.lastSeq);
    console.log("Total balls received:", ballCount);
  }
});

ws.on("error", (error) => {
  console.log("WebSocket error:", error.message);
});

ws.on("close", () => {
  console.log("WebSocket connection closed.");
});
