"""runner.py: the model loop, verdicts, results and the map table for mcpmap.py."""
import collections, json, os, re, statistics, subprocess, sys, time, urllib.error, urllib.request

MODELS = {}   # key: (endpoint, model id, extra request fields); filled from the command line
MAXTOK, TEMP, RESULT_CAP = 2000, 0.6, 8000


def post(url, body, timeout=900):
    req = urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r: return json.load(r)


def alive(model):
    ep, mid, extra = MODELS[model]
    try:
        r = post(ep + '/v1/chat/completions', dict(model=mid, messages=[{'role': 'user', 'content': 'Reply with OK.'}], max_tokens=8, **extra), 120)
        return r['model'] if 'model' in r else True
    except Exception as e:
        return None


def clear(bridge):
    """world reset; from 1.94 a clear asks the host (Allow / Deny): the harness host presses Allow, we fetch the answer"""
    txt = bridge.call('clear_scene', {'confirm': True})[0]
    try: d = json.loads(txt)
    except ValueError: return
    if d.get('needsConfirm') and d.get('confirmId'):
        bridge.call('clear_scene', {'confirm': True, 'confirmId': d['confirmId'], 'wait': 30})
    # the clear must have LANDED before the case's setup: a late Allow would wipe the setup objects
    for _ in range(40):
        try:
            if not json.loads(bridge.call('list_scene', {})[0]).get('objects'): return
        except ValueError: pass
        time.sleep(1)
    raise RuntimeError('world reset: the scene did not clear')


def gate_closed():
    """True when a wait file exists or the pause command says no (aibench.py sets both from its config)"""
    for f in filter(None, os.environ.get('AI_BENCH_WAIT_FILES', '').split(os.pathsep)):
        if os.path.exists(f): return True
    cmd = os.environ.get('AI_BENCH_PAUSE_CMD')
    if cmd:
        try: return subprocess.run(cmd, shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60).returncode != 0
        except Exception: return False
    return False


def to_oai(t): return {'type': 'function', 'function': {'name': t['name'], 'description': t.get('description', ''), 'parameters': t.get('inputSchema') or {'type': 'object', 'properties': {}}}}


