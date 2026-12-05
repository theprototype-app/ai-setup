# Voice services on a Linux PC with an NVIDIA GPU

**Documented only: this page was not run on a PC.** It says what carries over from the
[Mac setup](../mac/README.md) and what has to be swapped, so you can build the same thing with the
same two endpoints and the same profile names. If you get it running, a pull request with the
working steps is welcome.

## What stays the same

- The HTTP contract in [../README.md](../README.md): `POST /v1/audio/transcriptions`,
  `POST /v1/audio/speech`, `GET /v1/models`, `GET /v1/voices`. The app only sees this, so the
  settings (`http://localhost:8606/v1`, `http://localhost:8607/v1`) and the model names do not change.
- The three-process layout: speech to text on 8606, text to speech on 8607, Piper on 8608 in its own
  process (its code is GPL-3.0; its small wrapper is written on your machine by `make-piper-server.sh`).
- `server/vcommon.py` (CORS allow-list, idle unloading, audio helpers), the request handling in `stt_server.py`
  and `tts_server.py`, the generated `piper_server.py` and `bin/voice-profile`: plain Python with no Mac
  dependency apart from the engine loaders listed below.
- Localhost only, no key, no open ports: `127.0.0.1`, and SSH forwarding for another computer
  (`ssh -N -L 8606:127.0.0.1:8606 -L 8607:127.0.0.1:8607 user@192.0.2.10`).

## What has to be swapped

The Mac servers use Apple's MLX for three models. On NVIDIA each needs another loader, in the
`_load_*` / `_mlx_load` functions at the top of `stt_server.py` and `tts_server.py`:

| model | on the Mac | on a PC (to try) |
|---|---|---|
| GigaAM v4 | `gigaam.load_model("v4_rnnt", device="mps")` | the same package, `device="cuda"` (it is PyTorch); the environment variable `VOICE_GIGAAM_DEVICE=cuda` selects it already |
| Whisper large-v3-turbo | `mlx-whisper` | `faster-whisper` (CTranslate2) with the `large-v3-turbo` model on CUDA |
| Kokoro-82M | `mlx-audio` | the `kokoro` PyTorch package, or an ONNX build, on CUDA or CPU |
| Qwen3-TTS 1.7B | `mlx-audio` | the model's own PyTorch code on CUDA (see its model card); streaming has to be done by the loader |
| Piper | `piper-tts` on the CPU | unchanged (CPU is enough; Piper also has a CUDA option) |

`ffmpeg` comes from your package manager. Plan for roughly 6 GB of GPU memory while Qwen3-TTS is
loaded (an estimate from its size, not a measurement); the other models are well under 3 GB.

## Keeping it running (systemd)

A user unit per service, loopback only, restarted if it dies, the same as the Mac's LaunchAgents.
Example for the text-to-speech service (copy it for `stt` and `piper`, changing the script and the
Python environment):

```
# ~/.config/systemd/user/voice-tts.service
[Unit]
Description=Voice: text to speech (loopback only)

[Service]
Environment=VOICE_HOME=%h/voice-lab
Environment=HF_HUB_OFFLINE=1
ExecStart=%h/voice-lab/venvs/voice/bin/python -I %h/voice-lab/server/tts_server.py
Restart=on-failure
RestartSec=20

[Install]
WantedBy=default.target
```

```
systemctl --user daemon-reload
systemctl --user enable --now voice-piper voice-tts voice-stt
loginctl enable-linger "$USER"      # keep them running without a login session
```

`bin/voice-start` and `bin/voice-stop` on the Mac call `launchctl`; on Linux replace them with
`systemctl --user start|stop voice-piper voice-tts voice-stt`, in that order (Piper first).

## Profiles

`voice-profile` works unchanged once the services answer: it only talks HTTP to ports 8606 and 8607
and starts nothing itself except through `bin/voice-start`.
