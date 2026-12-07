#!/usr/bin/env python3
"""aibench.py: benchmark local models end to end with one command, one variant at a time.

  python3 aibench.py run   --config bench.json [--only KEY,KEY] [--steps fetch,speed,toolmap,offload] [--dry-run] [--redo STEP]
  python3 aibench.py table --config bench.json        bits-vs-score table over every variant with results
  python3 aibench.py setup-app --config bench.json    clone + install theprototype core for the tool map

Per variant: fetch (Hugging Face, pinned revision, sha256 checked, through your model cache) -> start the
server on 127.0.0.1 (llama.cpp or mlx-lm) -> speed (output and prompt tok/s at 1k/8k/32k, time to first token,
peak memory and VRAM) -> tool map (84 tasks against the app's real agent tools, full and basic list, N runs)
-> result.json + a markdown row -> offload (keep, delete or move the files to the cache). Every step writes a
done marker, so a rerun resumes. Hold and GPU-pause hooks come from the config. Python 3.9+, standard library.
See README.md next to this file.
"""
import fnmatch, glob, hashlib, json, os, platform, re, shutil, signal, ssl, statistics, subprocess, sys, threading, time
import urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
HF = 'https://huggingface.co'
WIN = os.name == 'nt'
DEPTH_NAMES = {1024: '1k', 8192: '8k', 32768: '32k', 65536: '64k', 131072: '128k'}


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


# ---------------------------------------------------------------- config
def expand(v, base):
    if isinstance(v, str):   # an unset ${VAR} becomes '' (then the default applies)
        v = os.path.expanduser(os.path.expandvars(v))
        return '' if re.search(r'\$\{?\w+\}?', v) else v
    if isinstance(v, list):
        return [expand(x, base) for x in v]
    if isinstance(v, dict):
        return {k: expand(x, base) for k, x in v.items()}
    return v


def path_of(p, base):
    return os.path.normpath(os.path.join(base, p)) if p else None


def load_config(fn):
    base = os.path.dirname(os.path.abspath(fn))
    c = expand(json.load(open(fn)), base)
    c['_base'] = base
    c['out_dir'] = path_of(c.get('out_dir', 'results'), base)
    c['models_dir'] = path_of(c.get('models_dir') or os.environ.get('AI_BENCH_MODELS') or '~/.cache/ai-bench/models', base)
    c['cache_dir'] = path_of(c.get('cache_dir') or os.environ.get('AI_BENCH_CACHE') or '', base)
    return c


def variants(c):
    """every model x variant, merged: the variant's fields win over the model's"""
    out = []
    for m in c.get('models', []):
        vs = m.get('variants') or [{}]
        for v in vs:
            d = {k: x for k, x in m.items() if k != 'variants'}
            d.update(v)
            vk = v.get('key') or v.get('quant') or ''
            d['model_key'] = m['key']
            d['key'] = m['key'] + ('/' + vk if vk else '')
            d['dir'] = os.path.join(c['out_dir'], re.sub(r'[^A-Za-z0-9._-]+', '_', d['key'].replace('/', '__')))
            d.setdefault('ctx', 65536)
            out.append(d)
    return out


# ---------------------------------------------------------------- markers + results
def done(v, step):
    return os.path.exists(os.path.join(v['dir'], step + '.done'))


def mark(v, step, info=None):
    os.makedirs(v['dir'], exist_ok=True)
    json.dump(dict(info or {}, at=time.strftime('%Y-%m-%d %H:%M:%S')), open(os.path.join(v['dir'], step + '.done'), 'w'), indent=1)


def unmark(v, step):
    for f in glob.glob(os.path.join(v['dir'], step + '*.done')):
        os.remove(f)


def result(v):
    f = os.path.join(v['dir'], 'result.json')
    return json.load(open(f)) if os.path.exists(f) else {}


def save_result(v, **kw):
    r = result(v)
    r.update(kw)
    os.makedirs(v['dir'], exist_ok=True)
    tmp = os.path.join(v['dir'], 'result.json.tmp')
    json.dump(r, open(tmp, 'w'), indent=1)
    os.replace(tmp, os.path.join(v['dir'], 'result.json'))


# ---------------------------------------------------------------- hooks: hold + GPU pause
def sh(cmd, env=None, timeout=None):
    try:
        return subprocess.run(cmd, shell=True, env=dict(os.environ, **(env or {})), timeout=timeout).returncode
    except subprocess.TimeoutExpired:
        return 124


def gate_reason(c):
    h = c.get('hold') or {}
    for f in h.get('wait_files') or []:
        if os.path.exists(f):
            return 'wait file present: ' + os.path.basename(f)
    if h.get('pause_check') and sh(h['pause_check'], timeout=120) != 0:
        return 'pause check says wait'
    return None


