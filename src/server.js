import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import { WebSocketServer } from "ws";
import http from "http";
import os from "os";

import { WEB_PORT, WHISPER_URL } from "./config.js";
import { checkConnection } from "./chroma-client.js";
import { checkWhisperHealth, transcribe } from "./whisper-client.js";
import { synthesize, checkPiperHealth } from "./piper-client.js";
import { ingest } from "./ingest.js";
import { queryRAG } from "./rag.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// --- CLI args ---
const args = process.argv.slice(2);
const pdfPath = args.find((a) => !a.startsWith("-"));
const force = args.includes("--force");

if (!pdfPath) {
  console.error("Usage: node src/server.js <chemin-vers-cv.pdf> [--force]");
  process.exit(1);
}
if (!fs.existsSync(pdfPath)) {
  console.error(`Fichier introuvable: ${pdfPath}`);
  process.exit(1);
}

// --- Service checks ---
async function checkServices() {
  try {
    const res = await fetch("http://localhost:11434/api/tags");
    if (!res.ok) throw new Error();
    console.log("[OK] Ollama");
  } catch {
    console.error("[FAIL] Ollama n'est pas demarre. Lancez: ollama serve");
    process.exit(1);
  }

  if (!(await checkConnection())) {
    console.error("[FAIL] ChromaDB n'est pas demarre. Lancez: chroma run");
    process.exit(1);
  }
  console.log("[OK] ChromaDB");

  if (!(await checkWhisperHealth())) {
    console.error("[FAIL] Whisper n'est pas demarre. Lancez: python whisper-service/server.py");
    process.exit(1);
  }
  console.log("[OK] Whisper");

  if (!(await checkPiperHealth())) {
    console.error("[FAIL] Piper TTS n'est pas demarre. Lancez: python3 -m piper.http_server -m fr_FR-siwis-medium --port 5001");
    process.exit(1);
  }
  console.log("[OK] Piper TTS");
}

// --- Express + WebSocket ---
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static(path.join(__dirname, "public")));

wss.on("connection", (ws) => {
  console.log("Client connecte");

  ws.on("message", async (data, isBinary) => {
    if (!isBinary) return;

    // Save audio blob to temp file
    const tmpFile = path.join(os.tmpdir(), `cv_web_${Date.now()}.webm`);
    try {
      fs.writeFileSync(tmpFile, data);
      console.log(`Audio recu: ${data.length} octets`);

      // Transcribe
      ws.send(JSON.stringify({ type: "status", text: "Transcription en cours..." }));
      const question = await transcribeWebm(tmpFile);

      if (!question || !question.trim()) {
        ws.send(JSON.stringify({ type: "error", text: "Aucune parole detectee." }));
        return;
      }

      ws.send(JSON.stringify({ type: "question", text: question }));
      console.log(`Question: ${question}`);

      // RAG answer (stream tokens)
      ws.send(JSON.stringify({ type: "answer_start" }));
      let fullAnswer = "";
      await queryRAG(question, (token) => {
        fullAnswer += token;
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({ type: "token", text: token }));
        }
      });
      ws.send(JSON.stringify({ type: "answer_end" }));

      // TTS: convert answer to speech
      if (fullAnswer.trim() && ws.readyState === ws.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "status", text: "Synthese vocale..." }));
          const wavBuffer = await synthesize(fullAnswer);
          console.log(`TTS: ${wavBuffer.length} octets generes`);
          ws.send(wavBuffer, { binary: true });
        } catch (ttsErr) {
          console.error("Erreur TTS:", ttsErr.message);
          ws.send(JSON.stringify({ type: "tts_failed" }));
        }
      }
    } catch (err) {
      console.error("Erreur:", err.message);
      ws.send(JSON.stringify({ type: "error", text: err.message }));
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  ws.on("close", () => console.log("Client deconnecte"));
});

// Transcribe a webm file via Whisper service
async function transcribeWebm(filePath) {
  const audioBuffer = fs.readFileSync(filePath);
  const blob = new Blob([audioBuffer], { type: "audio/webm" });

  const formData = new FormData();
  formData.append("audio", blob, "audio.webm");

  const response = await fetch(`${WHISPER_URL}/transcribe`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Whisper erreur (${response.status}): ${err}`);
  }

  const result = await response.json();
  return result.text;
}

// --- Startup ---
async function main() {
  console.log("\n=== CV Interview Assistant (Web) ===\n");

  await checkServices();

  console.log("\nIngestion du CV...");
  const chunkCount = await ingest(pdfPath, force);
  console.log(`CV ingere: ${chunkCount} chunk(s) prets.\n`);

  server.listen(WEB_PORT, () => {
    console.log(`Serveur demarre: http://localhost:${WEB_PORT}`);
    console.log("Ouvrez cette URL dans votre navigateur.\n");
  });
}

main().catch((err) => {
  console.error(`Erreur fatale: ${err.message}`);
  process.exit(1);
});
