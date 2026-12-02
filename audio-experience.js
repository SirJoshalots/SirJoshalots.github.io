/* Real audio drives the listening surface. Playback remains user-controlled. */
(() => {
  const room = document.querySelector('.audio-project');
  if (!room) return;
  const player = room.querySelector('audio');
  const canvas = room.querySelector('.sound-visualizer');
  const graphics = canvas.getContext('2d');
  const stage = room.querySelector('.listening');
  const status = room.querySelector('.listening-status');
  const time = room.querySelector('.listening-time');
  const focus = room.querySelector('.listening-focus');
  const effects = room.querySelector('.listening-effects');
  const mute = document.createElement('button');
  mute.type = 'button';
  mute.className = 'story-mute';
  stage.append(mute);
  let storyOutput;
  function updateStoryMute() {
    const silent = player.muted || player.volume === 0;
    mute.textContent = silent ? 'Unmute audio' : 'Mute audio';
    mute.setAttribute('aria-pressed', String(silent));
    if (storyOutput) storyOutput.gain.setValueAtTime(silent ? 0 : 1, engine.currentTime);
  }
  mute.addEventListener('click', () => {
    const next = !(player.muted || player.volume === 0);
    if (!next && player.volume === 0) player.volume = 1;
    if (window.setPortfolioMuted) window.setPortfolioMuted(next);
    else player.muted = next;
    updateStoryMute();
  });
  player.addEventListener('volumechange', () => {
    updateStoryMute();
    const silent = player.muted || player.volume === 0;
    if (window.setPortfolioMuted && silent !== window.portfolioSoundMuted) window.setPortfolioMuted(silent);
  });
  window.addEventListener('portfolio-sound-change', event => {
    player.muted = event.detail.muted;
    updateStoryMute();
  });
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = !reduced.matches;
  let analyser;
  let engine;
  let frequencies;
  let waveform;
  let frame = 0;
  let level = 0;
  let setupAttempted = false;
  if (typeof window.portfolioSoundMuted === 'boolean') player.muted = window.portfolioSoundMuted;
  updateStoryMute();

  // Keep the existing media element in place so entering the room never restarts it.
  const backdrop = document.createElement('div');
  backdrop.className = 'listening-blackout';
  backdrop.setAttribute('aria-hidden', 'true');
  document.body.append(backdrop);
  const exit = document.createElement('button');
  exit.type = 'button';
  exit.className = 'listening-exit';
  exit.textContent = 'Exit listening room ×';
  stage.append(exit);
  let immersive = false;
  let entryTimer;
  let returnFocus;
  let dimmed = [];

  function enterRoom() {
    if (immersive) return;
    immersive = true;
    returnFocus = document.activeElement;
    document.body.classList.add('entering-listening-room');
    // Fade and disable every branch outside the listening surface.
    dimmed = [];
    for (let branch = stage; branch.parentElement && branch !== document.body; branch = branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        if (sibling === branch || sibling === backdrop || sibling.tagName === 'SCRIPT') continue;
        dimmed.push({ node: sibling, inert: sibling.inert });
        sibling.inert = true;
        sibling.classList.add('listening-background');
      }
    }
    entryTimer = window.setTimeout(() => {
      if (!immersive) return;
      document.body.classList.add('in-listening-room');
      stage.classList.add('is-immersive');
      stage.setAttribute('role', 'dialog');
      stage.setAttribute('aria-modal', 'true');
      stage.setAttribute('aria-label', 'Audio listening room');
      focus.setAttribute('aria-pressed', 'true');
      focus.textContent = 'Exit listening room';
      exit.focus({ preventScroll: true });
      resize();
    }, reduced.matches ? 0 : 450);
  }

  function exitRoom(pauseAudio = true) {
    if (!immersive) return;
    immersive = false;
    clearTimeout(entryTimer);
    if (pauseAudio) player.pause();
    document.body.classList.remove('entering-listening-room', 'in-listening-room');
    stage.classList.remove('is-immersive');
    stage.removeAttribute('role');
    stage.removeAttribute('aria-modal');
    stage.removeAttribute('aria-label');
    focus.setAttribute('aria-pressed', 'false');
    focus.textContent = 'Focus listening';
    dimmed.forEach(({ node, inert }) => {
      node.inert = inert;
      node.classList.remove('listening-background');
    });
    dimmed = [];
    if (returnFocus?.isConnected && !returnFocus.closest('[hidden]')) returnFocus.focus({ preventScroll: true });
    requestAnimationFrame(resize);
  }

  exit.addEventListener('click', () => exitRoom());
  document.addEventListener('keydown', event => {
    if (!immersive) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      exitRoom();
    } else if (event.key === 'Tab' && stage.classList.contains('is-immersive')) {
      const controls = [...stage.querySelectorAll('button, audio[controls], a[href]')]
        .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden');
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || !stage.contains(document.activeElement))) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    }
  });

  function updateEffects() {
    effects.textContent = enabled ? 'Visuals on' : 'Visuals off';
    effects.setAttribute('aria-pressed', String(enabled));
  }
  updateEffects();

  function resize() {
    if (!graphics) return;
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(bounds.width * ratio));
    canvas.height = Math.max(1, Math.round(bounds.height * ratio));
    graphics.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!frame) draw(false);
  }

  function draw(live) {
    if (!graphics) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    graphics.clearRect(0, 0, width, height);
    const active = live && analyser && enabled && !reduced.matches;
    let energy = 0;
    if (active) {
      analyser.getByteFrequencyData(frequencies);
      analyser.getByteTimeDomainData(waveform);
      for (let i = 1; i < 100; i++) energy += frequencies[i] / 255;
      energy /= 99;
    }
    level += ((active ? energy : 0) - level) * 0.12;
    stage.style.setProperty('--sound-energy', String(Math.min(level, 1)));
    // An oscilloscope-like grid quietly references the laboratory setting.
    graphics.strokeStyle = 'rgba(158,211,176,0.09)';
    graphics.lineWidth = 1;
    for (let x = 0; x < width; x += 32) {
      graphics.beginPath(); graphics.moveTo(x, 0); graphics.lineTo(x, height); graphics.stroke();
    }
    for (let y = 0; y < height; y += 32) {
      graphics.beginPath(); graphics.moveTo(0, y); graphics.lineTo(width, y); graphics.stroke();
    }
    // The actual waveform spans the upper half of the listening surface.
    graphics.beginPath();
    graphics.strokeStyle = '#B8E8C9';
    graphics.lineWidth = 2;
    const count = active ? waveform.length : 2;
    for (let i = 0; i < count; i++) {
      const x = i / (count - 1) * width;
      const y = height * 0.34 + (active ? (waveform[i] - 128) / 128 * height * 0.22 : 0);
      if (i === 0) graphics.moveTo(x, y); else graphics.lineTo(x, y);
    }
    graphics.stroke();
    // Mirrored spectrum bars show the changing balance of low and high sounds.
    const bars = 48;
    const gap = 3;
    const barWidth = Math.max(1, (width - gap * (bars - 1)) / bars);
    for (let i = 0; i < bars; i++) {
      const frequency = Math.floor(Math.pow(i / bars, 1.65) * 250) + 1;
      const strength = active ? frequencies[frequency] / 255 : 0;
      const barHeight = 2 + strength * height * 0.23;
      graphics.fillStyle = `rgba(116,193,143,${0.35 + strength * 0.6})`;
      graphics.fillRect(i * (barWidth + gap), height * 0.78 - barHeight, barWidth, barHeight);
      graphics.fillStyle = `rgba(116,193,143,${0.08 + strength * 0.12})`;
      graphics.fillRect(i * (barWidth + gap), height * 0.78 + 4, barWidth, barHeight * 0.4);
    }
  }

  function tick() {
    frame = 0;
    draw(true);
    if (!player.paused && !player.ended && !document.hidden && enabled && !reduced.matches) frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    level = 0;
    stage.style.setProperty('--sound-energy', '0');
    draw(false);
  }

  async function prepareAudio() {
    if (setupAttempted) {
      try { if (engine?.state === 'suspended') await engine.resume(); } catch {}
      return;
    }
    setupAttempted = true;
    try {
      const AudioEngine = window.AudioContext || window.webkitAudioContext;
      if (!AudioEngine) return;
      engine = new AudioEngine();
      await engine.resume();
      const source = engine.createMediaElementSource(player);
      analyser = engine.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.85;
      source.connect(analyser);
      storyOutput = engine.createGain();
      analyser.connect(storyOutput);
      storyOutput.connect(engine.destination);
      updateStoryMute();
      frequencies = new Uint8Array(analyser.frequencyBinCount);
      waveform = new Uint8Array(analyser.fftSize);
    } catch {
      // Unsupported visual analysis must not replace the normal audio controls.
      analyser = undefined;
    }
  }

  // Prepare on a direct gesture so Safari can unlock its audio context.
  player.addEventListener('pointerdown', prepareAudio);
  player.addEventListener('keydown', prepareAudio);
  player.addEventListener('play', async () => {
    room.classList.add('is-playing');
    status.textContent = 'Now playing';
    enterRoom();
    await prepareAudio();
    if (!player.paused && !frame) tick();
  });
  player.addEventListener('pause', () => {
    room.classList.remove('is-playing');
    status.textContent = player.ended ? 'Finished' : 'Paused';
    stop();
  });
  player.addEventListener('ended', () => {
    room.classList.remove('is-playing');
    status.textContent = 'Finished';
    stop();
    exitRoom(false);
  });
  player.addEventListener('timeupdate', () => {
    const seconds = Math.floor(player.currentTime || 0);
    time.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  });
  focus.addEventListener('click', () => {
    if (immersive) exitRoom(); else enterRoom();
  });
  effects.addEventListener('click', () => {
    enabled = !enabled;
    updateEffects();
    if (enabled && !player.paused && !frame) tick(); else stop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!player.paused && !frame) tick();
  });
  window.addEventListener('hashchange', () => {
    if (document.querySelector('[data-page]') && location.hash !== '#audio') { player.pause(); exitRoom(false); }
  });
  player.addEventListener('error', () => { exitRoom(false); status.textContent = 'Audio unavailable'; });
  reduced.addEventListener('change', () => {
    if (reduced.matches) { enabled = false; updateEffects(); stop(); }
  });
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);
  resize();
})();
