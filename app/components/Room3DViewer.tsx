"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Grid, ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { Camera } from "lucide-react";
import {
  FloorPlanWall,
  FloorPlanOpening,
  FloorPlanFurniture,
  wallLengthMeters,
} from "./FloorPlanEditor";
import FurnitureLayer, { FurniturePatch } from "./FornitureLayer";
import { Wall, Product, SCALE, useCanvasStore } from "../store/useCanvasStore";

interface Room3DViewerProps {
  walls: FloorPlanWall[];
  openings: FloorPlanOpening[];
  designWalls?: Wall[];
  furniture?: FloorPlanFurniture[];
  onMoveFurniture?: (id: string, x: number, y: number) => void;
  /** saves position, height, rotation and wall in one call */
  onUpdateFurniture?: (id: string, patch: FurniturePatch) => void;
}

type ProfilePoint = { x: number; h: number };
type XZ = { x: number; z: number };
/** One piece of the roof: height goes from ha (at s = a) to hb (at s = b) */
type Segment = { a: number; b: number; ha: number; hb: number };
/** How an image is tiled on a panel: number of tiles and starting position */
type Tiling = {
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
};

const WALL_THICKNESS = 0.12;
const FAR = 10000;
const EPS = 0.001;

/** Top edge of a Design Editor wall, from left to right, following the outline */
function extractTopProfile(
  designWall: Wall | undefined,
  len: number,
  fallbackHeight: number,
): ProfilePoint[] {
  const flat = [
    { x: 0, h: fallbackHeight },
    { x: len, h: fallbackHeight },
  ];
  if (!designWall || !designWall.isClosed || designWall.points.length < 3) {
    return flat;
  }

  const pts = designWall.points;
  const n = pts.length;
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const maxY = Math.max(...pts.map((p) => p.y));
  const spanX = Math.max(1, maxX - minX);

  // top-most point on the left edge and on the right edge
  const topAt = (edgeX: number) => {
    let best = -1;
    pts.forEach((p, i) => {
      if (Math.abs(p.x - edgeX) < 2 && (best < 0 || p.y < pts[best].y))
        best = i;
    });
    return best;
  };
  const left = topAt(minX);
  const right = topAt(maxX);

  // two ways around the outline; the top edge is the one that stays higher
  const chain = (step: number) => {
    const out = [pts[left]];
    for (let i = left; i !== right; ) {
      i = (i + step + n) % n;
      out.push(pts[i]);
    }
    return out;
  };
  const lowest = (c: typeof pts) => Math.max(...c.map((p) => p.y));
  const forward = chain(1);
  const backward = chain(-1);
  const top = lowest(forward) <= lowest(backward) ? forward : backward;

  const profile: ProfilePoint[] = [];
  for (const p of top) {
    let x = ((p.x - minX) / spanX) * len;
    const prev = profile[profile.length - 1];
    // snap almost-vertical edges to a true vertical step
    if (prev && x - prev.x < 0.02) x = prev.x;
    profile.push({ x, h: Math.max(0.2, (maxY - p.y) / SCALE) });
  }
  return profile;
}

/** Turn the profile into roof segments, extended flat beyond both ends */
function toSegments(profile: ProfilePoint[]): Segment[] {
  const first = profile[0];
  const last = profile[profile.length - 1];
  const segs: Segment[] = [{ a: -FAR, b: first.x, ha: first.h, hb: first.h }];
  for (let i = 0; i < profile.length - 1; i++) {
    const p = profile[i];
    const q = profile[i + 1];
    if (q.x - p.x > EPS) segs.push({ a: p.x, b: q.x, ha: p.h, hb: q.h });
  }
  segs.push({ a: last.x, b: FAR, ha: last.h, hb: last.h });
  return segs;
}

const heightOn = (g: Segment, s: number) =>
  g.ha + ((g.hb - g.ha) * (s - g.a)) / (g.b - g.a);

const segmentAt = (segs: Segment[], s: number) =>
  segs.find((g) => s <= g.b) ?? segs[segs.length - 1];

/** Top edge of ANY wall: read the roof height above each point of that wall */
function wallProfile(
  wall: FloorPlanWall,
  segs: Segment[],
  sOf: (x: number, z: number) => number,
): ProfilePoint[] {
  const len = wallLengthMeters(wall);
  const s0 = sOf(wall.x1, wall.y1);
  const s1 = sOf(wall.x2, wall.y2);

  // wall running across the roof (side wall): flat top
  if (Math.abs(s1 - s0) < 0.05) {
    const s = (s0 + s1) / 2;
    const h = Math.max(
      heightOn(segmentAt(segs, s - 0.02), s),
      heightOn(segmentAt(segs, s + 0.02), s),
    );
    return [
      { x: 0, h },
      { x: len, h },
    ];
  }

  const cuts = [0, 1];
  for (const g of segs) {
    const t = (g.b - s0) / (s1 - s0);
    if (t > EPS && t < 1 - EPS) cuts.push(t);
  }
  cuts.sort((a, b) => a - b);

  const profile: ProfilePoint[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const sa = s0 + (s1 - s0) * cuts[i];
    const sb = s0 + (s1 - s0) * cuts[i + 1];
    const g = segmentAt(segs, (sa + sb) / 2);
    profile.push({ x: cuts[i] * len, h: heightOn(g, sa) });
    profile.push({ x: cuts[i + 1] * len, h: heightOn(g, sb) });
  }
  return profile;
}

