
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const MODEL = "gemini-3.8-flash";
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 1000;

const RETRYABLE_STATUS_CODES = [429, 500, 502, 503, 504];

interface GeminiOptions {
  model?: string;
  responseMimeType?: "application/json" | "text/plain";
}

function getHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }

  const value = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };

  if (typeof value.status === "number") {
    return value.status;
  }

  if (
    typeof value.code === "number" &&
    value.code >= 400 &&
    value.code <= 599
  ) {
    return value.code;
  }

  if (typeof value.message === "string") {
    const match = value.message.match(/"code"\s*:\s*(\d{3})/);

    if (match?.[1]) {
      return Number(match[1]);
    }
  }

  return undefined;
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

export async function generateAIResponse(
  prompt: string,
  options: GeminiOptions = {}
): Promise<string> {
  if (!prompt.trim()) {
    throw new Error("Gemini prompt cannot be empty.");
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing. Check your .env file.");
  }
  const ai = new GoogleGenAI({ apiKey });
  const model = options.model ?? MODEL;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(
        `Gemini request attempt ${attempt + 1}/${MAX_RETRIES + 1}`
      );

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        ...(options.responseMimeType
          ? {
              config: {
                responseMimeType: options.responseMimeType,
              },
            }
          : {}),
      });

      const result = response.text?.trim();

      if (!result) {
        throw new Error("Gemini returned an empty response.");
      }

      return result;
    } catch (error) {
      const status = getHttpStatus(error);

      const retryable =
        status !== undefined &&
        RETRYABLE_STATUS_CODES.includes(status);

      if (!retryable || attempt === MAX_RETRIES) {
        if (retryable) {
          throw new Error(
            `Gemini temporarily unavailable (HTTP ${status}). ` +
              `Request failed after ${MAX_RETRIES + 1} attempts.`
          );
        }

        throw error;
      }

      const waitTime =
        INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt);

      console.warn(
        `Gemini HTTP ${status}. Retrying in ${waitTime}ms.`
      );

      await delay(waitTime);
    }
  }

  throw new Error("Gemini request failed.");
}
