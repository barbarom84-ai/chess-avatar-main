export type SoundPackId = "classic" | "constellation" | "encre-jade" | "abysse" | "horlogerie" | "chats";

function resolvePack(pack?: SoundPackId): SoundPackId {
  if (
    pack === "constellation" ||
    pack === "encre-jade" ||
    pack === "abysse" ||
    pack === "horlogerie" ||
    pack === "chats"
  ) {
    return pack;
  }
  return "classic";
}

function openAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    return new Ctx();
  } catch {
    return null;
  }
}

function closeLater(ctx: AudioContext, endSec: number) {
  window.setTimeout(() => void ctx.close(), Math.ceil(endSec * 1000) + 80);
}

function playTone(
  ctx: AudioContext,
  t0: number,
  tone: {
    type: OscillatorType;
    freq: number;
    at: number;
    duration: number;
    volume: number;
    to?: number;
    decay?: boolean;
  }
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = tone.type;
  osc.connect(gain);
  gain.connect(ctx.destination);
  const start = t0 + tone.at;
  const end = start + tone.duration;
  osc.frequency.setValueAtTime(tone.freq, start);
  if (tone.to != null && tone.to !== tone.freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), end);
  }
  if (tone.decay) {
    gain.gain.setValueAtTime(tone.volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
  } else {
    gain.gain.value = tone.volume;
  }
  osc.start(start);
  osc.stop(end + 0.02);
}

function playClick(
  ctx: AudioContext,
  t0: number,
  click: { at: number; duration: number; volume: number; freq: number; q: number }
) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * click.duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = 1 - i / length;
    data[i] = (Math.random() * 2 - 1) * env * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = click.freq;
  filter.Q.value = click.q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(click.volume, t0 + click.at);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + click.at + click.duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(t0 + click.at);
}

function playSequence(
  tones: {
    type: OscillatorType;
    freq: number;
    at: number;
    duration: number;
    volume: number;
    to?: number;
    decay?: boolean;
  }[],
  clicks: { at: number; duration: number; volume: number; freq: number; q: number }[] = []
) {
  const ctx = openAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  let end = 0.08;
  for (const tone of tones) {
    playTone(ctx, t0, tone);
    end = Math.max(end, tone.at + tone.duration);
  }
  for (const click of clicks) {
    playClick(ctx, t0, click);
    end = Math.max(end, click.at + click.duration);
  }
  closeLater(ctx, end);
}

/** Court signal audio pour un coup (Web Audio, pas de fichier). */
export function playChessMoveSound(pack?: SoundPackId): void {
  switch (resolvePack(pack)) {
    case "constellation":
      playSequence([
        { type: "triangle", freq: 920, to: 440, at: 0, duration: 0.055, volume: 0.04, decay: true },
        { type: "square", freq: 1480, to: 740, at: 0, duration: 0.04, volume: 0.012, decay: true },
      ]);
      return;
    case "encre-jade":
      playSequence([], [{ at: 0, duration: 0.03, volume: 0.16, freq: 880, q: 0.7 }]);
      return;
    case "abysse":
      playSequence([
        { type: "sine", freq: 680, to: 210, at: 0, duration: 0.09, volume: 0.045, decay: true },
        { type: "sine", freq: 520, to: 180, at: 0.02, duration: 0.08, volume: 0.02, decay: true },
      ]);
      return;
    case "horlogerie":
      playSequence([], [{ at: 0, duration: 0.016, volume: 0.22, freq: 1900, q: 5 }]);
      return;
    case "chats":
      playSequence([
        { type: "sine", freq: 220, to: 150, at: 0, duration: 0.09, volume: 0.04, decay: true },
        { type: "triangle", freq: 330, at: 0.015, duration: 0.05, volume: 0.012, decay: true },
      ]);
      return;
    default:
      playSequence([{ type: "sine", freq: 520, at: 0, duration: 0.06, volume: 0.04 }]);
  }
}

/** Alerte quand il reste ≤ 20 s sur l'horloge du joueur au trait. */
export function playClockLowTimeWarning(pack?: SoundPackId): void {
  switch (resolvePack(pack)) {
    case "constellation":
      playSequence([
        { type: "square", freq: 440, at: 0, duration: 0.05, volume: 0.04 },
        { type: "square", freq: 440, at: 0.1, duration: 0.05, volume: 0.04 },
      ]);
      return;
    case "encre-jade":
      playSequence([], [
        { at: 0, duration: 0.028, volume: 0.14, freq: 720, q: 0.8 },
        { at: 0.12, duration: 0.028, volume: 0.14, freq: 640, q: 0.8 },
      ]);
      return;
    case "abysse":
      playSequence([
        { type: "sine", freq: 196, at: 0, duration: 0.12, volume: 0.05 },
        { type: "sine", freq: 146, at: 0.14, duration: 0.14, volume: 0.05 },
      ]);
      return;
    case "horlogerie":
      playSequence([], [
        { at: 0, duration: 0.016, volume: 0.2, freq: 1900, q: 5 },
        { at: 0.12, duration: 0.016, volume: 0.2, freq: 1600, q: 5 },
      ]);
      return;
    case "chats":
      playSequence([], [
        { at: 0, duration: 0.02, volume: 0.18, freq: 320, q: 0.8 },
        { at: 0.12, duration: 0.02, volume: 0.18, freq: 260, q: 0.8 },
      ]);
      return;
    default:
      playSequence([
        { type: "square", freq: 880, at: 0, duration: 0.08, volume: 0.07 },
        { type: "square", freq: 660, at: 0.12, duration: 0.1, volume: 0.07 },
      ]);
  }
}

