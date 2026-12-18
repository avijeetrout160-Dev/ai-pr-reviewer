
import { generateAIResponse } from "./services/gemini.service.js";

const MODEL = "gemini-3.8-flash";

async function testGemini(): Promise<void> {
  try {
    console.log("Connecting to Gemini...");

    const response = await generateAIResponse(
      "Explain what an AI agent is in 3 simple sentences."
    );

    console.log("\nGemini response:");
    console.log(response);

    console.log("\nGemini API connection successful!");
  } catch (error) {
    console.error("\nGemini API test failed:");

    if (error instanceof Error) {
      console.error(error.message);
    } else {
      console.error(error);
    }

    process.exitCode = 1;
  }
}

testGemini();
