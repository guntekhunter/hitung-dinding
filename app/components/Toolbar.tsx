"use client";

import React, { useState, useEffect, useMemo, memo, useCallback } from "react";
import { useCanvasStore, SCALE, Wall, Product } from "../store/useCanvasStore";
import { generateRAB } from "../utils/rabGenerator";
import { generatePenawaran } from "../utils/penawaranGenerator";
import { saveProjectToDatabase, ProjectData } from "../utils/saveProject";
import Link from "next/link";
import { useAuthStore } from "../store/useAuthStore";
import { logoutUser } from "../utils/auth";
import { useRouter } from "next/navigation";
import { callWorker } from "../utils/workerManager";
import {
  optimizeCeiling,
  CeilingInput,
  TrapConfig,
} from "../utils/ceilingOptimizer";
import {
  ChevronDown,
  Folder,
  Lock,
  Move,
  Save,
  Settings,
  Trash2,
  Unlock,
  RotateCcw,
  Plus,
  Minus,
  PenLine,
  Square,
  DoorClosed,
  Grid2x2,
  Ruler,
  Scan,
  FileText,
  Grid,
  Undo,
  Copy,
  ImagePlus,
  LayoutTemplate,
  Magnet,
  Scaling,
  Palette,
  HandCoins,
  PenTool,
} from "lucide-react";

// --- Split into smaller memoized components to prevent global re-renders ---

const UserHeader = memo(
  ({
    user,
    company,
    onLogout,
    onSaveClick,
    isSaving,
    isClosed,
    toggleWallLock,
    isWallLocked,
    interactionMode,
    setInteractionMode,
    reset,
    undo,
    past = [],
    isMobile,
    onMockupClick,
    isSnapEnabled,
    setIsSnapEnabled,
    onDraftClick,
  }: any) => {
    const [isProfileOpen, setIsProfileOpen] = useState(false);

    return (
      <div className="bg-white border-b border-slate-100 flex flex-col shrink-0 border-b border-slate-100 text-black">
        <div className="p-4 flex justify-between items-center border-b border-slate-50 relative">
          {/* User Dropdown Trigger */}
          {/* User Dropdown Trigger */}
          {user ? (
            <div
              className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
              onClick={() => setIsProfileOpen(!isProfileOpen)}
            >
              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-black bg-[#7B6DED]">
                {user?.name?.charAt(0).toUpperCase() || "U"}
              </div>
              <ChevronDown className="w-4 h-4" />
            </div>
          ) : (
            <Link
              href="/login"
              className="flex items-center justify-center h-10 px-4 rounded-xl text-white font-bold text-xs bg-[#7B6DED] hover:bg-[#6859dd] transition-all hover:scale-[1.02] duration-200 shadow-sm"
            >
              Login / Masuk
            </Link>
          )}

          {/* Dropdown Modal */}
          {isProfileOpen && user && (
            <div className="absolute top-[70px] left-4 bg-[#232323] p-4 rounded-xl w-[260px] shadow-2xl z-50 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full flex shrink-0 items-center justify-center text-white font-black bg-[#7B6DED] text-xl">
                  {user?.name?.charAt(0).toUpperCase() || "U"}
                </div>
                <div className="flex flex-col truncate">
                  <span className="text-white font-medium text-sm truncate">
                    {user?.name || "User"}
                  </span>
                  <span className="text-gray-400 text-xs truncate">
                    {company?.name || "Company"}
                  </span>
                </div>
              </div>
              <button
                onClick={onLogout}
                className="w-full bg-[#EA726B] hover:bg-[#D9615A] text-white py-2 rounded-lg font-medium transition-colors"
              >
                Logout
              </button>
            </div>
          )}

          {/* Overlay to close modal when clicking outside */}
          {isProfileOpen && (
            <div
              className="fixed inset-0 z-40"
              onClick={() => setIsProfileOpen(false)}
            />
          )}

          {user && (
            <div className="flex gap-2 text-[.8rem]">
              <button
                onClick={onSaveClick}
                disabled={isSaving || !isClosed}
                className="flex bg-[#F5F5F5] py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="w-[1rem]" />
                {isSaving ? "Saving..." : "Save"}
              </button>

              <Link
                href="/projects"
                className="flex bg-[#F5F5F5] py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300"
              >
                <Folder className="w-[1rem]" />
                Proyek
              </Link>
              <Link
                href="/settings"
                className="flex bg-[#F5F5F5] py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300"
              >
                <Settings className="w-[1rem]" />
              </Link>
            </div>
          )}
        </div>
        <div className="p-4">
          <div className="grid grid-cols-5 sm:grid-cols-7 md:grid-cols-7 gap-2">
            <button
              onClick={isMobile ? undo : reset}
              disabled={isMobile && past.length === 0}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 disabled:opacity-50 disabled:cursor-not-allowed ${isMobile ? "bg-[#F5F5F5] hover:bg-[#E2E2E2] text-slate-700" : "bg-[#F5F5F5] hover:bg-rose-100 text-rose-600"}`}
              title={isMobile ? "Undo" : "Clear All"}
            >
              {isMobile ? (
                <Undo className="w-[.7rem]" />
              ) : (
                <RotateCcw className="w-[.7rem]" />
              )}
            </button>
            {!isMobile && (
              <button
                onClick={undo}
                disabled={past.length === 0}
                className="flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 bg-[#F5F5F5] hover:bg-[#E2E2E2] text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                title="Undo"
              >
                <Undo className="w-[.7rem]" />
              </button>
            )}
            <button
              onClick={() => toggleWallLock()}
              disabled={!isClosed}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 disabled:opacity-50 ${isWallLocked ? "bg-slate-700 text-white" : "bg-[#F5F5F5] hover:bg-[#E2E2E2]"}`}
              title={isWallLocked ? "Unlock" : "Lock"}
            >
              {isWallLocked ? (
                <Lock className="w-[.7rem]" />
              ) : (
                <Unlock className="w-[.7rem]" />
              )}
            </button>
            <button
              onClick={() => setIsSnapEnabled(!isSnapEnabled)}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 ${isSnapEnabled ? "bg-slate-700 text-white" : "bg-[#F5F5F5] hover:bg-[#E2E2E2]"}`}
              title={isSnapEnabled ? "Snap On" : "Snap Off"}
            >
              <Magnet className="w-[.7rem]" />
            </button>
            <button
              onClick={() => setInteractionMode("pan")}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 ${interactionMode === "pan" ? "bg-slate-800 text-white" : "bg-[#F5F5F5] hover:bg-[#E2E2E2]"}`}
              title="Pan Mode"
            >
              <Move className="w-[.7rem]" />
            </button>
            <button
              onClick={() => useCanvasStore.getState().editWallShape()}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 ${interactionMode === "draw" ? "bg-slate-800 text-white" : "bg-[#F5F5F5] hover:bg-[#E2E2E2]"}`}
              title="Ubah Dinding"
            >
              <PenTool className="w-[.7rem]" />
            </button>
            <button
              onClick={() => setInteractionMode("resize")}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 ${interactionMode === "resize" ? "bg-slate-800 text-white" : "bg-[#F5F5F5] hover:bg-[#E2E2E2]"}`}
              title="Resize Mode"
            >
              <Scaling className="w-[.7rem]" />
            </button>
            <button
              onClick={() => setInteractionMode("delete")}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 ${interactionMode === "delete" ? "bg-rose-600 text-white" : "bg-[#F5F5F5] hover:bg-[#E2E2E2]"}`}
              title="Delete"
            >
              <Trash2 className="w-[.7rem]" />
            </button>
            {/* mockup */}
            <button
              onClick={onMockupClick}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 bg-[#F5F5F5] hover:bg-[#E2E2E2]`}
              title="Mockup"
            >
              <ImagePlus className="w-[.7rem]" />
            </button>
            <button
              onClick={onDraftClick}
              className={`flex py-[.3rem] px-[.65rem] rounded-[5px] items-center gap-2 duration-300 bg-[#F5F5F5] hover:bg-[#E2E2E2]`}
              title="Draft"
            >
              <Palette className="w-[.7rem]" />
            </button>
          </div>
        </div>
      </div>
    );
  },
);

