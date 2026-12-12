"""python3 -m unittest test_gateway  (from this folder; standard library only)"""
import http.client, json, os, stat, subprocess, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))


class Upstream(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        self.rfile.read(n)
        body = json.dumps({'ok': True, 'saw_auth': 'Authorization' in self.headers}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', 'http://upstream.example')
        self.send_header('Access-Control-Allow-Credentials', 'true')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def free_port():
    import socket
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class GatewayTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.conf = self.dir.name
        self.env = dict(os.environ, LOCAL_AI_CONFIG_DIR=self.conf)
        for k in ('LOCAL_AI_KEY_FILE', 'LOCAL_AI_KEYS_FILE', 'LOCAL_AI_MODELS_FILE'):
            self.env.pop(k, None)
        self.up = ThreadingHTTPServer(('127.0.0.1', 0), Upstream)
        threading.Thread(target=self.up.serve_forever, daemon=True).start()
        self.dead = free_port()
        with open(os.path.join(self.conf, 'models.json'), 'w') as f:
            json.dump({'models': [{'id': 'm-up', 'upstream': f'127.0.0.1:{self.up.server_port}'},
                                  {'id': 'm-down', 'upstream': f'127.0.0.1:{self.dead}'},
                                  {'id': 'm-far', 'upstream': '192.0.2.7:80'}]}, f)
        self.port = free_port()
        self.proc = subprocess.Popen([sys.executable, '-I', os.path.join(HERE, 'local-ai-auth.py'), str(self.port)],
                                     env=self.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try:
                c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=1)
                c.connect()
                c.close()
                break
            except OSError:
                time.sleep(0.05)

    def tearDown(self):
        self.proc.terminate()
        self.proc.communicate(timeout=5)
        self.up.shutdown()
        self.up.server_close()
        self.dir.cleanup()

    def tool(self, *args):
        return subprocess.run([sys.executable, '-I', os.path.join(HERE, 'gateway-keys.py'), *args], env=self.env,
                              capture_output=True, text=True)

    def key(self, name):
        with open(os.path.join(self.conf, 'clients', name + '.key')) as f:
            return f.read().strip()

    def call(self, key=None, model='m-up', ip='198.51.100.1', method='POST'):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        h = {'X-Client-IP': ip, 'Content-Type': 'application/json'}
        if key is not None:
            h['Authorization'] = 'Bearer ' + key
        if method == 'GET':
            c.request('GET', '/v1/models', headers=h)
        else:
            c.request('POST', '/v1/chat/completions', json.dumps({'model': model, 'messages': []}), h)
        r = c.getresponse()
        body = r.read()
        c.close()
        return r.status, body

    def raw(self, method, path, headers, body=None):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        c.request(method, path, body, headers)
        r = c.getresponse()
        r.read()
        c.close()
        return r

    def test_browser_preflight_and_cors(self):
        # the preflight needs no key and echoes the asked header names
        r = self.raw('OPTIONS', '/v1/chat/completions', {'Origin': 'http://localhost:5173', 'Access-Control-Request-Method': 'POST',
                                                         'Access-Control-Request-Headers': 'authorization,content-type',
                                                         'Access-Control-Request-Private-Network': 'true'})
        self.assertEqual(r.status, 204)
        self.assertEqual(r.getheader('Access-Control-Allow-Origin'), '*')
        self.assertEqual(r.getheader('Access-Control-Allow-Headers'), 'authorization,content-type')
        self.assertEqual(r.getheader('Access-Control-Allow-Private-Network'), 'true')
        self.assertIsNone(r.getheader('Access-Control-Allow-Credentials'))
        # a header value that is not a list of names is not echoed
        r = self.raw('OPTIONS', '/v1/models', {'Access-Control-Request-Headers': 'x\tinjected: 1'})
        self.assertEqual(r.status, 204)
        self.assertIsNone(r.getheader('Access-Control-Allow-Headers'))
        # the preflight opens nothing: the real call still needs the key
        self.assertEqual(self.tool('add', 'app').returncode, 0)
        self.assertEqual(self.call()[0], 401)
        r = self.raw('GET', '/v1/models', {})
        self.assertEqual((r.status, r.getheader('Access-Control-Allow-Origin')), (401, '*'))
        # a proxied answer carries exactly one Allow-Origin (ours) and none of the upstream's CORS headers
        h = {'Authorization': 'Bearer ' + self.key('app'), 'Content-Type': 'application/json'}
        r = self.raw('POST', '/v1/chat/completions', h, json.dumps({'model': 'm-up', 'messages': []}))
        self.assertEqual(r.status, 200)
        self.assertEqual(r.headers.get_all('Access-Control-Allow-Origin'), ['*'])
        self.assertIsNone(r.getheader('Access-Control-Allow-Credentials'))

    def test_no_keys_file_is_503(self):
        self.assertEqual(self.call('x' * 43)[0], 503)

    def test_named_keys(self):
        r = self.tool('add', 'app')
        self.assertEqual(r.returncode, 0, r.stderr)
        app = self.key('app')
        self.assertGreaterEqual(len(app), 43)
        self.assertNotIn(app, r.stdout + r.stderr)  # the tool never prints a key
        for path in (os.path.join(self.conf, 'keys.json'), os.path.join(self.conf, 'clients', 'app.key')):
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
        with open(os.path.join(self.conf, 'keys.json')) as f:
            self.assertNotIn(app, f.read())  # the server file holds a hash, not the key
        self.assertEqual(self.call(None)[0], 401)
        self.assertEqual(self.call('wrong')[0], 401)
        self.assertEqual(self.call('')[0], 401)
        status, body = self.call(app)
        self.assertEqual(status, 200)
        self.assertFalse(json.loads(body)['saw_auth'])  # the gateway key is not passed on to the model server
        self.assertEqual(self.call(app, 'other')[0], 400)
        self.assertEqual(self.call(app, 'm-down')[0], 503)
        self.assertEqual(self.call(app, 'm-far')[0], 400)  # a non-loopback upstream is never used
        status, body = self.call(app, method='GET')
        self.assertEqual([m['id'] for m in json.loads(body)['data']], ['m-up', 'm-down'])

        # a second client, limited to one model; rotating the first leaves the second alone
        self.assertEqual(self.tool('add', 'tool', '--models', 'm-down').returncode, 0)
        tool = self.key('tool')
        self.assertEqual(self.call(tool, 'm-up')[0], 400)
        self.assertEqual(self.call(tool, 'm-down')[0], 503)
        self.assertNotEqual(self.tool('add', 'app').returncode, 0)
        self.assertEqual(self.tool('rotate', 'app').returncode, 0)
        app2 = self.key('app')
        self.assertNotEqual(app, app2)
        self.assertEqual(self.call(app)[0], 401)
        self.assertEqual(self.call(app2)[0], 200)
        self.assertEqual(self.call(tool, 'm-down')[0], 503)
        self.assertEqual(self.tool('revoke', 'tool').returncode, 0)
        self.assertEqual(self.call(tool, 'm-down')[0], 401)
        listed = self.tool('list').stdout
        self.assertIn('app', listed)
        self.assertNotIn(app2, listed)
        self.proc.terminate()
        log = self.proc.communicate(timeout=5)[0]
        self.assertIn('key=app', log)
        for secret in (app, app2, tool):
            self.assertNotIn(secret, log)

    def test_failed_keys_are_rate_limited_per_address(self):
        self.tool('add', 'app')
        for _ in range(5):
            self.assertEqual(self.call('nope', ip='198.51.100.9')[0], 401)
        self.assertEqual(self.call(self.key('app'), ip='198.51.100.9')[0], 429)
        self.assertEqual(self.call(self.key('app'), ip='198.51.100.10')[0], 200)

    def test_loose_mode_keys_file_is_refused(self):
        self.tool('add', 'app')
        os.chmod(os.path.join(self.conf, 'keys.json'), 0o644)
        self.assertEqual(self.call(self.key('app'))[0], 503)

    def test_legacy_single_key_file(self):
        path = os.path.join(self.conf, 'key')
        with open(os.open(path, os.O_WRONLY | os.O_CREAT, 0o600), 'w') as f:
            f.write('legacy-key-for-test\n')
        self.assertEqual(self.call('legacy-key-for-test')[0], 200)
        self.assertEqual(self.call('legacy-key-for-tesT')[0], 401)


if __name__ == '__main__':
    unittest.main()
