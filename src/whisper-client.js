import fs from "fs";
import { WHISPER_URL } from "./config.js";

export async function transcribe(wavPath) {
  const audioBuffer = fs.readFileSync(wavPath);
  const blob = new Blob([audioBuffer], { type: "audio/wav" });

  const formData = new FormData();
  formData.append("audio", blob, "audio.wav");

  const response = await fetch(`${WHISPER_URL}/transcribe`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Whisper erreur (${response.status}): ${err}`);
  }

  const data = await response.json();
  return data.text;
}

export async function checkWhisperHealth() {
  try {
    const response = await fetch(`${WHISPER_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
}