def acquire(c, dry):
    h = c.get('hold') or {}
    if dry:
        log('dry run: would wait for wait_files/pause_check, then run hold.acquire:', h.get('acquire') or '(none)')
        return
    secs = int(h.get('max_hold_min', 60)) * 60
    said = None
    while True:
        why = gate_reason(c)
        if not why and h.get('acquire'):
            rc = sh(h['acquire'], {'AI_BENCH_HOLD_SECONDS': str(secs)}, timeout=int(h.get('acquire_timeout_s', 7200)))
            why = None if rc == 0 else 'hold.acquire exit %d' % rc
        if not why:
            log('hold taken')
            return
        if why != said:
            log('waiting:', why)
            said = why
        time.sleep(int(h.get('retry_s', 60)))


def release(c, dry):
    h = c.get('hold') or {}
    if not dry and h.get('release'):
        sh(h['release'], timeout=300)
        log('hold released')


def gate_env(c):
    h = c.get('hold') or {}
    e = {'AI_BENCH_WAIT_FILES': os.pathsep.join(h.get('wait_files') or [])}
    if h.get('pause_check'):
        e['AI_BENCH_PAUSE_CMD'] = h['pause_check']
    return e


# ---------------------------------------------------------------- fetch
def http_json(url):
    hd = {'User-Agent': 'ai-bench'}
    if os.environ.get('HF_TOKEN'):
        hd['Authorization'] = 'Bearer ' + os.environ['HF_TOKEN']
    with urllib.request.urlopen(urllib.request.Request(url, headers=hd), timeout=60) as r:
        return json.load(r)


def hf_meta(repo, rev):
    d = http_json('%s/api/models/%s/revision/%s?blobs=true' % (HF, repo, rev or 'main'))
    files = {s['rfilename']: dict(size=s.get('size') or (s.get('lfs') or {}).get('size'), sha256=(s.get('lfs') or {}).get('sha256')) for s in d.get('siblings', [])}
    params = (d.get('gguf') or {}).get('total') or (d.get('safetensors') or {}).get('total')
    return d['sha'], files, params


def pick_files(v, files):
    pats = v.get('file') or v.get('files') or ('*' if v.get('runtime') == 'mlx-lm' else None)
    if not pats:
        raise SystemExit('%s: give "file" (llama.cpp) or "files"' % v['key'])
    pats = [pats] if isinstance(pats, str) else pats
    got = sorted({f for f in files for p in pats if fnmatch.fnmatch(f, p)})
    if v.get('runtime') == 'mlx-lm':
        got = [f for f in got if not os.path.basename(f).startswith('.')]
    if not got:
        raise SystemExit('%s: no file in %s matches %s' % (v['key'], v['repo'], pats))
    return got


def sha256(fn):
    h = hashlib.sha256()
    with open(fn, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''):
            h.update(b)
    return h.hexdigest()


def download(url, dest, size):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    part = dest + '.part'
    have = os.path.getsize(part) if os.path.exists(part) else 0
    hd = {'User-Agent': 'ai-bench'}
    if os.environ.get('HF_TOKEN'):
        hd['Authorization'] = 'Bearer ' + os.environ['HF_TOKEN']
    if have:
        hd['Range'] = 'bytes=%d-' % have
    with urllib.request.urlopen(urllib.request.Request(url, headers=hd), timeout=120) as r:
        if have and r.status != 206:
            have = 0
        with open(part, 'ab' if have else 'wb') as f:
            n, last = have, time.time()
            while True:
                b = r.read(1 << 22)
                if not b:
                    break
                f.write(b)
                n += len(b)
                if time.time() - last > 30:
                    log('  %s %.1f / %.1f GB' % (os.path.basename(dest), n / 1e9, (size or 0) / 1e9))
                    last = time.time()
    os.replace(part, dest)


