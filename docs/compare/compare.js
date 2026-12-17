import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';
const $ = id => document.getElementById(id);
const VERS = ['1.99.1', '2.0.0'];
const idx = await (await fetch('data/index.json')).json();
const hash = () => decodeURIComponent(location.hash.slice(1));
let linked = true, shotName = 'iso';

function mkView(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b2338);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(8, 14, 6); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 500); cam.position.set(18, 14, 18);
  const ctl = new OrbitControls(cam, canvas); ctl.enableDamping = false;
  const grp = new THREE.Group(); scene.add(grp);
  return { r, scene, cam, ctl, grp, canvas };
}
const views = [mkView($('c0')), mkView($('c1'))];

function geo(g) {
  return g === 'Sphere' ? new THREE.SphereGeometry(0.5, 20, 14) : g === 'Cylinder' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 20)
    : g === 'Cone' ? new THREE.ConeGeometry(0.5, 1, 20) : new THREE.BoxGeometry(1, 1, 1);
}
function fill(v, objs) {
  v.grp.clear();
  for (const o of objs) {
    if (!o.v) continue;
    const [a, b] = o.b, s = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    if (s.some(x => !(x > 1e-4))) continue;
    const m = new THREE.Mesh(geo(o.g), new THREE.MeshStandardMaterial({ color: o.c, roughness: 0.8 }));
    m.scale.set(s[0], s[1], s[2]); m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    v.grp.add(m);
  }
}
function frame(objs) {
  const bb = new THREE.Box3();
  for (const o of objs) if (o.v) { bb.expandByPoint(new THREE.Vector3(...o.b[0])); bb.expandByPoint(new THREE.Vector3(...o.b[1])); }
  if (bb.isEmpty()) return;
  const c = bb.getCenter(new THREE.Vector3()), d = Math.max(bb.getSize(new THREE.Vector3()).length(), 4);
  for (const v of views) { v.ctl.target.copy(c); v.cam.position.set(c.x + d * 0.7, c.y + d * 0.55, c.z + d * 0.7); v.ctl.update(); }
}
let driver = 0;
for (const [i, v] of views.entries()) {
  v.ctl.addEventListener('start', () => { driver = i; });
  v.ctl.addEventListener('change', () => {
    if (!linked || driver !== i) return;
    const o = views[1 - i]; o.cam.position.copy(v.cam.position); o.cam.quaternion.copy(v.cam.quaternion);
    o.ctl.target.copy(v.ctl.target); o.ctl.update();
  });
}
function size() {
  for (const v of views) { const w = v.canvas.clientWidth, h = v.canvas.clientHeight; if (v.canvas.width !== w * devicePixelRatio) { v.r.setPixelRatio(devicePixelRatio); v.r.setSize(w, h, false); } }
}
(function loop() { size(); for (const v of views) v.r.render(v.scene, v.cam); requestAnimationFrame(loop); })();

const caseOf = k => idx.cases.find(c => c.key === k);
function stats(e) {
  if (!e) return 'No run for this version.';
  const fl = e.flags && e.flags.length ? 'Scene flags: ' + e.flags.join(', ') : 'No scene flags';
  return `Run ${e.run} of ${e.runs}, score ${e.score} of ${e.of} (all runs: ${e.scores.join(', ')}). ${e.wall_s} s, ${e.model_calls} model calls, ${e.tool_calls} tool calls, ${e.objects ?? '?'} objects. ${fl}.<ul>` +
    e.checks.map(c => `<li class="${c.ok ? 'ok' : 'no'}">${c.t}</li>`).join('') + '</ul>';
}
function shots(c) {
  const a = c.v[VERS[0]], b = c.v[VERS[1]];
  const url = e => e && e.shots.includes(shotName) ? e.path + shotName + '.png' : '';
  for (const [id, e] of [['iA', a], ['iB', b]]) { const u = url(e); if (u) $(id).src = u; else $(id).removeAttribute('src'); $(id).style.visibility = u ? '' : 'hidden'; }
}
async function show(key) {
  const c = caseOf(key) || idx.cases[0];
  if (location.hash.slice(1) !== encodeURIComponent(c.key).replace(/%2F/g, '/')) history.replaceState(null, '', '#' + c.key);
  $('model').value = c.model; fillTasks(c.model, c.key);
  let first = null;
  for (const [i, ver] of VERS.entries()) {
    const e = c.v[ver]; $('t' + i).innerHTML = stats(e); $('s' + i).textContent = e ? `${e.score}/${e.of}` : '';
    let objs = [];
    if (e && e.scene) objs = await (await fetch(e.path + 'scene.json')).json();
    fill(views[i], objs); first = first || (objs.length ? objs : null);
  }
  if (first) frame(first);
  for (const v of views) v.canvas.style.visibility = v.grp.children.length ? '' : 'hidden';
  shots(c);
}
const models = [...new Set(idx.cases.map(c => c.model))];
$('model').innerHTML = models.map(m => `<option>${m}</option>`).join('');
function fillTasks(m, sel) {
  $('task').innerHTML = idx.cases.filter(c => c.model === m).map(c => `<option value="${c.key}">${c.set} / ${c.task}</option>`).join('');
  $('task').value = sel;
}
$('model').onchange = () => show(idx.cases.find(c => c.model === $('model').value).key);
$('task').onchange = () => show($('task').value);
$('sync').onclick = e => { linked = !linked; e.target.classList.toggle('on', linked); e.target.textContent = linked ? 'Cameras linked' : 'Cameras free'; };
$('shots').innerHTML = ['iso', 'front', 'top'].map(s => `<button data-s="${s}" class="${s === 'iso' ? 'on' : ''}">${s}</button>`).join(' ');
$('shots').onclick = e => { const s = e.target.dataset && e.target.dataset.s; if (!s) return; shotName = s; for (const b of $('shots').children) b.classList.toggle('on', b.dataset.s === s); shots(caseOf($('task').value)); };
$('rg').oninput = e => { $('iA').style.clipPath = `inset(0 ${100 - e.target.value}% 0 0)`; };
addEventListener('hashchange', () => show(hash()));
show(hash());
