
const userMessages = new Map();

const WINDOW_MS = 10 * 1000;
const MAX_MESSAGES = 5;

const chatRateLimiter = (req, res, next) => {
  const userId = req.user?.userId || req.user?.id || req.user?._id;

  if (!userId) {
    return res.status(401).json({
      message: "Authentication required"
    });
  }

  const now = Date.now();
  const key = userId.toString();

  // Get this user's recent message timestamps
  const recentMessages = (userMessages.get(key) || [])
    .filter(timestamp => now - timestamp < WINDOW_MS);

  // Block if 5 messages were already sent in 10 seconds
  if (recentMessages.length >= MAX_MESSAGES) {
    const retryAfter = Math.ceil(
      (WINDOW_MS - (now - recentMessages[0])) / 1000
    );

    userMessages.set(key, recentMessages);

    return res.status(429).json({
      message: "Too many messages. Please wait before sending again.",
      retryAfterSeconds: retryAfter
    });
  }

  // Record this message attempt
  recentMessages.push(now);
  userMessages.set(key, recentMessages);

  next();
};

module.exports = chatRateLimiter;
