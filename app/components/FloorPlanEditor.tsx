"use client";
import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  PenTool,
  MousePointer2,
  DoorOpen,
  AppWindow,
  SquareDashedBottom,
  Trash2,
  Sparkles,
  Plus,
  RotateCcw,
  Square,
  ZoomIn,
  ZoomOut,
  Lightbulb,
} from "lucide-react";

export type FurnitureCatalogItem = {
  id: string;
  name: string;
  category: string;
  width_meters: number;
  length_meters: number;
  height_meters: number;
  thumbnail_url: string;
  model_url: string;
};

export type FloorPlanFurniture = {
  id: string;
  furnitureId: string;
  name: string;
  category: string;
  x: number;
  y: number;
  widthMeters: number;
  lengthMeters: number;
  heightMeters: number;
  rotationDeg: number;
  modelUrl: string;
};

export type FloorPlanTool =
  | "draw"
  | "select"
  | "door"
  | "window"
  | "opening"
  | "lamp";

export type FloorPlanOpening = {
  id: string;
  wallId: string;
  type: "door" | "window" | "opening";
  /** Distance from wall start point in meters */
  offsetMeters: number;
  widthMeters: number;
  heightMeters: number;
  sillHeightMeters?: number;
};

export type FloorPlanWall = {
  id: string;
  name: string;
  /** Coordinates in meters */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  heightMeters: number;
};

const PX_PER_METER = 60;
const SNAP_STEP_METERS = 0.25;
const ENDPOINT_SNAP_METERS = 0.2;
const WALL_THICKNESS_METERS = 0.15;
const ALIGN_SNAP_METERS = 0.12;
const DIM_OFFSET_PX = 30;

/** Blueprint palette. Change these to retheme the whole canvas. */
const BP = {
  paper: "#17305a",
  gridMinor: "rgba(214,228,255,0.05)",
  gridMajor: "rgba(214,228,255,0.12)",
  line: "#dbe4f3",
  lineSoft: "#8fa3c4",
  dim: "#e0b84c",
  select: "#5eead4",
  selectFill: "#1f4a6e",
};

const BP_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export function wallLengthMeters(w: FloorPlanWall): number {
  return Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
}

function snapValue(val: number): number {
  return Math.round(val / SNAP_STEP_METERS) * SNAP_STEP_METERS;
}

function projectPointOnSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0)
    return { t: 0, dist: Math.hypot(px - x1, py - y1), x: x1, y: y1 };
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return { t, dist: Math.hypot(px - projX, py - projY), x: projX, y: projY };
}

/** Even-odd ray cast: is the point enclosed by the walls? */
function isInsideWalls(px: number, py: number, walls: FloorPlanWall[]) {
  let inside = false;
  for (const w of walls) {
    if (w.y1 > py !== w.y2 > py) {
      const x = w.x1 + ((py - w.y1) / (w.y2 - w.y1)) * (w.x2 - w.x1);
      if (px < x) inside = !inside;
    }
  }
  return inside;
}

/** Unit normal of a wall pointing out of the room (used for dimensions & doors). */
function outwardNormal(w: FloorPlanWall, walls: FloorPlanWall[]) {
  const len = wallLengthMeters(w) || 1;
  const nx = -(w.y2 - w.y1) / len;
  const ny = (w.x2 - w.x1) / len;
  const mx = (w.x1 + w.x2) / 2;
  const my = (w.y1 + w.y2) / 2;
  const plus = isInsideWalls(mx + nx * 0.05, my + ny * 0.05, walls);
  const minus = isInsideWalls(mx - nx * 0.05, my - ny * 0.05, walls);

  if (plus !== minus) {
    return plus ? { x: -nx, y: -ny } : { x: nx, y: ny };
  }
  // Open shape or interior wall: point away from the average centre
  const cx = walls.reduce((s, o) => s + o.x1 + o.x2, 0) / (walls.length * 2);
  const cy = walls.reduce((s, o) => s + o.y1 + o.y2, 0) / (walls.length * 2);
  return (mx - cx) * nx + (my - cy) * ny >= 0
    ? { x: nx, y: ny }
    : { x: -nx, y: -ny };
}

/**
 * Distance from a wall to its dimension line. Walls on the outside of the plan
 * share one dimension line per side, so stepped walls don't cross each other.
 */
function dimensionOffsetPx(
  w: FloorPlanWall,
  n: { x: number; y: number },
  walls: FloorPlanWall[],
  scale: number,
) {
  // Angled walls keep their own local dimension line
  if (Math.abs(n.x) > 0.01 && Math.abs(n.y) > 0.01) return DIM_OFFSET_PX;
  const mx = (w.x1 + w.x2) / 2;
  const my = (w.y1 + w.y2) / 2;
  // Another wall further out (e.g. inside a U shape): stay close to this wall
  const blocked = walls.some(
    (o) =>
      o.id !== w.id &&
      [0.5, 1, 2, 4, 8, 16].some(
        (d) =>
          projectPointOnSegment(
            mx + n.x * d,
            my + n.y * d,
            o.x1,
            o.y1,
            o.x2,
            o.y2,
          ).dist < 0.26,
      ),
  );
  if (blocked) return DIM_OFFSET_PX;
  const edge = Math.max(
    ...walls.flatMap((o) => [
      (o.x1 - mx) * n.x + (o.y1 - my) * n.y,
      (o.x2 - mx) * n.x + (o.y2 - my) * n.y,
    ]),
  );
  return Math.max(0, edge) * scale + DIM_OFFSET_PX;
}

/** Keep rotated text readable (never upside down). */
function uprightAngle(deg: number) {
  const a = ((deg % 360) + 360) % 360;
  if (a > 90 && a <= 270) return a - 180;
  return a;
}

/** Architectural dimension line with extension lines and slash ticks. */
function DimensionLine({
  x1,
  y1,
  x2,
  y2,
  nx,
  ny,
  label,
  color = BP.dim,
  offset,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  nx: number;
  ny: number;
  label: string;
  color?: string;
  offset: number;
}) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return null;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const ax = x1 + nx * offset;
  const ay = y1 + ny * offset;
  const bx = x2 + nx * offset;
  const by = y2 + ny * offset;
  const tx = (ux + nx) * 4;
  const ty = (uy + ny) * 4;
  const angle = uprightAngle((Math.atan2(uy, ux) * 180) / Math.PI);

  return (
    <g stroke={color} strokeWidth={1} pointerEvents="none">
      {[
        [x1, y1, ax, ay],
        [x2, y2, bx, by],
      ].map(([px, py, qx, qy], i) => (
        <line
          key={i}
          x1={px + nx * 10}
          y1={py + ny * 10}
          x2={qx + nx * 5}
          y2={qy + ny * 5}
          opacity={0.55}
        />
      ))}
      <line x1={ax} y1={ay} x2={bx} y2={by} />
      <line x1={ax - tx} y1={ay - ty} x2={ax + tx} y2={ay + ty} />
      <line x1={bx - tx} y1={by - ty} x2={bx + tx} y2={by + ty} />
      <text
        transform={`translate(${(ax + bx) / 2 + nx * 9}, ${(ay + by) / 2 + ny * 9}) rotate(${angle})`}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={11}
        fontFamily={BP_FONT}
        fontWeight={600}
        fill={color}
        stroke={BP.paper}
        strokeWidth={4}
        paintOrder="stroke"
      >
        {label}
      </text>
    </g>
  );
}

