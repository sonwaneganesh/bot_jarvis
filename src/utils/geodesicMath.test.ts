import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWaveRingPoint,
  createGeodesicIcosahedron,
  projectPoint,
  rotatePoint3D,
} from './geodesicMath';

test('createGeodesicIcosahedron builds expected vertex and edge counts', () => {
  const base = createGeodesicIcosahedron(0);
  assert.equal(base.vertices.length, 12);
  assert.equal(base.edges.length, 30);

  const sub1 = createGeodesicIcosahedron(1);
  assert.equal(sub1.vertices.length, 42);
  assert.equal(sub1.edges.length, 120);

  for (const v of sub1.vertices) {
    const mag = Math.hypot(v.x, v.y, v.z);
    assert.ok(Math.abs(mag - 1) < 1e-6);
  }
});

test('rotatePoint3D preserves unit length and projectPoint centers at origin', () => {
  const p = { x: 0, y: 0, z: 1 };
  const rotated = rotatePoint3D(p, Math.PI / 4, Math.PI / 3);
  assert.ok(Math.abs(Math.hypot(rotated.x, rotated.y, rotated.z) - 1) < 1e-6);

  const projected = projectPoint({ x: 0, y: 0, z: 0 }, 100, 500, 400);
  assert.equal(projected.x, 500);
  assert.equal(projected.y, 400);
});

test('computeWaveRingPoint produces finite coordinates around center', () => {
  const pt = computeWaveRingPoint({
    angle: Math.PI / 2,
    baseRadius: 200,
    time: 1.5,
    audioEnergy: 0.4,
    layerOffset: 0,
    centerX: 300,
    centerY: 300,
  });
  assert.ok(Number.isFinite(pt.x));
  assert.ok(Number.isFinite(pt.y));
  assert.ok(pt.r > 140 && pt.r < 260);
});
