/**
 * 100% Offline Photo → Technical Flat-Drawing Engine for mad studio.
 *
 * Converts any real garment photograph into crisp, factory-style monochrome line art
 * strictly locally (zero network egress) via:
 *   1) Corner-sampled background matte neutralization
 *   2) Separable smoothing filter (reduces fabric weave noise)
 *   3) Sobel gradient magnitude + direction
 *   4) Non-maximum suppression (thins thick blurry edges into 1px technical ink lines)
 *   5) Hysteresis double-threshold + speckle suppression
 *   6) Optional horizontal symmetry mirror (straightens flat-lay shots)
 *   7) Run-length compressed vector SVG serialization (zero scripts / external URLs)
 */

import { StudioError, StudioErrorCode } from './errors';
import { DEFAULT_RESOURCE_LIMITS, type ResourceLimits } from './schemas';
import { validateImageDimensions } from './securityGate';
import type { RgbaBuffer } from './rasterEngine';

export type FlatSymmetryMode = 'none' | 'left_to_right' | 'right_to_left';

export interface PhotoToFlatOptions {
  /** 10 (very detailed) to 90 (clean outer seams only). */
  threshold: number;
  /** 0 (sharp) to 3 (smooth heavy fabric grain). */
  smoothingPasses: number;
  /** 0 (keep background) to 100 (aggressively cut studio backdrop). */
  bgCutoff: number;
  /** Line ink stroke width in SVG px (0.7 to 2.8). */
  lineWeight: number;
  /** Suppress isolated edge specks smaller than N pixels (0–12). */
  speckleFilter: number;
  /** Optional symmetry mirroring across garment vertical center axis. */
  symmetry: FlatSymmetryMode;
  /** True = white ink on matte charcoal; false = black ink on drafting paper. */
  invert: boolean;
  /** Hard cap on emitted SVG segments to prevent browser freezes. */
  maxSegments: number;
}

export const DEFAULT_PHOTO_FLAT_OPTIONS: PhotoToFlatOptions = {
  threshold: 28,
  smoothingPasses: 1,
  bgCutoff: 24,
  lineWeight: 1.25,
  speckleFilter: 2,
  symmetry: 'none',
  invert: false,
  maxSegments: 22000,
};

export interface PhotoToFlatResult {
  svg: string;
  previewRgba: RgbaBuffer;
  edgePixelCount: number;
  segmentCount: number;
  truncated: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function sampleCornerBackground(data: Uint8ClampedArray, w: number, h: number): [number, number, number] {
  const stepX = Math.max(1, Math.floor(w * 0.04));
  const stepY = Math.max(1, Math.floor(h * 0.04));
  const points: Array<[number, number]> = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1],
    [stepX, stepY],
    [w - 1 - stepX, stepY],
    [stepX, h - 1 - stepY],
    [w - 1 - stepX, h - 1 - stepY],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [x, y] of points) {
    const i = (y * w + x) * 4;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  const n = points.length;
  return [r / n, g / n, b / n];
}

function boxBlurPass(src: Float32Array<ArrayBuffer>, w: number, h: number): Float32Array<ArrayBuffer> {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  // Horizontal pass [1, 2, 1] / 4
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const xl = x > 0 ? x - 1 : 0;
      const xr = x < w - 1 ? x + 1 : w - 1;
      tmp[row + x] = (src[row + xl] + src[row + x] * 2 + src[row + xr]) * 0.25;
    }
  }
  // Vertical pass [1, 2, 1] / 4
  for (let y = 0; y < h; y += 1) {
    const yu = y > 0 ? y - 1 : 0;
    const yd = y < h - 1 ? y + 1 : h - 1;
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      dst[row + x] = (tmp[yu * w + x] + tmp[row + x] * 2 + tmp[yd * w + x]) * 0.25;
    }
  }
  return dst;
}

