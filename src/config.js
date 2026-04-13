export const OLLAMA_BASE_URL = "http://localhost:11434";
export const WHISPER_URL = "http://localhost:5000";
export const PIPER_URL = "http://localhost:5001";

export const EMBEDDING_MODEL = "nomic-embed-text";
export const LLM_MODEL = "qwen3.5:397b-cloud";

export const CHROMA_COLLECTION = "cv_chunks";

export const CHUNK_MAX_CHARS = 1200;
export const CHUNK_OVERLAP_CHARS = 200;
export const RAG_TOP_K = 3;

export const WEB_PORT = 3000;

export const RECORD_SAMPLE_RATE = 16000;
export const RECORD_CHANNELS = 1;

export const PROMPT_TEMPLATE = `Tu es un assistant qui aide un candidat lors d'un entretien d'embauche.
Reponds a la question du recruteur en te basant UNIQUEMENT sur les informations du CV ci-dessous.
Reponds a la premiere personne, comme si tu etais le candidat.
Sois professionnel, concis et pertinent. Reponds en francais.

--- CV (extraits pertinents) ---
{context}
--- Fin du CV ---

Question du recruteur : {question}

Reponse du candidat :`;
