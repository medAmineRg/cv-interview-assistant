# CV Interview Assistant

A local interview preparation tool. It ingests your CV as a PDF, listens to recruiter questions (via microphone), and generates answers in French based solely on your actual experience.

Two modes are available: a terminal CLI and a browser-based web interface.

## How it works

1. Your CV PDF is parsed, split into chunks, and stored as embeddings in ChromaDB.
2. A recruiter question is captured by microphone and transcribed by Whisper.
3. The question is matched against your CV chunks (RAG retrieval).
4. An LLM generates a first-person French answer grounded in your CV content.

## Requirements

- Node.js 18+
- Python 3.10+
- Ollama (running locally) with `nomic-embed-text` pulled
- A microphone

### Install dependencies

```bash
npm install
pip install chromadb faster-whisper flask
```

### Pull the embedding model

```bash
ollama pull nomic-embed-text
```

## Services

The app depends on three background services. Start each in its own terminal before running the assistant.

**ChromaDB** (vector database):

```bash
# If chroma is on your PATH:
chroma run --path ./chroma-data --port 8000

# Otherwise use the full path:
C:\Users\Mohamed-Amine\AppData\Roaming\Python\Python312\Scripts\chroma.exe run --path ./chroma-data --port 8000
```

**Whisper** (speech-to-text):

```bash
python whisper-service/server.py
```

This loads the Whisper `small` model on first run (~460 MB download). It listens on port 5000.

**Ollama** (embeddings and LLM):

```bash
ollama serve
```

Ollama must be running on port 11434 (default).

## Usage

### Terminal mode

Place your CV in the `data/` folder, then:

```bash
node src/index.js data/your-cv.pdf
```

The app checks all services, ingests the CV, then enters a loop: press Enter to record, press Enter to stop, and the answer appears in the terminal.

Use `--force` to re-ingest a CV that was already loaded:

```bash
node src/index.js data/your-cv.pdf --force
```

### Web mode

The web interface adds browser-based mic recording and text-to-speech playback via Piper TTS.

Start the Piper TTS service (port 5001) in addition to the three services above, then:

```bash
export OLLAMA_API_KEY=your_api_key_here  # Only needed if using Ollama Cloud

npm run web -- "data/CV-MOHAMED-AMINE-RGUIG (2).pdf"
```

Open `http://localhost:3000` in your browser.

### PowerShell launcher

If script execution is enabled, you can start all services at once:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\start-services.ps1 data\your-cv.pdf
```

## Project structure

```
cv-interview-assistant/
  src/
    index.js            Terminal entry point
    server.js           Web server (Express + WebSocket)
    ingest.js           PDF parsing, chunking, embedding storage
    rag.js              Question embedding, chunk retrieval, prompt assembly
    ollama-client.js    Ollama SDK wrapper (embed + generate)
    chroma-client.js    ChromaDB client
    recorder.js         Microphone recording (PowerShell, Windows)
    whisper-client.js   HTTP client for the Whisper service
    piper-client.js     HTTP client for Piper TTS
    config.js           All configuration constants
    public/
      index.html        Web UI
  whisper-service/
    server.py           Flask app wrapping faster-whisper
    requirements.txt
  scripts/
    start-services.ps1  Launches all services together
  data/                 Place your CV PDF here
```

## Configuration

Edit `src/config.js` to change:

- `EMBEDDING_MODEL` -- embedding model name (default: `nomic-embed-text`)
- `LLM_MODEL` -- generation model (default: `qwen3.5:397b-cloud`)
- `RAG_TOP_K` -- number of CV chunks retrieved per question (default: 3)
- `CHUNK_MAX_CHARS` -- maximum chunk size in characters (default: 1200)
- `WEB_PORT` -- web interface port (default: 3000)
- `OLLAMA_API_KEY` -- API key for Ollama Cloud (only needed if using cloud models)

## Notes

- All processing runs locally except for cloud Ollama models. Switch `LLM_MODEL` to a local model like `mistral` or `llama3.2` for fully offline use.
- The Whisper service expects French input by default (`language="fr"`).
- CVs are ingested once and cached in ChromaDB. Use `--force` to re-ingest after updating your CV.
- On Windows, the terminal recorder uses PowerShell with native Windows audio APIs. No SoX or ffmpeg required.
