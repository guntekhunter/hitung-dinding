"use client";
import React, { useEffect, useState } from "react";
import {
  Group,
  Rect,
  Circle,
  Ellipse,
  Line,
  Text,
  Image as KonvaImage,
} from "react-konva";
import { getGlbElevationSnapshot } from "../utils/glbSnapshot";

export interface FurnitureElevationProps {
  name: string;
  category: string;
  width: number;
  height: number;
  dimLabel: string;
  modelUrl?: string;
  elevationUrl?: string | null;
  widthMeters?: number;
  lengthMeters?: number;
  heightMeters?: number;
  relYawRad?: number;
  ceilingDistance?: number;
}

function matchKind(name: string, category: string): string {
  const s = `${name} ${category}`.toLowerCase();
  if (/lamp|lampu|droplight|pendant/.test(s)) return "lamp";
  if (/mirror|cermin/.test(s)) return "mirror";
  if (/toilet|kloset|closet|\bwc\b/.test(s)) return "toilet";
  if (/vanity|wastafel|sink|basin|lavatory/.test(s)) return "vanity";
  if (/shower/.test(s)) return "shower";
  if (/plant|tanaman|\bpot\b|pohon|bunga|monstera/.test(s)) return "plant";
  if (/sofa|couch/.test(s)) return "sofa";
  if (/bed|kasur|ranjang|tempat tidur/.test(s)) return "bed";
  if (/chair|kursi|stool/.test(s)) return "chair";
  if (/\btv\b|television|televisi|monitor/.test(s)) return "tv";
  if (/table|desk|meja|nakas|nightstand/.test(s)) return "table";
  if (/cabinet|wardrobe|lemari|shelf|rak|credenza|bufet|dresser|drawer/.test(s))
    return "cabinet";
  return "default";
}

/**
 * Converts a 3D GLB snapshot into an aesthetic 2D architectural illustration:
 * - Quantizes smooth 3D shading into crisp 2D flat tones
 * - Draws dark ink outlines around the outer silhouette and between different color parts
 */
