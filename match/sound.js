// Recorded places: seconds at which each loop ends (it starts at 0.1) and how loud it plays.
const places = {wind: [26.1, 0.055], surf: [16.62, 0.04], birds: [30.48, 0.06], crickets: [11.05, 0.03]}
// steps.mp3 holds five steps on each kind of ground, one every 0.45 seconds.
const grounds = ['grass', 'concrete', 'wood', 'metal']
// Sounds of the fight. fight.mp3 holds five rifle shots, one a second, then two reloads.
const reloads = {rifle: {at: 5, long: 1.56}, pistol: {at: 7, long: 1.58}}
// The rifle reload goes in parts, so each click meets the hand: where a part starts in the file, its length,
// the moment of the click inside it, and the share of the reload at which the soldier does it (RELOAD in op-weapons.js).
const rifleParts = {
  out: {from: 5.12, long: 0.28, click: 0.12, full: 0.293, empty: 0.235},
  seat: {from: 6.02, long: 0.165, click: 0.03, full: 0.712, empty: 0.573},
  bolt: {from: 6.185, long: 0.35, click: 0.075, empty: 0.82}
}
// Short signals: tone and moment of each note. They stay lower than the medal, so the two are not confused.
const cues = {
  ours: [[880, 0], [1320, 0.1]], lost: [[880, 0], [590, 0.13]], open: [[700, 0], [1050, 0.09], [1400, 0.18]],
  heal: [[1050, 0], [1250, 0.12]], battery: [[1900, 0]],
  win: [[700, 0], [880, 0.16], [1050, 0.32], [1400, 0.5]], loss: [[880, 0], [700, 0.2], [520, 0.42]]
}

// How a boot sounds on each kind of ground.
const boots = {
  grass: {tone: 750, rate: 0.42, long: 0.1, loud: 0.95},
  concrete: {tone: 1900, rate: 0.7, long: 0.055, loud: 1, scuff: 0.3},
  wood: {tone: 260, rate: 0.6, long: 0.12, loud: 2.6, ring: 2.2},
  metal: {tone: 1250, rate: 1, long: 0.14, loud: 2.4, ring: 7}
}
const booms = {
  fpv: {low: 0.32, body: 620, loud: 1, crack: 0.42},
  grenade: {low: 0.5, body: 1100, loud: 0.8, crack: 0.62},
  mine: {low: 0.22, body: 380, loud: 1.15, crack: 0.3},
  fort: {low: 0.18, body: 520, loud: 1.7, crack: 0.3}
}

