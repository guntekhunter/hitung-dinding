"use client";

import { useState, useEffect, useRef } from "react";
import ProtectedRoute from "../components/ProtectedRoute";
import { Upload, Box, CheckCircle, AlertCircle } from "lucide-react";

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
        0.85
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
  const [thumbnail, setThumbnail] = useState<{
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
  const modelInputRef = useRef<HTMLInputElement>(null);

  // Free the preview URL when the thumbnail changes or the page closes
  useEffect(() => {
    return () => {
      if (thumbnail) URL.revokeObjectURL(thumbnail.preview);
    };
  }, [thumbnail]);

  const updateField = (key: keyof typeof EMPTY_FORM, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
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

    if (!thumbnail) {
      setStatus({ type: "error", message: "Please select a thumbnail image." });
      return;
    }
    if (!model) {
      setStatus({ type: "error", message: "Please select a .glb 3D model file." });
      return;
    }

    setIsSubmitting(true);
    setStatus({ type: null, message: "" });

    try {
      // Convert thumbnail to WebP before sending to API
      const webpBlob = await convertImageToWebP(thumbnail.file);
      const formData = new FormData();
      formData.append("name", form.name.trim());
      formData.append("category", form.category);
      formData.append("widthMeters", form.widthMeters);
      formData.append("lengthMeters", form.lengthMeters);
      formData.append("heightMeters", form.heightMeters);
      formData.append("thumbnail", new File([webpBlob], "thumbnail.webp", { type: "image/webp" }));
      formData.append("model", model);

      const res = await fetch("/api/furniture", {
        method: "POST",
        body: formData,
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result?.error || "Failed to upload furniture.");
      }

      setStatus({
        type: "success",
        message: `"${form.name}" saved to catalog!`,
      });
      setForm(EMPTY_FORM);
      setThumbnail(null);
      setModel(null);
    } catch (err: any) {
      setStatus({
        type: "error",
        message: err?.message || "Failed to upload furniture.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ProtectedRoute>
      <div className="flex flex-col h-full bg-slate-50 p-6 md:p-10 overflow-y-auto">
        <div className="max-w-3xl mx-auto w-full pb-20">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-800">
              Upload Project Furniture
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Add new furniture to the catalog for your 2D floor plan and 3D
              view.
            </p>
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

            {/* Thumbnail & 3D Model */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  Thumbnail
                </span>
                {thumbnail ? (
                  <div className="relative h-44 rounded-xl overflow-hidden border border-slate-200 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumbnail.preview}
                      alt="Thumbnail preview"
                      className="w-full h-full object-contain bg-slate-50"
                    />
                    <button
                      type="button"
                      onClick={() => setThumbnail(null)}
                      title="Remove image"
                      className="absolute top-2 right-2 bg-black/60 text-white w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/90 shadow-sm"
                    >
                      &times;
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

              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-slate-700">
                  3D Model (Optional)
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
              className="w-full bg-[#7B6DED] hover:bg-[#6A5ED4] text-white py-3.5 rounded-xl font-medium transition-colors flex items-center justify-center gap-2 mt-4 shadow-sm shadow-[#7B6DED]/20"
            >
              <Upload className="w-5 h-5" />
              Upload Furniture
            </button>
          </form>
        </div>
      </div>
    </ProtectedRoute>
  );
}
