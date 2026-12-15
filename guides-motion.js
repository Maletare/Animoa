(() => {
  'use strict';
  const hero = document.querySelector('.guide-hero');
  if (!hero) return;
  const videos = [...hero.querySelectorAll('video[data-src]')];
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
      label.textContent = userPaused ? 'Reprendre les animations' : 'Pause des animations';
    }
    for (const video of videos) {
      if (!running) { video.pause(); continue; }
      if (!video.getAttribute('src')) video.src = video.dataset.src;
      video.muted = true;
      video.play().catch(() => { /* Keep the poster on browsers blocking autoplay. */ });
    }
  }
  for (const video of videos) {
    video.addEventListener('playing', () => video.classList.add('is-playing'));
    video.addEventListener('error', () => video.classList.remove('is-playing'));
  }
  control?.addEventListener('click', () => { userPaused = !userPaused; syncMotion(); });
  document.addEventListener('visibilitychange', syncMotion);
  if (reduce.addEventListener) reduce.addEventListener('change', syncMotion);
  else reduce.addListener?.(syncMotion);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; syncMotion(); }, {threshold: 0.05});
    observer.observe(hero);
  } else syncMotion();
  // Cards reveal gently once; content stays visible without JavaScript or animation.
  if ('IntersectionObserver' in window && allowed()) {
    const cards = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!userPaused && allowed()) entry.target.classList.add('feature-reveal');
        observer.unobserve(entry.target);
      }
    }, {threshold: 0.15});
    hero.parentElement.querySelectorAll('.feature-item').forEach(card => cards.observe(card));
  }
  // Menu closes on outside click or Escape without blocking navigation.
  const menu = document.querySelector('.guide-menu');
  document.addEventListener('click', (event) => { if (menu?.open && !menu.contains(event.target)) menu.open = false; });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary')?.focus(); } });
})();
