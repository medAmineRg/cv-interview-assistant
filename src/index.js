import fs from "fs";
import chalk from "chalk";
import ora from "ora";
import { checkConnection } from "./chroma-client.js";
import { checkWhisperHealth } from "./whisper-client.js";
import { transcribe } from "./whisper-client.js";
import { ingest } from "./ingest.js";
import { queryRAG } from "./rag.js";
import { recordAudio } from "./recorder.js";

async function checkServices() {
  const spinner = ora("Verification des services...").start();

  // Check Ollama
  try {
    const res = await fetch("http://localhost:11434/api/tags");
    if (!res.ok) throw new Error();
    spinner.succeed("Ollama: connecte");
  } catch {
    spinner.fail("Ollama n'est pas demarre. Lancez: ollama serve");
    process.exit(1);
  }

  // Check ChromaDB
  const chromaSpinner = ora("ChromaDB...").start();
  const chromaOk = await checkConnection();
  if (!chromaOk) {
    chromaSpinner.fail("ChromaDB n'est pas demarre. Lancez: chroma run --path ./chroma-data --port 8000");
    process.exit(1);
  }
  chromaSpinner.succeed("ChromaDB: connecte");

  // Check Whisper
  const whisperSpinner = ora("Whisper...").start();
  const whisperOk = await checkWhisperHealth();
  if (!whisperOk) {
    whisperSpinner.fail("Le service Whisper n'est pas demarre. Lancez: python whisper-service/server.py");
    process.exit(1);
  }
  whisperSpinner.succeed("Whisper: connecte");
}

async function main() {
  const args = process.argv.slice(2);
  const pdfPath = args.find((a) => !a.startsWith("-"));
  const force = args.includes("--force");

  if (!pdfPath) {
    console.log(chalk.red("Usage: node src/index.js <chemin-vers-cv.pdf> [--force]"));
    process.exit(1);
  }

  if (!fs.existsSync(pdfPath)) {
    console.log(chalk.red(`Fichier introuvable: ${pdfPath}`));
    process.exit(1);
  }

  console.log(chalk.bold("\n=== CV Interview Assistant ===\n"));

  await checkServices();

  // Ingest CV
  const ingestSpinner = ora("Ingestion du CV...").start();
  try {
    const chunkCount = await ingest(pdfPath, force);
    ingestSpinner.succeed(`CV ingere: ${chunkCount} chunk(s) prets.`);
  } catch (err) {
    ingestSpinner.fail(`Erreur d'ingestion: ${err.message}`);
    process.exit(1);
  }

  console.log(chalk.green("\n✅ Pret pour l'entretien ! (Ctrl+C pour quitter)\n"));

  // Main interview loop
  while (true) {
    try {
      // Record audio
      const wavPath = await recordAudio();

      // Transcribe
      const transcribeSpinner = ora("Transcription en cours...").start();
      const question = await transcribe(wavPath);

      if (!question || !question.trim()) {
        transcribeSpinner.warn("Aucune parole detectee. Reessayez.");
        // Clean up temp file
        fs.unlinkSync(wavPath);
        continue;
      }

      transcribeSpinner.succeed("Transcription terminee");
      console.log(chalk.cyan(`\n📝 Question: ${question}\n`));

      // Clean up temp WAV
      fs.unlinkSync(wavPath);

      // RAG answer
      process.stdout.write(chalk.yellow("💬 Reponse: "));
      await queryRAG(question, (token) => {
        process.stdout.write(token);
      });
      console.log("\n");
    } catch (err) {
      console.error(chalk.red(`\nErreur: ${err.message}\n`));
    }
  }
}

main().catch((err) => {
  console.error(chalk.red(`Erreur fatale: ${err.message}`));
  process.exit(1);
});
