export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface GeodesicMesh {
  vertices: Vec3[];
  edges: Array<[number, number]>;
}

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Generates a geodesic wireframe icosahedron on the unit sphere.
 * subdivision = 0 -> 12 vertices, 30 edges
 * subdivision = 1 -> 42 vertices, 120 edges
 */
export function createGeodesicIcosahedron(subdivisions: number = 1): GeodesicMesh {
  const phi = (1 + Math.sqrt(5)) / 2;
  const rawVertices: Vec3[] = [
    { x: -1, y: phi, z: 0 },
    { x: 1, y: phi, z: 0 },
    { x: -1, y: -phi, z: 0 },
    { x: 1, y: -phi, z: 0 },
    { x: 0, y: -1, z: phi },
    { x: 0, y: 1, z: phi },
    { x: 0, y: -1, z: -phi },
    { x: 0, y: 1, z: -phi },
    { x: phi, y: 0, z: -1 },
    { x: phi, y: 0, z: 1 },
    { x: -phi, y: 0, z: -1 },
    { x: -phi, y: 0, z: 1 },
  ].map(normalizeVec3);

  let faces: Array<[number, number, number]> = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];

  const vertices = [...rawVertices];

  for (let s = 0; s < subdivisions; s++) {
    const midpointCache = new Map<string, number>();
    const nextFaces: Array<[number, number, number]> = [];

    const getMidpoint = (i1: number, i2: number): number => {
      const a = Math.min(i1, i2);
      const b = Math.max(i1, i2);
      const key = `${a}:${b}`;
      const cached = midpointCache.get(key);
      if (cached !== undefined) return cached;

      const v1 = vertices[a];
      const v2 = vertices[b];
      const mid = normalizeVec3({
        x: (v1.x + v2.x) * 0.5,
        y: (v1.y + v2.y) * 0.5,
        z: (v1.z + v2.z) * 0.5,
      });
      const idx = vertices.push(mid) - 1;
      midpointCache.set(key, idx);
      return idx;
    };

    for (const [a, b, c] of faces) {
      const ab = getMidpoint(a, b);
      const bc = getMidpoint(b, c);
      const ca = getMidpoint(c, a);
      nextFaces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = nextFaces;
  }

  const edgeSet = new Set<string>();
  const edges: Array<[number, number]> = [];
  for (const [a, b, c] of faces) {
    const pairs: Array<[number, number]> = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, v] of pairs) {
      const min = Math.min(u, v);
      const max = Math.max(u, v);
      const key = `${min}:${max}`;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edges.push([min, max]);
      }
    }
  }

  return { vertices, edges };
}

/**
 * Rotates a 3D point around Y then X axes.
 */
export function rotatePoint3D(p: Vec3, rotX: number, rotY: number): Vec3 {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const x1 = p.x * cosY - p.z * sinY;
  const z1 = p.x * sinY + p.z * cosY;

  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const y2 = p.y * cosX - z1 * sinX;
  const z2 = p.y * sinX + z1 * cosX;

  return { x: x1, y: y2, z: z2 };
}

/**
 * Projects a rotated 3D unit point into 2D screen coordinates.
 */
export function projectPoint(
  p: Vec3,
  radius: number,
  centerX: number,
  centerY: number,
  perspective: number = 3.2
): ProjectedPoint {
  const depth = perspective / Math.max(0.5, perspective - p.z);
  return {
    x: centerX + p.x * radius * depth,
    y: centerY + p.y * radius * depth,
    z: p.z,
    scale: depth,
  };
}

/**
 * Computes a point along an undulating outer energy wave ring.
 */
export function computeWaveRingPoint(params: {
  angle: number;
  baseRadius: number;
  time: number;
  audioEnergy: number;
  layerOffset: number;
  centerX: number;
  centerY: number;
}): { x: number; y: number; r: number } {
  const { angle, baseRadius, time, audioEnergy, layerOffset, centerX, centerY } = params;
  const amp = baseRadius * (0.045 + audioEnergy * 0.14);
  const wave1 = Math.sin(angle * 4 + time * 1.45 + layerOffset * 1.3);
  const wave2 = Math.cos(angle * 7 - time * 1.05 + layerOffset * 2.1) * 0.55;
  const wave3 = Math.sin(angle * 11 + time * 2.1 - layerOffset) * (0.25 + audioEnergy * 0.35);

  const r = baseRadius + amp * (wave1 + wave2 + wave3);
  return {
    x: centerX + Math.cos(angle) * r,
    y: centerY + Math.sin(angle) * r,
    r,
  };
}
