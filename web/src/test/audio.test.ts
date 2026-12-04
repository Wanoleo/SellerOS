import { describe, expect, it } from "vitest";
import { encodeVoiceWav } from "../../../shared/audio";

describe("bounded voice normalization", () => {
  it("writes mono 16-bit 16 kHz WAV with clipped PCM values", () => {
    const bytes = encodeVoiceWav(
      new Float32Array([0, 0.5, -0.5, 1, -1]),
      16000,
      1,
    );
    const view = new DataView(bytes);
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("RIFF");
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
  });
  it("mixes stereo and resamples into a bounded payload", () => {
    const bytes = encodeVoiceWav(
      new Float32Array(48000 * 2).fill(0.25),
      48000,
      2,
    );
    expect(bytes.byteLength).toBe(44 + 32000);
  });
  it("rejects invalid rates, nonfinite samples and overlong clips", () => {
    expect(() => encodeVoiceWav(new Float32Array([NaN]), 16000, 1)).toThrow();
    expect(() => encodeVoiceWav(new Float32Array(1), 0, 1)).toThrow();
    expect(() =>
      encodeVoiceWav(new Float32Array(16000 * 31), 16000, 1),
    ).toThrow();
  });
});
