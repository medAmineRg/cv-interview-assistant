import { ChromaClient, registerEmbeddingFunction } from "chromadb";
import { CHROMA_COLLECTION } from "./config.js";

let client = null;

// No-op embedding function — we provide embeddings from Ollama directly
class NoopEmbeddingFunction {
  name = "noop";
  async generate(texts) { return texts.map(() => []); }
  getConfig() { return {}; }
  validateConfigUpdate() {}
  static buildFromConfig() { return new NoopEmbeddingFunction(); }
}

registerEmbeddingFunction(NoopEmbeddingFunction);

export function getClient() {
  if (!client) {
    client = new ChromaClient({ host: "localhost", port: 8000 });
  }
  return client;
}

export async function getOrCreateCollection() {
  const c = getClient();
  return c.getOrCreateCollection({ name: CHROMA_COLLECTION, embedding_function: new NoopEmbeddingFunction() });
}

export async function getCollection() {
  const c = getClient();
  return c.getCollection({ name: CHROMA_COLLECTION, embedding_function: new NoopEmbeddingFunction() });
}

export async function checkConnection() {
  try {
    const c = getClient();
    await c.heartbeat();
    return true;
  } catch {
    return false;
  }
}