/**
 * Door / window / opening drawn in wall-local coordinates:
 * x runs along the wall from 0 to `width`, y runs across it.
 */
function OpeningSymbol({
  type,
  width,
  thickness,
  color,
  flip,
}: {
  type: FloorPlanOpening["type"];
  width: number;
  thickness: number;
  color: string;
  flip: boolean;
}) {
  const h = thickness / 2 + 1.5;
  return (
    <g stroke={color} strokeWidth={1.3} fill="none">
      {/* Cut the wall */}
      <rect
        x={0}
        y={-h - 1}
        width={width}
        height={h * 2 + 2}
        fill={BP.paper}
        stroke="none"
      />
      {/* Jambs */}
      <line x1={0} y1={-h} x2={0} y2={h} />
      <line x1={width} y1={-h} x2={width} y2={h} />

      {type === "door" && (
        <g transform={flip ? "scale(1,-1)" : undefined}>
          <rect x={0} y={0} width={3} height={width} />
          <path
            d={`M ${width} 0 A ${width} ${width} 0 0 1 0 ${width}`}
            opacity={0.65}
          />
        </g>
      )}
      {type === "window" && (
        <>
          <line x1={0} y1={-h} x2={width} y2={-h} />
          <line x1={0} y1={0} x2={width} y2={0} />
          <line x1={0} y1={h} x2={width} y2={h} />
        </>
      )}
      {type === "opening" && (
        <>
          <line x1={0} y1={-h} x2={width} y2={-h} strokeDasharray="5 4" />
          <line x1={0} y1={h} x2={width} y2={h} strokeDasharray="5 4" />
        </>
      )}
    </g>
  );
}

/** Top-down line art for a furniture piece, centred on (0, 0). */
function FurnitureSymbol({
  item,
  w,
  l,
  color,
  fill,
}: {
  item: FloorPlanFurniture;
  w: number;
  l: number;
  color: string;
  fill: string;
}) {
  const key = `${item.category || ""} ${item.name || ""}`.toLowerCase();
  const is = (re: RegExp) => re.test(key);
  const inset = Math.min(4, w * 0.08, l * 0.08);
  const x = -w / 2;
  const y = -l / 2;

  const outline = (dashed = false) => (
    <rect
      x={x}
      y={y}
      width={w}
      height={l}
      rx={3}
      fill={fill}
      strokeDasharray={dashed ? "6 4" : undefined}
    />
  );

  let body: React.ReactNode;

  if (is(/\bbed\b|kasur|ranjang/)) {
    body = (
      <>
        {outline()}
        <rect x={x} y={y} width={w} height={l * 0.05} />
        {[-0.43, 0.05].map((px) => (
          <g key={px}>
            <rect
              x={w * px}
              y={y + l * 0.09}
              width={w * 0.38}
              height={l * 0.17}
              rx={5}
            />
            <rect
              x={w * px + 3}
              y={y + l * 0.09 + 3}
              width={w * 0.38 - 6}
              height={l * 0.17 - 6}
              rx={3}
              opacity={0.4}
            />
          </g>
        ))}
        <line x1={x} y1={y + l * 0.33} x2={-x} y2={y + l * 0.33} />
        {/* Striped bed runner */}
        <rect x={x} y={l * 0.2} width={w} height={l * 0.18} />
        {Array.from({ length: 9 }, (_, i) => (
          <line
            key={i}
            x1={x + (w * (i + 1)) / 10}
            y1={l * 0.2}
            x2={x + (w * (i + 1)) / 10}
            y2={l * 0.38}
            opacity={0.35}
          />
        ))}
      </>
    );
  } else if (is(/sofa/)) {
    body = (
      <>
        {outline()}
        <rect x={x} y={y} width={w} height={l * 0.24} rx={3} />
        <rect x={x} y={y} width={w * 0.12} height={l} rx={3} />
        <rect x={-x - w * 0.12} y={y} width={w * 0.12} height={l} rx={3} />
        <line x1={0} y1={y + l * 0.24} x2={0} y2={-y} opacity={0.6} />
      </>
    );
  } else if (is(/wardrobe|lemari/)) {
    const count = Math.max(4, Math.floor(w / 7));
    body = (
      <>
        {outline()}
        <line x1={x + inset} y1={0} x2={-x - inset} y2={0} />
        {Array.from({ length: count }, (_, i) => {
          const hx = x + (w * (i + 0.5)) / count;
          const tilt = i % 3 === 0 ? 3 : -1;
          return (
            <line
              key={i}
              x1={hx - tilt}
              y1={-l * 0.32}
              x2={hx + tilt}
              y2={l * 0.32}
            />
          );
        })}
      </>
    );
  } else if (is(/chair|kursi/)) {
    body = (
      <>
        <rect
          x={x + w * 0.1}
          y={y + l * 0.2}
          width={w * 0.8}
          height={l * 0.75}
          rx={6}
          fill={fill}
        />
        <rect x={x} y={y} width={w} height={l * 0.18} rx={4} fill={fill} />
      </>
    );
  } else {
    // Tables, desks, cabinets. Wall-hung units are dashed (overhead convention).
    const hung = is(/gantung|wall.?mounted/);
    body = (
      <>
        {outline(hung)}
        {!is(/table|desk|meja/) && !hung && (
          <line x1={x} y1={-y - inset * 1.5} x2={-x} y2={-y - inset * 1.5} />
        )}
        <rect
          x={x + inset}
          y={y + inset}
          width={w - inset * 2}
          height={l - inset * 2}
          rx={2}
          opacity={0.35}
        />
      </>
    );
  }

  return (
    <g stroke={color} strokeWidth={1.3} fill="none">
      {body}
    </g>
  );
}