/** Connect the walls end to end to get the room corners in order */
function roomCorners(walls: FloorPlanWall[]): XZ[] {
  const rest = walls.slice(1);
  const corners: XZ[] = [{ x: walls[0].x1, z: walls[0].y1 }];
  let end: XZ = { x: walls[0].x2, z: walls[0].y2 };
  while (rest.length) {
    let best = 0;
    let flip = false;
    let bestD = Infinity;
    rest.forEach((w, i) => {
      const d1 = Math.hypot(w.x1 - end.x, w.y1 - end.z);
      const d2 = Math.hypot(w.x2 - end.x, w.y2 - end.z);
      if (Math.min(d1, d2) < bestD) {
        bestD = Math.min(d1, d2);
        best = i;
        flip = d2 < d1;
      }
    });
    const [w] = rest.splice(best, 1);
    corners.push(end);
    end = flip ? { x: w.x1, z: w.y1 } : { x: w.x2, z: w.y2 };
  }
  return corners;
}

/** Is a floor point inside the room outline? */
function isInside(point: XZ, corners: XZ[]): boolean {
  let inside = false;
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % corners.length];
    if (p.z > point.z !== q.z > point.z) {
      const x = p.x + ((q.x - p.x) * (point.z - p.z)) / (q.z - p.z);
      if (point.x < x) inside = !inside;
    }
  });
  return inside;
}

/** Keep the part of a polygon where f(point) >= 0 */
function clip(poly: XZ[], f: (p: XZ) => number): XZ[] {
  const out: XZ[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if (fp >= 0 !== fq >= 0) {
      const t = fp / (fp - fq);
      out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
    }
  });
  return out;
}

/** Ceiling: one panel per roof segment, plus a vertical face at each step */
function buildCeiling(
  corners: XZ[],
  segs: Segment[],
  sOf: (x: number, z: number) => number,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const add = (p: XZ, h: number) => pos.push(p.x, h, p.z);

  for (const g of segs) {
    const part = clip(
      clip(corners, (p) => sOf(p.x, p.z) - g.a),
      (p) => g.b - sOf(p.x, p.z),
    );
    if (part.length < 3) continue;
    const tris = THREE.ShapeUtils.triangulateShape(
      part.map((p) => new THREE.Vector2(p.x, p.z)),
      [],
    );
    for (const tri of tris) {
      for (const i of tri) add(part[i], heightOn(g, sOf(part[i].x, part[i].z)));
    }
  }

  for (let i = 0; i < segs.length - 1; i++) {
    const c = segs[i].b;
    const h1 = segs[i].hb;
    const h2 = segs[i + 1].ha;
    if (Math.abs(h1 - h2) < EPS) continue;

    // where the step line crosses the room outline
    const hits: XZ[] = [];
    corners.forEach((p, k) => {
      const q = corners[(k + 1) % corners.length];
      const sp = sOf(p.x, p.z) - c;
      const sq = sOf(q.x, q.z) - c;
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        hits.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t });
      }
    });
    hits.sort((p, q) => p.x - q.x || p.z - q.z);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      const p = hits[k];
      const q = hits[k + 1];
      add(p, h1);
      add(q, h1);
      add(q, h2);
      add(p, h1);
      add(q, h2);
      add(p, h2);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geom.computeVertexNormals();
  return geom;
}

function resolveTextureUrl(val?: string): string | null {
  if (!val) return null;
  let s = val.trim();
  if (s.startsWith("url(") && s.endsWith(")")) {
    s = s
      .slice(4, -1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  if (
    s.startsWith("http") ||
    s.startsWith("/") ||
    s.startsWith("data:image") ||
    s.startsWith("blob:")
  ) {
    return s;
  }
  if (/\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(s)) {
    return `/${s}`;
  }
  return null;
}

/** Each image is downloaded once; every material gets its own clone of it */
const textureCache = new Map<string, Promise<THREE.Texture>>();

function loadTexture(url: string): Promise<THREE.Texture> {
  let cached = textureCache.get(url);
  if (!cached) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    cached = loader.loadAsync(url).catch((err) => {
      // Fallback via Next.js same-origin image proxy if remote CORS blocks WebGL
      if (!url.startsWith("http")) throw err;
      return loader.loadAsync(
        `/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`,
      );
    });
    // forget failed loads so they can be retried
    cached.catch(() => textureCache.delete(url));
    textureCache.set(url, cached);
  }
  return cached;
}

function PanelMaterial({
  colorOrUrl,
  repeatX = 1,
  repeatY = 1,
  offsetX = 0,
  offsetY = 0,
  roughness = 0.75,
}: Partial<Tiling> & {
  colorOrUrl?: string;
  roughness?: number;
}) {
  const texUrl = resolveTextureUrl(colorOrUrl);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!texUrl) {
      setTexture(null);
      return;
    }
    let mounted = true;
    let copy: THREE.Texture | null = null;

    loadTexture(texUrl)
      .then((base) => {
        if (!mounted) return;
        copy = base.clone();
        copy.wrapS = THREE.RepeatWrapping;
        copy.wrapT = THREE.RepeatWrapping;
        copy.repeat.set(repeatX, repeatY);
        copy.offset.set(offsetX, offsetY);
        copy.colorSpace = THREE.SRGBColorSpace;
        copy.needsUpdate = true;
        setTexture(copy);
      })
      .catch(() => {
        console.warn("3D texture failed to load:", texUrl);
        if (mounted) setTexture(null);
      });

    return () => {
      mounted = false;
      copy?.dispose();
    };
  }, [texUrl, repeatX, repeatY, offsetX, offsetY]);

  // the keys force a new material, so the shader is rebuilt with the image
  if (texUrl && texture) {
    return (
      <meshStandardMaterial
        key={texture.uuid}
        map={texture}
        color="#ffffff"
        roughness={roughness}
      />
    );
  }
  return (
    <meshStandardMaterial
      key="flat"
      color={!texUrl && colorOrUrl ? colorOrUrl : "#cbd5e1"}
      roughness={roughness}
    />
  );
}

