import {distance} from './rules.js'

export function soundEffects(button) {
  let audio, noise, enabled = false
  button.onclick = () => {
    if (!audio) {
      audio = new AudioContext()
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate)
      const samples = noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    }
    enabled = !enabled
    if (enabled) audio.resume()
    button.querySelector('use').setAttribute('href', enabled ? '#volume' : '#silent')
  }
  return (origin, point, blast = false) => {
    if (!enabled) return
    const gain = audio.createGain()
    const filter = audio.createBiquadFilter()
    filter.frequency.value = blast ? 430 : 1850
    const volume = (blast ? 1 : 0.55) / (1 + distance(origin, point) * 0.22)
    const start = audio.currentTime
    gain.gain.setValueAtTime(volume, start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + (blast ? 1.24 : 0.32))
    const source = audio.createBufferSource()
    source.buffer = noise
    source.playbackRate.value = blast ? 0.32 : 0.84
    source.connect(filter).connect(gain).connect(audio.destination)
    source.start()
    source.stop(start + 1.25)
  }
}
