// Sounds of the fight. fight.mp3 holds five rifle shots, one a second, then two reloads.
const reloads = {rifle: {at: 5, long: 1.56}, pistol: {at: 7, long: 1.58}}

export function soundEffects(button) {
  let audio, noise, record, out, on = true
  try { on = localStorage.getItem('fight-sound') !== 'off' } catch {}
  const mark = () => button.querySelector('use').setAttribute('href', on ? '#volume' : '#silent')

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
      fetch('fight.mp3').then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b)).then(b => { record = b }).catch(() => {})
    }
    audio.resume()
  }
  button.onclick = () => {
    on = !on
    try { localStorage.setItem('fight-sound', on ? 'on' : 'off') } catch {}
    if (on) wake()
    else audio?.suspend()
    mark()
  }
  mark()

  // Distance makes a sound quieter, duller and later. The side comes from the camera.
  function play(camera, point, {buffer = record, from = 0, long, rate = 1, loud, tone = 18000, wait = 0, fade = 0}) {
    if (!on || !audio || !buffer) return
    const at = camera.position, away = at.distanceTo(point)
    const volume = loud / (1 + away * 0.13)
    if (volume < 0.004) return
    const m = camera.matrixWorld.elements
    const side = away < 0.6 ? 0 : ((point.x - at.x) * m[0] + (point.y - at.y) * m[1] + (point.z - at.z) * m[2]) / away
    const start = audio.currentTime + wait + away / 340
    const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain(), pan = audio.createStereoPanner()
    source.buffer = buffer
    source.playbackRate.value = rate
    filter.frequency.value = Math.max(320, tone / (1 + away * 0.035))
    pan.pan.value = side * 0.75
    gain.gain.setValueAtTime(volume, start)
    if (fade) gain.gain.exponentialRampToValueAtTime(0.0001, start + fade)
    source.connect(filter).connect(gain).connect(pan).connect(out)
    source.start(start, from, long)
  }

  let last = -1
  return {
    wake,
    shot(camera, point, weapon, nav, own) {
      let i = Math.floor(Math.random() * 5)
      if (i === last) i = (i + 1) % 5
      last = i
      const pistol = weapon === 'pistol', muffled = !own && nav?.blocked(camera.position, point)
      play(camera, point, {from: i, long: pistol ? 0.4 : 0.8, rate: (pistol ? 1.38 : 1) * (0.96 + Math.random() * 0.08),
        loud: (pistol ? 0.5 : 0.75) * (own ? 0.8 : 1), tone: muffled ? 1100 : 18000, fade: pistol ? 0.3 : 0})
    },
    reload(camera, point, weapon, seconds) {
      const {at, long} = reloads[weapon] ?? reloads.rifle
      play(camera, point, {from: at, long, rate: long / (seconds * 0.94), loud: 0.55})
    },
    impact(camera, point, surface, wait) {
      const hard = surface === 'metal', wet = surface === 'hit' || surface === 'water'
      play(camera, point, {buffer: noise, from: Math.random() * 0.8, long: 0.2, rate: hard ? 1.5 : 0.7, loud: hard ? 0.3 : 0.2,
        tone: hard ? 6500 : wet ? 700 : 1700, wait, fade: hard ? 0.09 : 0.13})
    },
    blast(camera, point) {
      play(camera, point, {buffer: noise, long: 1, rate: 0.32, loud: 1.6, tone: 620, fade: 1.5})
      play(camera, point, {from: 4, long: 0.8, rate: 0.42, loud: 1.1, tone: 2600})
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