function FlutedPanel3D({
  x,
  y,
  z,
  width,
  height,
  colorOrUrl,
  innerSign,
  tiling,
}: {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  colorOrUrl?: string;
  innerSign: number;
  tiling: Tiling;
}) {
  const FLUTES_PER_PANEL = 4;
  const ribDepth = 0.014;
  const baseDepth = 0.004;

  // one product panel as drawn on the wall, divided into equal flutes
  const panelWidth = width / tiling.repeatX;
  const ribPitch = panelWidth / FLUTES_PER_PANEL;
  const ribWidth = ribPitch * 0.6;
  // how far the left edge of this area is into its first panel
  const shift = (((tiling.offsetX % 1) + 1) % 1) * panelWidth;

  // rib edges, measured from the left as seen inside the room
  const ribs: { from: number; to: number }[] = [];
  for (
    let k = Math.floor(shift / ribPitch);
    k * ribPitch - shift < width;
    k++
  ) {
    const left = k * ribPitch - shift + (ribPitch - ribWidth) / 2;
    const from = Math.max(0, left);
    const to = Math.min(width, left + ribWidth);
    if (to - from > 0.001) ribs.push({ from, to });
  }

  return (
    <group position={[x, y, z]}>
      {/* Backing plate */}
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, height, baseDepth]} />
        <PanelMaterial colorOrUrl={colorOrUrl} {...tiling} roughness={0.75} />
      </mesh>
      {/* Vertical fluted ribs */}
      {ribs.map(({ from, to }, i) => (
        <mesh
          key={i}
          position={[
            innerSign * ((from + to) / 2 - width / 2),
            0,
            innerSign * (baseDepth / 2 + ribDepth / 2),
          ]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[to - from, height, ribDepth]} />
          <PanelMaterial
            colorOrUrl={colorOrUrl}
            repeatX={(tiling.repeatX * (to - from)) / width}
            repeatY={tiling.repeatY}
            offsetX={tiling.offsetX + (tiling.repeatX * from) / width}
            offsetY={tiling.offsetY}
            roughness={0.7}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Wallpanel 30: four flat boards per panel, split by double-line grooves */
function GroovedPanel3D({
  x,
  y,
  z,
  width,
  height,
  colorOrUrl,
  innerSign,
  tiling,
}: {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  colorOrUrl?: string;
  innerSign: number;
  tiling: Tiling;
}) {
  const BOARDS_PER_PANEL = 4;
  const baseDepth = 0.004;
  const grooveWidth = 0.008; // distance between the two lines of a groove
  const lineRadius = 0.0018; // each line is a small rounded bead

  const panelWidth = width / tiling.repeatX;
  const boardWidth = panelWidth / BOARDS_PER_PANEL;
  const shift = (((tiling.offsetX % 1) + 1) % 1) * panelWidth;

  // positions measured from the left as seen inside the room
  const grooves: number[] = [];
  const first = Math.floor(shift / boardWidth);
  for (let k = first; k * boardWidth - shift <= width + grooveWidth; k++) {
    grooves.push(k * boardWidth - shift);
  }
  const localX = (fromLeft: number) => innerSign * (fromLeft - width / 2);
  const faceZ = (innerSign * baseDepth) / 2;

  return (
    <group position={[x, y, z]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[width, height, baseDepth]} />
        <PanelMaterial colorOrUrl={colorOrUrl} {...tiling} roughness={0.7} />
      </mesh>

      {grooves.map((g, i) => {
        const from = Math.max(0, g - grooveWidth / 2);
        const to = Math.min(width, g + grooveWidth / 2);
        return (
          <React.Fragment key={i}>
            {/* soft shadow inside the groove */}
            {to > from && (
              <mesh position={[localX((from + to) / 2), 0, faceZ]}>
                <boxGeometry args={[to - from, height, 0.0004]} />
                <meshBasicMaterial color="#000000" transparent opacity={0.18} />
              </mesh>
            )}
            {[g - grooveWidth / 2, g + grooveWidth / 2].map((line, j) =>
              line >= 0 && line <= width ? (
                <mesh key={j} position={[localX(line), 0, faceZ]} castShadow>
                  <cylinderGeometry
                    args={[lineRadius, lineRadius, height, 10]}
                  />
                  <PanelMaterial
                    colorOrUrl={colorOrUrl}
                    repeatX={(tiling.repeatX * lineRadius * 2) / width}
                    repeatY={tiling.repeatY}
                    offsetX={tiling.offsetX + (tiling.repeatX * line) / width}
                    offsetY={tiling.offsetY}
                    roughness={0.4}
                  />
                </mesh>
              ) : null,
            )}
          </React.Fragment>
        );
      })}
    </group>
  );
}

/**
 * Moulding cross-section: [position across the width, height from the wall]
 * 0 = outer edge of the frame, 1 = inner edge
 */
const MOULDING_PROFILE: [number, number][] = [
  // fine outer bead
  [0, 0],
  [0, 0.22],
  [0.03, 0.32],
  [0.08, 0.32],
  [0.11, 0.22],
  // second bead
  [0.14, 0.22],
  [0.14, 0.42],
  [0.17, 0.52],
  [0.22, 0.52],
  [0.25, 0.42],
  // groove
  [0.28, 0.3],
  [0.33, 0.3],
  // large rounded body
  [0.36, 0.55],
  [0.4, 0.76],
  [0.46, 0.92],
  [0.54, 1],
  [0.62, 0.97],
  [0.69, 0.86],
  [0.74, 0.7],
  [0.77, 0.5],
  // groove and inner lip
  [0.79, 0.34],
  [0.84, 0.34],
  [0.84, 0.54],
  [0.88, 0.62],
  [0.95, 0.62],
  [1, 0.5],
  [1, 0],
];

/**
 * startSide / endSide: which side of the strip the neighbouring moulding is on
 * (+1 or -1, local Y). 0 = no neighbour, so that end is cut straight.
 */
function MouldingStrip3D({
  x,
  y,
  z,
  length,
  width,
  rotZ,
  colorOrUrl,
  innerSign,
  startSide,
  endSide,
}: {
  x: number;
  y: number;
  z: number;
  length: number;
  width: number;
  rotZ: number;
  colorOrUrl?: string;
  innerSign: number;
  startSide: number;
  endSide: number;
}) {
  const geometry = useMemo(() => {
    const depth = Math.min(0.022, Math.max(0.012, width * 0.35));
    // the outer edge of the profile faces away from the inside of the frame
    const inside = startSide || endSide || 1;

    // shape.x = height from the wall, shape.y = across the width
    const shape = new THREE.Shape(
      MOULDING_PROFILE.map(
        ([u, d]) =>
          new THREE.Vector2(innerSign * d * depth, inside * (u - 0.5) * width),
      ),
    );

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: length,
      bevelEnabled: false,
    });
    // height -> Z, extrude direction -> X
    geom.rotateY(-Math.PI / 2);
    geom.translate(length / 2, 0, 0);

    // 45 degree miter: the inner edge is shorter, the outer edge is longer
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vy = pos.getY(i);
      pos.setX(
        i,
        pos.getX(i) > 0
          ? length / 2 - endSide * vy
          : -length / 2 + startSide * vy,
      );
    }
    geom.computeVertexNormals();
    return geom;
  }, [length, width, innerSign, startSide, endSide]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh
      geometry={geometry}
      position={[x, y, z]}
      rotation={[0, 0, rotZ]}
      castShadow
      receiveShadow
    >
      <PanelMaterial colorOrUrl={colorOrUrl} roughness={0.6} />
    </mesh>
  );
}

