#!/bin/zsh
# Write the three LaunchAgents (stt, tts, piper) for this folder's VOICE_HOME and load them.
#   VOICE_HOME=... ./install-launchagents.sh [--write-only]
# Paths inside a plist must be absolute, so they are generated, not shipped.
here=${0:A:h}
VH=${VOICE_HOME:-${here:h}}
PLD=$HOME/Library/LaunchAgents
mkdir -p $PLD $VH/logs $VH/run
# VOICE_ALLOW_ORIGINS="https://theprototype.app,http://localhost:*" replaces the default list of web pages that may call the services
# (default: https://theprototype.app and http(s)://localhost or 127.0.0.1 on any port)
ORIG=""; [[ -n $VOICE_ALLOW_ORIGINS ]] && ORIG="
    <key>VOICE_ALLOW_ORIGINS</key><string>$VOICE_ALLOW_ORIGINS</string>"
mk() {  # name venv script   (script "-" = Piper's own HTTP server, run as a module)
  if [[ $3 == - ]]; then
    ARGV="<string>-m</string><string>piper_tts.http_server</string><string>-m</string><string>ru_RU-irina-medium</string><string>--host</string><string>127.0.0.1</string><string>--port</string><string>8608</string><string>--data-dir</string><string>$VH/models/piper</string>"
  else
    ARGV="<string>$here/$3</string>"
  fi
  cat > $PLD/ai.voice.$1.plist <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>ai.voice.$1</string>
  <key>ProgramArguments</key><array><string>$VH/venvs/$2/bin/python</string><string>-I</string>$ARGV</array>
  <key>WorkingDirectory</key><string>$here</string>
  <key>EnvironmentVariables</key><dict>
    <key>HOME</key><string>$HOME</string>
    <key>VOICE_HOME</key><string>$VH</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
    <key>HF_HUB_OFFLINE</key><string>1</string>
    <key>HF_HUB_DISABLE_TELEMETRY</key><string>1</string>
    <key>DO_NOT_TRACK</key><string>1</string>
    <key>TOKENIZERS_PARALLELISM</key><string>false</string>
    <key>PYTHONUNBUFFERED</key><string>1</string>$ORIG
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>20</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$VH/logs/voice-$1.log</string>
  <key>StandardErrorPath</key><string>$VH/logs/voice-$1.log</string>
</dict></plist>
PL
  plutil -lint $PLD/ai.voice.$1.plist >/dev/null || exit 1
}
mk stt voice stt_server.py; mk tts voice tts_server.py; mk piper voice-tts -
print "wrote $PLD/ai.voice.{stt,tts,piper}.plist (VOICE_HOME=$VH)"
[[ $1 == --write-only ]] && exit 0
for n in piper tts stt; do
  launchctl bootout gui/$(id -u)/ai.voice.$n 2>/dev/null
  launchctl bootstrap gui/$(id -u) $PLD/ai.voice.$n.plist && print "loaded ai.voice.$n"
done
