/* Egyptian Cement · 3D bags (v15)
   Real 3D cement bags, front + back + sides taken from the official mockups.
   One WebGL renderer is shared by every bag on the page; each bag draws into its own 2D canvas.
   The mockup photo stays underneath as the fallback (no WebGL, slow data, or a custom image uploaded from the control panel).
   EC3D.mount(host, key, {hi, drag, auto}) -> view {spin(), face('front'|'back'), set(key), destroy()} */
(function () {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SAVE = !!(navigator.connection && navigator.connection.saveData);
  const DIR = 'assets/products/tex/', V = '?v=160', TAU = Math.PI * 2;
  // bag proportions, resting angle and camera solved from the official mockup, so the 3D bag lands exactly on the photo
  const REST = .561, TILT = .033, DIST = 3.302, FOCAL = 3.028, AR = 1384 / 2174, PADX = 1.3, PADY = 1.09;
  const W = .696, H = 1.014, D = .23;
  const views = new Set(); let T, R, scene, cam, mesh, ready, raf = 0, last = 0, lost = false;

  const ok = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  function boot() {
    if (ready) return ready;
    return ready = (window.THREE ? Promise.resolve() : script('assets/js/three.min.js')).then(() => {
      T = window.THREE;
      R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      R.setClearColor(0, 0); R.setPixelRatio(1);
      R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; views.forEach(v => v.host.classList.remove('b3on')); });
      R.domElement.addEventListener('webglcontextrestored', () => { lost = false; views.forEach(v => { v.dirty = true; if (v.mats) v.host.classList.add('b3on'); }); kick(); });
      scene = new T.Scene(); cam = new T.PerspectiveCamera(22, .64, .1, 20);
      mesh = new T.Mesh(shape()); mesh.rotation.order = 'XYZ'; scene.add(mesh);
    });
  }
  // rounded, slightly filled-out bag built from a box
  function shape() {
    const nx = 26, ny = 34, nz = 14, r = .034, g = new T.BoxGeometry(2, 2, 2, nx, ny, nz), P = g.attributes.position, U = g.attributes.uv;
    const half = [W / 2, H / 2, D / 2], n = [nx, ny, nz], k = 5;
    // uniform grid -> dense samples inside the rounded edge
    const f = (t, a) => { const h = half[a], s = n[a], i = (t + 1) / 2 * s, c = r / h; if (i <= k) return -1 + c * i / k; if (i >= s - k) return 1 - c * (s - i) / k; return -1 + c + (2 - 2 * c) * (i - k) / (s - 2 * k); };
    const uvAx = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];
    g.groups.forEach((gr, fi) => { const seen = new Set(); for (let j = gr.start; j < gr.start + gr.count; j++) { const v = g.index.getX(j); if (seen.has(v)) continue; seen.add(v); U.setXY(v, (f(U.getX(v) * 2 - 1, uvAx[fi][0]) + 1) / 2, (f(U.getY(v) * 2 - 1, uvAx[fi][1]) + 1) / 2); } });
    const p = new T.Vector3(), q = new T.Vector3(), nrm = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const a = f(P.getX(i), 0), b = f(P.getY(i), 1), c = f(P.getZ(i), 2);
      p.set(a * half[0], b * half[1], c * half[2]);
      q.set(Math.max(-half[0] + r, Math.min(half[0] - r, p.x)), Math.max(-half[1] + r, Math.min(half[1] - r, p.y)), Math.max(-half[2] + r, Math.min(half[2] - r, p.z)));
      p.sub(q).normalize(); nrm.set([p.x, p.y, p.z], i * 3); p.multiplyScalar(r).add(q);
      const puff = (1 - a * a) * (1 - b * b * b * b); p.z += Math.sign(c) * Math.abs(c) * .014 * puff;
      p.x += Math.sign(a) * Math.abs(a) * .006 * (1 - b * b);
      P.setXYZ(i, p.x, p.y, p.z);
      nrm[i * 3] += a * .22 * Math.abs(c); nrm[i * 3 + 1] += b * .12 * Math.abs(c);
    }
    g.setAttribute('normal', new T.BufferAttribute(nrm, 3));
    return g;
  }
  // ---- artwork
  const cache = {};
  const image = (n, hi) => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = DIR + n + (hi ? '' : '_s') + '.webp' + V; });
  function mat(img, dim) {
    const t = new T.Texture(img); t.anisotropy = R.capabilities.getMaxAnisotropy(); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true;
    return new T.ShaderMaterial({ uniforms: { m: { value: t }, k: { value: dim || 1 } },
      vertexShader: 'varying vec2 u;varying vec3 n;void main(){u=uv;n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform sampler2D m;uniform float k;varying vec2 u;varying vec3 n;void main(){vec3 N=normalize(n);float l=max(dot(N,normalize(vec3(-.23,.25,1.))),0.);vec3 c=texture2D(m,u).rgb*(.72+.4*l);c+=vec3(.03,.027,.02)*pow(l,20.);gl_FragColor=vec4(c*k,1.);}' });
  }
  function art(key, hi) {
    const id = key + (hi ? 'h' : '');
    return cache[id] || (cache[id] = Promise.all(['front', 'back', 'side'].map(s => image(key + '_' + s, hi))).then(([f, b, s]) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64; // plain kraft for the folded ends
      c.getContext('2d').drawImage(f, f.width * .1, f.height * .012, f.width * .8, f.height * .03, 0, 0, 256, 64);
      const c2 = document.createElement('canvas'); c2.width = 256; c2.height = 64;
      c2.getContext('2d').drawImage(f, f.width * .1, f.height * .965, f.width * .8, f.height * .03, 0, 0, 256, 64);
      const S = mat(s); return [S, S, mat(c), mat(c2, .55), mat(f), mat(b)];
    }));
  }
  // ---- views
  function mount(host, key, o) {
    o = o || {};
    if (!host || !ok || SAVE) return null;
    const cv = document.createElement('canvas'); cv.className = 'b3c'; cv.setAttribute('aria-hidden', 'true'); host.appendChild(cv); host.classList.add('b3');
    const v = { host, cv, cx: cv.getContext('2d'), key, yaw: REST, tilt: TILT, vel: 0, to: null, on: true, dirty: true, mats: null, auto: !!o.auto && !RM, hold: 0 };
    v.set = k => { v.key = k; v.mats = null; return boot().then(() => art(k, o.hi)).then(m => { if (v.key !== k) return; v.mats = m; v.dirty = true; if (!lost) host.classList.add('b3on'); kick(); }).catch(() => host.classList.remove('b3on')); };
    v.go = (y, ms) => { if (RM) { v.yaw = y; v.to = null; v.dirty = true; } else v.to = { a: v.yaw, b: y, t: 0, d: ms || 900 }; v.vel = 0; kick(); };
    const near = b => b + Math.round((v.yaw - b) / TAU) * TAU;
    v.face = f => v.go(near(f === 'back' ? REST + Math.PI : REST), 900);
    v.isBack = () => Math.cos((v.to ? v.to.b : v.yaw)) < 0;
    v.spin = ms => { if (!RM) v.go(near(REST) + TAU, ms || 5200); };
    v.destroy = () => { views.delete(v); io.unobserve(host); cv.remove(); };
    if (o.drag) {
      let x = null, y = 0; cv.classList.add('b3d');
      cv.addEventListener('pointerdown', e => { x = e.clientX; y = e.clientY; v.to = null; v.vel = 0; v.moved = 0; cv.setPointerCapture(e.pointerId); cv.classList.add('grab'); });
      cv.addEventListener('pointermove', e => { if (x == null) return; const dx = e.clientX - x, dy = e.clientY - y; x = e.clientX; y = e.clientY; v.moved += Math.abs(dx); v.vel = dx * .011; v.yaw += v.vel; v.tilt = Math.max(-.35, Math.min(.35, v.tilt + dy * .003)); v.dirty = true; v.hold = 2500; kick(); });
      const up = () => { x = null; cv.classList.remove('grab'); if (RM) v.vel = 0; kick(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      v.dragging = () => x != null;
    }
    views.add(v); io.observe(host); v.set(key); return v;
  }
  const io = new IntersectionObserver(es => { es.forEach(e => { for (const v of views) if (v.host === e.target) { v.on = e.isIntersecting; v.dirty = true; } }); kick(); }, { rootMargin: '80px' });
  addEventListener('resize', () => { views.forEach(v => v.dirty = true); kick(); });
  function kick() { if (!raf && R && !lost) { last = 0; raf = requestAnimationFrame(tick); } }
  function tick(t) {
    raf = 0; const dt = last ? Math.min(50, t - last) : 16; last = t; let more = false;
    for (const v of views) {
      if (!v.on || !v.mats) continue;
      if (v.to) { const q = v.to; q.t = Math.min(1, q.t + dt / q.d); const e = q.t < .5 ? 4 * q.t ** 3 : 1 - (-2 * q.t + 2) ** 3 / 2; v.yaw = q.a + (q.b - q.a) * e; if (q.t >= 1) v.to = null; v.dirty = more = true; }
      else if (v.dragging && v.dragging()) more = true;
      else if (Math.abs(v.vel) > .0004) { v.yaw += v.vel; v.vel *= .94; v.dirty = more = true; }
      else if (v.auto) { more = true; if (v.hold > 0) v.hold -= dt; else { v.yaw += dt * .00045; v.tilt += (TILT - v.tilt) * .03; v.dirty = true; } }
      if (v.dirty) draw(v);
    }
    if (more) { raf = requestAnimationFrame(tick); }
  }
  function draw(v) {
    // the photo sits "contain"-fitted in its box: size the canvas to it, with room for the bag to turn
    const bw = v.host.clientWidth, bh = v.host.clientHeight, ih = Math.min(bh, bw / AR), cw = ih * AR * PADX, ch = ih * PADY;
    if (v.cw !== cw || v.ch !== ch) { v.cw = cw; v.ch = ch; v.cv.style.cssText = `width:${cw}px;height:${ch}px;left:${(bw - cw) / 2 + ih * .0105}px;top:${(bh - ch) / 2 - ih * .005}px`; }
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(cw * dpr), h = Math.round(ch * dpr); if (w < 4 || h < 4) return;
    if (v.cv.width !== w || v.cv.height !== h) { v.cv.width = w; v.cv.height = h; }
    const s = R.getSize(new T.Vector2()); if (s.x < w || s.y < h) R.setSize(Math.max(s.x, w), Math.max(s.y, h), false);
    const S = R.getSize(new T.Vector2());
    R.setViewport(0, 0, w, h); R.setScissor(0, 0, w, h); R.setScissorTest(true);
    cam.aspect = w / h; cam.fov = 2 * Math.atan(PADY / 2 / FOCAL) * 180 / Math.PI; cam.position.set(0, 0, DIST); cam.updateProjectionMatrix();
    mesh.material = v.mats; mesh.rotation.set(v.tilt, v.yaw, 0); R.render(scene, cam);
    v.cx.clearRect(0, 0, w, h); v.cx.drawImage(R.domElement, 0, S.y - h, w, h, 0, 0, w, h); v.dirty = false;
  }
  // ---- page wiring
  const keyOf = im => { const m = /products\/(bagc\d)(?:_s)?\.webp/.exec((im && im.getAttribute('src')) || ''); return m && m[1]; };
  function wire() {
    // hero shelf: the highlighted bag turns once to show its back
    document.querySelectorAll('#hshelf .sb').forEach(b => {
      const k = keyOf(b.querySelector('img')), v = k && mount(b.querySelector('.sbi'), k); if (!v) return;
      let was = false; const chk = () => { const on = b.classList.contains('on'); if (on && !was) v.spin(3000); if (!on && was) v.face('front'); was = on; };
      new MutationObserver(chk).observe(b, { attributes: true, attributeFilter: ['class'] }); chk();
    });
    // product cards + export bag: mounted when they come near the screen
    const lazy = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; lazy.unobserve(e.target); const el = e.target;
      if (el.id === 'xbag') { const k = keyOf(el.querySelector('img')); if (k) { el._v = mount(el, k, { hi: true, drag: true, auto: true }); } return; }
      const k = keyOf(el.querySelector('img')), v = k && mount(el.querySelector('.tilt'), k); if (!v) return;
      const f = document.createElement('button'); f.type = 'button'; f.className = 'b3flip';
      f.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7"/></svg><span class="ar"></span><span class="en"></span>';
      const lab = () => { const bk = v.isBack(); f.querySelector('.ar').textContent = bk ? 'وجه الشكارة' : 'ظهر الشكارة'; f.querySelector('.en').textContent = bk ? 'Front' : 'Back'; };
      f.onclick = ev => { ev.stopPropagation(); v.face(v.isBack() ? 'front' : 'back'); lab(); }; lab(); el.querySelector('.stage').appendChild(f);
    }), { rootMargin: '300px' });
    document.querySelectorAll('#pgrid .bag').forEach(c => lazy.observe(c));
    const x = document.getElementById('xbag'); if (x) lazy.observe(x);
  }
  window.EC3D = Object.assign(window.EC3D || {}, { mount });
  if (!ok || SAVE) return;
  const start = () => (window.requestIdleCallback || (f => setTimeout(f, 200)))(wire, { timeout: 1500 });
  document.readyState === 'complete' ? start() : addEventListener('load', start);
})();
