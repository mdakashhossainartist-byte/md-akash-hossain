/**
 * Deterministic client/worker RGBA raster editing engine for mad studio (Stage 2).
 * Runs identically in browser Web Workers and Node verification tests.
 */

import { StudioError, StudioErrorCode } from './errors';
import { DEFAULT_RESOURCE_LIMITS, type ResourceLimits } from './schemas';
import { validateImageDimensions } from './securityGate';

export interface RgbaBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface RasterEditParams {
  exposure: number; // -100 to +100
  contrast: number; // -100 to +100
  monochrome: boolean;
  bgRemoveThreshold: number; // 0 (off) to 100
  cropPreset: 'original' | 'square' | 'portrait_3_4' | 'landscape_16_9';
  scalePercent: number; // 25 to 200 (bounded by max dimensions)
}

export const DEFAULT_RASTER_PARAMS: RasterEditParams = {
  exposure: 0,
  contrast: 0,
  monochrome: false,
  bgRemoveThreshold: 0,
  cropPreset: 'original',
  scalePercent: 100,
};

const clampByte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

function assertValidBuffer(buf: RgbaBuffer, limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS): void {
  const dim = validateImageDimensions(buf.width, buf.height, limits);
  if (!dim.ok) {
    throw new StudioError(
      dim.errorCode ?? StudioErrorCode.DIMENSIONS_EXCEEDED,
      dim.reason ?? 'Invalid raster dimensions.'
    );
  }
  const expected = buf.width * buf.height * 4;
  if (buf.data.length !== expected) {
    throw new StudioError(
      StudioErrorCode.SCHEMA_INVALID,
      `RGBA buffer length mismatch: expected ${expected}, got ${buf.data.length}.`
    );
  }
}

export function cropRgba(buf: RgbaBuffer, preset: RasterEditParams['cropPreset']): RgbaBuffer {
  assertValidBuffer(buf);
  if (preset === 'original') return { width: buf.width, height: buf.height, data: new Uint8ClampedArray(buf.data) };

  const targetRatio = preset === 'square' ? 1 : preset === 'portrait_3_4' ? 3 / 4 : 16 / 9;
  const srcRatio = buf.width / buf.height;

  let cropW = buf.width;
  let cropH = buf.height;
  if (srcRatio > targetRatio) {
    cropW = Math.max(1, Math.round(buf.height * targetRatio));
  } else {
    cropH = Math.max(1, Math.round(buf.width / targetRatio));
  }
  const startX = Math.floor((buf.width - cropW) / 2);
  const startY = Math.floor((buf.height - cropH) / 2);

  const out = new Uint8ClampedArray(cropW * cropH * 4);
  for (let y = 0; y < cropH; y += 1) {
    const srcRow = ((startY + y) * buf.width + startX) * 4;
    const dstRow = y * cropW * 4;
    out.set(buf.data.subarray(srcRow, srcRow + cropW * 4), dstRow);
  }
  return { width: cropW, height: cropH, data: out };
}

export function resizeRgbaNearest(
  buf: RgbaBuffer,
  scalePercent: number,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): RgbaBuffer {
  assertValidBuffer(buf, limits);
  if (!Number.isFinite(scalePercent) || scalePercent < 10 || scalePercent > 400) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Scale percent must be between 10 and 400.');
  }
  const targetW = Math.max(1, Math.round((buf.width * scalePercent) / 100));
  const targetH = Math.max(1, Math.round((buf.height * scalePercent) / 100));
  const dim = validateImageDimensions(targetW, targetH, limits);
  if (!dim.ok) {
    throw new StudioError(
      dim.errorCode ?? StudioErrorCode.DIMENSIONS_EXCEEDED,
      dim.reason ?? 'Resized dimensions exceed limit.'
    );
  }
  if (targetW === buf.width && targetH === buf.height) {
    return { width: buf.width, height: buf.height, data: new Uint8ClampedArray(buf.data) };
  }

  const out = new Uint8ClampedArray(targetW * targetH * 4);
  for (let y = 0; y < targetH; y += 1) {
    const srcY = Math.min(buf.height - 1, Math.floor((y * buf.height) / targetH));
    for (let x = 0; x < targetW; x += 1) {
      const srcX = Math.min(buf.width - 1, Math.floor((x * buf.width) / targetW));
      const si = (srcY * buf.width + srcX) * 4;
      const di = (y * targetW + x) * 4;
      out[di] = buf.data[si];
      out[di + 1] = buf.data[si + 1];
      out[di + 2] = buf.data[si + 2];
      out[di + 3] = buf.data[si + 3];
    }
  }
  return { width: targetW, height: targetH, data: out };
}