def step_fetch(c, v, dry):
    commit, files, params = hf_meta(v['repo'], v.get('revision'))
    if v.get('revision') and not commit.startswith(v['revision']) and re.fullmatch(r'[0-9a-f]{7,40}', v['revision']):
        raise SystemExit('%s: revision %s resolved to %s' % (v['key'], v['revision'], commit))
    names = pick_files(v, files)
    sub = os.path.join(v['repo'].replace('/', '--'), commit)
    rows = []
    for n in names:
        meta = files[n]
        spots = [(os.path.join(c['models_dir'], sub, n), 'models_dir')]
        if c['cache_dir']:
            spots.append((os.path.join(c['cache_dir'], sub, n), 'cache'))
        if n.endswith('.gguf'):   # a flat folder of .gguf files works as a cache too (size + sha256 still checked)
            spots += [(os.path.join(d, os.path.basename(n)), w + '-flat') for d, w in ((c['cache_dir'], 'cache'), (c['models_dir'], 'models_dir')) if d]
        hit = next(((p, s) for p, s in spots if os.path.isfile(p) and (not meta['size'] or os.path.getsize(p) == meta['size'])), None)
        dest = spots[0][0]
        if dry:
            log('  %s %.2f GB: %s' % (n, (meta['size'] or 0) / 1e9, ('found in ' + hit[1]) if hit else 'would download to models_dir'))
            rows.append(dict(name=n, size=meta['size'], sha256=meta['sha256'], path=hit[0] if hit else dest))
            continue
        if hit:
            path, src = hit
        else:
            log('  download', n)
            download('%s/%s/resolve/%s/%s' % (HF, v['repo'], commit, n), dest, meta['size'])
            path, src = dest, 'downloaded'
        got = sha256(path) if meta['sha256'] else None
        if meta['sha256'] and got != meta['sha256']:
            raise SystemExit('%s: sha256 mismatch for %s (%s)' % (v['key'], n, src))
        rows.append(dict(name=n, size=os.path.getsize(path), sha256=got, path=path, source=src))
    size = sum(r['size'] or 0 for r in rows if not r['name'].endswith(('.json', '.txt', '.md', '.jinja', '.py', '.model')))
    params = v.get('params_b') and float(v['params_b']) * 1e9 or params
    bpw = round(size * 8 / params, 2) if params and size else None
    if dry:
        log('  revision %s, %.2f GB weights, bpw %s' % (commit, size / 1e9, bpw))
        return dict(commit=commit, files=rows)
    pub = [{k: r[k] for k in ('name', 'size', 'sha256', 'source')} for r in rows]
    save_result(v, key=v['key'], model=v['model_key'], name=v.get('name', v['model_key']), quant=v.get('quant'), repo=v['repo'],
                revision=commit, files=pub, weights_bytes=size, params=params, bpw=bpw, runtime=v['runtime'], ctx=v['ctx'])
    mark(v, 'fetch', dict(commit=commit, paths=[r['path'] for r in rows], downloaded=[r['path'] for r in rows if r['source'] == 'downloaded']))
    return dict(commit=commit, files=rows)


def fetched(v):
    return json.load(open(os.path.join(v['dir'], 'fetch.done')))


# ---------------------------------------------------------------- server + memory sampling
def which(*names):
    for n in names:
        if n and (os.path.isfile(n) or shutil.which(n)):
            return n if os.path.isfile(n) else shutil.which(n)
    return None


def gpu_used_mib(c):
    cmd = c.get('gpu_mem_cmd')
    if cmd == 'none':
        return None
    if not cmd:
        smi = which('nvidia-smi', '/usr/lib/wsl/lib/nvidia-smi')
        if not smi:
            return None
        cmd = '"%s" --query-gpu=memory.used --format=csv,noheader,nounits' % smi
    try:
        out = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=20).stdout
        return sum(float(x) for x in re.findall(r'[\d.]+', out)) or None
    except Exception:
        return None


def tree_rss_kib(pid):
    if WIN:
        try:
            out = subprocess.run(['tasklist', '/FI', 'PID eq %d' % pid, '/FO', 'CSV', '/NH'], capture_output=True, text=True, timeout=20).stdout
            m = re.findall(r'"([\d,.]+) K"', out)
            return int(re.sub(r'\D', '', m[0])) if m else 0
        except Exception:
            return 0
    try:
        out = subprocess.run(['ps', '-A', '-o', 'pid=,ppid=,rss='], capture_output=True, text=True, timeout=20).stdout
    except Exception:
        return 0
    kids, rss = {}, {}
    for ln in out.splitlines():
        p = ln.split()
        if len(p) == 3:
            kids.setdefault(int(p[1]), []).append(int(p[0]))
            rss[int(p[0])] = int(p[2])
    tot, todo = 0, [pid]
    while todo:
        q = todo.pop()
        tot += rss.get(q, 0)
        todo += kids.get(q, [])
    return tot


class Sampler(threading.Thread):
    def __init__(self, c, pid):
        super().__init__(daemon=True)
        self.c, self.pid, self.stop_ = c, pid, False
        self.rss = self.gpu = 0
        self.reset()

    def reset(self):
        self.rss_peak = self.gpu_peak = 0

    def run(self):
        while not self.stop_:
            r = tree_rss_kib(self.pid)
            g = gpu_used_mib(self.c) or 0
            self.rss_peak, self.gpu_peak = max(self.rss_peak, r), max(self.gpu_peak, g)
            time.sleep(1)