const WallManager = memo(
  ({
    walls,
    activeWallId,
    addWall,
    removeWall,
    setActiveWall,
    updateWallName,
    duplicateWall,
    setCeilingPanelLength,
    setCeilingPanelDirection,
  }: any) => (
    <div className="space-y-[1rem]">
      <div className="flex justify-between items-center space-x-[2rem]">
        <h3 className="font-medium uppercase text-[10px] tracking-widest">
          Dinding / Plafon / Lantai
        </h3>
        <div className="flex gap-1.5">
          <button
            onClick={() => addWall("wall")}
            className="px-2 py-1 rounded-md font-bold hover:bg-gray-200 flex items-center gap-1 text-[10px]"
          >
            <Plus className="w-[10px]" /> Dinding
          </button>
          <button
            onClick={() => addWall("ceiling")}
            className="px-2 py-1 rounded-md font-bold hover:bg-gray-200 flex items-center gap-1 text-[10px]"
          >
            <Plus className="w-[10px]" /> Plafon
          </button>
          <button
            onClick={() => addWall("floor")}
            className="px-2 py-1 rounded-md font-bold hover:bg-gray-200 flex items-center gap-1 text-[10px]"
          >
            <Plus className="w-[10px]" /> Lantai
          </button>
        </div>
      </div>
      <div className="space-y-2">
        {walls.map((wall: any) => {
          const isActive = activeWallId === wall.id;
          const isCeiling = wall.type === "ceiling";
          return (
            <div
              key={wall.id}
              onClick={() => setActiveWall(wall.id)}
              className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-all border ${
                isActive
                  ? "bg-indigo-50/80 border-indigo-500 shadow-xs ring-1 ring-indigo-400/30 text-indigo-950"
                  : "bg-white border-[#E5E5E5] hover:bg-slate-50 text-slate-700"
              }`}
            >
              <div className="flex items-center shrink-0">
                {isActive ? (
                  <span className="w-2 h-2 rounded-full bg-indigo-600 ring-2 ring-indigo-300 animate-pulse" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-slate-300" />
                )}
              </div>
              <input
                value={wall.name}
                onChange={(e) => updateWallName(wall.id, e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className={`flex-1 bg-transparent border-none text-[.8rem] focus:outline-none ${
                  isActive
                    ? "font-bold text-indigo-950"
                    : "font-normal text-slate-700"
                }`}
              />
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                  isActive
                    ? "bg-indigo-100 text-indigo-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {isCeiling ? "Plafon" : "Dinding"}
              </span>
              {isActive && (
                <span className="px-1.5 py-0.5 text-[9px] font-bold bg-indigo-600 text-white rounded shrink-0">
                  Aktif
                </span>
              )}
              {/* Ceiling settings moved to CeilingSettingsManager */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  duplicateWall(wall.id);
                }}
                className="p-1 text-slate-400 hover:text-indigo-500 transition-colors"
                title="Duplicate wall"
              >
                <Copy className="w-[1rem]" />
              </button>
              {walls.length > 1 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    removeWall(wall.id);
                  }}
                  className="p-1 text-slate-400 hover:text-rose-500 transition-colors"
                  title="Hapus wall"
                >
                  <Minus className="w-[1rem]" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  ),
);

const CeilingSettingsManager = memo(
  ({
    activeWall,
    setCeilingPanelWidth,
    setCeilingPanelLength,
    setCeilingPanelDirection,
    setCeilingTraps,
  }: any) => {
    if (!activeWall || activeWall.type !== "ceiling") return null;

    const panelWidth = activeWall.ceilingPanelWidth || 20;
    const panelLength = activeWall.ceilingPanelLength || 400; // in cm
    const direction = activeWall.ceilingPanelDirection || "horizontal";
    const traps: TrapConfig[] = activeWall.ceilingTraps || [];

    const model =
      traps.length === 0 ? "FLAT" : traps.length === 1 ? "DROP1" : "DROP2";

    const handleModelChange = (newModel: string) => {
      if (newModel === "FLAT") {
        setCeilingTraps(activeWall.id, []);
      } else if (newModel === "DROP1") {
        setCeilingTraps(activeWall.id, [
          {
            width: traps[0]?.width || 60,
            dropHeight: traps[0]?.dropHeight || 15,
            gap: 0,
          },
        ]);
      } else if (newModel === "DROP2") {
        setCeilingTraps(activeWall.id, [
          {
            width: traps[0]?.width || 60,
            dropHeight: traps[0]?.dropHeight || 15,
            gap: 0,
          },
          {
            width: traps[1]?.width || 40,
            dropHeight: traps[0]?.dropHeight || 15,
            gap: 0,
          },
        ]);
      }
    };

    const updateTrapWidth = (index: number, width: number) => {
      const newTraps = [...traps];
      if (newTraps[index]) {
        newTraps[index] = { ...newTraps[index], width };
        setCeilingTraps(activeWall.id, newTraps);
      }
    };

    const updateTrapPanelLength = (index: number, pLen: number) => {
      const newTraps = [...traps];
      if (newTraps[index]) {
        newTraps[index] = { ...newTraps[index], panelLength: pLen };
        setCeilingTraps(activeWall.id, newTraps);
      }
    };

    const updateTrapIsUpCeiling = (index: number, isUp: boolean) => {
      const newTraps = [...traps];
      if (newTraps[index]) {
        newTraps[index] = { ...newTraps[index], isUpCeiling: isUp };
        setCeilingTraps(activeWall.id, newTraps);
      }
    };

    const updateDropHeight = (dropHeight: number) => {
      const newTraps = traps.map((t) => ({ ...t, dropHeight }));
      setCeilingTraps(activeWall.id, newTraps);
    };

    const updateHollowGap = (hollowGap: number) => {
      const newTraps = traps.map((t) => ({ ...t, hollowGap }));
      setCeilingTraps(activeWall.id, newTraps);
    };

    return (
      <div className="space-y-[1rem] mt-4">
        <hr className="border-[#E8E8E8]" />
        <h3 className="font-medium uppercase text-[10px] tracking-widest text-[#303030]">
          Pengaturan: Ruangan
        </h3>

        <div className="space-y-4">
          {/* Arah Panel */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-gray-500 mb-1">
                Arah Panel
              </label>
              <div className="flex gap-2 bg-gray-50 p-1 rounded border border-gray-200">
                <button
                  onClick={() =>
                    setCeilingPanelDirection(activeWall.id, "horizontal")
                  }
                  className={`flex-1 py-1.5 text-[10px] rounded transition-all ${direction === "horizontal" ? "bg-white shadow-sm font-bold text-[#303030]" : "text-gray-500 hover:bg-gray-100"}`}
                >
                  Horizontal
                </button>
                <button
                  onClick={() =>
                    setCeilingPanelDirection(activeWall.id, "vertical")
                  }
                  className={`flex-1 py-1.5 text-[10px] rounded transition-all ${direction === "vertical" ? "bg-white shadow-sm font-bold text-[#303030]" : "text-gray-500 hover:bg-gray-100"}`}
                >
                  Vertical
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[10px] text-gray-500 mb-1">
                Panjang Papan Luar
              </label>
              <select
                value={panelLength}
                onChange={(e) =>
                  setCeilingPanelLength(activeWall.id, Number(e.target.value))
                }
                className="w-full h-[32px] border border-gray-200 rounded px-2 text-[10px] bg-white outline-none focus:border-indigo-400"
              >
                <option value={400}>400 cm (4m)</option>
                <option value={600}>600 cm (6m)</option>
              </select>
            </div>
          </div>

          {/* Model Plafon */}
          <div>
            <label className="block text-[10px] text-gray-500 mb-1">
              Model Plafon
            </label>
            <div className="flex gap-2 bg-gray-50 p-1 rounded border border-gray-200">
              <button
                onClick={() => handleModelChange("FLAT")}
                className={`flex-1 py-1.5 text-[10px] rounded transition-all ${model === "FLAT" ? "bg-white shadow-sm font-bold text-[#303030]" : "text-gray-500 hover:bg-gray-100"}`}
              >
                FLAT
              </button>
              <button
                onClick={() => handleModelChange("DROP1")}
                className={`flex-1 py-1.5 text-[10px] rounded transition-all ${model === "DROP1" ? "bg-white shadow-sm font-bold text-[#303030]" : "text-gray-500 hover:bg-gray-100"}`}
              >
                DROP1
              </button>
              <button
                onClick={() => handleModelChange("DROP2")}
                className={`flex-1 py-1.5 text-[10px] rounded transition-all ${model === "DROP2" ? "bg-white shadow-sm font-bold text-[#303030]" : "text-gray-500 hover:bg-gray-100"}`}
              >
                DROP2
              </button>
            </div>
          </div>

          {/* Trap Settings */}
          {model !== "FLAT" && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                    Tebal Trap 1
                  </label>
                  <input
                    type="number"
                    value={traps[0]?.width || 60}
                    onChange={(e) => updateTrapWidth(0, Number(e.target.value))}
                    className="w-full border border-gray-200 rounded px-2 py-1.5 text-[10px] outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                    Papan Trap 1
                  </label>
                  <select
                    value={traps[0]?.panelLength || panelLength}
                    onChange={(e) =>
                      updateTrapPanelLength(0, Number(e.target.value))
                    }
                    className="w-full h-[30px] border border-gray-200 rounded px-2 text-[10px] bg-white outline-none focus:border-indigo-400"
                  >
                    <option value={400}>400 cm</option>
                    <option value={600}>600 cm</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                    Tipe Trap 1
                  </label>
                  <select
                    value={traps[0]?.isUpCeiling ? "UP" : "DROP"}
                    onChange={(e) =>
                      updateTrapIsUpCeiling(0, e.target.value === "UP")
                    }
                    className="w-full h-[30px] border border-gray-200 rounded px-2 text-[10px] bg-white outline-none focus:border-indigo-400"
                  >
                    <option value="DROP">Drop</option>
                    <option value="UP">Up</option>
                  </select>
                </div>
              </div>
              {model === "DROP2" && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                      Tebal Trap 2
                    </label>
                    <input
                      type="number"
                      value={traps[1]?.width || 40}
                      onChange={(e) =>
                        updateTrapWidth(1, Number(e.target.value))
                      }
                      className="w-full border border-gray-200 rounded px-2 py-1.5 text-[10px] outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                      Papan Trap 2
                    </label>
                    <select
                      value={traps[1]?.panelLength || panelLength}
                      onChange={(e) =>
                        updateTrapPanelLength(1, Number(e.target.value))
                      }
                      className="w-full h-[30px] border border-gray-200 rounded px-2 text-[10px] bg-white outline-none focus:border-indigo-400"
                    >
                      <option value={400}>400 cm</option>
                      <option value={600}>600 cm</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                      Tipe Trap 2
                    </label>
                    <select
                      value={traps[1]?.isUpCeiling ? "UP" : "DROP"}
                      onChange={(e) =>
                        updateTrapIsUpCeiling(1, e.target.value === "UP")
                      }
                      className="w-full h-[30px] border border-gray-200 rounded px-2 text-[10px] bg-white outline-none focus:border-indigo-400"
                    >
                      <option value="DROP">Drop</option>
                      <option value="UP">Up</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Drop Height */}
          {model !== "FLAT" && (
            <div>
              <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                Tinggi Drop
              </label>
              <input
                type="number"
                value={traps[0]?.dropHeight || 15}
                onChange={(e) => updateDropHeight(Number(e.target.value))}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-[10px] outline-none focus:border-indigo-400"
              />
            </div>
          )}

          {/* Hollow Gap */}
          {model !== "FLAT" && (
            <div>
              <label className="block text-[10px] text-gray-500 uppercase tracking-widest mb-1">
                Hollow Gap (cm)
              </label>
              <input
                type="number"
                value={traps[0]?.hollowGap || 60}
                onChange={(e) => updateHollowGap(Number(e.target.value))}
                className="w-full border border-gray-200 rounded px-2 py-1.5 text-[10px] outline-none focus:border-indigo-400"
              />
            </div>
          )}
        </div>
      </div>
    );
  },
);

const SaveProjectModal = memo(
  ({
    isOpen,
    onClose,
    customerInfo,
    setCustomerInfo,
    onSave,
    isSaving,
  }: any) => {
    if (!isOpen) return null;

    return (
      <div
        className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]" />
        <div
          className="relative bg-white py-2 px-3 rounded-[5px] shadow-2xl w-full max-w-md border border-slate-200 animate-[slideUp_0.3s_ease-out]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between p-5 border-b border-slate-100">
            <div>
              <h3 className="font-bold uppercase text-[14px]">Simpan Proyek</h3>
              <p className="font-light text-[10px] mt-0.5">
                Silahkan Masukan Detail Proyek
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all"
            >
              ✕
            </button>
          </div>

          <div className="p-5 space-y-3">
            <div>
              <label className="block text-[10px] font-medium mb-1.5">
                Customer Name
              </label>
              <input
                placeholder="Enter customer name"
                value={customerInfo.name}
                onChange={(e) =>
                  setCustomerInfo({ ...customerInfo, name: e.target.value })
                }
                className="w-full p-3 border border-[#F5F5F5] rounded-xl text-[10px] focus:ring-[.01rem] focus:ring-[#E2E2E2] focus:border-[#E2E2E2] outline-none transition-all"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium mb-1.5">
                Surveyor Name
              </label>
              <input
                placeholder="Enter surveyor name"
                value={customerInfo.surveyorName}
                onChange={(e) =>
                  setCustomerInfo({
                    ...customerInfo,
                    surveyorName: e.target.value,
                  })
                }
                className="w-full p-3 border border-[#F5F5F5] rounded-xl text-[10px] focus:ring-[.01rem] focus:ring-[#E2E2E2] focus:border-[#E2E2E2] outline-none transition-all"
              />
            </div>
          </div>

          <div className="p-5 border-t border-slate-100 flex gap-3">
            <button
              onClick={onClose}
              className="text-[12px] flex-1 py-2 px-3 rounded-[5px] items-center duration-300 bg-[#F5F5F5] hover:bg-[#E2E2E2] text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onSave();
                onClose();
              }}
              disabled={isSaving}
              className="text-[12px] text-white w-[50%] gap-2 flex py-2 px-3 justify-center rounded-[5px] items-center duration-300 hover:bg-[#F5F5F5] hover:text-[#7B6DED] text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed bg-[#7B6DED]"
            >
              <span className="flex items-center gap-2">
                <Save className="w-[1rem]" />{" "}
                {isSaving ? "Menyimpan..." : "Simpan Proyek"}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  },
);

const CustomerInfoModal = memo(
  ({ isOpen, onClose, customerInfo, setCustomerInfo, onGenerate }: any) => {
    if (!isOpen) return null;

    return (
      <div
        className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]" />
        <div
          className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 animate-[slideUp_0.3s_ease-out]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between p-5 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-black text-slate-800 tracking-tight">
                Customer Details
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Fill in customer info before generating PDF
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all"
            >
              ✕
            </button>
          </div>

          <div className="p-5 space-y-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                Phone Number
              </label>
              <input
                placeholder="Enter phone number"
                value={customerInfo.phone}
                onChange={(e) =>
                  setCustomerInfo({ ...customerInfo, phone: e.target.value })
                }
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5">
                Address
              </label>
              <textarea
                placeholder="Enter address"
                value={customerInfo.address}
                onChange={(e) =>
                  setCustomerInfo({ ...customerInfo, address: e.target.value })
                }
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm min-h-[80px] focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all resize-none"
              />
            </div>
          </div>

          <div className="p-5 border-t border-slate-100 flex gap-3">
            <button
              onClick={onClose}
              className="flex-1 p-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onGenerate();
                onClose();
              }}
              className="flex-1 p-3 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800 transition-all flex items-center justify-center gap-2 shadow-lg"
            >
              <span>📑</span> Generate PDF
            </button>
          </div>
        </div>
      </div>
    );
  },
);

export default function Toolbar({ wallEditorRef }: { wallEditorRef: any }) {
  const [isSaving, setIsSaving] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);
  const [calcResults, setCalcResults] = useState<any>(null);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [pdfType, setPdfType] = useState<"rab" | "penawaran">("rab");
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!isClosed || isSaving) return;

        if (customerInfo.name && customerInfo.surveyorName) {
          handleSaveProject();
        } else {
          setShowSaveModal(true);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  const router = useRouter();
  const { user, company, clearSession } = useAuthStore();

  const {
    walls,
    activeWallId,
    addWall,
    removeWall,
    setActiveWall,
    updateWallName,
    duplicateWall,
    reset,
    selectedProductId,
    setSelectedProduct,
    interactionMode,
    setInteractionMode,
    undo,
    redo,
    past,
    future,
    wastePercentage,
    setWastePercentage,
    listDrawingType,
    setListDrawingType,
    customerInfo,
    setCustomerInfo,
    materialPrices,
    setMaterialPrice,
    projectId,
    setProjectId,
    products,
    isLoadingProducts,
    fetchProducts,
    toggleWallLock,
    clearDesignAreas,
    setCeilingPanelLength,
    setCeilingPanelDirection,
    isSnapEnabled,
    setIsSnapEnabled,
    manualMaterials,
    setManualMaterials,
  } = useCanvasStore();

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // --- Background Calculation Engine ---
  useEffect(() => {
    let isCurrent = true;
    let timeoutId: NodeJS.Timeout;

    const triggerCalculation = async () => {
      const activeWall = walls.find((w) => w.id === activeWallId) || walls[0];
      if (walls.length === 0 || (activeWall && !activeWall.isClosed)) return;

      setIsCalculating(true);
      try {
        // Offload heavy geometry and material math to the background worker
        const response = await callWorker("CALCULATE_PROJECT_METRICS", {
          walls: walls.map((w) => ({
            id: w.id,
            points: w.points,
            designAreas: w.designAreas,
            openings: w.openings,
            lists: w.lists,
          })),
          products: products.map((p) => ({
            id: p.id,
            countType: p.countType,
            width: p.width,
            height: p.height,
            unitLength: p.unitLength,
          })),
          wastePercentage,
        });

        if (isCurrent && response?.type === "PROJECT_METRICS_RESULT") {
          setCalcResults(response.results);
        }
      } catch (err) {
        console.error("Worker calculation failed:", err);
      } finally {
        if (isCurrent) setIsCalculating(false);
      }
    };

    // Debounce the worker calculation to prevent flooding on drag/rapid clicks
    timeoutId = setTimeout(() => {
      triggerCalculation();
    }, 400);

    return () => {
      isCurrent = false;
      clearTimeout(timeoutId);
    };
    // We only re-calculate when the physical geometry or material settings change
  }, [walls, products, wastePercentage]);

  const handleLogout = useCallback(async () => {
    try {
      await logoutUser();
      clearSession();
      router.push("/login");
    } catch (err) {
      console.error("Logout failed:", err);
      alert("Logout failed. Please try again.");
    }
  }, [clearSession, router]);

  const activeWall = useMemo(
    () => walls.find((w) => w.id === activeWallId) || walls[0],
    [walls, activeWallId],
  );
  const { isClosed, isWallLocked } = activeWall;

  // Derived results from worker calculation
  const wallMetrics = (calcResults?.wallMetrics || []) as any[];
  const totalProductCounts = (calcResults?.totalProductCounts || {}) as Record<
    string,
    number
  >;

  const ceilingPanels = useMemo(() => {
    const panels: Record<
      string,
      {
        length: number;
        count: number;
        area: number;
        optimization?: any;
        breakdown: Record<string, number>;
        panelLength: number;
      }
    > = {};
    walls.forEach((w) => {
      if (w.type === "ceiling" && w.isClosed) {
        // Calculate bounding box in cm
        const xs = w.points.map((p) => p.x);
        const ys = w.points.map((p) => p.y);
        const widthCm = ((Math.max(...xs) - Math.min(...xs)) / SCALE) * 100;
        const lengthCm = ((Math.max(...ys) - Math.min(...ys)) / SCALE) * 100;

        const panelLengthCm =
          w.ceilingPanelLength && w.ceilingPanelLength > 10
            ? w.ceilingPanelLength
            : (w.ceilingPanelLength || 4) * 100;

        const input: CeilingInput = {
          roomWidth: widthCm,
          roomLength: lengthCm,
          panelWidth: w.ceilingPanelWidth || 20,
          panelLength: panelLengthCm,
          direction: w.ceilingPanelDirection || "horizontal",
          traps: w.ceilingTraps || [],
          colors: w.ceilingColors,
        };

        const optimization = optimizeCeiling(input);
        const wasteMult = 1 + wastePercentage / 100;

        panels[w.id] = {
          length: panelLengthCm / 100,
          count: Math.ceil(optimization.totalPanels * wasteMult),
          area: optimization.totalSurfaceAreaSqM,
          optimization,
          breakdown: optimization.panelsByGroup,
          panelLength: panelLengthCm / 100,
        };
      }
    });
    return panels;
  }, [walls, wastePercentage]);

  const totals = useMemo(() => {
    if (!calcResults)
      return { totalArea: 0, totalDesignArea: 0, grandTotalPrice: 0 };

    let grandTotal = products.reduce((sum, product) => {
      const count = totalProductCounts[product.id] || 0;
      const price = materialPrices[product.id] ?? product.price ?? 0;
      return sum + count * price;
    }, 0);

    Object.keys(ceilingPanels).forEach((wallId) => {
      const p = ceilingPanels[wallId];
      const defaultPrice = materialPrices[`ceiling-${wallId}`] || 0;
      const lisDindingPrice = materialPrices[`lisDinding-${wallId}`] || 0;
      const lisSikuPrice = materialPrices[`lisSiku-${wallId}`] || 0;

      const breakdown = p.optimization?.panelsByGroup || {};
      const groups = Object.keys(breakdown);

      if (groups.length > 0) {
        // Check if there are multiple panel lengths in use
        const uniqueLengths = [
          ...new Set(
            groups.map((g) => {
              const m = g.match(/\((\d+)cm\)$/);
              return m ? m[1] : null;
            }),
          ),
        ].filter(Boolean);
        const multiLength = uniqueLengths.length > 1;

        groups.forEach((groupName) => {
          const panels = breakdown[groupName];
          if (panels <= 0) return;
          const groupPriceId = multiLength
            ? `ceiling-${wallId}-${groupName}`
            : `ceiling-${wallId}`;
          const groupPrice = materialPrices[groupPriceId] ?? defaultPrice;
          const groupTotal = Math.ceil(panels * (1 + wastePercentage / 100));
          grandTotal += groupTotal * groupPrice;
        });
      } else {
        grandTotal += p.count * defaultPrice;
      }

      grandTotal += (p.optimization?.lisDindingSticks || 0) * lisDindingPrice;
      grandTotal += (p.optimization?.lisSikuSticks || 0) * lisSikuPrice;
      grandTotal +=
        (p.optimization?.hollowSticks || 0) *
        (materialPrices[`hollow-${wallId}`] || 0);
    });

    manualMaterials.forEach((m) => {
      grandTotal += m.quantity * m.price;
    });

    const totalDesignArea = wallMetrics.reduce((sum: number, m: any) => {
      const areas = Object.values(m.productAreas || {}) as number[];
      return sum + areas.reduce((a: number, b: number) => a + b, 0);
    }, 0);

    return {
      totalArea: walls.reduce((sum, w) => {
        let area = 0;
        for (let i = 0; i < w.points.length; i++) {
          const j = (i + 1) % w.points.length;
          area += w.points[i].x * w.points[j].y;
          area -= w.points[j].x * w.points[i].y;
        }
        return sum + Math.abs(area / 2) / (SCALE * SCALE);
      }, 0),
      totalDesignArea: totalDesignArea,
      grandTotalPrice: grandTotal,
    };
  }, [
    calcResults,
    walls,
    wallMetrics,
    products,
    totalProductCounts,
    materialPrices,
    manualMaterials,
    ceilingPanels,
    wastePercentage,
  ]);

  const handleSaveProject = async () => {
    setIsSaving(true);
    try {
      const materialsList: ProjectData["rab"]["materials"] = [];
      let grandTotal = 0;

      products.forEach((product: Product) => {
        const count = totalProductCounts[product.id] || 0;
        if (count > 0) {
          const price = materialPrices[product.id] ?? product.price ?? 0;
          const subtotal = count * price;

          materialsList.push({
            id: product.id,
            name: product.name,
            quantity: count,
            unit:
              product.countType === "length"
                ? "Batang"
                : product.countType === "meter"
                  ? "Meter"
                  : "Lembar",
            unitPrice: price,
            totalPrice: subtotal,
          });

          grandTotal += subtotal;
        }
      });

      manualMaterials.forEach((m) => {
        if (m.name && m.quantity > 0) {
          const subtotal = m.quantity * m.price;
          materialsList.push({
            id: m.id,
            name: m.name,
            quantity: m.quantity,
            unit: "Pcs",
            unitPrice: m.price,
            totalPrice: subtotal,
          });
          grandTotal += subtotal;
        }
      });

      walls.forEach((w) => {
        if (w.type === "ceiling" && ceilingPanels[w.id]) {
          const p = ceilingPanels[w.id];
          const price = materialPrices[`ceiling-${w.id}`] || 0;
          const lisDindingPrice = materialPrices[`lisDinding-${w.id}`] || 0;
          const lisSikuPrice = materialPrices[`lisSiku-${w.id}`] || 0;

          const subtotal = p.count * price;
          materialsList.push({
            id: `ceiling-${w.id}`,
            name: `Plafon ${p.length}m (${w.name})`,
            quantity: p.count,
            unit: "Lembar",
            unitPrice: price,
            totalPrice: subtotal,
          });
          grandTotal += subtotal;

          if (p.optimization?.lisDindingSticks > 0) {
            const lisDindingSubtotal =
              p.optimization.lisDindingSticks * lisDindingPrice;
            materialsList.push({
              id: `lisDinding-${w.id}`,
              name: `Lis Dinding (4m) - ${w.name}`,
              quantity: p.optimization.lisDindingSticks,
              unit: "Batang",
              unitPrice: lisDindingPrice,
              totalPrice: lisDindingSubtotal,
            });
            grandTotal += lisDindingSubtotal;
          }

          if (p.optimization?.lisSikuSticks > 0) {
            const lisSikuSubtotal = p.optimization.lisSikuSticks * lisSikuPrice;
            materialsList.push({
              id: `lisSiku-${w.id}`,
              name: `Lis Siku / Drop (4m) - ${w.name}`,
              quantity: p.optimization.lisSikuSticks,
              unit: "Batang",
              unitPrice: lisSikuPrice,
              totalPrice: lisSikuSubtotal,
            });
            grandTotal += lisSikuSubtotal;
          }

          const hollowPrice = materialPrices[`hollow-${w.id}`] || 0;
          if (p.optimization?.hollowSticks > 0) {
            const hollowSubtotal = p.optimization.hollowSticks * hollowPrice;
            materialsList.push({
              id: `hollow-${w.id}`,
              name: `Hollow (4m) - ${w.name}`,
              quantity: p.optimization.hollowSticks,
              unit: "Batang",
              unitPrice: hollowPrice,
              totalPrice: hollowSubtotal,
            });
            grandTotal += hollowSubtotal;
          }
        }
      });

      const stage = wallEditorRef.current?.getStage();
      const previewImage = stage
        ? stage.toDataURL({
            pixelRatio: 0.2,
            mimeType: "image/png",
          })
        : undefined;

      const projectData: ProjectData = {
        projectInfo: {
          surveyor: customerInfo.surveyorName || "Muh. Agung",
          customerName: customerInfo.name || "Unknown Customer",
          phone: customerInfo.phone || "-",
          address: customerInfo.address || "-",
        },
        canvas: {
          walls: walls,
        },
        floorPlan: useCanvasStore.getState().floorPlan,
        rab: {
          materials: materialsList,
          grandTotal: grandTotal,
        },
        materialPrices: materialPrices,
        previewImage: previewImage,
      };

      const projectName = `Proyek ${customerInfo.name || "Baru"} - ${new Date().toLocaleDateString("id-ID")}`;

      if (!company?.id) {
        throw new Error("You must be logged in to a company to save projects.");
      }

      const savedData = await saveProjectToDatabase(
        projectName,
        projectData,
        company.id,
        projectId,
      );

      if (savedData && savedData.length > 0) {
        setProjectId(savedData[0].id);
      }

      alert("Project saved successfully!");
    } catch (error) {
      alert("Failed to save project: " + error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExport = () => {
    if (!wallEditorRef.current) return;
    const stage = wallEditorRef.current.getStage();
    if (!stage) return;

    const dataURL = stage.toDataURL({ pixelRatio: 2 });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const padding = 40;
      const rowHeight = 30;
      const headerHeight = 60;
      const footerHeight =
        headerHeight + (products.length + 2) * rowHeight + padding * 2;

      canvas.width = img.width;
      canvas.height = img.height + footerHeight;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);

      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, img.height);
      ctx.lineTo(canvas.width, img.height);
      ctx.stroke();

      ctx.fillStyle = "#1e293b";
      ctx.font = "bold 24px Arial";
      ctx.fillText("Bill of Materials", padding, img.height + padding + 20);

      ctx.font = "16px Arial";
      ctx.fillStyle = "#64748b";
      ctx.fillText(
        `Total Wall Area: ${Math.ceil(totals.totalArea)} m²`,
        padding,
        img.height + padding + 55,
      );
      ctx.fillText(
        `Total Design Area: ${Math.ceil(totals.totalDesignArea)} m²`,
        padding,
        img.height + padding + 80,
      );

      let currentY = img.height + padding + 120;
      products
        .filter((p: Product) => p.category?.toLowerCase() !== "plafon")
        .forEach((product: Product) => {
          const count = totalProductCounts[product.id] || 0;
          if (count > 0) {
            ctx.fillStyle = "#334155";
            ctx.fillText(product.name, padding, currentY);
            ctx.fillStyle = "#4f46e5";
            const countText = `${count} ${product.countType === "length" ? "btg" : product.countType === "meter" ? "m" : "pcs"}`;
            const metrics = ctx.measureText(countText);
            ctx.fillText(
              countText,
              canvas.width - padding - metrics.width,
              currentY,
            );
            currentY += rowHeight;
          }
        });

      const link = document.createElement("a");
      link.download = `wall-plan-${new Date().getTime()}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    img.src = dataURL;
  };

  return (
    <div className="w-full md:w-[300px] lg:w-[380px] bg-white h-full flex flex-col border-l border-slate-200 relative z-10 overflow-hidden font-sans">
      <UserHeader
        user={user}
        company={company}
        onLogout={handleLogout}
        onSaveClick={() => {
          if (customerInfo.name && customerInfo.surveyorName) {
            handleSaveProject();
          } else {
            setShowSaveModal(true);
          }
        }}
        isSaving={isSaving}
        isClosed={isClosed}
        toggleWallLock={toggleWallLock}
        isWallLocked={isWallLocked}
        interactionMode={interactionMode}
        setInteractionMode={setInteractionMode}
        reset={reset}
        undo={undo}
        past={past}
        isMobile={isMobile}
        isSnapEnabled={isSnapEnabled}
        setIsSnapEnabled={setIsSnapEnabled}
        onMockupClick={() => {
          if (projectId) {
            router.push(`/mockup?id=${projectId}`);
          } else {
            alert("Silahkan simpan project terlebih dahulu!");
          }
        }}
        onDraftClick={() => {
          if (projectId) {
            router.push(`/coloring?id=${projectId}`);
          } else {
            alert("Silahkan simpan project terlebih dahulu!");
          }
        }}
      />

      <div className="flex-1 overflow-y-auto p-4 space-y-6 pb-24 md:pb-8">
        <WallManager
          walls={walls}
          activeWallId={activeWallId}
          addWall={addWall}
          removeWall={removeWall}
          setActiveWall={setActiveWall}
          updateWallName={updateWallName}
          duplicateWall={duplicateWall}
        />
        <CeilingSettingsManager
          activeWall={walls.find((w: any) => w.id === activeWallId)}
          setCeilingPanelWidth={useCanvasStore(
            (state) => state.setCeilingPanelWidth,
          )}
          setCeilingPanelLength={useCanvasStore(
            (state) => state.setCeilingPanelLength,
          )}
          setCeilingPanelDirection={useCanvasStore(
            (state) => state.setCeilingPanelDirection,
          )}
          setCeilingTraps={useCanvasStore((state) => state.setCeilingTraps)}
        />
        <hr className="border-[#E8E8E8]" />
        {/* Actions & Modes */}
        <div className="space-y-4">
          <div className="space-y-2">
            <h3 className="font-medium uppercase text-[10px] tracking-widest">
              Moulding Mode
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setListDrawingType("line")}
                className={`flex py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300 border-[#E5E5E5] border ${listDrawingType === "line" ? "bg-[#E2E2E2] text-[#303030] rounded-[2px] flex text-[.8rem]" : "flex border-[#E5E5E5] py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300 text-[.8rem]"}`}
              >
                <PenLine className="w-[1rem]" /> Lurus
              </button>
              <button
                onClick={() => setListDrawingType("rectangle")}
                className={`flex py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300 border-[#E5E5E5] border ${listDrawingType === "line" ? "text-[#303030] rounded-[2px] flex text-[.8rem]" : "bg-[#E2E2E2] flex border-[#E5E5E5] py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300 text-[.8rem]"}`}
              >
                <Square className="w-[1rem]" /> Kotak
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <hr className="border-[#E8E8E8]" />
          <h3 className="font-medium uppercase text-[10px] tracking-widest">
            Pilih Produk
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {isLoadingProducts ? (
              <div className="p-4 text-center text-xs animate-pulse">
                🔄 Loading...
              </div>
            ) : (
              products
                .filter((p: Product) => p.category?.toLowerCase() !== "plafon")
                .map((product: Product) => (
                  <button
                    key={product.id}
                    onClick={() => {
                      setSelectedProduct(product.id);
                      if (
                        product.countType === "length" ||
                        product.countType === "meter"
                      )
                        setInteractionMode("list");
                      else setInteractionMode("place");
                    }}
                    className={`flex py-2 px-3 rounded-[5px] items-center gap-2 hover:bg-[#E2E2E2] duration-300 border-[#E5E5E5] border flex items-center justify-between transition-all ${selectedProductId === product.id ? "bg-[#F5F5F5] border-[#F5F5F5] text-[#303030]" : "bg-white border-slate-200"}`}
                  >
                    <span className="font-bold text-[10px] font-medium">
                      {product.name}
                    </span>
                    <div
                      className="w-5 h-5 rounded-md border border-white/20"
                      style={{ background: product.color }}
                    />
                  </button>
                ))
            )}
          </div>
        </div>
        <hr className="border-[#E8E8E8]" />

        <div className="space-y-2">
          <h3 className="font-medium uppercase text-[10px] tracking-widest">
            Tambahan
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => setInteractionMode("window")}
              className={`flex items-center gap-2 p-2 rounded-[5px] font-medium text-[.8rem] transition-all border ${interactionMode === "window" ? "bg-[#E5E5E5] border-[#E5E5E5] text-[#303030] rounded-[2px] flex text-[.8rem] gap-2" : "bg-white border-[#E5E5E5] text-slate-600 flex text-[.8rem] gap-2"}`}
            >
              <Grid2x2 className="w-[1rem]" /> Jendela
            </button>
            <button
              onClick={() => setInteractionMode("door")}
              className={`flex items-center gap-2 p-2 rounded-[5px] font-medium text-[.8rem] transition-all border ${interactionMode === "door" ? "bg-[#E5E5E5] border-[#E5E5E5] text-[#303030] rounded-[2px] flex text-[.8rem] gap-2" : "bg-white border-[#E5E5E5] text-slate-600 flex text-[.8rem] gap-2"}`}
            >
              <DoorClosed className="w-[1rem]" /> Pintu
            </button>
            <button
              onClick={() => setInteractionMode("tv")}
              className={`flex items-center gap-2 p-2 rounded-[5px] font-medium text-[.8rem] transition-all border ${interactionMode === "tv" ? "bg-[#E5E5E5] border-[#E5E5E5] text-[#303030] rounded-[2px] flex text-[.8rem] gap-2" : "bg-white border-[#E5E5E5] text-slate-600 flex text-[.8rem] gap-2"}`}
            >
              <Square className="w-[1rem]" /> TV
            </button>
          </div>
        </div>

        <hr className="border-[#E8E8E8]" />
        <div className="flex justify-between items-center gap-4">
          <h3 className="font-medium uppercase text-[10px] tracking-widest">
            Sisaan Bahan (%)
          </h3>
          <input
            type="number"
            value={wastePercentage}
            onChange={(e) => setWastePercentage(Number(e.target.value))}
            className="w-20 p-2 bg-white border border-slate-200 rounded-lg text-center text-sm font-medium outline-none text-[.8rem]"
          />
        </div>

        {/* Bill of Materials View */}
        <div className="space-y-4">
          <hr className="border-[#E8E8E8]" />
          <div className="flex items-center justify-between">
            <h3 className="font-medium uppercase text-[10px] tracking-widest">
              Hitungan Area
            </h3>
            {isCalculating && (
              <span className="text-[10px] text-indigo-500 font-bold animate-pulse italic">
                Calculating...
              </span>
            )}
          </div>

          {!isClosed ? (
            <div className="p-8 bg-white rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="text-2xl">📐</div>
              <p className="text-xs font-medium text-slate-400 leading-relaxed italic">
                Click the wall surface
                <br />
                to begin placing materials
              </p>
            </div>
          ) : (
            <div className="space-y-6 relative">
              <div className="grid grid-cols-2 gap-3">
                <StatCard
                  label="Total Area"
                  value={`${Math.ceil(totals.totalArea)} m²`}
                >
                  <Ruler className="w-[1rem]" />
                </StatCard>

                <StatCard
                  label="Design Area"
                  value={`${Math.ceil(totals.totalDesignArea)} m²`}
                >
                  <Scan className="w-[1rem]" />
                </StatCard>
              </div>

              <hr className="border-[#E8E8E8]" />

              <div
                className={`space-y-6 transition-all ${!user ? "filter blur-md select-none pointer-events-none opacity-40" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-medium uppercase text-[10px] tracking-widest">
                    Total Kebutuhan
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-x-4 gap-y-4">
                  {products
                    .filter(
                      (p: Product) => p.category?.toLowerCase() !== "plafon",
                    )
                    .map((product: Product) => {
                      const count = totalProductCounts[product.id] || 0;
                      if (count === 0) return null;
                      const price = materialPrices[product.id] || 0;
                      return (
                        <div key={product.id} className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-4 text-[.8rem] text-[#303030]">
                            <span>{product.name}</span>
                            <span className="font-bold">
                              {count}{" "}
                              {product.countType === "length"
                                ? "Btg"
                                : product.countType === "meter"
                                  ? "Meter"
                                  : "Pcs"}
                            </span>
                          </div>
                          <div className="flex items-center justify-between border border-[#E5E5E5] rounded-[5px] p-2 bg-white">
                            <span className="text-[.8rem] text-[#303030]">
                              Harga Produk
                            </span>
                            <div className="flex items-center gap-1 text-[.8rem] text-[#303030]">
                              <span>Rp</span>
                              <input
                                type="number"
                                value={price === 0 ? "" : price}
                                onChange={(e) =>
                                  setMaterialPrice(
                                    product.id,
                                    Number(e.target.value),
                                  )
                                }
                                className="w-24 bg-transparent outline-none font-medium p-0"
                                placeholder="0"
                              />
                            </div>
                          </div>
                          <div className="flex justify-end items-center gap-2 text-[.8rem] text-[#303030]">
                            <span>Subtotal</span>
                            <span className="font-bold">
                              Rp {(count * price).toLocaleString("id-ID")}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  {walls.map((w) => {
                    if (w.type === "ceiling" && ceilingPanels[w.id]) {
                      const p = ceilingPanels[w.id];
                      const productId = `ceiling-${w.id}`;
                      const price = materialPrices[productId] || 0;
                      const lisDindingId = `lisDinding-${w.id}`;
                      const lisSikuId = `lisSiku-${w.id}`;
                      const lisDindingPrice = materialPrices[lisDindingId] || 0;
                      const lisSikuPrice = materialPrices[lisSikuId] || 0;
                      const lisDindingCount =
                        p.optimization?.lisDindingSticks || 0;
                      const lisSikuCount = p.optimization?.lisSikuSticks || 0;
                      const hollowCount = p.optimization?.hollowSticks || 0;
                      const hollowId = `hollow-${w.id}`;
                      const hollowPrice = materialPrices[hollowId] || 0;

                      return (
                        <div key={productId} className="flex flex-col gap-1.5">
                          {/* PVC Panel */}
                          {(() => {
                            const breakdown =
                              p.optimization?.panelsByGroup || {};
                            const groups = Object.keys(breakdown);

                            if (groups.length > 0) {
                              // Check whether all groups use the same panel length
                              const uniqueLengths = [
                                ...new Set(
                                  groups.map((g) => {
                                    const m = g.match(/\((\d+)cm\)$/);
                                    return m ? m[1] : null;
                                  }),
                                ),
                              ].filter(Boolean);
                              const multiLength = uniqueLengths.length > 1;

                              return (
                                <>
                                  {groups.map((groupName) => {
                                    const panels = breakdown[groupName];
                                    if (panels <= 0) return null;
                                    // Use a per-group price key when lengths differ
                                    const groupPriceId = multiLength
                                      ? `ceiling-${w.id}-${groupName}`
                                      : productId;
                                    const groupPrice =
                                      materialPrices[groupPriceId] ?? price;
                                    const groupTotal = Math.ceil(
                                      panels * (1 + wastePercentage / 100),
                                    );
                                    return (
                                      <div
                                        key={groupName}
                                        className="flex flex-col gap-1.5"
                                      >
                                        <div className="flex items-center gap-4 text-[.8rem] text-[#303030]">
                                          <span>
                                            Plafon ({groupName}) - {w.name}
                                          </span>
                                          <span className="font-bold">
                                            {groupTotal} Lembar
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between border border-[#E5E5E5] rounded-[5px] p-2 bg-white">
                                          <span className="text-[.8rem] text-[#303030]">
                                            Harga Produk
                                          </span>
                                          <div className="flex items-center gap-1 text-[.8rem] text-[#303030]">
                                            <span>Rp</span>
                                            <input
                                              type="number"
                                              value={
                                                groupPrice === 0
                                                  ? ""
                                                  : groupPrice
                                              }
                                              onChange={(e) =>
                                                setMaterialPrice(
                                                  groupPriceId,
                                                  Number(e.target.value),
                                                )
                                              }
                                              className="w-24 bg-transparent outline-none font-medium p-0"
                                              placeholder="0"
                                            />
                                          </div>
                                        </div>
                                        <div className="flex justify-end items-center gap-2 text-[.8rem] text-[#303030]">
                                          <span>Subtotal</span>
                                          <span className="font-bold">
                                            Rp{" "}
                                            {(
                                              groupTotal * groupPrice
                                            ).toLocaleString("id-ID")}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </>
                              );
                            }

                            // Fallback: no breakdown
                            return (
                              <div className="flex flex-col gap-1.5">
                                <div className="flex items-center gap-4 text-[.8rem] text-[#303030]">
                                  <span>
                                    Plafon {p.length}m ({w.name})
                                  </span>
                                  <span className="font-bold">
                                    {p.count} Lembar
                                  </span>
                                </div>
                                <div className="flex items-center justify-between border border-[#E5E5E5] rounded-[5px] p-2 bg-white">
                                  <span className="text-[.8rem] text-[#303030]">
                                    Harga Produk
                                  </span>
                                  <div className="flex items-center gap-1 text-[.8rem] text-[#303030]">
                                    <span>Rp</span>
                                    <input
                                      type="number"
                                      value={price === 0 ? "" : price}
                                      onChange={(e) =>
                                        setMaterialPrice(
                                          productId,
                                          Number(e.target.value),
                                        )
                                      }
                                      className="w-24 bg-transparent outline-none font-medium p-0"
                                      placeholder="0"
                                    />
                                  </div>
                                </div>
                                <div className="flex justify-end items-center gap-2 text-[.8rem] text-[#303030]">
                                  <span>Subtotal</span>
                                  <span className="font-bold">
                                    Rp{" "}
                                    {(p.count * price).toLocaleString("id-ID")}
                                  </span>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Lis Dinding */}
                          {lisDindingCount > 0 && (
                            <>
                              <div className="flex items-center gap-4 text-[.8rem] text-[#303030] mt-1">
                                <span>Lis Dinding 4m ({w.name})</span>
                                <span className="font-bold">
                                  {lisDindingCount} Batang
                                </span>
                              </div>
                              <div className="flex items-center justify-between border border-[#E5E5E5] rounded-[5px] p-2 bg-white">
                                <span className="text-[.8rem] text-[#303030]">
                                  Harga Produk
                                </span>
                                <div className="flex items-center gap-1 text-[.8rem] text-[#303030]">
                                  <span>Rp</span>
                                  <input
                                    type="number"
                                    value={
                                      lisDindingPrice === 0
                                        ? ""
                                        : lisDindingPrice
                                    }
                                    onChange={(e) =>
                                      setMaterialPrice(
                                        lisDindingId,
                                        Number(e.target.value),
                                      )
                                    }
                                    className="w-24 bg-transparent outline-none font-medium p-0"
                                    placeholder="0"
                                  />
                                </div>
                              </div>
                              <div className="flex justify-end items-center gap-2 text-[.8rem] text-[#303030]">
                                <span>Subtotal</span>
                                <span className="font-bold">
                                  Rp{" "}
                                  {(
                                    lisDindingCount * lisDindingPrice
                                  ).toLocaleString("id-ID")}
                                </span>
                              </div>
                            </>
                          )}

                          {/* Lis Siku */}
                          {lisSikuCount > 0 && (
                            <>
                              <div className="flex items-center gap-4 text-[.8rem] text-[#303030] mt-1">
                                <span>Lis Siku / Drop 4m ({w.name})</span>
                                <span className="font-bold">
                                  {lisSikuCount} Batang
                                </span>
                              </div>
                              <div className="flex items-center justify-between border border-[#E5E5E5] rounded-[5px] p-2 bg-white">
                                <span className="text-[.8rem] text-[#303030]">
                                  Harga Produk
                                </span>
                                <div className="flex items-center gap-1 text-[.8rem] text-[#303030]">
                                  <span>Rp</span>
                                  <input
                                    type="number"
                                    value={
                                      lisSikuPrice === 0 ? "" : lisSikuPrice
                                    }
                                    onChange={(e) =>
                                      setMaterialPrice(
                                        lisSikuId,
                                        Number(e.target.value),
                                      )
                                    }
                                    className="w-24 bg-transparent outline-none font-medium p-0"
                                    placeholder="0"
                                  />
                                </div>
                              </div>
                              <div className="flex justify-end items-center gap-2 text-[.8rem] text-[#303030]">
                                <span>Subtotal</span>
                                <span className="font-bold">
                                  Rp{" "}
                                  {(lisSikuCount * lisSikuPrice).toLocaleString(
                                    "id-ID",
                                  )}
                                </span>
                              </div>
                            </>
                          )}

                          {/* Hollow */}
                          {hollowCount > 0 &&
                            (() => {
                              const bd = p.optimization?.hollowBreakdown;
                              return (
                                <>
                                  <div className="flex items-center gap-4 text-[.8rem] text-[#303030] mt-1">
                                    <span>Hollow 4m ({w.name})</span>
                                    <span className="font-bold">
                                      {hollowCount} Batang
                                    </span>
                                  </div>
                                  {bd && (
                                    <div className="bg-[#F8F8F8] border border-[#E5E5E5] rounded-[5px] p-2 text-[.75rem] text-[#505050] space-y-1">
                                      {/* Main ceiling */}
                                      <div className="font-semibold text-[#303030] text-[.72rem] uppercase tracking-wide mb-0.5">
                                        Plafon Utama
                                      </div>
                                      <div className="flex justify-between">
                                        <span>Perimeter</span>
                                        <span className="font-medium">
                                          {bd.perimeterM.toFixed(2)} m
                                        </span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span>Cross (→)</span>
                                        <span className="font-medium">
                                          {bd.crossWidthM.toFixed(2)} m
                                        </span>
                                      </div>
                                      <div className="flex justify-between">
                                        <span>Cross (↑)</span>
                                        <span className="font-medium">
                                          {bd.crossLengthM.toFixed(2)} m
                                        </span>
                                      </div>
                                      <div className="flex justify-between text-[#303030] font-medium">
                                        <span>Subtotal utama</span>
                                        <span>
                                          {bd.mainCeilingM.toFixed(2)} m
                                        </span>
                                      </div>
                                      {/* Hangers */}
                                      <div className="flex justify-between text-[#888] border-t border-[#E5E5E5] pt-1 mt-0.5">
                                        <span>
                                          Gantungan ({bd.hangerCount} titik ×{" "}
                                          {bd.hangerLengthCm}cm)
                                        </span>
                                        <span>{bd.hangerM.toFixed(2)} m</span>
                                      </div>
                                      {/* Per-drop */}
                                      {(
                                        bd.drops as Array<{
                                          label: string;
                                          frameWidthCm: number;
                                          frameLengthCm: number;
                                          horizontalM: number;
                                          verticalM: number;
                                          dropHangerM: number;
                                          totalM: number;
                                        }>
                                      ).map((d, i) => (
                                        <div
                                          key={i}
                                          className="border-t border-[#E5E5E5] pt-1 mt-0.5 space-y-0.5"
                                        >
                                          <div className="font-semibold text-[#303030] text-[.72rem] uppercase tracking-wide">
                                            {d.label} (
                                            {d.frameWidthCm.toFixed(0)} ×{" "}
                                            {d.frameLengthCm.toFixed(0)} cm)
                                          </div>
                                          <div className="flex justify-between">
                                            <span>Frame atas+bawah</span>
                                            <span className="font-medium">
                                              {d.horizontalM.toFixed(2)} m
                                            </span>
                                          </div>
                                          <div className="flex justify-between">
                                            <span>Fascia/vertikal</span>
                                            <span className="font-medium">
                                              {d.verticalM.toFixed(2)} m
                                            </span>
                                          </div>
                                          <div className="flex justify-between text-[#888]">
                                            <span>Gantungan drop</span>
                                            <span>
                                              {d.dropHangerM.toFixed(2)} m
                                            </span>
                                          </div>
                                          <div className="flex justify-between text-[#303030] font-medium">
                                            <span>Subtotal {d.label}</span>
                                            <span>{d.totalM.toFixed(2)} m</span>
                                          </div>
                                        </div>
                                      ))}
                                      {/* Grand total */}
                                      <div className="flex justify-between border-t border-[#E5E5E5] pt-1 mt-0.5 font-bold text-[#303030]">
                                        <span>Total hollow</span>
                                        <span>
                                          {bd.totalHollowM.toFixed(2)} m
                                        </span>
                                      </div>
                                      <div className="flex justify-between text-[#888]">
                                        <span>Gap / Spacing</span>
                                        <span>
                                          {bd.gapCm} cm →{" "}
                                          {bd.spacingWidthCm.toFixed(1)} ×{" "}
                                          {bd.spacingLengthCm.toFixed(1)} cm
                                        </span>
                                      </div>
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between border border-[#E5E5E5] rounded-[5px] p-2 bg-white">
                                    <span className="text-[.8rem] text-[#303030]">
                                      Harga Produk
                                    </span>
                                    <div className="flex items-center gap-1 text-[.8rem] text-[#303030]">
                                      <span>Rp</span>
                                      <input
                                        type="number"
                                        value={
                                          hollowPrice === 0 ? "" : hollowPrice
                                        }
                                        onChange={(e) =>
                                          setMaterialPrice(
                                            hollowId,
                                            Number(e.target.value),
                                          )
                                        }
                                        className="w-24 bg-transparent outline-none font-medium p-0"
                                        placeholder="0"
                                      />
                                    </div>
                                  </div>
                                  <div className="flex justify-end items-center gap-2 text-[.8rem] text-[#303030]">
                                    <span>Subtotal</span>
                                    <span className="font-bold">
                                      Rp{" "}
                                      {(
                                        hollowCount * hollowPrice
                                      ).toLocaleString("id-ID")}
                                    </span>
                                  </div>
                                </>
                              );
                            })()}
                        </div>
                      );
                    }
                    return null;
                  })}

                  {manualMaterials.map((material, index) => (
                    <div
                      key={material.id}
                      className="flex flex-col gap-1.5 relative"
                    >
                      <div className="flex items-center gap-4 text-[.8rem] text-[#303030]">
                        <input
                          type="text"
                          value={material.name}
                          onChange={(e) => {
                            const newMaterials = [...manualMaterials];
                            newMaterials[index].name = e.target.value;
                            setManualMaterials(newMaterials);
                          }}
                          placeholder="Nama Material"
                          className="flex-1 bg-white border border-[#E5E5E5] rounded px-2 py-1 outline-none focus:border-indigo-400"
                        />
                        <div className="flex items-center gap-1 font-bold">
                          <input
                            type="number"
                            value={
                              material.quantity === 0 ? "" : material.quantity
                            }
                            onChange={(e) => {
                              const newMaterials = [...manualMaterials];
                              newMaterials[index].quantity = Number(
                                e.target.value,
                              );
                              setManualMaterials(newMaterials);
                            }}
                            placeholder="0"
                            className="w-16 bg-white border border-[#E5E5E5] rounded px-2 py-1 outline-none focus:border-indigo-400 text-center"
                          />
                        </div>
                        <button
                          onClick={() =>
                            setManualMaterials(
                              manualMaterials.filter(
                                (m) => m.id !== material.id,
                              ),
                            )
                          }
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between border border-[#E5E5E5] rounded-[5px] p-2 bg-white mt-1">
                        <span className="text-[.8rem] text-[#303030]">
                          Harga Produk
                        </span>
                        <div className="flex items-center gap-1 text-[.8rem] text-[#303030]">
                          <span>Rp</span>
                          <input
                            type="number"
                            value={material.price === 0 ? "" : material.price}
                            onChange={(e) => {
                              const newMaterials = [...manualMaterials];
                              newMaterials[index].price = Number(
                                e.target.value,
                              );
                              setManualMaterials(newMaterials);
                            }}
                            className="w-24 bg-transparent outline-none font-medium p-0"
                            placeholder="0"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end items-center gap-2 text-[.8rem] text-[#303030]">
                        <span>Subtotal</span>
                        <span className="font-bold">
                          Rp{" "}
                          {(material.quantity * material.price).toLocaleString(
                            "id-ID",
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <button
                    onClick={() => {
                      setManualMaterials([
                        ...manualMaterials,
                        {
                          id: `manual-${Date.now()}`,
                          name: "",
                          quantity: 1,
                          price: 0,
                        },
                      ]);
                    }}
                    className="px-3 py-[.4rem] rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
                    title="Tambah Material Manual"
                  >
                    <Plus className="w-[.8rem]" />
                  </button>
                </div>

                {totals.grandTotalPrice > 0 && (
                  <div className="mt-4 flex items-center justify-between gap-4">
                    <div className="flex flex-col w-[120px]">
                      <span className="text-[.8rem] font-bold text-[#303030]">
                        Total Harga
                      </span>
                      <span className="text-[.8rem] text-[#707070]">
                        Sisa Bahan {wastePercentage}%
                      </span>
                    </div>
                    <div className="flex-1 flex items-center border border-[#E5E5E5] rounded-[5px] p-2 bg-white">
                      <span className="text-[.8rem] font-bold text-[#303030]">
                        Rp {totals.grandTotalPrice.toLocaleString("id-ID")}
                      </span>
                    </div>
                  </div>
                )}
                <hr className="border-[#E8E8E8]" />

                <div className="space-y-4">
                  <h3 className="font-medium uppercase text-[10px] tracking-widest">
                    Detail Kebutuhan
                  </h3>
                  {walls.map((wall, wallIdx) => {
                    const metrics = wallMetrics[wallIdx];
                    if (!metrics) return null;

                    const isCeiling = wall.type === "ceiling";
                    const ceilingData = isCeiling
                      ? ceilingPanels[wall.id]
                      : null;
                    const wallHasContent =
                      Object.values(metrics.productAreas || {}).some(
                        (a: any) => a > 0,
                      ) ||
                      Object.values(metrics.productLengths || {}).some(
                        (l: any) => l > 0,
                      ) ||
                      (ceilingData && ceilingData.count > 0);

                    return (
                      <div
                        key={wall.id}
                        className="bg-white rounded-xl border border-[#E5E5E5] flex"
                      >
                        <div className="w-16 flex justify-center pt-4">
                          <span className="text-4xl font-bold text-[#303030]">
                            {wallIdx + 1}
                          </span>
                        </div>
                        <div className="flex-1 pr-4">
                          {wallHasContent ? (
                            <div className="flex flex-col">
                              {products
                                .filter(
                                  (p: Product) =>
                                    p.category?.toLowerCase() !== "plafon",
                                )
                                .map((product: Product) => {
                                  const area =
                                    metrics.productAreas[product.id] || 0;
                                  const length =
                                    metrics.productLengths[product.id] || 0;
                                  if (area === 0 && length === 0) return null;

                                  const val =
                                    product.countType === "length" ||
                                    product.countType === "meter"
                                      ? length
                                      : area;
                                  const unit =
                                    product.countType === "length" ||
                                    product.countType === "meter"
                                      ? "m"
                                      : "m²";
                                  const formattedVal = val
                                    .toFixed(2)
                                    .replace(/\.00$/, "");

                                  return (
                                    <div
                                      key={product.id}
                                      className="flex justify-between items-center py-4 border-b border-[#E5E5E5] last:border-0"
                                    >
                                      <div className="flex flex-col gap-1">
                                        <span className="text-[#A3A3A3] text-[.8rem]">
                                          {product.name}
                                        </span>
                                        <span className="text-[#303030] text-[.8rem] font-bold">
                                          {formattedVal} {unit}
                                        </span>
                                      </div>
                                      <div className="text-[#303030] text-[.8rem] font-bold">
                                        {formattedVal} {unit}
                                      </div>
                                    </div>
                                  );
                                })}

                              {/* Ceiling panel breakdown rows per group */}
                              {ceilingData && ceilingData.optimization && (
                                <>
                                  <div className="flex justify-between items-center py-3 border-t border-[#E5E5E5]">
                                    <div className="flex flex-col gap-0.5">
                                      <span className="text-[#A3A3A3] text-[.8rem]">
                                        Luas Flat
                                      </span>
                                    </div>
                                    <div className="text-[#303030] text-[.8rem] font-bold">
                                      {ceilingData.optimization.luasFlatSqM.toFixed(
                                        2,
                                      )}{" "}
                                      m²
                                    </div>
                                  </div>
                                  {ceilingData.optimization.luasDropSqM > 0 && (
                                    <div className="flex justify-between items-center py-3 border-t border-[#E5E5E5]">
                                      <div className="flex flex-col gap-0.5">
                                        <span className="text-[#A3A3A3] text-[.8rem]">
                                          Luas Drop
                                        </span>
                                      </div>
                                      <div className="text-[#303030] text-[.8rem] font-bold">
                                        {ceilingData.optimization.luasDropSqM.toFixed(
                                          2,
                                        )}{" "}
                                        m²
                                      </div>
                                    </div>
                                  )}
                                  <div className="flex justify-between items-center py-3 border-t border-[#E5E5E5]">
                                    <div className="flex flex-col gap-0.5">
                                      <span className="text-[#A3A3A3] text-[.8rem]">
                                        Lis Dinding (4m)
                                      </span>
                                    </div>
                                    <div className="text-[#303030] text-[.8rem] font-bold">
                                      {
                                        ceilingData.optimization
                                          .lisDindingSticks
                                      }{" "}
                                      btg
                                    </div>
                                  </div>
                                  {ceilingData.optimization.lisSikuSticks >
                                    0 && (
                                    <div className="flex justify-between items-center py-3 border-t border-[#E5E5E5]">
                                      <div className="flex flex-col gap-0.5">
                                        <span className="text-[#A3A3A3] text-[.8rem]">
                                          Lis Siku / Drop (4m)
                                        </span>
                                      </div>
                                      <div className="text-[#303030] text-[.8rem] font-bold">
                                        {ceilingData.optimization.lisSikuSticks}{" "}
                                        btg
                                      </div>
                                    </div>
                                  )}
                                  {ceilingData.optimization.hollowSticks > 0 &&
                                    (() => {
                                      const bd =
                                        ceilingData.optimization
                                          .hollowBreakdown;
                                      return (
                                        <div className="py-3 border-t border-[#E5E5E5]">
                                          <div className="flex justify-between items-center mb-1">
                                            <span className="text-[#A3A3A3] text-[.8rem]">
                                              Hollow (4m)
                                            </span>
                                            <div className="text-[#303030] text-[.8rem] font-bold">
                                              {
                                                ceilingData.optimization
                                                  .hollowSticks
                                              }{" "}
                                              btg
                                            </div>
                                          </div>
                                          {bd && (
                                            <div className="text-[.72rem] text-[#888] space-y-0.5 mt-1">
                                              <div className="text-[#505050] font-semibold uppercase tracking-wide text-[.68rem]">
                                                Plafon Utama
                                              </div>
                                              <div className="flex justify-between">
                                                <span>Perimeter</span>
                                                <span>
                                                  {bd.perimeterM.toFixed(2)} m
                                                </span>
                                              </div>
                                              <div className="flex justify-between">
                                                <span>Cross (→)</span>
                                                <span>
                                                  {bd.crossWidthM.toFixed(2)} m
                                                </span>
                                              </div>
                                              <div className="flex justify-between">
                                                <span>Cross (↑)</span>
                                                <span>
                                                  {bd.crossLengthM.toFixed(2)} m
                                                </span>
                                              </div>
                                              <div className="flex justify-between font-medium text-[#505050]">
                                                <span>Subtotal utama</span>
                                                <span>
                                                  {bd.mainCeilingM.toFixed(2)} m
                                                </span>
                                              </div>
                                              <div className="flex justify-between border-t border-[#EBEBEB] pt-0.5 mt-0.5">
                                                <span>
                                                  Gantungan ({bd.hangerCount} ×{" "}
                                                  {bd.hangerLengthCm}cm)
                                                </span>
                                                <span>
                                                  {bd.hangerM.toFixed(2)} m
                                                </span>
                                              </div>
                                              {(
                                                bd.drops as Array<{
                                                  label: string;
                                                  frameWidthCm: number;
                                                  frameLengthCm: number;
                                                  horizontalM: number;
                                                  verticalM: number;
                                                  dropHangerM: number;
                                                  totalM: number;
                                                }>
                                              ).map((d, i) => (
                                                <div
                                                  key={i}
                                                  className="border-t border-[#EBEBEB] pt-0.5 mt-0.5 space-y-0.5"
                                                >
                                                  <div className="text-[#505050] font-semibold uppercase tracking-wide text-[.68rem]">
                                                    {d.label} (
                                                    {d.frameWidthCm.toFixed(0)}×
                                                    {d.frameLengthCm.toFixed(0)}{" "}
                                                    cm)
                                                  </div>
                                                  <div className="flex justify-between">
                                                    <span>
                                                      Frame atas+bawah
                                                    </span>
                                                    <span>
                                                      {d.horizontalM.toFixed(2)}{" "}
                                                      m
                                                    </span>
                                                  </div>
                                                  <div className="flex justify-between">
                                                    <span>Fascia</span>
                                                    <span>
                                                      {d.verticalM.toFixed(2)} m
                                                    </span>
                                                  </div>
                                                  <div className="flex justify-between">
                                                    <span>Gantungan drop</span>
                                                    <span>
                                                      {d.dropHangerM.toFixed(2)}{" "}
                                                      m
                                                    </span>
                                                  </div>
                                                  <div className="flex justify-between font-medium text-[#505050]">
                                                    <span>Subtotal</span>
                                                    <span>
                                                      {d.totalM.toFixed(2)} m
                                                    </span>
                                                  </div>
                                                </div>
                                              ))}
                                              <div className="flex justify-between border-t border-[#EBEBEB] pt-0.5 mt-0.5 font-bold text-[#303030]">
                                                <span>Total</span>
                                                <span>
                                                  {bd.totalHollowM.toFixed(2)} m
                                                </span>
                                              </div>
                                              <div className="flex justify-between">
                                                <span>Spacing</span>
                                                <span>
                                                  {bd.spacingWidthCm.toFixed(1)}{" "}
                                                  ×{" "}
                                                  {bd.spacingLengthCm.toFixed(
                                                    1,
                                                  )}{" "}
                                                  cm
                                                </span>
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })()}

                                  {!wall.ceilingTraps ||
                                  wall.ceilingTraps.length === 0 ? (
                                    <div className="py-3 border-t border-[#E5E5E5]">
                                      <div className="flex justify-between items-center mb-2">
                                        <span className="text-[#00A2E8] font-bold text-[10px]">
                                          PLAFON UTAMA
                                        </span>
                                        <span className="text-[#2ECC71] font-bold text-[10px]">
                                          {(
                                            100 -
                                            ceilingData.optimization
                                              .wastePercentage
                                          ).toFixed(1)}
                                          % Efisien
                                        </span>
                                      </div>
                                      <div className="flex justify-between items-center mb-1">
                                        <span className="text-[#A3A3A3] text-[.8rem]">
                                          Papan {ceilingData.panelLength}m
                                        </span>
                                        <div className="text-[#303030] text-[.8rem] font-bold">
                                          {ceilingData.count} btg
                                        </div>
                                      </div>
                                      <div className="flex justify-between items-center">
                                        <span className="text-[#A3A3A3] text-[.8rem]">
                                          Total Sampah (Waste)
                                        </span>
                                        <div className="text-[#E74C3C] text-[.8rem] font-bold">
                                          {(
                                            ceilingData.optimization
                                              .totalWasteCm / 100
                                          ).toFixed(2)}
                                          m
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      {/* Bagian Luar (Flat Utama) */}
                                      <div className="py-3 border-t border-[#E5E5E5]">
                                        <div className="flex justify-between items-center mb-2">
                                          <span className="text-[#00A2E8] font-bold text-[10px]">
                                            BAGIAN LUAR (FLAT UTAMA)
                                          </span>
                                          <span className="text-[#FF9900] font-bold text-[10px]">
                                            {(
                                              100 -
                                              ceilingData.optimization
                                                .wasteOuter
                                            ).toFixed(1)}
                                            % Efisien
                                          </span>
                                        </div>
                                        <div className="flex justify-between items-center mb-1">
                                          <span className="text-[#A3A3A3] text-[.8rem]">
                                            Papan {ceilingData.panelLength}m
                                          </span>
                                          <div className="text-[#303030] text-[.8rem] font-bold">
                                            {
                                              ceilingData.optimization
                                                .outerPanels
                                            }{" "}
                                            btg
                                          </div>
                                        </div>
                                        <div className="flex justify-between items-center">
                                          <span className="text-[#A3A3A3] text-[.8rem]">
                                            Total Sampah (Waste)
                                          </span>
                                          <div className="text-[#E74C3C] text-[.8rem] font-bold">
                                            {(
                                              ceilingData.optimization
                                                .outerPanels *
                                              ceilingData.panelLength *
                                              (ceilingData.optimization
                                                .wasteOuter /
                                                100)
                                            ).toFixed(2)}
                                            m
                                          </div>
                                        </div>
                                      </div>

                                      {/* Bagian Dalam (Drop/Trap) */}
                                      {ceilingData.optimization.innerPanels >
                                        0 && (
                                        <div className="py-3 border-t border-[#E5E5E5]">
                                          <div className="flex justify-between items-center mb-2">
                                            <span className="text-[#FF9900] font-bold text-[10px]">
                                              BAGIAN DALAM (DROP/TRAP)
                                            </span>
                                            <span className="text-[#2ECC71] font-bold text-[10px]">
                                              {(
                                                100 -
                                                ceilingData.optimization
                                                  .wasteInner
                                              ).toFixed(1)}
                                              % Efisien
                                            </span>
                                          </div>
                                          <div className="flex justify-between items-center mb-1">
                                            <span className="text-[#A3A3A3] text-[.8rem]">
                                              Papan {ceilingData.panelLength}m
                                            </span>
                                            <div className="text-[#303030] text-[.8rem] font-bold">
                                              {
                                                ceilingData.optimization
                                                  .innerPanels
                                              }{" "}
                                              btg
                                            </div>
                                          </div>
                                          <div className="flex justify-between items-center">
                                            <span className="text-[#A3A3A3] text-[.8rem]">
                                              Total Sampah (Waste)
                                            </span>
                                            <div className="text-[#E74C3C] text-[.8rem] font-bold">
                                              {(
                                                ceilingData.optimization
                                                  .innerPanels *
                                                ceilingData.panelLength *
                                                (ceilingData.optimization
                                                  .wasteInner /
                                                  100)
                                              ).toFixed(2)}
                                              m
                                            </div>
                                          </div>
                                        </div>
                                      )}
                                    </>
                                  )}
                                </>
                              )}
                            </div>
                          ) : (
                            <div className="py-4 text-[.8rem] text-[#A3A3A3]">
                              Tidak ada material
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Center-aligned overlay for non-logged in users */}
              {!user && (
                <div className="absolute top-[80px] left-0 right-0 bottom-0 flex flex-col items-center justify-start pt-16 px-4 bg-white/40 backdrop-blur-[1px] rounded-xl z-20 pointer-events-auto">
                  <div className="bg-white/95 p-6 rounded-xl border border-slate-200 shadow-xl flex flex-col items-center gap-4 text-center max-w-[280px] w-full">
                    <div className="w-12 h-12 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600 text-xl font-bold shadow-inner animate-pulse">
                      🔒
                    </div>
                    <p className="text-xs font-bold text-slate-700 leading-relaxed">
                      Silakan login terlebih dahulu untuk melihat hasil
                      perhitungan kebutuhan material dan harga secara detail.
                    </p>
                    <Link
                      href="/login"
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2.5 px-4 rounded-lg transition-all text-center shadow-md shadow-indigo-200 active:scale-95"
                    >
                      Login Sekarang
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-4">
          <hr className="border-[#E8E8E8] mb-4" />
          <h3 className="font-medium uppercase text-[10px] tracking-widest mb-3">
            Export
          </h3>
          <div className="grid grid-cols-3 gap-3">
            <button
              onClick={() => {
                if (!company?.logo_url) {
                  alert("Upload logo first!");
                  return;
                }
                setPdfType("rab");
                setShowPdfModal(true);
              }}
              disabled={!isClosed || !user}
              className="flex items-center gap-3 p-3 bg-white border border-[#E5E5E5] rounded-md active:scale-95 disabled:opacity-50 transition-transform hover:bg-gray-50"
            >
              <FileText className="w-4 h-4 text-[#303030]" />
              <span className="text-[.8rem] text-[#303030]">RAB</span>
            </button>

            <button
              onClick={handleExport}
              disabled={!isClosed || !user}
              className="flex items-center gap-3 p-3 bg-white border border-[#E5E5E5] rounded-md active:scale-95 disabled:opacity-50 transition-transform hover:bg-gray-50"
            >
              <Grid className="w-4 h-4 text-[#303030]" />
              <span className="text-[.8rem] text-[#303030]">Desain</span>
            </button>
            <button
              onClick={() => {
                setPdfType("penawaran");
                setShowPdfModal(true);
              }}
              disabled={!isClosed || !user}
              className="flex items-center gap-3 p-3 bg-white border border-[#E5E5E5] rounded-md active:scale-95 disabled:opacity-50 transition-transform hover:bg-gray-50"
            >
              <HandCoins className="w-4 h-4 text-[#303030]" />
              <span className="text-[.8rem] text-[#303030]">Penawaran</span>
            </button>
          </div>
        </div>
      </div>

      {/* Save Project Modal */}
      <SaveProjectModal
        isOpen={showSaveModal}
        onClose={() => setShowSaveModal(false)}
        customerInfo={customerInfo}
        setCustomerInfo={setCustomerInfo}
        onSave={handleSaveProject}
        isSaving={isSaving}
      />

      {/* Customer Info Modal for PDF Generation */}
      <CustomerInfoModal
        isOpen={showPdfModal}
        onClose={() => setShowPdfModal(false)}
        customerInfo={customerInfo}
        setCustomerInfo={setCustomerInfo}
        onGenerate={async () => {
          try {
            const wallImages: string[] = [];
            const stage = wallEditorRef.current?.getStage();

            if (stage && walls.length > 0) {
              const store = useCanvasStore.getState();
              const originalActiveId = activeWallId;

              for (const wall of walls) {
                store.setActiveWall(wall.id);
                // Wait for React to re-render the new wall + Konva to repaint
                await new Promise((r) => setTimeout(r, 500));
                stage.draw();
                await new Promise((r) => setTimeout(r, 200));
                try {
                  wallImages.push(
                    stage.toDataURL({ pixelRatio: 1.5, mimeType: "image/png" }),
                  );
                } catch {
                  wallImages.push("");
                }
              }

              // Restore original active wall
              store.setActiveWall(originalActiveId ?? walls[0]?.id ?? "");
              await new Promise((r) => setTimeout(r, 100));
            }

            if (pdfType === "penawaran") {
              await generatePenawaran(
                walls,
                customerInfo,
                wastePercentage,
                wallMetrics,
                totalProductCounts,
                materialPrices,
                products,
                company?.logo_url,
                wallImages,
                company?.name,
                ceilingPanels,
                manualMaterials,
              );
            } else {
              await generateRAB(
                walls,
                customerInfo,
                wastePercentage,
                wallMetrics,
                totalProductCounts,
                materialPrices,
                products,
                company?.logo_url,
                wallImages,
                company?.name,
                ceilingPanels,
                manualMaterials,
              );
            }
          } catch (e) {
            alert("PDF Error: " + e);
          }
        }}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: React.ReactNode;
}) {
  return (
    <div className="p-3 bg-white rounded-xl border border-slate-200 flex items-center gap-3">
      <span className="text-xl flex items-center justify-center">
        {children}
      </span>
      <div>
        <div className="text-[.8rem] text-[#B0B0B0]">{label}</div>
        <div className="text-[.8rem] text-[#303030] font-bold">{value}</div>
      </div>
    </div>
  );
}
