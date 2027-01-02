"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import ProtectedRoute from "../components/ProtectedRoute";
import {
  Upload,
  Box,
  CheckCircle,
  AlertCircle,
  Image as ImageIcon,
  Pencil,
  X,
} from "lucide-react";

type FurnitureRecord = {
  id: string;
  name: string;
  category: string;
  width_meters: number;
  length_meters: number;
  height_meters: number;
  thumbnail_url: string;
  model_url: string;
  elevation_url?: string | null;
};

async function convertImageToWebP(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas context unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Failed to convert image to WebP"));
        },
        "image/webp",
        0.85,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image for conversion"));
    };
    img.src = url;
  });
}

// Values match the `type` field of FloorPlanFurniture
const CATEGORIES = [
  { value: "bed", label: "Bed" },
  { value: "sofa", label: "Sofa" },
  { value: "table", label: "Table (Meja)" },
  { value: "wardrobe", label: "Wardrobe (Lemari)" },
  { value: "carpet", label: "Karpet" },
  { value: "plant", label: "Tanaman" },
];

const EMPTY_FORM = {
  name: "",
  category: "",
  widthMeters: "",
  lengthMeters: "",
  heightMeters: "",
};

const DIMENSIONS = [
  { key: "widthMeters", label: "Width (m)", placeholder: "1.6" },
  { key: "lengthMeters", label: "Length (m)", placeholder: "2.0" },
  { key: "heightMeters", label: "Height (m)", placeholder: "0.5" },
] as const;

const INPUT_CLASS =
  "w-full p-3 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-[#7B6DED]/20 focus:border-[#7B6DED] outline-none transition-all bg-white";

const DROPZONE_CLASS =
  "border-2 border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center gap-2 bg-slate-50 hover:bg-slate-100/80 transition-colors cursor-pointer text-slate-500 hover:text-slate-700 hover:border-slate-300";

