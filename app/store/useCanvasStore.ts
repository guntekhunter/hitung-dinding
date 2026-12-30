import { create } from "zustand";
import { polygonPerimeter, polygonArea, Point, Rect, isRectInPolygon } from "../function/geometry";

export const SCALE = 100; // 100px = 1m (Increased for better dragging)
export const PANEL_WIDTH_METERS = 0.2; // 20cm

export type Product = {
    id: string;
    name: string;
    category: string;
    unit: string;
    price: number;
    unitLength: number | null; // unit_length in db
    height: number | null;
    width: number | null;
    color: string;
    countType: 'area' | 'length' | 'meter'; // count_type in db
};

export type DesignArea = {
    id: string;
    productId: string;
    x: number;
    y: number;
    width: number;
    height: number;
    createdAt?: number;
    customColor?: string;
    patternOffsetX?: number;
    patternOffsetY?: number;
};

export type Opening = {
    id: string;
    type: 'window' | 'door' | 'tv';
    x: number;
    y: number;
    width: number;
    height: number;
    createdAt?: number;
};

export type ListElement = {
    id: string;
    type: 'list';
    productId: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    createdAt?: number;
    groupId?: string; // for rectangle moulding groups
    customColor?: string;
};

export interface TrapConfig {
    width: number;
    dropHeight: number;
    gap: number;
    panelLength?: number;
    isUpCeiling?: boolean;
}

export type Wall = {
    id: string;
    name: string;
    points: Point[];
    isClosed: boolean;
    designAreas: DesignArea[];
    openings: Opening[];
    lists: ListElement[];
    isWallLocked: boolean;
    type?: 'wall' | 'ceiling' | 'floor';
    ceilingPanelWidth?: number;
    ceilingPanelLength?: number;
    ceilingPanelDirection?: 'horizontal' | 'vertical';
    ceilingTraps?: TrapConfig[];
    ceilingColors?: string[];
    trapLineColor?: string;
};

type HistoryEntry = {
    walls: Wall[];
};

