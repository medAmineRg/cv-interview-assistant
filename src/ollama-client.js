import { Ollama } from "ollama";
import { OLLAMA_BASE_URL, EMBEDDING_MODEL, LLM_MODEL } from "./config.js";

// Local Ollama for embeddings
const ollama = new Ollama({ host: OLLAMA_BASE_URL });

// Cloud Ollama for LLM (cloud models like qwen3.5:397b-cloud)
const ollamaCloud = new Ollama({
  host: "https://ollama.com",
  headers: {
    Authorization: "Bearer " + process.env.OLLAMA_API_KEY,
  },
});

export async function embedText(text) {
  const response = await ollama.embed({
    model: EMBEDDING_MODEL,
    input: text,
  });
  return response.embeddings[0];
}

export async function embedTexts(texts) {
  const response = await ollama.embed({
    model: EMBEDDING_MODEL,
    input: texts,
  });
  return response.embeddings;
}

export async function generateAnswer(prompt, onToken) {
  const response = await ollamaCloud.generate({
    model: LLM_MODEL,
    prompt,
    stream: true,
    think: false,
  });

  let fullResponse = "";
  for await (const chunk of response) {
    fullResponse += chunk.response;
    if (onToken) onToken(chunk.response);
  }
  return fullResponse;
}
