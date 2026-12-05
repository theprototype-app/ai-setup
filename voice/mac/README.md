# Voice services on a Mac

Three small services that start at login, listen on `127.0.0.1` only, load a model when it is
first used and drop it again when it has been idle:

| LaunchAgent | port | what |
|---|---:|---|
| `ai.voice.stt` | 8606 | speech to text: GigaAM v4, Whisper large-v3-turbo |
| `ai.voice.tts` | 8607 | text to speech: one endpoint, `model` picks Kokoro, Piper or Qwen3-TTS |
| `ai.voice.piper` | 8608 | Piper in its own process (its code is GPL-3.0, see below); only the `tts` service talks to it |

Needs an Apple-silicon Mac, Python 3.12, `ffmpeg` (`brew install ffmpeg`) and about 10 GB of disk.
What each model is good for: [../README.md](../README.md).

Everything lives under one folder, here `~/voice-lab` (any folder works; set `VOICE_HOME` to it):

```
~/voice-lab/
  server/      the Python files from this repository, plus piper_server.py made on your machine (step 1)
  bin/         voice-start, voice-stop, voice-profile
  venvs/       voice/ and voice-tts/ (two Python environments)
  models/piper the Piper voices
  samples/     ru.wav and en.wav, only for `voice-profile --measure`
  run/ logs/   made on first start
```

## 1. Install

```
export VOICE_HOME=~/voice-lab
mkdir -p $VOICE_HOME/{server,bin,models/piper,samples,run,logs}
cp voice/mac/server/* $VOICE_HOME/server/
cp voice/mac/bin/* $VOICE_HOME/bin/

# the main environment: speech to text, Kokoro, Qwen3-TTS, the HTTP layer
python3.12 -m venv $VOICE_HOME/venvs/voice
$VOICE_HOME/venvs/voice/bin/pip install -r voice/mac/requirements-voice.txt
$VOICE_HOME/venvs/voice/bin/python -m spacy download en_core_web_sm        # Kokoro's English text front end

# Piper in its own environment: this is the only GPL-3.0 code, and nothing else imports it
# (make-piper-server.sh writes the small Piper wrapper on your machine; see the licence note below)
python3.12 -m venv $VOICE_HOME/venvs/voice-tts
$VOICE_HOME/venvs/voice-tts/bin/pip install piper-tts==1.9.0
$VOICE_HOME/venvs/voice-tts/bin/python -m piper.download_voices --download-dir $VOICE_HOME/models/piper \
  ru_RU-irina-medium ru_RU-dmitri-medium en_US-lessac-medium
sh $VOICE_HOME/server/make-piper-server.sh      # writes $VOICE_HOME/server/piper_server.py
```

Download the models once, with the network on (the agents later run with `HF_HUB_OFFLINE=1`, so they
never fetch anything by themselves). Each line is one model; skip the ones you do not want:

```
$VOICE_HOME/venvs/voice/bin/python -c "import gigaam; gigaam.load_model('v4_rnnt')"          # 0.5 GB, into ~/.cache/gigaam
$VOICE_HOME/venvs/voice/bin/hf download mlx-community/whisper-large-v3-turbo                  # 1.6 GB
$VOICE_HOME/venvs/voice/bin/hf download mlx-community/Kokoro-82M-bf16                         # 0.3 GB
$VOICE_HOME/venvs/voice/bin/hf download mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-bf16    # 3.6 GB
```

The Piper code is GPL-3.0 and each voice has its own licence (see the voice's model card in the Piper
voices repository). This repository holds no Piper-importing code: the small wrapper that serves Piper over HTTP
(`piper_server.py`) is written on your machine by `server/make-piper-server.sh` next to your own `piper-tts` install, so it
is never distributed from here. It runs as its own process and the other servers only call it over HTTP. The contract it
serves is in [../README.md](../README.md) ("Piper wrapper contract"); anything that answers it on :8608 will do.

Then write the three LaunchAgents and start them:

```
$VOICE_HOME/server/install-launchagents.sh
$VOICE_HOME/bin/voice-start
```

`install-launchagents.sh` writes `~/Library/LaunchAgents/ai.voice.{stt,tts,piper}.plist` for your
folder and loads them. They run at login and restart if they die (`RunAtLoad`, `KeepAlive`). They use
the `Interactive` process class on purpose: with `Background` macOS runs a service on the slow cores and
Piper took three times as long to answer.

