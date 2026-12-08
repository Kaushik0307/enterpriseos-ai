const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const active = new Map();
let library;

reducedMotion.addEventListener('change', ({ matches }) => {
  if (!matches) return;
  for (const animation of active.values()) animation.cancel();
  active.clear();
});

export async function settleIn(target, { distance = 4, duration = 150 } = {}) {
  if (!target || reducedMotion.matches || typeof target.animate !== 'function') return;
  library ??= import('/workbench/assets/anime.esm.min.js').catch(() => null);
  const module = await library;
  if (!module || reducedMotion.matches || !target.isConnected || !target.getClientRects().length) return;
  active.get(target)?.cancel();
  const animation = module.waapi.animate(target, {
    opacity: { from: 0.84, to: 1 },
    y: { from: distance, to: 0 },
    duration,
    ease: 'outQuad',
    onComplete: () => active.delete(target),
  });
  active.set(target, animation);
}
