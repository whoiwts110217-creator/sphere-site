// Subtle ambient starfield for cavemanfocus.com (respects prefers-reduced-motion).
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.getElementById('stars');
  if (!c) return;
  const ctx = c.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const stars = Array.from({ length: 90 }, (_, i) => ({
    x: ((i * 73.137) % 100) / 100,
    y: ((i * 41.913 + 17) % 100) / 100,
    r: 0.6 + (i % 3) * 0.45,
    a: 0.14 + (i % 5) * 0.07,
    p: i * 0.7,
  }));
  function resize() {
    DPR = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  function draw(t) {
    requestAnimationFrame(draw);
    if (document.hidden) return;
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      const tw = 0.6 + 0.4 * Math.sin(t * 0.001 + s.p);
      ctx.fillStyle = `rgba(185,214,255,${(s.a * tw).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2); ctx.fill();
    }
  }
  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(draw);
})();