/** Coup donnant échec. */
export function playChessCheckSound(pack?: SoundPackId): void {
  switch (resolvePack(pack)) {
    case "constellation":
      playSequence([
        { type: "sine", freq: 740, at: 0, duration: 0.06, volume: 0.04 },
        { type: "sine", freq: 1180, at: 0.07, duration: 0.07, volume: 0.04 },
      ]);
      return;
    case "encre-jade":
      playSequence([
        { type: "sine", freq: 392, at: 0, duration: 0.09, volume: 0.04 },
        { type: "sine", freq: 523, at: 0.1, duration: 0.11, volume: 0.04 },
      ]);
      return;
    case "abysse":
      playSequence([
        { type: "sine", freq: 1200, to: 860, at: 0, duration: 0.28, volume: 0.045, decay: true },
      ]);
      return;
    case "horlogerie":
      playSequence([
        { type: "triangle", freq: 880, at: 0, duration: 0.12, volume: 0.045 },
        { type: "triangle", freq: 1174, at: 0.1, duration: 0.16, volume: 0.04 },
      ]);
      return;
    case "chats":
      playSequence([
        { type: "square", freq: 330, at: 0, duration: 0.05, volume: 0.03 },
        { type: "square", freq: 494, at: 0.07, duration: 0.07, volume: 0.03 },
      ]);
      return;
    default:
      playSequence([
        { type: "sine", freq: 620, at: 0, duration: 0.05, volume: 0.04 },
        { type: "sine", freq: 830, at: 0.06, duration: 0.06, volume: 0.04 },
      ]);
  }
}

/** Fin de partie. */
export function playChessGameEndSound(pack?: SoundPackId): void {
  switch (resolvePack(pack)) {
    case "constellation":
      playSequence([
        { type: "triangle", freq: 523, at: 0, duration: 0.12, volume: 0.05 },
        { type: "triangle", freq: 392, at: 0.13, duration: 0.12, volume: 0.05 },
        { type: "triangle", freq: 262, at: 0.26, duration: 0.24, volume: 0.05 },
      ]);
      return;
    case "encre-jade":
      playSequence([
        { type: "sine", freq: 659, at: 0, duration: 0.12, volume: 0.045 },
        { type: "sine", freq: 523, at: 0.13, duration: 0.12, volume: 0.045 },
        { type: "sine", freq: 392, at: 0.26, duration: 0.12, volume: 0.045 },
        { type: "sine", freq: 330, at: 0.39, duration: 0.2, volume: 0.045 },
      ]);
      return;
    case "abysse":
      playSequence([
        { type: "sine", freq: 220, at: 0, duration: 0.22, volume: 0.05 },
        { type: "sine", freq: 165, at: 0.2, duration: 0.28, volume: 0.05 },
      ]);
      return;
    case "horlogerie":
      playSequence([
        { type: "triangle", freq: 784, at: 0, duration: 0.14, volume: 0.045 },
        { type: "triangle", freq: 659, at: 0.15, duration: 0.14, volume: 0.045 },
        { type: "triangle", freq: 523, at: 0.3, duration: 0.22, volume: 0.045 },
      ]);
      return;
    case "chats":
      playSequence([
        { type: "square", freq: 392, at: 0, duration: 0.08, volume: 0.03 },
        { type: "square", freq: 330, at: 0.1, duration: 0.08, volume: 0.03 },
        { type: "square", freq: 262, at: 0.2, duration: 0.16, volume: 0.03 },
      ]);
      return;
    default:
      playSequence([
        { type: "triangle", freq: 784, at: 0, duration: 0.12, volume: 0.05 },
        { type: "triangle", freq: 659, at: 0.13, duration: 0.12, volume: 0.05 },
        { type: "triangle", freq: 523, at: 0.26, duration: 0.22, volume: 0.05 },
      ]);
  }
}

/** Signal discret pour une demande adversaire (nulle / reprise). */
export function playPvpRequestSound(pack?: SoundPackId): void {
  switch (resolvePack(pack)) {
    case "constellation":
      playSequence([
        { type: "sine", freq: 988, at: 0, duration: 0.06, volume: 0.035 },
        { type: "sine", freq: 1318, at: 0.08, duration: 0.08, volume: 0.03 },
      ]);
      return;
    case "encre-jade":
      playSequence([
        { type: "sine", freq: 523, at: 0, duration: 0.08, volume: 0.03 },
        { type: "sine", freq: 659, at: 0.1, duration: 0.1, volume: 0.028 },
      ]);
      return;
    case "abysse":
      playSequence([
        { type: "sine", freq: 540, to: 240, at: 0, duration: 0.1, volume: 0.035, decay: true },
      ]);
      return;
    case "horlogerie":
      playSequence([
        { type: "triangle", freq: 659, at: 0, duration: 0.08, volume: 0.03 },
        { type: "triangle", freq: 880, at: 0.09, duration: 0.1, volume: 0.028 },
      ]);
      return;
    case "chats":
      playSequence([
        { type: "triangle", freq: 349, at: 0, duration: 0.06, volume: 0.03 },
        { type: "triangle", freq: 440, at: 0.08, duration: 0.08, volume: 0.028 },
      ]);
      return;
    default:
      playSequence([
        { type: "sine", freq: 740, at: 0, duration: 0.07, volume: 0.035 },
        { type: "sine", freq: 988, at: 0.09, duration: 0.09, volume: 0.03 },
      ]);
  }
}
