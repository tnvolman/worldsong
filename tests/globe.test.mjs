import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureCanvasSize, applyMeasuredSize, scheduleResizeFollowups, syncRendererToCanvas } from '../src/globe.js';

function fakeView(w, h) {
  let x = 1, y = 0, z = 0, len = 6.8;
  const camera = {
    aspect: 1,
    view: null,
    position: {
      length: () => len,
      setLength(d) {
        camera.position.setLengthCalls += 1;
        const s = d / Math.hypot(x, y, z);
        x *= s; y *= s; z *= s; len = d;
      },
      set(nx, ny, nz) { x = nx; y = ny; z = nz; len = Math.hypot(nx, ny, nz); },
      setLengthCalls: 0,
    },
    setViewOffset(fullW, fullH, offX, offY) {
      camera.view = { enabled: true, fullWidth: fullW, fullHeight: fullH, offsetX: offX, offsetY: offY };
    },
    clearViewOffset() { if (camera.view) camera.view.enabled = false; },
    updateProjectionMatrix() { camera.projUpdated = true; },
  };
  const renderer = {
    setSize(nw, nh) { this.w = nw; this.h = nh; this.setSizeCalls += 1; },
    setPixelRatio(px) { this.px = px; },
    w, h, px: 1, setSizeCalls: 0,
  };
  return {
    canvas: { clientWidth: w, clientHeight: h },
    camera,
    renderer,
    controls: { minDistance: 0, maxDistance: 0 },
    uScale: { value: 0 },
    uPx: { value: 1 },
    px: 1,
    placed: true,
  };
}

function applyCanvas(view, w, h, win) {
  view.canvas.clientWidth = w;
  view.canvas.clientHeight = h;
  return applyMeasuredSize(view, w, h, win);
}

function assertCircular(view, w, h, label) {
  assert.equal(view.renderer.w, w, `${label} renderer width`);
  assert.equal(view.renderer.h, h, `${label} renderer height`);
  assert.equal(view.camera.aspect, w / h, `${label} aspect should be canvas width / height`);
  assert.ok(Math.abs(view.camera.position.length() - view.fit) < 1e-9, `${label} camera at fit (${view.camera.position.length()} vs ${view.fit})`);
  assert.ok(view.camera.projUpdated, `${label} projection updated`);
}

test('the globe stays circular after a simulated phone rotation', () => {
  const sequences = [
    { from: [390, 844], to: [844, 390], name: '390x844' },
    { from: [375, 667], to: [667, 375], name: '375x667' },
  ];
  for (const seq of sequences) {
    const [pw, ph] = seq.from, [lw, lh] = seq.to;
    const view = fakeView(pw, ph);
    applyCanvas(view, pw, ph);
    assertCircular(view, pw, ph, `${seq.name} portrait`);
    applyCanvas(view, lw, lh);
    assertCircular(view, lw, lh, `${seq.name} landscape`);
    applyCanvas(view, pw, ph);
    assertCircular(view, pw, ph, `${seq.name} back to portrait`);
  }
});

test('a late canvas size after orientationchange is applied on the follow-up measure', () => {
  const view = fakeView(390, 844);
  applyCanvas(view, 390, 844);
  const hook = {
    raf: [], timeout: [],
    requestAnimationFrame(fn) { hook.raf.push(fn); return hook.raf.length; },
    cancelAnimationFrame() { hook.raf = []; },
    setTimeout(fn, ms) { hook.timeout.push({ fn, ms }); return hook.timeout.length; },
    clearTimeout() { hook.timeout = []; },
  };
  // iOS still reports the portrait box on the first resize.
  scheduleResizeFollowups(() => {
    const { w, h } = measureCanvasSize(view.canvas);
    applyMeasuredSize(view, w, h);
  }, hook);
  assert.equal(view.camera.aspect, 390 / 844);
  assert.equal(hook.timeout[0].ms, 300);

  // Layout catches up before the rAF and the 300 ms pass.
  view.canvas.clientWidth = 844;
  view.canvas.clientHeight = 390;
  hook.raf[0]();
  assertCircular(view, 844, 390, 'after rAF remesure');
  const sizes = view.renderer.setSizeCalls;
  const lengths = view.camera.position.setLengthCalls;
  hook.timeout[0].fn();
  assertCircular(view, 844, 390, 'after 300 ms remesure');
  assert.equal(view.renderer.setSizeCalls, sizes, '300 ms remesure is a no-op when the size is unchanged');
  assert.equal(view.camera.position.setLengthCalls, lengths, '300 ms remesure does not move the camera again');
});

test('the render loop corrects the aspect on the first frame after a size change', () => {
  const view = fakeView(390, 844);
  applyCanvas(view, 390, 844);
  assertCircular(view, 390, 844, 'start');

  // The canvas box has already changed; the window resize event has not run.
  view.canvas.clientWidth = 844;
  view.canvas.clientHeight = 390;
  assert.equal(view.camera.aspect, 390 / 844, 'still stale before the frame');
  assert.equal(view.renderer.w, 390);

  const changed = syncRendererToCanvas(view);
  assert.equal(changed, true);
  assertCircular(view, 844, 390, 'first frame after size change');

  const sizes = view.renderer.setSizeCalls;
  assert.equal(syncRendererToCanvas(view), false);
  assert.equal(view.renderer.setSizeCalls, sizes);
  assertCircular(view, 844, 390, 'second frame no-op');
});

test('applyMeasuredSize is a no-op when the size has not changed', () => {
  const view = fakeView(375, 667);
  assert.equal(applyCanvas(view, 375, 667), true);
  const sizes = view.renderer.setSizeCalls;
  const lengths = view.camera.position.setLengthCalls;
  assert.equal(applyMeasuredSize(view, 375, 667), false);
  assert.equal(view.renderer.setSizeCalls, sizes);
  assert.equal(view.camera.position.setLengthCalls, lengths);
});

test('measureCanvasSize falls back to visualViewport when the canvas has not laid out', () => {
  const box = measureCanvasSize({ clientWidth: 0, clientHeight: 0 }, {
    visualViewport: { width: 667, height: 375 },
    innerWidth: 1,
    innerHeight: 1,
  });
  assert.deepEqual(box, { w: 667, h: 375 });
});
