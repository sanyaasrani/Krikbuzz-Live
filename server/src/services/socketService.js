
let ioInstance = null;

// Initialize Socket.IO instance
const initializeSocket = (io) => {
  ioInstance = io;
  console.log("Chat Socket.IO service initialized.");
};

// Broadcast approved chat messages
const broadcastChatMessage = (matchId, chatMessage) => {
  if (!ioInstance) {
    console.error("Socket.IO is not initialized.");
    return;
  }

  ioInstance.to(`match:${matchId}`).emit("new-chat-message", {
    type: "chat-message",
    chat: chatMessage,
  });

  console.log(`Chat message broadcasted to match:${matchId}`);
};

module.exports = {
  initializeSocket,
  broadcastChatMessage,
};
