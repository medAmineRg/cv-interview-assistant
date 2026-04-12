import { RAG_TOP_K, PROMPT_TEMPLATE } from "./config.js";
import { embedText, generateAnswer } from "./ollama-client.js";
import { getCollection } from "./chroma-client.js";

export async function queryRAG(question, onToken) {
  const queryEmbedding = await embedText(question);

  const collection = await getCollection();
  const results = await collection.query({
    queryEmbeddings: [queryEmbedding],
    nResults: RAG_TOP_K,
  });

  const context = results.documents[0].join("\n\n");

  const prompt = PROMPT_TEMPLATE
    .replace("{context}", context)
    .replace("{question}", question);

  const answer = await generateAnswer(prompt, onToken);
  return answer;
}
