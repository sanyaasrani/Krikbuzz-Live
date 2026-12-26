
require("dotenv").config();

const { moderateMessage } = require("./src/services/moderationService");

async function testGemini() {
  try {
    console.log("Testing Gemini API...");

    const result = await moderateMessage(
      "You are a worthless idiot and everyone hates you."
    );

    console.log("Gemini Response:", result);
  } catch (error) {
    console.error("GEMINI TEST FAILED");
    console.error("Message:", error.message);
    console.error("Status:", error.status);
    console.error("Code:", error.code);
  }
}

testGemini();