export function soundEffects(button) {
  let audio, noise, record, steps, out, hall, on = true
  try { on = localStorage.getItem('fight-sound') !== 'off' } catch {}
  const mark = () => button.querySelector('use').setAttribute('href', on ? '#volume' : '#silent')

  // Gives null when a file is missing: then the sound is synthesised.
  const load = file => fetch(file).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => audio.decodeAudioData(b)).catch(() => null)
  const loops = {}
  // The recording of a place, or undefined while it is on its way.
  function loop(name) {
    if (!(name in loops)) {
      loops[name] = undefined
      load('air-' + name + '.mp3').then(b => { loops[name] = b })
    }
    return loops[name]
  }

  // Browsers let a page sound only after a click, so this is called from one.
  function wake() {
    if (!on) return
    if (!audio) {
      if (!globalThis.AudioContext) return
      audio = new AudioContext()
      out = audio.createDynamicsCompressor()
      out.connect(audio.destination)
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate)
      const samples = noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      // Far sounds come back from the houses and the forest: noise that dies away in two seconds.
      hall = audio.createConvolver()
      const tail = audio.createBuffer(2, audio.sampleRate * 2, audio.sampleRate)
      for (let c = 0; c < 2; c++) {
        const wave = tail.getChannelData(c)
        for (let i = 0, last = 0; i < wave.length; i++) {
          const t = i / audio.sampleRate
          last += (Math.random() * 2 - 1 - last) * (0.09 + 0.4 * Math.exp(-t * 5))
          wave[i] = t < 0.05 ? 0 : last * Math.exp(-t * 2.6)
        }
      }
      hall.buffer = tail
      hall.connect(out)
      load('fight.mp3').then(b => { record = b })
      load('steps.mp3').then(b => { steps = b })
    }
    audio.resume()
  }
  button.onclick = () => {
    on = !on
    try { localStorage.setItem('fight-sound', on ? 'on' : 'off') } catch {}
    if (on) wake()
    else {
      motors(null, [])
      nature(null)
      // Let the motors fade out first, or their tail is heard when the sound comes back.
      setTimeout(() => { if (!on) audio?.suspend() }, 300)
    }
    mark()
  }
  mark()

  // Distance makes a sound quieter, duller and later. The side comes from the camera.
  function play(camera, point, {buffer = record, from = 0, long, rate = 1, loud, tone = 18000, wait = 0, fade = 0, carry = 0.13, echo = 0, ring = 0, trim = 0}) {
    if (!on || !audio || !buffer) return
    const at = camera.position, away = at.distanceTo(point)
    const volume = loud / (1 + away * carry)
    if (volume < 0.004) return
    const m = camera.matrixWorld.elements
    const side = away < 0.6 ? 0 : ((point.x - at.x) * m[0] + (point.y - at.y) * m[1] + (point.z - at.z) * m[2]) / away
    const start = audio.currentTime + wait + away / 340
    const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain(), pan = audio.createStereoPanner()
    source.buffer = buffer
    source.playbackRate.value = rate
    if (ring) {
      filter.type = 'bandpass'
      filter.Q.value = ring
    }
    filter.frequency.value = ring ? tone : Math.max(320, tone / (1 + away * 0.035))
    pan.pan.value = side * 0.75
    gain.gain.setValueAtTime(volume, start)
    if (fade) gain.gain.exponentialRampToValueAtTime(0.0001, start + fade)
    // A part cut out of a recording ends without a click.
    if (trim) {
      gain.gain.setValueAtTime(volume, start + long / rate - trim)
      gain.gain.linearRampToValueAtTime(0, start + long / rate)
    }
    source.connect(filter).connect(gain).connect(pan).connect(out)
    if (echo) {
      const send = audio.createGain()
      send.gain.value = echo * Math.min(1, 0.12 + away * 0.016)
      pan.connect(send).connect(hall)
    }
    source.start(start, from, long)
    return {source, gain}
  }
  // Whether something solid stands between the ears and a sound near the ground.
  function behind(camera, point, nav) {
    return !!nav && camera.position.distanceTo(point) > 2.5 && nav.blocked(camera.position, point.clone().setY(point.y + 0.9))
  }
  // Reloads that still sound, by soldier: a broken off reload falls silent.
  const busy = new Map()

  // Every drone in the air has a voice: two motors slightly out of tune and the hiss of the blades.
  const voices = new Map()
  function voice(pitch) {
    const filter = audio.createBiquadFilter(), gain = audio.createGain(), pan = audio.createStereoPanner(), sources = []
    gain.gain.value = 0
    filter.connect(gain).connect(pan).connect(out)
    const add = (source, level, through) => {
      const part = audio.createGain()
      part.gain.value = level
      if (through) source.connect(through).connect(part)
      else source.connect(part)
      part.connect(filter)
      source.start()
      sources.push(source)
      return source
    }
    const tones = [[1, 0.3], [1.017, 0.3], [2.03, 0.13]].map(([ratio, level]) => {
      const tone = audio.createOscillator()
      tone.type = 'sawtooth'
      tone.frequency.value = pitch * ratio
      return {pitch: add(tone, level).frequency, ratio}
    })
    const hiss = audio.createBufferSource(), band = audio.createBiquadFilter()
    hiss.buffer = noise
    hiss.loop = true
    band.type = 'bandpass'
    band.Q.value = 1.4
    band.frequency.value = pitch * 9
    add(hiss, 0.5, band)
    return {filter, gain, pan, tones, band, sources, checkAt: 0}
  }
  function silence(id, seconds = 0.12) {
    const v = voices.get(id)
    if (!v) return
    voices.delete(id)
    const t = audio.currentTime
    v.gain.gain.cancelScheduledValues(t)
    v.gain.gain.setTargetAtTime(0, t, seconds / 3)
    for (const source of v.sources) source.stop(t + seconds * 2)
    v.sources[0].onended = () => v.pan.disconnect()
  }
  // No frames are drawn in a hidden tab, so nothing else would stop the motors there.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { motors(null, []); nature(null) } })

  // drones: {id, pos, velocity, own}. Called every frame, an empty list stops them all.
  function motors(camera, drones, nav) {
    if (!audio) return
    const near = on ? drones.map(d => ({...d, away: camera.position.distanceTo(d.pos)})).filter(d => d.away < 75)
      .sort((a, b) => a.away - b.away).slice(0, 4) : []
    for (const id of voices.keys()) if (!near.some(d => d.id === id)) silence(id)
    const t = audio.currentTime, m = camera?.matrixWorld.elements
    for (const {id, pos, velocity, own, foe, away} of near) {
      if (!voices.has(id)) voices.set(id, voice(190))
      const v = voices.get(id), at = camera.position
      if (t >= v.checkAt) {
        v.checkAt = t + 0.25
        v.muffled = away > 1 && !!nav?.blocked(at, pos)
      }
      const toward = away < 1 ? 0 : -((pos.x - at.x) * velocity.x + (pos.y - at.y) * velocity.y + (pos.z - at.z) * velocity.z) / away
      const pitch = (190 + 7 * velocity.length() + 9 * Math.max(-6, velocity.y)) * 340 / (340 - toward)
      for (const {pitch: p, ratio} of v.tones) p.setTargetAtTime(pitch * ratio, t, 0.07)
      v.band.frequency.setTargetAtTime(pitch * 9, t, 0.07)
      v.filter.frequency.setTargetAtTime(v.muffled ? 700 : Math.max(900, 6500 / (1 + away * 0.05)), t, 0.1)
      v.gain.gain.setTargetAtTime((away < 1 ? 0.1 : 0.34 / (1 + away * 0.1)) * (own ? 0.8 : foe ? 1.15 : 0.6), t, 0.09)
      v.pan.pan.setTargetAtTime(away < 1 ? 0 : 0.75 * ((pos.x - at.x) * m[0] + (pos.y - at.y) * m[1] + (pos.z - at.z) * m[2]) / away, t, 0.05)
    }
  }

  // The air of the place: wind in the trees, waves around the island, birds by day, crickets by night.
  // The birds keep quiet for a while after shots. Without the recordings all of it is synthesised.
  let air = null, hush = 0
  function nature(period, sea) {
    if (!audio || !on) period = null
    if (!period) {
      if (!air) return
      const {all, sources} = air, t = audio.currentTime
      air = null
      all.gain.cancelScheduledValues(t)
      all.gain.setTargetAtTime(0, t, 0.08)
      for (const source of sources) source.stop(t + 0.5)
      sources[0].onended = () => all.disconnect()
      return
    }
    const t = audio.currentTime, names = ['wind', ...(sea ? ['surf'] : []), period === 'night' ? 'crickets' : 'birds']
    if (!air) {
      const found = names.map(loop)
      if (found.includes(undefined)) return
      if (found.every(Boolean)) {
        const all = audio.createGain(), sources = [], parts = {}
        all.gain.value = 0
        all.gain.setTargetAtTime(1, t, 1.2)
        all.connect(out)
        for (const [i, name] of names.entries()) {
          const source = audio.createBufferSource(), [end, loud] = places[name]
          parts[name] = audio.createGain()
          parts[name].gain.value = loud
          source.buffer = found[i]
          source.loop = true
          source.loopStart = 0.1
          source.loopEnd = end
          source.connect(parts[name]).connect(all)
          source.start(t, 0.1 + Math.random() * (end - 0.2))
          sources.push(source)
        }
        air = {all, sources, birds: parts.birds, quiet: false}
        return
      }
      const all = audio.createGain(), sources = []
      all.gain.value = 0
      all.gain.setTargetAtTime(1, t, 1.2)
      all.connect(out)
      const long = audio.createBuffer(1, audio.sampleRate * 7, audio.sampleRate), wave = long.getChannelData(0)
      for (let i = 0; i < wave.length; i++) wave[i] = Math.random() * 2 - 1
      const layer = (tone, level, swing, slow) => {
        const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain()
        const tide = audio.createOscillator(), depth = audio.createGain()
        source.buffer = long
        source.loop = true
        filter.frequency.value = tone
        gain.gain.value = level
        tide.frequency.value = slow
        depth.gain.value = level * swing
        tide.connect(depth).connect(gain.gain)
        source.connect(filter).connect(gain).connect(all)
        source.start(t, Math.random() * 6)
        tide.start()
        sources.push(source, tide)
      }
      layer(330, 0.022, 0.5, 0.061)
      layer(1900, 0.003, 0.7, 0.043)
      if (sea) layer(700, 0.014, 0.75, 0.13)
      air = {all, sources, next: t + 2}
    }
    if (!air.next) {
      const quiet = t < hush
      if (air.birds && quiet !== air.quiet) air.birds.gain.setTargetAtTime(quiet ? 0 : places.birds[1], t, quiet ? 0.25 : 2)
      air.quiet = quiet
      return
    }
    if (t < air.next) return
    const night = period === 'night'
    air.next = t + (night ? 0.7 + Math.random() * 0.9 : 2.5 + Math.random() * 6)
    if (!night && t < hush) return
    const pan = audio.createStereoPanner(), base = night ? 4300 : 2600 + Math.random() * 1900, count = night ? 3 : 2 + Math.floor(Math.random() * 5)
    pan.pan.value = Math.random() * 1.6 - 0.8
    pan.connect(air.all)
    const level = (night ? 0.004 : 0.009) * (0.4 + Math.random() * 0.6), long = night ? 0.028 : 0.06 + Math.random() * 0.05, bend = 0.8 + Math.random() * 0.5
    let voice
    for (let i = 0; i < count; i++) {
      const at = t + 0.02 + i * long * (night ? 1.7 : 1.9), gain = audio.createGain()
      voice = audio.createOscillator()
      voice.frequency.setValueAtTime(base, at)
      if (!night) voice.frequency.exponentialRampToValueAtTime(base * bend, at + long)
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(level, at + long * 0.3)
      gain.gain.linearRampToValueAtTime(0, at + long)
      voice.connect(gain).connect(pan)
      voice.start(at)
      voice.stop(at + long)
    }
    voice.onended = () => pan.disconnect()
  }

  // Steps of the others are a warning, not a background: only the two nearest enemies and the nearest friend
  // are heard, and nobody from beyond `reach` metres. Gives how much of the step is left.
  const walkers = new Map()
  function tread(who, foe, away, reach) {
    const t = audio.currentTime
    let nearer = 0
    walkers.set(who, {foe, away, t})
    for (const [other, w] of walkers) {
      if (t - w.t > 0.8) walkers.delete(other)
      else if (other !== who && w.foe === foe && w.away < away) nearer++
    }
    return away < reach && nearer < (foe ? 2 : 1) ? 1 - (away / reach) ** 2 : 0
  }

  let last = -1, lastStep = -1
  return {
    wake,
    motors,
    nature,
    // An enemy is louder than a friend and duller behind a wall.
    step(camera, point, run, own, ground, soft, foe, nav, who) {
      if (!on || !audio) return
      // The camera stands four metres behind the player. An enemy is heard as far as his arc is shown on the screen.
      const reach = 4 + (soft || !foe ? 8 : run ? 25 : 17)
      const near = own ? 0.42 : (foe ? 1.2 : 0.45) * tread(who, foe, camera.position.distanceTo(point), reach)
      if (!near) return
      const muffled = !own && behind(camera, point, nav)
      if (steps) {
        const kind = Math.max(0, grounds.indexOf(ground))
        let i = Math.floor(Math.random() * 5)
        if (i === lastStep) i = (i + 1) % 5
        lastStep = i
        // The last step on wood begins late in the file.
        const late = kind === 2 && i === 4 ? 0.115 : 0
        play(camera, point, {buffer: steps, from: (kind * 5 + i) * 0.45 + late, long: 0.36 - late, rate: (run ? 1.08 : 0.97) * (0.95 + Math.random() * 0.1),
          loud: (soft ? 0.16 : run ? 0.65 : 0.36) * near * (muffled ? 0.7 : 1), tone: muffled ? 800 : 18000})
        return
      }
      const {tone, rate, long, loud, ring, scuff} = boots[ground] ?? boots.grass
      const k = (soft ? 0.1 : run ? 0.42 : 0.24) * near * loud, vary = 0.88 + Math.random() * 0.24
      play(camera, point, {buffer: noise, from: Math.random() * 0.8, long, rate: rate * vary, loud: k, tone: tone * vary, fade: long * 0.95, ring})
      // the sole rolls off a moment after the heel
      if (scuff) play(camera, point, {buffer: noise, from: Math.random() * 0.8, long: 0.1, rate: 1.1 * vary, loud: k * scuff, tone: 3200, fade: 0.09, wait: run ? 0.05 : 0.09})
    },
    medal(camera) {
      for (const [tone, wait] of [[1450, 0], [2250, 0.065]]) {
        play(camera, camera.position, {buffer: noise, long: 0.18, loud: 0.55, ring: 22, tone, wait, fade: 0.16})
      }
    },
    tear(camera, point) {
      for (let i = 0; i < 7; i++) play(camera, point, {buffer: noise, from: Math.random() * 0.8, long: 0.12, rate: 0.9 + Math.random(),
        loud: 0.5 - i * 0.05, tone: 2600, fade: 0.1, wait: i * 0.055 + Math.random() * 0.03})
      play(camera, point, {buffer: noise, long: 0.6, rate: 0.5, loud: 0.35, tone: 900, fade: 0.55, wait: 0.3})
    },
    shot(camera, point, weapon, nav, own) {
      if (audio) hush = audio.currentTime + 7
      let i = Math.floor(Math.random() * 5)
      if (i === last) i = (i + 1) % 5
      last = i
      const pistol = weapon === 'pistol', muffled = !own && nav?.blocked(camera.position, point)
      const away = camera.position.distanceTo(point)
      play(camera, point, {from: i, long: pistol ? 0.4 : 0.8, rate: (pistol ? 1.38 : 1) * (0.96 + Math.random() * 0.08),
        loud: (pistol ? 0.5 : 0.75) * (own ? 0.8 : 1), tone: muffled ? 1100 : 18000, fade: pistol ? 0.3 : 0, carry: pistol ? 0.13 : 0.1, echo: pistol ? 0.5 : 0.8})
      // From afar only the low thump of a rifle arrives.
      if (!pistol && away > 30) play(camera, point, {buffer: noise, from: Math.random() * 0.5, long: 0.3, rate: 0.3, loud: 0.5 * Math.min(1, (away - 30) / 40),
        tone: 900, fade: 0.26, carry: 0.05, echo: 0.6})
    },
    reload(camera, actor, seconds, empty) {
      const {pos, weapon} = actor, parts = []
      if (weapon === 'pistol') {
        const {at, long} = reloads.pistol
        parts.push(play(camera, pos, {from: at, long, rate: long / (seconds * 0.94), loud: 0.55}))
      } else for (const {from, long, click, ...at} of Object.values(rifleParts)) {
        const share = empty ? at.empty : at.full
        if (share) parts.push(play(camera, pos, {from, long, loud: 0.55, wait: Math.max(0, share * seconds - click), trim: 0.02}))
      }
      busy.set(actor, parts.filter(Boolean))
    },
    // Called every frame: whoever drops the reload stops its sound too.
    hands(units) {
      for (const u of units) {
        if (!busy.has(u) || u.reloadAt && u.hp) continue
        const t = audio?.currentTime
        for (const {source, gain} of busy.get(u)) {
          gain.gain.cancelScheduledValues(t)
          gain.gain.setTargetAtTime(0, t, 0.015)
          source.stop(t + 0.08)
        }
        busy.delete(u)
      }
    },
    // `own`: the player's round. He hears that it struck a man at any distance.
    impact(camera, point, surface, wait, own) {
      const hard = surface === 'metal', wet = surface === 'hit' || surface === 'water'
      play(camera, point, {buffer: noise, from: Math.random() * 0.8, long: 0.2, rate: hard ? 1.5 : 0.7, loud: hard ? 0.3 : own && surface === 'hit' ? 0.5 : 0.2,
        tone: hard ? 6500 : wet ? 700 : 1700, wait, fade: hard ? 0.09 : 0.13, carry: own && surface === 'hit' ? 0.02 : 0.13})
    },
    // A short ring of the helmet, only for the player's own shots.
    helmet(camera, point, wait) {
      play(camera, point, {buffer: noise, from: Math.random() * 0.8, long: 0.16, rate: 1, loud: 2, tone: 2300, ring: 9, wait, fade: 0.15, carry: 0.03})
    },
    // A grenade cracks, a mine thuds under the soil, a drone booms, a stronghold roars.
    blast(camera, point, kind = 'fpv', wait = 0, nav) {
      const {low, body, loud, crack} = booms[kind] ?? booms.fpv, dull = behind(camera, point, nav) ? 0.4 : 1
      play(camera, point, {buffer: noise, long: 1, rate: low, loud: 1.6 * loud, tone: body * (dull < 1 ? 0.7 : 1), fade: 0.48 / low, carry: 0.07, echo: 1, wait})
      play(camera, point, {from: Math.floor(Math.random() * 5), long: 0.8, rate: crack, loud: 1.1 * loud * (dull < 1 ? 0.6 : 1), tone: 2600 * crack / 0.42 * dull, carry: 0.09, echo: 0.7, wait})
      if (kind === 'mine') play(camera, point, {buffer: noise, long: 0.9, rate: 0.8, loud: 0.22, tone: 1500, fade: 0.8, wait: wait + 0.75})
    },
    // The rest is made of the same recordings and of noise.
    cue(camera, name, wait = 0) {
      for (const [tone, at] of cues[name]) play(camera, camera.position, {buffer: noise, from: Math.random() * 0.7, long: 0.24, loud: name === 'battery' ? 0.5 : 0.9, ring: 22, tone, wait: wait + at, fade: 0.22})
    },
    // A round past the head: a snap, then the air behind it.
    whizz(camera, point, wait, near) {
      play(camera, point, {buffer: noise, from: Math.random() * 0.8, long: 0.05, rate: 1.4, loud: 0.5 * near, tone: 5200, wait, fade: 0.045})
      play(camera, point, {buffer: noise, from: Math.random() * 0.7, long: 0.2, loud: 0.9 * near, ring: 3, tone: 1900, wait: wait + 0.012, fade: 0.18})
    },
    // The player is hit: a dull blow on the body, a click of the plate on the armour.
    hurt(camera, armor) {
      play(camera, camera.position, {buffer: noise, from: Math.random() * 0.8, long: 0.1, rate: 0.5, loud: 0.8, tone: 520, fade: 0.17})
      if (armor) play(camera, camera.position, {buffer: noise, from: Math.random() * 0.8, long: 0.1, loud: 0.7, ring: 8, tone: 1500, fade: 0.09})
    },
    fall(camera, point, ground, own) {
      const kind = Math.max(0, grounds.indexOf(ground)), carry = own ? 0.03 : 0.13
      play(camera, point, {buffer: noise, from: Math.random() * 0.5, long: 0.14, rate: 0.45, loud: 0.3, tone: 480, wait: 0.42, fade: 0.28, carry})
      if (steps) play(camera, point, {buffer: steps, from: (kind * 5 + 2) * 0.45, long: 0.36, rate: 0.72, loud: 0.2, wait: 0.45, carry})
    },
    toss(camera, point) {
      play(camera, point, {from: 7.05, long: 0.05, loud: 0.5, trim: 0.01})
      play(camera, point, {buffer: noise, from: Math.random() * 0.7, long: 0.2, loud: 0.3, ring: 1.5, tone: 1100, wait: 0.34, fade: 0.18})
    },
    bounce(camera, point, hard) {
      if (steps) play(camera, point, {buffer: steps, from: (15 + Math.floor(Math.random() * 5)) * 0.45, long: 0.3, rate: 1.7, loud: 0.2 + 0.4 * hard, carry: 0.08})
    },
    mine(camera, point, armed) {
      play(camera, point, {from: 5.12, long: 0.28, rate: 0.9, loud: 0.6, trim: 0.02})
      if (armed) play(camera, point, {buffer: noise, long: 0.12, loud: 0.5, ring: 22, tone: 2000, wait: armed, fade: 0.1})
    },
    // Another weapon in the hands, the case of the drone.
    swap(camera, point) {
      play(camera, point, {buffer: noise, from: Math.random() * 0.7, long: 0.16, loud: 0.12, ring: 1.2, tone: 1500, fade: 0.15})
      play(camera, point, {from: 5.12, long: 0.28, rate: 1.1, loud: 0.5, wait: 0.2, trim: 0.02})
    },
    land(camera, point, ground) {
      if (!steps) return
      const kind = Math.max(0, grounds.indexOf(ground))
      for (const [i, wait] of [[0, 0], [2, 0.035]]) play(camera, point, {buffer: steps, from: (kind * 5 + i) * 0.45, long: 0.36, rate: 0.84, loud: 0.24, wait})
    },
    slide(camera, point) {
      play(camera, point, {buffer: noise, from: 0, long: 0.6, rate: 0.8, loud: 0.2, ring: 0.8, tone: 1300, fade: 0.7})
    },
    climb(camera, point) {
      play(camera, point, {buffer: noise, from: Math.random() * 0.6, long: 0.25, loud: 0.12, ring: 1.2, tone: 900, fade: 0.24})
      if (steps) play(camera, point, {buffer: steps, from: 12 * 0.45, long: 0.36, rate: 0.9, loud: 0.18, wait: 0.12})
    }
  }
}