class Server:
    def __init__(self, c, v, dry=False):
        self.c, self.v, self.port = c, v, int(c.get('port', 8640))
        self.url = 'http://127.0.0.1:%d' % self.port
        rt = (c.get('runtimes') or {}).get(v['runtime'], {})
        paths = fetched(v)['paths'] if not dry else ['<model file>']
        if v['runtime'] == 'llama.cpp':
            exe = rt.get('server') or os.environ.get('LLAMA_SERVER') or which('llama-server')
            first = sorted(p for p in paths if p.endswith('.gguf'))[0] if not dry else paths[0]
            self.cmd = [exe or 'llama-server', '-m', first, '-c', str(v['ctx']), '--host', '127.0.0.1', '--port', str(self.port)] + rt.get('args', []) + v.get('args', [])
            self.model_id = v['key']
            self.version_cmd = [exe or 'llama-server', '--version']
        elif v['runtime'] == 'mlx-lm':
            py = rt.get('python') or os.environ.get('MLX_PYTHON') or sys.executable
            mdir = os.path.dirname(paths[0]) if not dry else '<model dir>'
            if not dry:   # the snapshot dir: the deepest common parent of the files
                mdir = os.path.commonpath(paths) if len(paths) > 1 else mdir
            self.cmd = [py, '-m', 'mlx_lm.server', '--model', mdir, '--host', '127.0.0.1', '--port', str(self.port)] + rt.get('args', []) + v.get('args', [])
            self.model_id = mdir   # mlx-lm loads whatever "model" names: send its own path
            self.version_cmd = [py, '-c', 'import mlx_lm; print("mlx-lm", mlx_lm.__version__)']
        else:
            raise SystemExit('%s: runtime must be llama.cpp or mlx-lm' % v['key'])
        self.env = dict(os.environ, **{k: str(x) for k, x in (rt.get('env') or {}).items()})
        self.p = self.sampler = None

    def version(self):
        try:
            o = subprocess.run(self.version_cmd, capture_output=True, text=True, timeout=60, env=self.env)
            lines = [l for l in (o.stdout + o.stderr).splitlines() if re.search(r'version|mlx-lm', l)]
            return lines[0].strip()[:120] if lines else None
        except Exception:
            return None

    def start(self):
        self.gpu_base = gpu_used_mib(self.c)
        os.makedirs(self.v['dir'], exist_ok=True)
        self.logf = open(os.path.join(self.v['dir'], 'server.log'), 'ab')
        log('server:', ' '.join(os.path.basename(x) if os.sep in x else x for x in self.cmd))
        kw = {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP} if WIN else {'start_new_session': True}
        t0 = time.time()
        self.p = subprocess.Popen(self.cmd, stdout=self.logf, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, env=self.env, **kw)
        while time.time() - t0 < int(self.c.get('server_timeout_s', 1800)):
            if self.p.poll() is not None:
                raise RuntimeError('server exited %s (see server.log)' % self.p.returncode)
            try:
                with urllib.request.urlopen(self.url + '/v1/models', timeout=5) as r:
                    if r.status == 200 and self.ping():
                        self.load_s = round(time.time() - t0, 1)
                        log('server up in %.0f s' % self.load_s)
                        self.sampler = Sampler(self.c, self.p.pid)
                        self.sampler.start()
                        return
            except Exception:
                pass
            time.sleep(3)
        raise RuntimeError('server did not answer in time')

    def ping(self):
        try:
            post(self.url + '/v1/chat/completions', dict(model=self.model_id, messages=[{'role': 'user', 'content': 'Reply with OK.'}], max_tokens=4), 600)
            return True
        except Exception:
            return False

    def stop(self):
        if self.sampler:
            self.sampler.stop_ = True
        if self.p and self.p.poll() is None:
            try:
                if WIN:
                    subprocess.run(['taskkill', '/F', '/T', '/PID', str(self.p.pid)], capture_output=True)
                else:
                    os.killpg(self.p.pid, signal.SIGTERM)
                self.p.wait(60)
            except Exception:
                try:
                    os.killpg(self.p.pid, signal.SIGKILL) if not WIN else None
                except Exception:
                    pass
        self.p = None


def post(url, body, timeout=1800):
    req = urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


# ---------------------------------------------------------------- speed
WORDS = ('river stone lantern market winter harbor paper garden signal copper meadow engine window village orbit '
         'thunder ladder violin desert candle forest mirror bridge rocket canvas pepper silver morning castle').split()


def filler(nchars, seed):
    x, out, n = seed or 1, [], 0
    while n < nchars:
        x = (x * 1103515245 + 12345) & 0x7fffffff
        w = WORDS[x % len(WORDS)] + ('.' if x % 11 == 0 else '')
        out.append(w)
        n += len(w) + 1
    return ' '.join(out)


ASK = '\n\nIgnore the text above. Write a long story about a lighthouse keeper, at least 600 words.'


