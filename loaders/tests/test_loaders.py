#!/usr/bin/env python3
"""Tests for ai-model and the Inkling server. No model, no GPU, no network: python3 tests/test_loaders.py"""
import json, os, shutil, socket, subprocess, sys, tempfile, time, unittest, urllib.error, urllib.request

HERE = os.path.dirname(os.path.realpath(__file__))
ROOT = os.path.dirname(HERE)
CLI = os.path.join(ROOT, "ai-model")
NOPROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def script(path, body):
    with open(path, "w") as f:
        f.write("#!/bin/sh\n" + body)
    os.chmod(path, 0o755)
    return path


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="ai-model-test-")
        self.hub = os.path.join(self.tmp, "hub")
        os.makedirs(self.hub)
        self.fake = script(os.path.join(self.tmp, "llama-server"), 'exec "%s" "%s" "$@"\n' % (sys.executable, os.path.join(HERE, "fake_llama_server.py")))
        self.env = dict(os.environ, AI_MODEL_HOME=os.path.join(self.tmp, "state"), AI_MODEL_HUB=self.hub,
                        AI_MODEL_LLAMA_SERVER=self.fake, AI_MODEL_MIN_FREE_GB="0")
        for k in ("AI_MODEL_BUSY_CMD", "AI_MODEL_PULL_CMD", "AI_MODEL_ALLOW_MULTIPLE", "AI_MODEL_LLAMA_SERVER_PRISM", "AI_MODEL_PORT"):
            self.env.pop(k, None)
        self.started = []

    def tearDown(self):
        for n in self.started:
            self.run_cli(n, "stop", "--force")
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_cli(self, *args, **env):
        r = subprocess.run([sys.executable, CLI] + list(args), env=dict(self.env, **env), stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, text=True, timeout=120)
        return r.returncode, r.stdout

    def put(self, repo, *files, commit="c0ffee0000000000000000000000000000000000"):
        snap = os.path.join(self.hub, "models--" + repo.replace("/", "--"), "snapshots", commit)
        for f in files:
            os.makedirs(os.path.dirname(os.path.join(snap, f)), exist_ok=True)
            open(os.path.join(snap, f), "w").write("x")
        return snap

    def start(self, name, *args, **env):
        self.started.append(name)
        return self.run_cli(name, "start", *args, **env)


