import { PIPER_URL } from "./config.js";

export async function synthesize(text) {
  const response = await fetch(PIPER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Piper TTS erreur (${response.status}): ${err}`);
  }

  // Piper returns WAV audio
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function checkPiperHealth() {
  try {
    const response = await fetch(`${PIPER_URL}/voices`);
    return response.ok;
  } catch {
    return false;
  }
}