## 2. Try it

```
curl -s http://127.0.0.1:8607/v1/models | python3 -m json.tool | head -30
curl -s http://127.0.0.1:8607/v1/audio/speech -H 'Content-Type: application/json' \
  -d '{"model":"piper-irina","input":"Привет! Это проверка голоса."}' -o hello.wav && afplay hello.wav
curl -s http://127.0.0.1:8606/v1/audio/transcriptions -F file=@hello.wav -F model=gigaam-v4
```

The two services answer `/health` (what is loaded, memory used); the logs are in `$VOICE_HOME/logs/`.

## 3. Profiles: one command each

```
$VOICE_HOME/bin/voice-profile fast-ru      # GigaAM v4 + Piper irina
$VOICE_HOME/bin/voice-profile natural-ru   # GigaAM v4 + Qwen3-TTS
$VOICE_HOME/bin/voice-profile english      # Whisper turbo + Kokoro
$VOICE_HOME/bin/voice-profile off          # stop the services, unload every model
$VOICE_HOME/bin/voice-profile status       # what was applied and what is in memory
```

A profile starts the services if they are down, loads its models, unloads the others and prints the
settings to type into the app (add `--json` for the same as JSON; it is also written to
`$VOICE_HOME/run/voice-profile.json`). `--no-warm` skips loading, `--measure` times file in to first
audio out (it needs `samples/ru.wav` and `samples/en.wav`, short 16 kHz mono recordings of one
sentence each). The AI window's own model is listed as `aiChat` in the output; the profile
does not start it.

```
profile: fast-ru - Fast Russian: GigaAM v4 + Piper irina (instant, plainer voice)

ThePrototype settings (Settings > AI window; every field is a typed value, no key needed):
  Voice typing    server: http://127.0.0.1:8606/v1   model: gigaam-v4
  Speak replies   server: http://127.0.0.1:8607/v1
                  ru: model piper-irina, voice irina
                  en: model piper-lessac, voice lessac
  AI chat         server: http://127.0.0.1:8610/v1   model: your-chat-model
```

Edit the `PROFILES` table at the top of `voice-profile` to make your own combination.

## 4. Memory

| in memory | about |
|---|---:|
| the three services idle, no model | 0.5 GB |
| Piper voices (always loaded, part of the 0.5 GB above) | 0.3 GB |
| GigaAM v4 | 0.7 GB more |
| Whisper large-v3-turbo | 2.4 GB more |
| Kokoro | 0.8 GB more |
| Qwen3-TTS | 4.6 GB more |

After a model is dropped its GPU memory is free again (MLX reports 0); the process can still show a few
GB of "resident" size in Activity Monitor, which is the model file's cache and is given back when
something else needs the memory.

A model is dropped after 15 minutes idle (Qwen3-TTS and Whisper after 5). Change it with
`VOICE_IDLE_QWEN_S`, `VOICE_IDLE_KOKORO_S`, `VOICE_IDLE_GIGAAM_S`, `VOICE_IDLE_WHISPER_S` (seconds,
0 = never) in the plist, or let the profile decide.

## 5. Reaching it from another computer

Do not open the ports. Forward them over SSH from the computer that runs the app's browser:

```
ssh -N -L 8606:127.0.0.1:8606 -L 8607:127.0.0.1:8607 user@192.0.2.10
```

then use `http://localhost:8606/v1` and `http://localhost:8607/v1` in the app as above.

Which web pages may call the services: by default only `https://theprototype.app` and pages on `localhost` or
`127.0.0.1` (any port, http or https); a page on any other site is refused with 403. To narrow or widen the list, set it
when you install the agents; the value is the whole list, comma-separated, `host:*` means any port, `*` means every page
(only if you mean it), for example
`VOICE_ALLOW_ORIGINS="https://theprototype.app" $VOICE_HOME/server/install-launchagents.sh`.

## 6. Stop, remove

`voice-stop` unloads the agents until the next login. To keep them off: `launchctl disable gui/$(id -u)/ai.voice.stt`
(and `.tts`, `.piper`). To remove: `voice-stop`, delete the three `ai.voice.*.plist` files from
`~/Library/LaunchAgents/`, then delete `$VOICE_HOME`.

Problems: [../../troubleshooting.md](../../troubleshooting.md).