def run_case(bridge, model, profile, tools, system, case, cases_mod):
    ep, mid, extra = MODELS[model]
    offered = bridge.offered   # basic = the bridge's short family list (2.0: --tools compact, the default; the profile id stays 'basic' so older results.jsonl rows still match); it answers hidden tools itself
    names = bridge.names
    offered_names = {t['name'] for t in offered}
    # world reset + setup (harness calls, not the model)
    clear(bridge)
    for tool, a in case['setup']: bridge.call(tool, a)
    msgs = [{'role': 'system', 'content': system}, {'role': 'user', 'content': case['prompt']}]
    calls, flags, secs_model, ptok, ctok = [], set(), 0.0, 0, 0
    seen = collections.Counter()
    t0 = time.time(); final = ''; turns = 0
    for turns in range(1, case['turns'] + 1):
        t1 = time.time()
        try:
            r = post(ep + '/v1/chat/completions', dict(model=mid, messages=msgs, tools=[to_oai(t) for t in offered], max_tokens=MAXTOK, temperature=TEMP, top_p=0.95, **extra))
        except Exception as e:
            flags.add('model-error'); final = 'MODEL ERROR %s' % str(e)[:150]; break
        secs_model += time.time() - t1
        u = r.get('usage') or {}; ptok += u.get('prompt_tokens', 0); ctok += u.get('completion_tokens', 0)
        m = r['choices'][0]['message']; tcs = m.get('tool_calls') or []
        msgs.append({k: v for k, v in m.items() if k in ('role', 'content', 'tool_calls')} | {'content': m.get('content') or ''})
        if r['choices'][0].get('finish_reason') == 'length': flags.add('truncated')
        if not tcs and 'to=functions.' in (m.get('reasoning') or ''):   # some servers leave a harmony call inside `reasoning`: salvage it, flagged
            mm_ = re.search(r'to=functions\.([A-Za-z0-9_]+)[^{]*(\{.*\})\s*$', m.get('reasoning') or '', re.S)
            if mm_:
                tcs = [{'id': 'salv%d' % len(msgs), 'type': 'function', 'function': {'name': mm_.group(1), 'arguments': mm_.group(2)}}]
                m['tool_calls'] = tcs; flags.add('harmony-salvage')
        if not tcs: final = (m.get('content') or '')[:300]; break
        for tc in tcs:
            fn = tc['function']['name']; raw = tc['function'].get('arguments') or '{}'
            try: args = json.loads(raw) if isinstance(raw, str) else raw
            except ValueError: args = None
            if args is None:
                flags.add('badjson'); text, err, dt = 'Error: arguments were not valid JSON', True, 0.0
            else:
                if fn not in names: flags.add('unknown-tool')
                elif fn not in offered_names: flags.add('hidden-call')
                if fn == 'connect':   # forwarded with the harness's own link, so a model cannot leave the session
                    flags.add('connect-called'); args = {'link': bridge.link}
                text, err, dt = bridge.call(fn, args)
                if fn == 'connect': args = {}   # never keep the room link in results
                text = bridge.scrub(text)
            key = fn + json.dumps(args, sort_keys=True); seen[key] += 1
            calls.append(dict(tool=fn, args=args, err=err, text=text, secs=round(dt, 2)))
            msgs.append({'role': 'tool', 'tool_call_id': tc.get('id', 'x'), 'content': text[:RESULT_CAP] + ('\n[truncated]' if len(text) > RESULT_CAP else '')})
            if seen[key] >= 3: flags.add('loop')
        if 'loop' in flags: final = 'LOOP'; break
    else:
        flags.add('turn-cap')
    # verify
    def lscene(*_):
        t = bridge.call('list_scene', {})[0]
        try: return json.loads(t).get('objects', [])
        except ValueError: return []
    wcalls = {}
    def wcall(tool, a):
        try: return bridge.call(tool, a)[0]
        except Exception: return ''
    w = cases_mod.W(lscene(), wcall)
    target_ok = [c for c in calls if any(cases_mod.hit(c, s) for s in case['tools']) and not c['err']]
    target_any = [c for c in calls if any(cases_mod.hit(c, s) for s in case['tools'])]
    chk = None
    try: chk = bool(case['check'](w, calls)) if case['check'] else bool(target_ok)
    except Exception as e: chk = False; flags.add('check-exc')
    errs = [c for c in calls if c['err']]
    if target_ok and chk: verdict, why = 'pass', ''
    elif target_ok: verdict, why = 'partial', 'target ran, effect check failed' + (' (weak check)' if case['weak'] else '')
    elif target_any: verdict, why = 'partial', 'target only errored: ' + (target_any[-1]['text'][:140].replace('\n', ' '))
    elif not calls: verdict, why = 'fail', 'no tool call' + (' (' + final[:80].replace('\n', ' ') + ')' if final else '')
    else: verdict, why = 'fail', 'wrong tool: ' + ','.join(dict.fromkeys(c['tool'] for c in calls))[:100]
    if verdict == 'pass' and errs: flags.add('retried-after-error')
    if 'loop' in flags or 'turn-cap' in flags:
        if verdict == 'pass': verdict, why = 'partial', 'passed but ' + ('looped' if 'loop' in flags else 'hit the turn cap')
    return dict(verdict=verdict, why=why, flags=sorted(flags), turns=turns, secs=round(time.time() - t0, 1), model_secs=round(secs_model, 1), ptok=ptok, ctok=ctok,
                first_tool=calls[0]['tool'] if calls else None, tools=[c['tool'] for c in calls][:12], errors=[c['text'][:160] for c in errs][:3], final=final[:160])


