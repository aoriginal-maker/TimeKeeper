let audio,
  ringing,
  oscillators = [];

function chime() {
  audio ??= new AudioContext();
  audio.resume().catch(console.error);
  const start = audio.currentTime + 0.025;
  oscillators = oscillators.filter((oscillator) => oscillator.end > start);
  [660, 880, 1047].forEach((frequency, index) => {
    const oscillator = new OscillatorNode(audio, { type: 'sine', frequency });
    const gain = new GainNode(audio, { gain: 0 });
    const time = start + index * 0.2;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.2, time + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.33);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(time);
    oscillator.stop(time + 0.34);
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect();
      gain.disconnect();
    });
    oscillators.push({ oscillator, end: time + 0.34 });
  });
}

export function setRinging(active) {
  if (active && !ringing) {
    chime();
    ringing = setInterval(chime, 2300);
  } else if (!active && ringing) {
    clearInterval(ringing);
    ringing = null;
    for (const { oscillator } of oscillators) oscillator.stop();
    oscillators = [];
  }
}
