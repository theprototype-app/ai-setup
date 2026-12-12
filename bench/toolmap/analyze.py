"""analyze.py: per-model table (pass / arg-shape miss / hidden-tool miss / other) and top fixes ranked by cases they turn green.
usage: python3 -I analyze.py out/results.jsonl"""
import json, sys, collections
rows = [json.loads(l) for l in open(sys.argv[1])]
def cls(r):
    if r['verdict'] == 'pass': return 'pass'
    f, w, e = set(r['flags']), r['why'], ' '.join(r.get('errors', []))
    if 'hidden-call' in f or 'unknown tool' in e or 'unknown-tool' in f: return 'hidden-tool'
    if r['profile'] == 'basic' and w.startswith('wrong tool') and not r.get('tools') == []: 
        if 'what_can_you_do' not in r.get('tools', []) and r['target'][0] not in r.get('tools', []): return 'hidden-tool'
    if any(k in e for k in ('position', 'points', 'objects:', 'list of', 'pass ', 'give ', 'no objects provided', 'must be', 'expected')) and 'target only errored' in w: return 'arg-shape'
    if 'target only errored' in w and ('"error"' in e): return 'arg-shape'
    return 'other'
tab = collections.defaultdict(collections.Counter)
for r in rows: tab[(r['model'], r['profile'])][cls(r)] += 1
print('| model | profile | runs | pass | arg-shape miss | hidden-tool miss | other | loops | median s |\n|---|---|---|---|---|---|---|---|---|')
import statistics
for (m, p), c in sorted(tab.items()):
    rs = [r for r in rows if r['model'] == m and r['profile'] == p]
    print('| %s | %s | %d | %d | %d | %d | %d | %d | %.0f |' % (m, p, len(rs), c['pass'], c['arg-shape'], c['hidden-tool'], c['other'], sum('loop' in r['flags'] for r in rs), statistics.median(r['secs'] for r in rs)))
# fixes: group failed (case,model,profile) by the error text / why; count runs that the fix would address
fx = collections.Counter(); ex = {}
for r in rows:
    k = cls(r)
    if k == 'pass': continue
    e = (r.get('errors') or [''])[0][:70] if k != 'other' else r['why'][:50]
    key = (k, r['target'][0] if k == 'arg-shape' else '', e if k == 'arg-shape' else '')
    if k == 'hidden-tool': key = (k, '', 'basic profile / hidden call or unlisted tool name')
    if k == 'other': key = (k, '', r['why'][:40])
    fx[key] += 1
print('\n| # | class | tool | detail | runs affected |\n|---|---|---|---|---|')
for i, (k, n) in enumerate(fx.most_common(12), 1): print('| %d | %s | %s | %s | %d |' % (i, k[0], k[1], k[2].replace('|', '/'), n))
