#!/usr/bin/env python3
"""gateway-keys: make, replace, remove and list the keys local-ai-auth.py accepts.

  gateway-keys.py add NAME [--models ID,ID]   a new key for one client (an app, a tool, a person)
  gateway-keys.py rotate NAME                 a new key under the same name; the old one stops working at once
  gateway-keys.py revoke NAME                 remove the key
  gateway-keys.py list                        names, dates and limits (never a key)

A key is 32 random bytes (43 URL-safe characters). The server's keys file (~/.config/local-ai/keys.json, mode 600)
holds only its SHA-256. The key itself is written ONCE to ~/.config/local-ai/clients/NAME.key (mode 600), or to
--out FILE: copy that file to the client, then delete it here if you do not need it. It is never printed.
The running helper re-reads the keys file by itself; nothing needs a restart.
"""
import argparse, datetime, hashlib, json, os, re, secrets, sys, tempfile

CONF = os.path.expanduser(os.environ.get('LOCAL_AI_CONFIG_DIR', '~/.config/local-ai'))
KEYS_FILE = os.path.expanduser(os.environ.get('LOCAL_AI_KEYS_FILE', CONF + '/keys.json'))


def write_private(path, data):
    """Atomic, mode 600 from the first byte."""
    folder = os.path.dirname(path)
    os.makedirs(folder, mode=0o700, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix='.tmp-')  # mkstemp makes it 600
    try:
        with os.fdopen(fd, 'w') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        os.unlink(tmp)
        raise


def load():
    try:
        st = os.stat(KEYS_FILE)
    except FileNotFoundError:
        return {'keys': {}}
    if st.st_mode & 0o077:
        sys.exit(f'{KEYS_FILE} must be mode 600 (chmod 600 it, and treat every key in it as seen)')
    with open(KEYS_FILE) as f:
        doc = json.load(f)
    doc.setdefault('keys', {})
    return doc


def mint(doc, name, models, out):
    key = secrets.token_urlsafe(32)
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    old = doc['keys'].get(name, {})
    entry = {'sha256': hashlib.sha256(key.encode()).hexdigest(), 'created': old.get('created', now)}
    if old:
        entry['rotated'] = now
    if models is None:
        models = old.get('models')
    if models:
        entry['models'] = models
    doc['keys'][name] = entry
    out = out or os.path.join(CONF, 'clients', name + '.key')
    write_private(out, key + '\n')  # the client's copy first: a key nobody holds is worse than one not yet accepted
    write_private(KEYS_FILE, json.dumps(doc, indent=1) + '\n')
    return out


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = p.add_subparsers(dest='cmd', required=True)
    for cmd in ('add', 'rotate', 'revoke'):
        s = sub.add_parser(cmd)
        s.add_argument('name')
        if cmd != 'revoke':
            s.add_argument('--out', help='where to write the key (default: clients/NAME.key next to the keys file)')
        if cmd == 'add':
            s.add_argument('--models', help='comma-separated model ids this key may use (default: all)')
    sub.add_parser('list')
    a = p.parse_args(argv)
    doc = load()
    if a.cmd == 'list':
        for name, k in sorted(doc['keys'].items()):
            print(name, 'created', k.get('created', '?'), 'rotated', k.get('rotated', '-'), 'models', ','.join(k.get('models') or ['all']))
        return 0
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,63}', a.name) or a.name == 'legacy':
        sys.exit('name: letters, digits, dot, dash, underscore (and not "legacy")')
    have = a.name in doc['keys']
    if a.cmd == 'add':
        if have:
            sys.exit(f'{a.name} already has a key: use rotate')
        models = [m.strip() for m in a.models.split(',') if m.strip()] if a.models else None
        print('key written to', mint(doc, a.name, models, a.out), '(mode 600)')
    elif a.cmd == 'rotate':
        if not have:
            sys.exit(f'no key named {a.name}')
        print('new key written to', mint(doc, a.name, None, a.out), '(mode 600); the old key no longer works')
    else:
        if not have:
            sys.exit(f'no key named {a.name}')
        del doc['keys'][a.name]
        write_private(KEYS_FILE, json.dumps(doc, indent=1) + '\n')
        print('removed', a.name)
    return 0


if __name__ == '__main__':
    sys.exit(main())
