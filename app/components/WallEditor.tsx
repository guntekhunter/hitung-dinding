"use client";
import React, {
  useMemo,
  useState,
  useRef,
  useEffect,
  forwardRef,
  useImperativeHandle,
  useCallback,
} from "react";
export const dynamic = "force-static";
import {
  Stage,
  Layer,
  Line,
  Circle,
  Text,
  Group,
  Rect,
  Label,
  Tag,
} from "react-konva";
import {
  useCanvasStore,
  SCALE,
  DesignArea,
  Product,
} from "../store/useCanvasStore";
import { usePathname } from "next/navigation";

import { callWorker, warmupWorker } from "../utils/workerManager";
import { insetPolygon } from "../function/geometry";
import { FurnitureElevationShape } from "./FurnitureElevationShape";

const useWorker = () => {
  const postMessage = useCallback((message: any) => {
    return callWorker(message.type, message.data);
  }, []);

  return postMessage;
};

const useCustomImage = (url: string) => {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url || (!url.startsWith("data:image") && !url.startsWith("http"))) {
      setImage(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "Anonymous";
    img.src = url;
    img.onload = () => setImage(img);
  }, [url]);
  return image;
};

interface WallEditorProps {
  wallId?: string;
  overrideZoom?: number;
  overrideOffset?: { x: number; y: number };
  readOnly?: boolean;
  mockupCorners?: { x: number; y: number }[];
  forceColoringMode?: boolean;
  fpWalls?: {
    id: string;
    name: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    heightMeters: number;
  }[];
  fpFurniture?: {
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
    elevation_url?: string | null;
    elevationMeters?: number;
    wallId?: string | null;
  }[];
  onUpdateFpFurniture?: (
    id: string,
    patch: Partial<{
      x: number;
      y: number;
      elevationMeters: number;
      wallId: string | null;
    }>,
  ) => void;
}

/** Renders a tiled texture image as the ceiling wall background fill */
const CeilingTextureRect = React.memo(
  ({
    clipFunc,
    bounds,
    textureUrl,
    panelWidth,
    panelHeight,
    direction,
  }: {
    clipFunc: (ctx: any) => void;
    bounds: { minX: number; minY: number; width: number; height: number };
    textureUrl: string;
    panelWidth: number;
    panelHeight: number;
    direction: "horizontal" | "vertical";
  }) => {
    const image = useCustomImage(textureUrl);
    if (!image) return null;

    const isPortrait = image.naturalHeight > image.naturalWidth;
    let rotation = 0;
    let scale = 1;
    if (direction === "horizontal") {
      if (isPortrait) {
        rotation = 270;
        scale = panelWidth / image.naturalWidth;
      } else {
        rotation = 0;
        scale = panelWidth / image.naturalHeight;
      }
    } else {
      if (isPortrait) {
        rotation = 0;
        scale = panelWidth / image.naturalWidth;
      } else {
        rotation = 90;
        scale = panelWidth / image.naturalHeight;
      }
    }

    return (
      <Group clipFunc={clipFunc}>
        <Rect
          x={bounds.minX}
          y={bounds.minY}
          width={bounds.width}
          height={bounds.height}
          fillPatternImage={image}
          fillPatternRepeat="repeat"
          fillPatternScaleX={scale}
          fillPatternScaleY={scale}
          fillPatternRotation={rotation}
          listening={false}
        />
      </Group>
    );
  },
);
CeilingTextureRect.displayName = "CeilingTextureRect";