def main(mm):
    import cases as cm
    sub = sys.argv[1]
    out = os.path.abspath(mm.OUT); os.makedirs(out, exist_ok=True)
    resf = os.path.join(out, 'results.jsonl')
    if sub == 'report': return report(out)
    if sub == 'dry':   # no model: every case's setup and check calls must be accepted by the bridge
        b = mm.Bridge(mm.read_link(), 'mcpmap-dry'); bad = 0
        if not b.wait_joined(): print('bridge never joined'); sys.exit(5)
        for case in cm.CASES:
            clear(b); errs = []
            def call(tool, a):
                t, err, _ = b.call(tool, a)
                if err or '"error"' in t[:200]: errs.append('%s: %s' % (tool, t[:160]))
                return t
            for tool, a in case['setup']: call(tool, a)
            try: objs = json.loads(b.call('list_scene', {})[0]).get('objects', [])
            except ValueError: objs = []
            try: case['check'] and case['check'](cm.W(objs, lambda t, a: call(t, a)), [])
            except KeyError: pass   # the object the model would have made
            except Exception as e: errs.append('check: %r' % e)
            if errs: bad += 1; print('DRY-FAIL', case['id'], errs[:3], flush=True)
        print('DRY-DONE cases=%d bad=%d' % (len(cm.CASES), bad)); b.close(); return
    profiles = {'both': ['basic', 'full']}.get(mm.arg('--profile', 'full'), [mm.arg('--profile', 'full')])
    groups = mm.arg('--groups', ','.join(cm.GROUPS)).split(','); runs = int(mm.arg('--runs', '3'))
    only = mm.arg('--cases'); only = set(only.split(',')) if only else None
    budget = float(mm.arg('--budget-min', '0')) * 60; start = time.time()
    done = set()
    if os.path.exists(resf):
        for l in open(resf):
            try: d = json.loads(l); done.add((d['model'], d['profile'], d['case'], d['run']))
            except ValueError: pass
    models = [mm.arg('--model', 'model')]
    MODELS[models[0]] = (mm.arg('--endpoint', 'http://127.0.0.1:8640').rstrip('/'), mm.arg('--model-id', models[0]), json.loads(mm.arg('--request', '{}')))
    link = mm.read_link()
    for model in models:
        if model not in MODELS: print('unknown model', model); continue
        mid = alive(model)
        if not mid:
            print('SKIP %s: endpoint %s not answering' % (model, MODELS[model][0]), flush=True)
            open(os.path.join(out, 'skipped.txt'), 'a').write('%s %s endpoint not answering\n' % (time.strftime('%F %T'), model)); continue
        print('model', model, 'serves', mid, flush=True)
        for profile in profiles:
            todo = [(c, r) for c in cm.CASES if c['group'] in groups and not (only and c['id'] not in only) for r in range(1, runs + 1) if (model, profile, c['id'], r) not in done]
            if not todo: continue
            full = mm.Bridge(link, 'mcpmap-names')
            if not full.wait_joined(): print('bridge never joined'); full.close(); sys.exit(5)
            names = {t['name'] for t in full.tools()}
            if profile == 'full': b = full
            else:
                full.close()
                b = mm.Bridge(link, 'mcpmap-' + model, ['--tools', 'compact'])
                if not b.wait_joined(): print('bridge never joined'); b.close(); sys.exit(5)
            tools = b.tools(); json.dump(tools, open(os.path.join(out, 'tools-%s.json' % profile), 'w'))
            b.offered = tools; b.names = names
            print('profile %s: offered %d of %d tools' % (profile, len(tools), len(names)), flush=True)
            system = 'You are connected to a live 3D scene editor through the tools. Do what the person asks with the tools, then give a one-line answer.\n' + (b.instructions or '')
            for case in cm.CASES:
                if case['group'] not in groups or (only and case['id'] not in only): continue
                for run in range(1, runs + 1):
                    if (model, profile, case['id'], run) in done: continue
                    if budget and time.time() - start > budget: print('budget reached'); b.close(); sys.exit(7)
                    if gate_closed(): print('PAUSED: a hold or GPU pause began; stop here, a rerun resumes', flush=True); b.close(); sys.exit(6)
                    if '"error":"not in the session' in b.call('status')[0] and not b.wait_joined(90):   # session lost: stop, never record it as a model miss
                        print('SESSION LOST: stop, rerun resumes'); b.close(); sys.exit(5)
                    try: res = run_case(b, model, profile, tools, system, case, cm)
                    except Exception as e: res = dict(verdict='fail', why='harness exception: %s' % str(e)[:150], flags=['harness'], turns=0, secs=0, model_secs=0, ptok=0, ctok=0, first_tool=None, tools=[], errors=[], final='')
                    if 'model-error' in res['flags'] or 'harness' in res['flags']:   # server down / reset failed: not the model's miss, never recorded
                        print('HARNESS OR MODEL SERVER ERROR: stop, rerun resumes: ' + (res['final'] or res['why'])[:120], flush=True); b.close(); sys.exit(5)
                    row = dict(model=model, profile=profile, case=case['id'], group=case['group'], target=case['tools'], run=run, ts=time.strftime('%F %T'), **res)
                    open(resf, 'a').write(json.dumps(row) + '\n')
                    print('%-7s %-5s %-16s r%d %-7s %5.0fs t%d %s %s' % (model, profile, case['id'], run, res['verdict'], res['secs'], res['turns'], ','.join(res['flags']), res['why'][:70]), flush=True)
            b.close()


def report(out):
    rows = [json.loads(l) for l in open(os.path.join(out, 'results.jsonl'))]
    by = collections.defaultdict(list)
    for r in rows: by[(r['case'], r['model'], r['profile'])].append(r)
    models = sorted({r['model'] for r in rows}); profiles = sorted({r['profile'] for r in rows}, reverse=True)
    cases = sorted({(r['group'], r['case'], ','.join(r['target'])) for r in rows})
    def cell(k):
        rs = by.get(k)
        if not rs: return '-'
        p = sum(r['verdict'] == 'pass' for r in rs); n = len(rs)
        tag = 'works' if p == n else ('broken' if p == 0 else 'flaky')
        if p == n and any(r['verdict'] != 'pass' or 'loop' in r['flags'] for r in rs): tag = 'flaky'
        lat = statistics.median(r['secs'] for r in rs)
        return '%s %d/%d %.0fs' % (tag, p, n, lat)
    L = ['| group | case | target tool | ' + ' | '.join('%s %s' % (m, p) for m in models for p in profiles) + ' |', '|---|---|---|' + '---|' * (len(models) * len(profiles))]
    for g, c, t in cases: L.append('| %s | %s | %s | ' % (g, c, t) + ' | '.join(cell((c, m, p)) for m in models for p in profiles) + ' |')
    open(os.path.join(out, 'map-table.md'), 'w').write('\n'.join(L) + '\n')
    print('\n'.join(L))