export function photoToFlatSketch(
  input: RgbaBuffer,
  rawOptions: Partial<PhotoToFlatOptions> = {},
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): PhotoToFlatResult {
  const dim = validateImageDimensions(input.width, input.height, limits);
  if (!dim.ok) {
    throw new StudioError(
      dim.errorCode ?? StudioErrorCode.DIMENSIONS_EXCEEDED,
      dim.reason ?? 'Invalid image dimensions for flat sketch tracing.'
    );
  }
  const opts: PhotoToFlatOptions = {
    threshold: clamp(Number(rawOptions.threshold ?? DEFAULT_PHOTO_FLAT_OPTIONS.threshold), 8, 92),
    smoothingPasses: Math.round(clamp(Number(rawOptions.smoothingPasses ?? DEFAULT_PHOTO_FLAT_OPTIONS.smoothingPasses), 0, 3)),
    bgCutoff: clamp(Number(rawOptions.bgCutoff ?? DEFAULT_PHOTO_FLAT_OPTIONS.bgCutoff), 0, 100),
    lineWeight: clamp(Number(rawOptions.lineWeight ?? DEFAULT_PHOTO_FLAT_OPTIONS.lineWeight), 0.7, 2.8),
    speckleFilter: Math.round(clamp(Number(rawOptions.speckleFilter ?? DEFAULT_PHOTO_FLAT_OPTIONS.speckleFilter), 0, 8)),
    symmetry: rawOptions.symmetry ?? DEFAULT_PHOTO_FLAT_OPTIONS.symmetry,
    invert: Boolean(rawOptions.invert ?? DEFAULT_PHOTO_FLAT_OPTIONS.invert),
    maxSegments: Math.round(clamp(Number(rawOptions.maxSegments ?? DEFAULT_PHOTO_FLAT_OPTIONS.maxSegments), 1000, 50000)),
  };

  const { width: w, height: h, data } = input;
  const total = w * h;
  const [bgR, bgG, bgB] = sampleCornerBackground(data, w, h);
  const bgDistMax = (opts.bgCutoff / 100) * 145;

  // Step 1: Grayscale luminance + optional background matte flattening
  let luma: Float32Array<ArrayBuffer> = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const a = data[p + 3];
    if (a < 32) {
      luma[i] = 255;
      continue;
    }
    if (opts.bgCutoff > 0) {
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      if (Math.sqrt(dr * dr + dg * dg + db * db) <= bgDistMax) {
        luma[i] = 255;
        continue;
      }
    }
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  // Step 2: Gaussian-approximated smoothing passes
  for (let s = 0; s < opts.smoothingPasses; s += 1) {
    luma = boxBlurPass(luma, w, h);
  }

  // Step 3: Sobel gradient magnitude & angle
  const mag = new Float32Array(total);
  const dir = new Uint8Array(total); // 0:0°, 1:45°, 2:90°, 3:135°
  let maxMag = 1;

  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const tl = luma[i - w - 1];
      const tc = luma[i - w];
      const tr = luma[i - w + 1];
      const ml = luma[i - 1];
      const mr = luma[i + 1];
      const bl = luma[i + w - 1];
      const bc = luma[i + w];
      const br = luma[i + w + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const m = Math.sqrt(gx * gx + gy * gy);
      mag[i] = m;
      if (m > maxMag) maxMag = m;

      let angle = (Math.atan2(gy, gx) * 180) / Math.PI;
      if (angle < 0) angle += 180;
      if (angle < 22.5 || angle >= 157.5) dir[i] = 0;
      else if (angle < 67.5) dir[i] = 1;
      else if (angle < 112.5) dir[i] = 2;
      else dir[i] = 3;
    }
  }

  // Step 4: Non-maximum suppression (thin crisp technical ink strokes)
  const nms = new Float32Array(total);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const m = mag[i];
      if (m === 0) continue;
      let n1 = 0;
      let n2 = 0;
      const d = dir[i];
      if (d === 0) {
        n1 = mag[i - 1];
        n2 = mag[i + 1];
      } else if (d === 1) {
        n1 = mag[i - w + 1];
        n2 = mag[i + w - 1];
      } else if (d === 2) {
        n1 = mag[i - w];
        n2 = mag[i + w];
      } else {
        n1 = mag[i - w - 1];
        n2 = mag[i + w + 1];
      }
      if (m >= n1 && m >= n2) {
        nms[i] = m / maxMag;
      }
    }
  }

  // Step 5: Double-threshold hysteresis linking
  const high = opts.threshold / 100;
  const low = high * 0.45;
  const edge = new Uint8Array(total); // 2 = strong, 1 = weak, 0 = none

  for (let i = 0; i < total; i += 1) {
    const v = nms[i];
    if (v >= high) edge[i] = 2;
    else if (v >= low) edge[i] = 1;
  }
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if (edge[i] === 1) {
        if (
          edge[i - w - 1] === 2 || edge[i - w] === 2 || edge[i - w + 1] === 2 ||
          edge[i - 1] === 2 || edge[i + 1] === 2 ||
          edge[i + w - 1] === 2 || edge[i + w] === 2 || edge[i + w + 1] === 2
        ) {
          edge[i] = 2;
        } else {
          edge[i] = 0;
        }
      }
    }
  }

  // Step 6: Optional speckle cleanup (drop tiny isolated stray dots)
  const binary = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) binary[i] = edge[i] === 2 ? 1 : 0;

  if (opts.speckleFilter > 0) {
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const i = y * w + x;
        if (!binary[i]) continue;
        const neighbors =
          binary[i - w - 1] + binary[i - w] + binary[i - w + 1] +
          binary[i - 1] + binary[i + 1] +
          binary[i + w - 1] + binary[i + w] + binary[i + w + 1];
        if (neighbors < Math.min(2, opts.speckleFilter)) {
          binary[i] = 0;
        }
      }
    }
  }

  // Step 7: Optional horizontal symmetry mirroring
  const mid = Math.floor(w / 2);
  if (opts.symmetry === 'left_to_right') {
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      for (let x = 0; x < mid; x += 1) {
        binary[row + (w - 1 - x)] = binary[row + x];
      }
    }
  } else if (opts.symmetry === 'right_to_left') {
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      for (let x = 0; x < mid; x += 1) {
        binary[row + x] = binary[row + (w - 1 - x)];
      }
    }
  }

  // Step 8: Render crisp preview RGBA buffer + run-length SVG vector paths
  const fgR = opts.invert ? 245 : 26;
  const fgG = opts.invert ? 243 : 24;
  const fgB = opts.invert ? 239 : 22;
  const bgOutR = opts.invert ? 22 : 251;
  const bgOutG = opts.invert ? 21 : 249;
  const bgOutB = opts.invert ? 20 : 245;

  const previewData = new Uint8ClampedArray(total * 4);
  let edgePixelCount = 0;
  for (let i = 0; i < total; i += 1) {
    const p = i * 4;
    if (binary[i]) {
      edgePixelCount += 1;
      previewData[p] = fgR;
      previewData[p + 1] = fgG;
      previewData[p + 2] = fgB;
      previewData[p + 3] = 255;
    } else {
      previewData[p] = bgOutR;
      previewData[p + 1] = bgOutG;
      previewData[p + 2] = bgOutB;
      previewData[p + 3] = 255;
    }
  }

  const fgHex = opts.invert ? '#F5F3EF' : '#1A1816';
  const bgHex = opts.invert ? '#161514' : '#FBF9F5';
  const pathCommands: string[] = [];
  let segmentCount = 0;
  let truncated = false;

  // Compress horizontal & vertical contiguous ink strokes cleanly
  const emitted = new Uint8Array(total);
  for (let y = 0; y < h && !truncated; y += 1) {
    let x = 0;
    while (x < w) {
      const idx = y * w + x;
      if (binary[idx] && !emitted[idx]) {
        const startX = x;
        while (x < w && binary[y * w + x]) x += 1;
        const len = x - startX;
        if (len >= 2) {
          for (let k = startX; k < x; k += 1) emitted[y * w + k] = 1;
          pathCommands.push(`M${startX} ${y}H${x}`);
          segmentCount += 1;
          if (segmentCount >= opts.maxSegments) {
            truncated = true;
            break;
          }
        }
      } else {
        x += 1;
      }
    }
  }

  for (let x = 0; x < w && !truncated; x += 1) {
    let y = 0;
    while (y < h) {
      const idx = y * w + x;
      if (binary[idx] && !emitted[idx]) {
        const startY = y;
        while (y < h && binary[y * w + x] && !emitted[y * w + x]) y += 1;
        const endY = y;
        pathCommands.push(`M${x} ${startY}V${Math.max(startY + 1, endY)}`);
        segmentCount += 1;
        if (segmentCount >= opts.maxSegments) {
          truncated = true;
          break;
        }
      } else {
        y += 1;
      }
    }
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `<title>mad studio offline flat-drawing trace</title>`,
    `<rect x="0" y="0" width="${w}" height="${h}" fill="${bgHex}" />`,
    `<path d="${pathCommands.join('')}" fill="none" stroke="${fgHex}" stroke-width="${opts.lineWeight.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" />`,
    `</svg>`,
  ].join('\n');

  return {
    svg,
    previewRgba: { width: w, height: h, data: previewData },
    edgePixelCount,
    segmentCount,
    truncated,
  };
}