const WallEditor = forwardRef((props: WallEditorProps, ref) => {
  const stageRef = useRef<any>(null);
  const lastPointerPos = useRef({ x: 0, y: 0 });
  const isPanningRef = useRef(false); // Using ref for panning to avoid re-renders during mouse move

  useImperativeHandle(ref, () => ({
    getStage: () => stageRef.current,
  }));

  const lastDist = useRef<number>(0);
  const lastCenter = useRef<{ x: number; y: number } | null>(null);

  const {
    walls,
    activeWallId: storeActiveWallId,
    addPoint,
    updatePoint,
    updateEdgeLength,
    interactionMode,
    currentDrawingArea,
    currentDrawingList,
    startDesignArea,
    updateDesignArea,
    finishDesignArea,
    removeDesignArea,
    startOpening,
    updateOpening,
    finishOpening,
    removeOpening,
    startList,
    updateList,
    finishList,
    removeList,
    zoom: storeZoom,
    offset: storeOffset,
    setZoom,
    setOffset,
    undo,
    redo,
    mouldingGap,
    listDrawingType,
    setListDrawingType,
    products,
    isExporting,
    isColoringPreview,
    selectedDesignAreaId,
    setSelectedDesignAreaId,
    selectedWallId,
    setSelectedWallId,
    isSnapEnabled,
    resizeListGroup,
    resizeListLine,
  } = useCanvasStore();

  const activeWallId = props.wallId || storeActiveWallId;
  const zoom =
    props.overrideZoom !== undefined ? props.overrideZoom : storeZoom;
  const offset =
    props.overrideOffset !== undefined ? props.overrideOffset : storeOffset;

  const pathname = usePathname();
  const isColoringMode =
    pathname === "/coloring" || isColoringPreview || props.forceColoringMode;
  const shouldHideText = isExporting || isColoringMode;

  const activeWall = walls.find((w) => w.id === activeWallId) || walls[0];
  const { points, isClosed, designAreas, openings, lists, isWallLocked } =
    activeWall || {};

  // Interaction State
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [inputValue, setInputValue] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const [mounted, setMounted] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  // Resize state for drag-handle based resizing (panels)
  const [resizeDraft, setResizeDraft] = useState<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  // Resize state for rectangle moulding groups
  const [selectedListGroupId, setSelectedListGroupId] = useState<string | null>(
    null,
  );
  const [resizeListDraft, setResizeListDraft] = useState<{
    groupId: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Resize state for single-line mouldings
  const [selectedListLineId, setSelectedListLineId] = useState<string | null>(
    null,
  );
  const [resizeLineDraft, setResizeLineDraft] = useState<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Dynamic Text Scale: Text grows slightly as you zoom in
  const textScale = 1 / Math.pow(zoom, 0.7);

  const [isMobile, setIsMobile] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  useEffect(() => {
    const checkLayout = () => {
      const width = window.innerWidth;
      setIsMobile(width < 768);
      setIsTablet(width >= 768 && width < 1024);
    };
    checkLayout();
    window.addEventListener("resize", checkLayout);
    return () => window.removeEventListener("resize", checkLayout);
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Measure container size AFTER mounted=true so the real container (with ref) is rendered
  useEffect(() => {
    if (!mounted) return;

    const handleResize = () => {
      if (containerRef.current) {
        setStageSize({
          width: containerRef.current.offsetWidth,
          height: containerRef.current.offsetHeight,
        });
      }
    };

    // Use requestAnimationFrame to ensure layout is settled after mount
    const raf = requestAnimationFrame(handleResize);

    // ResizeObserver for reliable size tracking (handles parent size changes)
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      observer = new ResizeObserver(handleResize);
      observer.observe(containerRef.current);
    }

    window.addEventListener("resize", handleResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleResize);
      if (observer) observer.disconnect();
    };
  }, [mounted]);

  useEffect(() => {
    warmupWorker().catch(() => {});
  }, []);

  useEffect(() => {
    if (editingIndex !== null && inputRef.current) {
      inputRef.current.focus();
    }
  }, [editingIndex]);

  useEffect(() => {
    const handleKeyDownGlobal = (e: KeyboardEvent) => {
      // Don't undo/redo if user is typing in an input
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        if (e.key === "z") {
          if (e.shiftKey) {
            redo();
          } else {
            undo();
          }
          e.preventDefault();
        } else if (e.key === "y") {
          redo();
          e.preventDefault();
        } else if (e.key === "}" || e.key === "]") {
          const { selectedDesignAreaId } = useCanvasStore.getState();
          if (selectedDesignAreaId) {
            useCanvasStore
              .getState()
              .reorderElement(selectedDesignAreaId, "front");
            e.preventDefault();
          }
        } else if (e.key === "{" || e.key === "[") {
          const { selectedDesignAreaId } = useCanvasStore.getState();
          if (selectedDesignAreaId) {
            useCanvasStore
              .getState()
              .reorderElement(selectedDesignAreaId, "back");
            e.preventDefault();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDownGlobal);
    return () => window.removeEventListener("keydown", handleKeyDownGlobal);
  }, [undo, redo]);

  const handleLabelClick = (index: number, currentLength: string) => {
    // Prevent editing while dragging points or not closed or locked
    if (!isClosed || isWallLocked) return;
    setEditingIndex(index);
    setInputValue(currentLength);
  };

  const handleInputCommit = () => {
    if (editingIndex !== null) {
      const val = parseFloat(inputValue);
      if (!isNaN(val) && val > 0) {
        updateEdgeLength(editingIndex, val);
      }
      setEditingIndex(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleInputCommit();
    if (e.key === "Escape") setEditingIndex(null);
  };

  const SNAP_THRESHOLD = 20 / zoom; // Adjust snap threshold based on zoom

  const allSegments = useMemo(() => {
    const segs: {
      p1: { x: number; y: number };
      p2: { x: number; y: number };
    }[] = [];
    // Wall edges
    if (points.length >= 2) {
      for (let i = 0; i < points.length; i++) {
        if (i === points.length - 1 && !isClosed) break;
        segs.push({ p1: points[i], p2: points[(i + 1) % points.length] });
      }
    }
    // Other mouldings
    lists.forEach((l) => {
      segs.push({ p1: { x: l.x1, y: l.y1 }, p2: { x: l.x2, y: l.y2 } });
    });
    // Design Areas
    designAreas.forEach((a) => {
      segs.push({ p1: { x: a.x, y: a.y }, p2: { x: a.x + a.width, y: a.y } });
      segs.push({
        p1: { x: a.x + a.width, y: a.y },
        p2: { x: a.x + a.width, y: a.y + a.height },
      });
      segs.push({
        p1: { x: a.x + a.width, y: a.y + a.height },
        p2: { x: a.x, y: a.y + a.height },
      });
      segs.push({ p1: { x: a.x, y: a.y + a.height }, p2: { x: a.x, y: a.y } });
    });
    // Openings
    openings.forEach((o) => {
      segs.push({ p1: { x: o.x, y: o.y }, p2: { x: o.x + o.width, y: o.y } });
      segs.push({
        p1: { x: o.x + o.width, y: o.y },
        p2: { x: o.x + o.width, y: o.y + o.height },
      });
      segs.push({
        p1: { x: o.x + o.width, y: o.y + o.height },
        p2: { x: o.x, y: o.y + o.height },
      });
      segs.push({ p1: { x: o.x, y: o.y + o.height }, p2: { x: o.x, y: o.y } });
    });
    return segs;
  }, [points, isClosed, lists, designAreas, openings]);

  const snapToGap = (
    pos: { x: number; y: number },
    useGap: boolean = true,
    customGapPx?: number,
  ) => {
    let snappedX = pos.x;
    let snappedY = pos.y;
    if (!isSnapEnabled) return { x: snappedX, y: snappedY };
    const gapPx =
      customGapPx !== undefined
        ? customGapPx
        : useGap
          ? mouldingGap * SCALE
          : 0;

    allSegments.forEach((seg) => {
      // Is it vertical?
      if (Math.abs(seg.p1.x - seg.p2.x) < 0.1) {
        const x = seg.p1.x;
        const yMin = Math.min(seg.p1.y, seg.p2.y);
        const yMax = Math.max(seg.p1.y, seg.p2.y);
        if (pos.y >= yMin - 10 && pos.y <= yMax + 10) {
          if (useGap) {
            if (Math.abs(pos.x - (x - gapPx)) < SNAP_THRESHOLD)
              snappedX = x - gapPx;
            if (Math.abs(pos.x - (x + gapPx)) < SNAP_THRESHOLD)
              snappedX = x + gapPx;
          } else {
            if (Math.abs(pos.x - x) < SNAP_THRESHOLD) snappedX = x;
          }
        }
      }
      // Is it horizontal?
      else if (Math.abs(seg.p1.y - seg.p2.y) < 0.1) {
        const y = seg.p1.y;
        const xMin = Math.min(seg.p1.x, seg.p2.x);
        const xMax = Math.max(seg.p1.x, seg.p2.x);
        if (pos.x >= xMin - 10 && pos.x <= xMax + 10) {
          if (useGap) {
            if (Math.abs(pos.y - (y - gapPx)) < SNAP_THRESHOLD)
              snappedY = y - gapPx;
            if (Math.abs(pos.y - (y + gapPx)) < SNAP_THRESHOLD)
              snappedY = y + gapPx;
          } else {
            if (Math.abs(pos.y - y) < SNAP_THRESHOLD) snappedY = y;
          }
        }
      }
    });

    return { x: snappedX, y: snappedY };
  };

  // Flatten points for Konva Line [x1, y1, x2, y2...]
  const flattenedPoints = points.flatMap((p) => [p.x, p.y]);

  // 1. Calculate Bounding Box
  const bounds = useMemo(() => {
    if (points.length < 2) return { minX: 0, minY: 0, width: 0, height: 0 };
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
      minX,
      minY,
      width: Math.max(...xs) - minX,
      height: Math.max(...ys) - minY,
    };
  }, [points]);

  const snapKotakMode = (pos: { x: number; y: number }, gapPx: number) => {
    let snappedX = pos.x;
    let snappedY = pos.y;
    if (!isSnapEnabled) return pos;

    const wallCenter = {
      x: bounds.minX + bounds.width / 2,
      y: bounds.minY + bounds.height / 2,
    };

    // --- 1. EXISTING MOULDING ALIGNMENT & SNAPPING (Highest Snapping Priority) ---
    let snappedToMouldingX = false;
    let snappedToMouldingY = false;

    lists.forEach((l: any) => {
      // Vertical segment alignment
      if (Math.abs(l.x1 - l.x2) < 0.1) {
        const mouldingX = l.x1;
        // Priority 1: Snap to exact same vertical line (in-line alignment)
        if (Math.abs(pos.x - mouldingX) < SNAP_THRESHOLD) {
          snappedX = mouldingX;
          snappedToMouldingX = true;
        }
        // Priority 2: Snap to other side (gapPx gap)
        else if (Math.abs(pos.x - (mouldingX - gapPx)) < SNAP_THRESHOLD) {
          snappedX = mouldingX - gapPx;
          snappedToMouldingX = true;
        } else if (Math.abs(pos.x - (mouldingX + gapPx)) < SNAP_THRESHOLD) {
          snappedX = mouldingX + gapPx;
          snappedToMouldingX = true;
        }
      }
      // Horizontal segment alignment
      if (Math.abs(l.y1 - l.y2) < 0.1) {
        const mouldingY = l.y1;
        // Priority 1: Snap to exact same horizontal line (in-line alignment)
        if (Math.abs(pos.y - mouldingY) < SNAP_THRESHOLD) {
          snappedY = mouldingY;
          snappedToMouldingY = true;
        }
        // Priority 2: Snap to other side (gapPx gap)
        else if (Math.abs(pos.y - (mouldingY - gapPx)) < SNAP_THRESHOLD) {
          snappedY = mouldingY - gapPx;
          snappedToMouldingY = true;
        } else if (Math.abs(pos.y - (mouldingY + gapPx)) < SNAP_THRESHOLD) {
          snappedY = mouldingY + gapPx;
          snappedToMouldingY = true;
        }
      }
    });

    // --- 2. EXISTING MOULDING NO-TOUCH CLAMPING (Enforce 10cm gap if X/Y ranges overlap) ---
    const startX = currentDrawingList ? currentDrawingList.x1 : pos.x;
    const startY = currentDrawingList ? currentDrawingList.y1 : pos.y;
    const newXMin = Math.min(startX, pos.x);
    const newXMax = Math.max(startX, pos.x);
    const newYMin = Math.min(startY, pos.y);
    const newYMax = Math.max(startY, pos.y);

    lists.forEach((l: any) => {
      // Vertical moulding segment (keeps horizontal gap)
      if (Math.abs(l.x1 - l.x2) < 0.1) {
        const mouldingX = l.x1;
        const existYMin = Math.min(l.y1, l.y2);
        const existYMax = Math.max(l.y1, l.y2);

        // If Y ranges overlap, enforce the gapPx horizontal distance
        if (newYMin - 5 <= existYMax && newYMax + 5 >= existYMin) {
          if (pos.x < mouldingX) {
            snappedX = Math.min(snappedX, mouldingX - gapPx);
          } else if (pos.x > mouldingX) {
            snappedX = Math.max(snappedX, mouldingX + gapPx);
          }
        }
      }

      // Horizontal moulding segment (keeps vertical gap)
      if (Math.abs(l.y1 - l.y2) < 0.1) {
        const mouldingY = l.y1;
        const existXMin = Math.min(l.x1, l.x2);
        const existXMax = Math.max(l.x1, l.x2);

        // If X ranges overlap, enforce the gapPx vertical distance
        if (newXMin - 5 <= existXMax && newXMax + 5 >= existXMin) {
          if (pos.y < mouldingY) {
            snappedY = Math.min(snappedY, mouldingY - gapPx);
          } else if (pos.y > mouldingY) {
            snappedY = Math.max(snappedY, mouldingY + gapPx);
          }
        }
      }
    });

    // --- 3. WALL BOUNDARY CLAMPING & SNAPPING (Only snap to wall line if not already snapped to moulding) ---
    const horizontalWallLines: number[] = [];
    const verticalWallLines: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      if (Math.abs(p1.x - p2.x) < 0.1) {
        verticalWallLines.push(p1.x);
      }
      if (Math.abs(p1.y - p2.y) < 0.1) {
        horizontalWallLines.push(p1.y);
      }
    }

    if (verticalWallLines.length > 0) {
      let closestVertWallX = verticalWallLines[0];
      let minDistX = Infinity;
      verticalWallLines.forEach((wallX) => {
        const dist = Math.abs(pos.x - wallX);
        if (dist < minDistX) {
          minDistX = dist;
          closestVertWallX = wallX;
        }
      });

      // Boundary snap (only if not already aligned to a moulding line)
      if (!snappedToMouldingX) {
        if (closestVertWallX < wallCenter.x) {
          if (pos.x < closestVertWallX + gapPx + SNAP_THRESHOLD) {
            snappedX = closestVertWallX + gapPx;
          }
        } else {
          if (pos.x > closestVertWallX - gapPx - SNAP_THRESHOLD) {
            snappedX = closestVertWallX - gapPx;
          }
        }
      }

      // Strict Safety Clamping (always active to prevent crossing outside the 10cm margin)
      if (closestVertWallX < wallCenter.x) {
        snappedX = Math.max(snappedX, closestVertWallX + gapPx);
      } else {
        snappedX = Math.min(snappedX, closestVertWallX - gapPx);
      }
    }

    if (horizontalWallLines.length > 0) {
      let closestHorizWallY = horizontalWallLines[0];
      let minDistY = Infinity;
      horizontalWallLines.forEach((wallY) => {
        const dist = Math.abs(pos.y - wallY);
        if (dist < minDistY) {
          minDistY = dist;
          closestHorizWallY = wallY;
        }
      });

      // Boundary snap (only if not already aligned to a moulding line)
      if (!snappedToMouldingY) {
        if (closestHorizWallY < wallCenter.y) {
          if (pos.y < closestHorizWallY + gapPx + SNAP_THRESHOLD) {
            snappedY = closestHorizWallY + gapPx;
          }
        } else {
          if (pos.y > closestHorizWallY - gapPx - SNAP_THRESHOLD) {
            snappedY = closestHorizWallY - gapPx;
          }
        }
      }

      // Strict Safety Clamping (always active to prevent crossing outside the 10cm margin)
      if (closestHorizWallY < wallCenter.y) {
        snappedY = Math.max(snappedY, closestHorizWallY + gapPx);
      } else {
        snappedY = Math.min(snappedY, closestHorizWallY - gapPx);
      }
    }

    return { x: snappedX, y: snappedY };
  };

  // 2. Define the Clipping Function based on the drawn polygon
  const clipFunc = React.useCallback(
    (ctx: any) => {
      if (points.length < 3 || !isClosed) return;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.closePath();
    },
    [points, isClosed],
  );

  // 3. Generate the Panels Visual
  const MemoizedAreaDimensions = React.memo(
    ({ area, zoom, textScale, points, isExporting }: any) => {
      if (isExporting) return null;

      const absWidth = Math.abs(area.width);
      const absHeight = Math.abs(area.height);
      const dimOffset = 20 / zoom;
      const tickLen = 4 / zoom;

      const maxY =
        points && points.length > 0
          ? Math.max(...points.map((p: any) => p.y))
          : area.y + area.height;
      const bottomY = maxY - area.y + dimOffset;
      // Height dimension goes to the right of the panel
      const rightX = area.width + dimOffset;

      return (
        <Group x={area.x} y={area.y} listening={false}>
          {/* Width below the panel */}
          <Group y={bottomY}>
            <Line
              points={[0, 0, area.width, 0]}
              stroke="#64748b"
              strokeWidth={0.8 / zoom}
            />
            <Line
              points={[0, tickLen, 0, -tickLen]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Line
              points={[area.width, tickLen, area.width, -tickLen]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Text
              text={`${(absWidth / SCALE).toFixed(2)}m`}
              fontSize={9}
              fill="#475569"
              x={area.width / 2}
              y={-12 / zoom}
              offsetX={15}
              scaleX={textScale}
              scaleY={textScale}
            />
          </Group>
          {/* Height to the right of the panel */}
          <Group x={rightX}>
            <Line
              points={[0, 0, 0, area.height]}
              stroke="#64748b"
              strokeWidth={0.8 / zoom}
            />
            <Line
              points={[-tickLen, 0, tickLen, 0]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Line
              points={[-tickLen, area.height, tickLen, area.height]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Text
              text={`${(absHeight / SCALE).toFixed(2)}m`}
              fontSize={9}
              fill="#475569"
              x={14 / zoom}
              y={area.height / 2}
              rotation={90}
              offsetX={15}
              scaleX={textScale}
              scaleY={textScale}
            />
          </Group>
        </Group>
      );
    },
  );

  const MemoizedOpeningDimensions = React.memo(
    ({ opening, zoom, textScale, isExporting }: any) => {
      if (isExporting) return null;

      const absWidth = Math.abs(opening.width);
      const absHeight = Math.abs(opening.height);
      // Place dimensions ABOVE and to the LEFT so they never collide with
      // wall panel dimensions which go below and to the right
      const dimOffset = 16 / zoom;
      const tickLen = 4 / zoom;
      const topY = -dimOffset; // above the opening
      const leftX = -dimOffset; // left of the opening

      return (
        <Group x={opening.x} y={opening.y} listening={false}>
          {/* Width above the opening */}
          <Group y={topY}>
            <Line
              points={[0, 0, opening.width, 0]}
              stroke="#64748b"
              strokeWidth={0.8 / zoom}
            />
            <Line
              points={[0, tickLen, 0, -tickLen]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Line
              points={[opening.width, tickLen, opening.width, -tickLen]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Group
              x={opening.width / 2}
              y={0}
              scaleX={textScale}
              scaleY={textScale}
            >
              <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
              <Text
                text={`${(absWidth / SCALE).toFixed(2)}m`}
                fontSize={9}
                fill="#475569"
                x={-20}
                y={-8}
                width={40}
                height={16}
                align="center"
                verticalAlign="middle"
                fontStyle="bold"
              />
            </Group>
          </Group>
          {/* Height to the left of the opening */}
          <Group x={leftX}>
            <Line
              points={[0, 0, 0, opening.height]}
              stroke="#64748b"
              strokeWidth={0.8 / zoom}
            />
            <Line
              points={[-tickLen, 0, tickLen, 0]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Line
              points={[-tickLen, opening.height, tickLen, opening.height]}
              stroke="#64748b"
              strokeWidth={1 / zoom}
            />
            <Group
              x={0}
              y={opening.height / 2}
              rotation={-90}
              scaleX={textScale}
              scaleY={textScale}
            >
              <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
              <Text
                text={`${(absHeight / SCALE).toFixed(2)}m`}
                fontSize={9}
                fill="#475569"
                x={-20}
                y={-8}
                width={40}
                height={16}
                align="center"
                verticalAlign="middle"
                fontStyle="bold"
              />
            </Group>
          </Group>
        </Group>
      );
    },
  );

  // Gap Dimensions: distance from opening edges to wall boundary
  const MemoizedOpeningGapDimensions = React.memo(
    ({ opening, zoom, textScale, points, isExporting }: any) => {
      if (isExporting) return null;
      if (!points || points.length < 3) return null;

      const xs: number[] = points.map((p: any) => p.x);
      const ys: number[] = points.map((p: any) => p.y);
      const wallMinX = Math.min(...xs);
      const wallMaxX = Math.max(...xs);
      const wallMinY = Math.min(...ys);
      const wallMaxY = Math.max(...ys);

      const openLeft = opening.x;
      const openRight = opening.x + opening.width;
      const openTop = opening.y;
      const openBottom = opening.y + opening.height;

      const gapLeft = openLeft - wallMinX;
      const gapRight = wallMaxX - openRight;
      const gapTop = openTop - wallMinY;
      const gapBottom = wallMaxY - openBottom;

      const tickLen = 4 / zoom;
      const labelOff = 6 / zoom;
      const lineColor = "#0ea5e9"; // sky-500
      const textColor = "#0369a1"; // sky-700
      const sw = 0.8 / zoom;
      const swT = 1 / zoom;

      // Vertical center of the opening for left/right gap lines
      const midY = opening.y + opening.height / 2;
      // Horizontal center for top/bottom gap lines
      const midX = opening.x + opening.width / 2;

      return (
        <Group listening={false}>
          {/* Left gap: wallMinX → opening.x, drawn at midY */}
          {gapLeft > 2 && (
            <Group y={midY}>
              <Line
                points={[wallMinX, 0, openLeft, 0]}
                stroke={lineColor}
                strokeWidth={sw}
                dash={[4 / zoom, 3 / zoom]}
              />
              <Line
                points={[wallMinX, -tickLen, wallMinX, tickLen]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Line
                points={[openLeft, -tickLen, openLeft, tickLen]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Group
                x={(wallMinX + openLeft) / 2}
                y={0}
                scaleX={textScale}
                scaleY={textScale}
              >
                <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
                <Text
                  text={`${(gapLeft / SCALE).toFixed(2)}m`}
                  fontSize={9}
                  fill={textColor}
                  fontStyle="bold"
                  x={-20}
                  y={-8}
                  width={40}
                  height={16}
                  align="center"
                  verticalAlign="middle"
                />
              </Group>
            </Group>
          )}
          {/* Right gap: openRight → wallMaxX, drawn at midY */}
          {gapRight > 2 && (
            <Group y={midY}>
              <Line
                points={[openRight, 0, wallMaxX, 0]}
                stroke={lineColor}
                strokeWidth={sw}
                dash={[4 / zoom, 3 / zoom]}
              />
              <Line
                points={[openRight, -tickLen, openRight, tickLen]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Line
                points={[wallMaxX, -tickLen, wallMaxX, tickLen]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Group
                x={(openRight + wallMaxX) / 2}
                y={0}
                scaleX={textScale}
                scaleY={textScale}
              >
                <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
                <Text
                  text={`${(gapRight / SCALE).toFixed(2)}m`}
                  fontSize={9}
                  fill={textColor}
                  fontStyle="bold"
                  x={-20}
                  y={-8}
                  width={40}
                  height={16}
                  align="center"
                  verticalAlign="middle"
                />
              </Group>
            </Group>
          )}
          {/* Top gap: wallMinY → openTop, drawn at midX */}
          {gapTop > 2 && (
            <Group x={midX}>
              <Line
                points={[0, wallMinY, 0, openTop]}
                stroke={lineColor}
                strokeWidth={sw}
                dash={[4 / zoom, 3 / zoom]}
              />
              <Line
                points={[-tickLen, wallMinY, tickLen, wallMinY]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Line
                points={[-tickLen, openTop, tickLen, openTop]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Group
                x={0}
                y={(wallMinY + openTop) / 2}
                rotation={-90}
                scaleX={textScale}
                scaleY={textScale}
              >
                <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
                <Text
                  text={`${(gapTop / SCALE).toFixed(2)}m`}
                  fontSize={9}
                  fill={textColor}
                  fontStyle="bold"
                  x={-20}
                  y={-8}
                  width={40}
                  height={16}
                  align="center"
                  verticalAlign="middle"
                />
              </Group>
            </Group>
          )}
          {/* Bottom gap: openBottom → wallMaxY, drawn at midX */}
          {gapBottom > 2 && (
            <Group x={midX}>
              <Line
                points={[0, openBottom, 0, wallMaxY]}
                stroke={lineColor}
                strokeWidth={sw}
                dash={[4 / zoom, 3 / zoom]}
              />
              <Line
                points={[-tickLen, openBottom, tickLen, openBottom]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Line
                points={[-tickLen, wallMaxY, tickLen, wallMaxY]}
                stroke={lineColor}
                strokeWidth={swT}
              />
              <Group
                x={0}
                y={(openBottom + wallMaxY) / 2}
                rotation={-90}
                scaleX={textScale}
                scaleY={textScale}
              >
                <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
                <Text
                  text={`${(gapBottom / SCALE).toFixed(2)}m`}
                  fontSize={9}
                  fill={textColor}
                  fontStyle="bold"
                  x={-20}
                  y={-8}
                  width={40}
                  height={16}
                  align="center"
                  verticalAlign="middle"
                />
              </Group>
            </Group>
          )}
        </Group>
      );
    },
  );

  // 4. Generate the Panels Content
  const MemoizedAreaContent = React.memo(
    ({
      area,
      product,
      zoom,
      textScale,
      onClick,
      points,
      onMove,
      onSaveHistory,
      wallCenter,
      interactionMode,
      isExporting,
      isColoringMode,
      customColor,
      readOnly,
      selectedDesignAreaId,
      setSelectedDesignAreaId,
      wallId,
      selectedWallId,
      setSelectedWallId,
    }: any) => {
      const [asyncAreaM2, setAsyncAreaM2] = useState<number | null>(null);
      const calculateArea = useWorker();

      useEffect(() => {
        let isCurrent = true;
        let timeoutId: NodeJS.Timeout;

        const runCalc = async () => {
          const result: any = await calculateArea({
            type: "CALCULATE_AREA_INTERSECTION",
            data: { polygon: points, rect: area },
          });
          if (isCurrent && result?.type === "AREA_INTERSECTION_RESULT") {
            setAsyncAreaM2(result.area / (SCALE * SCALE));
          }
        };

        timeoutId = setTimeout(() => {
          runCalc();
        }, 200);

        return () => {
          isCurrent = false;
          clearTimeout(timeoutId);
        };
      }, [area, points, calculateArea]);

      const panelWidthPx = (product.width || 0) * SCALE;
      const panelHeightPx = (product.height || 0) * SCALE;

      const horizontalCount = Math.ceil(Math.abs(area.width) / panelWidthPx);
      const verticalCount = Math.ceil(Math.abs(area.height) / panelHeightPx);

      const areaM2 = asyncAreaM2 !== null ? asyncAreaM2 : 0;
      const productAreaM2 = (product.width || 0) * (product.height || 0);
      const wastePercentage = useCanvasStore.getState().wastePercentage;
      const count = Math.ceil(
        (areaM2 / (productAreaM2 || 1)) * (1 + wastePercentage / 100),
      );

      const wallMinX =
        points && points.length > 0
          ? Math.min(...points.map((p: any) => p.x))
          : area.x;
      const wallMaxY =
        points && points.length > 0
          ? Math.max(...points.map((p: any) => p.y))
          : area.y + area.height;

      const pOffsetX = area.patternOffsetX ?? wallMinX;
      const pOffsetY = area.patternOffsetY ?? wallMaxY;

      const lines = useMemo(() => {
        const result = [];

        const firstN_x = Math.floor((area.x - pOffsetX) / panelWidthPx) + 1;
        const lastN_x =
          Math.ceil((area.x + area.width - pOffsetX) / panelWidthPx) - 1;

        for (let n = firstN_x; n <= lastN_x; n++) {
          const x = pOffsetX + n * panelWidthPx - area.x;
          if (x > 0 && x < area.width) {
            result.push(
              <Line
                key={`vline-${n}`}
                points={[x, 0, x, area.height]}
                stroke="rgba(255,255,255,0.5)"
                strokeWidth={1 / zoom}
                dash={[5 / zoom, 5 / zoom]}
              />,
            );
          }
        }

        const firstN_y = Math.floor((area.y - pOffsetY) / panelHeightPx) + 1;
        const lastN_y =
          Math.ceil((area.y + area.height - pOffsetY) / panelHeightPx) - 1;

        for (let n = firstN_y; n <= lastN_y; n++) {
          const y = pOffsetY + n * panelHeightPx - area.y;
          if (y > 0 && y < area.height) {
            result.push(
              <Line
                key={`hline-${n}`}
                points={[0, y, area.width, y]}
                stroke="rgba(255,255,255,0.5)"
                strokeWidth={1 / zoom}
                dash={[5 / zoom, 5 / zoom]}
              />,
            );
          }
        }
        return result;
      }, [
        area.width,
        area.height,
        area.x,
        area.y,
        area.patternOffsetX,
        area.patternOffsetY,
        panelWidthPx,
        panelHeightPx,
        zoom,
      ]);

      const color = product.color.replace("0.4", "1");
      const absWidth = Math.abs(area.width);
      const absHeight = Math.abs(area.height);

      // Custom per-area color overrides the product-level color
      const effectiveColor = customColor || product.color;
      const patternImage = useCustomImage(effectiveColor);
      const isPattern = !!patternImage;
      const isSelected = selectedDesignAreaId === area.id;
      const isWallSelected = selectedWallId === wallId;

      const handleClick = () => {
        if ((readOnly || isColoringMode) && setSelectedDesignAreaId) {
          // Select this specific rectangle AND activate its wall
          setSelectedDesignAreaId(isSelected ? null : area.id);
          if (setSelectedWallId) {
            setSelectedWallId(wallId || null);
          }
        } else {
          onClick();
        }
      };

      return (
        <Group
          id={area.id}
          x={area.x}
          y={area.y}
          draggable={!readOnly && !isColoringMode && interactionMode !== "list"}
          onDragMove={
            readOnly || isColoringMode
              ? undefined
              : (e) => {
                  let newX = e.target.x();
                  let newY = e.target.y();
                  const areaCenterX = newX + area.width / 2;
                  const areaCenterY = newY + area.height / 2;
                  const SNAP_DIST = 20 / zoom;
                  if (Math.abs(areaCenterX - wallCenter.x) < SNAP_DIST)
                    newX = wallCenter.x - area.width / 2;
                  if (Math.abs(areaCenterY - wallCenter.y) < SNAP_DIST)
                    newY = wallCenter.y - area.height / 2;
                  e.target.x(newX);
                  e.target.y(newY);
                }
          }
          onDragEnd={
            readOnly || isColoringMode
              ? undefined
              : (e) => {
                  onSaveHistory();
                  onMove(area.id, e.target.x(), e.target.y());
                }
          }
        >
          <Rect
            name="design-area"
            width={area.width}
            height={area.height}
            fill={
              isPattern
                ? undefined
                : product.countType === "length" ||
                    product.countType === "meter"
                  ? "transparent"
                  : effectiveColor
            }
            fillPatternImage={isPattern ? patternImage : undefined}
            fillPatternRepeat="repeat"
            fillPatternScaleX={
              isPattern && patternImage
                ? panelWidthPx / patternImage.naturalWidth
                : 1
            }
            fillPatternScaleY={
              isPattern && patternImage
                ? panelHeightPx / patternImage.naturalHeight
                : 1
            }
            fillPatternOffsetX={
              isPattern ? (area.x - pOffsetX) % panelWidthPx : 0
            }
            fillPatternOffsetY={
              isPattern
                ? (panelHeightPx - ((pOffsetY - area.y) % panelHeightPx)) %
                  panelHeightPx
                : 0
            }
            stroke={
              isSelected && (interactionMode === "resize" || isColoringMode)
                ? "#7B6DED"
                : isWallSelected && (readOnly || isColoringMode)
                  ? "#22c55e"
                  : product.countType === "length" ||
                      product.countType === "meter"
                    ? effectiveColor.replace("0.4", "1")
                    : isColoringMode
                      ? "transparent"
                      : "#1e293b"
            }
            strokeWidth={
              isSelected && (interactionMode === "resize" || isColoringMode)
                ? 4 / zoom
                : isWallSelected && (readOnly || isColoringMode)
                  ? 2 / zoom
                  : product.countType === "length" ||
                      product.countType === "meter"
                    ? 2 / zoom
                    : isColoringMode
                      ? 0
                      : 1 / zoom
            }
            dash={
              isWallSelected && !isSelected && (readOnly || isColoringMode)
                ? [6 / zoom, 3 / zoom]
                : undefined
            }
            onClick={handleClick}
            onTap={handleClick}
            onMouseDown={(e) => {
              // Directly select the area when clicking in resize mode
              if (
                interactionMode === "resize" &&
                !readOnly &&
                setSelectedDesignAreaId
              ) {
                e.cancelBubble = true;
                setSelectedDesignAreaId(area.id);
              }
              // In coloring mode, selection is handled by onClick to avoid double-fire
              // (both onMouseDown and onClick would call handleClick causing immediate deselect)
            }}
            onTouchStart={(e) => {
              if (
                interactionMode === "resize" &&
                !readOnly &&
                setSelectedDesignAreaId
              ) {
                e.cancelBubble = true;
                setSelectedDesignAreaId(area.id);
              }
              // In coloring mode, handled by onTap to avoid double-fire
            }}
            onMouseEnter={(e: any) => {
              const container = e.target.getStage()?.container();
              if (container)
                container.style.cursor =
                  readOnly || isColoringMode ? "pointer" : "crosshair";
            }}
            onMouseLeave={(e: any) => {
              const container = e.target.getStage()?.container();
              if (container) container.style.cursor = "default";
            }}
          />
          {!isExporting && (
            <Text
              text={product.name}
              fontSize={10}
              fill="#1e293b"
              fontStyle="bold"
              x={5 / zoom}
              y={5 / zoom}
              width={area.width - 10 / zoom}
              scaleX={textScale}
              scaleY={textScale}
            />
          )}
          {product.countType !== "length" && product.countType !== "meter" && (
            <Group clipFunc={(ctx) => ctx.rect(0, 0, area.width, area.height)}>
              {!isExporting && lines}
              {!isExporting && (
                <Text
                  text={``}
                  fontSize={11}
                  fill="#1e293b"
                  fontStyle="bold"
                  x={area.width / 2}
                  y={area.height / 2}
                  offsetX={20}
                  scaleX={textScale}
                  scaleY={textScale}
                />
              )}
            </Group>
          )}
        </Group>
      );
    },
  );

  const MemoizedOpeningContent = React.memo(
    ({
      opening,
      zoom,
      textScale,
      interactionMode,
      isExporting,
      onClick,
      selectedDesignAreaId,
      setSelectedDesignAreaId,
      readOnly,
      wallCenter,
      isMockupMode,
    }: any) => {
      const isClosed = useCanvasStore(
        (state) =>
          state.walls.find((w) => w.id === state.activeWallId)?.isClosed,
      );
      const onSaveHistory = useCanvasStore((state) => state._saveHistory);
      const onMove = useCanvasStore((state) => state.moveOpening);

      const isWindow = opening.type === "window";
      const isTv = opening.type === "tv";
      const color = isTv ? "#000000" : "#ffffff";
      const label = isWindow ? "Window" : isTv ? "TV" : "Door";
      const textColor = isTv ? "#ffffff" : "#1e293b";
      const isSelected = selectedDesignAreaId === opening.id;

      // In mockup mode, doors and windows become transparent holes —
      // "destination-out" erases canvas pixels (wall bg + wallboard tiles)
      // in the opening area, revealing the background photo underneath.
      const isTransparentOpening = isMockupMode && !isTv;

      const handleClick = () => {
        if (
          interactionMode === "resize" &&
          !readOnly &&
          setSelectedDesignAreaId
        ) {
          setSelectedDesignAreaId(isSelected ? null : opening.id);
        } else {
          onClick();
        }
      };

      return (
        <Group
          id={opening.id}
          x={opening.x}
          y={opening.y}
          draggable={interactionMode !== "list" && !readOnly}
          globalCompositeOperation={
            isTransparentOpening ? "destination-out" : undefined
          }
          onDragMove={(e) => {
            let newX = e.target.x();
            let newY = e.target.y();

            // Snap center of area to center of wall
            const areaCenterX = newX + opening.width / 2;
            const areaCenterY = newY + opening.height / 2;

            const SNAP_DIST = 20 / zoom;

            if (Math.abs(areaCenterX - wallCenter.x) < SNAP_DIST) {
              newX = wallCenter.x - opening.width / 2;
            }
            if (Math.abs(areaCenterY - wallCenter.y) < SNAP_DIST) {
              newY = wallCenter.y - opening.height / 2;
            }

            e.target.x(newX);
            e.target.y(newY);
          }}
          onDragEnd={(e) => {
            onSaveHistory();
            onMove(opening.id, e.target.x(), e.target.y());
          }}
        >
          <Rect
            width={opening.width}
            height={opening.height}
            fill={isTransparentOpening ? "black" : color}
            stroke={
              isSelected && interactionMode === "resize" ? "#7B6DED" : undefined
            }
            strokeWidth={
              isSelected && interactionMode === "resize" ? 4 / zoom : 0
            }
            onClick={handleClick}
            onTap={handleClick}
            onMouseDown={(e) => {
              if (
                interactionMode === "resize" &&
                !readOnly &&
                setSelectedDesignAreaId
              ) {
                e.cancelBubble = true;
                setSelectedDesignAreaId(opening.id);
              } else {
                handleClick();
              }
            }}
            onTouchStart={(e) => {
              if (
                interactionMode === "resize" &&
                !readOnly &&
                setSelectedDesignAreaId
              ) {
                e.cancelBubble = true;
                setSelectedDesignAreaId(opening.id);
              } else {
                handleClick();
              }
            }}
            onMouseEnter={(e: any) => {
              const container = e.target.getStage()?.container();
              if (container) container.style.cursor = "crosshair";
            }}
            onMouseLeave={(e: any) => {
              const container = e.target.getStage()?.container();
              if (container)
                container.style.cursor = isClosed ? "default" : "crosshair";
            }}
          />
          {!isExporting && !isTransparentOpening && (
            <Text
              text={label}
              fontSize={12}
              fill={textColor}
              fontStyle="bold"
              align="center"
              width={opening.width}
              y={opening.height / 2 - 12 / zoom}
              scaleX={textScale}
              scaleY={textScale}
              listening={false}
            />
          )}
        </Group>
      );
    },
  );

  const MemoizedListContent = React.memo(
    ({ list, product, zoom, textScale, onClick, isExporting }: any) => {
      const color = product?.color.replace("0.4", "1") || "#8b5cf6";
      const unitLength = product?.unitLength || 2.9;
      const dx = list.x2 - list.x1;
      const dy = list.y2 - list.y1;
      const lengthPx = Math.hypot(dx, dy);
      const lengthM = (lengthPx / SCALE).toFixed(2);
      const midX = (list.x1 + list.x2) / 2;
      const midY = (list.y1 + list.y2) / 2;
      const count = Math.ceil(lengthPx / SCALE / unitLength);
      const angle = Math.atan2(dy, dx);

      const isMoulding = product?.category === "moulding";
      const isMeterList = product?.countType === "meter";
      const lineThickness =
        (isMoulding || isMeterList) && product?.width
          ? product.width * SCALE
          : 2 / zoom;

      return (
        <Group>
          <Line
            points={[list.x1, list.y1, list.x2, list.y2]}
            stroke={color}
            strokeWidth={lineThickness}
            lineCap="square"
            onClick={onClick}
            onTap={onClick}
            onMouseDown={(e) => {
              if (onClick) {
                e.cancelBubble = true;
                onClick(e);
              }
            }}
            onTouchStart={(e) => {
              if (onClick) {
                e.cancelBubble = true;
                onClick(e);
              }
            }}
          />
        </Group>
      );
    },
  );

  const renderAreaContent = (area: DesignArea | any) => {
    if (!("productId" in area)) return null;
    const product = products.find((p) => p.id === area.productId);
    if (!product) return null;
    return (
      <MemoizedAreaContent
        area={area}
        product={product}
        zoom={zoom}
        textScale={textScale}
        points={points}
        interactionMode={interactionMode}
        isExporting={shouldHideText}
        isColoringMode={isColoringMode}
        customColor={area.customColor}
        readOnly={props.readOnly}
        selectedDesignAreaId={selectedDesignAreaId}
        setSelectedDesignAreaId={setSelectedDesignAreaId}
        selectedWallId={selectedWallId}
        setSelectedWallId={setSelectedWallId}
        wallId={activeWallId}
        onClick={() => {
          if (interactionMode === "delete") {
            removeDesignArea(area.id);
          } else if (interactionMode === "resize") {
            setSelectedDesignAreaId(area.id);
          }
        }}
      />
    );
  };

  const wallCenter = useMemo(
    () => ({
      x: bounds.minX + bounds.width / 2,
      y: bounds.minY + bounds.height / 2,
    }),
    [bounds],
  );

  const renderOpeningContent = (opening: any) => {
    if (!("type" in opening)) return null;
    return (
      <MemoizedOpeningContent
        opening={opening}
        zoom={zoom}
        textScale={textScale}
        interactionMode={interactionMode}
        isExporting={shouldHideText}
        selectedDesignAreaId={selectedDesignAreaId}
        setSelectedDesignAreaId={setSelectedDesignAreaId}
        readOnly={props.readOnly}
        wallCenter={wallCenter}
        isMockupMode={!!(props.readOnly && props.mockupCorners)}
        onClick={() =>
          interactionMode === "delete" && removeOpening(opening.id)
        }
      />
    );
  };

  const renderListContent = (list: any) => {
    const product = products.find((p) => p.id === list.productId);
    return (
      <MemoizedListContent
        list={list}
        product={product}
        zoom={zoom}
        textScale={textScale}
        isExporting={shouldHideText}
        onClick={() => {
          if (interactionMode === "delete") {
            removeList(list.id);
          } else if (interactionMode === "resize" && list.groupId) {
            setSelectedListGroupId(list.groupId);
            setSelectedListLineId(null);
          } else if (interactionMode === "resize" && !list.groupId) {
            setSelectedListLineId(list.id);
            setSelectedListGroupId(null);
          }
        }}
      />
    );
  };

  const renderedAreas = useMemo(() => {
    const moveDesignArea = useCanvasStore.getState().moveDesignArea;
    const moveOpening = useCanvasStore.getState().moveOpening;
    const _saveHistory = useCanvasStore.getState()._saveHistory;

    const nonOpenings = [
      ...designAreas.map((area) => ({ ...area, renderType: "area" })),
      ...lists.map((list) => ({ ...list, renderType: "list" })),
    ];
    nonOpenings.sort(
      (a, b) => ((a as any).createdAt || 0) - ((b as any).createdAt || 0),
    );

    return (
      <Group>
        <Group clipFunc={clipFunc}>
          {/* Design areas and mouldings sorted by creation time */}
          {nonOpenings.map((el) => {
            if (el.renderType === "area") {
              const area = el as any;
              const product = products.find((p) => p.id === area.productId);
              if (!product) return null;
              return (
                <MemoizedAreaContent
                  key={area.id}
                  area={area}
                  product={product}
                  zoom={zoom}
                  textScale={textScale}
                  points={points}
                  wallCenter={wallCenter}
                  onMove={moveDesignArea}
                  onSaveHistory={_saveHistory}
                  interactionMode={interactionMode}
                  isExporting={shouldHideText}
                  isColoringMode={isColoringMode}
                  customColor={area.customColor}
                  readOnly={props.readOnly}
                  selectedDesignAreaId={selectedDesignAreaId}
                  selectedWallId={selectedWallId}
                  setSelectedDesignAreaId={setSelectedDesignAreaId}
                  setSelectedWallId={setSelectedWallId}
                  wallId={activeWallId}
                  onClick={() => {
                    if (interactionMode === "delete") {
                      useCanvasStore.getState().removeDesignArea(area.id);
                    }
                  }}
                />
              );
            } else if (el.renderType === "list") {
              const list = el as any;
              return (
                <React.Fragment key={list.id}>
                  {renderListContent(list)}
                </React.Fragment>
              );
            }
            return null;
          })}
          {/* Openings (window/TV/door) always rendered on top of design areas */}
          {openings.map((op) => (
            <MemoizedOpeningContent
              key={op.id}
              opening={op}
              zoom={zoom}
              textScale={textScale}
              wallCenter={wallCenter}
              interactionMode={interactionMode}
              isExporting={shouldHideText}
              selectedDesignAreaId={selectedDesignAreaId}
              setSelectedDesignAreaId={setSelectedDesignAreaId}
              readOnly={props.readOnly}
              isMockupMode={!!(props.readOnly && props.mockupCorners)}
              onClick={() => {
                if (interactionMode === "delete") {
                  useCanvasStore.getState().removeOpening(op.id);
                }
              }}
            />
          ))}
          {currentDrawingArea &&
            (() => {
              const normalized = {
                ...currentDrawingArea,
                x:
                  currentDrawingArea.width < 0
                    ? currentDrawingArea.x + currentDrawingArea.width
                    : currentDrawingArea.x,
                y:
                  currentDrawingArea.height < 0
                    ? currentDrawingArea.y + currentDrawingArea.height
                    : currentDrawingArea.y,
                width: Math.abs(currentDrawingArea.width),
                height: Math.abs(currentDrawingArea.height),
              };
              return "productId" in currentDrawingArea
                ? renderAreaContent(normalized)
                : renderOpeningContent(normalized);
            })()}
          {currentDrawingList &&
            (listDrawingType === "line"
              ? renderListContent(currentDrawingList)
              : (() => {
                  const minX = Math.min(
                    currentDrawingList.x1,
                    currentDrawingList.x2,
                  );
                  const minY = Math.min(
                    currentDrawingList.y1,
                    currentDrawingList.y2,
                  );
                  const w = Math.abs(
                    currentDrawingList.x2 - currentDrawingList.x1,
                  );
                  const h = Math.abs(
                    currentDrawingList.y2 - currentDrawingList.y1,
                  );
                  const dimOffset = 20 / zoom;
                  const tickLen = 4 / zoom;
                  return (
                    <Group x={minX} y={minY}>
                      <Rect
                        width={w}
                        height={h}
                        stroke="rgba(244, 63, 94, 0.8)"
                        strokeWidth={2 / zoom}
                        dash={[5 / zoom, 5 / zoom]}
                      />
                      <Group y={h + dimOffset}>
                        <Line
                          points={[0, 0, w, 0]}
                          stroke="#64748b"
                          strokeWidth={0.8 / zoom}
                        />
                        <Line
                          points={[0, tickLen, 0, -tickLen]}
                          stroke="#64748b"
                          strokeWidth={1 / zoom}
                        />
                        <Line
                          points={[w, tickLen, w, -tickLen]}
                          stroke="#64748b"
                          strokeWidth={1 / zoom}
                        />
                        <Text
                          text={`${(w / SCALE).toFixed(2)}m`}
                          fontSize={9}
                          fill="#475569"
                          x={w / 2}
                          y={-12 / zoom}
                          offsetX={15}
                          scaleX={textScale}
                          scaleY={textScale}
                        />
                      </Group>
                      <Group x={w + dimOffset}>
                        <Line
                          points={[0, 0, 0, h]}
                          stroke="#64748b"
                          strokeWidth={0.8 / zoom}
                        />
                        <Line
                          points={[-tickLen, 0, tickLen, 0]}
                          stroke="#64748b"
                          strokeWidth={1 / zoom}
                        />
                        <Line
                          points={[-tickLen, h, tickLen, h]}
                          stroke="#64748b"
                          strokeWidth={1 / zoom}
                        />
                        <Text
                          text={`${(h / SCALE).toFixed(2)}m`}
                          fontSize={9}
                          fill="#475569"
                          x={14 / zoom}
                          y={h / 2}
                          rotation={90}
                          offsetX={15}
                          scaleX={textScale}
                          scaleY={textScale}
                        />
                      </Group>
                    </Group>
                  );
                })())}
        </Group>

        {/* Draw unclipped dimensions for openings */}
        {openings.map((op) => (
          <React.Fragment key={`dim-${op.id}`}>
            <MemoizedOpeningDimensions
              opening={op}
              zoom={zoom}
              textScale={textScale}
              points={points}
              isExporting={shouldHideText}
            />
            <MemoizedOpeningGapDimensions
              opening={op}
              zoom={zoom}
              textScale={textScale}
              points={points}
              isExporting={shouldHideText}
            />
          </React.Fragment>
        ))}
        {currentDrawingArea &&
          (() => {
            const normalized = {
              ...currentDrawingArea,
              x:
                currentDrawingArea.width < 0
                  ? currentDrawingArea.x + currentDrawingArea.width
                  : currentDrawingArea.x,
              y:
                currentDrawingArea.height < 0
                  ? currentDrawingArea.y + currentDrawingArea.height
                  : currentDrawingArea.y,
              width: Math.abs(currentDrawingArea.width),
              height: Math.abs(currentDrawingArea.height),
            };
            if ("productId" in currentDrawingArea) {
              return (
                <MemoizedAreaDimensions
                  area={normalized}
                  zoom={zoom}
                  textScale={textScale}
                  points={points}
                  isExporting={shouldHideText}
                />
              );
            } else {
              return (
                <React.Fragment>
                  <MemoizedOpeningDimensions
                    opening={normalized}
                    zoom={zoom}
                    textScale={textScale}
                    points={points}
                    isExporting={shouldHideText}
                  />
                  <MemoizedOpeningGapDimensions
                    opening={normalized}
                    zoom={zoom}
                    textScale={textScale}
                    points={points}
                    isExporting={shouldHideText}
                  />
                </React.Fragment>
              );
            }
          })()}
      </Group>
    );
  }, [
    designAreas,
    openings,
    lists,
    currentDrawingArea,
    currentDrawingList,
    clipFunc,
    interactionMode,
    zoom,
    textScale,
    points,
    wallCenter,
    products,
    shouldHideText,
    isColoringMode,
    props.readOnly,
    props.mockupCorners,
    activeWallId,
    selectedDesignAreaId,
    selectedWallId,
    setSelectedDesignAreaId,
    setSelectedWallId,
    listDrawingType,
    renderListContent,
    renderAreaContent,
    renderOpeningContent,
  ]);

  const renderedAreaDimensions = useMemo(() => {
    if (shouldHideText || designAreas.length === 0) return null;

    const TOLERANCE = 2; // px tolerance to consider same size/position

    type DimGroup = {
      start: number;
      end: number;
      labels: { text: string; color: string }[];
    };
    const horizontalGroups = new Map<string, DimGroup>();
    const verticalGroups = new Map<string, DimGroup>();

    designAreas.forEach((area: any) => {
      if (!("productId" in area)) return;

      // horizontal
      const xMin = area.x;
      const xMax = area.x + area.width;
      const hLengthPx = Math.abs(area.width);
      if (hLengthPx > 1) {
        const hTextLabel = `${(hLengthPx / SCALE).toFixed(2)}m`;
        let foundH = false;
        horizontalGroups.forEach((g) => {
          if (
            !foundH &&
            Math.abs(g.start - xMin) < TOLERANCE &&
            Math.abs(g.end - xMax) < TOLERANCE
          ) {
            if (!g.labels.some((l) => l.text === hTextLabel)) {
              g.labels.push({ text: hTextLabel, color: "#475569" });
            }
            foundH = true;
          }
        });
        if (!foundH) {
          const key = `${Math.round(xMin)},${Math.round(xMax)}`;
          horizontalGroups.set(key, {
            start: xMin,
            end: xMax,
            labels: [{ text: hTextLabel, color: "#475569" }],
          });
        }
      }

      // vertical
      const yMin = area.y;
      const yMax = area.y + area.height;
      const vLengthPx = Math.abs(area.height);
      if (vLengthPx > 1) {
        const vTextLabel = `${(vLengthPx / SCALE).toFixed(2)}m`;
        let foundV = false;
        verticalGroups.forEach((g) => {
          if (
            !foundV &&
            Math.abs(g.start - yMin) < TOLERANCE &&
            Math.abs(g.end - yMax) < TOLERANCE
          ) {
            if (!g.labels.some((l) => l.text === vTextLabel)) {
              g.labels.push({ text: vTextLabel, color: "#475569" });
            }
            foundV = true;
          }
        });
        if (!foundV) {
          const key = `${Math.round(yMin)},${Math.round(yMax)}`;
          verticalGroups.set(key, {
            start: yMin,
            end: yMax,
            labels: [{ text: vTextLabel, color: "#475569" }],
          });
        }
      }
    });

    const spacing = 18 / zoom;
    const fontSize = 10;
    const tickLen = 4 / zoom;
    const elements: React.ReactNode[] = [];
    const TEXT_PADDING = 50 / zoom;

    // Horizontal packing (drawn at the bottom)
    const hDims: {
      start: number;
      end: number;
      label: any;
      rowIndex?: number;
    }[] = [];
    horizontalGroups.forEach((group) => {
      group.labels.forEach((label) =>
        hDims.push({ start: group.start, end: group.end, label }),
      );
    });
    hDims.sort((a, b) => a.end - a.start - (b.end - b.start));
    const hRows: { start: number; end: number }[][] = [];
    hDims.forEach((dim) => {
      let placed = false;
      for (let r = 0; r < hRows.length; r++) {
        const row = hRows[r];
        const overlaps = row.some((existing) => {
          const lineOverlaps =
            dim.start < existing.end - 1 && dim.end > existing.start + 1;
          const mid1 = (dim.start + dim.end) / 2;
          const mid2 = (existing.start + existing.end) / 2;
          const textOverlaps = Math.abs(mid1 - mid2) < TEXT_PADDING;
          return lineOverlaps || textOverlaps;
        });
        if (!overlaps) {
          row.push(dim);
          dim.rowIndex = r;
          placed = true;
          break;
        }
      }
      if (!placed) {
        dim.rowIndex = hRows.length;
        hRows.push([dim]);
      }
    });

    hDims.forEach((dim, idx) => {
      const midX = (dim.start + dim.end) / 2;
      const rowIdx = dim.rowIndex || 0;
      // Draw below the wall
      const lineY = bounds.minY + bounds.height + spacing * (rowIdx + 1);
      elements.push(
        <Group
          key={`hdim-area-${dim.start}-${dim.end}-${idx}`}
          listening={false}
        >
          <Line
            points={[dim.start, lineY, dim.end, lineY]}
            stroke="#64748b"
            strokeWidth={1 / zoom}
          />
          <Line
            points={[dim.start, lineY + tickLen, dim.start, lineY - tickLen]}
            stroke="#64748b"
            strokeWidth={1.5 / zoom}
          />
          <Line
            points={[dim.end, lineY + tickLen, dim.end, lineY - tickLen]}
            stroke="#64748b"
            strokeWidth={1.5 / zoom}
          />
          <Group x={midX} y={lineY} scaleX={textScale} scaleY={textScale}>
            <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
            <Text
              x={-20}
              y={-8}
              width={40}
              height={16}
              text={dim.label.text}
              fontSize={fontSize}
              fill={dim.label.color}
              fontStyle="bold"
              align="center"
              verticalAlign="middle"
            />
          </Group>
        </Group>,
      );
    });

    // Vertical packing (drawn at the right)
    const vDims: {
      start: number;
      end: number;
      label: any;
      colIndex?: number;
    }[] = [];
    verticalGroups.forEach((group) => {
      group.labels.forEach((label) =>
        vDims.push({ start: group.start, end: group.end, label }),
      );
    });
    vDims.sort((a, b) => a.end - a.start - (b.end - b.start));
    const vCols: { start: number; end: number }[][] = [];
    vDims.forEach((dim) => {
      let placed = false;
      for (let c = 0; c < vCols.length; c++) {
        const col = vCols[c];
        const overlaps = col.some((existing) => {
          const lineOverlaps =
            dim.start < existing.end - 1 && dim.end > existing.start + 1;
          const mid1 = (dim.start + dim.end) / 2;
          const mid2 = (existing.start + existing.end) / 2;
          const textOverlaps = Math.abs(mid1 - mid2) < TEXT_PADDING;
          return lineOverlaps || textOverlaps;
        });
        if (!overlaps) {
          col.push(dim);
          dim.colIndex = c;
          placed = true;
          break;
        }
      }
      if (!placed) {
        dim.colIndex = vCols.length;
        vCols.push([dim]);
      }
    });

    vDims.forEach((dim, idx) => {
      const midY = (dim.start + dim.end) / 2;
      const colIdx = dim.colIndex || 0;
      // Draw right of the wall
      const lineX = bounds.minX + bounds.width + spacing * (colIdx + 1);
      elements.push(
        <Group
          key={`vdim-area-${dim.start}-${dim.end}-${idx}`}
          listening={false}
        >
          <Line
            points={[lineX, dim.start, lineX, dim.end]}
            stroke="#64748b"
            strokeWidth={1 / zoom}
          />
          <Line
            points={[lineX - tickLen, dim.start, lineX + tickLen, dim.start]}
            stroke="#64748b"
            strokeWidth={1.5 / zoom}
          />
          <Line
            points={[lineX - tickLen, dim.end, lineX + tickLen, dim.end]}
            stroke="#64748b"
            strokeWidth={1.5 / zoom}
          />
          <Group
            x={lineX}
            y={midY}
            rotation={90}
            scaleX={textScale}
            scaleY={textScale}
          >
            <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
            <Text
              x={-20}
              y={-8}
              width={40}
              height={16}
              text={dim.label.text}
              fontSize={fontSize}
              fill={dim.label.color}
              fontStyle="bold"
              align="center"
              verticalAlign="middle"
            />
          </Group>
        </Group>,
      );
    });

    if (elements.length === 0) return null;
    return <Group listening={false}>{elements}</Group>;
  }, [designAreas, zoom, textScale, shouldHideText, bounds]);

  const renderedMouldingDimensions = useMemo(() => {
    if (shouldHideText || lists.length === 0) return null;

    const TOLERANCE = 2; // px tolerance to consider same size/position

    // Maps: key -> { start, end, labels: {text, color}[] }
    // Horizontal: keyed by "xMin,xMax"
    // Vertical: keyed by "yMin,yMax"
    type DimGroup = {
      start: number;
      end: number;
      labels: { text: string; color: string }[];
    };
    const horizontalGroups = new Map<string, DimGroup>();
    const verticalGroups = new Map<string, DimGroup>();

    lists.forEach((list: any) => {
      const product = products.find((p) => p.id === list.productId);
      if (!product) return;
      const color = product.color.replace("0.4", "1");
      const isMeter = product.countType === "meter";
      const unitLength = product.unitLength || 2.9;

      const isHorizontal = Math.abs(list.y1 - list.y2) < 0.1;
      const isVertical = Math.abs(list.x1 - list.x2) < 0.1;

      if (isHorizontal) {
        const xMin = Math.min(list.x1, list.x2);
        const xMax = Math.max(list.x1, list.x2);
        const lengthPx = xMax - xMin;
        if (lengthPx < 1) return;
        const count = Math.ceil(lengthPx / SCALE / unitLength);
        const textLabel = isMeter
          ? `${(lengthPx / SCALE).toFixed(2)}m`
          : `${(lengthPx / SCALE).toFixed(2)}m`;

        // find existing group with same range (within tolerance)
        let found = false;
        horizontalGroups.forEach((g, k) => {
          if (
            !found &&
            Math.abs(g.start - xMin) < TOLERANCE &&
            Math.abs(g.end - xMax) < TOLERANCE
          ) {
            if (
              !g.labels.some((l) => l.text === textLabel && l.color === color)
            ) {
              g.labels.push({ text: textLabel, color });
            }
            found = true;
          }
        });
        if (!found) {
          const key = `${Math.round(xMin)},${Math.round(xMax)}`;
          horizontalGroups.set(key, {
            start: xMin,
            end: xMax,
            labels: [{ text: textLabel, color }],
          });
        }
      } else if (isVertical) {
        const yMin = Math.min(list.y1, list.y2);
        const yMax = Math.max(list.y1, list.y2);
        const lengthPx = yMax - yMin;
        if (lengthPx < 1) return;
        const count = Math.ceil(lengthPx / SCALE / unitLength);
        const textLabel = isMeter
          ? `${(lengthPx / SCALE).toFixed(2)}m`
          : `${(lengthPx / SCALE).toFixed(2)}m`;

        let found = false;
        verticalGroups.forEach((g, k) => {
          if (
            !found &&
            Math.abs(g.start - yMin) < TOLERANCE &&
            Math.abs(g.end - yMax) < TOLERANCE
          ) {
            if (
              !g.labels.some((l) => l.text === textLabel && l.color === color)
            ) {
              g.labels.push({ text: textLabel, color });
            }
            found = true;
          }
        });
        if (!found) {
          const key = `${Math.round(yMin)},${Math.round(yMax)}`;
          verticalGroups.set(key, {
            start: yMin,
            end: yMax,
            labels: [{ text: textLabel, color }],
          });
        }
      }
    });

    const spacing = 18 / zoom;
    const fontSize = 10;
    const tickLen = 4 / zoom;
    const elements: React.ReactNode[] = [];
    const TEXT_PADDING = 50 / zoom; // Padding to ensure text and lines don't overlap

    // Horizontal packing
    const hDims: {
      start: number;
      end: number;
      label: any;
      rowIndex?: number;
    }[] = [];
    horizontalGroups.forEach((group) => {
      group.labels.forEach((label) => {
        hDims.push({ start: group.start, end: group.end, label });
      });
    });

    // Sort by length (shorter dimensions closer to wall)
    hDims.sort((a, b) => a.end - a.start - (b.end - b.start));

    const hRows: { start: number; end: number }[][] = [];
    hDims.forEach((dim) => {
      let placed = false;
      for (let r = 0; r < hRows.length; r++) {
        const row = hRows[r];
        const overlaps = row.some((existing) => {
          const lineOverlaps =
            dim.start < existing.end - 1 && dim.end > existing.start + 1;
          const mid1 = (dim.start + dim.end) / 2;
          const mid2 = (existing.start + existing.end) / 2;
          const textOverlaps = Math.abs(mid1 - mid2) < TEXT_PADDING;
          return lineOverlaps || textOverlaps;
        });
        if (!overlaps) {
          row.push(dim);
          dim.rowIndex = r;
          placed = true;
          break;
        }
      }
      if (!placed) {
        dim.rowIndex = hRows.length;
        hRows.push([dim]);
      }
    });

    hDims.forEach((dim, idx) => {
      const midX = (dim.start + dim.end) / 2;
      const rowIdx = dim.rowIndex || 0;
      const lineY = bounds.minY - spacing * (rowIdx + 1);
      elements.push(
        <Group key={`hdim-${dim.start}-${dim.end}-${idx}`} listening={false}>
          <Line
            points={[dim.start, lineY, dim.end, lineY]}
            stroke="#94a3b8"
            strokeWidth={1 / zoom}
          />
          <Line
            points={[dim.start, lineY + tickLen, dim.start, lineY - tickLen]}
            stroke="#94a3b8"
            strokeWidth={1.5 / zoom}
          />
          <Line
            points={[dim.end, lineY + tickLen, dim.end, lineY - tickLen]}
            stroke="#94a3b8"
            strokeWidth={1.5 / zoom}
          />
          <Group x={midX} y={lineY} scaleX={textScale} scaleY={textScale}>
            <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
            <Text
              x={-20}
              y={-8}
              width={40}
              height={16}
              text={dim.label.text}
              fontSize={fontSize}
              fill={dim.label.color}
              fontStyle="bold"
              align="center"
              verticalAlign="middle"
            />
          </Group>
        </Group>,
      );
    });

    // Vertical packing
    const vDims: {
      start: number;
      end: number;
      label: any;
      colIndex?: number;
    }[] = [];
    verticalGroups.forEach((group) => {
      group.labels.forEach((label) => {
        vDims.push({ start: group.start, end: group.end, label });
      });
    });

    vDims.sort((a, b) => a.end - a.start - (b.end - b.start));
    const vCols: { start: number; end: number }[][] = [];

    vDims.forEach((dim) => {
      let placed = false;
      for (let c = 0; c < vCols.length; c++) {
        const col = vCols[c];
        const overlaps = col.some((existing) => {
          const lineOverlaps =
            dim.start < existing.end - 1 && dim.end > existing.start + 1;
          const mid1 = (dim.start + dim.end) / 2;
          const mid2 = (existing.start + existing.end) / 2;
          const textOverlaps = Math.abs(mid1 - mid2) < TEXT_PADDING;
          return lineOverlaps || textOverlaps;
        });
        if (!overlaps) {
          col.push(dim);
          dim.colIndex = c;
          placed = true;
          break;
        }
      }
      if (!placed) {
        dim.colIndex = vCols.length;
        vCols.push([dim]);
      }
    });

    vDims.forEach((dim, idx) => {
      const midY = (dim.start + dim.end) / 2;
      const colIdx = dim.colIndex || 0;
      const lineX = bounds.minX - spacing * (colIdx + 1);
      elements.push(
        <Group key={`vdim-${dim.start}-${dim.end}-${idx}`} listening={false}>
          <Line
            points={[lineX, dim.start, lineX, dim.end]}
            stroke="#94a3b8"
            strokeWidth={1 / zoom}
          />
          <Line
            points={[lineX - tickLen, dim.start, lineX + tickLen, dim.start]}
            stroke="#94a3b8"
            strokeWidth={1.5 / zoom}
          />
          <Line
            points={[lineX - tickLen, dim.end, lineX + tickLen, dim.end]}
            stroke="#94a3b8"
            strokeWidth={1.5 / zoom}
          />
          <Group
            x={lineX}
            y={midY}
            rotation={-90}
            scaleX={textScale}
            scaleY={textScale}
          >
            <Rect x={-20} y={-8} width={40} height={16} fill="#f8fafc" />
            <Text
              x={-20}
              y={-8}
              width={40}
              height={16}
              text={dim.label.text}
              fontSize={fontSize}
              fill={dim.label.color}
              fontStyle="bold"
              align="center"
              verticalAlign="middle"
            />
          </Group>
        </Group>,
      );
    });

    if (elements.length === 0) return null;
    return <Group listening={false}>{elements}</Group>;
  }, [lists, products, zoom, textScale, shouldHideText, bounds]);

  const getPointerPosition = () => {
    const stage = stageRef.current;
    if (!stage) return null;
    const transform = stage.getAbsoluteTransform().copy();
    transform.invert();
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    return transform.point(pos);
  };

  const handleMouseDown = (e: any) => {
    const stage = stageRef.current;
    if (!stage) return;

    const pointerPos = stage.getPointerPosition();
    if (!pointerPos) return;

    // Block interaction start if multi-touch (pinch-zoom handling)
    if (e.evt?.touches?.length > 1) return;

    // If it's a touch event, prevent default to stop simulated mouse events
    if (e.evt && "touches" in e.evt) {
      if (e.evt.touches.length <= 1) {
        e.evt.preventDefault();
      }
    }

    // Ctrl + Drag for panning (anywhere) or Pan Mode (only if clicking background)
    const isStage = e.target === stage;
    if (e.evt?.ctrlKey || (interactionMode === "pan" && isStage)) {
      isPanningRef.current = true;
      lastPointerPos.current = pointerPos;
      e.evt?.preventDefault?.();
      return;
    }

    // If clicking on a shape (like a point handle), don't trigger stage actions
    // But allow clicking on design areas (panels) to draw lists or place items on them
    const isDesignArea = e.target.name() === "design-area";
    if (!isStage && !isDesignArea) return;

    const pos = getPointerPosition();
    if (!pos) return;

    // Middle Click or Space + Drag for panning (alternative)
    if (e.evt.button === 1 || e.evt.buttons === 4) {
      isPanningRef.current = true;
      lastPointerPos.current = pointerPos;
      return;
    }

    if (!isClosed) {
      if (isWallLocked) return; // Prevent adding points when locked
      addPoint(pos.x, pos.y);
    } else if (isColoringMode && isStage) {
      // In coloring mode clicking the blank wall background selects the whole wall
      setSelectedDesignAreaId(null);
      setSelectedWallId(activeWallId || null);
    } else if (interactionMode === "resize") {
      if (isStage) {
        setSelectedDesignAreaId(null);
        setSelectedListGroupId(null);
        setSelectedListLineId(null);
      }
    } else if (interactionMode === "place") {
      const selectedProduct = products.find(
        (p) => p.id === useCanvasStore.getState().selectedProductId,
      );
      if (!selectedProduct) return;
      const snappedPos = snapToGap(pos, false);
      startDesignArea(snappedPos.x, snappedPos.y);
    } else if (
      interactionMode === "window" ||
      interactionMode === "door" ||
      interactionMode === "tv"
    ) {
      const snappedPos = snapToGap(pos, false);
      startOpening(snappedPos.x, snappedPos.y, interactionMode);
    } else if (interactionMode === "list") {
      const selectedProduct = products.find(
        (p) => p.id === useCanvasStore.getState().selectedProductId,
      );
      if (!selectedProduct) return;
      const isMoulding =
        selectedProduct?.category === "moulding" &&
        !selectedProduct?.name?.toLowerCase().includes("lis");
      const isLisPlat =
        selectedProduct?.name?.toLowerCase().includes("lis plat") ||
        selectedProduct?.countType === "meter";
      const gapPx = isLisPlat
        ? 0.05 * SCALE
        : isMoulding
          ? mouldingGap * SCALE
          : 0;
      const snappedPos =
        listDrawingType === "rectangle"
          ? snapKotakMode(pos, gapPx)
          : snapToGap(pos, gapPx > 0, gapPx);
      startList(snappedPos.x, snappedPos.y);
    }
  };

  const handleMouseMove = (e: any) => {
    const stage = stageRef.current;
    if (!stage) return;

    const touch1 = e.evt?.touches?.[0];
    const touch2 = e.evt?.touches?.[1];

    // If it's a touch event, prevent default to stop simulated mouse events
    // except for gestures handled elsewhere if needed
    if (e.evt && "touches" in e.evt) {
      if (e.evt.touches.length <= 1) {
        e.evt.preventDefault();
      }
    }

    // Multi-touch Zoom and Pan
    if (touch1 && touch2) {
      e.evt.preventDefault();
      const p1 = { x: touch1.clientX, y: touch1.clientY };
      const p2 = { x: touch2.clientX, y: touch2.clientY };

      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const center = {
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2,
      };

      if (!lastDist.current) {
        lastDist.current = dist;
        lastCenter.current = center;
        return;
      }

      const scaleBy = dist / lastDist.current;
      const newScale = zoom * scaleBy;

      if (newScale >= 0.1 && newScale <= 10) {
        const stagePos = stage.container().getBoundingClientRect();
        const centerOnStage = {
          x: (center.x - stagePos.left - offset.x) / zoom,
          y: (center.y - stagePos.top - offset.y) / zoom,
        };

        const newOffset = {
          x: center.x - stagePos.left - centerOnStage.x * newScale,
          y: center.y - stagePos.top - centerOnStage.y * newScale,
        };

        // Add panning displacement
        if (lastCenter.current) {
          newOffset.x += center.x - lastCenter.current.x;
          newOffset.y += center.y - lastCenter.current.y;
        }

        setZoom(newScale);
        setOffset(newOffset.x, newOffset.y);
      }

      lastDist.current = dist;
      lastCenter.current = center;
      return;
    }

    if (isPanningRef.current) {
      e.evt?.preventDefault?.();
      const pointerPos = stage.getPointerPosition();
      if (pointerPos) {
        const dx = pointerPos.x - lastPointerPos.current.x;
        const dy = pointerPos.y - lastPointerPos.current.y;
        setOffset(offset.x + dx, offset.y + dy);
        lastPointerPos.current = pointerPos;
      }
      return;
    }

    // Prevent scrolling when drawing
    if (currentDrawingList || currentDrawingArea) {
      e.evt?.preventDefault();
    }

    const pos = getPointerPosition();
    if (!pos) return;

    if (currentDrawingList) {
      let newX = pos.x;
      let newY = pos.y;

      // Snap to Horizontal/Vertical relative to start point
      if (Math.abs(newX - currentDrawingList.x1) < SNAP_THRESHOLD) {
        newX = currentDrawingList.x1;
      }
      if (Math.abs(newY - currentDrawingList.y1) < SNAP_THRESHOLD) {
        newY = currentDrawingList.y1;
      }

      const selectedProduct = products.find(
        (p) => p.id === useCanvasStore.getState().selectedProductId,
      );
      const isMoulding =
        selectedProduct?.category === "moulding" &&
        !selectedProduct?.name?.toLowerCase().includes("lis");
      const isLisPlat =
        selectedProduct?.name?.toLowerCase().includes("lis plat") ||
        selectedProduct?.countType === "meter";
      const gapPx = isLisPlat
        ? 0.05 * SCALE
        : isMoulding
          ? mouldingGap * SCALE
          : 0;

      // --- Dimension Snapping for Rectangles ---
      if (listDrawingType === "rectangle") {
        const currentWidth = Math.abs(newX - currentDrawingList.x1);
        const currentHeight = Math.abs(newY - currentDrawingList.y1);

        const potentialWidths: number[] = [];
        const potentialHeights: number[] = [];

        // Collect dimensions from existing lists (moulding segments)
        lists.forEach((l) => {
          const dx = Math.abs(l.x2 - l.x1);
          const dy = Math.abs(l.y2 - l.y1);
          // If it's a straight segment, it's likely part of a rectangle or a line
          if (dx > 5 && dy < 1) potentialWidths.push(dx);
          if (dy > 5 && dx < 1) potentialHeights.push(dy);
        });

        // Collect dimensions from design areas
        designAreas.forEach((da) => {
          potentialWidths.push(Math.abs(da.width));
          potentialHeights.push(Math.abs(da.height));
        });

        // Snap Width
        for (const targetW of potentialWidths) {
          if (Math.abs(currentWidth - targetW) < SNAP_THRESHOLD) {
            const direction = newX >= currentDrawingList.x1 ? 1 : -1;
            newX = currentDrawingList.x1 + direction * targetW;
            break;
          }
        }

        // Snap Height
        for (const targetH of potentialHeights) {
          if (Math.abs(currentHeight - targetH) < SNAP_THRESHOLD) {
            const direction = newY >= currentDrawingList.y1 ? 1 : -1;
            newY = currentDrawingList.y1 + direction * targetH;
            break;
          }
        }
      }
      const snappedPos =
        listDrawingType === "rectangle"
          ? snapKotakMode({ x: newX, y: newY }, gapPx)
          : snapToGap({ x: newX, y: newY }, gapPx > 0, gapPx);
      newX = snappedPos.x;
      newY = snappedPos.y;

      updateList(newX, newY);
      return;
    }

    if (!currentDrawingArea) return;

    if ("productId" in currentDrawingArea) {
      const snappedPos = snapToGap(pos, false);
      updateDesignArea(snappedPos.x, snappedPos.y);
    } else {
      const snappedPos = snapToGap(pos, false);
      updateOpening(snappedPos.x, snappedPos.y);
    }
  };

  const handleMouseUp = (e: any) => {
    // If it's a touch event, prevent default to stop simulated mouse events
    if (e.evt && "touches" in e.evt) {
      if (e.evt.touches.length <= 1) {
        e.evt.preventDefault();
      }
    }
    lastDist.current = 0;
    lastCenter.current = null;
    if (isPanningRef.current) {
      isPanningRef.current = false;
      return;
    }

    if (currentDrawingList) {
      finishList();
      return;
    }

    if (!currentDrawingArea) return;

    if ("productId" in currentDrawingArea) {
      finishDesignArea();
    } else {
      finishOpening();
    }
  };

  const handleDragMove = (e: any, index: number) => {
    if (isWallLocked) return; // Prevent dragging points when locked

    let newX = e.target.x() + 4 / zoom;
    let newY = e.target.y() + 4 / zoom;

    // Snapping Logic
    const neighbors = [];
    if (index > 0) neighbors.push(points[index - 1]);
    else if (isClosed) neighbors.push(points[points.length - 1]);

    if (index < points.length - 1) neighbors.push(points[index + 1]);
    else if (isClosed) neighbors.push(points[0]);

    // Snap to H/V alignment
    neighbors.forEach((n) => {
      if (Math.abs(newX - n.x) < SNAP_THRESHOLD) newX = n.x;
      if (Math.abs(newY - n.y) < SNAP_THRESHOLD) newY = n.y;
    });

    // Force target to snapped coordinates to prevent visual detachment
    e.target.x(newX - 4 / zoom);
    e.target.y(newY - 4 / zoom);

    updatePoint(index, newX, newY);
  };

  const handleWheel = (e: any) => {
    const stage = stageRef.current;
    if (!stage) return;

    // ZOOM LOGIC
    if (e.evt.ctrlKey || e.evt.shiftKey) {
      e.evt.preventDefault();
      const scaleBy = 1.1;
      const oldScale = stage.scaleX();
      const pointer = stage.getPointerPosition();

      const mousePointTo = {
        x: (pointer.x - stage.x()) / oldScale,
        y: (pointer.y - stage.y()) / oldScale,
      };

      const newScale =
        e.evt.deltaY > 0 ? oldScale / scaleBy : oldScale * scaleBy;

      // Limit scale
      if (newScale < 0.1 || newScale > 10) return;

      setZoom(newScale);

      const newPos = {
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      };

      setOffset(newPos.x, newPos.y);
    }
  };

  if (!mounted)
    return (
      <div className="w-full h-full bg-white flex items-center justify-center">
        Loading Editor...
      </div>
    );

  const gridSize = isMobile ? 100 : 50;

  // Ensure we have a size, fallback to 900x600 if measurement fails initially
  const width = stageSize.width || 900;
  const height = stageSize.height || 600;

  // Infinite Grid Calculation
  const visibleX = -offset.x / zoom;
  const visibleY = -offset.y / zoom;
  const visibleWidth = width / zoom;
  const visibleHeight = height / zoom;

  const startX = Math.floor(visibleX / gridSize) * gridSize;
  const startY = Math.floor(visibleY / gridSize) * gridSize;
  const endX = visibleX + visibleWidth;
  const endY = visibleY + visibleHeight;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden"
      style={{ touchAction: "none" }}
    >
      <Stage
        ref={stageRef}
        width={width}
        height={height}
        pixelRatio={
          isMobile
            ? Math.min(window.devicePixelRatio || 1, 1.5)
            : window.devicePixelRatio || 2
        }
        onMouseDown={props.readOnly ? undefined : handleMouseDown}
        onMouseMove={props.readOnly ? undefined : handleMouseMove}
        onMouseUp={props.readOnly ? undefined : handleMouseUp}
        onTouchStart={props.readOnly ? undefined : handleMouseDown}
        onTouchMove={props.readOnly ? undefined : handleMouseMove}
        onTouchEnd={props.readOnly ? undefined : handleMouseUp}
        onWheel={props.readOnly ? undefined : handleWheel}
        scaleX={zoom}
        scaleY={zoom}
        x={offset.x}
        y={offset.y}
        draggable={false}
        listening={true}
        perfectDrawEnabled={!isMobile && !isTablet}
        shadowForStrokeEnabled={false}
        style={{
          cursor: "default",
          touchAction: "none",
          pointerEvents: "auto",
        }}
      >
        <Layer>
          {!isClosed && (
            <Text
              text="Klik untuk menempatkan sudut dinding. Tekan Ctrl+Drag untuk Pindah. Scroll untuk Zoom."
              x={visibleX + 20 / zoom}
              y={visibleY + 20 / zoom}
              fill="#64748b"
              fontStyle="italic"
              fontSize={14}
              scaleX={textScale}
              scaleY={textScale}
              listening={false}
            />
          )}

          {/* Wall Surface (Background) */}
          {isClosed &&
            (() => {
              const plafonProduct =
                activeWall?.type === "ceiling"
                  ? products.find(
                      (p: Product) => p.category?.toLowerCase() === "plafon",
                    )
                  : undefined;
              const defaultFill = plafonProduct?.color || "#ffffff";
              const ceilingFill =
                activeWall?.type === "ceiling"
                  ? (activeWall.ceilingColors && activeWall.ceilingColors[0]) ||
                    defaultFill
                  : "#ffffff";
              const isTexture =
                !!ceilingFill &&
                (ceilingFill.startsWith("http") ||
                  ceilingFill.startsWith("data:"));
              return (
                <Line
                  points={points.flatMap((p) => [p.x, p.y])}
                  fill={isTexture ? undefined : ceilingFill}
                  stroke="#64748b"
                  strokeWidth={2 / zoom}
                  closed={isClosed}
                  listening={false}
                />
              );
            })()}

          {isClosed &&
            activeWall?.type === "ceiling" &&
            (() => {
              const plafonProduct = products.find(
                (p: Product) => p.category?.toLowerCase() === "plafon",
              );
              const defaultFill = plafonProduct?.color || "#ffffff";

              const productPanelWidth = plafonProduct?.width
                ? (plafonProduct.width / 100) * SCALE
                : ((activeWall.ceilingPanelWidth || 20) / 100) * SCALE;
              const direction =
                activeWall.ceilingPanelDirection || "horizontal";

              const traps = activeWall.ceilingTraps || [];
              const numZones = traps.length + 1;

              const elements = [];
              let currentInset = 0;
              let lastBounds = bounds;

              let currentPolygon = points;

              for (let i = 0; i < numZones; i++) {
                const color =
                  activeWall.ceilingColors && activeWall.ceilingColors[i]
                    ? activeWall.ceilingColors[i]
                    : defaultFill;
                const isTexture =
                  !!color &&
                  (color.startsWith("http") || color.startsWith("data:"));

                let trapBounds;
                let trapPolygon = points;
                if (i === 0) {
                  trapBounds = bounds;
                  trapPolygon = points;
                } else {
                  const prevTrap = traps[i - 1];
                  currentInset +=
                    (prevTrap.width / 100) * SCALE +
                    (prevTrap.gap / 100) * SCALE;
                  trapBounds = {
                    minX: bounds.minX + currentInset,
                    minY: bounds.minY + currentInset,
                    width: bounds.width - 2 * currentInset,
                    height: bounds.height - 2 * currentInset,
                  };
                  trapPolygon = insetPolygon(points, currentInset);
                }

                if (i > 0 && trapPolygon.length < 3) continue;

                const validBounds =
                  trapBounds.width > 0 && trapBounds.height > 0;
                if (!validBounds && trapPolygon.length < 3) continue;

                if (i > 0 && props.readOnly) {
                  // Draw shading polygons to create a 3D lip effect inside the trap.
                  // The texture/color of the outer part is already underneath,
                  // so we just overlay semi-transparent shading on the lip.
                  const dropHeight = traps[i - 1]?.dropHeight || 15;
                  const lipSize = (dropHeight / 100) * SCALE;

                  // The trap object defines whether this level is a Drop (false) or Up (true) ceiling.
                  // i=1 corresponds to traps[0], i=2 corresponds to traps[1], etc.
                  const currentTrapIsUp = traps[i - 1]?.isUpCeiling || false;

                  let offsetX = -lipSize; // default to left lip removed (camera on left)
                  let offsetY = -lipSize; // default to top lip removed (camera on top)

                  if (props.mockupCorners && props.mockupCorners.length === 4) {
                    const dist = (p1: any, p2: any) =>
                      Math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2);
                    const [c0, c1, c2, c3] = props.mockupCorners;
                    const lenTop = dist(c0, c1);
                    const lenBottom = dist(c3, c2);
                    const lenLeft = dist(c0, c3);
                    const lenRight = dist(c1, c2);

                    const ratioX = Math.max(
                      -1,
                      Math.min(
                        1,
                        ((lenRight - lenLeft) / (lenRight + lenLeft)) * 3,
                      ),
                    );

                    const ratioY = Math.max(
                      -1,
                      Math.min(
                        1,
                        ((lenBottom - lenTop) / (lenBottom + lenTop)) * 3,
                      ),
                    );

                    offsetX = lipSize * ratioX;
                    offsetY = lipSize * ratioY;

                    if (!currentTrapIsUp) {
                      offsetX = -offsetX;
                      offsetY = -offsetY;
                    }
                  }

                  const leftLip = (lipSize + offsetX) / 2;
                  const rightLip = (lipSize - offsetX) / 2;
                  const topLip = (lipSize + offsetY) / 2;
                  const bottomLip = (lipSize - offsetY) / 2;

                  let tlOuter, trOuter, brOuter, blOuter;
                  let tlInner, trInner, brInner, blInner;
                  let nextTrapBounds;

                  if (currentTrapIsUp) {
                    // UP CEILING: Lips go INWARD. Hole opening is trapBounds. Ceiling is innerDropBounds.
                    const innerDropBounds = {
                      minX: trapBounds.minX + leftLip,
                      minY: trapBounds.minY + topLip,
                      width: trapBounds.width - leftLip - rightLip,
                      height: trapBounds.height - topLip - bottomLip,
                    };

                    tlOuter = { x: trapBounds.minX, y: trapBounds.minY };
                    trOuter = {
                      x: trapBounds.minX + trapBounds.width,
                      y: trapBounds.minY,
                    };
                    brOuter = {
                      x: trapBounds.minX + trapBounds.width,
                      y: trapBounds.minY + trapBounds.height,
                    };
                    blOuter = {
                      x: trapBounds.minX,
                      y: trapBounds.minY + trapBounds.height,
                    };

                    tlInner = {
                      x: innerDropBounds.minX,
                      y: innerDropBounds.minY,
                    };
                    trInner = {
                      x: innerDropBounds.minX + innerDropBounds.width,
                      y: innerDropBounds.minY,
                    };
                    brInner = {
                      x: innerDropBounds.minX + innerDropBounds.width,
                      y: innerDropBounds.minY + innerDropBounds.height,
                    };
                    blInner = {
                      x: innerDropBounds.minX,
                      y: innerDropBounds.minY + innerDropBounds.height,
                    };

                    nextTrapBounds = innerDropBounds;
                  } else {
                    // DROP CEILING: Pure geometric shift. Base acts as a solid drop shadow with uniform thickness.
                    const outerDropBounds = {
                      minX: trapBounds.minX - offsetX,
                      minY: trapBounds.minY - offsetY,
                      width: trapBounds.width,
                      height: trapBounds.height,
                    };

                    tlOuter = {
                      x: outerDropBounds.minX,
                      y: outerDropBounds.minY,
                    };
                    trOuter = {
                      x: outerDropBounds.minX + outerDropBounds.width,
                      y: outerDropBounds.minY,
                    };
                    brOuter = {
                      x: outerDropBounds.minX + outerDropBounds.width,
                      y: outerDropBounds.minY + outerDropBounds.height,
                    };
                    blOuter = {
                      x: outerDropBounds.minX,
                      y: outerDropBounds.minY + outerDropBounds.height,
                    };

                    tlInner = { x: trapBounds.minX, y: trapBounds.minY };
                    trInner = {
                      x: trapBounds.minX + trapBounds.width,
                      y: trapBounds.minY,
                    };
                    brInner = {
                      x: trapBounds.minX + trapBounds.width,
                      y: trapBounds.minY + trapBounds.height,
                    };
                    blInner = {
                      x: trapBounds.minX,
                      y: trapBounds.minY + trapBounds.height,
                    };

                    nextTrapBounds = trapBounds; // Texture drawn at trapBounds!
                  }

                  const validInner =
                    nextTrapBounds.width > 0 && nextTrapBounds.height > 0;

                  if (validInner) {
                    let topColor = "rgba(0,0,0,0.15)";
                    let rightColor = "rgba(0,0,0,0.25)";
                    let bottomColor = "rgba(255,255,255,0.15)";
                    let leftColor = "rgba(0,0,0,0.05)";

                    if (currentTrapIsUp) {
                      topColor = "rgba(0,0,0,0.3)";
                      rightColor = "rgba(0,0,0,0.4)";
                      bottomColor = "rgba(0,0,0,0.15)";
                      leftColor = "rgba(0,0,0,0.2)";
                    }

                    const showTop = currentTrapIsUp || offsetY >= -0.1;
                    const showBottom = currentTrapIsUp || offsetY <= 0.1;
                    const showLeft = currentTrapIsUp || offsetX >= -0.1;
                    const showRight = currentTrapIsUp || offsetX <= 0.1;

                    const outerColor =
                      activeWall.ceilingColors &&
                      activeWall.ceilingColors[i - 1]
                        ? activeWall.ceilingColors[i - 1]
                        : defaultFill;
                    const lipColor = currentTrapIsUp ? outerColor : color;
                    const lipIsTexture =
                      !!lipColor &&
                      (lipColor.startsWith("http") ||
                        lipColor.startsWith("data:"));

                    const drawLip = (
                      keyName: string,
                      pts: number[],
                      shadowColor: string,
                    ) => {
                      const lipDirection =
                        keyName === "left" || keyName === "right"
                          ? "horizontal"
                          : "vertical";

                      if (lipIsTexture) {
                        elements.push(
                          <CeilingTextureRect
                            key={`lip-tex-${keyName}-${i}`}
                            clipFunc={(ctx: any) => {
                              ctx.beginPath();
                              ctx.moveTo(pts[0], pts[1]);
                              ctx.lineTo(pts[2], pts[3]);
                              ctx.lineTo(pts[4], pts[5]);
                              ctx.lineTo(pts[6], pts[7]);
                              ctx.closePath();
                            }}
                            bounds={bounds}
                            textureUrl={lipColor}
                            panelWidth={productPanelWidth}
                            panelHeight={productPanelWidth}
                            direction={lipDirection}
                          />,
                        );
                      } else {
                        elements.push(
                          <Line
                            key={`lip-color-${keyName}-${i}`}
                            points={pts}
                            fill={lipColor}
                            closed={true}
                            listening={false}
                          />,
                        );
                      }
                      elements.push(
                        <Line
                          key={`lip-${keyName}-${i}`}
                          points={pts}
                          fill={shadowColor}
                          closed={true}
                          listening={false}
                        />,
                      );
                    };

                    if (showTop) {
                      drawLip(
                        "top",
                        [
                          tlOuter.x,
                          tlOuter.y,
                          trOuter.x,
                          trOuter.y,
                          trInner.x,
                          trInner.y,
                          tlInner.x,
                          tlInner.y,
                        ],
                        topColor,
                      );
                    }
                    if (showRight) {
                      drawLip(
                        "right",
                        [
                          trOuter.x,
                          trOuter.y,
                          brOuter.x,
                          brOuter.y,
                          brInner.x,
                          brInner.y,
                          trInner.x,
                          trInner.y,
                        ],
                        rightColor,
                      );
                    }
                    if (showBottom) {
                      drawLip(
                        "bottom",
                        [
                          brOuter.x,
                          brOuter.y,
                          blOuter.x,
                          blOuter.y,
                          blInner.x,
                          blInner.y,
                          brInner.x,
                          brInner.y,
                        ],
                        bottomColor,
                      );
                    }
                    if (showLeft) {
                      drawLip(
                        "left",
                        [
                          blOuter.x,
                          blOuter.y,
                          tlOuter.x,
                          tlOuter.y,
                          tlInner.x,
                          tlInner.y,
                          blInner.x,
                          blInner.y,
                        ],
                        leftColor,
                      );
                    }

                    if (showTop && showLeft)
                      elements.push(
                        <Line
                          key={`edge-tl-${i}`}
                          points={[tlOuter.x, tlOuter.y, tlInner.x, tlInner.y]}
                          stroke="rgba(0,0,0,0.15)"
                          strokeWidth={1 / zoom}
                          listening={false}
                        />,
                      );
                    if (showTop && showRight)
                      elements.push(
                        <Line
                          key={`edge-tr-${i}`}
                          points={[trOuter.x, trOuter.y, trInner.x, trInner.y]}
                          stroke="rgba(0,0,0,0.15)"
                          strokeWidth={1 / zoom}
                          listening={false}
                        />,
                      );
                    if (showBottom && showRight)
                      elements.push(
                        <Line
                          key={`edge-br-${i}`}
                          points={[brOuter.x, brOuter.y, brInner.x, brInner.y]}
                          stroke="rgba(0,0,0,0.15)"
                          strokeWidth={1 / zoom}
                          listening={false}
                        />,
                      );
                    if (showBottom && showLeft)
                      elements.push(
                        <Line
                          key={`edge-bl-${i}`}
                          points={[blOuter.x, blOuter.y, blInner.x, blInner.y]}
                          stroke="rgba(0,0,0,0.15)"
                          strokeWidth={1 / zoom}
                          listening={false}
                        />,
                      );

                    trapBounds = nextTrapBounds;
                  }
                }

                const clipF = (ctx: any) => {
                  if (trapPolygon.length >= 3) {
                    ctx.beginPath();
                    ctx.moveTo(trapPolygon[0].x, trapPolygon[0].y);
                    for (let pIdx = 1; pIdx < trapPolygon.length; pIdx++) {
                      ctx.lineTo(trapPolygon[pIdx].x, trapPolygon[pIdx].y);
                    }
                    ctx.closePath();
                  } else {
                    ctx.rect(
                      trapBounds.minX,
                      trapBounds.minY,
                      trapBounds.width,
                      trapBounds.height,
                    );
                  }
                };

                if (isTexture) {
                  elements.push(
                    <CeilingTextureRect
                      key={`texture-${i}`}
                      clipFunc={clipF}
                      bounds={bounds}
                      textureUrl={color}
                      panelWidth={productPanelWidth}
                      panelHeight={productPanelWidth}
                      direction={direction}
                    />,
                  );
                } else if (i > 0) {
                  if (trapPolygon.length >= 3) {
                    elements.push(
                      <Line
                        key={`rect-${i}`}
                        points={trapPolygon.flatMap((p: any) => [p.x, p.y])}
                        fill={color}
                        closed={true}
                        listening={false}
                      />,
                    );
                  } else {
                    elements.push(
                      <Rect
                        key={`rect-${i}`}
                        x={trapBounds.minX}
                        y={trapBounds.minY}
                        width={trapBounds.width}
                        height={trapBounds.height}
                        fill={color}
                        listening={false}
                      />,
                    );
                  }
                }

                lastBounds = trapBounds;
              }
              return <>{elements}</>;
            })()}

          {isClosed && activeWall?.type === "ceiling" && (
            <Group clipFunc={clipFunc}>
              {(() => {
                const elements = [];
                const plafonProduct = products.find(
                  (p: Product) => p.category?.toLowerCase() === "plafon",
                );
                const PANEL_WIDTH = plafonProduct?.width
                  ? (plafonProduct.width / 100) * SCALE
                  : ((activeWall.ceilingPanelWidth || 20) / 100) * SCALE;
                const direction =
                  activeWall.ceilingPanelDirection || "horizontal";

                if (!isColoringMode) {
                  if (direction === "vertical") {
                    const startX = bounds.minX;
                    const numPanels = Math.ceil(bounds.width / PANEL_WIDTH);
                    for (let i = 1; i <= numPanels; i++) {
                      const x = startX + i * PANEL_WIDTH;
                      elements.push(
                        <Line
                          key={`ceiling-panel-v-${i}`}
                          points={[
                            x,
                            bounds.minY,
                            x,
                            bounds.minY + bounds.height,
                          ]}
                          stroke="#cbd5e1"
                          strokeWidth={1 / zoom}
                          listening={false}
                        />,
                      );
                    }
                  } else {
                    const startY = bounds.minY;
                    const numPanels = Math.ceil(bounds.height / PANEL_WIDTH);
                    for (let i = 1; i <= numPanels; i++) {
                      const y = startY + i * PANEL_WIDTH;
                      elements.push(
                        <Line
                          key={`ceiling-panel-h-${i}`}
                          points={[
                            bounds.minX,
                            y,
                            bounds.minX + bounds.width,
                            y,
                          ]}
                          stroke="#cbd5e1"
                          strokeWidth={1 / zoom}
                          listening={false}
                        />,
                      );
                    }
                  }
                }

                // Draw Traps
                const traps = activeWall.ceilingTraps || [];
                let currentInset = 0;
                traps.forEach((trap: any, i: number) => {
                  currentInset += (trap.width / 100) * SCALE;
                  const insetPts = insetPolygon(points, currentInset);

                  if (insetPts.length >= 3) {
                    elements.push(
                      <Line
                        key={`trap-${i}-drop`}
                        points={insetPts.flatMap((p: any) => [p.x, p.y])}
                        stroke={activeWall.trapLineColor || "#3b82f6"}
                        strokeWidth={3 / zoom}
                        closed={true}
                        listening={false}
                      />,
                    );
                  }
                  currentInset += (trap.gap / 100) * SCALE;
                });

                return elements;
              })()}
            </Group>
          )}

          {isClosed && renderedAreas}
          {isClosed && renderedAreaDimensions}
          {isClosed && renderedMouldingDimensions}

          {/* Measurements & Dimensions */}
          {points.map((point, i) => {
            if (i === points.length - 1 && !isClosed) return null;

            const nextPoint = points[(i + 1) % points.length];
            const dx = nextPoint.x - point.x;
            const dy = nextPoint.y - point.y;
            const lengthPx = Math.hypot(dx, dy);
            if (lengthPx < 5) return null;

            const lengthM = (lengthPx / SCALE).toFixed(2);
            const isEditing = editingIndex === i;

            // Calculate normal
            const midX = (point.x + nextPoint.x) / 2;
            const midY = (point.y + nextPoint.y) / 2;

            const centerX = bounds.minX + bounds.width / 2;
            const centerY = bounds.minY + bounds.height / 2;

            let nx = -dy / lengthPx;
            let ny = dx / lengthPx;

            // Flip normal if needed
            const distWithNormal = Math.hypot(
              midX + nx * 10 - centerX,
              midY + ny * 10 - centerY,
            );
            const distWithoutNormal = Math.hypot(
              midX - centerX,
              midY - centerY,
            );
            if (distWithNormal < distWithoutNormal) {
              nx = -nx;
              ny = -ny;
            }

            const offsetVal = 40 / zoom;
            const dimX1 = point.x + nx * offsetVal;
            const dimY1 = point.y + ny * offsetVal;
            const dimX2 = nextPoint.x + nx * offsetVal;
            const dimY2 = nextPoint.y + ny * offsetVal;

            // Architectural Tick angle
            const tickLen = 6 / zoom;
            const angle = Math.atan2(dy, dx);

            if (shouldHideText) return null;

            return (
              <Group
                key={`dim-${i}`}
                onClick={() => {
                  if (!isWallLocked) handleLabelClick(i, lengthM);
                }}
                onTap={() => {
                  if (!isWallLocked) handleLabelClick(i, lengthM);
                }}
              >
                {/* Extension Lines */}
                <Line
                  points={[
                    point.x + nx * (5 / zoom),
                    point.y + ny * (5 / zoom),
                    point.x + nx * (offsetVal + 10 / zoom),
                    point.y + ny * (offsetVal + 10 / zoom),
                  ]}
                  stroke="#94a3b8"
                  strokeWidth={1 / zoom}
                />
                <Line
                  points={[
                    nextPoint.x + nx * (5 / zoom),
                    nextPoint.y + ny * (5 / zoom),
                    nextPoint.x + nx * (offsetVal + 10 / zoom),
                    nextPoint.y + ny * (offsetVal + 10 / zoom),
                  ]}
                  stroke="#94a3b8"
                  strokeWidth={1 / zoom}
                />

                {/* Dimension Line */}
                <Line
                  points={[dimX1, dimY1, dimX2, dimY2]}
                  stroke="#475569"
                  strokeWidth={1 / zoom}
                />

                {/* Architectural Ticks */}
                <Line
                  points={[
                    dimX1 - Math.cos(angle + Math.PI / 2) * tickLen,
                    dimY1 - Math.sin(angle + Math.PI / 2) * tickLen,
                    dimX1 + Math.cos(angle + Math.PI / 2) * tickLen,
                    dimY1 + Math.sin(angle + Math.PI / 2) * tickLen,
                  ]}
                  stroke="#475569"
                  strokeWidth={1.5 / zoom}
                />
                <Line
                  points={[
                    dimX2 - Math.cos(angle + Math.PI / 2) * tickLen,
                    dimY2 - Math.sin(angle + Math.PI / 2) * tickLen,
                    dimX2 + Math.cos(angle + Math.PI / 2) * tickLen,
                    dimY2 + Math.sin(angle + Math.PI / 2) * tickLen,
                  ]}
                  stroke="#475569"
                  strokeWidth={1.5 / zoom}
                />

                {!isEditing &&
                  (() => {
                    let textAngle = (angle * 180) / Math.PI;
                    if (textAngle > 90 || textAngle < -90) {
                      textAngle += 180;
                    }
                    return (
                      <Group
                        x={(dimX1 + dimX2) / 2}
                        y={(dimY1 + dimY2) / 2}
                        rotation={textAngle}
                        scaleX={textScale}
                        scaleY={textScale}
                      >
                        <Rect
                          x={-20}
                          y={-8}
                          width={40}
                          height={16}
                          fill="#f8fafc"
                        />
                        <Text
                          x={-20}
                          y={-8}
                          width={40}
                          height={16}
                          text={`${lengthM}m`}
                          fontSize={11}
                          fill="#1e293b"
                          fontStyle="bold"
                          align="center"
                          verticalAlign="middle"
                        />
                      </Group>
                    );
                  })()}
              </Group>
            );
          })}

          {/* Points and Labels */}
          {points.map((p, i) => {
            const nextPoint = points[(i + 1) % points.length];
            const dx = nextPoint.x - p.x;
            const dy = nextPoint.y - p.y;
            const angle = Math.atan2(dy, dx);
            const lengthM = (Math.hypot(dx, dy) / SCALE).toFixed(2);
            const isEditing = editingIndex === i;

            const dimX1 = p.x + Math.sin(angle) * (30 / zoom);
            const dimY1 = p.y - Math.cos(angle) * (30 / zoom);
            const dimX2 = nextPoint.x + Math.sin(angle) * (30 / zoom);
            const dimY2 = nextPoint.y - Math.cos(angle) * (30 / zoom);

            return (
              <Group key={i}>
                {/* Point Handle (Hide when locked) */}
                {!isWallLocked &&
                  !shouldHideText &&
                  (isMobile ? (
                    // Mobile: large, finger-friendly drag handle
                    <Group x={p.x} y={p.y}>
                      {/* Outer dashed ring – "draggable" indicator */}
                      <Circle
                        radius={21 / zoom}
                        fill="rgba(59, 130, 246, 0.12)"
                        stroke="#3b82f6"
                        strokeWidth={1.5 / zoom}
                        dash={[4 / zoom, 3 / zoom]}
                        listening={false}
                      />
                      {/* Main drag handle */}
                      <Circle
                        radius={13 / zoom}
                        fill="#3b82f6"
                        stroke="white"
                        strokeWidth={2 / zoom}
                        draggable
                        onDragMove={(e) => {
                          if (isWallLocked) return;
                          // Get absolute screen position → convert to canvas world coords
                          const absPos = e.target.getAbsolutePosition();
                          const stage = stageRef.current;
                          const transform = stage.getAbsoluteTransform().copy();
                          transform.invert();
                          const world = transform.point(absPos);
                          // Reset shape to group origin so it doesn't visually drift
                          e.target.x(0);
                          e.target.y(0);
                          // Apply snapping (same as desktop)
                          let newX = world.x;
                          let newY = world.y;
                          const neighbors: { x: number; y: number }[] = [];
                          if (i > 0) neighbors.push(points[i - 1]);
                          else if (isClosed)
                            neighbors.push(points[points.length - 1]);
                          if (i < points.length - 1)
                            neighbors.push(points[i + 1]);
                          else if (isClosed) neighbors.push(points[0]);
                          neighbors.forEach((n) => {
                            if (Math.abs(newX - n.x) < SNAP_THRESHOLD)
                              newX = n.x;
                            if (Math.abs(newY - n.y) < SNAP_THRESHOLD)
                              newY = n.y;
                          });
                          updatePoint(i, newX, newY);
                        }}
                      />
                      {/* Crosshair icon – universal "move" symbol */}
                      <Line
                        points={[-6 / zoom, 0, 6 / zoom, 0]}
                        stroke="white"
                        strokeWidth={2 / zoom}
                        listening={false}
                      />
                      <Line
                        points={[0, -6 / zoom, 0, 6 / zoom]}
                        stroke="white"
                        strokeWidth={2 / zoom}
                        listening={false}
                      />
                    </Group>
                  ) : (
                    // Desktop: original small square handle
                    <Rect
                      x={p.x - 4 / zoom}
                      y={p.y - 4 / zoom}
                      width={8 / zoom}
                      height={8 / zoom}
                      fill="white"
                      stroke="#0f172a"
                      strokeWidth={1 / zoom}
                      hitStrokeWidth={20 / zoom}
                      draggable
                      onDragMove={(e) => handleDragMove(e, i)}
                      onMouseEnter={(e: any) => {
                        const container = e.target.getStage().container();
                        container.style.cursor = "crosshair";
                      }}
                      onMouseLeave={(e: any) => {
                        const container = e.target.getStage().container();
                        container.style.cursor = isClosed
                          ? "default"
                          : "crosshair";
                      }}
                    />
                  ))}
              </Group>
            );
          })}

          {/* Custom resize handles when in resize mode */}
          {interactionMode === "resize" &&
            !props.readOnly &&
            (() => {
              const isOpening = openings.some(
                (o: any) => o.id === selectedDesignAreaId,
              );
              const area = isOpening
                ? openings.find((o: any) => o.id === selectedDesignAreaId)
                : designAreas.find((a: any) => a.id === selectedDesignAreaId);

              if (!area) return null;

              // Use live draft if dragging, else committed area
              const draft =
                resizeDraft && resizeDraft.id === area.id
                  ? resizeDraft
                  : {
                      id: area.id,
                      x: area.x,
                      y: area.y,
                      width: area.width,
                      height: area.height,
                    };

              const { x, y, width: w, height: h } = draft;

              // 8 handle positions: [cx, cy, cursor, dx, dy] where dx/dy indicate which edges move
              const HANDLE_R = 5 / zoom;
              const handles = [
                // corners
                { pos: [x, y], cur: "nw-resize", name: "nw" },
                { pos: [x + w, y], cur: "ne-resize", name: "ne" },
                { pos: [x, y + h], cur: "sw-resize", name: "sw" },
                { pos: [x + w, y + h], cur: "se-resize", name: "se" },
                // edges
                { pos: [x + w / 2, y], cur: "n-resize", name: "n" },
                { pos: [x + w / 2, y + h], cur: "s-resize", name: "s" },
                { pos: [x, y + h / 2], cur: "w-resize", name: "w" },
                { pos: [x + w, y + h / 2], cur: "e-resize", name: "e" },
              ];

              const dimOffset = 22 / zoom;
              const tickLen = 4 / zoom;
              const absW = Math.abs(w);
              const absH = Math.abs(h);
              const textScale2 = 1 / Math.pow(zoom, 0.7);

              return (
                <Group listening={true}>
                  {/* Dashed border around selected panel */}
                  <Rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    stroke="#7B6DED"
                    strokeWidth={1.5 / zoom}
                    dash={[6 / zoom, 4 / zoom]}
                    fill="transparent"
                    listening={false}
                  />

                  {/* Rotate Button */}
                  <Group
                    x={x + w / 2}
                    y={y - 25 / zoom}
                    onClick={() => {
                      const newW = h;
                      const newH = w;
                      const newX = x + (w - newW) / 2;
                      const newY = y + (h - newH) / 2;
                      const store = useCanvasStore.getState();
                      if (isOpening)
                        store.resizeOpening(
                          area.id,
                          newX,
                          newY,
                          newW,
                          newH,
                          true,
                        );
                      else
                        store.resizeDesignArea(
                          area.id,
                          newX,
                          newY,
                          newW,
                          newH,
                          true,
                        );
                    }}
                    onTap={() => {
                      const newW = h;
                      const newH = w;
                      const newX = x + (w - newW) / 2;
                      const newY = y + (h - newH) / 2;
                      const store = useCanvasStore.getState();
                      if (isOpening)
                        store.resizeOpening(
                          area.id,
                          newX,
                          newY,
                          newW,
                          newH,
                          true,
                        );
                      else
                        store.resizeDesignArea(
                          area.id,
                          newX,
                          newY,
                          newW,
                          newH,
                          true,
                        );
                    }}
                    onMouseEnter={(e: any) => {
                      e.target.getStage().container().style.cursor = "pointer";
                    }}
                    onMouseLeave={(e: any) => {
                      e.target.getStage().container().style.cursor = "default";
                    }}
                  >
                    <Circle
                      radius={12 / zoom}
                      fill="white"
                      stroke="#7B6DED"
                      strokeWidth={1.5 / zoom}
                    />
                    <Text
                      text="↻"
                      fontSize={16 / zoom}
                      fill="#7B6DED"
                      fontStyle="bold"
                      align="center"
                      verticalAlign="middle"
                      x={-8 / zoom}
                      y={-8 / zoom}
                      width={16 / zoom}
                      height={16 / zoom}
                    />
                  </Group>

                  {/* Live dimension labels */}
                  {/* Width below */}
                  <Group x={x} y={y + h + dimOffset} listening={false}>
                    <Line
                      points={[0, 0, w, 0]}
                      stroke="#7B6DED"
                      strokeWidth={0.8 / zoom}
                    />
                    <Line
                      points={[0, tickLen, 0, -tickLen]}
                      stroke="#7B6DED"
                      strokeWidth={1 / zoom}
                    />
                    <Line
                      points={[w, tickLen, w, -tickLen]}
                      stroke="#7B6DED"
                      strokeWidth={1 / zoom}
                    />
                    <Group
                      x={w / 2}
                      y={0}
                      scaleX={textScale2}
                      scaleY={textScale2}
                    >
                      <Rect
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        fill="#ede9fe"
                        cornerRadius={3}
                      />
                      <Text
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        text={`${(absW / SCALE).toFixed(2)}m`}
                        fontSize={10}
                        fill="#5b21b6"
                        fontStyle="bold"
                        align="center"
                        verticalAlign="middle"
                      />
                    </Group>
                  </Group>
                  {/* Height right */}
                  <Group x={x + w + dimOffset} y={y} listening={false}>
                    <Line
                      points={[0, 0, 0, h]}
                      stroke="#7B6DED"
                      strokeWidth={0.8 / zoom}
                    />
                    <Line
                      points={[-tickLen, 0, tickLen, 0]}
                      stroke="#7B6DED"
                      strokeWidth={1 / zoom}
                    />
                    <Line
                      points={[-tickLen, h, tickLen, h]}
                      stroke="#7B6DED"
                      strokeWidth={1 / zoom}
                    />
                    <Group
                      x={0}
                      y={h / 2}
                      rotation={90}
                      scaleX={textScale2}
                      scaleY={textScale2}
                    >
                      <Rect
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        fill="#ede9fe"
                        cornerRadius={3}
                      />
                      <Text
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        text={`${(absH / SCALE).toFixed(2)}m`}
                        fontSize={10}
                        fill="#5b21b6"
                        fontStyle="bold"
                        align="center"
                        verticalAlign="middle"
                      />
                    </Group>
                  </Group>

                  {/* Drag handles */}
                  {handles.map(({ pos, cur, name }) => (
                    <Rect
                      key={name}
                      x={pos[0] - HANDLE_R}
                      y={pos[1] - HANDLE_R}
                      width={HANDLE_R * 2}
                      height={HANDLE_R * 2}
                      fill="white"
                      stroke="#7B6DED"
                      strokeWidth={1.5 / zoom}
                      draggable
                      onMouseEnter={(e: any) => {
                        e.target.getStage().container().style.cursor = cur;
                      }}
                      onMouseLeave={(e: any) => {
                        e.target.getStage().container().style.cursor =
                          "default";
                      }}
                      onDragMove={(e: any) => {
                        e.cancelBubble = true;
                        const px = e.target.x() + HANDLE_R;
                        const py = e.target.y() + HANDLE_R;

                        const current =
                          resizeDraft && resizeDraft.id === area.id
                            ? resizeDraft
                            : {
                                id: area.id,
                                x: area.x,
                                y: area.y,
                                width: area.width,
                                height: area.height,
                              };

                        let nx = current.x,
                          ny = current.y;
                        let nw = current.width,
                          nh = current.height;
                        const MIN = 10;

                        if (name === "nw") {
                          nx = px;
                          ny = py;
                          nw = current.x + current.width - px;
                          nh = current.y + current.height - py;
                        } else if (name === "ne") {
                          ny = py;
                          nw = px - current.x;
                          nh = current.y + current.height - py;
                        } else if (name === "sw") {
                          nx = px;
                          nw = current.x + current.width - px;
                          nh = py - current.y;
                        } else if (name === "se") {
                          nw = px - current.x;
                          nh = py - current.y;
                        } else if (name === "n") {
                          ny = py;
                          nh = current.y + current.height - py;
                        } else if (name === "s") {
                          nh = py - current.y;
                        } else if (name === "w") {
                          nx = px;
                          nw = current.x + current.width - px;
                        } else if (name === "e") {
                          nw = px - current.x;
                        }

                        if (nw < MIN) {
                          if (name.includes("w"))
                            nx = current.x + current.width - MIN;
                          nw = MIN;
                        }
                        if (nh < MIN) {
                          if (name.includes("n"))
                            ny = current.y + current.height - MIN;
                          nh = MIN;
                        }

                        const newDraft = {
                          id: area.id,
                          x: nx,
                          y: ny,
                          width: nw,
                          height: nh,
                        };
                        setResizeDraft(newDraft);
                        // Realtime update to store without history spam
                        const store = useCanvasStore.getState();
                        if (isOpening)
                          store.resizeOpening(area.id, nx, ny, nw, nh, false);
                        else
                          store.resizeDesignArea(
                            area.id,
                            nx,
                            ny,
                            nw,
                            nh,
                            false,
                          );
                      }}
                      onDragEnd={(e: any) => {
                        e.cancelBubble = true;
                        // Reset handle position (we handle coords manually)
                        e.target.x(pos[0] - HANDLE_R);
                        e.target.y(pos[1] - HANDLE_R);
                        // Commit with history
                        if (resizeDraft && resizeDraft.id === area.id) {
                          const store = useCanvasStore.getState();
                          if (isOpening) {
                            store.resizeOpening(
                              resizeDraft.id,
                              resizeDraft.x,
                              resizeDraft.y,
                              resizeDraft.width,
                              resizeDraft.height,
                              true,
                            );
                          } else {
                            store.resizeDesignArea(
                              resizeDraft.id,
                              resizeDraft.x,
                              resizeDraft.y,
                              resizeDraft.width,
                              resizeDraft.height,
                              true,
                            );
                          }
                        }
                        setResizeDraft(null);
                      }}
                    />
                  ))}
                </Group>
              );
            })()}

          {/* Resize handles for rectangle moulding groups */}
          {interactionMode === "resize" &&
            !props.readOnly &&
            selectedListGroupId &&
            (() => {
              const groupSegs = lists.filter(
                (l: any) => l.groupId === selectedListGroupId,
              );
              if (groupSegs.length < 4) return null;

              // Compute bounding box from live draft or committed segments
              let bx1: number, by1: number, bx2: number, by2: number;
              if (
                resizeListDraft &&
                resizeListDraft.groupId === selectedListGroupId
              ) {
                bx1 = resizeListDraft.x1;
                by1 = resizeListDraft.y1;
                bx2 = resizeListDraft.x2;
                by2 = resizeListDraft.y2;
              } else {
                const xs = groupSegs.flatMap((l: any) => [l.x1, l.x2]);
                const ys = groupSegs.flatMap((l: any) => [l.y1, l.y2]);
                bx1 = Math.min(...xs);
                by1 = Math.min(...ys);
                bx2 = Math.max(...xs);
                by2 = Math.max(...ys);
              }

              const w = bx2 - bx1;
              const h = by2 - by1;
              const HANDLE_R = 5 / zoom;
              const dimOffset = 22 / zoom;
              const tickLen = 4 / zoom;
              const textScale2 = 1 / Math.pow(zoom, 0.7);

              const handles = [
                { pos: [bx1, by1], cur: "nw-resize", name: "nw" },
                { pos: [bx2, by1], cur: "ne-resize", name: "ne" },
                { pos: [bx1, by2], cur: "sw-resize", name: "sw" },
                { pos: [bx2, by2], cur: "se-resize", name: "se" },
                { pos: [bx1 + w / 2, by1], cur: "n-resize", name: "n" },
                { pos: [bx1 + w / 2, by2], cur: "s-resize", name: "s" },
                { pos: [bx1, by1 + h / 2], cur: "w-resize", name: "w" },
                { pos: [bx2, by1 + h / 2], cur: "e-resize", name: "e" },
              ];

              const productColor = (() => {
                const seg = groupSegs[0] as any;
                const prod = products.find((p: any) => p.id === seg.productId);
                return prod ? prod.color.replace("0.4", "1") : "#8b5cf6";
              })();

              return (
                <Group listening={true}>
                  {/* Dashed border */}
                  <Rect
                    x={bx1}
                    y={by1}
                    width={w}
                    height={h}
                    stroke={productColor}
                    strokeWidth={1.5 / zoom}
                    dash={[6 / zoom, 4 / zoom]}
                    fill="transparent"
                    listening={false}
                  />
                  {/* Width label below */}
                  <Group x={bx1} y={by2 + dimOffset} listening={false}>
                    <Line
                      points={[0, 0, w, 0]}
                      stroke={productColor}
                      strokeWidth={0.8 / zoom}
                    />
                    <Line
                      points={[0, tickLen, 0, -tickLen]}
                      stroke={productColor}
                      strokeWidth={1 / zoom}
                    />
                    <Line
                      points={[w, tickLen, w, -tickLen]}
                      stroke={productColor}
                      strokeWidth={1 / zoom}
                    />
                    <Group
                      x={w / 2}
                      y={0}
                      scaleX={textScale2}
                      scaleY={textScale2}
                    >
                      <Rect
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        fill="#f5f3ff"
                        cornerRadius={3}
                      />
                      <Text
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        text={`${(Math.abs(w) / SCALE).toFixed(2)}m`}
                        fontSize={10}
                        fill="#5b21b6"
                        fontStyle="bold"
                        align="center"
                        verticalAlign="middle"
                      />
                    </Group>
                  </Group>
                  {/* Height label right */}
                  <Group x={bx2 + dimOffset} y={by1} listening={false}>
                    <Line
                      points={[0, 0, 0, h]}
                      stroke={productColor}
                      strokeWidth={0.8 / zoom}
                    />
                    <Line
                      points={[-tickLen, 0, tickLen, 0]}
                      stroke={productColor}
                      strokeWidth={1 / zoom}
                    />
                    <Line
                      points={[-tickLen, h, tickLen, h]}
                      stroke={productColor}
                      strokeWidth={1 / zoom}
                    />
                    <Group
                      x={0}
                      y={h / 2}
                      rotation={90}
                      scaleX={textScale2}
                      scaleY={textScale2}
                    >
                      <Rect
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        fill="#f5f3ff"
                        cornerRadius={3}
                      />
                      <Text
                        x={-24}
                        y={-9}
                        width={48}
                        height={18}
                        text={`${(Math.abs(h) / SCALE).toFixed(2)}m`}
                        fontSize={10}
                        fill="#5b21b6"
                        fontStyle="bold"
                        align="center"
                        verticalAlign="middle"
                      />
                    </Group>
                  </Group>
                  {/* Drag handles */}
                  {handles.map(({ pos, cur, name }) => (
                    <Rect
                      key={name}
                      x={pos[0] - HANDLE_R}
                      y={pos[1] - HANDLE_R}
                      width={HANDLE_R * 2}
                      height={HANDLE_R * 2}
                      fill="white"
                      stroke={productColor}
                      strokeWidth={1.5 / zoom}
                      draggable
                      onMouseEnter={(e: any) => {
                        e.target.getStage().container().style.cursor = cur;
                      }}
                      onMouseLeave={(e: any) => {
                        e.target.getStage().container().style.cursor =
                          "default";
                      }}
                      onDragMove={(e: any) => {
                        e.cancelBubble = true;
                        const px = e.target.x() + HANDLE_R;
                        const py = e.target.y() + HANDLE_R;
                        const cur_draft =
                          resizeListDraft &&
                          resizeListDraft.groupId === selectedListGroupId
                            ? resizeListDraft
                            : {
                                groupId: selectedListGroupId,
                                x1: bx1,
                                y1: by1,
                                x2: bx2,
                                y2: by2,
                              };
                        let nx1 = cur_draft.x1,
                          ny1 = cur_draft.y1;
                        let nx2 = cur_draft.x2,
                          ny2 = cur_draft.y2;
                        const MIN = 10;
                        if (name === "nw") {
                          nx1 = px;
                          ny1 = py;
                        } else if (name === "ne") {
                          nx2 = px;
                          ny1 = py;
                        } else if (name === "sw") {
                          nx1 = px;
                          ny2 = py;
                        } else if (name === "se") {
                          nx2 = px;
                          ny2 = py;
                        } else if (name === "n") {
                          ny1 = py;
                        } else if (name === "s") {
                          ny2 = py;
                        } else if (name === "w") {
                          nx1 = px;
                        } else if (name === "e") {
                          nx2 = px;
                        }
                        if (nx2 - nx1 < MIN) {
                          if (name.includes("w")) nx1 = nx2 - MIN;
                          else nx2 = nx1 + MIN;
                        }
                        if (ny2 - ny1 < MIN) {
                          if (name.includes("n")) ny1 = ny2 - MIN;
                          else ny2 = ny1 + MIN;
                        }
                        const nd = {
                          groupId: selectedListGroupId,
                          x1: nx1,
                          y1: ny1,
                          x2: nx2,
                          y2: ny2,
                        };
                        setResizeListDraft(nd);
                        useCanvasStore
                          .getState()
                          .resizeListGroup(
                            selectedListGroupId,
                            nx1,
                            ny1,
                            nx2,
                            ny2,
                            false,
                          );
                      }}
                      onDragEnd={(e: any) => {
                        e.cancelBubble = true;
                        e.target.x(pos[0] - HANDLE_R);
                        e.target.y(pos[1] - HANDLE_R);
                        if (
                          resizeListDraft &&
                          resizeListDraft.groupId === selectedListGroupId
                        ) {
                          useCanvasStore
                            .getState()
                            .resizeListGroup(
                              resizeListDraft.groupId,
                              resizeListDraft.x1,
                              resizeListDraft.y1,
                              resizeListDraft.x2,
                              resizeListDraft.y2,
                              true,
                            );
                        }
                        setResizeListDraft(null);
                      }}
                    />
                  ))}
                </Group>
              );
            })()}

          {/* Resize handles for single-line mouldings */}
          {interactionMode === "resize" &&
            !props.readOnly &&
            selectedListLineId &&
            (() => {
              const lineSeg = lists.find(
                (l: any) => l.id === selectedListLineId,
              );
              if (!lineSeg || lineSeg.groupId) return null;

              const draft =
                resizeLineDraft && resizeLineDraft.id === selectedListLineId
                  ? resizeLineDraft
                  : lineSeg;
              const { x1, y1, x2, y2 } = draft;

              const HANDLE_R = 5 / zoom;
              const lengthPx = Math.hypot(x2 - x1, y2 - y1);
              const lengthM = (lengthPx / SCALE).toFixed(2);
              const textScale2 = 1 / Math.pow(zoom, 0.7);

              const prod = products.find(
                (p: any) => p.id === lineSeg.productId,
              );
              const color = prod ? prod.color.replace("0.4", "1") : "#8b5cf6";

              // Dimension label position (middle of the line)
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              const angle = Math.atan2(y2 - y1, x2 - x1);

              // Offset the label slightly so it doesn't overlap the line
              const offsetDist = 15 / zoom;
              const offsetX = Math.cos(angle - Math.PI / 2) * offsetDist;
              const offsetY = Math.sin(angle - Math.PI / 2) * offsetDist;

              return (
                <Group listening={true}>
                  {/* Live length label */}
                  <Group
                    x={midX + offsetX}
                    y={midY + offsetY}
                    rotation={angle * (180 / Math.PI)}
                    scaleX={textScale2}
                    scaleY={textScale2}
                  >
                    <Rect
                      x={-24}
                      y={-9}
                      width={48}
                      height={18}
                      fill="#f5f3ff"
                      cornerRadius={3}
                    />
                    <Text
                      x={-24}
                      y={-9}
                      width={48}
                      height={18}
                      text={`${lengthM}m`}
                      fontSize={10}
                      fill="#5b21b6"
                      fontStyle="bold"
                      align="center"
                      verticalAlign="middle"
                    />
                  </Group>

                  {/* Drag handle 1 (Start) */}
                  <Circle
                    x={x1}
                    y={y1}
                    radius={HANDLE_R * 1.5}
                    fill="white"
                    stroke={color}
                    strokeWidth={1.5 / zoom}
                    draggable
                    onMouseEnter={(e: any) => {
                      e.target.getStage().container().style.cursor =
                        "crosshair";
                    }}
                    onMouseLeave={(e: any) => {
                      e.target.getStage().container().style.cursor = "default";
                    }}
                    onDragMove={(e: any) => {
                      e.cancelBubble = true;
                      const px = e.target.x();
                      const py = e.target.y();
                      setResizeLineDraft({
                        id: lineSeg.id,
                        x1: px,
                        y1: py,
                        x2,
                        y2,
                      });
                      useCanvasStore
                        .getState()
                        .resizeListLine(lineSeg.id, px, py, x2, y2, false);
                    }}
                    onDragEnd={(e: any) => {
                      e.cancelBubble = true;
                      if (
                        resizeLineDraft &&
                        resizeLineDraft.id === lineSeg.id
                      ) {
                        useCanvasStore
                          .getState()
                          .resizeListLine(
                            resizeLineDraft.id,
                            resizeLineDraft.x1,
                            resizeLineDraft.y1,
                            resizeLineDraft.x2,
                            resizeLineDraft.y2,
                            true,
                          );
                      }
                      setResizeLineDraft(null);
                    }}
                  />

                  {/* Drag handle 2 (End) */}
                  <Circle
                    x={x2}
                    y={y2}
                    radius={HANDLE_R * 1.5}
                    fill="white"
                    stroke={color}
                    strokeWidth={1.5 / zoom}
                    draggable
                    onMouseEnter={(e: any) => {
                      e.target.getStage().container().style.cursor =
                        "crosshair";
                    }}
                    onMouseLeave={(e: any) => {
                      e.target.getStage().container().style.cursor = "default";
                    }}
                    onDragMove={(e: any) => {
                      e.cancelBubble = true;
                      const px = e.target.x();
                      const py = e.target.y();
                      setResizeLineDraft({
                        id: lineSeg.id,
                        x1,
                        y1,
                        x2: px,
                        y2: py,
                      });
                      useCanvasStore
                        .getState()
                        .resizeListLine(lineSeg.id, x1, y1, px, py, false);
                    }}
                    onDragEnd={(e: any) => {
                      e.cancelBubble = true;
                      if (
                        resizeLineDraft &&
                        resizeLineDraft.id === lineSeg.id
                      ) {
                        useCanvasStore
                          .getState()
                          .resizeListLine(
                            resizeLineDraft.id,
                            resizeLineDraft.x1,
                            resizeLineDraft.y1,
                            resizeLineDraft.x2,
                            resizeLineDraft.y2,
                            true,
                          );
                      }
                      setResizeLineDraft(null);
                    }}
                  />
                </Group>
              );
            })()}
        </Layer>
        {(() => {
          const fpWalls = props.fpWalls;
          const fpFurniture = props.fpFurniture;
          if (
            !fpWalls ||
            fpWalls.length === 0 ||
            !fpFurniture ||
            fpFurniture.length === 0 ||
            !activeWall ||
            activeWall.type !== "wall" ||
            !points ||
            points.length < 3
          ) {
            return null;
          }
          const fpWall = fpWalls.find((fp) => fp.name === activeWall.name);
          if (!fpWall) return null;
          const len = Math.hypot(fpWall.x2 - fpWall.x1, fpWall.y2 - fpWall.y1);
          if (len < 0.01) return null;
          const ux = (fpWall.x2 - fpWall.x1) / len;
          const uz = (fpWall.y2 - fpWall.y1) / len;
          const nx = -uz;
          const nz = ux;
          const originX = Math.min(...points.map((p) => p.x));
          const floorY = Math.max(...points.map((p) => p.y));

          const projected = fpFurniture
            .map((item) => {
              const along =
                (item.x - fpWall.x1) * ux + (item.y - fpWall.y1) * uz;
              const perp =
                (item.x - fpWall.x1) * nx + (item.y - fpWall.y1) * nz;
              const yaw = (-item.rotationDeg * Math.PI) / 180;
              const widthAlongWall =
                Math.abs(Math.cos(yaw) * ux - Math.sin(yaw) * uz) *
                  item.widthMeters +
                Math.abs(Math.sin(yaw) * ux + Math.cos(yaw) * uz) *
                  item.lengthMeters;
              const belongsToWall =
                item.wallId === fpWall.id ||
                (!item.wallId &&
                  along >= -widthAlongWall / 2 &&
                  along <= len + widthAlongWall / 2 &&
                  Math.abs(perp) <= 1.5);
              if (!belongsToWall) return null;
              return { item, along, perp, widthAlongWall };
            })
            .filter(Boolean) as {
            item: NonNullable<WallEditorProps["fpFurniture"]>[number];
            along: number;
            perp: number;
            widthAlongWall: number;
          }[];

          if (projected.length === 0) return null;

          return (
            <Layer>
              {projected.map(({ item, along, perp, widthAlongWall }) => {
                const wPx = Math.max(12, widthAlongWall * SCALE);
                const hPx = Math.max(12, item.heightMeters * SCALE);
                const elevPx = (item.elevationMeters ?? 0) * SCALE;
                const xPx = originX + along * SCALE - wPx / 2;
                const yPx = floorY - elevPx - hPx;
                // ceiling height directly above this item
                const centerX = xPx + wPx / 2;
                const hits = points.flatMap((p, i) => {
                  const q = points[(i + 1) % points.length];
                  if (
                    p.x === q.x ||
                    centerX < Math.min(p.x, q.x) ||
                    centerX > Math.max(p.x, q.x)
                  )
                    return [];
                  return [p.y + ((q.y - p.y) * (centerX - p.x)) / (q.x - p.x)];
                });
                const ceilingY = hits.length
                  ? Math.min(...hits)
                  : Math.min(...points.map((p) => p.y));
                const canDrag = !props.readOnly && !!props.onUpdateFpFurniture;

                return (
                  <Group
                    key={`fp-elev-${item.id}`}
                    x={xPx}
                    y={yPx}
                    draggable={canDrag}
                    onMouseEnter={(e: any) => {
                      if (!canDrag) return;
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = "move";
                    }}
                    onMouseLeave={(e: any) => {
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = "default";
                    }}
                    onDragEnd={(e: any) => {
                      if (!props.onUpdateFpFurniture) return;
                      const newX = e.target.x();
                      const newY = e.target.y();
                      const halfW = widthAlongWall / 2;
                      const rawAlong = (newX + wPx / 2 - originX) / SCALE;
                      const clampedAlong =
                        len > widthAlongWall
                          ? Math.min(len - halfW, Math.max(halfW, rawAlong))
                          : len / 2;
                      const newElev = Math.max(
                        0,
                        (floorY - (newY + hPx)) / SCALE,
                      );
                      const worldX = fpWall.x1 + ux * clampedAlong + nx * perp;
                      const worldY = fpWall.y1 + uz * clampedAlong + nz * perp;
                      props.onUpdateFpFurniture(item.id, {
                        x: Number(worldX.toFixed(3)),
                        y: Number(worldY.toFixed(3)),
                        elevationMeters: Number(newElev.toFixed(3)),
                        wallId: fpWall.id,
                      });
                    }}
                  >
                    <FurnitureElevationShape
                      ceilingDistance={yPx - ceilingY}
                      name={item.name}
                      category={item.category}
                      width={wPx}
                      height={hPx}
                      dimLabel={`${widthAlongWall.toFixed(2)}×${item.heightMeters.toFixed(2)}m`}
                      modelUrl={item.modelUrl}
                      elevationUrl={item.elevation_url}
                      widthMeters={item.widthMeters}
                      lengthMeters={item.lengthMeters}
                      heightMeters={item.heightMeters}
                      relYawRad={
                        (-item.rotationDeg * Math.PI) / 180 + Math.atan2(uz, ux)
                      }
                    />
                  </Group>
                );
              })}
            </Layer>
          );
        })()}
      </Stage>

      {editingIndex !== null &&
        points.length > editingIndex &&
        (() => {
          // Calculating input position in screen coordinates
          const p1 = points[editingIndex];
          const p2 = points[(editingIndex + 1) % points.length];
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;

          // Convert to screen coords
          const screenX = midX * zoom + offset.x;
          const screenY = midY * zoom + offset.y;

          if (isMobile) {
            // Mobile: centered modal-style input overlay
            return (
              <>
                {/* Backdrop – tap outside to dismiss */}
                <div
                  onClick={() => setEditingIndex(null)}
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "rgba(0,0,0,0.25)",
                    zIndex: 20,
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    transform: "translate(-50%, -50%)",
                    background: "white",
                    borderRadius: 16,
                    boxShadow: "0 8px 32px rgba(0,0,0,0.25)",
                    padding: "20px 24px",
                    zIndex: 21,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 12,
                    minWidth: 220,
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      fontSize: 13,
                      color: "#64748b",
                      fontWeight: 600,
                    }}
                  >
                    Ubah Panjang Sisi
                  </p>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <input
                      ref={inputRef}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={handleKeyDown}
                      style={{
                        width: 110,
                        fontSize: 22,
                        fontWeight: 700,
                        textAlign: "center",
                        border: "2px solid #3b82f6",
                        borderRadius: 10,
                        padding: "8px 10px",
                        outline: "none",
                        color: "#1e293b",
                      }}
                    />
                    <span
                      style={{
                        fontSize: 18,
                        color: "#64748b",
                        fontWeight: 600,
                      }}
                    >
                      m
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 10, width: "100%" }}>
                    <button
                      onClick={() => setEditingIndex(null)}
                      style={{
                        flex: 1,
                        padding: "10px 0",
                        borderRadius: 10,
                        border: "1.5px solid #cbd5e1",
                        background: "white",
                        color: "#64748b",
                        fontSize: 15,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Batal
                    </button>
                    <button
                      onClick={handleInputCommit}
                      style={{
                        flex: 1,
                        padding: "10px 0",
                        borderRadius: 10,
                        border: "none",
                        background: "#3b82f6",
                        color: "white",
                        fontSize: 15,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      ✓ OK
                    </button>
                  </div>
                </div>
              </>
            );
          }

          // Desktop: inline floating input
          return (
            <input
              ref={inputRef}
              type="number"
              step="0.01"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onBlur={handleInputCommit}
              onKeyDown={handleKeyDown}
              style={{
                position: "absolute",
                left: screenX - 30,
                top: screenY - 10,
                width: 60,
                zIndex: 10,
              }}
            />
          );
        })()}
    </div>
  );
});

export default WallEditor;