/**
 * Applies exposure, contrast, monochrome desaturation, and corner-sampled background removal.
 */
export function applyRasterEdits(
  input: RgbaBuffer,
  params: RasterEditParams,
  limits: ResourceLimits = DEFAULT_RESOURCE_LIMITS
): RgbaBuffer {
  const cropped = cropRgba(input, params.cropPreset);
  const working = resizeRgbaNearest(cropped, params.scalePercent, limits);
  const { width, height, data } = working;

  const exposureFactor = Math.pow(2, Math.max(-100, Math.min(100, params.exposure)) / 50);
  const cVal = Math.max(-100, Math.min(100, params.contrast)) * 2.55;
  const contrastFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));

  // Sample average studio background color from 4 corners for clean garment matte removal
  const corners = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  for (const idx of corners) {
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR /= 4;
  bgG /= 4;
  bgB /= 4;
  const bgDistThreshold = (Math.max(0, Math.min(100, params.bgRemoveThreshold)) / 100) * 260;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];
    let a = data[i + 3];

    if (params.bgRemoveThreshold > 0) {
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist <= bgDistThreshold) {
        a = 0;
      } else if (dist <= bgDistThreshold + 24) {
        a = clampByte(((dist - bgDistThreshold) / 24) * a);
      }
    }

    r *= exposureFactor;
    g *= exposureFactor;
    b *= exposureFactor;

    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;

    if (params.monochrome) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = luma;
      g = luma;
      b = luma;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
    data[i + 3] = a;
  }

  return working;
}

/**
 * Generates a crisp local studio garment-swatch test bitmap (zero network egress).
 */
export function createSampleGarmentBitmap(width = 320, height = 320): RgbaBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      // Soft off-white drafting studio backdrop
      let r = 246;
      let g = 243;
      let b = 238;

      // Subtle architectural twill garment silhouette (centered overshirt block)
      const nx = x / width;
      const ny = y / height;
      const inBody = nx >= 0.26 && nx <= 0.74 && ny >= 0.22 && ny <= 0.84;
      const inLeftSleeve = nx >= 0.14 && nx < 0.26 && ny >= 0.24 && ny <= 0.66 - (0.26 - nx) * 0.4;
      const inRightSleeve = nx > 0.74 && nx <= 0.86 && ny >= 0.24 && ny <= 0.66 - (nx - 0.74) * 0.4;
      const inCollar = nx >= 0.38 && nx <= 0.62 && ny >= 0.16 && ny < 0.24;

      if (inBody || inLeftSleeve || inRightSleeve || inCollar) {
        // Woven cotton twill micro-texture
        const twill = ((x + y) % 6 < 2) ? -7 : 5;
        r = 58 + twill;
        g = 56 + twill;
        b = 53 + twill;

        // Center placket & matte buttons
        if (nx >= 0.485 && nx <= 0.515 && ny >= 0.22 && ny <= 0.84) {
          r = 40;
          g = 38;
          b = 35;
        }
        // Bellows chest pockets
        const inLeftPocket = nx >= 0.30 && nx <= 0.44 && ny >= 0.36 && ny <= 0.51;
        const inRightPocket = nx >= 0.56 && nx <= 0.70 && ny >= 0.36 && ny <= 0.51;
        if (inLeftPocket || inRightPocket) {
          r = 78 + twill;
          g = 75 + twill;
          b = 71 + twill;
          if (ny < 0.40) {
            r = 42;
            g = 40;
            b = 37;
          }
        }
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}
