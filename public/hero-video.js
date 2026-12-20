(() => {
  const root = document.getElementById('root');
  if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const attach = () => {
    const hero = root.querySelector('.hero');
    const photo = hero?.querySelector('.hero-photo');
    if (!hero || !photo || hero.querySelector('.hero-video')) return false;
    const video = document.createElement('video');
    video.className = 'hero-photo hero-video';
    video.autoplay = true;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.poster = photo.currentSrc || photo.src;
    video.setAttribute('aria-hidden', 'true');
    const source = document.createElement('source');
    source.src = new URL('gunturu-hero-showreel.mp4', document.baseURI).toString();
    source.type = 'video/mp4';
    video.appendChild(source);
    video.addEventListener('canplay', () => video.classList.add('hero-video-ready'), { once: true });
    video.addEventListener('error', () => video.remove(), { once: true });
    hero.insertBefore(video, hero.querySelector('.hero-shade') || photo.nextSibling);
    void video.play().catch(() => video.remove());
    return true;
  };
  if (attach()) return;
  const observer = new MutationObserver(() => { if (attach()) observer.disconnect(); });
  observer.observe(root, { childList: true, subtree: true });
})();


