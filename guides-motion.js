(() => {
  'use strict';
  const hero = document.querySelector('.guide-hero');
  if (!hero) return;
  const control = hero.querySelector('.motion-control');
  const label = hero.querySelector('.motion-label');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const saveData = navigator.connection?.saveData === true;
  let userPaused = false;
  let visible = true;
  const allowed = () => !reduce.matches && !saveData;
  function syncMotion() {
    const running = allowed() && !userPaused && visible && !document.hidden;
    hero.classList.toggle('motion-running', running);
    if (control) {
      control.hidden = !allowed();
      control.setAttribute('aria-pressed', String(userPaused));
      if (label) label.textContent = userPaused ? 'Reprendre le fond animé' : 'Mettre le fond animé en pause';
    }
  }
  control?.addEventListener('click', () => { userPaused = !userPaused; syncMotion(); });
  document.addEventListener('visibilitychange', syncMotion);
  if (reduce.addEventListener) reduce.addEventListener('change', syncMotion);
  else reduce.addListener?.(syncMotion);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; syncMotion(); }, {threshold: 0.05});
    observer.observe(hero);
  } else syncMotion();
  const menu = document.querySelector('.guide-menu');
  document.addEventListener('click', (event) => { if (menu?.open && !menu.contains(event.target)) menu.open = false; });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary')?.focus(); } });
})();
