"use client";

let audioCtx: AudioContext | null = null;
let compressorNode: DynamicsCompressorNode | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
    compressorNode = audioCtx.createDynamicsCompressor();
    compressorNode.threshold.setValueAtTime(-14, audioCtx.currentTime);
    compressorNode.knee.setValueAtTime(18, audioCtx.currentTime);
    compressorNode.ratio.setValueAtTime(8, audioCtx.currentTime);
    compressorNode.attack.setValueAtTime(0.003, audioCtx.currentTime);
    compressorNode.release.setValueAtTime(0.15, audioCtx.currentTime);
    compressorNode.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export async function unlockAudio(): Promise<"running" | "suspended" | "unsupported"> {
  const ctx = getAudioContext();
  if (!ctx) return "unsupported";
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return "suspended";
    }
  }
  return ctx.state === "running" ? "running" : "suspended";
}

export function isAudioBlocked(): boolean {
  if (typeof window === "undefined") return false;
  if (!audioCtx) return false;
  return audioCtx.state === "suspended";
}

function playTone(
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  gainValue = 0.38,
  type: OscillatorType = "triangle"
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const dest = compressorNode ?? ctx.destination;

  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Loud multi-harmonic Kitchen Alarm chime that keeps ringing until the chef accepts new tickets.
 */
export function playNewOrderAlert(muted = false) {
  if (muted) return;
  try {
    // Bold 3-pulse restaurant kitchen bell with octave harmonics
    const notes = [
      { freq: 880, offset: 0, dur: 0.2 },
      { freq: 1174.66, offset: 0.21, dur: 0.2 },
      { freq: 1479.98, offset: 0.42, dur: 0.36 },
      { freq: 1760, offset: 0.82, dur: 0.28 },
    ];
    for (const n of notes) {
      playTone(n.freq, n.offset, n.dur, 0.46, "sawtooth");
      playTone(n.freq * 2, n.offset, n.dur * 0.9, 0.24, "triangle");
    }
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([120, 60, 120, 60, 180]);
    }
  } catch {
    // Ignore autoplay blocks gracefully
  }
}

/**
 * Loud, high-projection "Order Up / Food Ready" chime for Waiter / Floor staff.
 */
export function playReadyBell(muted = false) {
  if (muted) return;
  try {
    playTone(1046.5, 0, 0.16, 0.44, "triangle");
    playTone(1318.51, 0.14, 0.18, 0.46, "triangle");
    playTone(1567.98, 0.28, 0.22, 0.48, "sawtooth");
    playTone(2093.0, 0.44, 0.42, 0.44, "triangle");
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([100, 50, 160]);
    }
  } catch {
    // Ignore
  }
}

/**
 * Loud Waiter Service Desk Call Bell (used during the 10-second customer call alert).
 */
export function playWaiterAlert(muted = false) {
  if (muted) return;
  try {
    playTone(987.77, 0, 0.18, 0.48, "square");
    playTone(1479.98, 0, 0.18, 0.32, "triangle");
    playTone(987.77, 0.22, 0.18, 0.48, "square");
    playTone(1479.98, 0.22, 0.18, 0.32, "triangle");
    playTone(1318.51, 0.46, 0.3, 0.46, "sawtooth");
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([140, 70, 140, 70, 160]);
    }
  } catch {
    // Ignore
  }
}

/**
 * Speaks a crisp announcement on supported browsers after audio unlock.
 */
export function speakAlert(message: string, muted = false) {
  if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(message);
    utter.rate = 1.05;
    utter.pitch = 1.05;
    utter.volume = 1;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore unsupported or autoplay-blocked speech synthesis
  }
}
