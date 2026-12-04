# Urdu + English Transcriber (Gemini 3.5 Transcribe)

Speech to text for Pakistani Urdu, English, and both mixed. This is the main transcriber
of the UBL Agent: the project's `start.command` runs it on port 8766. To use it on its own,
double-click **Start Transcriber.command**, then press the red button and speak. The
Gemini API key comes from the project's `.env`.

- **Roman Urdu + English** (default): "Aap ka account kholne mein madad ke liye yahan hoon."
- **اردو script**: "آپ کا اکاؤنٹ کھولنے میں مدد کے لیے یہاں ہوں۔"

## How it works
- Model: Google `gemini-3.5-transcribe` with `audioTranscriptionConfig`
  (`languageCodes: ["ur-PK","en-US"]`, `mode: "VERBATIM"`) -> Roman Urdu + English;
  `["ur-PK"]` -> Urdu script. Optional `customVocabulary` for names.
- If the model still answers in Urdu/Hindi script in Roman mode, `gemini-3.5-flash-lite`
  transliterates that text only (no translation).
- Silence is not sent. On a Gemini limit or network failure, the offline Whisper
  fallback (`../whisper`, port 8765) is used, if installed.
- API (same shape as the Whisper server): `POST /api/transcribe?script=roman|urdu&vocab=a,b&gate=voice`
  with 16 kHz 16-bit mono PCM -> `{text, seconds, took, engine}`. `gate=voice` applies the voice
  agent's speech check (`stt/gate.py`).

## Measured (15 Nov 2026)
| Test | Current Whisper | Gemini 3.5 Transcribe |
|---|---|---|
| 57 real Pakistani speakers, Urdu script (FLEURS): word errors | 21.5% | **12.5%** (many remaining are reference typos) |
| Same, letter errors | 8.1% | **4.2%** |
| 55 UBL sentences, Roman Urdu: real mistakes (spacing/spelling style ignored) | 7.0% | **0.2%** |
| 55 UBL sentences, English: word errors | 2.7% | **1.9%** |
| Silence, hiss, noise, hum, clicks | sometimes invents words | **returns nothing** |
| Time per phrase | ~1.2 s (local) | ~2.1 s |

Gemini 3.8 Flash, 3.5 Flash and 3.1 Pro were equally accurate but 2-3.5x slower.

Re-run: `python3 evaluate.py <testset.json> name` (Roman) and
`python3 evaluate_urdu_script.py testsets/fleurs_ur_pk/testset.json gemini` (Urdu script).