/** Wall ends closer than this (metres) are treated as one corner */
const JOIN_TOLERANCE = 0.3;

/**
 * Where one end of a wall must stop so that it meets its neighbour in a miter.
 * Returns x (metres from the wall start) for a given z across the thickness,
 * or null when no other wall meets this end.
 */
function wallJoin(
  wall: FloorPlanWall,
  walls: FloorPlanWall[],
  atStart: boolean,
): ((z: number) => number) | null {
  const len = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) || 1;
  const dx = (wall.x2 - wall.x1) / len;
  const dz = (wall.y2 - wall.y1) / len;
  const px = atStart ? wall.x1 : wall.x2;
  const pz = atStart ? wall.y1 : wall.y2;

  // the other wall with the closest end point
  let best = JOIN_TOLERANCE;
  let next: FloorPlanWall | null = null;
  let nextAtStart = true;
  for (const other of walls) {
    if (other.id === wall.id) continue;
    const d1 = Math.hypot(other.x1 - px, other.y1 - pz);
    const d2 = Math.hypot(other.x2 - px, other.y2 - pz);
    if (Math.min(d1, d2) < best) {
      best = Math.min(d1, d2);
      next = other;
      nextAtStart = d1 <= d2;
    }
  }
  if (!next) return null;

  // direction of the neighbour, pointing away from the corner
  const flip = nextAtStart ? 1 : -1;
  const nLen = Math.hypot(next.x2 - next.x1, next.y2 - next.y1) || 1;
  const vx = (flip * (next.x2 - next.x1)) / nLen;
  const vz = (flip * (next.y2 - next.y1)) / nLen;
  const across = -dz * vx + dx * vz; // neighbour measured on this wall's +z
  if (Math.abs(across) < 0.1) return null; // almost in a straight line

  // exact corner: where the two centre lines cross
  const ox = (nextAtStart ? next.x1 : next.x2) - wall.x1;
  const oz = (nextAtStart ? next.y1 : next.y2) - wall.y1;
  const corner = (ox * vz - oz * vx) / (dx * vz - dz * vx);

  const away = atStart ? 1 : -1;
  const along = away * (dx * vx + dz * vz);
  return (z: number) => corner + (away * z * (1 + along)) / across;
}

/** +1 if the room is on the wall's local +z side, -1 if on the other side */
function insideSign(
  wall: FloorPlanWall,
  walls: FloorPlanWall[],
  center: XZ,
): number {
  const l = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) || 1;
  const nx = -(wall.y2 - wall.y1) / l;
  const nz = (wall.x2 - wall.x1) / l;
  const midX = (wall.x1 + wall.x2) / 2;
  const midZ = (wall.y1 + wall.y2) / 2;
  const inside =
    walls.length >= 3
      ? isInside({ x: midX + nx * 0.2, z: midZ + nz * 0.2 }, roomCorners(walls))
      : nx * (center.x - midX) + nz * (center.z - midZ) >= 0;
  return inside ? 1 : -1;
}

