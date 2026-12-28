"use client";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ThreeEvent, useThree } from "@react-three/fiber";
import { Edges, Html, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { FloorPlanWall, FloorPlanFurniture } from "./FloorPlanEditor";

/** x / y = floor position (same as the 2D plan), elevationMeters = bottom above floor */
export type PlacedFurniture = FloorPlanFurniture & {
  elevationMeters?: number;
  wallId?: string | null;
};

export type FurniturePatch = {
  x: number;
  y: number;
  elevationMeters: number;
  rotationDeg: number;
  wallId: string | null;
  // only sent when the item is resized
  widthMeters?: number;
  heightMeters?: number;
  lengthMeters?: number;
};

type ProfilePoint = { x: number; h: number };

/** The inside face of one wall */
export type Face = {
  id: string;
  ax: number; // start point on the inner face
  az: number;
  ux: number; // direction along the wall
  uz: number;
  nx: number; // direction into the room
  nz: number;
  len: number;
  profile: ProfilePoint[];
};

const WALL_THICKNESS = 0.12;
const FLOOR_SNAP = 0.15; // lower than this = standing on the floor
const WALL_SNAP = 0.2; // closer than this = pulled against the wall
const MOVE_STEP = 0.1;
const ROTATE_STEP = 15;

const clamp = (v: number, lo: number, hi: number) =>
  hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));

/** Same angles as before: 3D models are turned 90 degrees, plain boxes are not */
/** rotationDeg means the same as in the 2D plan, for models and boxes */
const yawOf = (_item: PlacedFurniture, rotationDeg: number) =>
  (-rotationDeg * Math.PI) / 180;

/** Rotation that turns the front of an item (+Z) into the room */
const faceRoomDeg = (_item: PlacedFurniture, f: Face) => {
  const deg = -(Math.atan2(f.nx, f.nz) * 180) / Math.PI;
  return Math.round(((deg % 360) + 360) % 360);
};

/** Half the size of the rotated footprint, measured along direction (dx, dz) */
function halfExtent(
  item: PlacedFurniture,
  deg: number,
  dx: number,
  dz: number,
) {
  const a = yawOf(item, deg);
  return (
    (Math.abs(Math.cos(a) * dx - Math.sin(a) * dz) * item.widthMeters +
      Math.abs(Math.sin(a) * dx + Math.cos(a) * dz) * item.lengthMeters) /
    2
  );
}

/** Lowest roof height of a wall between two positions along it */
function topBetween(profile: ProfilePoint[], from: number, to: number) {
  let low = Infinity;
  for (let i = 0; i < profile.length - 1; i++) {
    const p = profile[i];
    const q = profile[i + 1];
    const a = Math.max(from, p.x);
    const b = Math.min(to, q.x);
    if (b < a || q.x - p.x < 0.001) continue;
    for (const s of [a, b]) {
      low = Math.min(low, p.h + ((q.h - p.h) * (s - p.x)) / (q.x - p.x));
    }
  }
  return Number.isFinite(low) ? low : 3;
}

/** Where a floor point is, measured from a wall face */
function measure(f: Face, x: number, z: number) {
  return {
    along: (x - f.ax) * f.ux + (z - f.az) * f.uz,
    dist: (x - f.ax) * f.nx + (z - f.az) * f.nz,
  };
}

/**
 * The one rule for placement: furniture is on the floor or against a wall,
 * never floating and never inside a wall.
 * forceWall: the wall the pointer is on. from: previous position (for nudges).
 */
