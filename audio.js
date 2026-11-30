
// Time Restorer Audio System
// Cultural background music, stone impact and celebration sounds.

const siteAudio = (() => {
  const defaults = {
    music: 65,
    ambience: 60,
    effects: 80
  };

  const settings = {...defaults, muted: false};

  try {
    const saved = JSON.parse(
      localStorage.getItem("timeRestorer.mix")
    );

    if (saved) {
      for (const channel of Object.keys(defaults)) {
        if (Number.isFinite(saved[channel])) {
          settings[channel] = Math.max(
            0, Math.min(100, saved[channel])
          );
        }
      }

      settings.muted = saved.muted === true;
    }
  } catch {}

  const buses = {};
  const audioCache = new Map();

  let ctx, noiseBuffer, wind, scrape, musicBed;
  let scene = "quiet";
  let beat = 0;
  let nextNote = 0;
  let lastFit = -1;
  let glideTarget = 0;

  let currentSite = null;
  let backgroundSource = null;
  let backgroundGain = null;
  let musicRequest = 0;
  let sceneVersion = 0;

  const melody = [
    293.66, 369.99, 440, 554.37,
    493.88, 440, 369.99, 329.63
  ];

  const durations = [
    1.2, 1.2, 2.4, 1.2,
    1.2, 2.4, 1.2, 2.4
  ];

  const soundButton = document.getElementById("sound");

  // Sound effect files
  const soundFiles = {
    celebration: "assets/Celebration%20sounds.mp3",
    stone: "assets/stone_block_impact.mp3"
  };

  // Cultural background music files
  const backgroundFiles = {
    stonehenge: "assets/stonehenge.mp3",
    great_wall: "assets/great_wall.mp3",
    giza_pyramid: "assets/giza_pyramid.mp3",
    chichen_itza: "assets/chichen_itza.mp3",
    parthenon: "assets/parthenon.mp3",
    colosseum: "assets/colosseum.mp3",
    machu_picchu: "assets/machu_picchu.mp3",
    angkor_wat: "assets/angkor_wat.mp3"
  };

  function save() {
    try {
      localStorage.setItem(
        "timeRestorer.mix",
        JSON.stringify(settings)
      );
    } catch {}
  }

  function syncVolumes() {
    if (soundButton) {
      soundButton.textContent =
        settings.muted ? "Sound off" : "Sound on";

      soundButton.setAttribute(
        "aria-pressed",
        String(!settings.muted)
      );
    }

    for (const channel of Object.keys(defaults)) {
      if (buses[channel]) {
        buses[channel].gain.setTargetAtTime(
          settings.muted ? 0 : settings[channel] / 100,
          ctx.currentTime,
          .025
        );
      }
    }
  }

  function gain(output, value) {
    const node = ctx.createGain();
    node.gain.value = value;
    node.connect(output);
    return node;
  }

  // Load and cache MP3 files
  async function loadSound(path) {
    if (!audioCache.has(path)) {
      const loading = fetch(path)
        .then(response => {
          if (!response.ok) {
            throw new Error("Audio not found: " + path);
          }

          return response.arrayBuffer();
        })
        .then(data => ctx.decodeAudioData(data))
        .catch(error => {
          audioCache.delete(path);
          throw error;
        });

      audioCache.set(path, loading);
    }

    return audioCache.get(path);
  }

  // Play a single sound effect
  async function playSound(
    path,
    volume = 0.85,
    expectedSceneVersion = sceneVersion
  ) {
    if (settings.muted || document.hidden) return;

    wake();

    if (!ctx || !buses.effects) return;

    try {
      const buffer = await loadSound(path);

      if (ctx.state !== "running") {
        await ctx.resume();
      }

      if (
        settings.muted ||
        document.hidden ||
        ctx.state !== "running" ||
        expectedSceneVersion !== sceneVersion
      ) return;

      const source = ctx.createBufferSource();
      const level = gain(buses.effects, volume);

      source.buffer = buffer;
      source.connect(level);

      source.onended = () => {
        source.disconnect();
        level.disconnect();
      };

      source.start();

    } catch (error) {
      console.warn("Sound effect failed:", error);
    }
  }

  // Celebration sound for stage completion
  function celebration() {
    playSound(soundFiles.celebration, 0.85);
  }

  // Normalize site names
  function normalizeSite(name) {
    const key = String(name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/[\s-]+/g, "_");

    const aliases = {
      greatwall: "great_wall",
      great_wall_of_china: "great_wall",
      giza: "giza_pyramid",
      pyramid: "giza_pyramid",
      chichenitza: "chichen_itza",
      machupicchu: "machu_picchu",
      angkorwat: "angkor_wat"
    };

    return aliases[key] || key;
  }

  // Stop previous background music
  function stopBackground() {
    musicRequest++;

    if (backgroundSource) {
      try {
        backgroundSource.stop();
      } catch {}

      backgroundSource.disconnect();
      backgroundSource = null;
    }

    if (backgroundGain) {
      backgroundGain.disconnect();
      backgroundGain = null;
    }
  }

  // Play cultural background music
  async function playBackground(siteName) {
    const key = normalizeSite(siteName);
    const path = backgroundFiles[key];

    if (!path) {
      console.warn("Unknown site:", siteName);
      return;
    }

    if (currentSite === key && backgroundSource) {
      return;
    }

    stopBackground();
    currentSite = key;

    if (musicBed && ctx) {
      musicBed.gain.setTargetAtTime(
        0, ctx.currentTime, .15
      );
    }

    if (settings.muted || document.hidden) return;

    wake();

    if (!ctx || !buses.music) return;

    const request = ++musicRequest;

    try {
      const buffer = await loadSound(path);

      if (ctx.state !== "running") {
        await ctx.resume();
      }

      if (
        request !== musicRequest ||
        currentSite !== key ||
        settings.muted ||
        document.hidden ||
        ctx.state !== "running"
      ) return;

      backgroundSource = ctx.createBufferSource();
      backgroundGain = gain(buses.music, 0);

      backgroundSource.buffer = buffer;
      backgroundSource.loop = true;
      backgroundSource.connect(backgroundGain);

      backgroundGain.gain.linearRampToValueAtTime(
        0.5,
        ctx.currentTime + 0.8
      );

      backgroundSource.start();

    } catch (error) {
      console.warn("Background music failed:", error);
    }
  }

  // Change music when entering a new site
  function setSite(siteName) {
    const key = normalizeSite(siteName);

    if (!backgroundFiles[key]) {
      console.warn("Unknown site:", siteName);
      return;
    }

    if (currentSite === key && backgroundSource) {
      return;
    }

    playBackground(key);
  }

  // Leave a site and stop its background music
  function clearSite() {
    currentSite = null;
    stopBackground();
  }

  function noise(type, frequency, q, output) {
    const source = ctx.createBufferSource();

    source.buffer = noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();

    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;

    source.connect(filter).connect(output);
    source.start();

    return filter;
  }

  function startGraph() {
    const Audio =
      window.AudioContext || window.webkitAudioContext;

    if (!Audio) return;

    ctx = new Audio();

    for (const channel of Object.keys(defaults)) {
      buses[channel] = gain(ctx.destination, 0);
    }

    syncVolumes();

    const rate = ctx.sampleRate;

    noiseBuffer = ctx.createBuffer(
      1,
      Math.round(rate * 3),
      rate
    );

    const samples = noiseBuffer.getChannelData(0);

    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.random() * 2 - 1;
    }

    // Original environmental wind
    wind = gain(buses.ambience, 0);

    const air = noise("lowpass", 720, .48, wind);
    const breeze = ctx.createOscillator();

    breeze.frequency.value = .11;
    breeze.connect(gain(air.frequency, 310));
    breeze.start();

    // Original stone movement texture
    scrape = gain(buses.effects, 0);

    const lowCut = ctx.createBiquadFilter();

    lowCut.type = "highpass";
    lowCut.frequency.value = 85;
    lowCut.Q.value = .64;

    lowCut.connect(scrape);

    noise("lowpass", 490, .6, lowCut);

    // Original synthesized music
    musicBed = gain(buses.music, 0);

    for (const frequency of [146.83, 220, 277.18]) {
      const pad = ctx.createOscillator();

      pad.frequency.value = frequency;
      pad.connect(gain(musicBed, .012));
      pad.start();
    }

    // Preload frequently used sound effects
    loadSound(soundFiles.celebration).catch(error => {
      console.warn("Celebration preload failed:", error);
    });

    loadSound(soundFiles.stone).catch(error => {
      console.warn("Stone sound preload failed:", error);
    });

    const current = scene;

    scene = null;
    setScene(current);
  }

  function wake() {
    if (settings.muted || document.hidden) return;

    try {
      if (!ctx) startGraph();

      if (ctx && ctx.state !== "running") {
        ctx.resume().catch(() => {});
      }
    } catch {}
  }

  function ring(
    frequency,
    volume,
    length,
    type = "sine",
    delay = 0,
    output = buses.effects
  ) {
    if (
      !ctx ||
      !output ||
      ctx.state !== "running" ||
      settings.muted ||
      document.hidden
    ) return;

    const start = ctx.currentTime + delay;
    const voice = ctx.createOscillator();
    const envelope = gain(output, 0);

    voice.type = type;
    voice.frequency.value = frequency;

    envelope.gain.setValueAtTime(.00004, start);

    envelope.gain.exponentialRampToValueAtTime(
      volume,
      start + Math.min(.045, length * .15)
    );

    envelope.gain.exponentialRampToValueAtTime(
      .00004,
      start + length
    );

    voice.connect(envelope);

    voice.onended = () => {
      voice.disconnect();
      envelope.disconnect();
    };

    voice.start(start);
    voice.stop(start + length + .02);
  }

  // Scene state and stage completion
  function setScene(next) {
    if (next !== scene) {
      const previousScene = scene;

      scene = next;
      beat = 0;

      if (previousScene !== null) {
        sceneVersion++;
      }

      // Play celebration once after completing a stage
      if (
        previousScene === "restoring" &&
        next === "restored"
      ) {
        celebration();
      }

      if (!ctx) return;

      const time = ctx.currentTime;

      wind.gain.setTargetAtTime(
        next === "restoring" ? .145 :
        next === "restored" ? .038 : 0,
        time,
        .7
      );

      // Avoid overlapping original and cultural music
      musicBed.gain.setTargetAtTime(
        !currentSite && next === "restored" ? 1 : 0,
        time,
        .16
      );

      nextNote = time + .7;

      if (next === "quiet") {
        clearSite();
      }
    }

    if (
      ctx?.state === "running" &&
      !settings.muted &&
      !currentSite &&
      next === "restored" &&
      ctx.currentTime >= nextNote
    ) {
      ring(
        melody[beat],
        .037,
        2.7,
        "sine",
        0,
        musicBed
      );

      nextNote = ctx.currentTime + durations[beat];
      beat = (beat + 1) % melody.length;
    }
  }

  // Stone movement sound
  function move(speed) {
    if (!scrape) return;

    const strength =
      1 - Math.exp(-Math.max(0, speed - 1.3) / 16);

    const target = .11 * strength;

    if (
      Math.abs(target - glideTarget) < .001 &&
      (target > 0 || glideTarget === 0)
    ) return;

    const fade = target > glideTarget ? .095 : .12;

    glideTarget = target;

    scrape.gain.setTargetAtTime(
      target,
      ctx.currentTime,
      fade
    );
  }

  // Stone alignment feedback
  function align() {
    if (!ctx || ctx.currentTime - lastFit < .45) return;

    lastFit = ctx.currentTime;

    ring(392, .038, .26);
    ring(493.88, .028, .38, "sine", .10);
  }

  // Play stone impact when a stone is placed
  function place() {
    playSound(soundFiles.stone, 0.9);
  }

  // Discovery feedback
  function discovery() {
    ring(554.37, .028, .85, "sine", .22);
    ring(739.99, .02, 1.05, "sine", .44);
  }

  // Volume controls
  for (
    const input of
    document.querySelectorAll("[data-sound-channel]")
  ) {
    const channel = input.dataset.soundChannel;

    if (!(channel in defaults)) continue;

    const output = document.querySelector(
      'output[for="' + input.id + '"]'
    );

    input.value = settings[channel];

    function showLevel() {
      if (output) {
        output.textContent = input.value + "%";
      }

      input.setAttribute(
        "aria-valuetext",
        input.value + "%"
      );
    }

    showLevel();

    input.addEventListener("input", () => {
      settings[channel] = Number(input.value);

      showLevel();
      syncVolumes();
      save();
    });
  }

  syncVolumes();

  // Mute and unmute
  soundButton?.addEventListener("click", () => {
    settings.muted = !settings.muted;

    if (!settings.muted) {
      wake();

      if (currentSite && !backgroundSource) {
        playBackground(currentSite);
      }
    }

    syncVolumes();
    save();
  });

  // Unlock browser audio on physical interaction
  const unlock = event => {
    if (!event.isTrusted || settings.muted) return;

    if (ctx?.state !== "running") {
      wake();
    }

    if (currentSite && !backgroundSource && ctx) {
      playBackground(currentSite);
    }
  };

  document.addEventListener(
    "pointerdown",
    unlock,
    {passive: true}
  );

  document.addEventListener("keydown", unlock);

  // Pause audio when the browser tab is hidden
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      ctx?.suspend().catch(() => {});
    } else if (ctx) {
      wake();

      if (currentSite && !backgroundSource) {
        playBackground(currentSite);
      }
    }
  });

  return {
    wake,
    setScene,
    setSite,
    clearSite,
    move,
    align,
    place,
    discovery,
    celebration,
    playBackground,
    stopBackground,
    tone: ring
  };
})();