interface FloorPlanCanvasProps {
  walls: FloorPlanWall[];
  openings: FloorPlanOpening[];
  activeTool: FloorPlanTool;
  selectedWallId: string | null;
  selectedOpeningId: string | null;
  defaultWallHeight: number;
  onAddWall: (x1: number, y1: number, x2: number, y2: number) => void;
  onSelectWall: (id: string | null) => void;
  onSelectOpening: (id: string | null) => void;
  onAddOpening: (
    wallId: string,
    type: "door" | "window" | "opening",
    offsetMeters: number,
  ) => void;
  onUpdateOpening: (id: string, patch: Partial<FloorPlanOpening>) => void;
  onMoveJoint: (oldX: number, oldY: number, newX: number, newY: number) => void;
  onMoveWall: (id: string, dx: number, dy: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  furniture?: FloorPlanFurniture[];
  selectedFurnitureId?: string | null;
  onSelectFurniture?: (id: string | null) => void;
  onDropFurniture?: (item: FurnitureCatalogItem, x: number, y: number) => void;
  onMoveFurniture?: (id: string, x: number, y: number) => void;
  onUpdateFurniture?: (id: string, patch: Partial<FloorPlanFurniture>) => void;
}

export function FloorPlanCanvas({
  walls,
  openings,
  activeTool,
  selectedWallId,
  selectedOpeningId,
  onAddWall,
  onSelectWall,
  onSelectOpening,
  onAddOpening,
  onUpdateOpening,
  onMoveJoint,
  onMoveWall,
  onUndo,
  onRedo,
  furniture = [],
  selectedFurnitureId = null,
  onSelectFurniture,
  onDropFurniture,
  onMoveFurniture,
  onUpdateFurniture,
}: FloorPlanCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ zoom: 1, pan: { x: 80, y: 80 } });
  const { zoom, pan } = view;

  const setZoom = useCallback((next: number | ((z: number) => number)) => {
    setView((v) => ({
      ...v,
      zoom: typeof next === "function" ? next(v.zoom) : next,
    }));
  }, []);

  const setPan = useCallback((nextPan: { x: number; y: number }) => {
    setView((v) => ({ ...v, pan: nextPan }));
  }, []);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [cursorMeters, setCursorMeters] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [dragOpening, setDragOpening] = useState<{
    id: string;
    wallId: string;
    mode: "move" | "resize-start" | "resize-end";
    grabOffsetMeters: number;
    initialOffset: number;
    initialWidth: number;
  } | null>(null);
  const [dragJoint, setDragJoint] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [dragWall, setDragWall] = useState<{
    id: string;
    lastX: number;
    lastY: number;
  } | null>(null);
  const [dragFurniture, setDragFurniture] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [resizeFurniture, setResizeFurniture] = useState<{
    id: string;
    cx: number;
    cy: number;
    rotationDeg: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // stops the page from zooming or scrolling
      const svg = svgRef.current;
      if (!svg) return;

      const unit = e.deltaMode === 1 ? 16 : 1; // lines -> pixels
      let dx = e.deltaX * unit;
      let dy = e.deltaY * unit;

      if (e.ctrlKey || e.metaKey) {
        // Ctrl/Cmd + scroll (or trackpad pinch): zoom toward the cursor
        const rect = svg.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const step = Math.max(-25, Math.min(25, dy));
        const factor = Math.exp(-step * 0.005);

        setView((v) => {
          const nextZoom = Math.max(0.4, Math.min(2.5, v.zoom * factor));
          const k = nextZoom / v.zoom;
          return {
            zoom: nextZoom,
            pan: { x: mx - (mx - v.pan.x) * k, y: my - (my - v.pan.y) * k },
          };
        });
      } else {
        // Plain scroll: move around the canvas. Shift + scroll: move sideways
        if (e.shiftKey && dx === 0) [dx, dy] = [dy, 0];
        setView((v) => ({
          ...v,
          pan: { x: v.pan.x - dx, y: v.pan.y - dy },
        }));
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === "z") {
          e.preventDefault();
          if (e.shiftKey) {
            onRedo?.();
          } else {
            onUndo?.();
          }
        } else if (key === "y") {
          e.preventDefault();
          onRedo?.();
        } else if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))));
        } else if (e.key === "-") {
          e.preventDefault();
          setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))));
        } else if (e.key === "0") {
          e.preventDefault();
          setZoom(1);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onUndo, onRedo]);

  const clientToMeters = useCallback(
    (
      clientX: number,
      clientY: number,
      snap = true,
      exclude?: { x: number; y: number }, // the point being dragged
    ) => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      const rawX = (clientX - rect.left - pan.x) / (PX_PER_METER * zoom);
      const rawY = (clientY - rect.top - pan.y) / (PX_PER_METER * zoom);

      if (!snap) return { x: rawX, y: rawY };

      let points = walls.flatMap((w) => [
        { x: w.x1, y: w.y1 },
        { x: w.x2, y: w.y2 },
      ]);
      if (drawStart) points.push(drawStart);
      if (exclude) {
        points = points.filter(
          (p) => Math.hypot(p.x - exclude.x, p.y - exclude.y) > 0.001,
        );
      }

      // 1. Join to the nearest endpoint
      let nearest: { x: number; y: number } | null = null;
      let bestDist = ENDPOINT_SNAP_METERS;
      for (const p of points) {
        const d = Math.hypot(rawX - p.x, rawY - p.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = p;
        }
      }
      if (nearest) return { x: nearest.x, y: nearest.y };

      // 2. Line up with another point on each axis, otherwise use the grid
      const snapAxis = (raw: number, values: number[]) => {
        let result = snapValue(raw);
        let best = ALIGN_SNAP_METERS;
        for (const v of values) {
          const d = Math.abs(raw - v);
          if (d <= best) {
            best = d;
            result = v;
          }
        }
        return result;
      };

      return {
        x: snapAxis(
          rawX,
          points.map((p) => p.x),
        ),
        y: snapAxis(
          rawY,
          points.map((p) => p.y),
        ),
      };
    },
    [pan, zoom, walls, drawStart],
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
      return;
    }

    if (e.button !== 0) return;

    if (resizeFurniture) {
      const pt = clientToMeters(e.clientX, e.clientY, false);
      const dx = pt.x - resizeFurniture.cx;
      const dy = pt.y - resizeFurniture.cy;
      const rad = (-resizeFurniture.rotationDeg * Math.PI) / 180;
      const localX = dx * Math.cos(rad) - dy * Math.sin(rad);
      const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
      onUpdateFurniture?.(resizeFurniture.id, {
        widthMeters: Math.max(0.2, Number((Math.abs(localX) * 2).toFixed(2))),
        lengthMeters: Math.max(0.2, Number((Math.abs(localY) * 2).toFixed(2))),
      });
      return;
    }

    const pt = clientToMeters(e.clientX, e.clientY, activeTool === "draw");

    if (activeTool === "draw") {
      if (!drawStart) {
        setDrawStart(pt);
      } else {
        const len = Math.hypot(pt.x - drawStart.x, pt.y - drawStart.y);
        if (len >= 0.2) {
          onAddWall(drawStart.x, drawStart.y, pt.x, pt.y);
          // Continue chain from the new endpoint
          setDrawStart(pt);
        } else {
          setDrawStart(null);
        }
      }
      return;
    }

    if (activeTool === "lamp") {
      const pt = clientToMeters(e.clientX, e.clientY, false);
      onDropFurniture?.(
        {
          id: `lamp-${Date.now()}`,
          name: "Lampu Gantung",
          category: "lamp",
          width_meters: 0.35,
          length_meters: 0.35,
          height_meters: 0.4,
          thumbnail_url: "",
          model_url: "",
        },
        Number(pt.x.toFixed(2)),
        Number(pt.y.toFixed(2)),
      );
      return;
    }

    if (
      activeTool === "door" ||
      activeTool === "window" ||
      activeTool === "opening"
    ) {
      const rawPt = clientToMeters(e.clientX, e.clientY, false);
      let bestWall: FloorPlanWall | null = null;
      let bestDist = 0.4;
      let bestT = 0;

      for (const w of walls) {
        const proj = projectPointOnSegment(
          rawPt.x,
          rawPt.y,
          w.x1,
          w.y1,
          w.x2,
          w.y2,
        );
        if (proj.dist < bestDist) {
          bestDist = proj.dist;
          bestWall = w;
          bestT = proj.t;
        }
      }

      if (bestWall) {
        const len = wallLengthMeters(bestWall);
        const defaultWidth =
          activeTool === "door" ? 0.9 : activeTool === "window" ? 1.2 : 1.0;
        const offset = Math.max(
          0,
          Math.min(len - defaultWidth, bestT * len - defaultWidth / 2),
        );
        onAddOpening(bestWall.id, activeTool, Number(offset.toFixed(2)));
      }
      return;
    }

    if (activeTool === "select") {
      const rawPt = clientToMeters(e.clientX, e.clientY, false);
      // Check walls
      let hitWall: FloorPlanWall | null = null;
      let bestDist = 0.3;
      for (const w of walls) {
        const proj = projectPointOnSegment(
          rawPt.x,
          rawPt.y,
          w.x1,
          w.y1,
          w.x2,
          w.y2,
        );
        if (proj.dist < bestDist) {
          bestDist = proj.dist;
          hitWall = w;
        }
      }
      if (hitWall) {
        onSelectWall(hitWall.id);
        onSelectOpening(null);
      } else {
        onSelectWall(null);
        onSelectOpening(null);
        onSelectFurniture?.(null);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isPanning) {
      setPan({
        x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
        y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
      });
      return;
    }

    if (dragOpening) {
      const wall = walls.find((w) => w.id === dragOpening.wallId);
      if (wall) {
        const rawPt = clientToMeters(e.clientX, e.clientY, false);
        const len = wallLengthMeters(wall);
        const proj = projectPointOnSegment(
          rawPt.x,
          rawPt.y,
          wall.x1,
          wall.y1,
          wall.x2,
          wall.y2,
        );
        const distAlongWall = proj.t * len;

        if (dragOpening.mode === "move") {
          const maxOffset = Math.max(0, len - dragOpening.initialWidth);
          const nextOffset = Math.max(
            0,
            Math.min(maxOffset, distAlongWall - dragOpening.grabOffsetMeters),
          );
          onUpdateOpening(dragOpening.id, {
            offsetMeters: Number(nextOffset.toFixed(2)),
          });
        } else if (dragOpening.mode === "resize-start") {
          const endMeters =
            dragOpening.initialOffset + dragOpening.initialWidth;
          const minWidth = 0.2;
          const nextOffset = Math.max(
            0,
            Math.min(endMeters - minWidth, distAlongWall),
          );
          const nextWidth = endMeters - nextOffset;
          onUpdateOpening(dragOpening.id, {
            offsetMeters: Number(nextOffset.toFixed(2)),
            widthMeters: Number(nextWidth.toFixed(2)),
          });
        } else if (dragOpening.mode === "resize-end") {
          const minWidth = 0.2;
          const maxEnd = len;
          const nextEnd = Math.max(
            dragOpening.initialOffset + minWidth,
            Math.min(maxEnd, distAlongWall),
          );
          const nextWidth = nextEnd - dragOpening.initialOffset;
          onUpdateOpening(dragOpening.id, {
            widthMeters: Number(nextWidth.toFixed(2)),
          });
        }
      }
      return;
    }

    if (dragJoint) {
      const pt = clientToMeters(e.clientX, e.clientY, true, dragJoint);
      if (pt.x !== dragJoint.x || pt.y !== dragJoint.y) {
        onMoveJoint(dragJoint.x, dragJoint.y, pt.x, pt.y);
        setDragJoint(pt);
      }
      return;
    }

    if (dragWall) {
      const raw = clientToMeters(e.clientX, e.clientY, false);
      const pt = { x: snapValue(raw.x), y: snapValue(raw.y) };
      const dx = Number((pt.x - dragWall.lastX).toFixed(2));
      const dy = Number((pt.y - dragWall.lastY).toFixed(2));
      if (dx !== 0 || dy !== 0) {
        onMoveWall(dragWall.id, dx, dy);
        setDragWall({ id: dragWall.id, lastX: pt.x, lastY: pt.y });
      }
      return;
    }

    if (dragFurniture) {
      const pt = clientToMeters(e.clientX, e.clientY, false);
      onMoveFurniture?.(
        dragFurniture.id,
        Number((pt.x - dragFurniture.offsetX).toFixed(2)),
        Number((pt.y - dragFurniture.offsetY).toFixed(2)),
      );
      return;
    }

    if (resizeFurniture) {
      const pt = clientToMeters(e.clientX, e.clientY, false);
      const dx = pt.x - resizeFurniture.cx;
      const dy = pt.y - resizeFurniture.cy;
      const rad = (-resizeFurniture.rotationDeg * Math.PI) / 180;
      const localX = dx * Math.cos(rad) - dy * Math.sin(rad);
      const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
      onUpdateFurniture?.(resizeFurniture.id, {
        widthMeters: Math.max(0.2, Number((Math.abs(localX) * 2).toFixed(2))),
        lengthMeters: Math.max(0.2, Number((Math.abs(localY) * 2).toFixed(2))),
      });
      return;
    }

    const pt = clientToMeters(e.clientX, e.clientY, activeTool === "draw");
    setCursorMeters(pt);
  };

  const handlePointerUp = () => {
    if (isPanning) setIsPanning(false);
    if (dragOpening) setDragOpening(null);
    if (dragJoint) setDragJoint(null);
    if (dragWall) setDragWall(null);
    if (dragFurniture) setDragFurniture(null);
    if (resizeFurniture) setResizeFurniture(null);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (drawStart) {
      e.preventDefault();
      setDrawStart(null);
    }
  };

  const scale = PX_PER_METER * zoom;
  const wallT = WALL_THICKNESS_METERS * scale;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full select-none overflow-hidden"
      style={{ backgroundColor: BP.paper }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("application/furniture-item")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData("application/furniture-item");
        if (!raw) return;
        e.preventDefault();
        try {
          const item = JSON.parse(raw) as FurnitureCatalogItem;
          const pt = clientToMeters(e.clientX, e.clientY, true);
          onDropFurniture?.(item, pt.x, pt.y);
        } catch {
          // ignore invalid drop payload
        }
      }}
    >
      {/* Top-left floating hint */}
      {/* <div className="absolute top-3 left-3 z-10 bg-[#0f2344]/90 backdrop-blur border border-white/15 rounded-md px-3 py-2 text-xs text-slate-300 flex items-center gap-3">
        <span className="font-semibold tracking-wide text-[#e0b84c]">
          Langkah 1: Denah Lantai 2D
        </span>
        <span className="text-white/25">|</span>
        {activeTool === "draw" && (
          <span>
            {drawStart
              ? "Klik titik akhir untuk membuat dinding (Klik kanan untuk selesai)"
              : "Klik titik awal untuk menggambar dinding"}
          </span>
        )}
        {activeTool === "select" && (
          <span>Klik dinding atau bukaan untuk geser, ubah ukuran, & edit</span>
        )}
        {(activeTool === "door" ||
          activeTool === "window" ||
          activeTool === "opening") && (
          <span>
            Klik pada dinding untuk menempatkan{" "}
            {activeTool === "door"
              ? "pintu"
              : activeTool === "window"
                ? "jendela"
                : "bukaan"}
          </span>
        )}
      </div> */}
      {/* Top-left undo button (mobile only) */}
      <button
        type="button"
        onClick={() => onUndo?.()}
        aria-label="Undo"
        className="md:hidden absolute top-3 left-3 z-10 flex h-10 w-10 items-center justify-center rounded-md border border-white/15 bg-[#0f2344]/90 text-slate-200 active:bg-white/20"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/* Quarter-circle arrow */}
          <path d="M19 19A12 12 0 0 0 7 7" />
          <path d="M11 3 7 7l4 4" />
        </svg>
      </button>

      {/* Bottom-left title block */}
      <div className="absolute bottom-3 left-3 z-10 pointer-events-none border border-white/25 px-3 py-1.5 font-mono text-slate-200">
        <div className="text-xs font-bold tracking-[0.25em]">DENAH LANTAI</div>
        <div className="text-[10px] text-slate-400">
          Satuan: meter · Grid 0,25 m
        </div>
      </div>

      {/* Bottom-right zoom controls */}
      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 bg-[#0f2344]/90 border border-white/15 rounded-md p-1">
        <button
          type="button"
          onClick={() =>
            setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))
          }
          className="p-1.5 hover:bg-white/10 rounded text-slate-300"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-xs font-mono text-slate-300 px-1.5">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))
          }
          className="p-1.5 hover:bg-white/10 rounded text-slate-300"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
      </div>

      <svg
        ref={svgRef}
        className={`w-full h-full ${
          isPanning
            ? "cursor-grabbing"
            : activeTool === "draw"
              ? "cursor-crosshair"
              : "cursor-default"
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onContextMenu={handleContextMenu}
      >
        <defs>
          <pattern
            id="fp-minor-grid"
            width={scale * 0.25}
            height={scale * 0.25}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${scale * 0.25} 0 L 0 0 0 ${scale * 0.25}`}
              fill="none"
              stroke={BP.gridMinor}
              strokeWidth="1"
            />
          </pattern>
          <pattern
            id="fp-major-grid"
            width={scale}
            height={scale}
            patternUnits="userSpaceOnUse"
            x={pan.x}
            y={pan.y}
          >
            <rect width={scale} height={scale} fill="url(#fp-minor-grid)" />
            <path
              d={`M ${scale} 0 L 0 0 0 ${scale}`}
              fill="none"
              stroke={BP.gridMajor}
              strokeWidth="1"
            />
          </pattern>
        </defs>

        <rect width="100%" height="100%" fill="url(#fp-major-grid)" />

        <g transform={`translate(${pan.x}, ${pan.y})`}>
          {/* Walls: outline pass then fill pass, so corners join cleanly */}
          {walls.map((w) => (
            <line
              key={w.id}
              x1={w.x1 * scale}
              y1={w.y1 * scale}
              x2={w.x2 * scale}
              y2={w.y2 * scale}
              stroke={w.id === selectedWallId ? BP.select : BP.line}
              strokeWidth={wallT + 3}
              strokeLinecap="square"
            />
          ))}
          {walls.map((w) => (
            <line
              key={w.id}
              x1={w.x1 * scale}
              y1={w.y1 * scale}
              x2={w.x2 * scale}
              y2={w.y2 * scale}
              stroke={w.id === selectedWallId ? BP.selectFill : BP.paper}
              strokeWidth={wallT}
              strokeLinecap="square"
            />
          ))}

          {/* Wall hit areas, dimensions and names */}
          {walls.map((w) => {
            const x1 = w.x1 * scale;
            const y1 = w.y1 * scale;
            const x2 = w.x2 * scale;
            const y2 = w.y2 * scale;
            const n = outwardNormal(w, walls);
            const angle = uprightAngle(
              (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI,
            );

            return (
              <g key={w.id}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="transparent"
                  strokeWidth={18}
                  className={
                    activeTool === "select" ? "cursor-move" : undefined
                  }
                  onPointerDown={(ev) => {
                    if (activeTool === "select" && ev.button === 0) {
                      ev.stopPropagation();
                      onSelectWall(w.id);
                      onSelectOpening(null);
                      const raw = clientToMeters(ev.clientX, ev.clientY, false);
                      setDragWall({
                        id: w.id,
                        lastX: snapValue(raw.x),
                        lastY: snapValue(raw.y),
                      });
                    }
                  }}
                />
                <DimensionLine
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  nx={n.x}
                  ny={n.y}
                  label={`${wallLengthMeters(w).toFixed(2)} m`}
                  offset={dimensionOffsetPx(w, n, walls, scale)}
                  color={w.id === selectedWallId ? BP.select : BP.dim}
                />
                {/* Name is hidden when the wall is too short to fit it */}
                {Math.hypot(x2 - x1, y2 - y1) > w.name.length * 7 + 8 && (
                  <text
                    transform={`translate(${(x1 + x2) / 2 - n.x * 15}, ${(y1 + y2) / 2 - n.y * 15}) rotate(${angle})`}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={9}
                    fontFamily={BP_FONT}
                    letterSpacing={1}
                    fill={BP.lineSoft}
                    pointerEvents="none"
                  >
                    {w.name.toUpperCase()}
                  </text>
                )}
              </g>
            );
          })}

          {/* Doors, windows, openings */}
          {openings.map((op) => {
            const w = walls.find((wall) => wall.id === op.wallId);
            if (!w) return null;
            const len = wallLengthMeters(w);
            const ux = len > 0 ? (w.x2 - w.x1) / len : 1;
            const uy = len > 0 ? (w.y2 - w.y1) / len : 0;
            const ox1 = (w.x1 + ux * op.offsetMeters) * scale;
            const oy1 = (w.y1 + uy * op.offsetMeters) * scale;
            const widthPx = op.widthMeters * scale;
            const ox2 = ox1 + ux * widthPx;
            const oy2 = oy1 + uy * widthPx;
            const isOpSelected = op.id === selectedOpeningId;
            const color = isOpSelected ? BP.select : BP.line;
            // Doors swing into the room
            const n = outwardNormal(w, walls);
            const flip = -uy * n.x + ux * n.y > 0;

            const startResize =
              (mode: "resize-start" | "resize-end") =>
              (ev: React.PointerEvent) => {
                if (ev.button !== 0) return;
                ev.stopPropagation();
                setDragOpening({
                  id: op.id,
                  wallId: w.id,
                  mode,
                  grabOffsetMeters: 0,
                  initialOffset: op.offsetMeters,
                  initialWidth: op.widthMeters,
                });
              };

            return (
              <g
                key={op.id}
                onPointerDown={(ev) => {
                  if (activeTool === "select" && ev.button === 0) {
                    ev.stopPropagation();
                    onSelectOpening(op.id);
                    onSelectWall(w.id);
                    const rawPt = clientToMeters(ev.clientX, ev.clientY, false);
                    const proj = projectPointOnSegment(
                      rawPt.x,
                      rawPt.y,
                      w.x1,
                      w.y1,
                      w.x2,
                      w.y2,
                    );
                    setDragOpening({
                      id: op.id,
                      wallId: w.id,
                      mode: "move",
                      grabOffsetMeters: proj.t * len - op.offsetMeters,
                      initialOffset: op.offsetMeters,
                      initialWidth: op.widthMeters,
                    });
                  }
                }}
                className={
                  activeTool === "select"
                    ? "cursor-grab active:cursor-grabbing"
                    : "cursor-pointer"
                }
              >
                <g
                  transform={`translate(${ox1}, ${oy1}) rotate(${(Math.atan2(uy, ux) * 180) / Math.PI})`}
                >
                  <OpeningSymbol
                    type={op.type}
                    width={widthPx}
                    thickness={wallT}
                    color={color}
                    flip={flip}
                  />
                </g>
                {isOpSelected && (
                  <>
                    <circle
                      cx={ox1}
                      cy={oy1}
                      r={5}
                      fill={BP.paper}
                      stroke={BP.select}
                      strokeWidth={2}
                      className="cursor-ew-resize"
                      onPointerDown={startResize("resize-start")}
                    />
                    <circle
                      cx={ox2}
                      cy={oy2}
                      r={5}
                      fill={BP.paper}
                      stroke={BP.select}
                      strokeWidth={2}
                      className="cursor-ew-resize"
                      onPointerDown={startResize("resize-end")}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* Joints (only needed while editing) */}
          {activeTool === "select" &&
            walls.map((w) =>
              [
                { x: w.x1, y: w.y1 },
                { x: w.x2, y: w.y2 },
              ].map((p, i) => (
                <circle
                  key={`${w.id}-${i}`}
                  cx={p.x * scale}
                  cy={p.y * scale}
                  r={4.5}
                  fill={w.id === selectedWallId ? BP.select : BP.paper}
                  stroke={w.id === selectedWallId ? BP.select : BP.line}
                  strokeWidth={1.5}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(ev) => {
                    if (ev.button === 0) {
                      ev.stopPropagation();
                      onSelectWall(w.id);
                      onSelectOpening(null);
                      setDragJoint(p);
                    }
                  }}
                />
              )),
            )}

          {/* Placed Furniture (2D Top View) */}
          {furniture.map((item) => {
            const wPx = item.widthMeters * scale;
            const lPx = item.lengthMeters * scale;
            const isSel = item.id === selectedFurnitureId;
            const color = isSel ? BP.select : BP.line;

            // Label stays upright and is trimmed to the space available
            const sideways = Math.abs(item.rotationDeg % 180) === 90;
            const room = sideways ? lPx : wPx;
            const maxChars = Math.max(3, Math.floor((room - 6) / 5.5));
            const label =
              item.name.length > maxChars
                ? `${item.name.slice(0, maxChars - 1)}…`
                : item.name;

            return (
              <g
                key={item.id}
                transform={`translate(${item.x * scale}, ${item.y * scale}) rotate(${item.rotationDeg})`}
                className={
                  activeTool === "select" ? "cursor-move" : "cursor-pointer"
                }
                onPointerDown={(ev) => {
                  if (ev.button !== 0) return;
                  ev.stopPropagation();
                  onSelectFurniture?.(item.id);
                  onSelectWall(null);
                  onSelectOpening(null);
                  if (activeTool === "select") {
                    const pt = clientToMeters(ev.clientX, ev.clientY, false);
                    setDragFurniture({
                      id: item.id,
                      offsetX: pt.x - item.x,
                      offsetY: pt.y - item.y,
                    });
                  }
                }}
              >
                <title>{item.name}</title>
                {(item.category || "").toLowerCase() === "lamp" ? (
                  <>
                    {(() => {
                      const r = Math.max(8, Math.min(wPx, lPx) / 2);
                      return (
                        <g stroke={color} strokeWidth={1.3} fill="none">
                          {/* transparent fill: still clickable, furniture stays visible */}
                          <circle r={r * 0.65} fill="transparent" />
                          <line x1={-r} y1={0} x2={r} y2={0} />
                          <line x1={0} y1={-r} x2={0} y2={r} />
                          <circle r={2.5} fill={BP.dim} stroke="none" />
                        </g>
                      );
                    })()}
                  </>
                ) : (
                  <FurnitureSymbol
                    item={item}
                    w={wPx}
                    l={lPx}
                    color={color}
                    fill={isSel ? BP.selectFill : BP.paper}
                  />
                )}
                {(item.category || "").toLowerCase() !== "lamp" && (
                  <text
                    transform={`rotate(${-item.rotationDeg})`}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={9}
                    fontFamily={BP_FONT}
                    fill={color}
                    stroke={isSel ? BP.selectFill : BP.paper}
                    strokeWidth={3}
                    paintOrder="stroke"
                  >
                    {label}
                  </text>
                )}
                {isSel && (
                  <>
                    {[
                      { hx: -wPx / 2, hy: -lPx / 2, cur: "nwse-resize" },
                      { hx: wPx / 2, hy: -lPx / 2, cur: "nesw-resize" },
                      { hx: wPx / 2, hy: lPx / 2, cur: "nwse-resize" },
                      { hx: -wPx / 2, hy: lPx / 2, cur: "nesw-resize" },
                    ].map((h, idx) => (
                      <rect
                        key={idx}
                        x={h.hx - 4}
                        y={h.hy - 4}
                        width={8}
                        height={8}
                        fill={BP.paper}
                        stroke={BP.select}
                        strokeWidth={1.5}
                        style={{ cursor: h.cur }}
                        onPointerDown={(ev) => {
                          if (ev.button !== 0) return;
                          ev.stopPropagation();
                          setResizeFurniture({
                            id: item.id,
                            cx: item.x,
                            cy: item.y,
                            rotationDeg: item.rotationDeg,
                          });
                        }}
                      />
                    ))}
                  </>
                )}
              </g>
            );
          })}

          {/* Active drawing preview */}
          {activeTool === "draw" && drawStart && cursorMeters && (
            <g pointerEvents="none">
              <line
                x1={drawStart.x * scale}
                y1={drawStart.y * scale}
                x2={cursorMeters.x * scale}
                y2={cursorMeters.y * scale}
                stroke={BP.select}
                strokeWidth={wallT}
                strokeDasharray="6 4"
                opacity={0.8}
              />
              {[drawStart, cursorMeters].map((p, i) => (
                <circle
                  key={i}
                  cx={p.x * scale}
                  cy={p.y * scale}
                  r={4}
                  fill={BP.select}
                />
              ))}
              <text
                x={((drawStart.x + cursorMeters.x) / 2) * scale}
                y={((drawStart.y + cursorMeters.y) / 2) * scale - 16}
                textAnchor="middle"
                fontSize={12}
                fontFamily={BP_FONT}
                fontWeight={700}
                fill={BP.select}
                stroke={BP.paper}
                strokeWidth={4}
                paintOrder="stroke"
              >
                {Math.hypot(
                  cursorMeters.x - drawStart.x,
                  cursorMeters.y - drawStart.y,
                ).toFixed(2)}{" "}
                m
              </text>
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}

interface FloorPlanToolbarProps {
  walls: FloorPlanWall[];
  openings: FloorPlanOpening[];
  activeTool: FloorPlanTool;
  setActiveTool: (t: FloorPlanTool) => void;
  selectedWallId: string | null;
  selectedOpeningId: string | null;
  defaultWallHeight: number;
  setDefaultWallHeight: (h: number) => void;
  onUpdateWall: (
    id: string,
    patch: Partial<FloorPlanWall> & { lengthMeters?: number },
  ) => void;
  onDeleteWall: (id: string) => void;
  onUpdateOpening: (id: string, patch: Partial<FloorPlanOpening>) => void;
  onDeleteOpening: (id: string) => void;
  onAddPresetRoom: (width: number, length: number) => void;
  onClearAll: () => void;
  onGenerateWalls: (mode: "replace" | "append") => void;
  furniture?: FloorPlanFurniture[];
  selectedFurnitureId?: string | null;
  onUpdateFurniture?: (id: string, patch: Partial<FloorPlanFurniture>) => void;
  onDeleteFurniture?: (id: string) => void;
  onAddFurniture?: (item: FurnitureCatalogItem) => void;
}

export function FloorPlanToolbar({
  walls,
  openings,
  activeTool,
  setActiveTool,
  selectedWallId,
  selectedOpeningId,
  defaultWallHeight,
  setDefaultWallHeight,
  onUpdateWall,
  onDeleteWall,
  onUpdateOpening,
  onDeleteOpening,
  onAddPresetRoom,
  onClearAll,
  onGenerateWalls,
  furniture = [],
  selectedFurnitureId = null,
  onUpdateFurniture,
  onDeleteFurniture,
  onAddFurniture,
}: FloorPlanToolbarProps) {
  const [roomW, setRoomW] = useState(4);
  const [roomL, setRoomL] = useState(5);
  const [generateMode, setGenerateMode] = useState<"replace" | "append">(
    "replace",
  );
  const [catalog, setCatalog] = useState<FurnitureCatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoadingCatalog(true);
    fetch("/api/furniture")
      .then((r) => r.json())
      .then((res) => {
        if (mounted && Array.isArray(res?.data)) {
          setCatalog(res.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingCatalog(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const selectedWall = walls.find((w) => w.id === selectedWallId) || null;
  const selectedOpening =
    openings.find((o) => o.id === selectedOpeningId) || null;
  const selectedFurniture =
    furniture.find((f) => f.id === selectedFurnitureId) || null;

  const tools: { id: FloorPlanTool; label: string; icon: React.ReactNode }[] = [
    {
      id: "draw",
      label: "Gambar Dinding",
      icon: <PenTool className="w-4 h-4" />,
    },
    {
      id: "select",
      label: "Pilih / Geser",
      icon: <MousePointer2 className="w-4 h-4" />,
    },
    { id: "door", label: "Pintu", icon: <DoorOpen className="w-4 h-4" /> },
    { id: "window", label: "Jendela", icon: <AppWindow className="w-4 h-4" /> },
    {
      id: "opening",
      label: "Bukaan",
      icon: <SquareDashedBottom className="w-4 h-4" />,
    },
    {
      id: "lamp",
      label: "Lampu",
      icon: <Lightbulb className="w-4 h-4" />,
    },
  ];

  return (
    <div className="p-4 space-y-5 text-slate-800 bg-white">
      {/* Step 1 Header */}
      {/* <div>
        <h2 className="text-sm font-bold text-slate-900">Step 1 — Create Floor Plan</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Gambar tata letak ruangan, atur dimensi dinding, dan tandai pintu, jendela, atau bukaan.
        </p>
      </div> */}

      {/* Tools */}
      <div>
        <label className="font-medium uppercase text-[10px] tracking-widest">
          Alat Gambar
        </label>
        <div className="grid grid-cols-10 gap-1.5 pt-[1rem]">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTool(t.id)}
              title={t.label}
              className={`flex py-[.5rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 ${
                activeTool === t.id
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                  : "bg-[#F5F5F5] hover:bg-[#E2E2E2]"
              }`}
            >
              {t.icon}
              {/* <span>{t.label}</span> */}
            </button>
          ))}
        </div>
      </div>

      {/* Default Wall Height */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <label className="font-bold text-[10px] font-medium">
            Tinggi Dinding Default (m)
          </label>
          <input
            type="number"
            step="0.1"
            min="1"
            max="10"
            value={defaultWallHeight}
            onChange={(e) =>
              setDefaultWallHeight(Math.max(1, Number(e.target.value) || 3))
            }
            className="w-20 px-2 py-1 text-xs font-semibold border border-slate-300 rounded bg-white text-right"
          />
        </div>
      </div>

      {/* Quick Room Preset */}
      {/* <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <Square className="w-3.5 h-3.5 text-indigo-600" /> ruangan persegi
          </span>
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] text-rose-600 hover:underline flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" /> Hapus Semua
          </button>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <span className="text-[10px] text-slate-500">Lebar (m)</span>
            <input
              type="number"
              step="0.5"
              min="1"
              value={roomW}
              onChange={(e) =>
                setRoomW(Math.max(1, Number(e.target.value) || 4))
              }
              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
            />
          </div>
          <div className="flex-1">
            <span className="text-[10px] text-slate-500">Panjang (m)</span>
            <input
              type="number"
              step="0.5"
              min="1"
              value={roomL}
              onChange={(e) =>
                setRoomL(Math.max(1, Number(e.target.value) || 5))
              }
              className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => onAddPresetRoom(roomW, roomL)}
            className="mt-4 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah
          </button>
        </div>
      </div> */}

      {/* Dinding Terpilih Inspector */}
      {selectedWall && (
        <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-900">
              Dinding Terpilih
            </span>
            <button
              type="button"
              onClick={() => onDeleteWall(selectedWall.id)}
              className="text-rose-600 hover:text-rose-700 p-1 rounded hover:bg-rose-50"
              title="Hapus Dinding"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-3">
              <label className="text-[10px] text-slate-600">Nama</label>
              <input
                type="text"
                value={selectedWall.name}
                onChange={(e) =>
                  onUpdateWall(selectedWall.id, { name: e.target.value })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-600">Panjang (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={Number(wallLengthMeters(selectedWall).toFixed(2))}
                onChange={(e) => {
                  const val = Math.max(0.2, Number(e.target.value) || 0.2);
                  onUpdateWall(selectedWall.id, { lengthMeters: val });
                }}
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-600">Tinggi (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.5"
                value={selectedWall.heightMeters}
                onChange={(e) =>
                  onUpdateWall(selectedWall.id, {
                    heightMeters: Math.max(0.5, Number(e.target.value) || 3),
                  })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* Selected Opening Inspector */}
      {selectedOpening && (
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-900 capitalize">
              Selected {selectedOpening.type}
            </span>
            <button
              type="button"
              onClick={() => onDeleteOpening(selectedOpening.id)}
              className="text-rose-600 hover:text-rose-700 p-1 rounded hover:bg-rose-50"
              title="Hapus Bukaan"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-slate-600">Jarak (m)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={selectedOpening.offsetMeters}
                onChange={(e) =>
                  onUpdateOpening(selectedOpening.id, {
                    offsetMeters: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-600">Lebar (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={selectedOpening.widthMeters}
                onChange={(e) =>
                  onUpdateOpening(selectedOpening.id, {
                    widthMeters: Math.max(0.2, Number(e.target.value) || 0.9),
                  })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-600">Tinggi (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={selectedOpening.heightMeters}
                onChange={(e) =>
                  onUpdateOpening(selectedOpening.id, {
                    heightMeters: Math.max(0.2, Number(e.target.value) || 2.1),
                  })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* Selected Furniture Inspector */}
      {selectedFurniture && (
        <div className="bg-violet-50/70 border border-violet-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-violet-900">
              {selectedFurniture.name}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateFurniture?.(selectedFurniture.id, {
                    rotationDeg: (selectedFurniture.rotationDeg + 90) % 360,
                  })
                }
                className="text-[11px] font-semibold text-[#7B6DED] hover:bg-violet-100 px-2 py-0.5 rounded"
                title="Putar 90°"
              >
                Putar 90°
              </button>
              <button
                type="button"
                onClick={() => onDeleteFurniture?.(selectedFurniture.id)}
                className="text-rose-600 hover:text-rose-700 p-1 rounded hover:bg-rose-50"
                title="Hapus Furniture"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-slate-600">Lebar (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={selectedFurniture.widthMeters}
                onChange={(e) =>
                  onUpdateFurniture?.(selectedFurniture.id, {
                    widthMeters: Math.max(0.2, Number(e.target.value) || 1),
                  })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-600">Panjang (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={selectedFurniture.lengthMeters}
                onChange={(e) =>
                  onUpdateFurniture?.(selectedFurniture.id, {
                    lengthMeters: Math.max(0.2, Number(e.target.value) || 1),
                  })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-600">Tinggi (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                value={selectedFurniture.heightMeters}
                onChange={(e) =>
                  onUpdateFurniture?.(selectedFurniture.id, {
                    heightMeters: Math.max(0.2, Number(e.target.value) || 0.5),
                  })
                }
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* Furniture Catalog (Drag & Drop to 2D Canvas) */}
      <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Katalog Furniture
          </span>
          <span className="text-[10px] text-slate-400">Tarik ke kanvas</span>
        </div>
        {loadingCatalog ? (
          <p className="text-xs text-slate-400 py-2">Memuat furniture...</p>
        ) : catalog.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-2">
            Belum ada furniture di database.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
            {catalog.map((item) => (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    "application/furniture-item",
                    JSON.stringify(item),
                  );
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => onAddFurniture?.(item)}
                className="flex flex-col items-center p-2 rounded-xl bg-white border border-slate-200 hover:border-[#7B6DED] hover:shadow-sm cursor-grab active:cursor-grabbing transition-all text-center"
                title="Tarik ke kanvas 2D atau klik untuk menambahkan"
              >
                <img
                  src={item.thumbnail_url}
                  alt={item.name}
                  className="w-12 h-12 object-cover rounded-lg mb-1.5 bg-slate-100"
                />
                <span className="text-[11px] font-bold text-slate-700 truncate w-full">
                  {item.name}
                </span>
                <span className="text-[10px] text-slate-400">
                  {item.width_meters}×{item.length_meters}m
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Wall Segments Summary */}
      <div>
        <div className="flex items-center justify-between mb-[1rem]">
          <span className="font-medium uppercase text-[10px] tracking-widest">
            Segmen Dinding ({walls.length})
          </span>
        </div>
        {walls.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-2">
            No walls drawn yet. Use Draw Wall or Ruangan Persegi Cepat above.
          </p>
        ) : (
          <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
            {walls.map((w) => {
              const countOps = openings.filter((o) => o.wallId === w.id).length;
              return (
                <div
                  key={w.id}
                  className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200"
                >
                  <span className="font-bold text-[10px] font-medium">
                    {w.name}
                  </span>
                  <span className="font-bold text-[10px] font-medium">
                    {wallLengthMeters(w).toFixed(2)}m ×{" "}
                    {w.heightMeters.toFixed(1)}m
                    {countOps > 0 ? ` · ${countOps} bukaan` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Step 2 — Generate Wall Designs */}
      <div className="pt-2 border-t border-slate-200 space-y-2.5">
        {/* <div>
          <h3 className="text-sm font-bold text-slate-900">
            Step 2 — Generate the Walls
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Converts each wall segment into a separate wall design item with its
            length, height, and openings.
          </p>
        </div> */}

        <div className="flex items-center gap-3 text-xs text-slate-600">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="genMode"
              checked={generateMode === "replace"}
              onChange={() => setGenerateMode("replace")}
            />
            Ganti dinding saat ini
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="genMode"
              checked={generateMode === "append"}
              onChange={() => setGenerateMode("append")}
            />
            Tambahkan ke yang ada
          </label>
        </div>

        <button
          type="button"
          disabled={walls.length === 0}
          onClick={() => onGenerateWalls(generateMode)}
          className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          <Sparkles className="w-4 h-4" />
          Buat Desain Dinding ({walls.length})
        </button>
      </div>
    </div>
  );
}