export function snapFurniture(
  item: PlacedFurniture,
  want: { x: number; z: number; h: number; deg: number },
  faces: Face[],
  forceWall?: Face | null,
  from?: { x: number; z: number },
  magnet = true, // false: only fix floating / overlapping
): FurniturePatch {
  let { x, z } = want;
  const deg = want.deg;
  let h = want.h < FLOOR_SNAP ? 0 : want.h;

  // closest wall, by the gap between the furniture and the wall face
  const gapTo = (f: Face, px: number, pz: number) => {
    const m = measure(f, px, pz);
    const outside = Math.max(0, -m.along, m.along - f.len);
    return Math.hypot(m.dist - halfExtent(item, deg, f.nx, f.nz), outside);
  };
  let wall = forceWall ?? null;
  if (!wall) {
    let best: Face | null = null;
    for (const f of faces) {
      if (!best || gapTo(f, x, z) < gapTo(best, x, z)) best = f;
    }
    if (best) {
      const gap = gapTo(best, x, z);
      // when nudging away from a wall, do not pull the item back
      const leaving = from && gap > gapTo(best, from.x, from.z) + 0.001;
      // above the floor it MUST be on a wall
      if (h > 0 || (magnet && gap <= WALL_SNAP && !leaving)) wall = best;
    }
  }

  /** put the back of the item flat against a wall */
  const attach = (f: Face) => {
    const half = halfExtent(item, deg, f.ux, f.uz);
    const depth = halfExtent(item, deg, f.nx, f.nz);
    const along = clamp(measure(f, x, z).along, half, f.len - half);
    x = f.ax + f.ux * along + f.nx * depth;
    z = f.az + f.uz * along + f.nz * depth;
  };
  if (wall) attach(wall);

  // corners: stay out of (or stick to) the other walls too
  for (const f of faces) {
    if (f === wall) continue;
    const m = measure(f, x, z);
    const half = halfExtent(item, deg, f.ux, f.uz);
    const depth = halfExtent(item, deg, f.nx, f.nz);
    if (m.along <= -half + 0.01 || m.along >= f.len + half - 0.01) continue;
    const gap = m.dist - depth;
    const leaving =
      from && gap > measure(f, from.x, from.z).dist - depth + 0.001;
    const overlapping = gap < 0 && m.dist > -depth - 0.3;
    const close = magnet && gap >= 0 && gap <= WALL_SNAP && !leaving;
    if (overlapping || close) {
      x -= f.nx * gap;
      z -= f.nz * gap;
    }
  }

  // stay under the roof
  const host = wall;
  if (host) {
    const half = halfExtent(item, deg, host.ux, host.uz);
    const along = measure(host, x, z).along;
    const top = topBetween(host.profile, along - half, along + half);
    h = clamp(h, 0, Math.max(0, top - item.heightMeters));
  } else {
    h = 0;
  }

  return {
    x: Number(x.toFixed(3)),
    y: Number(z.toFixed(3)),
    elevationMeters: Number(h.toFixed(3)),
    rotationDeg: deg,
    wallId: wall?.id ?? null,
  };
}

/** Point-in-room test that works with walls in any order */
function insideRoom(walls: FloorPlanWall[], x: number, z: number) {
  let inside = false;
  for (const w of walls) {
    if (w.y1 > z !== w.y2 > z) {
      if (x < w.x1 + ((w.x2 - w.x1) * (z - w.y1)) / (w.y2 - w.y1)) {
        inside = !inside;
      }
    }
  }
  return inside;
}

/** What is under the pointer: the floor, or the inside face of a wall */
function pick(ray: THREE.Ray, faces: Face[], walls: FloorPlanWall[]) {
  const o = ray.origin;
  const d = ray.direction;
  let best: {
    t: number;
    x: number;
    z: number;
    h: number;
    face: Face | null;
  } | null = null;

  if (d.y < -0.0001) {
    const t = -o.y / d.y;
    const x = o.x + d.x * t;
    const z = o.z + d.z * t;
    if (t > 0 && (walls.length < 3 || insideRoom(walls, x, z))) {
      best = { t, x, z, h: 0, face: null };
    }
  }
  for (const f of faces) {
    const facing = d.x * f.nx + d.z * f.nz;
    if (facing >= -0.0001) continue; // only the side we can see into
    const t = ((f.ax - o.x) * f.nx + (f.az - o.z) * f.nz) / facing;
    if (t <= 0 || (best && t >= best.t)) continue;
    const x = o.x + d.x * t;
    const h = o.y + d.y * t;
    const z = o.z + d.z * t;
    const { along } = measure(f, x, z);
    if (along < 0 || along > f.len || h < 0) continue;
    if (h > topBetween(f.profile, along, along)) continue;
    best = { t, x, z, h, face: f };
  }
  return best;
}

/** GLB files need a 90 degree turn; do it BEFORE measuring and scaling */
const MODEL_TURN = Math.PI / 2;

