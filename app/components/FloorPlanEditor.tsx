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

export type FloorPlanTool = "draw" | "select" | "door" | "window" | "opening";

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
const ENDPOINT_SNAP_METERS = 0.35;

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
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 80, y: 80 });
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
  const [dragJoint, setDragJoint] = useState<{ x: number; y: number } | null>(null);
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
    (clientX: number, clientY: number, snap = true) => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      const rawX = (clientX - rect.left - pan.x) / (PX_PER_METER * zoom);
      const rawY = (clientY - rect.top - pan.y) / (PX_PER_METER * zoom);

      if (!snap) return { x: rawX, y: rawY };

      // Snap to existing wall endpoints first
      for (const w of walls) {
        if (Math.hypot(rawX - w.x1, rawY - w.y1) < ENDPOINT_SNAP_METERS) {
          return { x: w.x1, y: w.y1 };
        }
        if (Math.hypot(rawX - w.x2, rawY - w.y2) < ENDPOINT_SNAP_METERS) {
          return { x: w.x2, y: w.y2 };
        }
      }

      return { x: snapValue(rawX), y: snapValue(rawY) };
    },
    [pan, zoom, walls],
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
      const pt = clientToMeters(e.clientX, e.clientY, true);
      if (pt.x !== dragJoint.x || pt.y !== dragJoint.y) {
        onMoveJoint(dragJoint.x, dragJoint.y, pt.x, pt.y);
        setDragJoint(pt);
      }
      return;
    }

    if (dragWall) {
      const pt = clientToMeters(e.clientX, e.clientY, true);
      const dx = Number((pt.x - dragWall.lastX).toFixed(2));
      const dy = Number((pt.y - dragWall.lastY).toFixed(2));
      if (dx !== 0 || dy !== 0) {
        onMoveWall(dragWall.id, dx, dy);
        setDragWall({ id: dragWall.id, lastX: pt.x, lastY: pt.y });
      }
      return;
    }

    if (dragFurniture) {
      const pt = clientToMeters(e.clientX, e.clientY, true);
      onMoveFurniture?.(
        dragFurniture.id,
        Number((pt.x - dragFurniture.offsetX).toFixed(2)),
        Number((pt.y - dragFurniture.offsetY).toFixed(2))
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

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
    }
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) =>
      Math.max(0.4, Math.min(2.5, Number((z * factor).toFixed(2)))),
    );
  };

  const scale = PX_PER_METER * zoom;

  return (
    <div
      className="relative w-full h-full bg-[#fdfbf7] select-none overflow-hidden"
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
      <div className="absolute top-3 left-3 z-10 bg-white/90 backdrop-blur border border-slate-200 rounded-lg px-3 py-2 shadow-sm text-xs text-slate-600 flex items-center gap-3">
        <span className="font-semibold text-indigo-700">
          Langkah 1: Denah Lantai 2D
        </span>
        <span className="text-slate-400">|</span>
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
      </div>

      {/* Bottom-right zoom controls */}
      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 bg-white/90 border border-slate-200 rounded-lg p-1 shadow-sm">
        <button
          type="button"
          onClick={() =>
            setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))
          }
          className="p-1.5 hover:bg-slate-100 rounded text-slate-600"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-xs font-medium text-slate-600 px-1.5">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))
          }
          className="p-1.5 hover:bg-slate-100 rounded text-slate-600"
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
        onWheel={handleWheel}
      >
        <defs>
          <pattern
            id="fp-minor-grid"
            width={scale * 0.25}
            height={scale * 0.25}
            patternUnits="userSpaceOnUse"
            x={pan.x}
            y={pan.y}
          >
            <path
              d={`M ${scale * 0.25} 0 L 0 0 0 ${scale * 0.25}`}
              fill="none"
              stroke="#f1ede4"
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
              stroke="#e5dfd3"
              strokeWidth="1.2"
            />
          </pattern>
        </defs>

        <rect width="100%" height="100%" fill="url(#fp-major-grid)" />

        <g transform={`translate(${pan.x}, ${pan.y})`}>
          {/* Drawn walls */}
          {walls.map((w) => {
            const x1 = w.x1 * scale;
            const y1 = w.y1 * scale;
            const x2 = w.x2 * scale;
            const y2 = w.y2 * scale;
            const len = wallLengthMeters(w);
            const isSelected = w.id === selectedWallId;
            const midX = (x1 + x2) / 2;
            const midY = (y1 + y2) / 2;
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const wallOpenings = openings.filter((o) => o.wallId === w.id);

            return (
              <g key={w.id}>
                {/* Hit area */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="transparent"
                  strokeWidth={18}
                />
                {/* Wall body */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isSelected ? "#7B6DED" : "#1e293b"}
                  strokeWidth={isSelected ? 10 : 8}
                  strokeLinecap="round"
                  className={activeTool === "select" ? "cursor-move" : undefined}
                  onPointerDown={(ev) => {
                    if (activeTool === "select" && ev.button === 0) {
                      ev.stopPropagation();
                      onSelectWall(w.id);
                      onSelectOpening(null);
                      const pt = clientToMeters(ev.clientX, ev.clientY, true);
                      setDragWall({ id: w.id, lastX: pt.x, lastY: pt.y });
                    }
                  }}
                />
                {/* Endpoints (Joints) */}
                <circle
                  cx={x1}
                  cy={y1}
                  r={activeTool === "select" ? 6 : 4.5}
                  fill={isSelected ? "#7B6DED" : "#0f172a"}
                  stroke="#ffffff"
                  strokeWidth={activeTool === "select" ? 1.5 : 0}
                  className={activeTool === "select" ? "cursor-grab active:cursor-grabbing" : undefined}
                  onPointerDown={(ev) => {
                    if (activeTool === "select" && ev.button === 0) {
                      ev.stopPropagation();
                      onSelectWall(w.id);
                      onSelectOpening(null);
                      setDragJoint({ x: w.x1, y: w.y1 });
                    }
                  }}
                />
                <circle
                  cx={x2}
                  cy={y2}
                  r={activeTool === "select" ? 6 : 4.5}
                  fill={isSelected ? "#7B6DED" : "#0f172a"}
                  stroke="#ffffff"
                  strokeWidth={activeTool === "select" ? 1.5 : 0}
                  className={activeTool === "select" ? "cursor-grab active:cursor-grabbing" : undefined}
                  onPointerDown={(ev) => {
                    if (activeTool === "select" && ev.button === 0) {
                      ev.stopPropagation();
                      onSelectWall(w.id);
                      onSelectOpening(null);
                      setDragJoint({ x: w.x2, y: w.y2 });
                    }
                  }}
                />

                {/* Openings on this wall */}
                {wallOpenings.map((op) => {
                  const ux = len > 0 ? (w.x2 - w.x1) / len : 1;
                  const uy = len > 0 ? (w.y2 - w.y1) / len : 0;
                  const ox1 = (w.x1 + ux * op.offsetMeters) * scale;
                  const oy1 = (w.y1 + uy * op.offsetMeters) * scale;
                  const ox2 =
                    (w.x1 + ux * (op.offsetMeters + op.widthMeters)) * scale;
                  const oy2 =
                    (w.y1 + uy * (op.offsetMeters + op.widthMeters)) * scale;
                  const isOpSelected = op.id === selectedOpeningId;

                  const strokeColor =
                    op.type === "door"
                      ? "#16a34a"
                      : op.type === "window"
                        ? "#0284c7"
                        : "#d97706";

                  return (
                    <g
                      key={op.id}
                      onPointerDown={(ev) => {
                        if (activeTool === "select" && ev.button === 0) {
                          ev.stopPropagation();
                          onSelectOpening(op.id);
                          onSelectWall(w.id);
                          const rawPt = clientToMeters(
                            ev.clientX,
                            ev.clientY,
                            false,
                          );
                          const proj = projectPointOnSegment(
                            rawPt.x,
                            rawPt.y,
                            w.x1,
                            w.y1,
                            w.x2,
                            w.y2,
                          );
                          const distAlongWall = proj.t * len;
                          setDragOpening({
                            id: op.id,
                            wallId: w.id,
                            mode: "move",
                            grabOffsetMeters: distAlongWall - op.offsetMeters,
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
                      <line
                        x1={ox1}
                        y1={oy1}
                        x2={ox2}
                        y2={oy2}
                        stroke="#fdfbf7"
                        strokeWidth={12}
                      />
                      <line
                        x1={ox1}
                        y1={oy1}
                        x2={ox2}
                        y2={oy2}
                        stroke={strokeColor}
                        strokeWidth={isOpSelected ? 7 : 5}
                        strokeDasharray={
                          op.type === "opening" ? "5 4" : undefined
                        }
                      />
                      {isOpSelected && (
                        <>
                          <circle
                            cx={ox1}
                            cy={oy1}
                            r={6}
                            fill="#ffffff"
                            stroke={strokeColor}
                            strokeWidth={2.5}
                            className="cursor-ew-resize"
                            onPointerDown={(ev) => {
                              if (ev.button !== 0) return;
                              ev.stopPropagation();
                              setDragOpening({
                                id: op.id,
                                wallId: w.id,
                                mode: "resize-start",
                                grabOffsetMeters: 0,
                                initialOffset: op.offsetMeters,
                                initialWidth: op.widthMeters,
                              });
                            }}
                          />
                          <circle
                            cx={ox2}
                            cy={oy2}
                            r={6}
                            fill="#ffffff"
                            stroke={strokeColor}
                            strokeWidth={2.5}
                            className="cursor-ew-resize"
                            onPointerDown={(ev) => {
                              if (ev.button !== 0) return;
                              ev.stopPropagation();
                              setDragOpening({
                                id: op.id,
                                wallId: w.id,
                                mode: "resize-end",
                                grabOffsetMeters: 0,
                                initialOffset: op.offsetMeters,
                                initialWidth: op.widthMeters,
                              });
                            }}
                          />
                        </>
                      )}
                    </g>
                  );
                })}

                {/* Dimension label */}
                <g transform={`translate(${midX}, ${midY})`}>
                  <rect
                    x={-34}
                    y={-22}
                    width={68}
                    height={18}
                    rx={4}
                    fill={isSelected ? "#4f46e5" : "#ffffff"}
                    stroke={isSelected ? "#4f46e5" : "#cbd5e1"}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={-10}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={600}
                    fill={isSelected ? "#ffffff" : "#334155"}
                  >
                    {len.toFixed(2)} m
                  </text>
                </g>

                {/* Wall name tag */}
                <text
                  x={midX - Math.sin(angle) * 16}
                  y={midY + Math.cos(angle) * 16}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill="#64748b"
                >
                  {w.name}
                </text>
              </g>
            );
          })}

          {/* Placed Furniture (2D Top View) */}
          {furniture.map((item) => {
            const wPx = item.widthMeters * scale;
            const lPx = item.lengthMeters * scale;
            const isSel = item.id === selectedFurnitureId;
            const cat = (item.category || "").toLowerCase();
            const stroke = isSel ? "#7B6DED" : "#334155";

            return (
              <g
                key={item.id}
                transform={`translate(${item.x * scale}, ${item.y * scale}) rotate(${item.rotationDeg})`}
                className={activeTool === "select" ? "cursor-move" : "cursor-pointer"}
                onPointerDown={(ev) => {
                  if (ev.button !== 0) return;
                  ev.stopPropagation();
                  onSelectFurniture?.(item.id);
                  onSelectWall(null);
                  onSelectOpening(null);
                  if (activeTool === "select") {
                    const pt = clientToMeters(ev.clientX, ev.clientY, true);
                    setDragFurniture({
                      id: item.id,
                      offsetX: pt.x - item.x,
                      offsetY: pt.y - item.y,
                    });
                  }
                }}
              >
                {/* Outer bounding box */}
                <rect
                  x={-wPx / 2}
                  y={-lPx / 2}
                  width={wPx}
                  height={lPx}
                  rx={4}
                  fill={isSel ? "#ede9fe" : "#f8fafc"}
                  stroke={stroke}
                  strokeWidth={isSel ? 2.5 : 1.5}
                />
                {/* Category-specific 2D top-down architectural detail */}
                {cat === "bed" && (
                  <>
                    {/* Headboard */}
                    <rect
                      x={-wPx / 2}
                      y={-lPx / 2}
                      width={wPx}
                      height={Math.max(6, lPx * 0.08)}
                      fill={stroke}
                      rx={2}
                    />
                    {/* Two pillows */}
                    <rect
                      x={-wPx * 0.42}
                      y={-lPx / 2 + Math.max(8, lPx * 0.11)}
                      width={wPx * 0.38}
                      height={lPx * 0.18}
                      rx={3}
                      fill="#ffffff"
                      stroke={stroke}
                      strokeWidth={1}
                    />
                    <rect
                      x={wPx * 0.04}
                      y={-lPx / 2 + Math.max(8, lPx * 0.11)}
                      width={wPx * 0.38}
                      height={lPx * 0.18}
                      rx={3}
                      fill="#ffffff"
                      stroke={stroke}
                      strokeWidth={1}
                    />
                    {/* Blanket fold line */}
                    <line
                      x1={-wPx / 2 + 2}
                      y1={-lPx * 0.05}
                      x2={wPx / 2 - 2}
                      y2={-lPx * 0.05}
                      stroke={stroke}
                      strokeWidth={1}
                      strokeDasharray="4 3"
                    />
                  </>
                )}
                {cat === "sofa" && (
                  <>
                    {/* Backrest */}
                    <rect
                      x={-wPx / 2}
                      y={-lPx / 2}
                      width={wPx}
                      height={lPx * 0.24}
                      rx={3}
                      fill="#e2e8f0"
                      stroke={stroke}
                      strokeWidth={1}
                    />
                    {/* Armrests */}
                    <rect
                      x={-wPx / 2}
                      y={-lPx / 2}
                      width={wPx * 0.12}
                      height={lPx}
                      rx={2}
                      fill="#e2e8f0"
                      stroke={stroke}
                      strokeWidth={1}
                    />
                    <rect
                      x={wPx / 2 - wPx * 0.12}
                      y={-lPx / 2}
                      width={wPx * 0.12}
                      height={lPx}
                      rx={2}
                      fill="#e2e8f0"
                      stroke={stroke}
                      strokeWidth={1}
                    />
                  </>
                )}
                {cat === "wardrobe" && (
                  <>
                    <line
                      x1={-wPx / 2}
                      y1={-lPx / 2}
                      x2={wPx / 2}
                      y2={lPx / 2}
                      stroke={stroke}
                      strokeWidth={1}
                      opacity={0.45}
                    />
                    <line
                      x1={wPx / 2}
                      y1={-lPx / 2}
                      x2={-wPx / 2}
                      y2={lPx / 2}
                      stroke={stroke}
                      strokeWidth={1}
                      opacity={0.45}
                    />
                  </>
                )}
                <text
                  x={0}
                  y={cat === "bed" ? lPx * 0.22 : 3}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={600}
                  fill="#475569"
                >
                  {item.name}
                </text>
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
                        x={h.hx - 5}
                        y={h.hy - 5}
                        width={10}
                        height={10}
                        rx={2}
                        fill="#ffffff"
                        stroke="#7B6DED"
                        strokeWidth={2}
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
            <g>
              <line
                x1={drawStart.x * scale}
                y1={drawStart.y * scale}
                x2={cursorMeters.x * scale}
                y2={cursorMeters.y * scale}
                stroke="#6366f1"
                strokeWidth={6}
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
              <circle
                cx={drawStart.x * scale}
                cy={drawStart.y * scale}
                r={5}
                fill="#4f46e5"
              />
              <circle
                cx={cursorMeters.x * scale}
                cy={cursorMeters.y * scale}
                r={5}
                fill="#6366f1"
              />
              <g
                transform={`translate(${((drawStart.x + cursorMeters.x) / 2) * scale}, ${
                  ((drawStart.y + cursorMeters.y) / 2) * scale - 16
                })`}
              >
                <rect
                  x={-30}
                  y={-10}
                  width={60}
                  height={18}
                  rx={4}
                  fill="#4f46e5"
                />
                <text
                  x={0}
                  y={3}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill="#ffffff"
                >
                  {Math.hypot(
                    cursorMeters.x - drawStart.x,
                    cursorMeters.y - drawStart.y,
                  ).toFixed(2)}{" "}
                  m
                </text>
              </g>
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
  const selectedOpening = openings.find((o) => o.id === selectedOpeningId) || null;
  const selectedFurniture = furniture.find((f) => f.id === selectedFurnitureId) || null;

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
                    JSON.stringify(item)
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
