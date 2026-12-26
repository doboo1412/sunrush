import { assetUrl } from './assets.js'
// Sample provenance and the offline mixes are documented in public/audio/credits.md.
const clips = ['go', 'swish', 'jump', 'ring', 'finish', 'step', 'land', 'hit', 'surf', 'wind']

export function createAudio() {
  let context, master, loading, muted = false
  let stride = 0, foot = 1, lastRing = -1, streak = 0
  const pending = {}, samples = {}, loops = {}

  // Fetch early so the first keypress can trigger its sound without network delay.
  for (const name of clips) {
    pending[name] = fetch(assetUrl(`audio/${name}.mp3`))
      .then(response => response.ok ? response.arrayBuffer() : null)
      .catch(() => null)
  }

  function unlock() {
    if (muted || !window.AudioContext) return
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' })
      master = context.createGain()
      master.gain.value = document.hidden ? 0 : .84
      document.addEventListener('visibilitychange', applyVolume)
      const compressor = context.createDynamicsCompressor()
      compressor.threshold.value = -12
      compressor.knee.value = 6
      compressor.ratio.value = 5
      compressor.attack.value = .004
      compressor.release.value = .18
      master.connect(compressor).connect(context.destination)
      loading = Promise.all(clips.map(async name => {
        const data = await pending[name]
        if (!data) return
        try {
          samples[name] = await context.decodeAudioData(data)
          if (name === 'wind' || name === 'surf') {
            loops[name] = startLoop(name)
          }
        } catch {
          // If one clip is unsupported, the other sounds can still play.
        }
      }))
    }
    if (context.state !== 'running') context.resume().catch(() => {})
    return loading
  }

  function applyVolume() {
    if (master) master.gain.setTargetAtTime(muted || document.hidden ? 0 : .84, context.currentTime, .012)
  }

  function setMuted(value) {
    muted = value
    applyVolume()
  }

  function startLoop(name) {
    const source = context.createBufferSource()
    source.buffer = samples[name]
    source.loop = true
    const volume = context.createGain()
    volume.gain.value = 0
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 8000
    filter.Q.value = -.5
    source.connect(filter).connect(volume).connect(master)
    source.start()
    return { speed: source.playbackRate, gain: volume.gain, cutoff: filter.frequency }
  }

  function shot(name, level, rate = 1, delay = 0, pan = 0) {
    if (!samples[name] || muted) return
    const source = context.createBufferSource()
    source.buffer = samples[name]
    source.playbackRate.value = rate
    const volume = context.createGain()
    volume.gain.value = level
    source.connect(volume)
    if (pan) {
      const panner = context.createStereoPanner()
      panner.pan.value = pan
      volume.connect(panner).connect(master)
    } else volume.connect(master)
    source.start(context.currentTime + delay)
  }

  function play(name) {
    if (muted || document.hidden || !context) return
    // A start or menu click may coincide with the gesture that unlocked audio.
    if (!samples.go && (name === 'start' || name === 'select')) {
      loading.then(() => shot('go', name === 'start' ? .42 : .2, 1.12))
      return
    }
    switch (name) {
      case 'select': shot('ring', .36, .83); break
      case 'start':
        lastRing = -1
        shot('go', .48)
        shot('swish', .43, .88, .08)
        break
      case 'jump': shot('jump', .48, .98 + Math.random() * .06); break
      case 'land': shot('land', .65, .93 + Math.random() * .1); break
      case 'dash': shot('swish', .7, 1.34); break
      case 'pad':
        shot('swish', .61, 1.16)
        shot('jump', .22, 1.37, .04)
        break
      case 'spring':
        shot('land', .45, 1.26)
        shot('jump', .56, .78)
        break
      case 'boost':
        shot('swish', .78, .74)
        shot('swish', .4, 1.24, .056)
        break
      case 'ring': {
        const now = context.currentTime
        if (now - lastRing < .032) break
        streak = now - lastRing < .45 ? Math.min(streak + 1, 7) : 0
        lastRing = now
        shot('ring', .53, .94 + streak * .042, 0, streak % 2 ? .18 : -.18)
        break
      }
      case 'hit': shot('hit', .7); break
      case 'checkpoint': shot('go', .4, 1.27); break
      case 'finish':
        shot('swish', .4, .75)
        shot('finish', .52, 1, .07)
        break
    }
  }

  function update({ speed = 0, boost, grounded, state }, dt) {
    if (!context || context.state !== 'running') return
    const active = state === 'race'
    const paused = state === 'pause'
    const velocity = active ? Math.min(1, Math.max(0, speed / 70)) : 0
    const now = context.currentTime
    const { surf, wind } = loops
    if (surf) {
      surf.gain.setTargetAtTime(paused ? 0 : .49 - velocity * .31, now, .12)
      surf.cutoff.setTargetAtTime(8200 - velocity * 4000, now, .16)
    }
    if (wind) {
      const rush = active && boost ? .12 : 0
      wind.speed.setTargetAtTime(.61 + .74 * velocity + rush, now, .13)
      wind.gain.setTargetAtTime(velocity * (.32 + rush + (grounded ? 0 : .08)), now, .07)
      wind.cutoff.setTargetAtTime(1050 + velocity * 6300, now, .09)
    }
    if (!active || !grounded || speed < 1) return
    // Match the fox rig's half-strides. Alternating pitch and stereo position
    // prevent the shoe taps from turning into one buzzing tone at top speed.
    stride += dt * (11 + 15 * Math.min(1, speed / 50))
    if (stride >= Math.PI) {
      stride %= Math.PI
      foot *= -1
      shot('step', .26 - velocity * .14, .94 + velocity * .45 + foot * .055, 0, foot * .11)
    }
  }

  return { unlock, setMuted, play, update }
}