def stream(srv, text, max_tokens, extra):
    body = dict(model=srv.model_id, messages=[{'role': 'user', 'content': text}], max_tokens=max_tokens, temperature=0, stream=True,
                stream_options={'include_usage': True}, **extra)
    req = urllib.request.Request(srv.url + '/v1/chat/completions', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    t0 = time.time()
    t_first = t_end = None
    n, usage, timings = 0, {}, {}
    with urllib.request.urlopen(req, timeout=3600) as r:
        for raw in r:
            ln = raw.decode('utf-8', 'replace').strip()
            if not ln.startswith('data:') or ln == 'data: [DONE]':
                continue
            try:
                d = json.loads(ln[5:])
            except ValueError:
                continue
            for ch in d.get('choices') or []:
                dl = ch.get('delta') or {}
                if dl.get('content') or dl.get('reasoning_content') or dl.get('reasoning'):
                    t_end = time.time()
                    t_first = t_first or t_end
                    n += 1
            usage = d.get('usage') or usage
            timings = d.get('timings') or timings
    if not t_first:
        raise RuntimeError('no tokens streamed')
    ntok = usage.get('completion_tokens') or n
    out = timings.get('predicted_per_second') or ((ntok - 1) / (t_end - t_first) if t_end > t_first else None)
    pt = usage.get('prompt_tokens')
    pps = timings.get('prompt_per_second') or (pt / (t_first - t0) if pt else None)
    return dict(out_tps=out, prompt_tps=pps, ttft_s=t_first - t0, prompt_tokens=pt, out_tokens=ntok, source='server timings' if timings else 'client clock')


def step_speed(c, v, srv):
    s = c.get('speed') or {}
    depths = s.get('depths', [1024, 8192, 32768])
    reps, mt = int(s.get('reps', 2)), int(s.get('max_tokens', 256))
    extra = dict(v.get('request') or {}, **(s.get('request') or {}))
    if v['runtime'] == 'llama.cpp':
        extra.setdefault('ignore_eos', True)   # a full-length reply at every depth
    stream(srv, filler(400, 7) + ASK, 16, extra)   # warm up
    srv.sampler.reset()
    res = {}
    cpt = 4.0
    for d in depths:
        if d + mt + 64 > int(v['ctx']):
            res[str(d)] = dict(skipped='context %s too small' % v['ctx'])
            continue
        # calibrate characters per token with a 1-token request, then measure with a fresh prefix (no cache hit)
        try:
            r = post(srv.url + '/v1/chat/completions', dict(model=srv.model_id, messages=[{'role': 'user', 'content': 'Note %d.\n' % (d + 1) + filler(int(d * cpt), d + 1) + ASK}], max_tokens=1, **extra))
            pt = (r.get('usage') or {}).get('prompt_tokens')
            if pt:
                cpt = cpt * d / pt
        except Exception as e:
            log('  calibrate %d: %s' % (d, e))
        runs = []
        for i in range(reps):
            runs.append(stream(srv, 'Note %d-%d.\n' % (d, i) + filler(int(d * cpt), d * 31 + i) + ASK, mt, extra))
            log('  %-4s out %.1f tok/s, prompt %.0f tok/s, first token %.2f s (%s prompt tokens)' % (DEPTH_NAMES.get(d, d), runs[-1]['out_tps'] or 0, runs[-1]['prompt_tps'] or 0, runs[-1]['ttft_s'], runs[-1]['prompt_tokens']))
        med = lambda k: statistics.median([x[k] for x in runs if x[k] is not None]) if any(x[k] is not None for x in runs) else None
        res[str(d)] = dict(out_tps=med('out_tps'), prompt_tps=med('prompt_tps'), ttft_s=med('ttft_s'), prompt_tokens=runs[-1]['prompt_tokens'], reps=reps, source=runs[-1]['source'])
    gb = srv.gpu_base or 0
    peak = dict(rss_gib=round(srv.sampler.rss_peak / 2 ** 20, 2) or None,
                vram_gib=round(srv.sampler.gpu_peak / 1024, 2) if srv.sampler.gpu_peak else None,
                vram_delta_gib=round((srv.sampler.gpu_peak - gb) / 1024, 2) if srv.sampler.gpu_peak else None)
    save_result(v, speed=dict(depths=res, max_tokens=mt, temperature=0, load_s=srv.load_s), peak_memory=peak, runtime_version=srv.version())
    mark(v, 'speed')


# ---------------------------------------------------------------- tool map
def core_info(core):
    try:
        ver = json.load(open(os.path.join(core, 'package.json'))).get('version')
        sha = subprocess.run(['git', '-C', core, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip() or None
        return dict(version=ver, commit=sha)
    except Exception:
        return {}


def setup_app(c):
    a = c.get('app') or {}
    core = path_of(a.get('core_dir'), c['_base'])
    if not core:
        raise SystemExit('app.core_dir is not set')
    npm = 'npm.cmd' if WIN else 'npm'
    npx = 'npx.cmd' if WIN else 'npx'
    if not os.path.isdir(core):
        ref = a.get('core_ref') or 'main'
        subprocess.run(['git', 'clone', '--depth', '1', '--branch', ref, 'https://github.com/theprototype-app/core.git', core], check=True)
    for d in (core, os.path.join(core, 'tools', 'agent')):
        if not os.path.isdir(os.path.join(d, 'node_modules')):
            subprocess.run([npm, 'ci'], cwd=d, check=True)
    if not os.path.exists(os.path.join(core, 'certs', 'localhost.key')):
        subprocess.run([npm, 'run', 'certs'], cwd=core, check=True)
    subprocess.run([npx, 'playwright', 'install', 'chromium'], cwd=core, check=True)
    log('app ready:', core_info(core))


def map_summary(fn, profile, want):
    rows = [json.loads(l) for l in open(fn)] if os.path.exists(fn) else []
    rows = [r for r in rows if r['profile'] == profile]
    if not rows:
        return dict(runs=0, want=want)
    n = len(rows)
    p = sum(r['verdict'] == 'pass' for r in rows)
    return dict(runs=n, want=want, pass_=p, partial=sum(r['verdict'] == 'partial' for r in rows), fail=sum(r['verdict'] == 'fail' for r in rows),
                pass_pct=round(100.0 * p / n, 1), median_s=round(statistics.median(r['secs'] for r in rows), 1),
                loops=sum('loop' in r['flags'] for r in rows), turn_cap=sum('turn-cap' in r['flags'] for r in rows))


def ncases(t):
    sys.path.insert(0, os.path.join(HERE, 'toolmap'))
    import cases
    only = set(t['cases'].split(',')) if t.get('cases') else None
    groups = set(t['groups'].split(',')) if t.get('groups') else None
    return sum(1 for x in cases.CASES if (not only or x['id'] in only) and (not groups or x['group'] in groups))


def wait_https(url, secs):
    ctx = ssl.create_default_context()
    ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE
    t0 = time.time()
    while time.time() - t0 < secs:
        try:
            with urllib.request.urlopen(url, timeout=10, context=ctx) as r:
                if r.status < 500:
                    return True
        except urllib.error.HTTPError as e:
            if e.code < 500:
                return True
        except Exception:
            pass
        time.sleep(3)
    return False


def step_toolmap(c, v, srv, profile):
    """-> 'done' | 'again' (paused or window budget reached: rerun resumes)"""
    a, t = c.get('app') or {}, c.get('toolmap') or {}
    core = path_of(a.get('core_dir'), c['_base'])
    if not core or not os.path.isfile(os.path.join(core, 'tools', 'agent', 'src', 'cli.js')):
        raise SystemExit('tool map: app.core_dir is not a ready theprototype core checkout (run setup-app)')
    runs = int(t.get('runs', 3))
    out = os.path.join(v['dir'], 'toolmap')
    os.makedirs(out, exist_ok=True)
    port = int(a.get('port', 7365))
    url = a.get('url') or 'https://localhost:%d/' % port
    req = dict(v.get('request') or {})
    margs = ['run', '--model', v['key'].replace('/', '_'), '--endpoint', srv.url, '--model-id', srv.model_id, '--request', json.dumps(req),
             '--profile', profile, '--runs', str(runs), '--out', out, '--budget-min', str(t.get('window_min', 0))]
    for k in ('groups', 'cases'):
        if t.get(k):
            margs += ['--' + k, t[k]]
    node = which(a.get('node'), 'node') or 'node'
    hostcmd = [node, os.path.join(HERE, 'toolmap', 'host.cjs'), core] + margs
    env = dict(os.environ, APP_URL=url, AI_BENCH_PYTHON=sys.executable, **gate_env(c))
    dev = None
    if a.get('wrap'):   # your own runner starts the dev server (e.g. a slot manager); {core} {port} are filled in
        cmd = [x.replace('{core}', core).replace('{port}', str(port)) for x in a['wrap']] + hostcmd
    else:
        cmd = hostcmd
        if not a.get('url'):
            npm = 'npm.cmd' if WIN else 'npm'
            kw = {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP} if WIN else {'start_new_session': True}
            dev = subprocess.Popen([npm, 'run', 'dev', '--', '--port', str(port), '--strictPort'], cwd=core, stdout=open(os.path.join(v['dir'], 'app-dev.log'), 'ab'), stderr=subprocess.STDOUT, **kw)
            if not wait_https(url, 600):
                dev_stop(dev)
                raise RuntimeError('app dev server did not answer on port %d' % port)
    log('tool map %s: %d runs per task' % (profile, runs))
    kw = {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP} if WIN else {'start_new_session': True}
    tm = subprocess.Popen(cmd, env=env, **kw)
    try:
        rc = tm.wait()
    finally:
        dev_stop(tm)   # on an interrupt: the whole group (slot runner, dev server, host page, runner, bridge)
        dev_stop(dev)
    want = ncases(t) * runs
    s = map_summary(os.path.join(out, 'results.jsonl'), profile, want)
    r = result(v)
    tm = r.get('toolmap', {})
    tm[profile] = s
    save_result(v, toolmap=tm, app=core_info(core), toolmap_settings=dict(temperature=0.6, max_turns=8, runs=runs))
    log('tool map %s: rc %s, %d of %d runs, pass %s' % (profile, rc, s['runs'], want, s.get('pass_pct')))
    if s['runs'] >= want:
        mark(v, 'toolmap-' + profile, dict(rc=rc))
        return 'done'
    if rc in (5, 6, 7):   # 5 session lost, 6 paused, 7 window budget: the next window resumes
        return 'again'
    raise RuntimeError('tool map stopped with rc %s at %d of %d runs (rerun resumes)' % (rc, s['runs'], want))


def dev_stop(p):
    if p and p.poll() is None:
        try:
            if WIN:
                subprocess.run(['taskkill', '/F', '/T', '/PID', str(p.pid)], capture_output=True)
            else:
                os.killpg(p.pid, signal.SIGTERM)
            p.wait(30)
        except Exception:
            pass


# ---------------------------------------------------------------- offload + report
def step_offload(c, v, dry):
    mode = (c.get('offload') or {}).get('after', 'keep')
    f = fetched(v)
    mine = [p for p in f.get('downloaded', []) if os.path.isfile(p)]
    if mode == 'keep' or not mine:
        log('offload: keep' if mode == 'keep' else 'offload: nothing this tool downloaded')
    elif mode == 'move':
        if not c['cache_dir']:
            raise SystemExit('offload.after = move needs cache_dir')
        for p in mine:
            dest = os.path.join(c['cache_dir'], os.path.relpath(p, c['models_dir']))
            log('offload: %s %s -> cache' % ('would move' if dry else 'move', os.path.basename(p)))
            if not dry:
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                shutil.move(p, dest)
    elif mode == 'delete':
        for p in mine:   # only files this tool downloaded into models_dir, as recorded by fetch
            log('offload: %s %s' % ('would delete' if dry else 'delete', os.path.basename(p)))
            if not dry:
                os.remove(p)
    else:
        raise SystemExit('offload.after must be keep, delete or move')
    if not dry:
        mark(v, 'offload', dict(mode=mode, files=len(mine)))


def host_info(c):
    i = dict(os=platform.system(), arch=platform.machine())
    try:
        if platform.system() == 'Darwin':
            i['chip'] = subprocess.run(['sysctl', '-n', 'machdep.cpu.brand_string'], capture_output=True, text=True).stdout.strip()
            i['ram_gb'] = round(int(subprocess.run(['sysctl', '-n', 'hw.memsize'], capture_output=True, text=True).stdout) / 2 ** 30)
        elif os.path.exists('/proc/meminfo'):
            i['ram_gb'] = round(int(re.search(r'MemTotal:\s+(\d+)', open('/proc/meminfo').read()).group(1)) / 2 ** 20)
        smi = which('nvidia-smi', '/usr/lib/wsl/lib/nvidia-smi')
        if smi and c.get('gpu_mem_cmd') != 'none':
            q = subprocess.run([smi, '--query-gpu=name,memory.total,driver_version', '--format=csv,noheader'], capture_output=True, text=True, timeout=20).stdout.strip()
            i['gpu'] = q.splitlines()[0] if q else None
    except Exception:
        pass
    return i


def fmt(x, nd=0):
    return '-' if x is None else ('{:,.%df}' % nd).format(x)


def md_row(r):
    """one row in the benchmarks README speed-table shape, plus the tool test"""
    sp = (r.get('speed') or {}).get('depths', {})
    cell = lambda d: '%s / %s' % (fmt((sp.get(d) or {}).get('out_tps')), fmt((sp.get(d) or {}).get('prompt_tps'))) if (sp.get(d) or {}).get('out_tps') else '-'
    pm = r.get('peak_memory') or {}
    mem = ('%s GiB VRAM' % pm['vram_gib']) if pm.get('vram_gib') else ('%s GiB' % pm['rss_gib'] if pm.get('rss_gib') else '-')
    tm = r.get('toolmap') or {}
    pct = lambda p: ('%s %%' % fmt((tm.get(p) or {}).get('pass_pct'))) if (tm.get(p) or {}).get('runs') else '-'
    return '| %s (%s) | %s | %s GB | %s | %s | %s | %s | %s | %s |' % (
        r.get('name', r.get('model')), r.get('quant') or '-', fmt(r.get('bpw'), 2), fmt((r.get('weights_bytes') or 0) / 1e9, 1),
        cell('1024'), cell('8192'), cell('32768'), mem, pct('full'), pct('basic'))


HEAD = ('| model (quant) | bits per weight | file | 1k | 8k | 32k | peak memory | tool map full | tool map basic |\n'
        '|---|---|---|---|---|---|---|---|---|')


def cmd_table(c):
    rows = [r for r in (result(v) for v in variants(c)) if r]
    rows.sort(key=lambda r: (r.get('model', ''), r.get('bpw') or 0))
    txt = HEAD + '\n' + '\n'.join(md_row(r) for r in rows)
    runs = sorted({(r.get('toolmap_settings') or {}).get('runs') for r in rows if r.get('toolmap')} - {None})
    txt += '\n\n1k / 8k / 32k = output tok/s / prompt tok/s at that prompt length. Tool map = share of task runs passed (84 tasks x %s runs per list).\n' % (
        ' or '.join(map(str, runs)) or '-')
    os.makedirs(c['out_dir'], exist_ok=True)
    open(os.path.join(c['out_dir'], 'TABLE.md'), 'w').write(txt)
    print(txt)


# ---------------------------------------------------------------- run
def cmd_run(c):
    dry = '--dry-run' in sys.argv
    only = set(arg('--only').split(',')) if arg('--only') else None
    steps = (arg('--steps') or 'fetch,speed,toolmap,offload').split(',')
    profiles = (c.get('toolmap') or {}).get('profiles', ['full', 'basic'])
    redo = arg('--redo')
    vs = [v for v in variants(c) if not only or v['key'] in only or v['model_key'] in only]
    if not vs:
        raise SystemExit('no variant matches')
    for v in vs:
        log('== %s (%s, %s)' % (v['key'], v['repo'], v['runtime']))
        if redo:
            unmark(v, redo)
        if dry:
            log('fetch:')
            step_fetch(c, v, True)
            srv = Server(c, v, dry=True)
            log('server:', ' '.join(srv.cmd))
            heavy = [s for s in ['speed'] + ['toolmap-' + p for p in profiles] if s.split('-')[0] in steps and not done(v, s)]
            log('heavy steps to run:', ', '.join(heavy) or 'none')
            acquire(c, True)
            log('offload after:', (c.get('offload') or {}).get('after', 'keep'))
            continue
        try:
            run_variant(c, v, steps, profiles)
        except (RuntimeError, OSError, urllib.error.URLError) as e:   # one bad variant must not stop an unattended run
            log('FAILED %s: %s' % (v['key'], e))
            save_result(v, error='%s: %s' % (time.strftime('%Y-%m-%d %H:%M'), e))
    if not dry:
        cmd_table(c)


def progress(v, pending):
    f = os.path.join(v['dir'], 'toolmap', 'results.jsonl')
    return (tuple(pending), sum(1 for _ in open(f)) if os.path.exists(f) else 0)


def run_variant(c, v, steps, profiles):
    if 'fetch' in steps and not done(v, 'fetch'):
        step_fetch(c, v, False)
    if not done(v, 'fetch'):
        log('not fetched: skip')
        return
    save_result(v, host=host_info(c))
    heavy = lambda: [s for s in ['speed'] + ['toolmap-' + p for p in profiles] if s.split('-')[0] in steps and not done(v, s)]
    stuck = 0
    while heavy():
        before = progress(v, heavy())
        acquire(c, False)
        srv = Server(c, v)
        try:
            srv.start()
            for s in heavy():
                if s == 'speed':
                    step_speed(c, v, srv)
                elif step_toolmap(c, v, srv, s.split('-', 1)[1]) == 'again':
                    break
        finally:
            srv.stop()
            release(c, False)
        if heavy():
            stuck = 0 if progress(v, heavy()) != before else stuck + 1
            if stuck >= 3:
                raise RuntimeError('no progress in 3 windows')
            time.sleep(int((c.get('hold') or {}).get('between_windows_s', 60)))
    r = result(v)
    open(os.path.join(v['dir'], 'row.md'), 'w').write(HEAD + '\n' + md_row(r) + '\n')
    log('row:', md_row(r))
    if 'offload' in steps and all(done(v, s) for s in ['speed'] + ['toolmap-' + p for p in profiles] if s.split('-')[0] in steps):
        step_offload(c, v, False)


def main():
    if len(sys.argv) < 2 or sys.argv[1] in ('-h', '--help'):
        print(__doc__)
        return
    c = load_config(arg('--config', os.path.join(HERE, 'bench.json')))
    {'run': cmd_run, 'table': cmd_table, 'setup-app': setup_app}.get(sys.argv[1], lambda c: print(__doc__))(c)


if __name__ == '__main__':
    main()
