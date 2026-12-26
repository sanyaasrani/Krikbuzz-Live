
import { io } from "socket.io-client";

const SOCKET_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

const socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["polling"],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 2000,
  timeout: 10000,

});

socket.on("connect", () => {
  console.log("Socket.IO connected:", socket.id);
});

socket.on("connect_error", (error) => {
  console.error("Socket.IO connection error:", error.message);
});

socket.on("disconnect", (reason) => {
  console.log("Socket.IO disconnected:", reason);
});

export const connectSocket = () => {
  if (!socket.connected) {
    socket.connect();
  }
};

export const disconnectSocket = () => {
  socket.disconnect();
};

export const joinMatch = (since = 0) => {
  if (socket.connected) {
    socket.emit("join-match", {
      matchId: "demo",
      since,
    });
  }
};

export default socket;