function WallMesh({
  wall,
  walls,
  openings,
  wallColor,
  profile,
  designWall,
  products,
  roomCenter,
  cutaway,
}: {
  wall: FloorPlanWall;
  walls: FloorPlanWall[];
  openings: FloorPlanOpening[];
  wallColor: string;
  profile: ProfilePoint[];
  designWall?: Wall;
  products: Product[];
  roomCenter: XZ;
  cutaway: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const len = wallLengthMeters(wall);
  const angle = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
  const midX = (wall.x1 + wall.x2) / 2;
  const midZ = (wall.y1 + wall.y2) / 2;

  const innerSign = useMemo(
    () => insideSign(wall, walls, roomCenter),
    [wall, walls, roomCenter],
  );
  const inwardNormal = useMemo(
    () => ({
      x: -Math.sin(angle) * innerSign,
      z: Math.cos(angle) * innerSign,
    }),
    [angle, innerSign],
  );

  useFrame(({ camera }) => {
    if (!groupRef.current) return;
    const dot =
      (camera.position.x - midX) * inwardNormal.x +
      (camera.position.z - midZ) * inwardNormal.z;
    // all walls stay visible unless the cutaway view is switched on
    groupRef.current.visible = !cutaway || dot >= 0;
  });

  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(len, 0);
    for (let i = profile.length - 1; i >= 0; i--) {
      shape.lineTo(profile[i].x, profile[i].h);
    }
    shape.closePath();

    for (const op of openings) {
      const ox1 = Math.max(0.02, op.offsetMeters);
      const ox2 = Math.min(len - 0.02, op.offsetMeters + op.widthMeters);
      if (ox2 <= ox1) continue;

      // keep the hole below the lowest wall height above it
      const above = profile
        .filter((p) => p.x >= ox1 && p.x <= ox2)
        .map((p) => p.h);
      for (const x of [ox1, ox2]) {
        for (let i = 0; i < profile.length - 1; i++) {
          const p = profile[i];
          const q = profile[i + 1];
          if (q.x > p.x && x >= p.x && x <= q.x) {
            above.push(p.h + ((q.h - p.h) * (x - p.x)) / (q.x - p.x));
          }
        }
      }

      const sill = op.type === "window" ? (op.sillHeightMeters ?? 0.9) : 0;
      const oy1 = Math.max(0.001, sill);
      const oy2 = Math.min(Math.min(...above) - 0.05, sill + op.heightMeters);
      if (oy2 <= oy1) continue;

      const hole = new THREE.Path();
      hole.moveTo(ox1, oy1);
      hole.lineTo(ox2, oy1);
      hole.lineTo(ox2, oy2);
      hole.lineTo(ox1, oy2);
      hole.closePath();
      shape.holes.push(hole);
    }

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: WALL_THICKNESS,
      bevelEnabled: false,
    });
    geom.translate(-len / 2, 0, -WALL_THICKNESS / 2);

    // move the two ends so the wall meets its neighbours
    const startJoin = wallJoin(wall, walls, true);
    const endJoin = wallJoin(wall, walls, false);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (startJoin && Math.abs(x + len / 2) < 0.001) {
        pos.setX(i, startJoin(z) - len / 2);
      } else if (endJoin && Math.abs(x - len / 2) < 0.001) {
        pos.setX(i, endJoin(z) - len / 2);
      }
    }
    geom.computeVertexNormals();
    return geom;
  }, [wall, walls, len, profile, openings]);

  return (
    <group ref={groupRef} position={[midX, 0, midZ]} rotation={[0, -angle, 0]}>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial color={wallColor} roughness={0.85} flatShading />
      </mesh>

      {/* Design Editor panels, fluted wallpanels, mouldings & textures */}
      {designWall &&
        designWall.points.length >= 3 &&
        (() => {
          const minX = Math.min(...designWall.points.map((p) => p.x));
          const maxX = Math.max(...designWall.points.map((p) => p.x));
          const maxY = Math.max(...designWall.points.map((p) => p.y));
          const spanX = Math.max(1, maxX - minX);
          const surfaceZ = innerSign * (WALL_THICKNESS / 2 + 0.003);

          // the design covers the INSIDE face: from corner to inside corner
          const face = surfaceZ > 0 ? WALL_THICKNESS / 2 : -WALL_THICKNESS / 2;
          const from = wallJoin(wall, walls, true)?.(face) ?? 0;
          const to = wallJoin(wall, walls, false)?.(face) ?? len;
          const faceLen = to - from;
          /** design x -> wall x, with "left" as seen from inside the room */
          const toWallX = (px: number) => {
            const d = ((px - minX) / spanX) * faceLen;
            return (innerSign > 0 ? from + d : to - d) - len / 2;
          };

          return (
            <>
              {designWall.designAreas.map((area) => {
                const wMeters = (area.width / spanX) * faceLen;
                const hMeters = area.height / SCALE;
                const cx = toWallX(area.x + area.width / 2);
                const cy =
                  (maxY - (area.y + area.height)) / SCALE + hMeters / 2;
                const product = products.find((p) => p.id === area.productId);
                const pName = (product?.name || "").toLowerCase();
                const pCat = (product?.category || "").toLowerCase();
                const colorOrUrl =
                  area.customColor || product?.color || "#cbd5e1";

                // Same tile size (metres) and starting corner as the 2D editor
                const tileW = product?.width || 1;
                const tileH = product?.height || 1;
                const { patternOffsetX, patternOffsetY } = area as {
                  patternOffsetX?: number;
                  patternOffsetY?: number;
                };
                const tiling: Tiling = {
                  repeatX: area.width / SCALE / tileW,
                  repeatY: hMeters / tileH,
                  offsetX: (area.x - (patternOffsetX ?? minX)) / SCALE / tileW,
                  offsetY:
                    ((patternOffsetY ?? maxY) - (area.y + area.height)) /
                    SCALE /
                    tileH,
                };

                const isFluted =
                  pName.includes("wallpanel") || pCat.includes("wallpanel");
                const isMoulding =
                  pName.includes("moulding") ||
                  pName.includes("lis") ||
                  pName.includes("lit");

                // only the 30 cm wallpanel has the flat grooved design
                const isPanel30 =
                  isFluted &&
                  (Math.abs((product?.width ?? 0) - 0.3) < 0.005 ||
                    /(^|\D)30(\D|$)/.test(pName));

                if (isPanel30) {
                  return (
                    <GroovedPanel3D
                      key={area.id}
                      x={cx}
                      y={cy}
                      z={surfaceZ + innerSign * 0.002}
                      width={wMeters}
                      height={hMeters}
                      colorOrUrl={colorOrUrl}
                      innerSign={innerSign}
                      tiling={tiling}
                    />
                  );
                }

                if (isFluted) {
                  return (
                    <FlutedPanel3D
                      key={area.id}
                      x={cx}
                      y={cy}
                      z={surfaceZ}
                      width={wMeters}
                      height={hMeters}
                      colorOrUrl={colorOrUrl}
                      innerSign={innerSign}
                      tiling={tiling}
                    />
                  );
                }

                const depth = isMoulding ? 0.016 : 0.004;
                return (
                  <mesh
                    key={area.id}
                    position={[cx, cy, surfaceZ + innerSign * (depth / 2)]}
                    castShadow
                    receiveShadow
                  >
                    <boxGeometry args={[wMeters, hMeters, depth]} />
                    <PanelMaterial
                      colorOrUrl={colorOrUrl}
                      {...tiling}
                      roughness={isMoulding ? 0.65 : 0.8}
                    />
                  </mesh>
                );
              })}

              {/* Moulding / List elements */}
              {designWall.lists?.map((list) => {
                const x1m = toWallX(list.x1);
                const x2m = toWallX(list.x2);
                const y1m = (maxY - list.y1) / SCALE;
                const y2m = (maxY - list.y2) / SCALE;
                const segLen = Math.hypot(x2m - x1m, y2m - y1m);
                if (segLen < 0.01) return null;
                const rotZ = Math.atan2(y2m - y1m, x2m - x1m);
                const product = products.find((p) => p.id === list.productId);

                // look for a moulding that meets this one at each end
                const sideAt = (px: number, py: number) => {
                  const near = (ax: number, ay: number) =>
                    Math.hypot(ax - px, ay - py) / SCALE < 0.01;
                  for (const other of designWall.lists ?? []) {
                    if (other.id === list.id) continue;
                    const atStart = near(other.x1, other.y1);
                    if (!atStart && !near(other.x2, other.y2)) continue;
                    const dx =
                      toWallX(atStart ? other.x2 : other.x1) - toWallX(px);
                    const dy = (py - (atStart ? other.y2 : other.y1)) / SCALE;
                    const across = -Math.sin(rotZ) * dx + Math.cos(rotZ) * dy;
                    if (Math.abs(across) > 0.01) return Math.sign(across);
                  }
                  return 0;
                };

                // product.width is already in metres, as in the 2D editor
                const thickness = product?.width || 0.04;
                const colorOrUrl =
                  list.customColor || product?.color || "#e2e8f0";

                return (
                  <MouldingStrip3D
                    key={list.id}
                    x={(x1m + x2m) / 2}
                    y={(y1m + y2m) / 2}
                    z={surfaceZ}
                    length={segLen}
                    width={thickness}
                    rotZ={rotZ}
                    colorOrUrl={colorOrUrl}
                    innerSign={innerSign}
                    startSide={sideAt(list.x1, list.y1)}
                    endSide={sideAt(list.x2, list.y2)}
                  />
                );
              })}
            </>
          );
        })()}

      {/* Glass panes for windows */}
      {openings
        .filter((o) => o.type === "window")
        .map((op) => {
          const sill = op.sillHeightMeters ?? 0.9;
          const cx = op.offsetMeters + op.widthMeters / 2 - len / 2;
          const cy = sill + op.heightMeters / 2;
          return (
            <mesh key={op.id} position={[cx, cy, 0]}>
              <boxGeometry args={[op.widthMeters, op.heightMeters, 0.02]} />
              <meshStandardMaterial
                color="#bae6fd"
                transparent
                opacity={0.45}
                roughness={0.1}
                metalness={0.1}
              />
            </mesh>
          );
        })}
    </group>
  );
}

