/** Board sounds, synthesised with the Web Audio API (no audio files), like the poker table's. */
let ctx: AudioContext | null = null;
let on = true;
export const setSoundOn = (v: boolean) => { on = v; };
function audio(): AudioContext | null {
  if (!on) return null;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
/** A wooden knock: a very short burst of noise ringing through two resonances. */
function knock(delay: number, freq: number, volume: number) {
  const c = audio(); if (!c) return;
  const at = c.currentTime + delay, src = c.createBufferSource(), buffer = c.createBuffer(1, c.sampleRate * 0.09, c.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.004));
  src.buffer = buffer;
  for (const [f, q, g] of [[freq, 7, 1], [freq * 2.7, 9, 0.45]] as const) {
    const band = c.createBiquadFilter(), gain = c.createGain();
    band.type = "bandpass"; band.frequency.value = f; band.Q.value = q; gain.gain.value = volume * g * 4;
    src.connect(band).connect(gain).connect(c.destination);
  }
  src.start(at);
}
function chime(delay: number, freq: number, length: number, volume = 0.09) {
  const c = audio(); if (!c) return;
  const at = c.currentTime + delay, osc = c.createOscillator(), gain = c.createGain();
  osc.type = "triangle"; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at); gain.gain.exponentialRampToValueAtTime(volume, at + 0.012); gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(c.destination); osc.start(at); osc.stop(at + length + 0.02);
}
export const sounds = {
  move: () => knock(0, 330, 0.8),
  capture: () => { knock(0, 520, 0.9); knock(0.055, 300, 0.9); },
  clock: () => { knock(0, 900, 0.7); knock(0.03, 420, 0.6); },
  castle: () => { knock(0, 330, 0.7); knock(0.12, 290, 0.8); },
  check: () => { knock(0, 330, 0.8); chime(0.03, 740, 0.22, 0.06); },
  start: () => { chime(0, 392, 0.3); chime(0.12, 587, 0.45); },
  low: () => chime(0, 880, 0.12, 0.06),
  win: () => [523, 659, 784, 1047].forEach((f, i) => chime(i * 0.11, f, 0.5)),
  lose: () => [392, 330, 262].forEach((f, i) => chime(i * 0.16, f, 0.5)),
  draw: () => [440, 440].forEach((f, i) => chime(i * 0.18, f, 0.35)),
};