function apply2DArchitecturalFilter(img: HTMLImageElement): HTMLCanvasElement {
  const cw = img.naturalWidth || img.width || 256;
  const ch = img.naturalHeight || img.height || 256;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, cw, ch);
  const imgData = ctx.getImageData(0, 0, cw, ch);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;

  const idx = (x: number, y: number) => (y * cw + x) * 4;

  // 1. Subtle 2D cel-shading (posterize) on opaque pixels
  for (let i = 0; i < src.length; i += 4) {
    if (src[i + 3] < 20) continue;
    dst[i] = Math.round(src[i] / 24) * 24;
    dst[i + 1] = Math.round(src[i + 1] / 24) * 24;
    dst[i + 2] = Math.round(src[i + 2] / 24) * 24;
  }

  // 2. Crisp black ink outlines on outer silhouette + internal color boundaries
  for (let y = 1; y < ch - 1; y++) {
    for (let x = 1; x < cw - 1; x++) {
      const i = idx(x, y);
      const a = src[i + 3];
      if (a < 30) continue;

      const r = src[i],
        g = src[i + 1],
        b = src[i + 2];
      const neighbors = [
        idx(x + 1, y),
        idx(x - 1, y),
        idx(x, y + 1),
        idx(x, y - 1),
      ];

      let isEdge = false;
      for (const ni of neighbors) {
        if (src[ni + 3] < 30) {
          isEdge = true;
          break;
        }
        const diff =
          Math.abs(r - src[ni]) +
          Math.abs(g - src[ni + 1]) +
          Math.abs(b - src[ni + 2]);
        if (diff > 55) {
          isEdge = true;
          break;
        }
      }

      if (isEdge) {
        dst[i] = 28;
        dst[i + 1] = 33;
        dst[i + 2] = 43;
        dst[i + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export const FurnitureElevationShape: React.FC<FurnitureElevationProps> = ({
  name,
  category,
  width: w,
  height: h,
  dimLabel,
  modelUrl,
  elevationUrl,
  widthMeters,
  lengthMeters,
  heightMeters,
  relYawRad = 0,
  ceilingDistance = 0,
}) => {
  const [snapshotImg, setSnapshotImg] = useState<
    HTMLImageElement | HTMLCanvasElement | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    setSnapshotImg(null);

    const loadImage = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Image failed to load: ${src}`));
        img.src = src;
      });

    const load = async () => {
      // 1. Try the saved elevation image
      if (elevationUrl) {
        try {
          const img = await loadImage(elevationUrl);
          if (!cancelled) setSnapshotImg(apply2DArchitecturalFilter(img));
          return;
        } catch (err) {
          console.warn(`[elevation] ${name}: saved image failed`, err);
        }
      }

      // 2. Otherwise render it from the 3D model
      if (!modelUrl || !widthMeters || !lengthMeters || !heightMeters) {
        console.warn(`[elevation] ${name}: missing model data`, {
          modelUrl,
          widthMeters,
          lengthMeters,
          heightMeters,
        });
        return;
      }

      try {
        const img = await getGlbElevationSnapshot({
          modelUrl,
          widthMeters,
          lengthMeters,
          heightMeters,
          relYawRad,
          pixelWidth: w,
          pixelHeight: h,
        });
        if (!cancelled) setSnapshotImg(apply2DArchitecturalFilter(img));
      } catch (err) {
        console.error(
          `[elevation] ${name}: GLB snapshot failed`,
          modelUrl,
          err,
        );
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [
    name,
    elevationUrl,
    modelUrl,
    widthMeters,
    lengthMeters,
    heightMeters,
    relYawRad,
    w,
    h,
  ]);

  if (snapshotImg) {
    return (
      <Group>
        <KonvaImage
          image={snapshotImg}
          width={w}
          height={h}
          shadowColor="rgba(15, 23, 42, 0.22)"
          shadowBlur={2}
          shadowOffsetX={4}
          shadowOffsetY={4}
        />
      </Group>
    );
  }

  const kind = matchKind(name, category);
  const stroke = "#334155";
  const sw = 1.25;

  const renderShape = () => {
    switch (kind) {
      case "mirror": {
        const isRound = Math.abs(w - h) / Math.max(w, h, 1) < 0.35;
        if (isRound) {
          const r = Math.min(w, h) / 2;
          return (
            <Group>
              <Circle
                x={w / 2}
                y={h / 2}
                radius={r}
                fill="#f8fafc"
                stroke="#b08d57"
                strokeWidth={Math.max(3, r * 0.09)}
                shadowColor="#f5d08a"
                shadowBlur={14}
                shadowOpacity={0.55}
              />
              <Line
                points={[w * 0.28, h * 0.72, w * 0.62, h * 0.24]}
                stroke="rgba(255,255,255,0.85)"
                strokeWidth={Math.max(4, r * 0.14)}
                lineCap="round"
                listening={false}
              />
            </Group>
          );
        }
        return (
          <Group>
            <Rect
              width={w}
              height={h}
              cornerRadius={6}
              fill="#f1f5f9"
              stroke="#b08d57"
              strokeWidth={3}
              shadowColor="#f5d08a"
              shadowBlur={10}
              shadowOpacity={0.4}
            />
            <Line
              points={[w * 0.2, h * 0.8, w * 0.75, h * 0.15]}
              stroke="rgba(255,255,255,0.8)"
              strokeWidth={6}
              lineCap="round"
              listening={false}
            />
          </Group>
        );
      }

      case "toilet": {
        const bowlTop = h * 0.42;
        const bowlW = w * 0.82;
        const bowlX = (w - bowlW) / 2;
        return (
          <Group>
            {/* Flush plate */}
            <Rect
              x={w * 0.28}
              y={0}
              width={w * 0.44}
              height={h * 0.2}
              cornerRadius={3}
              fill="#c5b08a"
              stroke="#6b5b3e"
              strokeWidth={sw}
            />
            {/* Toilet body */}
            <Rect
              x={bowlX}
              y={bowlTop}
              width={bowlW}
              height={h * 0.56}
              cornerRadius={[6, 6, bowlW * 0.42, bowlW * 0.42]}
              fill="#f8fafc"
              stroke={stroke}
              strokeWidth={sw}
            />
            {/* Seat lid */}
            <Ellipse
              x={w / 2}
              y={bowlTop + 3}
              radiusX={bowlW / 2}
              radiusY={Math.max(4, h * 0.05)}
              fill="#e2e8f0"
              stroke={stroke}
              strokeWidth={sw}
            />
          </Group>
        );
      }

      case "vanity": {
        const counterY = h * 0.34;
        const cabH = h * 0.62;
        const slats = Math.max(4, Math.min(18, Math.floor(w / 8)));
        return (
          <Group>
            {/* Basin bowl */}
            <Ellipse
              x={w / 2}
              y={counterY - h * 0.07}
              radiusX={w * 0.24}
              radiusY={h * 0.08}
              fill="#849078"
              stroke="#3f4a3c"
              strokeWidth={sw}
            />
            {/* Faucet */}
            <Rect
              x={w / 2 - 2.5}
              y={counterY - h * 0.24}
              width={5}
              height={h * 0.14}
              cornerRadius={2}
              fill="#b08d57"
              stroke="#6b5b3e"
              strokeWidth={0.8}
            />
            {/* White countertop */}
            <Rect
              x={0}
              y={counterY}
              width={w}
              height={Math.max(5, h * 0.06)}
              fill="#ffffff"
              stroke={stroke}
              strokeWidth={sw}
            />
            {/* Wood cabinet */}
            <Rect
              x={w * 0.02}
              y={counterY + Math.max(5, h * 0.06)}
              width={w * 0.96}
              height={cabH}
              fill="#8b5a3c"
              stroke="#4a2e1d"
              strokeWidth={sw}
            />
            {/* Fluted vertical slats */}
            {Array.from({ length: slats }).map((_, i) => {
              const sx = w * 0.04 + ((w * 0.92) / slats) * i;
              return (
                <Line
                  key={i}
                  points={[
                    sx,
                    counterY + Math.max(5, h * 0.06) + 2,
                    sx,
                    counterY + Math.max(5, h * 0.06) + cabH * 0.55,
                  ]}
                  stroke="#5c3823"
                  strokeWidth={1}
                />
              );
            })}
            {/* Lower shelf */}
            <Rect
              x={w * 0.04}
              y={counterY + Math.max(5, h * 0.06) + cabH * 0.58}
              width={w * 0.92}
              height={cabH * 0.36}
              fill="#6f462d"
              stroke="#4a2e1d"
              strokeWidth={1}
            />
          </Group>
        );
      }

      case "shower": {
        return (
          <Group>
            <Rect
              width={w}
              height={h}
              fill="rgba(54, 78, 66, 0.22)"
              stroke="#1f2937"
              strokeWidth={3}
            />
            {/* Diagonal glass sheen */}
            <Line
              points={[w * 0.12, h * 0.85, w * 0.88, h * 0.15]}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={Math.max(6, w * 0.08)}
              lineCap="round"
            />
            {/* Rain showerhead */}
            <Rect
              x={w * 0.5 - 2}
              y={0}
              width={4}
              height={h * 0.08}
              fill="#8b6f47"
            />
            <Ellipse
              x={w * 0.5}
              y={h * 0.09}
              radiusX={Math.max(10, w * 0.14)}
              radiusY={4}
              fill="#a38252"
              stroke="#5c4729"
              strokeWidth={1}
            />
            {/* Handle */}
            <Rect
              x={w * 0.08}
              y={h * 0.44}
              width={4}
              height={h * 0.18}
              cornerRadius={2}
              fill="#111827"
            />
          </Group>
        );
      }

      case "plant": {
        return (
          <Group>
            {/* Leaves */}
            <Ellipse
              x={w * 0.36}
              y={h * 0.34}
              radiusX={w * 0.22}
              radiusY={h * 0.26}
              rotation={-22}
              fill="#4d6b45"
              stroke="#2f442a"
              strokeWidth={1}
            />
            <Ellipse
              x={w * 0.64}
              y={h * 0.36}
              radiusX={w * 0.22}
              radiusY={h * 0.24}
              rotation={22}
              fill="#5d7e52"
              stroke="#2f442a"
              strokeWidth={1}
            />
            <Ellipse
              x={w * 0.5}
              y={h * 0.28}
              radiusX={w * 0.18}
              radiusY={h * 0.25}
              fill="#3f5a38"
              stroke="#2f442a"
              strokeWidth={1}
            />
            {/* Pot */}
            <Rect
              x={w * 0.22}
              y={h * 0.62}
              width={w * 0.56}
              height={h * 0.38}
              cornerRadius={[3, 3, 10, 10]}
              fill="#b89f87"
              stroke="#6b5847"
              strokeWidth={sw}
            />
          </Group>
        );
      }

      case "sofa": {
        return (
          <Group>
            {/* Backrest */}
            <Rect
              x={w * 0.06}
              y={0}
              width={w * 0.88}
              height={h * 0.58}
              cornerRadius={[8, 8, 2, 2]}
              fill="#cbd5e1"
              stroke={stroke}
              strokeWidth={sw}
            />
            {/* Armrests */}
            <Rect
              x={0}
              y={h * 0.28}
              width={w * 0.12}
              height={h * 0.56}
              cornerRadius={6}
              fill="#94a3b8"
              stroke={stroke}
              strokeWidth={sw}
            />
            <Rect
              x={w * 0.88}
              y={h * 0.28}
              width={w * 0.12}
              height={h * 0.56}
              cornerRadius={6}
              fill="#94a3b8"
              stroke={stroke}
              strokeWidth={sw}
            />
            {/* Seat cushions */}
            <Rect
              x={w * 0.12}
              y={h * 0.48}
              width={w * 0.38}
              height={h * 0.32}
              cornerRadius={4}
              fill="#e2e8f0"
              stroke={stroke}
              strokeWidth={sw}
            />
            <Rect
              x={w * 0.5}
              y={h * 0.48}
              width={w * 0.38}
              height={h * 0.32}
              cornerRadius={4}
              fill="#e2e8f0"
              stroke={stroke}
              strokeWidth={sw}
            />
            {/* Legs */}
            <Rect
              x={w * 0.08}
              y={h * 0.84}
              width={6}
              height={h * 0.16}
              fill="#785233"
            />
            <Rect
              x={w * 0.92 - 6}
              y={h * 0.84}
              width={6}
              height={h * 0.16}
              fill="#785233"
            />
          </Group>
        );
      }

      case "bed": {
        return (
          <Group>
            {/* Headboard */}
            <Rect
              x={0}
              y={0}
              width={w}
              height={h * 0.58}
              cornerRadius={[8, 8, 0, 0]}
              fill="#a38268"
              stroke="#5c4635"
              strokeWidth={sw}
            />
            {/* Pillows */}
            <Rect
              x={w * 0.08}
              y={h * 0.36}
              width={w * 0.38}
              height={h * 0.18}
              cornerRadius={6}
              fill="#ffffff"
              stroke={stroke}
              strokeWidth={1}
            />
            <Rect
              x={w * 0.54}
              y={h * 0.36}
              width={w * 0.38}
              height={h * 0.18}
              cornerRadius={6}
              fill="#ffffff"
              stroke={stroke}
              strokeWidth={1}
            />
            {/* Mattress / blanket */}
            <Rect
              x={0}
              y={h * 0.52}
              width={w}
              height={h * 0.36}
              cornerRadius={3}
              fill="#f1f5f9"
              stroke={stroke}
              strokeWidth={sw}
            />
            {/* Frame base */}
            <Rect
              x={0}
              y={h * 0.84}
              width={w}
              height={h * 0.16}
              fill="#785233"
              stroke="#4a2e1d"
              strokeWidth={sw}
            />
          </Group>
        );
      }

      case "chair": {
        return (
          <Group>
            <Rect
              x={w * 0.14}
              y={0}
              width={w * 0.72}
              height={h * 0.48}
              cornerRadius={[6, 6, 2, 2]}
              fill="#cbd5e1"
              stroke={stroke}
              strokeWidth={sw}
            />
            <Rect
              x={w * 0.08}
              y={h * 0.48}
              width={w * 0.84}
              height={h * 0.12}
              cornerRadius={3}
              fill="#94a3b8"
              stroke={stroke}
              strokeWidth={sw}
            />
            <Rect
              x={w * 0.16}
              y={h * 0.6}
              width={5}
              height={h * 0.4}
              fill="#785233"
            />
            <Rect
              x={w * 0.84 - 5}
              y={h * 0.6}
              width={5}
              height={h * 0.4}
              fill="#785233"
            />
          </Group>
        );
      }

      case "tv": {
        return (
          <Group>
            <Rect
              x={0}
              y={0}
              width={w}
              height={h * 0.88}
              cornerRadius={4}
              fill="#1e293b"
              stroke="#0f172a"
              strokeWidth={2}
            />
            <Line
              points={[w * 0.18, h * 0.78, w * 0.68, h * 0.12]}
              stroke="rgba(255,255,255,0.12)"
              strokeWidth={8}
              lineCap="round"
            />
            <Rect
              x={w * 0.36}
              y={h * 0.88}
              width={w * 0.28}
              height={h * 0.12}
              fill="#334155"
            />
          </Group>
        );
      }

      case "table": {
        return (
          <Group>
            <Rect
              x={0}
              y={0}
              width={w}
              height={Math.max(8, h * 0.14)}
              cornerRadius={2}
              fill="#b08968"
              stroke="#5c4028"
              strokeWidth={sw}
            />
            <Rect
              x={w * 0.08}
              y={Math.max(8, h * 0.14)}
              width={Math.max(5, w * 0.05)}
              height={h - Math.max(8, h * 0.14)}
              fill="#7f5539"
            />
            <Rect
              x={w * 0.92 - Math.max(5, w * 0.05)}
              y={Math.max(8, h * 0.14)}
              width={Math.max(5, w * 0.05)}
              height={h - Math.max(8, h * 0.14)}
              fill="#7f5539"
            />
          </Group>
        );
      }

      case "cabinet": {
        return (
          <Group>
            <Rect
              width={w}
              height={h}
              cornerRadius={2}
              fill="#d6c5b3"
              stroke="#5c4635"
              strokeWidth={sw}
            />
            <Line
              points={[w / 2, 0, w / 2, h]}
              stroke="#5c4635"
              strokeWidth={1.2}
            />
            <Rect
              x={w / 2 - 7}
              y={h * 0.42}
              width={3}
              height={h * 0.16}
              cornerRadius={1.5}
              fill="#5c4635"
            />
            <Rect
              x={w / 2 + 4}
              y={h * 0.42}
              width={3}
              height={h * 0.16}
              cornerRadius={1.5}
              fill="#5c4635"
            />
          </Group>
        );
      }

      case "lamp": {
        const pxPerM = h / (heightMeters || 0.4);
        const top = -ceilingDistance; // the ceiling
        const bottom = top + 1.6 * pxPerM; // beam length: 1.6 m
        const cx = w / 2;
        const topHalf = 0.06 * pxPerM;
        const bottomHalf = 0.45 * pxPerM;

        return (
          <Group>
            {/* Fitting on the ceiling: drag it to move the lamp */}
            <Rect
              x={cx - topHalf}
              y={top}
              width={topHalf * 2}
              height={4}
              fill="#b08d57"
              hitStrokeWidth={20}
            />
            {/* Soft downward beam */}
            <Line
              points={[
                cx - topHalf,
                top + 4,
                cx + topHalf,
                top + 4,
                cx + bottomHalf,
                bottom,
                cx - bottomHalf,
                bottom,
              ]}
              closed
              fillLinearGradientStartPoint={{ x: cx, y: top }}
              fillLinearGradientEndPoint={{ x: cx, y: bottom }}
              fillLinearGradientColorStops={[
                0,
                "rgba(255, 210, 120, 0.55)",
                0.6,
                "rgba(255, 220, 150, 0.18)",
                1,
                "rgba(255, 232, 179, 0)",
              ]}
              listening={false}
            />
          </Group>
        );
      }

      default: {
        return (
          <Group>
            <Rect
              width={w}
              height={h}
              fill="rgba(241, 245, 249, 0.85)"
              stroke={stroke}
              strokeWidth={sw}
              cornerRadius={4}
            />
            <Rect
              x={5}
              y={5}
              width={Math.max(0, w - 10)}
              height={Math.max(0, h - 10)}
              stroke="rgba(100,116,139,0.4)"
              strokeWidth={1}
              dash={[4, 3]}
              cornerRadius={2}
            />
            <Text
              text={`${name}\n${dimLabel}`}
              width={w}
              height={h}
              align="center"
              verticalAlign="middle"
              fontSize={Math.max(10, Math.min(13, w / 10))}
              fontStyle="bold"
              fill="#334155"
              padding={4}
              listening={false}
            />
          </Group>
        );
      }
    }
  };

  return <Group>{renderShape()}</Group>;
};
