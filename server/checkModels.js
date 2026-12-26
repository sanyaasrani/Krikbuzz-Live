require("dotenv").config();

const { GoogleGenAI } = require("@google/genai");

async function checkModels() {
  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY
    });

    console.log("Checking available Gemini models...");

    const result = await ai.models.list();

    for await (const model of result) {
      console.log({
        name: model.name,
        supportedActions: model.supportedActions
      });
    }

  } catch (error) {
    console.error("MODEL CHECK ERROR:");
    console.error("Message:", error.message);
    console.error("Status:", error.status);
  }
}

checkModels();