type CanvasState = {
    // Current editing state
    walls: Wall[];
    activeWallId: string | null;
    floorPlan: {
        walls: any[];
        openings: any[];
        furniture: any[];
        defaultHeight: number;
    };
    setFloorPlan: (
        updater:
            | { walls: any[]; openings: any[]; furniture: any[]; defaultHeight: number }
            | ((prev: { walls: any[]; openings: any[]; furniture: any[]; defaultHeight: number }) => {
                  walls: any[];
                  openings: any[];
                  furniture: any[];
                  defaultHeight: number;
              })
    ) => void;

    // Products from database
    products: Product[];
    isLoadingProducts: boolean;
    fetchProducts: () => Promise<void>;
    setProductColor: (productId: string, color: string) => void;

    // Interaction mode
    interactionMode: 'draw' | 'place' | 'delete' | 'window' | 'door' | 'tv' | 'list' | 'pan' | 'resize';

    // Product state
    selectedProductId: string;
    currentDrawingArea: DesignArea | Opening | null;
    currentDrawingList: ListElement | null;
    
    // Specifically selected DesignArea/Wall (for mockup per-wall custom colors)
    selectedDesignAreaId: string | null;
    setSelectedDesignAreaId: (id: string | null) => void;
    setDesignAreaColor: (areaId: string, color: string) => void;

    // The wall currently being painted in the mockup
    selectedWallId: string | null;
    setSelectedWallId: (id: string | null) => void;
    // Apply a color/texture to ALL design areas of productId inside one wall
    setWallProductColor: (wallId: string, productId: string, color: string) => void;

    // Customer Info
    customerInfo: {
        name: string;
        phone: string;
        address: string;
        surveyorName: string;
    };
    setCustomerInfo: (info: { name: string, phone: string, address: string, surveyorName: string }) => void;

    // History
    past: HistoryEntry[];
    future: HistoryEntry[];

    // Actions
    addWall: (type?: 'wall' | 'ceiling' | 'floor') => void;
    duplicateWall: (id: string) => void;
    removeWall: (id: string) => void;
    editWallShape: () => void;
    generateWallsFromFloorPlan: (
        planWalls: {
            name: string;
            lengthMeters: number;
            heightMeters: number;
            openings: {
                type: 'door' | 'window' | 'opening';
                offsetMeters: number;
                widthMeters: number;
                heightMeters: number;
                sillHeightMeters?: number;
            }[];
        }[],
        mode?: 'replace' | 'append',
        footprintMeters?: { x: number; y: number }[]
    ) => void;
    setActiveWall: (id: string) => void;
    updateWallName: (id: string, name: string) => void;
    setCeilingPanelLength: (id: string, length: number) => void;
    setCeilingPanelWidth: (id: string, width: number) => void;
    setCeilingTraps: (id: string, traps: TrapConfig[]) => void;
    setCeilingPanelDirection: (id: string, direction: 'horizontal' | 'vertical') => void;
    setCeilingColor: (id: string, index: number, color: string) => void;
    
    // Set custom color for trap lines
    setTrapLineColor: (wallId: string, color: string) => void;

    // Wall specific actions
    addPoint: (x: number, y: number) => void;
    updatePoint: (index: number, x: number, y: number) => void;
    updateEdgeLength: (index: number, lengthMeters: number) => void;
    reset: () => void;

    // Product actions
    setSelectedProduct: (id: string) => void;
    setInteractionMode: (mode: 'draw' | 'place' | 'delete' | 'window' | 'door' | 'tv' | 'list' | 'pan' | 'resize') => void;

    // Area Actions
    startDesignArea: (x: number, y: number) => void;
    updateDesignArea: (x: number, y: number) => void;
    finishDesignArea: () => void;
    moveDesignArea: (id: string, x: number, y: number) => void;
    resizeDesignArea: (id: string, x: number, y: number, width: number, height: number, saveHistory?: boolean) => void;
    removeDesignArea: (id: string) => void;
    clearDesignAreas: () => void;

    // Opening Actions
    startOpening: (x: number, y: number, type: 'window' | 'door' | 'tv') => void;
    updateOpening: (x: number, y: number) => void;
    finishOpening: () => void;
    moveOpening: (id: string, x: number, y: number) => void;
    resizeOpening: (id: string, x: number, y: number, width: number, height: number, saveHistory?: boolean) => void;
    removeOpening: (id: string) => void;
    reorderElement: (id: string, direction: 'front' | 'back') => void;

    // List Actions
    startList: (x: number, y: number) => void;
    updateList: (x: number, y: number) => void;
    finishList: () => void;
    removeList: (id: string) => void;
    resizeListLine: (id: string, x1: number, y1: number, x2: number, y2: number, saveHistory?: boolean) => void;

    // History Actions
    undo: () => void;
    redo: () => void;

    // Helper to calculate
    getDimensions: (wallId?: string) => { area: number; perimeter: number };

    // Zoom and Pan
    zoom: number;
    offset: { x: number; y: number };
    setZoom: (zoom: number) => void;
    setOffset: (x: number, y: number) => void;

    // Snapping feature
    isSnapEnabled: boolean;
    setIsSnapEnabled: (val: boolean) => void;

    // Export State
    isExporting: boolean;
    setIsExporting: (isExporting: boolean) => void;

    // Coloring Preview (temporarily render in coloring mode for RAB capture)
    isColoringPreview: boolean;
    setIsColoringPreview: (val: boolean) => void;

    // Wall Lock state
    toggleWallLock: () => void;

    // Waste Percentage
    wastePercentage: number;
    setWastePercentage: (waste: number) => void;

    // Gap for Moulding
    mouldingGap: number; // in meters
    setMouldingGap: (gap: number) => void;

    // Material Prices
    materialPrices: Record<string, number>;
    setMaterialPrice: (productId: string, price: number) => void;

    // Moulding Drawing Mode
    listDrawingType: 'line' | 'rectangle';
    resizeListGroup: (groupId: string, x1: number, y1: number, x2: number, y2: number, saveHistory?: boolean) => void;
    setListDrawingType: (type: 'line' | 'rectangle') => void;

    // Database ID
    projectId: string | null;
    setProjectId: (id: string | null) => void;
    loadProject: (id: string, data: any) => void;

    // Manual Materials
    manualMaterials: Array<{ id: string, name: string, quantity: number, price: number }>;
    setManualMaterials: (materials: Array<{ id: string, name: string, quantity: number, price: number }>) => void;

    // Internal
    _saveHistory: () => void;
};

const initialWall: Wall = {
    id: 'wall-1',
    name: 'Wall 1',
    points: [],
    isClosed: false,
    designAreas: [],
    openings: [],
    lists: [],
    isWallLocked: false,
    type: 'wall',
};

