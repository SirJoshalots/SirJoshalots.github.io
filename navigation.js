/* Media navigation: a brief shutter transition and user-triggered sounds. */
(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let muted = false;
  let busy = false;
  let audioContext;
  const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
  const write = (store, key, value) => { try { store.setItem(key, value); } catch {} };
  // Storage can be unavailable in private browsing or local file previews.
  let persistentStorage;
  let session;
  try { persistentStorage = window.localStorage; } catch {}
  try { session = window.sessionStorage; } catch {}
  muted = read(persistentStorage, 'portfolio-sound-muted') === 'true';

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sound-toggle';
  function updateToggle() {
    toggle.textContent = muted ? 'Sound off' : 'Sound on';
    toggle.setAttribute('aria-label', muted ? 'Unmute all sound' : 'Mute all sound');
    toggle.setAttribute('aria-pressed', String(!muted));
  }
  function setMuted(value) {
    muted = Boolean(value);
    window.portfolioSoundMuted = muted;
    write(persistentStorage, 'portfolio-sound-muted', String(muted));
    document.querySelectorAll('audio, video').forEach(media => {
      if (!muted && media.volume === 0) media.volume = 1;
      media.muted = muted;
    });
    updateToggle();
    window.dispatchEvent(new CustomEvent('portfolio-sound-change', { detail: { muted } }));
  }
  window.setPortfolioMuted = setMuted;
  setMuted(muted);
  toggle.addEventListener('click', () => setMuted(!muted));
  document.querySelector('header')?.append(toggle);

  const curtain = document.createElement('div');
  curtain.className = 'media-transition';
  curtain.setAttribute('aria-hidden', 'true');
  curtain.innerHTML = '<i></i><i></i><i></i><span></span>';
  document.body.append(curtain);

  async function playSound(medium) {
    if (muted) return;
    try {
      const AudioEngine = window.AudioContext || window.webkitAudioContext;
      if (!AudioEngine) return;
      audioContext ||= new AudioEngine();
      await audioContext.resume();
      if (muted) return;
      const now = audioContext.currentTime;
      const output = audioContext.createGain();
      output.gain.value = 0.24;
      output.connect(audioContext.destination);
      // A brief sweep of filtered noise produces an airy swish.
      const duration = 0.22;
      const buffer = audioContext.createBuffer(1, Math.ceil(audioContext.sampleRate * duration), audioContext.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
      const noise = audioContext.createBufferSource();
      noise.buffer = buffer;
      const filter = audioContext.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.55;
      filter.frequency.setValueAtTime(600, now);
      filter.frequency.exponentialRampToValueAtTime(3200, now + 0.085);
      filter.frequency.exponentialRampToValueAtTime(750, now + duration);
      const envelope = audioContext.createGain();
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(0.8, now + 0.055);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + duration);
      noise.connect(filter);
      filter.connect(envelope);
      envelope.connect(output);
      noise.start(now);
      noise.stop(now + duration);
      noise.onended = () => {
        noise.disconnect();
        filter.disconnect();
        envelope.disconnect();
        output.disconnect();
      };
    } catch {
      // Navigation remains usable if audio is unavailable.
    }
  }

  async function playTabClick() {
    if (muted) return;
    try {
      const AudioEngine = window.AudioContext || window.webkitAudioContext;
      if (!AudioEngine) return;
      audioContext ||= new AudioEngine();
      await audioContext.resume();
      if (muted) return;
      const now = audioContext.currentTime;
      const duration = 0.03;
      const buffer = audioContext.createBuffer(1, Math.ceil(audioContext.sampleRate * duration), audioContext.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      const filter = audioContext.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1500;
      const gain = audioContext.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(audioContext.destination);
      await new Promise(resolve => {
        source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); resolve(); };
        source.start(now);
        source.stop(now + duration);
      });
    } catch {
      // The link still opens when audio is blocked or unsupported.
    }
  }

  function reveal() {
    curtain.classList.remove('is-closed');
    window.setTimeout(() => {
      curtain.classList.remove('is-active');
      busy = false;
    }, curtain.classList.contains('is-about') ? 650 : 350);
  }

  const incoming = read(session, 'portfolio-transition');
  write(session, 'portfolio-transition', '');
  if (['video', 'writing', 'audio', 'about'].includes(incoming) && !reducedMotion.matches) {
    curtain.classList.toggle('is-about', incoming === 'about');
    curtain.querySelector('span').textContent = incoming === 'about' ? 'Behind the work' : incoming;
    curtain.classList.add('is-active', 'is-closed');
    requestAnimationFrame(() => requestAnimationFrame(reveal));
  }

  const tabEntry = read(session, 'portfolio-tab-entry');
  write(session, 'portfolio-tab-entry', '');
  if (tabEntry && !reducedMotion.matches) {
    document.body.classList.add('page-is-entering');
    window.setTimeout(() => document.body.classList.remove('page-is-entering'), 280);
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download')) return;
    const homepage = document.querySelector('[data-page="index"]')
      ? !location.hash || location.hash === '#index' || location.hash === '#browse-work'
      : location.pathname.endsWith('/') || location.pathname.endsWith('/index.html');
    const homeAbout = homepage && /^(?:#about|about\.html)$/.test(link.getAttribute('href'));
    // Top tabs use a quiet crossfade; larger homepage links keep their own reveal.
    if (link.closest('header nav') && /^(?:#(?:index|video|writing|audio|about)|(?:index|video|writing|audio|about)\.html)$/.test(link.getAttribute('href'))) {
      const href = link.getAttribute('href');
      const isPreview = href.startsWith('#');
      const current = isPreview ? (location.hash || '#index') === href : location.pathname.replace(/\/$/, '/index.html').endsWith('/' + href);
      if (current) return;
      event.preventDefault();
      if (busy) return;
      busy = true;
      playTabClick();
      if (!reducedMotion.matches) document.body.classList.add('page-is-leaving');
      window.setTimeout(() => {
        write(session, 'portfolio-transition', '');
        if (isPreview) {
          location.hash = href;
          requestAnimationFrame(() => requestAnimationFrame(() => {
            document.body.classList.remove('page-is-leaving');
            if (!reducedMotion.matches) document.body.classList.add('page-is-entering');
            window.setTimeout(() => { document.body.classList.remove('page-is-entering'); busy = false; }, reducedMotion.matches ? 0 : 280);
          }));
        } else {
          write(session, 'portfolio-tab-entry', reducedMotion.matches ? '' : 'true');
          location.assign(link.href);
        }
      }, reducedMotion.matches ? (muted ? 0 : 60) : 150);
      return;
    }
    // Animate only the large Video, Writing, and Audio buttons on the homepage.
    if (!link.matches('.medium-button') && !homeAbout) return;
    const href = link.getAttribute('href');
    const match = href.match(/^(?:#(video|writing|audio|about)|(video|writing|audio|about)\.html)$/);
    if (!match) return;
    const medium = match[1] || match[2];
    const isPreview = href.startsWith('#');
    const alreadyThere = isPreview ? location.hash === href : location.pathname.endsWith('/' + href);
    if (alreadyThere) return;
    event.preventDefault();
    if (busy) return;
    busy = true;
    playSound(medium);
    const delay = reducedMotion.matches ? 0 : medium === 'about' ? 620 : 270;
    if (!reducedMotion.matches) {
      curtain.classList.toggle('is-about', medium === 'about');
      curtain.querySelector('span').textContent = medium === 'about' ? 'Behind the work' : medium;
      curtain.classList.add('is-active');
      // Force an initial open frame before closing the three panels.
      void curtain.offsetWidth;
      curtain.classList.add('is-closed');
    }
    window.setTimeout(() => {
      if (isPreview) {
        location.hash = medium;
        requestAnimationFrame(() => requestAnimationFrame(reveal));
        const page = document.querySelector('[data-page="' + medium + '"] h1');
        if (page) { page.setAttribute('tabindex', '-1'); page.focus({ preventScroll: true }); }
        if (reducedMotion.matches) busy = false;
      } else {
        write(session, 'portfolio-transition', reducedMotion.matches ? '' : medium);
        location.assign(link.href);
      }
    }, delay);
  });

  // A page restored by the browser Back button must never keep its shutter closed.
  window.addEventListener('pageshow', event => {
    if (event.persisted) { curtain.classList.remove('is-active', 'is-closed'); document.body.classList.remove('page-is-leaving', 'page-is-entering'); busy = false; }
  });
})();
