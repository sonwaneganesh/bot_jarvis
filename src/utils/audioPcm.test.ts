import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64ToInt16Pcm,
  downsampleFloat32,
  float32ToInt16Pcm,
  int16PcmToBase64,
  int16PcmToFloat32,
} from './audioPcm';

test('float32 <-> int16 round-trip preserves clamped bounds and polarity', () => {
  const input = new Float32Array([-1.5, -0.5, 0, 0.5, 1.5]);
  const pcm = float32ToInt16Pcm(input);
  assert.equal(pcm[0], -32768);
  assert.equal(pcm[2], 0);
  assert.equal(pcm[4], 32767);

  const restored = int16PcmToFloat32(pcm);
  assert.ok(Math.abs(restored[0] - -1) < 1e-4);
  assert.ok(Math.abs(restored[1] - -0.5) < 1e-3);
  assert.equal(restored[2], 0);
  assert.ok(Math.abs(restored[4] - 1) < 1e-4);
});

test('int16PcmToBase64 and base64ToInt16Pcm round-trip identically', () => {
  const original = new Int16Array([-32000, -1024, 0, 512, 32000]);
  const encoded = int16PcmToBase64(original);
  const decoded = base64ToInt16Pcm(encoded);
  assert.deepEqual(Array.from(decoded), Array.from(original));
});

test('downsampleFloat32 converts 48kHz to 16kHz at 1/3 length', () => {
  const input = new Float32Array(480);
  for (let i = 0; i < input.length; i++) {
    input[i] = Math.sin(i * 0.1);
  }
  const downsampled = downsampleFloat32(input, 48000, 16000);
  assert.equal(downsampled.length, 160);
});
