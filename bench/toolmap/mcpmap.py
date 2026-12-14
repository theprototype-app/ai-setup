"""mcpmap.py: the theprototype tool map for one model. Runs inside host.cjs (stdin = room link); aibench.py starts it.

  probe                       list the bridge's tools, run a few direct calls (no model)
  run --model KEY --endpoint URL [--model-id ID] [--request JSON] --profile basic|full|both [--groups a,b]
      [--runs 3] [--cases id,id] [--budget-min M] --out DIR
  report --out DIR            rebuild map-table.md from results.jsonl

Bridge = core's tools/agent in MCP stdio mode: the same tools a local model gets. The model is any
OpenAI-compatible endpoint. basic = the bridge's short family list (`--tools compact`, the default from app 2.0; the id 'basic' is kept for older results);
full = every tool the bridge lists. Never prints the room link. Resumes from results.jsonl.
"""
import glob, json, os, re, subprocess, sys, threading, time, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def arg(name, default=None):
    a = sys.argv
    return a[a.index(name) + 1] if name in a else default


TREE = arg('--tree')
OUT = arg('--out', os.path.join(HERE, '..', 'out'))
LINK_RE = re.compile(r'https?://\S*#\S+|invite=\S+')
scrub = lambda s: LINK_RE.sub('[link]', s)


class Bridge:
    """the agent package over MCP stdio, as a client"""
    def __init__(self, link, name, extra=()):
        self.p = subprocess.Popen(['node', os.path.join(TREE, 'tools/agent/src/cli.js'), 'mcp', link, '--insecure', '--name', name, *extra] + (['--verbose'] if os.environ.get('AI_BENCH_BRIDGE_LOG') else []),
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=open(os.environ['AI_BENCH_BRIDGE_LOG'], 'ab') if os.environ.get('AI_BENCH_BRIDGE_LOG') else subprocess.DEVNULL, cwd=HERE,
                                  env=dict(os.environ))
        self.n = 0
        self.link = link
        self.scrub = scrub
        r = self.rpc('initialize', {'protocolVersion': '2024-11-05', 'capabilities': {}, 'clientInfo': {'name': 'mcpmap', 'version': '1'}})
        self.send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
        self.server = r.get('result', {}).get('serverInfo'); self.instructions = r.get('result', {}).get('instructions', '')

    def send(self, o):
        self.p.stdin.write((json.dumps(o) + '\n').encode()); self.p.stdin.flush()

    def rpc(self, method, params=None, timeout=300):
        self.n += 1; i = self.n
        self.send({'jsonrpc': '2.0', 'id': i, 'method': method, 'params': params or {}})
        t0 = time.time()
        while True:
            line = self.p.stdout.readline()
            if not line: return {'error': {'message': 'bridge closed'}}
            try: m = json.loads(line)
            except ValueError: continue
            if m.get('id') == i: return m
            if time.time() - t0 > timeout: return {'error': {'message': 'timeout'}}

    def tools(self):
        return self.rpc('tools/list').get('result', {}).get('tools', [])

    def call(self, name, args=None):
        """-> (text, is_error, seconds)"""
        t0 = time.time()
        r = self.rpc('tools/call', {'name': name, 'arguments': args or {}}, timeout=600)
        dt = time.time() - t0
        if 'error' in r: return 'RPC error: ' + str(r['error'].get('message')), True, dt
        res = r.get('result', {})
        txt = '\n'.join(c.get('text', '[%s]' % c.get('type')) for c in res.get('content', []))
        return txt, bool(res.get('isError')), dt

    def wait_joined(self, secs=240):
        """joined = status says so (the tool list is static before the join)"""
        t0 = time.time(); last = ''
        while time.time() - t0 < secs:
            txt = self.call('status')[0]
            if txt != last: print('status:', scrub(txt)[:300], flush=True); last = txt
            try: st = json.loads(txt)
            except ValueError: st = {}
            if st.get('joined') or st.get('state') in ('joined', 'in', 'connected') or st.get('inSession'): return txt
            time.sleep(4)
        return None

    def close(self):
        try: self.p.stdin.close(); self.p.terminate()
        except Exception: pass


def read_link():
    return sys.stdin.readline().strip()


def cmd_probe():
    link = read_link()
    b = Bridge(link, 'mcpmap-probe')
    print('server', b.server)
    st = b.wait_joined()
    print('joined:', scrub(st or 'NO'))
    ts = b.tools()
    print(len(ts), 'tools:', ' '.join(t['name'] for t in ts))
    for name, a in [('list_scene', {}), ('create_objects', {'objects': [{'type': 'box', 'name': 'probe-box', 'position': [0, 0.5, 0], 'color': '#cc3333'}]}),
                    ('list_scene', {}), ('clear_scene', {'confirm': True}), ('list_scene', {})]:
        if name == 'clear_scene':
            import runner; runner.clear(b)
        txt, err, dt = b.call(name, a) if name != 'clear_scene' else ('(cleared through the host Allow)', False, 0.0)
        print('---', name, 'err' if err else 'ok', '%.1fs' % dt, '\n' + scrub(txt)[:700])
    b.close()


if __name__ == '__main__':
    c = sys.argv[1] if len(sys.argv) > 1 else ''
    if c == 'probe': cmd_probe()
    else:
        import runner  # noqa  (added in phase 2)
        runner.main(sys.modules[__name__])
