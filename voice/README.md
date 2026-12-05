# Voice: speak to the AI, hear its answers

Two jobs, both over plain HTTP so any OpenAI-style server can do them:

- **Voice typing** (speech to text): the mic button in the AI window sends a recording to
  `POST {server}/audio/transcriptions` and puts the text in the box.
- **Spoken replies** (text to speech): the AI's answer is sent to `POST {server}/audio/speech`
  and played back, sentence by sentence.

You choose the engine. Nothing here is built into the app, and nothing needs the internet once the
models are downloaded: the audio never leaves your computer.

Addresses in these pages are placeholders: `192.0.2.10` stands for another computer of yours.

## Pick a profile

A profile is a named combination of a listening model and a speaking model.

| profile | listens (speech to text) | speaks (text to speech) | good for |
|---|---|---|---|
| `fast-ru` | GigaAM v4 | Piper `irina` (Russian), Piper `lessac` (English) | Russian, answers start at once; the voice is plain |
| `natural-ru` | GigaAM v4 | Qwen3-TTS (Russian and English) | Russian with a more natural voice; uses about 5 GB while it speaks |
| `english` | Whisper large-v3-turbo | Kokoro (English) | English; Russian replies fall back to Piper `irina` |

Measured on an Apple-silicon Mac Studio, one short Russian or English sentence in, one sentence out,
other work running on the same machine. "File in to first audio" starts when the recording is
handed to the server and stops at the first byte of the spoken answer; the AI model's own thinking
time is not in it and comes on top.

| profile | file in to first audio |
|---|---:|
| `fast-ru` | about 160 ms |
| `natural-ru` | about 210 ms |
| `english` | about 190 ms |

The first request after a model was idle is slower (1 to 5 seconds while it loads); `voice-profile`
loads the profile's models for you, so the first spoken answer is already fast.

## The engines

| engine | job | languages | size | licence | notes |
|---|---|---|---:|---|---|
| GigaAM v4 (RNN-T) | speech to text | Russian, English | 0.5 GB | MIT | best on real Russian speech of the models tried; answers with punctuation |
| Whisper large-v3-turbo | speech to text | any | 1.6 GB | MIT | the any-language fallback |
| Piper (`irina`, `dmitri`, `lessac`) | text to speech | Russian, Russian, English | 60 MB a voice | Piper code GPL-3.0; each voice has its own licence, read its model card | fastest; runs on the CPU |
| Kokoro-82M | text to speech | English | 0.3 GB | Apache-2.0 | no Russian voice |
| Qwen3-TTS 1.7B | text to speech | Russian, English and more | 3.6 GB on disk, 5 GB loaded | Apache-2.0 | streams audio while it is made; the most natural of these |

Other models were tried and left out: they were slower than the target, no better, or had a licence
that does not allow what this setup does. Naturalness was judged by ear only on short samples; try
the voices yourself with the Test button.

## The two endpoints (what any server must answer)

Speech to text, `POST /v1/audio/transcriptions`, multipart form: `file` (any audio the browser
records: webm, ogg, wav, mp4), `model`, optional `language` (`ru`, `en`), optional `response_format`
(`json`, `text`, `verbose_json`). Answer: `{"text": "..."}`. `GET /v1/models` lists the models.

Text to speech, `POST /v1/audio/speech`, JSON: `model`, `input`, optional `voice`, `speed`,
`response_format` (`wav`, `mp3`, `opus`, `aac`, `flac`, `pcm`). Answer: the audio. `pcm` is 24 kHz,
16-bit, mono and is sent while it is generated. Two extras: `language` (`ru` or `en`; empty means
"by the script of the text") and `stream: true` (a wav that is sent while it is generated). The
model name `auto` picks Piper `irina` for Russian text and Kokoro for English text.
`GET /v1/models` lists the models with their languages and voices, and `GET /v1/voices?model=...`
lists voices, so a settings page can offer a drop-down.

### Piper contract

The text-to-speech service reaches Piper over HTTP on `127.0.0.1:8608`. Piper's code is GPL-3.0, so it runs as its own process
and none of its code is in this repository or imported by the other servers. The process is **Piper's own HTTP server**, which
the `piper-tts` package ships (install it with `pip install "piper-tts[http]"`; module `piper_tts.http_server`, version 1.9.0 checked):

```
python -m piper_tts.http_server -m ru_RU-irina-medium --host 127.0.0.1 --port 8608 --data-dir <folder with the voice files>
```

Always pass `--host 127.0.0.1`: Piper's default is `0.0.0.0` (every network interface). `-m` is the voice that is loaded at
start; other voices in `--data-dir` are loaded on their first request. The calls our `tts` service makes:

- `POST /synthesize`, JSON `{"voice": "ru_RU-irina-medium", "text": "...", "length_scale": 1.0}`. Answer: one complete WAV
  (mono, 16-bit, the voice's own sample rate). `length_scale` is the inverse of speed: our `speed` 1.5 is `length_scale` 0.67
  (all three voices have a base of 1.0). An unknown `voice` silently falls back to the loaded voice, so the `tts` service
  maps the short names (`irina`, `dmitri`, `lessac`) to the file names itself.
- `GET /health`: `{"status": "healthy"}` with status 200 (the `tts` service uses only the status code).

What differs from a purpose-built streaming wrapper, and what `tts_server.py` does about it: Piper's own server answers after
the whole text is synthesized, so the first audio comes after the full sentence (Piper is fast: about 0.1 s for a short
sentence on an M-series Mac) instead of per sentence; `tts_server.py` cuts the WAV into short pieces so the rest of the audio
path is unchanged. Anything else that answers these two calls on :8608 will do.

The servers in [mac/](mac/) follow the two endpoints above exactly; [linux-nvidia/](linux-nvidia/) describes the same
contract for a PC.

## Settings in the app

Voice typing, Settings, the Voice typing section, preset **Self-hosted (OpenAI-compatible)**:

| field | value |
|---|---|
| server | `http://localhost:8606/v1` |
| model | `gigaam-v4` or `whisper-large-v3-turbo` |
| key | leave empty |

Spoken replies use the same kind of fields once your version of the app has them:

| field | value |
|---|---|
| server | `http://localhost:8607/v1` |
| model | `piper-irina`, `piper-dmitri`, `piper-lessac`, `kokoro` or `qwen3-tts` |
| voice | the name `GET /v1/voices` shows, for example `irina`, `af_heart`, `ryan` |

`voice-profile <name>` prints exactly these values for the profile you chose.

## Safety

The servers have no sign-in. They listen on `127.0.0.1` only, so only programs on the same
computer can reach them; keep it that way. To use them from another computer, forward the ports
over SSH (see [mac/](mac/)), do not open them to the network. A web page in your browser can call them only
if it is on the allow-list: by default `https://theprototype.app` and `localhost` / `127.0.0.1` pages (any port); any
other site gets 403. Change the list with `VOICE_ALLOW_ORIGINS`, see [mac/](mac/). Requests and their text are never written to the logs.