export const useCanvasStore = create<CanvasState>((set, get) => ({
    walls: [initialWall],
    activeWallId: 'wall-1',
    products: [],
    isLoadingProducts: false,
    interactionMode: 'draw',
    selectedProductId: '',
    currentDrawingArea: null,
    currentDrawingList: null,
    selectedDesignAreaId: null,
    selectedWallId: null,
    customerInfo: {
        name: '',
        phone: '',
        address: '',
        surveyorName: '',
    },
    past: [],
    future: [],

    manualMaterials: [],
    setManualMaterials: (materials) => set({ manualMaterials: materials }),

    // Zoom and Pan
    zoom: 1,
    offset: { x: 0, y: 0 },
    setZoom: (zoom: number) => set({ zoom }),
    setOffset: (x: number, y: number) => set({ offset: { x, y } }),

    isSnapEnabled: true,
    setIsSnapEnabled: (val: boolean) => set({ isSnapEnabled: val }),

    isExporting: false,
    setIsExporting: (isExporting: boolean) => set({ isExporting }),

    isColoringPreview: false,
    setIsColoringPreview: (val: boolean) => set({ isColoringPreview: val }),

    wastePercentage: 0,
    setWastePercentage: (waste: number) => set({ wastePercentage: waste }),

    mouldingGap: 0.1, // Default 10cm
    setMouldingGap: (gap: number) => set({ mouldingGap: gap }),

    fetchProducts: async () => {
        set({ isLoadingProducts: true });
        try {
            const res = await fetch("/api/materials");
            const data = await res.json();
            if (Array.isArray(data)) {
                // Map database fields to Product type
                const mappedProducts: Product[] = data.map((item: any) => ({
                    id: item.id,
                    name: item.name,
                    category: item.category,
                    unit: item.unit,
                    price: item.price || 0,
                    unitLength: item.unit_length,
                    height: item.height,
                    width: item.width,
                    color: item.color,
                    countType: item.count_type as 'area' | 'length' | 'meter'
                }));
                
                const state = get();
                const currentPrices = { ...state.materialPrices };

                mappedProducts.forEach(p => {
                    if (state.projectId) {
                        // For loaded projects, preserve existing prices in the store, 
                        // fallback to DB price if not in store
                        if (currentPrices[p.id] === undefined) {
                            currentPrices[p.id] = p.price;
                        }
                    } else {
                        // For new projects, use the DB price
                        currentPrices[p.id] = p.price;
                    }
                });

                set({ 
                    products: mappedProducts,
                    materialPrices: currentPrices
                });
            }
        } catch (error) {
            console.error("Failed to fetch products:", error);
        } finally {
            set({ isLoadingProducts: false });
        }
    },

    setProductColor: (productId, color) => set((state) => ({
        products: state.products.map(p => p.id === productId ? { ...p, color } : p)
    })),

    setSelectedDesignAreaId: (id) => set({ selectedDesignAreaId: id }),

    setDesignAreaColor: (areaId, color) => {
        get()._saveHistory();
        set((state) => ({
            walls: state.walls.map(wall => ({
                ...wall,
                designAreas: wall.designAreas.map(area =>
                    area.id === areaId ? { ...area, customColor: color } : area
                )
            }))
        }));
    },

    setSelectedWallId: (id) => set({ selectedWallId: id }),

    // Update customColor on every design area of the given product inside one specific wall
    setWallProductColor: (wallId, productId, color) => {
        get()._saveHistory();
        set((state) => ({
            walls: state.walls.map(wall => {
                if (wall.id !== wallId) return wall;
                return {
                    ...wall,
                    designAreas: wall.designAreas.map(area =>
                        area.productId === productId ? { ...area, customColor: color } : area
                    ),
                    lists: wall.lists.map(list =>
                        list.productId === productId ? { ...list, customColor: color } : list
                    ),
                };
            })
        }));
    },

    materialPrices: {},

    setMaterialPrice: (productId, price) => set((state) => ({
        materialPrices: { ...state.materialPrices, [productId]: price }
    })),

    listDrawingType: 'line',
    setListDrawingType: (type) => set({ listDrawingType: type }),

    projectId: null,
    setProjectId: (id) => set({ projectId: id }),

    floorPlan: {
        walls: [],
        openings: [],
        furniture: [],
        defaultHeight: 3,
    },
    setFloorPlan: (updater) =>
        set((state) => ({
            floorPlan: typeof updater === "function" ? updater(state.floorPlan) : updater,
        })),

    setCustomerInfo: (info) => set({ customerInfo: info }),

    addWall: (type = 'wall') => {
        const { walls } = get();
        const prefix = type === 'ceiling' ? 'Plafon' : type === 'floor' ? 'Lantai' : 'Wall';
        const id = `${type}-${Date.now()}`;
        const newWall: Wall = {
            id,
            name: `${prefix} ${walls.length + 1}`,
            points: [],
            isClosed: false,
            designAreas: [],
            openings: [],
            lists: [],
            isWallLocked: false,
            type: type,
            ceilingPanelLength: type === 'ceiling' ? 4 : undefined,
            ceilingPanelWidth: type === 'ceiling' ? 20 : undefined,
            ceilingPanelDirection: type === 'ceiling' ? 'vertical' : undefined,
            ceilingTraps: type === 'ceiling' ? [] : undefined,
        };
        get()._saveHistory();
        set({
            walls: [...walls, newWall],
            activeWallId: id,
            interactionMode: 'draw'
        });
    },

    duplicateWall: (id) => {
        const { walls } = get();
        const source = walls.find(w => w.id === id);
        if (!source) return;
        const newId = `wall-${Date.now()}`;
        const newWall: Wall = {
            ...JSON.parse(JSON.stringify(source)),
            id: newId,
            name: `${source.name} (copy)`,
            isWallLocked: false,
            designAreas: source.designAreas.map(a => ({ ...a, id: Math.random().toString(36).substr(2, 9) })),
            openings: source.openings.map(o => ({ ...o, id: Math.random().toString(36).substr(2, 9) })),
            lists: source.lists.map(l => ({ ...l, id: Math.random().toString(36).substr(2, 9) })),
        };
        const insertIndex = walls.findIndex(w => w.id === id) + 1;
        const newWalls = [
            ...walls.slice(0, insertIndex),
            newWall,
            ...walls.slice(insertIndex)
        ];
        get()._saveHistory();
        set({ walls: newWalls, activeWallId: newId });
    },

    editWallShape: () => {
        const { walls, activeWallId } = get();
        if (!activeWallId) return;
        get()._saveHistory();
        set({
            walls: walls.map((w) =>
                w.id === activeWallId
                    ? { ...w, isClosed: false, isWallLocked: false }
                    : w
            ),
            interactionMode: 'draw',
        });
    },

    generateWallsFromFloorPlan: (planWalls, mode = 'replace', footprintMeters) => {
        if (!planWalls || planWalls.length === 0) return;
        const { walls } = get();
        const originX = 100;
        const originY = 100;
        const baseTime = Date.now();

        const generatedWalls: Wall[] = planWalls.map((pw, idx) => {
            const lengthPx = Math.max(20, Math.round(pw.lengthMeters * SCALE));
            const heightPx = Math.max(20, Math.round(pw.heightMeters * SCALE));
            const wallId = `wall-fp-${baseTime}-${idx}`;

            const openings: Opening[] = (pw.openings || []).map((op, opIdx) => {
                const wPx = Math.max(10, Math.round(op.widthMeters * SCALE));
                const hPx = Math.max(10, Math.round(op.heightMeters * SCALE));
                const xPx = originX + Math.round(op.offsetMeters * SCALE);
                const sillMeters = op.type === 'window' ? (op.sillHeightMeters ?? 0.9) : 0;
                const yPx = originY + Math.max(0, Math.round((pw.heightMeters - sillMeters - op.heightMeters) * SCALE));

                return {
                    id: `op-fp-${baseTime}-${idx}-${opIdx}`,
                    type: op.type === 'window' ? 'window' : 'door',
                    x: xPx,
                    y: yPx,
                    width: wPx,
                    height: hPx,
                    createdAt: baseTime + opIdx,
                };
            });

            return {
                id: wallId,
                name: pw.name || `Wall ${idx + 1}`,
                points: [
                    { x: originX, y: originY },
                    { x: originX + lengthPx, y: originY },
                    { x: originX + lengthPx, y: originY + heightPx },
                    { x: originX, y: originY + heightPx },
                ],
                isClosed: true,
                designAreas: [],
                openings,
                lists: [],
                isWallLocked: false,
                type: 'wall',
            };
        });

        const extraItems: Wall[] = [];
        if (footprintMeters && footprintMeters.length >= 3) {
            const minX = Math.min(...footprintMeters.map(p => p.x));
            const minY = Math.min(...footprintMeters.map(p => p.y));
            const fpPoints = footprintMeters.map(p => ({
                x: originX + Math.round((p.x - minX) * SCALE),
                y: originY + Math.round((p.y - minY) * SCALE),
            }));
            extraItems.push(
                {
                    id: `ceiling-fp-${baseTime}`,
                    name: 'Plafon Ruangan',
                    points: fpPoints,
                    isClosed: true,
                    designAreas: [],
                    openings: [],
                    lists: [],
                    isWallLocked: false,
                    type: 'ceiling',
                    ceilingPanelLength: 4,
                    ceilingPanelWidth: 20,
                    ceilingPanelDirection: 'vertical',
                    ceilingTraps: [],
                },
                {
                    id: `floor-fp-${baseTime}`,
                    name: 'Lantai Ruangan',
                    points: fpPoints,
                    isClosed: true,
                    designAreas: [],
                    openings: [],
                    lists: [],
                    isWallLocked: false,
                    type: 'floor',
                }
            );
        }

        const allGenerated = [...generatedWalls, ...extraItems];
        get()._saveHistory();
        const nextWalls = mode === 'append' ? [...walls, ...allGenerated] : allGenerated;
        set({
            walls: nextWalls,
            activeWallId: generatedWalls[0]?.id || nextWalls[0]?.id || null,
            interactionMode: 'place',
        });
    },

    removeWall: (id) => {
        const { walls, activeWallId } = get();
        if (walls.length <= 1) return; // Keep at least one wall
        get()._saveHistory();
        const newWalls = walls.filter(w => w.id !== id);
        let newActiveId = activeWallId;
        if (activeWallId === id) {
            newActiveId = newWalls[0].id;
        }
        set({ walls: newWalls, activeWallId: newActiveId });
    },

    setActiveWall: (id) => set({ activeWallId: id }),

    updateWallName: (id, name) => {
        set((state) => ({
            walls: state.walls.map(w => w.id === id ? { ...w, name } : w)
        }));
    },

    setCeilingPanelLength: (id, length) =>
        set((state) => ({
            walls: state.walls.map((w) => (w.id === id ? { ...w, ceilingPanelLength: length } : w)),
        })),
    setCeilingPanelWidth: (id, width) =>
        set((state) => ({
            walls: state.walls.map((w) => (w.id === id ? { ...w, ceilingPanelWidth: width } : w)),
        })),
    setCeilingTraps: (id, traps) =>
        set((state) => ({
            walls: state.walls.map((w) => (w.id === id ? { ...w, ceilingTraps: traps } : w)),
        })),
    setCeilingPanelDirection: (id, direction) => {
        get()._saveHistory();
        set((state) => ({
            walls: state.walls.map(w => w.id === id ? { ...w, ceilingPanelDirection: direction } : w)
        }));
    },
    setCeilingColor: (id, index, color) => {
        get()._saveHistory();
        set((state) => ({
            walls: state.walls.map(w => {
                if (w.id === id) {
                    const newColors = [...(w.ceilingColors || [])];
                    newColors[index] = color;
                    return { ...w, ceilingColors: newColors };
                }
                return w;
            })
        }));
    },

    setTrapLineColor: (wallId, color) => {
        set((state) => ({
            walls: state.walls.map(w => w.id === wallId ? { ...w, trapLineColor: color } : w)
        }));
    },

    toggleWallLock: () => {
        const { activeWallId } = get();
        set((state) => ({
            walls: state.walls.map(w =>
                w.id === activeWallId ? { ...w, isWallLocked: !w.isWallLocked } : w
            )
        }));
    },

    // Internal helper to save state for undo/redo
    _saveHistory: () => {
        const { walls, past } = get();
        set({
            past: [...past, { walls: JSON.parse(JSON.stringify(walls)) }],
            future: [],
        });
    },

    addPoint: (x, y) => {
        const { walls, activeWallId } = get();
        const activeWall = walls.find(w => w.id === activeWallId);
        if (!activeWall || activeWall.isClosed) return;

        // Prevent double taps or identical points
        if (activeWall.points.length > 0) {
            const lastPoint = activeWall.points[activeWall.points.length - 1];
            const distToLast = Math.hypot(lastPoint.x - x, lastPoint.y - y);
            const now = Date.now();
            const lastAddedTime = (get() as any)._lastPointAddedAt || 0;
            
            // Reject if extremely close OR if it was added less than 300ms ago (Konva double-fire)
            if (distToLast < 5 || (now - lastAddedTime < 300)) {
                return;
            }
        }
        
        // Save the time we added this point
        (get() as any)._lastPointAddedAt = Date.now();

        // Check if closing
        if (activeWall.points.length >= 3) {
            const first = activeWall.points[0];
            const dist = Math.hypot(first.x - x, first.y - y);
            if (dist < (30 / get().zoom)) { // Snap to close
                get()._saveHistory();
                set({
                    walls: walls.map(w =>
                        w.id === activeWallId ? { ...w, isClosed: true } : w
                    ),
                    interactionMode: 'pan'
                });
                return;
            }
        }
        get()._saveHistory();
        set({
            walls: walls.map(w =>
                w.id === activeWallId ? { ...w, points: [...w.points, { x, y }] } : w
            )
        });
    },

    updatePoint: (index, x, y) => {
        const { activeWallId } = get();
        set((state) => ({
            walls: state.walls.map(w =>
                w.id === activeWallId
                    ? { ...w, points: w.points.map((p, i) => i === index ? { x, y } : p) }
                    : w
            )
        }));
    },

    updateEdgeLength: (index, lengthMeters) => {
        const { activeWallId, walls } = get();
        const activeWall = walls.find(w => w.id === activeWallId);
        if (!activeWall) return;

        get()._saveHistory();
        set((state) => {
            const updatedWalls = state.walls.map(w => {
                if (w.id !== activeWallId) return w;

                const points = [...w.points];
                if (index >= points.length) return w;

                const p1 = points[index];
                const p2Index = (index + 1) % points.length;
                const p2 = points[p2Index];

                const currentLengthPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
                const targetLengthPx = lengthMeters * SCALE;

                if (currentLengthPx === 0) return w;

                const ratio = targetLengthPx / currentLengthPx;
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;

                const newX = p1.x + dx * ratio;
                const newY = p1.y + dy * ratio;

                const deltaX = newX - p2.x;
                const deltaY = newY - p2.y;

                points[p2Index] = { x: newX, y: newY };

                if (index < points.length - 1) {
                    for (let i = index + 2; i < points.length; i++) {
                        points[i] = {
                            x: points[i].x + deltaX,
                            y: points[i].y + deltaY
                        };
                    }
                }
                return { ...w, points };
            });
            return { walls: updatedWalls };
        });
    },

    reset: () => {
        get()._saveHistory();
        
        // Reset material prices to defaults securely from current products
        const currentProducts = get().products;
        const defaultPrices: Record<string, number> = {};
        currentProducts.forEach(p => {
            defaultPrices[p.id] = p.price;
        });

        set({
            walls: [initialWall],
            activeWallId: initialWall.id,
            interactionMode: 'draw',
            currentDrawingArea: null,
            currentDrawingList: null,
            projectId: null,
            customerInfo: { name: "", phone: "", address: "", surveyorName: "" },
            materialPrices: defaultPrices, // Reset to default db prices
            manualMaterials: []
        });
    },

    loadProject: (id: string, data: any) => {
        get()._saveHistory();
        const loadedWalls = data?.canvas?.walls || [initialWall];
        
        // Recover custom modified material prices from previously saved RAB
        const currentPrices = { ...get().materialPrices };
        if (data?.materialPrices) {
            // New format: explicit materialPrices
            Object.assign(currentPrices, data.materialPrices);
        } else if (data?.rab?.materials && Array.isArray(data.rab.materials)) {
            // Backward compatibility
            data.rab.materials.forEach((m: any) => {
                if (m.id && m.unitPrice) {
                    currentPrices[m.id] = m.unitPrice;
                }
            });
        }

        const loadedManualMaterials: Array<{ id: string, name: string, quantity: number, price: number }> = [];
        if (data?.rab?.materials && Array.isArray(data.rab.materials)) {
            data.rab.materials.forEach((m: any) => {
                if (m.id && m.id.startsWith("manual-")) {
                    loadedManualMaterials.push({
                        id: m.id,
                        name: m.name || "",
                        quantity: m.quantity || 1,
                        price: m.unitPrice || 0
                    });
                }
            });
        }

        // Apply custom material colors to products if available
        if (data?.materialColors) {
            set((state) => ({
                products: state.products.map(p => 
                    data.materialColors[p.id] ? { ...p, color: data.materialColors[p.id] } : p
                )
            }));
        }

        set({
            projectId: id,
            floorPlan: data?.floorPlan
                ? {
                      walls: data.floorPlan.walls || [],
                      openings: data.floorPlan.openings || [],
                      furniture: data.floorPlan.furniture || [],
                      defaultHeight: data.floorPlan.defaultHeight || 3,
                  }
                : { walls: [], openings: [], furniture: [], defaultHeight: 3 },
            customerInfo: {
                name: data?.projectInfo?.customerName || "",
                phone: data?.projectInfo?.phone || "",
                address: data?.projectInfo?.address || "",
                surveyorName: data?.projectInfo?.surveyor || ""
            },
            walls: loadedWalls,
            activeWallId: loadedWalls[0]?.id || initialWall.id,
            interactionMode: 'draw',
            currentDrawingArea: null,
            currentDrawingList: null,
            materialPrices: currentPrices,
            manualMaterials: loadedManualMaterials
        });
    },

    setSelectedProduct: (id) => set({ selectedProductId: id }),
    setInteractionMode: (mode: 'draw' | 'place' | 'delete' | 'window' | 'door' | 'tv' | 'list' | 'pan' | 'resize') => set({ interactionMode: mode }),

    startDesignArea: (x, y) => {
        const { selectedProductId } = get();
        set({
            currentDrawingArea: {
                id: 'temp',
                productId: selectedProductId,
                x,
                y,
                width: 0,
                height: 0,
                patternOffsetX: x
            }
        });
    },

    startOpening: (x, y, type) => {
        set({
            currentDrawingArea: {
                id: 'temp',
                type,
                x,
                y,
                width: 0,
                height: 0
            } as any
        });
    },

    updateOpening: (x, y) => get().updateDesignArea(x, y),

    updateDesignArea: (x, y) => {
        set((state) => {
            if (!state.currentDrawingArea) return state;
            return {
                currentDrawingArea: {
                    ...state.currentDrawingArea,
                    width: x - state.currentDrawingArea.x,
                    height: y - state.currentDrawingArea.y
                }
            };
        });
    },

    finishDesignArea: () => {
        set((state) => {
            if (!state.currentDrawingArea || !('productId' in state.currentDrawingArea)) return state;
            const area = state.currentDrawingArea as DesignArea;
            if (Math.abs(area.width) < 5 || Math.abs(area.height) < 5) {
                return { currentDrawingArea: null };
            }

            const nx = area.width > 0 ? area.x : area.x + area.width;
            const ny = area.height > 0 ? area.y : area.y + area.height;
            const normalized: DesignArea = {
                id: Math.random().toString(36).substr(2, 9),
                productId: area.productId,
                x: nx,
                y: ny,
                width: Math.abs(area.width),
                height: Math.abs(area.height),
                createdAt: Date.now(),
                patternOffsetX: area.x
            };

            const updatedWalls = state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, designAreas: [...w.designAreas, normalized] }
                    : w
            );

            return {
                past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
                future: [],
                walls: updatedWalls,
                currentDrawingArea: null
            };
        });
    },

    finishOpening: () => {
        set((state) => {
            if (!state.currentDrawingArea || !('type' in state.currentDrawingArea)) return state;
            const area = state.currentDrawingArea as Opening;
            if (Math.abs(area.width) < 5 || Math.abs(area.height) < 5) {
                return { currentDrawingArea: null };
            }

            const normalized: Opening = {
                id: Math.random().toString(36).substr(2, 9),
                type: area.type,
                x: area.width > 0 ? area.x : area.x + area.width,
                y: area.height > 0 ? area.y : area.y + area.height,
                width: Math.abs(area.width),
                height: Math.abs(area.height),
                createdAt: Date.now(),
            };

            const updatedWalls = state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, openings: [...w.openings, normalized] }
                    : w
            );

            return {
                past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
                future: [],
                walls: updatedWalls,
                currentDrawingArea: null
            };
        });
    },

    startList: (x, y) => {
        const { selectedProductId } = get();
        set({
            currentDrawingList: {
                id: 'temp',
                type: 'list',
                productId: selectedProductId,
                x1: x,
                y1: y,
                x2: x,
                y2: y
            }
        });
    },

    updateList: (x, y) => {
        set((state) => {
            if (!state.currentDrawingList) return state;
            return {
                currentDrawingList: {
                    ...state.currentDrawingList,
                    x2: x,
                    y2: y
                }
            };
        });
    },

    finishList: () => {
        set((state) => {
            if (!state.currentDrawingList) return state;
            const list = state.currentDrawingList;
            const length = Math.hypot(list.x2 - list.x1, list.y2 - list.y1);
            if (length < 5) return { currentDrawingList: null };

            const newLists: ListElement[] = [];
            const now = Date.now();
            if (state.listDrawingType === 'line') {
                newLists.push({
                    ...list,
                    id: Math.random().toString(36).substr(2, 9),
                    createdAt: now
                });
            } else {
                // Rectangle: 4 segments with a shared groupId
                const groupId = Math.random().toString(36).substr(2, 9);
                const pts = [
                    { x: list.x1, y: list.y1 },
                    { x: list.x2, y: list.y1 },
                    { x: list.x2, y: list.y2 },
                    { x: list.x1, y: list.y2 }
                ];
                for (let i = 0; i < 4; i++) {
                    const p1 = pts[i];
                    const p2 = pts[(i + 1) % 4];
                    newLists.push({
                        id: Math.random().toString(36).substr(2, 9),
                        type: 'list',
                        productId: list.productId,
                        x1: p1.x,
                        y1: p1.y,
                        x2: p2.x,
                        y2: p2.y,
                        createdAt: now,
                        groupId
                    });
                }
            }

            const updatedWalls = state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, lists: [...w.lists, ...newLists] }
                    : w
            );

            return {
                past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
                future: [],
                walls: updatedWalls,
                currentDrawingList: null
            };
        });
    },

    resizeListGroup: (groupId, x1, y1, x2, y2, saveHistory = true) => {
        if (saveHistory) get()._saveHistory();
        // Rebuild the 4 segments from the new bounding box
        const pts = [
            { x: x1, y: y1 },
            { x: x2, y: y1 },
            { x: x2, y: y2 },
            { x: x1, y: y2 }
        ];
        set((state) => ({
            walls: state.walls.map(w => {
                if (w.id !== state.activeWallId) return w;
                const groupLists = w.lists.filter(l => l.groupId === groupId);
                const others = w.lists.filter(l => l.groupId !== groupId);
                const updated = groupLists.map((l, i) => ({
                    ...l,
                    x1: pts[i].x, y1: pts[i].y,
                    x2: pts[(i + 1) % 4].x, y2: pts[(i + 1) % 4].y
                }));
                return { ...w, lists: [...others, ...updated] };
            })
        }));
    },

    resizeListLine: (id, x1, y1, x2, y2, saveHistory = true) => {
        if (saveHistory) get()._saveHistory();
        set((state) => ({
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, lists: w.lists.map(l => l.id === id ? { ...l, x1, y1, x2, y2 } : l) }
                    : w
            )
        }));
    },

    removeList: (id) => {
        set((state) => ({
            past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
            future: [],
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, lists: w.lists.filter(l => l.id !== id) }
                    : w
            )
        }));
    },

    moveDesignArea: (id, x, y) => {
        get()._saveHistory();
        set((state) => ({
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? {
                        ...w,
                        designAreas: w.designAreas.map(a =>
                            a.id === id ? { 
                                ...a, 
                                x, 
                                y,
                                patternOffsetX: (a.patternOffsetX ?? a.x) + (x - a.x),
                                patternOffsetY: (a.patternOffsetY ?? a.y) + (y - a.y)
                            } : a
                        )
                    }
                    : w
            )
        }));
    },

    resizeDesignArea: (id, x, y, width, height, saveHistory = true) => {
        if (saveHistory) {
            get()._saveHistory();
        }
        set((state) => ({
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? {
                        ...w,
                        designAreas: w.designAreas.map(a =>
                            a.id === id ? { ...a, x, y, width, height } : a
                        )
                    }
                    : w
            )
        }));
    },

    removeDesignArea: (id) => {
        set((state) => ({
            past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
            future: [],
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, designAreas: w.designAreas.filter(a => a.id !== id) }
                    : w
            )
        }));
    },

    reorderElement: (id, direction) => {
        set((state) => {
            const wall = state.walls.find(w => w.id === state.activeWallId);
            if (!wall) return state;

            // Gather all elements with their createdAt timestamps
            const allElements = [
                ...wall.designAreas.map(a => ({ id: a.id, createdAt: a.createdAt || 0 })),
                ...wall.openings.map(o => ({ id: o.id, createdAt: o.createdAt || 0 })),
                ...wall.lists.map(l => ({ id: l.id, createdAt: l.createdAt || 0 })),
            ].sort((a, b) => a.createdAt - b.createdAt);

            const idx = allElements.findIndex(e => e.id === id);
            if (idx === -1) return state;

            let newCreatedAt: number;
            if (direction === 'front') {
                // Give it a timestamp 1ms after the current max
                const maxTs = Math.max(...allElements.map(e => e.createdAt));
                newCreatedAt = maxTs + 1;
            } else {
                // Give it a timestamp 1ms before the current min
                const minTs = Math.min(...allElements.map(e => e.createdAt));
                newCreatedAt = minTs - 1;
            }

            const updatedWalls = state.walls.map(w => {
                if (w.id !== state.activeWallId) return w;
                return {
                    ...w,
                    designAreas: w.designAreas.map(a => a.id === id ? { ...a, createdAt: newCreatedAt } : a),
                    openings: w.openings.map(o => o.id === id ? { ...o, createdAt: newCreatedAt } : o),
                    lists: w.lists.map(l => l.id === id ? { ...l, createdAt: newCreatedAt } : l),
                };
            });

            return {
                past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
                future: [],
                walls: updatedWalls,
            };
        });
    },

    moveOpening: (id, x, y) => {
        set((state) => ({
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? {
                        ...w,
                        openings: w.openings.map(o => o.id === id ? { ...o, x, y } : o)
                    }
                    : w
            )
        }));
    },

    resizeOpening: (id, x, y, width, height, saveHistory = true) => {
        if (saveHistory) get()._saveHistory();
        set((state) => ({
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? {
                        ...w,
                        openings: w.openings.map(o =>
                            o.id === id ? { ...o, x, y, width, height } : o
                        )
                    }
                    : w
            )
        }));
    },

    removeOpening: (id) => {
        set((state) => ({
            past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
            future: [],
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, openings: w.openings.filter(o => o.id !== id) }
                    : w
            )
        }));
    },

    clearDesignAreas: () => {
        set((state) => ({
            past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
            future: [],
            walls: state.walls.map(w =>
                w.id === state.activeWallId
                    ? { ...w, designAreas: [], openings: [], lists: [] }
                    : w
            )
        }));
    },

    undo: () => {
        set((state) => {
            if (state.past.length === 0) return state;
            const previous = state.past[state.past.length - 1];
            const newPast = state.past.slice(0, -1);
            return {
                past: newPast,
                future: [{ walls: JSON.parse(JSON.stringify(state.walls)) }, ...state.future],
                walls: previous.walls,
            };
        });
    },

    redo: () => {
        set((state) => {
            if (state.future.length === 0) return state;
            const next = state.future[0];
            const newFuture = state.future.slice(1);
            return {
                past: [...state.past, { walls: JSON.parse(JSON.stringify(state.walls)) }],
                future: newFuture,
                walls: next.walls,
            };
        });
    },

    getDimensions: (wallId) => {
        const { walls, activeWallId } = get();
        const id = wallId || activeWallId;
        const wall = walls.find(w => w.id === id);
        if (!wall || !wall.isClosed || wall.points.length < 3) return { area: 0, perimeter: 0 };
        return {
            area: polygonArea(wall.points) / (SCALE * SCALE),
            perimeter: polygonPerimeter(wall.points) / SCALE,
        };
    }
}));
