// ============================================
// OPENING TRANSITION + LIVING HERO
// The <head> script decides whether the intro plays (html.intro-on).
// CSS draws the storm and the strike; this file only lands the logo:
// it glides from the centre of the screen onto the hero logo, then the
// real hero logo takes over in the same frame.
// ============================================
(() => {
  const root = document.documentElement;
  const hero = document.querySelector('.hero');

  // Pause the hero storm whenever the hero is off screen.
  if (hero && 'IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => root.classList.toggle('hero-off', !en.isIntersecting)).observe(hero);
  }

  // Each section heading gets one distant flash the first time it arrives.
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const strikes = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add('is-struck');
      strikes.unobserve(en.target);
    }), { rootMargin: '0px 0px -30% 0px' });
    document.querySelectorAll('.sec-head').forEach((el) => strikes.observe(el));
  }

  if (!root.classList.contains('intro-on')) return;

  const intro = document.getElementById('intro');
  const mark = intro && intro.querySelector('.intro-mark');
  const target = document.querySelector('.hero-logo');
  if (!intro || !mark || !target) { root.classList.remove('intro-on'); return; }

  try { sessionStorage.setItem('ocompos-intro', '1'); } catch (e) { /* private mode */ }
  window.scrollTo(0, 0);

  let done = false;
  const finish = (fast) => {
    if (done) return;
    done = true;
    removeEventListener('wheel', skip); removeEventListener('touchstart', skip);
    removeEventListener('keydown', skip); intro.removeEventListener('click', skip);

    const a = mark.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const dx = (b.left + b.width / 2) - (a.left + a.width / 2);
    const dy = (b.top + b.height / 2) - (a.top + a.height / 2);
    const s = b.width / a.width;
    const ms = fast ? 380 : 1050;

    root.classList.add('intro-out');
    intro.style.setProperty('--fade', ms + 'ms');
    const fly = mark.animate(
      [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }],
      { duration: ms, easing: 'cubic-bezier(0.65, 0, 0.2, 1)', fill: 'forwards' }
    );
    const land = () => {
      root.classList.remove('intro-on', 'intro-out');
      root.classList.add('intro-played');
      intro.remove();
    };
    fly.onfinish = land;
    setTimeout(land, ms + 400);          // in case the animation is cancelled
  };
  const skip = () => finish(true);

  addEventListener('wheel', skip, { passive: true });
  addEventListener('touchstart', skip, { passive: true });
  addEventListener('keydown', skip);
  intro.addEventListener('click', skip);

  // The strike lands at ~1.1s; let the logo breathe in the light, then glide down.
  const start = () => setTimeout(() => finish(false), 2300);
  const img = mark.querySelector('img');
  if (img.complete) start(); else { img.addEventListener('load', start, { once: true }); setTimeout(start, 2500); }
})();
