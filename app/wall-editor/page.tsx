"use client";
import { useRef, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Toolbar from "../components/Toolbar";
import ColoringToolbar from "../components/ColoringToolbar";
import {
  FloorPlanCanvas,
  FloorPlanToolbar,
  FloorPlanWall,
  FloorPlanOpening,
  FloorPlanTool,
  FloorPlanFurniture,
  FurnitureCatalogItem,
  wallLengthMeters,
} from "../components/FloorPlanEditor";
import { useCanvasStore, SCALE } from "../store/useCanvasStore";

const WallEditor = dynamic(() => import("../components/WallEditor"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-[#fdfbf7] flex items-center justify-center">
      <div className="animate-pulse text-slate-400">Loading Editor...</div>
    </div>
  ),
});

const Room3DViewer = dynamic(() => import("../components/Room3DViewer"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-slate-50 flex items-center justify-center">
      <div className="animate-pulse text-slate-400">Memuat Tampilan 3D...</div>
    </div>
  ),
});

export default function WallEditorPage() {
  const wallEditorRef = useRef<any>(null);
  const [activeTab, setActiveTab] = useState<"floorplan" | "3d" | "editor" | "coloring">("floorplan");
  const [isToolbarOpen, setIsToolbarOpen] = useState(true);

  const {
    walls,
    activeWallId,
    setActiveWall,
    generateWallsFromFloorPlan,
    floorPlan,
    setFloorPlan,
  } = useCanvasStore();

  // Floor Plan (Step 1) state backed by useCanvasStore so it persists with project save/load
  const fpWalls = (floorPlan?.walls || []) as FloorPlanWall[];
  const fpOpenings = (floorPlan?.openings || []) as FloorPlanOpening[];
  const fpFurniture = (floorPlan?.furniture || []) as FloorPlanFurniture[];
  const fpDefaultHeight = floorPlan?.defaultHeight ?? 3;

  const setFpWalls = (updater: FloorPlanWall[] | ((prev: FloorPlanWall[]) => FloorPlanWall[])) => {
    setFloorPlan((prev) => ({
      ...prev,
      walls: typeof updater === "function" ? updater(prev.walls as FloorPlanWall[]) : updater,
    }));
  };
  const setFpOpenings = (updater: FloorPlanOpening[] | ((prev: FloorPlanOpening[]) => FloorPlanOpening[])) => {
    setFloorPlan((prev) => ({
      ...prev,
      openings: typeof updater === "function" ? updater(prev.openings as FloorPlanOpening[]) : updater,
    }));
  };
  const setFpFurniture = (updater: FloorPlanFurniture[] | ((prev: FloorPlanFurniture[]) => FloorPlanFurniture[])) => {
    setFloorPlan((prev) => ({
      ...prev,
      furniture: typeof updater === "function" ? updater(prev.furniture as FloorPlanFurniture[]) : updater,
    }));
  };
  const setFpDefaultHeight = (h: number) => {
    setFloorPlan((prev) => ({ ...prev, defaultHeight: h }));
  };
  const [fpHistory, setFpHistory] = useState<
    { walls: FloorPlanWall[]; openings: FloorPlanOpening[] }[]
  >([]);
  const [fpFuture, setFpFuture] = useState<
    { walls: FloorPlanWall[]; openings: FloorPlanOpening[] }[]
  >([]);
  const [fpTool, setFpTool] = useState<FloorPlanTool>("draw");
  const [fpSelectedWallId, setFpSelectedWallId] = useState<string | null>(null);
  const [fpSelectedOpeningId, setFpSelectedOpeningId] = useState<string | null>(null);
  const [fpSelectedFurnitureId, setFpSelectedFurnitureId] = useState<string | null>(null);

  const handleAddFpFurniture = (item: FurnitureCatalogItem, x?: number, y?: number) => {
    const id = `fp-furn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let px = x;
    let py = y;
    if (px === undefined || py === undefined) {
      if (fpWalls.length > 0) {
        const xs = fpWalls.flatMap((w) => [w.x1, w.x2]);
        const ys = fpWalls.flatMap((w) => [w.y1, w.y2]);
        px = (Math.min(...xs) + Math.max(...xs)) / 2;
        py = (Math.min(...ys) + Math.max(...ys)) / 2;
      } else {
        px = 2.5;
        py = 2.5;
      }
    }
    setFpFurniture((prev) => [
      ...prev,
      {
        id,
        furnitureId: item.id,
        name: item.name,
        category: item.category,
        x: Number(px.toFixed(2)),
        y: Number(py.toFixed(2)),
        widthMeters: Number(item.width_meters) || 1.6,
        lengthMeters: Number(item.length_meters) || 2.0,
        heightMeters: Number(item.height_meters) || 0.8,
        rotationDeg: 0,
        modelUrl: item.model_url,
      },
    ]);
    setFpSelectedFurnitureId(id);
  };

  const handleMoveFpFurniture = (id: string, x: number, y: number) => {
    setFpFurniture((prev) => prev.map((f) => (f.id === id ? { ...f, x, y } : f)));
  };

  const handleUpdateFpFurniture = (id: string, patch: Partial<FloorPlanFurniture>) => {
    setFpFurniture((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const handleDeleteFpFurniture = (id: string) => {
    setFpFurniture((prev) => prev.filter((f) => f.id !== id));
    if (fpSelectedFurnitureId === id) setFpSelectedFurnitureId(null);
  };

  const pushFpHistory = () => {
    setFpHistory((prev) => [...prev.slice(-29), { walls: fpWalls, openings: fpOpenings }]);
    setFpFuture([]);
  };

  const handleFpUndo = () => {
    setFpHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFpFuture((f) => [...f, { walls: fpWalls, openings: fpOpenings }]);
      setFpWalls(last.walls);
      setFpOpenings(last.openings);
      return prev.slice(0, -1);
    });
  };

  const handleFpRedo = () => {
    setFpFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setFpHistory((h) => [...h, { walls: fpWalls, openings: fpOpenings }]);
      setFpWalls(next.walls);
      setFpOpenings(next.openings);
      return prev.slice(0, -1);
    });
  };

  const handleAddFpWall = (x1: number, y1: number, x2: number, y2: number) => {
    pushFpHistory();
    const id = `fp-wall-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setFpWalls((prev) => [
      ...prev,
      {
        id,
        name: `Dinding ${prev.length + 1}`,
        x1,
        y1,
        x2,
        y2,
        heightMeters: fpDefaultHeight,
      },
    ]);
  };

  const handleUpdateFpWall = (
    id: string,
    patch: Partial<FloorPlanWall> & { lengthMeters?: number }
  ) => {
    setFpWalls((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        if (patch.lengthMeters !== undefined) {
          const curLen = wallLengthMeters(w) || 1;
          const ux = (w.x2 - w.x1) / curLen;
          const uy = (w.y2 - w.y1) / curLen;
          return {
            ...w,
            ...patch,
            x2: Number((w.x1 + ux * patch.lengthMeters).toFixed(3)),
            y2: Number((w.y1 + uy * patch.lengthMeters).toFixed(3)),
          };
        }
        return { ...w, ...patch };
      })
    );
  };

  const handleDeleteFpWall = (id: string) => {
    pushFpHistory();
    setFpWalls((prev) => prev.filter((w) => w.id !== id));
    setFpOpenings((prev) => prev.filter((o) => o.wallId !== id));
    if (fpSelectedWallId === id) setFpSelectedWallId(null);
  };

  const handleMoveFpJoint = (oldX: number, oldY: number, newX: number, newY: number) => {
    const tol = 0.05;
    setFpWalls((prev) =>
      prev.map((w) => {
        const match1 = Math.hypot(w.x1 - oldX, w.y1 - oldY) < tol;
        const match2 = Math.hypot(w.x2 - oldX, w.y2 - oldY) < tol;
        if (!match1 && !match2) return w;
        return {
          ...w,
          x1: match1 ? newX : w.x1,
          y1: match1 ? newY : w.y1,
          x2: match2 ? newX : w.x2,
          y2: match2 ? newY : w.y2,
        };
      })
    );
  };

  const handleMoveFpWall = (id: string, dx: number, dy: number) => {
    setFpWalls((prev) =>
      prev.map((w) =>
        w.id === id
          ? {
              ...w,
              x1: Number((w.x1 + dx).toFixed(2)),
              y1: Number((w.y1 + dy).toFixed(2)),
              x2: Number((w.x2 + dx).toFixed(2)),
              y2: Number((w.y2 + dy).toFixed(2)),
            }
          : w
      )
    );
  };

  const handleAddFpOpening = (
    wallId: string,
    type: "door" | "window" | "opening",
    offsetMeters: number
  ) => {
    const id = `fp-op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const widthMeters = type === "door" ? 0.9 : type === "window" ? 1.2 : 1.0;
    const heightMeters = type === "door" ? 2.1 : type === "window" ? 1.2 : 2.2;
    const sillHeightMeters = type === "window" ? 0.9 : 0;
    setFpOpenings((prev) => [
      ...prev,
      { id, wallId, type, offsetMeters, widthMeters, heightMeters, sillHeightMeters },
    ]);
    setFpSelectedOpeningId(id);
  };

  const handleUpdateFpOpening = (id: string, patch: Partial<FloorPlanOpening>) => {
    setFpOpenings((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  };

  const handleDeleteFpOpening = (id: string) => {
    setFpOpenings((prev) => prev.filter((o) => o.id !== id));
    if (fpSelectedOpeningId === id) setFpSelectedOpeningId(null);
  };

  const handleAddPresetRoom = (width: number, length: number) => {
    const base = Date.now();
    const ox = 1;
    const oy = 1;
    const newWalls: FloorPlanWall[] = [
      { id: `fp-wall-${base}-1`, name: `Dinding ${fpWalls.length + 1}`, x1: ox, y1: oy, x2: ox + width, y2: oy, heightMeters: fpDefaultHeight },
      { id: `fp-wall-${base}-2`, name: `Dinding ${fpWalls.length + 2}`, x1: ox + width, y1: oy, x2: ox + width, y2: oy + length, heightMeters: fpDefaultHeight },
      { id: `fp-wall-${base}-3`, name: `Dinding ${fpWalls.length + 3}`, x1: ox + width, y1: oy + length, x2: ox, y2: oy + length, heightMeters: fpDefaultHeight },
      { id: `fp-wall-${base}-4`, name: `Dinding ${fpWalls.length + 4}`, x1: ox, y1: oy + length, x2: ox, y2: oy, heightMeters: fpDefaultHeight },
    ];
    setFpWalls((prev) => [...prev, ...newWalls]);
  };

  const handleClearFloorPlan = () => {
    setFpWalls([]);
    setFpOpenings([]);
    setFpSelectedWallId(null);
    setFpSelectedOpeningId(null);
  };

  const handleGenerateWalls = (mode: "replace" | "append") => {
    const payload = fpWalls.map((w) => ({
      name: w.name,
      lengthMeters: Number(wallLengthMeters(w).toFixed(2)),
      heightMeters: w.heightMeters,
      openings: fpOpenings
        .filter((o) => o.wallId === w.id)
        .map((o) => ({
          type: o.type,
          offsetMeters: o.offsetMeters,
          widthMeters: o.widthMeters,
          heightMeters: o.heightMeters,
          sillHeightMeters: o.sillHeightMeters,
        })),
    }));
    // Build footprint polygon from wall start points (or bounding box fallback)
    let footprintMeters: { x: number; y: number }[] = [];
    if (fpWalls.length >= 3) {
      footprintMeters = fpWalls.map((w) => ({ x: w.x1, y: w.y1 }));
    } else if (fpWalls.length > 0) {
      const xs = fpWalls.flatMap((w) => [w.x1, w.x2]);
      const ys = fpWalls.flatMap((w) => [w.y1, w.y2]);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      footprintMeters = [
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY },
      ];
    }
    generateWallsFromFloorPlan(payload, mode, footprintMeters);
    setActiveTab("editor");
  };
  const currentActiveWall =
    walls.find((w) => w.id === activeWallId) || walls[0];

  // Ensure activeWallId is valid
  useEffect(() => {
    if (!activeWallId && currentActiveWall) {
      setActiveWall(currentActiveWall.id);
    }
  }, [activeWallId, currentActiveWall, setActiveWall]);

  // Sync Design Editor wall dimensions back to Denah 2D
  const syncSourceRef = useRef<"2d" | "design" | null>(null);

  useEffect(() => {
    if (syncSourceRef.current === "2d") {
      syncSourceRef.current = null;
      return;
    }
    if (fpWalls.length === 0) return;
    setFpWalls((prev) => {
      let changed = false;
      const next = prev.map((fpw) => {
        const dw = walls.find((w) => w.name === fpw.name && w.type === "wall");
        if (!dw || !dw.isClosed || dw.points.length < 3) return fpw;

        const minX = Math.min(...dw.points.map((p) => p.x));
        const maxX = Math.max(...dw.points.map((p) => p.x));
        const minY = Math.min(...dw.points.map((p) => p.y));
        const maxY = Math.max(...dw.points.map((p) => p.y));
        const newLen = Number(((maxX - minX) / SCALE).toFixed(2));
        const newHeight = Number(((maxY - minY) / SCALE).toFixed(2));
        const oldLen = wallLengthMeters(fpw);

        if (
          Math.abs(newLen - oldLen) < 0.02 &&
          Math.abs(newHeight - fpw.heightMeters) < 0.02
        ) {
          return fpw;
        }

        changed = true;
        const ux = oldLen > 0 ? (fpw.x2 - fpw.x1) / oldLen : 1;
        const uy = oldLen > 0 ? (fpw.y2 - fpw.y1) / oldLen : 0;
        return {
          ...fpw,
          x2: Number((fpw.x1 + ux * newLen).toFixed(3)),
          y2: Number((fpw.y1 + uy * newLen).toFixed(3)),
          heightMeters: newHeight > 0.2 ? newHeight : fpw.heightMeters,
        };
      });
      if (changed) syncSourceRef.current = "design";
      return changed ? next : prev;
    });
  }, [walls]);

  // Sync Denah 2D changes back to Design Editor walls
  useEffect(() => {
    if (syncSourceRef.current === "design") {
      syncSourceRef.current = null;
      return;
    }
    if (fpWalls.length === 0) return;
    useCanvasStore.setState((state) => {
      let changed = false;
      const nextWalls = state.walls.map((w) => {
        if (w.type !== "wall") return w;
        const fpw = fpWalls.find((fp) => fp.name === w.name);
        if (!fpw) return w;

        const newLenPx = Math.max(20, Math.round(wallLengthMeters(fpw) * SCALE));
        const newHeightPx = Math.max(20, Math.round(fpw.heightMeters * SCALE));
        const curMinX = w.points.length ? Math.min(...w.points.map((p) => p.x)) : 100;
        const curMaxX = w.points.length ? Math.max(...w.points.map((p) => p.x)) : 100;
        const curMinY = w.points.length ? Math.min(...w.points.map((p) => p.y)) : 100;
        const curMaxY = w.points.length ? Math.max(...w.points.map((p) => p.y)) : 100;
        const curLenPx = curMaxX - curMinX;
        const curHeightPx = curMaxY - curMinY;

        const wallOps = fpOpenings.filter((o) => o.wallId === fpw.id);
        const dimChanged =
          Math.abs(newLenPx - curLenPx) > 2 || Math.abs(newHeightPx - curHeightPx) > 2;
        const opsChanged = wallOps.length !== w.openings.length;

        if (!dimChanged && !opsChanged) return w;
        changed = true;

        const originX = w.points.length ? curMinX : 100;
        const originY = w.points.length ? curMinY : 100;
        return {
          ...w,
          points: dimChanged
            ? [
                { x: originX, y: originY },
                { x: originX + newLenPx, y: originY },
                { x: originX + newLenPx, y: originY + newHeightPx },
                { x: originX, y: originY + newHeightPx },
              ]
            : w.points,
          openings: wallOps.map((op, idx) => ({
            id: op.id,
            type: op.type === "window" ? ("window" as const) : ("door" as const),
            x: originX + Math.round(op.offsetMeters * SCALE),
            y:
              originY +
              Math.max(
                0,
                Math.round(
                  (fpw.heightMeters -
                    (op.type === "window" ? (op.sillHeightMeters ?? 0.9) : 0) -
                    op.heightMeters) *
                    SCALE
                )
              ),
            width: Math.max(10, Math.round(op.widthMeters * SCALE)),
            height: Math.max(10, Math.round(op.heightMeters * SCALE)),
            createdAt: Date.now() + idx,
          })),
        };
      });
      if (changed) syncSourceRef.current = "2d";
      return changed ? { walls: nextWalls } : state;
    });
  }, [fpWalls, fpOpenings]);

  // Sync custom wall profile (e.g. L-shape/slope) to opposite & side walls in Design Editor
  useEffect(() => {
    if (fpWalls.length < 3) return;
    const mainFpw = fpWalls.find((fp) => {
      const dw = walls.find((w) => w.name === fp.name && w.type === "wall");
      return dw && dw.isClosed && dw.points.length > 4;
    });
    if (!mainFpw) return;
    const mainDw = walls.find((w) => w.name === mainFpw.name && w.type === "wall");
    if (!mainDw) return;

    const pts = mainDw.points;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const maxY = Math.max(...pts.map((p) => p.y));
    const spanX = Math.max(1, maxX - minX);
    const mainLen = wallLengthMeters(mainFpw) || 1;
    const ux = (mainFpw.x2 - mainFpw.x1) / mainLen;
    const uy = (mainFpw.y2 - mainFpw.y1) / mainLen;

    const topPts = pts
      .filter((p) => p.y < maxY - 10)
      .sort((a, b) => a.x - b.x);
    if (topPts.length < 2) return;
    const startH = Math.max(0.2, (maxY - topPts[0].y) / SCALE);
    const endH = Math.max(0.2, (maxY - topPts[topPts.length - 1].y) / SCALE);

    useCanvasStore.setState((state) => {
      let changed = false;
      const nextWalls = state.walls.map((w) => {
        if (w.id === mainDw.id || w.type !== "wall" || w.points.length > 4) return w;
        const fpw = fpWalls.find((fp) => fp.name === w.name);
        if (!fpw) return w;

        const wLen = wallLengthMeters(fpw) || 1;
        const wx = (fpw.x2 - fpw.x1) / wLen;
        const wy = (fpw.y2 - fpw.y1) / wLen;
        const originX = w.points.length ? Math.min(...w.points.map((p) => p.x)) : 100;
        const originY = w.points.length ? Math.max(...w.points.map((p) => p.y)) : 100 + Math.round(fpw.heightMeters * SCALE);
        const wSpanPx = Math.round(wLen * SCALE);

        if (Math.abs(ux * wx + uy * wy) > 0.9) {
          // Opposite parallel wall: copy custom profile
          const sameDir = ux * wx + uy * wy > 0;
          const newPts = pts.map((p) => ({
            x: originX + Math.round(((sameDir ? p.x - minX : maxX - p.x) / spanX) * wSpanPx),
            y: originY - Math.round(maxY - p.y),
          }));
          changed = true;
          return { ...w, points: newPts, isClosed: true };
        } else {
          // Side wall: flat top matching profile height at that end
          const midX = (fpw.x1 + fpw.x2) / 2;
          const midY = (fpw.y1 + fpw.y2) / 2;
          const dStart = Math.hypot(midX - mainFpw.x1, midY - mainFpw.y1);
          const dEnd = Math.hypot(midX - mainFpw.x2, midY - mainFpw.y2);
          const sideHPx = Math.round((dStart <= dEnd ? startH : endH) * SCALE);
          const curHPx = w.points.length ? Math.max(...w.points.map((p) => p.y)) - Math.min(...w.points.map((p) => p.y)) : 0;
          if (Math.abs(curHPx - sideHPx) <= 2) return w;
          changed = true;
          return {
            ...w,
            points: [
              { x: originX, y: originY - sideHPx },
              { x: originX + wSpanPx, y: originY - sideHPx },
              { x: originX + wSpanPx, y: originY },
              { x: originX, y: originY },
            ],
            isClosed: true,
          };
        }
      });
      return changed ? { walls: nextWalls } : state;
    });
  }, [walls, fpWalls]);

  return (
    <main className="flex flex-col md:flex-row h-screen overflow-hidden bg-slate-50">
      <div className="flex-1 min-h-0 relative">
        {activeTab === "floorplan" ? (
          <FloorPlanCanvas
            walls={fpWalls}
            openings={fpOpenings}
            activeTool={fpTool}
            selectedWallId={fpSelectedWallId}
            selectedOpeningId={fpSelectedOpeningId}
            defaultWallHeight={fpDefaultHeight}
            onAddWall={handleAddFpWall}
            onSelectWall={setFpSelectedWallId}
            onSelectOpening={setFpSelectedOpeningId}
            onAddOpening={handleAddFpOpening}
            onUpdateOpening={handleUpdateFpOpening}
            onMoveJoint={handleMoveFpJoint}
            onMoveWall={handleMoveFpWall}
            onUndo={handleFpUndo}
            onRedo={handleFpRedo}
            furniture={fpFurniture}
            selectedFurnitureId={fpSelectedFurnitureId}
            onSelectFurniture={setFpSelectedFurnitureId}
            onDropFurniture={handleAddFpFurniture}
            onMoveFurniture={handleMoveFpFurniture}
            onUpdateFurniture={handleUpdateFpFurniture}
          />
        ) : activeTab === "3d" ? (
          <Room3DViewer
            walls={fpWalls}
            openings={fpOpenings}
            designWalls={walls}
            furniture={fpFurniture}
            onMoveFurniture={handleMoveFpFurniture}
            onUpdateFurniture={handleUpdateFpFurniture}
          />
        ) : (
          <WallEditor
            ref={wallEditorRef}
            forceColoringMode={activeTab === "coloring"}
            fpWalls={fpWalls}
            fpFurniture={fpFurniture}
            onUpdateFpFurniture={handleUpdateFpFurniture}
          />
        )}
      </div>
      <div
        className={`${isToolbarOpen ? "h-[60vh]" : "h-auto"} md:h-full border-t md:border-t-0 md:border-l border-[#E5E5E5] flex flex-col w-full md:w-[35%]`}
      >
        <div className="flex items-stretch bg-white border-b border-gray-200 shrink-0">
          <button
            className={`flex-1 py-3 text-xs font-bold transition-colors ${activeTab === "floorplan" ? "text-[#7B6DED] border-b-2 border-[#7B6DED]" : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"}`}
            onClick={() => setActiveTab("floorplan")}
          >
            Denah 2D
          </button>
          <button
            className={`flex-1 py-3 text-xs font-bold transition-colors ${activeTab === "3d" ? "text-[#7B6DED] border-b-2 border-[#7B6DED]" : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"}`}
            onClick={() => setActiveTab("3d")}
          >
            Tampilan 3D
          </button>
          <button
            className={`flex-1 py-3 text-xs font-bold transition-colors ${activeTab === "editor" ? "text-[#7B6DED] border-b-2 border-[#7B6DED]" : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"}`}
            onClick={() => setActiveTab("editor")}
          >
            Design Editor
          </button>
          <button
            className={`flex-1 py-3 text-xs font-bold transition-colors ${activeTab === "coloring" ? "text-[#7B6DED] border-b-2 border-[#7B6DED]" : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"}`}
            onClick={() => setActiveTab("coloring")}
          >
            Material & Warna
          </button>
          <button
            type="button"
            onClick={() => setIsToolbarOpen((prev) => !prev)}
            aria-label={isToolbarOpen ? "Sembunyikan toolbar" : "Tampilkan toolbar"}
            title={isToolbarOpen ? "Sembunyikan toolbar" : "Tampilkan toolbar"}
            className="md:hidden px-3 border-l border-gray-200 text-gray-600 hover:text-[#7B6DED] hover:bg-gray-50 flex items-center justify-center shrink-0 transition-colors"
          >
            <svg
              className={`w-4 h-4 transition-transform ${isToolbarOpen ? "" : "rotate-180"}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
        <div className={`${isToolbarOpen ? "flex-1" : "hidden"} md:block md:flex-1 overflow-hidden relative`}>
          <div
            className={`absolute inset-0 overflow-y-auto overflow-x-hidden ${activeTab === "floorplan" || activeTab === "3d" ? "block" : "hidden"}`}
          >
            <FloorPlanToolbar
              walls={fpWalls}
              openings={fpOpenings}
              activeTool={fpTool}
              setActiveTool={setFpTool}
              selectedWallId={fpSelectedWallId}
              selectedOpeningId={fpSelectedOpeningId}
              defaultWallHeight={fpDefaultHeight}
              setDefaultWallHeight={setFpDefaultHeight}
              onUpdateWall={handleUpdateFpWall}
              onDeleteWall={handleDeleteFpWall}
              onUpdateOpening={handleUpdateFpOpening}
              onDeleteOpening={handleDeleteFpOpening}
              onAddPresetRoom={handleAddPresetRoom}
              onClearAll={handleClearFloorPlan}
              onGenerateWalls={handleGenerateWalls}
              furniture={fpFurniture}
              selectedFurnitureId={fpSelectedFurnitureId}
              onUpdateFurniture={handleUpdateFpFurniture}
              onDeleteFurniture={handleDeleteFpFurniture}
              onAddFurniture={handleAddFpFurniture}
            />
          </div>
          <div
            className={`absolute inset-0 overflow-y-auto overflow-x-hidden ${activeTab === "editor" ? "block" : "hidden"}`}
          >
            <Toolbar wallEditorRef={wallEditorRef} />
          </div>
          <div
            className={`absolute inset-0 overflow-y-auto overflow-x-hidden ${activeTab === "coloring" ? "block" : "hidden"}`}
          >
            <ColoringToolbar wallEditorRef={wallEditorRef} />
          </div>
        </div>
      </div>
    </main>
  );
}