function Model({ item }: { item: PlacedFurniture }) {
  const { scene } = useGLTF(item.modelUrl!);
  const { turned, scale, offset } = useMemo(() => {
    const turned = new THREE.Group();
    turned.add(scene.clone(true));
    turned.rotation.y = MODEL_TURN;

    // measured after the turn: X = width, Z = length
    const box = new THREE.Box3().setFromObject(turned);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const sx = size.x > 0.001 ? item.widthMeters / size.x : 1;
    const sy = size.y > 0.001 ? item.heightMeters / size.y : 1;
    const sz = size.z > 0.001 ? item.lengthMeters / size.z : 1;

    return {
      turned,
      scale: [sx, sy, sz] as [number, number, number],
      offset: [-center.x * sx, -box.min.y * sy, -center.z * sz] as [
        number,
        number,
        number,
      ],
    };
  }, [scene, item.widthMeters, item.heightMeters, item.lengthMeters]);

  // scale the outer group so it applies after the turn
  return (
    <group scale={scale} position={offset}>
      <primitive object={turned} />
    </group>
  );
}

/** Half-circle arrow shown when the pointer is at the side of an item */
const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    ["white' stroke-width='5", "black' stroke-width='2"]
      .map(
        (c) =>
          `<path stroke='${c}' d='M5 18a9 9 0 0 1 18 0M1.5 14.5L5 18.5l4-3.5M19 15l4 3.5 3.5-4'/>`,
      )
      .join("") +
    "</svg>",
)}") 14 14, grab`;

const EDGE_INSIDE = 18; // px inside the side of an item that rotates it
const EDGE_OUTSIDE = 16; // px outside of it
const ROTATE_SNAP = 5; // degrees
const HANDLE_RADIUS = 14; // px around a resize dot
const MIN_SIZE = 0.1; // metres
const MAX_SIZE = 6;

type Handle = "size" | "height" | "width" | "length";

const HANDLE_COLOR: Record<Handle, string> = {
  size: "#7B6DED", // all three together
  height: "#f59e0b",
  width: "#10b981",
  length: "#ef4444",
};

/** The resize dots: top corners (all), top sides (width / length), top middle */
function handlePoints(item: PlacedFurniture) {
  const w = item.widthMeters / 2;
  const l = item.lengthMeters / 2;
  const top = item.heightMeters;
  const corners = [-w, w].flatMap((x) =>
    [-l, l].map((z) => ({ kind: "size" as Handle, at: [x, top, z] as const })),
  );
  const sides = [-1, 1].flatMap((i) => [
    { kind: "width" as Handle, at: [i * w, top, 0] as const },
    { kind: "length" as Handle, at: [0, top, i * l] as const },
  ]);
  return [
    ...corners,
    ...sides,
    { kind: "height" as Handle, at: [0, top, 0] as const },
  ];
}

/** Screen rectangle and centre of an item, in browser pixels */
function screenBox(item: PlacedFurniture, camera: THREE.Camera, rect: DOMRect) {
  const a = yawOf(item, item.rotationDeg);
  const h = item.elevationMeters ?? 0;
  const toScreen = (lx: number, y: number, lz: number) => {
    const v = new THREE.Vector3(
      item.x + Math.cos(a) * lx + Math.sin(a) * lz,
      y,
      item.y - Math.sin(a) * lx + Math.cos(a) * lz,
    ).project(camera);
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
      z: v.z,
    };
  };
  const corners = [-1, 1].flatMap((i) =>
    [0, 1].flatMap((j) =>
      [-1, 1].map((k) =>
        toScreen(
          (i * item.widthMeters) / 2,
          h + j * item.heightMeters,
          (k * item.lengthMeters) / 2,
        ),
      ),
    ),
  );
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
    center: toScreen(0, h + item.heightMeters / 2, 0),
    behind: corners.some((c) => c.z > 1),
  };
}

type Step = {
  id: string;
  before: FurniturePatch;
  after: FurniturePatch;
  gesture: (() => void) | null;
};
const HISTORY_LIMIT = 100;