// The song of the main menu. Browsers allow sound only after the first click or
// key, so it waits for one. It fades out when the fight starts.
export function menuMusic(button) {
  const song = new Audio('menu.mp3'), loud = 0.4
  let on = true, menu = true, fade = 0
  try { on = localStorage.getItem('menu-music') !== 'off' } catch {}
  song.loop = true
  song.volume = loud
  song.onerror = () => { button.hidden = true }
  const mark = () => {
    button.setAttribute('aria-pressed', on)
    button.querySelector('use').setAttribute('href', on ? '#volume' : '#silent')
  }
  function play() {
    menu = true
    clearInterval(fade)
    song.volume = loud
    if (on) song.play()?.catch?.(() => {})
  }
  function stop() {
    menu = false
    clearInterval(fade)
    fade = setInterval(() => {
      song.volume = Math.max(0, song.volume - loud / 20)
      if (song.volume > 0) return
      song.pause()
      clearInterval(fade)
    }, 50)
  }
  button.onclick = () => {
    on = !on
    try { localStorage.setItem('menu-music', on ? 'on' : 'off') } catch {}
    mark()
    if (on) play()
    else song.pause()
  }
  const first = event => {
    if (menu && song.paused && !button.contains(event.target)) play()
  }
  addEventListener('pointerdown', first)
  addEventListener('keydown', first)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) song.pause()
    else if (menu) play()
  })
  mark()
  play()
  return {play, stop}
}
