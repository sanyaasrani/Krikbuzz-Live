
const clients = new Set();

const sendBall = (ws, ball) => {
  if (ws.readyState !== 1) return;

  // Ignore balls from previous match cycles
  if (Number(ball.cycle || 1) !== Number(ws.cycle || 1)) {
    return;
  }

  // Ignore duplicate or old deliveries
  if (Number(ball.seq) <= Number(ws.lastSeq || 0)) {
    return;
  }

  ws.send(JSON.stringify({
    type: "ball",
    ...ball
  }));

  ws.lastSeq = Number(ball.seq);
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
    if (ws.readyState !== 1) return;

    if (ws.matchId !== data.matchId) return;

    // Only broadcast current cycle deliveries
    if (Number(ws.cycle || 1) !== Number(data.cycle || 1)) {
      return;
    }

    if (ws.replaying) {
      ws.pendingBalls.push(data);
    } else {
      sendBall(ws, data);
    }
  });
};

const finishReplay = (ws, replayedBalls) => {
  // Replay only current cycle deliveries
  replayedBalls
    .filter(
      (ball) =>
        Number(ball.cycle || 1) === Number(ws.cycle || 1)
    )
    .sort((a, b) => a.seq - b.seq)
    .forEach((ball) => sendBall(ws, ball));

  // Send only current cycle live deliveries received during replay
  ws.pendingBalls
    .filter(
      (ball) =>
        Number(ball.cycle || 1) === Number(ws.cycle || 1)
    )
    .sort((a, b) => a.seq - b.seq)
    .forEach((ball) => sendBall(ws, ball));

  ws.pendingBalls = [];
  ws.replaying = false;

  if (ws.readyState === 1) {
    ws.send(JSON.stringify({
      type: "replay-complete",
      lastSeq: ws.lastSeq,
      cycle: ws.cycle
    }));
  }
};

module.exports = {
  registerClient,
  broadcastBall,
  finishReplay
};