function CameraCulledSlab({
  geometry,
  color,
  position = [0, 0, 0],
  hideWhenAboveY,
  hideWhenBelowY,
  flatShading = false,
}: {
  geometry: THREE.BufferGeometry;
  color: string;
  position?: [number, number, number];
  hideWhenAboveY?: number;
  hideWhenBelowY?: number;
  flatShading?: boolean;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    if (!meshRef.current) return;
    let visible = true;
    if (hideWhenAboveY !== undefined && camera.position.y > hideWhenAboveY) {
      visible = false;
    }
    if (hideWhenBelowY !== undefined && camera.position.y < hideWhenBelowY) {
      visible = false;
    }
    meshRef.current.visible = visible;
  });

  return (
    <mesh ref={meshRef} geometry={geometry} position={position} receiveShadow>
      <meshStandardMaterial
        color={color}
        roughness={0.9}
        side={THREE.DoubleSide}
        flatShading={flatShading}
      />
    </mesh>
  );
}
/** Soft light that only shines downward. No mesh, so only the light is seen */
function DownLight({ x, y, z }: { x: number; y: number; z: number }) {
  const [target] = useState(() => new THREE.Object3D());

  return (
    <>
      {/* the point on the floor that the light aims at */}
      <primitive object={target} position={[x, 0, z]} />
      <spotLight
        position={[x, y, z]}
        target={target}
        color="#ffe8c2"
        intensity={2} // brightness
        angle={Math.PI / 2.4}
        penumbra={1} // 1 = softest edge
        distance={y + 1.5}
        decay={1.5}
      />
    </>
  );
}