interface FurnitureLayerProps {
  furniture: PlacedFurniture[];
  walls: FloorPlanWall[];
  wallProfiles: Map<string, ProfilePoint[]>;
  /** +1 / -1: which side of the wall the room is on */
  inwardSign: (wall: FloorPlanWall) => number;
  onUpdate?: (id: string, patch: FurniturePatch) => void;
  onMove?: (id: string, x: number, y: number) => void;
}

export default function FurnitureLayer({
  furniture,
  walls,
  wallProfiles,
  inwardSign,
  onUpdate,
  onMove,
}: FurnitureLayerProps) {
  const { camera, gl } = useThree();
  const controls = useThree((s) => s.controls) as unknown as {
    enabled: boolean;
  } | null;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // used only when the parent does not save the changes itself
  const [local, setLocal] = useState<Record<string, FurniturePatch>>({});
  const stopDrag = useRef<(() => void) | null>(null);

  const faces: Face[] = walls.flatMap((w) => {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (len < 0.01) return [];
    const ux = (w.x2 - w.x1) / len;
    const uz = (w.y2 - w.y1) / len;
    const sign = inwardSign(w);
    const nx = -uz * sign;
    const nz = ux * sign;
    return [
      {
        id: w.id,
        ax: w.x1 + (nx * WALL_THICKNESS) / 2,
        az: w.y1 + (nz * WALL_THICKNESS) / 2,
        ux,
        uz,
        nx,
        nz,
        len,
        profile: wallProfiles.get(w.id) ?? [
          { x: 0, h: w.heightMeters || 3 },
          { x: len, h: w.heightMeters || 3 },
        ],
      },
    ];
  });

  // every item is snapped before it is drawn, so nothing can float
  const items = furniture.map((f) => {
    const item: PlacedFurniture = { ...f, ...local[f.id] };
    const saved = faces.find((face) => face.id === item.wallId);
    const h = item.elevationMeters ?? 0;
    const onSaved =
      saved &&
      Math.abs(
        measure(saved, item.x, item.y).dist -
          halfExtent(item, item.rotationDeg, saved.nx, saved.nz),
      ) < 0.02;
    const patch = snapFurniture(
      item,
      { x: item.x, z: item.y, h, deg: item.rotationDeg },
      faces,
      onSaved ? saved : null,
      undefined,
      false, // a magnet here would undo a small nudge away from a wall
    );
    return { ...item, ...patch } as PlacedFurniture & FurniturePatch;
  });
  const selected = items.find((i) => i.id === selectedId);

  const apply = (id: string, patch: FurniturePatch) => {
    if (onUpdate) onUpdate(id, patch);
    else {
      setLocal((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
      onMove?.(id, patch.x, patch.y);
    }
  };

  /** the item whose left or right side is under the pointer */
  const rotateTarget = (cx: number, cy: number, touch: boolean) => {
    const rect = gl.domElement.getBoundingClientRect();
    let found: (typeof items)[number] | null = null;
    let depth = Infinity;
    for (const item of items) {
      const b = screenBox(item, camera, rect);
      if (b.behind || cy < b.top || cy > b.bottom) continue;
      // small items keep a middle part for moving
      const inside = Math.min(EDGE_INSIDE, (b.right - b.left) * 0.2);
      const outside = touch ? EDGE_OUTSIDE * 2 : EDGE_OUTSIDE;
      const atLeft = cx >= b.left - outside && cx <= b.left + inside;
      const atRight = cx >= b.right - inside && cx <= b.right + outside;
      if ((atLeft || atRight) && b.center.z < depth) {
        found = item;
        depth = b.center.z;
      }
    }
    return found;
  };

  const startRotate = (item: (typeof items)[number], ev: PointerEvent) => {
    setSelectedId(item.id);
    stopDrag.current?.();
    if (controls) controls.enabled = false;

    const { center } = screenBox(
      item,
      camera,
      gl.domElement.getBoundingClientRect(),
    );
    const angleOf = (e: PointerEvent) =>
      (Math.atan2(e.clientY - center.y, e.clientX - center.x) * 180) / Math.PI;
    const startAngle = angleOf(ev);
    const face = faces.find((f) => f.id === item.wallId);

    const onPointerMove = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      const turned = item.rotationDeg + angleOf(e) - startAngle;
      const deg =
        (((Math.round(turned / ROTATE_SNAP) * ROTATE_SNAP) % 360) + 360) % 360;
      commit(
        item.id,
        snapFurniture(
          item,
          { x: item.x, z: item.y, h: item.elevationMeters, deg },
          faces,
          face,
        ),
      );
    };
    const end = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (controls) controls.enabled = true;
      stopDrag.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    stopDrag.current = end;
  };

  /** the resize dot of the selected item under the pointer */
  const handleAt = (cx: number, cy: number, touch: boolean) => {
    if (!selected) return null;
    const rect = gl.domElement.getBoundingClientRect();
    const a = yawOf(selected, selected.rotationDeg);
    let found: ReturnType<typeof handlePoints>[number] | null = null;
    let best = touch ? HANDLE_RADIUS * 1.8 : HANDLE_RADIUS;
    for (const handle of handlePoints(selected)) {
      const [x, y, z] = handle.at;
      const v = new THREE.Vector3(
        selected.x + Math.cos(a) * x + Math.sin(a) * z,
        selected.elevationMeters + y,
        selected.y - Math.sin(a) * x + Math.cos(a) * z,
      ).project(camera);
      const d = Math.hypot(
        rect.left + ((v.x + 1) / 2) * rect.width - cx,
        rect.top + ((1 - v.y) / 2) * rect.height - cy,
      );
      if (d < best) {
        best = d;
        found = handle;
      }
    }
    return found;
  };

  /** how the dot's outward direction looks on screen, in pixels per metre */
  const screenAxis = (
    item: PlacedFurniture,
    handle: ReturnType<typeof handlePoints>[number],
  ) => {
    const a = yawOf(item, item.rotationDeg);
    const isWidth = handle.kind === "width";
    const sign = Math.sign(isWidth ? handle.at[0] : handle.at[2]);
    // the same direction on the floor
    const wx = sign * (isWidth ? Math.cos(a) : Math.sin(a));
    const wz = sign * (isWidth ? -Math.sin(a) : Math.cos(a));
    const rect = gl.domElement.getBoundingClientRect();
    const from = screenBox(item, camera, rect).center;
    const to = screenBox(
      { ...item, x: item.x + wx, y: item.y + wz },
      camera,
      rect,
    ).center;
    return { wx, wz, sx: to.x - from.x, sy: to.y - from.y };
  };

  const startResize = (
    item: (typeof items)[number],
    handle: ReturnType<typeof handlePoints>[number],
    ev: PointerEvent,
  ) => {
    const { kind } = handle;
    stopDrag.current?.();
    if (controls) controls.enabled = false;

    const rect = gl.domElement.getBoundingClientRect();
    const { center } = screenBox(item, camera, rect);
    const distance = (e: PointerEvent) =>
      Math.hypot(e.clientX - center.x, e.clientY - center.y);
    const startDistance = Math.max(20, distance(ev));
    // how many screen pixels one metre of height takes
    const lift = screenBox(
      { ...item, elevationMeters: item.elevationMeters + 1 },
      camera,
      rect,
    ).center;
    const pxPerMeter = Math.max(40, center.y - lift.y);

    const face = faces.find((f) => f.id === item.wallId);
    const roof = Math.max(
      ...(face ? [face] : faces).flatMap((f) => f.profile.map((p) => p.h)),
      item.heightMeters,
    );
    const size = [item.widthMeters, item.heightMeters, item.lengthMeters];
    // limits for the whole size, so the proportions never change
    const minScale = Math.min(1, MIN_SIZE / Math.min(...size));
    const maxScale = Math.max(
      1,
      Math.min(MAX_SIZE / Math.max(...size), roof / item.heightMeters),
    );
    const round = (v: number) => Number(v.toFixed(2));
    const axis = screenAxis(item, handle);
    // never divide by almost zero when the axis points at the camera
    const axisLength = Math.max(axis.sx ** 2 + axis.sy ** 2, 40 ** 2);

    const onPointerMove = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      let next: PlacedFurniture;
      let x = item.x;
      let z = item.y;
      if (kind === "width" || kind === "length") {
        const key = kind === "width" ? "widthMeters" : "lengthMeters";
        const moved =
          ((e.clientX - ev.clientX) * axis.sx +
            (e.clientY - ev.clientY) * axis.sy) /
          axisLength;
        const value = round(clamp(item[key] + moved, MIN_SIZE, MAX_SIZE));
        next = { ...item, [key]: value };
        // the opposite side stays where it is
        x += (axis.wx * (value - item[key])) / 2;
        z += (axis.wz * (value - item[key])) / 2;
      } else if (kind === "size") {
        const k = clamp(distance(e) / startDistance, minScale, maxScale);
        next = {
          ...item,
          widthMeters: round(item.widthMeters * k),
          heightMeters: round(item.heightMeters * k),
          lengthMeters: round(item.lengthMeters * k),
        };
      } else {
        const h = item.heightMeters + (ev.clientY - e.clientY) / pxPerMeter;
        next = { ...item, heightMeters: round(clamp(h, MIN_SIZE, roof)) };
      }
      commit(item.id, {
        ...snapFurniture(
          next,
          {
            x,
            z,
            h: item.elevationMeters,
            deg: item.rotationDeg,
          },
          faces,
          face,
        ),
        widthMeters: next.widthMeters,
        heightMeters: next.heightMeters,
        lengthMeters: next.lengthMeters,
      });
    };
    const end = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (controls) controls.enabled = true;
      stopDrag.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    stopDrag.current = end;
  };

  const cursorFor = (handle: ReturnType<typeof handlePoints>[number]) => {
    if (handle.kind === "size") return "nwse-resize";
    if (handle.kind === "height" || !selected) return "ns-resize";
    const { sx, sy } = screenAxis(selected, handle);
    return Math.abs(sx) > Math.abs(sy) ? "ew-resize" : "ns-resize";
  };

  // cursor, rotating from the side, and deselecting on an outside click
  const furnitureEvent = useRef<PointerEvent | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = gl.domElement;
    canvas.style.touchAction = "none"; // stop the page scrolling while dragging

    const hover = (e: PointerEvent) => {
      if (stopDrag.current || e.buttons) return;
      const onCanvas = e.target === canvas;
      const handle = onCanvas ? handleAt(e.clientX, e.clientY, false) : null;
      const target = onCanvas && rotateTarget(e.clientX, e.clientY, false);
      canvas.style.cursor = handle
        ? cursorFor(handle)
        : target
          ? ROTATE_CURSOR
          : "";
    };
    // runs before the camera controls, so they do not move while rotating
    const downFirst = (e: PointerEvent) => {
      press.current = null;
      // a second finger (pinch zoom) stops the current drag
      if (!e.isPrimary) {
        stopDrag.current?.();
        return;
      }
      if (e.target !== canvas || e.button !== 0) return;
      const touch = e.pointerType === "touch";
      // resize dots come before the rotate area
      const handle = handleAt(e.clientX, e.clientY, touch);
      const target = handle
        ? selected
        : rotateTarget(e.clientX, e.clientY, touch);
      if (!target) return;
      e.stopPropagation();
      e.preventDefault();
      if (handle) {
        canvas.style.cursor = cursorFor(handle);
        startResize(target, handle, e);
      } else {
        canvas.style.cursor = ROTATE_CURSOR;
        startRotate(target, e);
      }
    };
    // runs after the furniture had its chance to take the press
    const downLast = (e: PointerEvent) => {
      if (e === furnitureEvent.current || !e.isPrimary) return;
      press.current = { x: e.clientX, y: e.clientY };
    };
    // a click deselects; dragging the camera keeps the selection
    const up = (e: PointerEvent) => {
      const p = press.current;
      press.current = null;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) {
        setSelectedId(null);
      }
    };

    window.addEventListener("pointermove", hover);
    window.addEventListener("pointerdown", downFirst, true);
    window.addEventListener("pointerdown", downLast);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", hover);
      window.removeEventListener("pointerdown", downFirst, true);
      window.removeEventListener("pointerdown", downLast);
      window.removeEventListener("pointerup", up);
    };
  });

  // undo / redo: one step per drag or key press
  const past = useRef<Step[]>([]);
  const future = useRef<Step[]>([]);

  const commit = (id: string, patch: FurniturePatch) => {
    const gesture = stopDrag.current; // the same during one whole drag
    const last = past.current[past.current.length - 1];
    if (gesture && last?.gesture === gesture) {
      last.after = { ...last.after, ...patch };
    } else {
      const item = items.find((i) => i.id === id);
      if (item) {
        const before: FurniturePatch = {
          x: item.x,
          y: item.y,
          elevationMeters: item.elevationMeters,
          rotationDeg: item.rotationDeg,
          wallId: item.wallId,
          widthMeters: item.widthMeters,
          heightMeters: item.heightMeters,
          lengthMeters: item.lengthMeters,
        };
        past.current.push({
          id,
          before,
          after: { ...before, ...patch },
          gesture,
        });
        if (past.current.length > HISTORY_LIMIT) past.current.shift();
        future.current = [];
      }
    }
    apply(id, patch);
  };

  /** returns false when there is nothing to undo / redo */
  const travel = (redo: boolean) => {
    const from = redo ? future.current : past.current;
    const to = redo ? past.current : future.current;
    let step = from.pop();
    // skip furniture that has been deleted meanwhile
    while (step && !furniture.some((f) => f.id === step!.id)) step = from.pop();
    if (!step) return false;
    stopDrag.current?.();
    to.push({ ...step, gesture: null });
    apply(step.id, redo ? step.after : step.before);
    return true;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const redo = key === "y" || (key === "z" && e.shiftKey);
      if (!redo && key !== "z") return;
      // text fields keep their own undo
      const el = e.target as HTMLElement | null;
      if (el?.closest("textarea, input:not([type=checkbox]):not([type=color])"))
        return;
      if (!travel(redo)) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // do not also undo something else
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  // phones and tablets have no keyboard, so they get two buttons
  const [isTouch] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: coarse)").matches,
  );

  const startDrag = (
    item: (typeof items)[number],
    e: ThreeEvent<PointerEvent>,
  ) => {
    if (e.nativeEvent.button !== 0) return;
    e.stopPropagation();
    furnitureEvent.current = e.nativeEvent;
    setSelectedId(item.id);
    stopDrag.current?.();
    if (controls) controls.enabled = false;

    // keep the grab point, so the item does not jump under the pointer
    const home = faces.find((f) => f.id === item.wallId) ?? null;
    const plane = home
      ? new THREE.Plane().setFromNormalAndCoplanarPoint(
          new THREE.Vector3(home.nx, 0, home.nz),
          new THREE.Vector3(home.ax, 0, home.az),
        )
      : new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = e.ray.intersectPlane(plane, new THREE.Vector3());
    const grab = hit
      ? {
          x: item.x - hit.x,
          z: item.y - hit.z,
          h: item.elevationMeters - hit.y,
        }
      : { x: 0, z: 0, h: 0 };

    const raycaster = new THREE.Raycaster();
    const startX = e.nativeEvent.clientX;
    const startY = e.nativeEvent.clientY;
    let moved = false;

    const onPointerMove = (ev: PointerEvent) => {
      if (!ev.isPrimary) return;
      // ignore tiny shakes, so a click only selects
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4)
        return;
      moved = true;
      const rect = gl.domElement.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((ev.clientX - rect.left) / rect.width) * 2 - 1,
          -((ev.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      const p = pick(raycaster.ray, faces, walls);
      if (!p) return;
      const same = (p.face?.id ?? null) === item.wallId;
      // new wall: turn to face the room. Same surface: keep the rotation
      const deg =
        p.face && !same ? faceRoomDeg(item, p.face) : item.rotationDeg;
      const want = {
        x: p.x + (same ? grab.x : 0),
        z: p.z + (same ? grab.z : 0),
        h: p.face ? p.h + (same ? grab.h : -item.heightMeters / 2) : 0,
        deg,
      };
      commit(item.id, snapFurniture(item, want, faces, p.face));
    };
    const end = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (controls) controls.enabled = true;
      stopDrag.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    stopDrag.current = end;
  };

  useEffect(() => () => stopDrag.current?.(), []);

  /** right: screen right, forward: away from the camera, up: height */
  const nudge = (right: number, forward: number, up: number) => {
    if (!selected) return;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const l = Math.hypot(dir.x, dir.z) || 1;
    const fx = dir.x / l;
    const fz = dir.z / l;
    const want = {
      x: selected.x + (-fz * right + fx * forward) * MOVE_STEP,
      z: selected.y + (fx * right + fz * forward) * MOVE_STEP,
      h: selected.elevationMeters,
      deg: selected.rotationDeg,
    };
    if (up > 0) want.h = Math.max(FLOOR_SNAP, want.h + MOVE_STEP);
    if (up < 0) want.h = want.h - MOVE_STEP;
    // while it hangs on a wall, keep it on that wall
    const current =
      want.h >= FLOOR_SNAP && selected.elevationMeters > 0
        ? faces.find((f) => f.id === selected.wallId)
        : null;
    const next = snapFurniture(selected, want, faces, current, {
      x: selected.x,
      z: selected.y,
    });
    // leaving the floor: face the room from the wall it jumped to
    const face = faces.find((f) => f.id === next.wallId);
    if (up > 0 && selected.elevationMeters === 0 && !selected.wallId && face) {
      const turned = { ...want, deg: faceRoomDeg(selected, face) };
      commit(selected.id, snapFurniture(selected, turned, faces, face));
    } else commit(selected.id, next);
  };

  const rotate = (step: number) => {
    if (!selected) return;
    const deg = (((selected.rotationDeg + step) % 360) + 360) % 360;
    const face = faces.find((f) => f.id === selected.wallId);
    commit(
      selected.id,
      snapFurniture(
        selected,
        { x: selected.x, z: selected.y, h: selected.elevationMeters, deg },
        faces,
        face,
      ),
    );
  };

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const actions: Record<string, () => void> = {
        ArrowLeft: () => nudge(-1, 0, 0),
        ArrowRight: () => nudge(1, 0, 0),
        ArrowUp: () => nudge(0, 1, 0),
        ArrowDown: () => nudge(0, -1, 0),
        PageUp: () => nudge(0, 0, 1),
        PageDown: () => nudge(0, 0, -1),
        KeyQ: () => rotate(-ROTATE_STEP),
        KeyE: () => rotate(ROTATE_STEP),
        Escape: () => setSelectedId(null),
      };
      const action = actions[e.code];
      if (action) {
        e.preventDefault();
        action();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const historyButton = (label: string, title: string, redo: boolean) => (
    <button
      type="button"
      aria-label={title}
      onClick={() => travel(redo)}
      style={{
        width: 44,
        height: 44,
        borderRadius: 10,
        border: "1px solid #e2e8f0",
        background: "rgba(255,255,255,0.96)",
        color: "#334155",
        fontSize: 20,
      }}
    >
      {label}
    </button>
  );

  return (
    <>
      {isTouch && (
        // fixed near the bottom-right corner of the 3D view
        <Html
          calculatePosition={(_, __, size) => [
            size.width - 108,
            size.height - 110,
          ]}
        >
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{ display: "flex", gap: 8, userSelect: "none" }}
          >
            {historyButton("↶", "Undo", false)}
            {historyButton("↷", "Redo", true)}
          </div>
        </Html>
      )}
      {items.map((item) => {
        const box = [
          item.widthMeters,
          item.heightMeters,
          item.lengthMeters,
        ] as const;
        const placeholder = (
          <mesh
            position={[0, item.heightMeters / 2, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[...box]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
          </mesh>
        );
        return (
          <group
            key={item.id}
            position={[item.x, item.elevationMeters ?? 0, item.y]}
            rotation={[0, yawOf(item, item.rotationDeg), 0]}
            onPointerDown={(e) => startDrag(item, e)}
          >
            {item.modelUrl ? (
              <Suspense fallback={placeholder}>
                <Model item={item} />
              </Suspense>
            ) : (
              placeholder
            )}
            {item.id === selectedId && (
              <mesh position={[0, item.heightMeters / 2, 0]}>
                <boxGeometry args={[...box]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                <Edges color="#7B6DED" />
              </mesh>
            )}
            {item.id === selectedId &&
              handlePoints(item).map(({ kind, at }, i) => (
                <mesh key={i} position={[...at]} renderOrder={10}>
                  <sphereGeometry args={[0.04, 16, 16]} />
                  <meshBasicMaterial
                    color={HANDLE_COLOR[kind]}
                    depthTest={false}
                    transparent
                  />
                </mesh>
              ))}
          </group>
        );
      })}
    </>
  );
}
