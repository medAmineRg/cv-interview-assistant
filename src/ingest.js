import fs from "fs";
import path from "path";
import { PDFParse } from "pdf-parse";
import { CHUNK_MAX_CHARS, CHUNK_OVERLAP_CHARS } from "./config.js";
import { embedTexts } from "./ollama-client.js";
import { getOrCreateCollection } from "./chroma-client.js";

function cleanText(text) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function chunkText(text) {
  const paragraphs = text.split(/\n{2,}/);
  const chunks = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (trimmed.length <= CHUNK_MAX_CHARS) {
      chunks.push(trimmed);
    } else {
      // Split long paragraphs at sentence boundaries
      const sentences = trimmed.match(/[^.!?]+[.!?]+/g) || [trimmed];
      let current = "";

      for (const sentence of sentences) {
        if ((current + sentence).length > CHUNK_MAX_CHARS && current) {
          chunks.push(current.trim());
          // Keep overlap from end of previous chunk
          const overlapStart = Math.max(
            0,
            current.length - CHUNK_OVERLAP_CHARS,
          );
          current = current.slice(overlapStart) + sentence;
        } else {
          current += sentence;
        }
      }
      if (current.trim()) chunks.push(current.trim());
    }
  }

  return chunks;
}

export async function ingest(pdfPath, force = false) {
  const collection = await getOrCreateCollection();

  const count = await collection.count();
  if (count > 0 && !force) {
    console.log(
      `Collection deja peuplee (${count} chunks). Utilisez --force pour re-ingerer.`,
    );
    return count;
  }

  // Clear existing data if force re-ingestion
  if (count > 0 && force) {
    const existing = await collection.get();
    if (existing.ids.length > 0) {
      await collection.delete({ ids: existing.ids });
    }
  }

  const buffer = fs.readFileSync(path.resolve(pdfPath));
  const parser = new PDFParse({ data: buffer });
  const { text, total } = await parser.getText();
  await parser.destroy();
  const rawText = cleanText(text);

  console.log(`PDF lu: ${total} page(s), ${rawText.length} caracteres`);

  const chunks = chunkText(rawText);
  console.log(`Decoupage: ${chunks.length} chunk(s)`);

  if (chunks.length === 0) {
    console.error("Aucun texte extrait du PDF.");
    return 0;
  }

  console.log("Generation des embeddings...");
  const embeddings = await embedTexts(chunks);

  const ids = chunks.map((_, i) => `chunk_${i}`);
  const metadatas = chunks.map((_, i) => ({
    source: path.basename(pdfPath),
    index: i,
  }));

  await collection.add({ ids, documents: chunks, embeddings, metadatas });

  console.log(`${chunks.length} chunk(s) ingere(s) dans ChromaDB.`);
  return chunks.length;
}

// CLI: node src/ingest.js <pdf-path> [--force]
const args = process.argv.slice(2);
if (args.length > 0 && !args[0].startsWith("-")) {
  const pdfPath = args[0];
  const force = args.includes("--force");
  ingest(pdfPath, force).catch((err) => {
    console.error("Erreur d'ingestion:", err.message);
    process.exit(1);
  });
}