/** True for anything that is a lamp, judged by its category or name */
function isLamp(f: FloorPlanFurniture) {
  const { category, name } = f as { category?: string; name?: string };
  return /lamp|light/i.test(`${category ?? ""} ${name ?? ""}`);
}

export default function Room3DViewer({
  walls,
  openings,
  designWalls = [],
  furniture = [],
  onMoveFurniture,
  onUpdateFurniture,
}: Room3DViewerProps) {
  const products = useCanvasStore((s) => s.products);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [wallColor, setWallColor] = useState("#faf7f2");
  const [floorColor, setFloorColor] = useState("#efeae2");
  const [ceilingColor, setCeilingColor] = useState("#ffffff");
  const [showCeiling, setShowCeiling] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [cutaway, setCutaway] = useState(true);

  const bounds = useMemo(() => {
    if (walls.length === 0) {
      return { cx: 0, cz: 0, size: 6 };
    }
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const w of walls) {
      minX = Math.min(minX, w.x1, w.x2);
      maxX = Math.max(maxX, w.x1, w.x2);
      minZ = Math.min(minZ, w.y1, w.y2);
      maxZ = Math.max(maxZ, w.y1, w.y2);
    }
    return {
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      size: Math.max(maxX - minX, maxZ - minZ, 4),
    };
  }, [walls]);

  // ONE SOURCE OF TRUTH: one roof shape is used by every wall and the ceiling
  const { wallProfiles, ceilingGeometry, floorGeometry } = useMemo(() => {
    const profiles = new Map<string, ProfilePoint[]>();
    if (walls.length === 0) {
      return {
        wallProfiles: profiles,
        ceilingGeometry: null as THREE.BufferGeometry | null,
        floorGeometry: null as THREE.BufferGeometry | null,
      };
    }

    const profileOf = (w: FloorPlanWall) => {
      const len = wallLengthMeters(w);
      const profile = extractTopProfile(
        designWalls.find((d) => d.name === w.name && d.type === "wall"),
        len,
        w.heightMeters || 3,
      );
      // same left/right as the Design Editor when seen from inside
      return insideSign(w, walls, { x: bounds.cx, z: bounds.cz }) > 0
        ? profile
        : profile.map((p) => ({ x: len - p.x, h: p.h })).reverse();
    };

    // main wall = first wall whose top is not flat
    const mainWall =
      walls.find((w) => {
        const hs = profileOf(w).map((p) => p.h);
        return Math.max(...hs) - Math.min(...hs) > 0.05;
      }) ?? walls[0];

    const mainLen = wallLengthMeters(mainWall) || 1;
    const ux = (mainWall.x2 - mainWall.x1) / mainLen;
    const uz = (mainWall.y2 - mainWall.y1) / mainLen;
    /** position of a floor point measured along the main wall */
    const sOf = (x: number, z: number) =>
      (x - mainWall.x1) * ux + (z - mainWall.y1) * uz;

    const segs = toSegments(profileOf(mainWall));
    for (const w of walls) profiles.set(w.id, wallProfile(w, segs, sOf));

    let cGeom: THREE.BufferGeometry | null = null;
    let fGeom: THREE.BufferGeometry | null = null;
    if (walls.length >= 3) {
      const corners = roomCorners(walls);
      cGeom = buildCeiling(corners, segs, sOf);

      const shape = new THREE.Shape(
        corners.map((p) => new THREE.Vector2(p.x, -p.z)),
      );
      fGeom = new THREE.ShapeGeometry(shape);
      fGeom.rotateX(-Math.PI / 2);
    }

    return {
      wallProfiles: profiles,
      ceilingGeometry: cGeom,
      floorGeometry: fGeom,
    };
  }, [walls, designWalls, bounds]);

  if (walls.length === 0) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#fdfbf7] text-slate-500 p-6 text-center">
        <p className="text-sm font-bold text-slate-700">
          Belum ada dinding di Denah 2D
        </p>
        <p className="text-xs mt-1 max-w-xs">
          Silakan gambar dinding terlebih dahulu di tab{" "}
          <span className="font-semibold text-[#7B6DED]">Denah 2D</span> untuk
          melihat tampilan 3D ruangan.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-slate-900">
      {/* Top-left 3D controls */}
      <div className="absolute top-3 left-3 z-10 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-2 shadow-sm flex flex-wrap items-center gap-3 text-xs text-slate-700">
        {/* <span className="font-bold text-[#7B6DED]">Tampilan 3D</span>
        <span className="text-slate-300">|</span> */}
        {/* <label className="flex items-center gap-1.5 cursor-pointer">
          <span>Dinding:</span>
          <input
            type="color"
            value={wallCol or}
            onChange={(e) => setWallColor(e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0 p-0"
          />
        </label> */}
        <label className="flex items-center gap-1.5 cursor-pointer">
          <span>Lantai:</span>
          <input
            type="color"
            value={floorColor}
            onChange={(e) => setFloorColor(e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0 p-0"
          />
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <span>Plafon:</span>
          <input
            type="color"
            value={ceilingColor}
            onChange={(e) => setCeilingColor(e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0 p-0"
          />
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={showCeiling}
            onChange={(e) => setShowCeiling(e.target.checked)}
          />
          <span>Plafon</span>
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={showGrid}
            onChange={(e) => setShowGrid(e.target.checked)}
          />
          <span>Grid</span>
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={cutaway}
            onChange={(e) => setCutaway(e.target.checked)}
          />
          <span>Sembunyikan dinding depan</span>
        </label>
      </div>

      {/* Bottom-left minimalist snapshot button (model only, no UI/toolbar) */}
      <button
        type="button"
        onClick={() => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const dataUrl = canvas.toDataURL("image/png");
          const link = document.createElement("a");
          link.download = `room-3d-${Date.now()}.png`;
          link.href = dataUrl;
          link.click();
        }}
        className="absolute bottom-3 left-3 z-10 w-9 h-9 rounded-xl bg-white/95 hover:bg-white border border-slate-200 shadow-sm flex items-center justify-center text-slate-700 hover:text-[#7B6DED] transition-all"
        title="Ambil Snapshot 3D"
        aria-label="Ambil Snapshot 3D"
      >
        <Camera className="w-4 h-4" />
      </button>

      <Canvas
        shadows="soft"
        gl={{
          preserveDrawingBuffer: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        onCreated={({ gl }) => {
          canvasRef.current = gl.domElement;
        }}
        camera={{
          position: [
            bounds.cx + bounds.size * 0.9,
            bounds.size * 0.85,
            bounds.cz + bounds.size * 0.9,
          ],
          fov: 45,
        }}
      >
        <color attach="background" args={["#f7f5f0"]} />
        <hemisphereLight args={["#fffaf3", "#e7dfd5", 0.95]} />
        <directionalLight
          position={[bounds.cx + 6, 12, bounds.cz + 6]}
          intensity={0.6}
          color="#fff6ea"
        />
        <ContactShadows
          position={[bounds.cx, 0.003, bounds.cz]}
          opacity={0.28}
          scale={bounds.size * 2}
          blur={2.2}
          far={4}
          frames={1}
        />

        {/* Room Floor Slab (hidden when camera is below floor) */}
        {floorGeometry && (
          <CameraCulledSlab
            geometry={floorGeometry}
            color={floorColor}
            position={[0, 0.002, 0]}
            hideWhenBelowY={0}
          />
        )}

        {/* Room Ceiling (hidden when camera is above ceiling) */}
        {showCeiling && ceilingGeometry && (
          <CameraCulledSlab
            geometry={ceilingGeometry}
            color={ceilingColor}
            hideWhenAboveY={Math.max(
              ...Array.from(wallProfiles.values())
                .flat()
                .map((p) => p.h),
              3,
            )}
            flatShading
          />
        )}
        {showGrid && (
          <Grid
            position={[bounds.cx, 0.001, bounds.cz]}
            args={[bounds.size * 2.5, bounds.size * 2.5]}
            cellSize={0.5}
            cellColor="#cbd5e1"
            sectionSize={1}
            sectionColor="#94a3b8"
          />
        )}

        {/* Walls */}
        {walls.map((w) => (
          <WallMesh
            key={w.id}
            wall={w}
            walls={walls}
            openings={openings.filter((o) => o.wallId === w.id)}
            wallColor={wallColor}
            profile={wallProfiles.get(w.id)!}
            designWall={designWalls.find(
              (dw) => dw.name === w.name && dw.type === "wall",
            )}
            products={products}
            roomCenter={{ x: bounds.cx, z: bounds.cz }}
            cutaway={cutaway}
          />
        ))}

        {/* Droplights: soft downward light only */}
        {furniture.filter(isLamp).map((lamp) => {
          const ceilingY = Math.max(
            ...Array.from(wallProfiles.values())
              .flat()
              .map((p) => p.h),
            3,
          );
          return (
            <DownLight
              key={`lamp-light-${lamp.id}`}
              x={lamp.x}
              y={Math.max(1.5, ceilingY - 0.05)}
              z={lamp.y}
            />
          );
        })}

        {/* Furniture without lamps */}
        <FurnitureLayer
          furniture={furniture.filter((f) => !isLamp(f))}
          walls={walls}
          wallProfiles={wallProfiles}
          inwardSign={(w) =>
            insideSign(w, walls, { x: bounds.cx, z: bounds.cz })
          }
          onUpdate={onUpdateFurniture}
          onMove={onMoveFurniture}
        />

        <OrbitControls makeDefault target={[bounds.cx, 1.2, bounds.cz]} />
      </Canvas>
    </div>
  );
}
