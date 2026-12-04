/** Platform-independent normalization for the backend's bounded voice contract. */
export function encodeVoiceWav(
  samples: Float32Array,
  sampleRate: number,
  channels: number,
): ArrayBuffer {
  if (
    !Number.isInteger(sampleRate) ||
    sampleRate < 8000 ||
    sampleRate > 192000 ||
    ![1, 2].includes(channels) ||
    !samples.length ||
    samples.length % channels ||
    samples.byteLength > 16_777_216 ||
    samples.length / channels / sampleRate > 30
  )
    throw new Error("Use a voice clip of at most 30 seconds.");
  for (const value of samples)
    if (!Number.isFinite(value)) throw new Error("Invalid audio samples.");
  const frames = samples.length / channels;
  const count = Math.floor((frames * 16000) / sampleRate);
  if (!count || 44 + count * 2 > 1_048_576)
    throw new Error("Voice recording is empty or too large.");
  const output = new ArrayBuffer(44 + count * 2);
  const view = new DataView(output);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, output.byteLength - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, count * 2, true);
  const mono = (frame: number) => {
    let value = 0;
    for (let c = 0; c < channels; c++)
      value += samples[Math.min(frame, frames - 1) * channels + c] ?? 0;
    return value / channels;
  };
  for (let i = 0; i < count; i++) {
    const from = (i * sampleRate) / 16000,
      to = Math.min(frames, ((i + 1) * sampleRate) / 16000);
    let value = 0;
    if (sampleRate >= 16000) {
      let weight = 0;
      for (let j = Math.floor(from); j < Math.ceil(to); j++) {
        const portion = Math.max(0, Math.min(to, j + 1) - Math.max(from, j));
        value += mono(j) * portion;
        weight += portion;
      }
      value /= weight;
    } else {
      const base = Math.floor(from),
        ratio = from - base;
      value = mono(base) * (1 - ratio) + mono(base + 1) * ratio;
    }
    value = Math.max(-1, Math.min(1, value));
    view.setInt16(
      44 + i * 2,
      Math.round(value * (value < 0 ? 32768 : 32767)),
      true,
    );
  }
  return output;
}