export default function AddForniture() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingItem, setEditingItem] = useState<FurnitureRecord | null>(null);
  const [items, setItems] = useState<FurnitureRecord[]>([]);
  const [isLoadingItems, setIsLoadingItems] = useState(true);

  const [thumbnail, setThumbnail] = useState<{
    file: File;
    preview: string;
  } | null>(null);
  const [elevationImage, setElevationImage] = useState<{
    file: File;
    preview: string;
  } | null>(null);
  const [model, setModel] = useState<File | null>(null);
  const [status, setStatus] = useState<{
    type: "success" | "error" | null;
    message: string;
  }>({ type: null, message: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  const elevationInputRef = useRef<HTMLInputElement>(null);
  const modelInputRef = useRef<HTMLInputElement>(null);
  const formTopRef = useRef<HTMLDivElement>(null);

  const fetchItems = useCallback(async () => {
    setIsLoadingItems(true);
    try {
      const res = await fetch("/api/furniture");
      const json = await res.json();
      if (res.ok && Array.isArray(json?.data)) {
        setItems(json.data);
      }
    } catch {
      // ignore fetch error silently
    } finally {
      setIsLoadingItems(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // Free the preview URLs when they change or the page closes
  useEffect(() => {
    return () => {
      if (thumbnail) URL.revokeObjectURL(thumbnail.preview);
    };
  }, [thumbnail]);

  useEffect(() => {
    return () => {
      if (elevationImage) URL.revokeObjectURL(elevationImage.preview);
    };
  }, [elevationImage]);

  const updateField = (key: keyof typeof EMPTY_FORM, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const resetForm = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setThumbnail(null);
    setElevationImage(null);
    setModel(null);
  };

  const handleSelectItem = (item: FurnitureRecord) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      category: item.category,
      widthMeters: String(item.width_meters),
      lengthMeters: String(item.length_meters),
      heightMeters: String(item.height_meters),
    });
    setThumbnail(null);
    setElevationImage(null);
    setModel(null);
    setStatus({ type: null, message: "" });
    formTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleThumbnailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setStatus({ type: "error", message: "Thumbnail exceeds the 2MB limit." });
      return;
    }

    setStatus({ type: null, message: "" });
    setThumbnail({ file, preview: URL.createObjectURL(file) });
  };

  const handleElevationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setStatus({
        type: "error",
        message: "2D view image exceeds the 2MB limit.",
      });
      return;
    }

    setStatus({ type: null, message: "" });
    setElevationImage({ file, preview: URL.createObjectURL(file) });
  };

  const handleModelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".glb")) {
      setStatus({ type: "error", message: "Please select a .glb file." });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setStatus({ type: "error", message: "3D model exceeds the 10MB limit." });
      return;
    }

    setStatus({ type: null, message: "" });
    setModel(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!editingItem && !thumbnail) {
      setStatus({ type: "error", message: "Please select a thumbnail image." });
      return;
    }
    if (!editingItem && !model) {
      setStatus({
        type: "error",
        message: "Please select a .glb 3D model file.",
      });
      return;
    }

    setIsSubmitting(true);
    setStatus({ type: null, message: "" });

    try {
      const formData = new FormData();
      if (editingItem) {
        formData.append("id", editingItem.id);
      }
      formData.append("name", form.name.trim());
      formData.append("category", form.category);
      formData.append("widthMeters", form.widthMeters);
      formData.append("lengthMeters", form.lengthMeters);
      formData.append("heightMeters", form.heightMeters);

      if (thumbnail) {
        const webpBlob = await convertImageToWebP(thumbnail.file);
        formData.append(
          "thumbnail",
          new File([webpBlob], "thumbnail.webp", { type: "image/webp" }),
        );
      }
      if (elevationImage) {
        const webpBlob = await convertImageToWebP(elevationImage.file);
        formData.append(
          "elevationImage",
          new File([webpBlob], "elevation.webp", { type: "image/webp" }),
        );
      }
      if (model) {
        formData.append("model", model);
      }

      const res = await fetch("/api/furniture", {
        method: editingItem ? "PATCH" : "POST",
        body: formData,
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result?.error || "Failed to save furniture.");
      }

      setStatus({
        type: "success",
        message: editingItem
          ? `"${form.name}" updated!`
          : `"${form.name}" saved to catalog!`,
      });
      resetForm();
      await fetchItems();
    } catch (err: any) {
      setStatus({
        type: "error",
        message: err?.message || "Failed to save furniture.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeThumbPreview =
    thumbnail?.preview || editingItem?.thumbnail_url || null;
  const activeElevPreview =
    elevationImage?.preview || editingItem?.elevation_url || null;

  return (
    <ProtectedRoute>
      <div className="flex flex-col h-full bg-slate-50 p-6 md:p-10 overflow-y-auto">
        <div ref={formTopRef} className="max-w-4xl mx-auto w-full pb-20">
          <div className="mb-8 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-800">
                {editingItem
                  ? `Edit: ${editingItem.name}`
                  : "Upload Project Furniture"}
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                {editingItem
                  ? "Update details, replace files, or upload the 2D front-view image."
                  : "Add new furniture to the catalog for your 2D floor plan, Design Editor, and 3D view."}
              </p>
            </div>
            {editingItem && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-100 flex items-center gap-1.5 shrink-0"
              >
                <X className="w-4 h-4" />
                Cancel Edit
              </button>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 md:p-8 flex flex-col gap-6"
          >
            {status.type && (
              <div
                className={`p-4 rounded-xl flex items-center gap-3 text-sm font-medium ${status.type === "success" ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-rose-50 text-rose-700 border border-rose-100"}`}
              >
                {status.type === "success" ? (
                  <CheckCircle className="w-5 h-5 shrink-0" />
                ) : (
                  <AlertCircle className="w-5 h-5 shrink-0" />
                )}
                {status.message}
              </div>
            )}

            {/* Name & Category */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Furniture Name
                </span>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  placeholder="e.g. Queen Bed"
                  className={INPUT_CLASS}
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Category
                </span>
                <select
                  required
                  value={form.category}
                  onChange={(e) => updateField("category", e.target.value)}
                  className={`${INPUT_CLASS} appearance-none`}
                >
                  <option value="" disabled>
                    -- Choose a category --
                  </option>
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Dimensions */}
            <div className="grid grid-cols-3 gap-4">
              {DIMENSIONS.map((d) => (
                <label key={d.key} className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-700">
                    {d.label}
                  </span>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={form[d.key]}
                    onChange={(e) => updateField(d.key, e.target.value)}
                    placeholder={d.placeholder}
                    className={INPUT_CLASS}
                  />
                </label>
              ))}
            </div>

            {/* Thumbnail, 2D View & 3D Model */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Thumbnail */}
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Thumbnail
                </span>
                {activeThumbPreview ? (
                  <div className="relative h-44 rounded-xl overflow-hidden border border-slate-200 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeThumbPreview}
                      alt="Thumbnail preview"
                      className="w-full h-full object-contain bg-slate-50"
                    />
                    <button
                      type="button"
                      onClick={() => thumbnailInputRef.current?.click()}
                      title="Change image"
                      className="absolute bottom-2 right-2 bg-black/65 text-white text-[11px] px-2.5 py-1 rounded-lg hover:bg-black/85"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => thumbnailInputRef.current?.click()}
                    className={`${DROPZONE_CLASS} h-44`}
                  >
                    <Upload className="w-6 h-6 text-slate-400" />
                    <span className="text-xs font-medium">
                      Upload Thumbnail
                    </span>
                  </button>
                )}
                <p className="text-xs text-slate-500 mt-1">
                  PNG, JPG or WebP (max. 2MB)
                </p>
                <input
                  type="file"
                  ref={thumbnailInputRef}
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleThumbnailChange}
                />
              </div>

              {/* 2D View (Front Elevation) */}
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  2D View (Front Elevation)
                </span>
                {activeElevPreview ? (
                  <div className="relative h-44 rounded-xl overflow-hidden border border-[#7B6DED]/40 shadow-sm bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeElevPreview}
                      alt="2D elevation preview"
                      className="w-full h-full object-contain p-2"
                    />
                    <button
                      type="button"
                      onClick={() => elevationInputRef.current?.click()}
                      title="Change 2D view image"
                      className="absolute bottom-2 right-2 bg-[#7B6DED] text-white text-[11px] px-2.5 py-1 rounded-lg hover:bg-[#6A5ED4]"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => elevationInputRef.current?.click()}
                    className={`${DROPZONE_CLASS} h-44`}
                  >
                    <ImageIcon className="w-6 h-6 text-slate-400" />
                    <span className="text-xs font-medium">Upload 2D View</span>
                  </button>
                )}
                <p className="text-xs text-slate-500 mt-1">
                  Transparent PNG recommended (max. 2MB)
                </p>
                <input
                  type="file"
                  ref={elevationInputRef}
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleElevationChange}
                />
              </div>

              {/* 3D Model */}
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  3D Model {editingItem ? "(Optional)" : ""}
                </span>
                {model ? (
                  <div className="relative h-44 rounded-xl border border-slate-200 shadow-sm flex flex-col items-center justify-center gap-2 px-4">
                    <Box className="w-8 h-8 text-[#7B6DED]" />
                    <span className="text-xs font-medium text-slate-700 max-w-full truncate">
                      {model.name}
                    </span>
                    <span className="text-xs text-slate-400">
                      {(model.size / 1024 / 1024).toFixed(2)} MB
                    </span>
                    <button
                      type="button"
                      onClick={() => setModel(null)}
                      title="Remove model"
                      className="absolute top-2 right-2 bg-black/60 text-white w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/90 shadow-sm"
                    >
                      &times;
                    </button>
                  </div>
                ) : editingItem ? (
                  <button
                    type="button"
                    onClick={() => modelInputRef.current?.click()}
                    className={`${DROPZONE_CLASS} h-44`}
                  >
                    <Box className="w-6 h-6 text-[#7B6DED]" />
                    <span className="text-xs font-medium text-slate-600">
                      Current .glb saved
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Click to replace
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => modelInputRef.current?.click()}
                    className={`${DROPZONE_CLASS} h-44`}
                  >
                    <Box className="w-6 h-6 text-slate-400" />
                    <span className="text-xs font-medium">Upload 3D Model</span>
                  </button>
                )}
                <p className="text-xs text-slate-500 mt-1">
                  GLB only (max. 10MB)
                </p>
                <input
                  type="file"
                  ref={modelInputRef}
                  accept=".glb"
                  className="hidden"
                  onChange={handleModelChange}
                />
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-[#7B6DED] hover:bg-[#6A5ED4] disabled:opacity-60 text-white py-3.5 rounded-xl font-medium transition-colors flex items-center justify-center gap-2 mt-2 shadow-sm shadow-[#7B6DED]/20"
            >
              <Upload className="w-5 h-5" />
              {isSubmitting
                ? "Saving..."
                : editingItem
                  ? "Save Changes"
                  : "Upload Furniture"}
            </button>
          </form>

          {/* Uploaded Furniture List */}
          <div className="mt-10">
            <h2 className="text-lg font-bold text-slate-800 mb-1">
              Uploaded Furniture ({items.length})
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Click any furniture item to edit its details or upload its 2D view
              image.
            </p>

            {isLoadingItems ? (
              <div className="text-sm text-slate-400 py-8 text-center">
                Loading furniture...
              </div>
            ) : items.length === 0 ? (
              <div className="text-sm text-slate-400 py-8 text-center bg-white rounded-2xl border border-slate-200">
                No furniture uploaded yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {items.map((item) => {
                  const isSelected = editingItem?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className={`text-left bg-white rounded-xl border p-2.5 transition-all hover:shadow-md group ${
                        isSelected
                          ? "border-[#7B6DED] ring-2 ring-[#7B6DED]/25"
                          : "border-slate-200 hover:border-[#7B6DED]/50"
                      }`}
                    >
                      <div className="relative aspect-square rounded-lg bg-slate-50 overflow-hidden mb-2 border border-slate-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.thumbnail_url}
                          alt={item.name}
                          className="w-full h-full object-contain p-1"
                        />
                        {item.elevation_url && (
                          <span className="absolute top-1.5 left-1.5 bg-emerald-600 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded">
                            2D
                          </span>
                        )}
                        <span className="absolute top-1.5 right-1.5 bg-white/90 text-slate-600 p-1 rounded-md opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
                          <Pencil className="w-3 h-3" />
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-800 truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500 capitalize">
                        {item.category}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {item.width_meters}×{item.length_meters}×
                        {item.height_meters}m
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}
