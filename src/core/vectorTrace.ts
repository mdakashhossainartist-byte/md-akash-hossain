/**
 * Safe deterministic Raster -> Monochrome SVG Vector Tracer for mad studio (Stage 2).
 * Uses run-length horizontal contour merging to emit clean, script-free SVG paths
 * capped strictly by output node count so untrusted inputs cannot cause DOM bloat.
 */

import { StudioError, StudioErrorCode } from './errors';
import type { RgbaBuffer } from './rasterEngine';

export interface TraceOptions {
  threshold: number; // 0-255 luminance threshold
  invert?: boolean;
  maxGridSize?: number; // Downsample cell limit for clean crisp vectors
  maxSegments?: number; // Hard cap on emitted SVG segments
  inkColor?: string;
}

export interface TraceResult {
  svg: string;
  width: number;
  height: number;
  segmentCount: number;
  truncated: boolean;
}

const SAFE_HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

export function traceRasterToSvg(buf: RgbaBuffer, options: TraceOptions): TraceResult {
  const maxGrid = Math.max(16, Math.min(200, options.maxGridSize ?? 120));
  const maxSegments = Math.max(50, Math.min(8000, options.maxSegments ?? 4000));
  const threshold = Math.max(1, Math.min(254, Math.round(options.threshold)));
  const ink = options.inkColor && SAFE_HEX_COLOR.test(options.inkColor) ? options.inkColor : '#1C1917';

  if (buf.width <= 0 || buf.height <= 0 || buf.data.length !== buf.width * buf.height * 4) {
    throw new StudioError(StudioErrorCode.SCHEMA_INVALID, 'Invalid RGBA buffer passed to vector tracer.');
  }

  const aspect = buf.width / buf.height;
  const gridW = aspect >= 1 ? maxGrid : Math.max(8, Math.round(maxGrid * aspect));
  const gridH = aspect >= 1 ? Math.max(8, Math.round(maxGrid / aspect)) : maxGrid;

  const pathParts: string[] = [];
  let segmentCount = 0;
  let truncated = false;

  for (let gy = 0; gy < gridH && !truncated; gy += 1) {
    const sy = Math.min(buf.height - 1, Math.floor((gy * buf.height) / gridH));
    let runStart = -1;

    for (let gx = 0; gx <= gridW; gx += 1) {
      let dark = false;
      if (gx < gridW) {
        const sx = Math.min(buf.width - 1, Math.floor((gx * buf.width) / gridW));
        const idx = (sy * buf.width + sx) * 4;
        const a = buf.data[idx + 3];
        if (a > 24) {
          const luma = 0.299 * buf.data[idx] + 0.587 * buf.data[idx + 1] + 0.114 * buf.data[idx + 2];
          dark = options.invert ? luma >= threshold : luma <= threshold;
        }
      }

      if (dark && runStart < 0) {
        runStart = gx;
      } else if (!dark && runStart >= 0) {
        const runLen = gx - runStart;
        pathParts.push(`M${runStart} ${gy}h${runLen}v1h-${runLen}Z`);
        segmentCount += 1;
        runStart = -1;
        if (segmentCount >= maxSegments) {
          truncated = true;
          break;
        }
      }
    }
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${gridW} ${gridH}" width="${buf.width}" height="${buf.height}" shape-rendering="crispEdges">`,
    `<path fill="${ink}" d="${pathParts.join('')}"/>`,
    `</svg>`,
  ].join('');

  return {
    svg,
    width: buf.width,
    height: buf.height,
    segmentCount,
    truncated,
  };
}