class Cli(Base):
    def test_list_and_usage(self):
        rc, out = self.run_cli("list")
        self.assertEqual(rc, 0, out)
        self.assertIn("qwen3-0.6b", out)
        self.assertEqual(self.run_cli("no-such-model", "start")[0], 2)
        self.assertEqual(self.run_cli("qwen3-0.6b", "start", "--quant", "nope")[0], 2)

    def test_start_needs_pull(self):
        rc, out = self.start("qwen3-0.6b", "--port", str(free_port()))
        self.assertEqual(rc, 1, out)
        self.assertIn("not downloaded", out)

    def test_pull_with_own_command_and_floor(self):
        log = os.path.join(self.tmp, "pull.args")
        snap = os.path.join(self.hub, "models--unsloth--Qwen3-0.6B-GGUF", "snapshots", "abc")
        cmd = script(os.path.join(self.tmp, "pull"), 'echo "$@" > %s\nmkdir -p %s && echo x > %s/Qwen3-0.6B-Q4_K_M.gguf\n' % (log, snap, snap))
        rc, out = self.run_cli("qwen3-0.6b", "pull", AI_MODEL_PULL_CMD=cmd, AI_MODEL_MIN_FREE_GB="100000000")
        self.assertEqual(rc, 5, out)
        self.assertFalse(os.path.exists(log), "the floor must stop the pull before the command runs")
        rc, out = self.run_cli("qwen3-0.6b", "pull", AI_MODEL_PULL_CMD=cmd)
        self.assertEqual(rc, 0, out)
        self.assertEqual(open(log).read().split(), ["unsloth/Qwen3-0.6B-GGUF", "main", "*-Q4_K_M.gguf"])
        os.remove(log)
        rc, out = self.run_cli("qwen3-0.6b", "pull", AI_MODEL_PULL_CMD=cmd)
        self.assertEqual(rc, 0, out)
        self.assertIn("already here", out)
        self.assertFalse(os.path.exists(log))

    def test_pull_reports_a_failed_or_empty_download(self):
        self.assertEqual(self.run_cli("qwen3-0.6b", "pull", AI_MODEL_PULL_CMD="false")[0], 1)
        rc, out = self.run_cli("qwen3-0.6b", "pull", AI_MODEL_PULL_CMD="true")
        self.assertEqual(rc, 1, out)
        self.assertIn("not complete", out)

    def test_busy_check_refuses_pull_start_stop(self):
        self.put("unsloth/Qwen3-0.6B-GGUF", "Qwen3-0.6B-Q4_K_M.gguf")
        flag = os.path.join(self.tmp, "busy")
        busy = script(os.path.join(self.tmp, "busy-check"), '[ -e %s ] && { echo "held by bench ($1)"; exit 3; }; exit 0\n' % flag)
        port = str(free_port())
        self.assertEqual(self.start("qwen3-0.6b", "--port", port, AI_MODEL_BUSY_CMD=busy)[0], 0)
        open(flag, "w").close()
        rc, out = self.run_cli("qwen3-0.6b", "stop", AI_MODEL_BUSY_CMD=busy)
        self.assertEqual(rc, 3, out)
        self.assertIn("held by bench (stop)", out)
        self.assertEqual(self.run_cli("qwen3-0.6b", "status", AI_MODEL_BUSY_CMD=busy)[0], 0, "status is read-only: never refused")
        self.assertEqual(self.run_cli("qwen3-0.6b", "stop", "--force", AI_MODEL_BUSY_CMD=busy)[0], 0)
        self.assertEqual(self.start("qwen3-0.6b", "--port", port, AI_MODEL_BUSY_CMD=busy)[0], 3)
        self.assertEqual(self.run_cli("arete-27b", "pull", AI_MODEL_BUSY_CMD=busy, AI_MODEL_PULL_CMD="true")[0], 3)

    def test_start_status_health_stop_and_one_at_a_time(self):
        self.put("unsloth/Qwen3-0.6B-GGUF", "Qwen3-0.6B-Q4_K_M.gguf")
        self.put("bartowski/NousResearch_Arete-27B-GGUF", "NousResearch_Arete-27B-Q4_K_M.gguf")
        port = free_port()
        rc, out = self.start("qwen3-0.6b", "--port", str(port), "--ctx", "4096", "--ngl", "0", "--", "--load-seconds", "3")
        self.assertEqual(rc, 0, out)
        self.assertIn("1-token chat ok", out)
        log = open(os.path.join(self.env["AI_MODEL_HOME"], "logs", "qwen3-0.6b.log")).read()
        for want in ("Qwen3-0.6B-Q4_K_M.gguf", "--port %d" % port, "-c 4096", "-ngl 0", "--jinja", "--alias qwen3-0.6b"):
            self.assertIn(want, log)
        self.assertEqual(self.run_cli("qwen3-0.6b", "status")[0], 0)
        self.assertEqual(self.run_cli("qwen3-0.6b", "health")[0], 0)
        self.assertIn("already running", self.start("qwen3-0.6b")[1])
        rc, out = self.start("arete-27b", "--port", str(free_port()))
        self.assertEqual(rc, 4, out)
        self.assertIn("One model at a time", out)
        rc, out = self.start("arete-27b", "--port", str(port), AI_MODEL_ALLOW_MULTIPLE="1")
        self.assertEqual(rc, 1, out)
        self.assertIn("already answers", out)
        pid = json.load(open(os.path.join(self.env["AI_MODEL_HOME"], "run", "qwen3-0.6b.json")))["pid"]
        self.assertEqual(self.run_cli("qwen3-0.6b", "stop")[0], 0)
        with self.assertRaises(OSError):
            os.kill(pid, 0)
        self.assertEqual(self.run_cli("qwen3-0.6b", "status")[0], 1)
        self.assertEqual(self.run_cli("qwen3-0.6b", "stop")[0], 0)
        self.assertEqual(self.start("arete-27b", "--port", str(port))[0], 0, "the slot is free after stop")

    def test_server_that_dies_is_reported(self):
        self.put("unsloth/Qwen3-0.6B-GGUF", "Qwen3-0.6B-Q4_K_M.gguf")
        rc, out = self.start("qwen3-0.6b", "--port", str(free_port()), "--", "--die")
        self.assertEqual(rc, 1, out)
        self.assertIn("cannot load model", out)
        self.assertEqual(os.listdir(os.path.join(self.env["AI_MODEL_HOME"], "run")), [])

    def test_split_gguf_must_be_whole(self):
        self.put("unsloth/Qwen4-35B-A3B-GGUF", "UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf")
        self.assertIn("not downloaded", self.start("qwen4-35b-a3b", "--port", str(free_port()))[1])
        self.put("unsloth/Qwen4-35B-A3B-GGUF", "UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00002-of-00002.gguf")
        rc, out = self.start("qwen4-35b-a3b", "--port", str(free_port()), "--", "-ncmoe", "6")
        self.assertEqual(rc, 0, out)
        log = open(os.path.join(self.env["AI_MODEL_HOME"], "logs", "qwen4-35b-a3b.log")).read()
        self.assertIn("00001-of-00002.gguf", log)
        self.assertIn("-ncmoe 6", log)

    def test_prism_packing_never_uses_the_stock_binary(self):
        self.put("prism-ml/Ternary-Bonsai-2.5-27B-GGUF", "Ternary-Bonsai-2.5-27B-PTQ1_0.gguf", "Ternary-Bonsai-2.5-27B-Q2_0.gguf")
        rc, out = self.start("bonsai-2.5-27b", "--quant", "PTQ1_0", "--port", str(free_port()))
        self.assertNotEqual(rc, 0)
        self.assertIn("AI_MODEL_LLAMA_SERVER_PRISM", out)
        rc, out = self.start("bonsai-2.5-27b", "--quant", "PTQ1_0", "--port", str(free_port()), AI_MODEL_LLAMA_SERVER_PRISM=self.fake)
        self.assertEqual(rc, 0, out)
        self.assertIn("PTQ1_0.gguf", open(os.path.join(self.env["AI_MODEL_HOME"], "logs", "bonsai-2.5-27b.log")).read())

    def test_pages_match_the_registry(self):
        r = subprocess.run([sys.executable, os.path.join(ROOT, "gen-pages.py"), "--check"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)


class InklingServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = free_port()
        cls.p = subprocess.Popen([sys.executable, os.path.join(ROOT, "inkling_openai_server.py"), "--backend", "echo", "--model-id",
                                  "test/inkling", "--port", str(cls.port), "--ctx", "64"], stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                cls.req("GET", "/health"); break
            except OSError:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.p.terminate(); cls.p.wait()

    @classmethod
    def req(cls, method, path, body=None, raw=False):
        r = urllib.request.Request("http://127.0.0.1:%d%s" % (cls.port, path), method=method,
                                   data=json.dumps(body).encode() if body is not None else None)
        with NOPROXY.open(r, timeout=20) as f:
            data = f.read().decode()
            return (f.status, dict(f.headers), data if raw else json.loads(data or "null"))

    def chat(self, **kw):
        return self.req("POST", "/v1/chat/completions", dict({"model": "test/inkling", "messages": [{"role": "user", "content": "red green blue"}]}, **kw))

    def test_models(self):
        self.assertEqual(self.req("GET", "/v1/models")[2]["data"][0]["id"], "test/inkling")

    def test_chat_and_length(self):
        _, _, out = self.chat(max_tokens=1)
        self.assertEqual(out["choices"][0]["message"], {"role": "assistant", "content": "red"})
        self.assertEqual(out["choices"][0]["finish_reason"], "length")
        self.assertEqual(out["usage"], {"prompt_tokens": 3, "completion_tokens": 1, "total_tokens": 4})

    def test_stop_string(self):
        out = self.chat(max_tokens=9, stop=["blue"])[2]
        self.assertEqual(out["choices"][0]["message"]["content"], "red green ")
        self.assertEqual(out["choices"][0]["finish_reason"], "stop")

    def test_stream(self):
        _, headers, raw = self.req("POST", "/v1/chat/completions", {"messages": [{"role": "user", "content": "a b"}], "max_tokens": 4, "stream": True}, raw=True)
        self.assertIn("text/event-stream", headers["Content-Type"])
        events = [l[6:] for l in raw.split("\n") if l.startswith("data: ")]
        self.assertEqual(events[-1], "[DONE]")
        chunks = [json.loads(e) for e in events[:-1]]
        self.assertEqual("".join(c["choices"][0]["delta"].get("content", "") for c in chunks), "a b a b")
        self.assertEqual(chunks[-1]["choices"][0]["finish_reason"], "length")
        self.assertEqual(chunks[-1]["usage"]["completion_tokens"], 4)

    def test_errors_and_cors(self):
        for body, code in (({"messages": []}, 400), ({"messages": [{"role": "user", "content": "x"}], "max_tokens": 100}, 400)):
            with self.assertRaises(urllib.error.HTTPError) as e:
                self.req("POST", "/v1/chat/completions", body)
            self.assertEqual(e.exception.code, code)
        _, headers, _ = self.req("OPTIONS", "/v1/chat/completions")
        self.assertEqual(headers["Access-Control-Allow-Origin"], "https://theprototype.app")
        self.assertIn("Authorization", headers["Access-Control-Allow-Headers"])

    def test_ai_model_health_passes_against_it(self):
        r = subprocess.run([sys.executable, CLI, "inkling-small", "health", "--port", str(self.port)],
                           env=dict(os.environ, AI_MODEL_HOME=tempfile.mkdtemp()), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.assertEqual(r.returncode, 0, r.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=1, warnings="ignore")
