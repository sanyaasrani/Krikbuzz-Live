const clients = new Set();

const sendBall = (ws, ball) => {
  if (ws.readyState !== 1 || ball.seq <= ws.lastSeq) return;

  ws.send(JSON.stringify({
    type: "ball",
    ...ball
  }));

  ws.lastSeq = ball.seq;
};

const registerClient = (ws) => {
  clients.add(ws);

  ws.on("close", () => {
    clients.delete(ws);
  });
};

const broadcastBall = (ball) => {
  const data = ball.toObject ? ball.toObject() : ball;

  clients.forEach((ws) => {
    if (ws.readyState !== 1 || ws.matchId !== data.matchId) return;

    if (ws.replaying) {
      ws.pendingBalls.push(data);
    } else {
      sendBall(ws, data);
    }
  });
};

const finishReplay = (ws, replayedBalls) => {
  // Send missed balls in sequence order first
  replayedBalls.forEach((ball) => sendBall(ws, ball));

  // Then send live balls received during replay
  ws.pendingBalls
    .sort((a, b) => a.seq - b.seq)
    .forEach((ball) => sendBall(ws, ball));

  ws.pendingBalls = [];
  ws.replaying = false;

  if (ws.readyState === 1) {
    ws.send(JSON.stringify({
      type: "replay-complete",
      lastSeq: ws.lastSeq
    }));
  }
};

module.exports = {
  registerClient,
  broadcastBall,
  finishReplay
};