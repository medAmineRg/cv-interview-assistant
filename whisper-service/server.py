import os
import tempfile
from flask import Flask, request, jsonify
from faster_whisper import WhisperModel

app = Flask(__name__)

print("Chargement du modele Whisper (small)...")
model = WhisperModel("small", device="cpu", compute_type="int8")
print("Modele Whisper pret.")


@app.route("/transcribe", methods=["POST"])
def transcribe():
    if "audio" not in request.files:
        return jsonify({"error": "Aucun fichier audio fourni"}), 400

    audio_file = request.files["audio"]
    # Support both .wav and .webm (browser MediaRecorder sends webm)
    ext = ".webm" if audio_file.filename.endswith(".webm") else ".wav"
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=ext)
    try:
        audio_file.save(tmp.name)
        tmp.close()

        segments, info = model.transcribe(tmp.name, language="fr")
        text = " ".join(segment.text.strip() for segment in segments)

        return jsonify({"text": text, "language": info.language})
    finally:
        os.unlink(tmp.name)


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
