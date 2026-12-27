/**
 * Pro Parametric Apparel CAD Flat-Drawing Engine for mad studio.
 *
 * Pure data-driven SVG primitives so React renders every garment natively as JSX
 * (zero dangerouslySetInnerHTML) AND serializeGarmentToSvgString() exports a clean,
 * layered, Illustrator/factory-compatible SVG file with zero external URLs or scripts.
 */

import type { UnitSystem } from './schemas';

export type GarmentStyleId =
  | 'overshirt'
  | 'tshirt'
  | 'hoodie'
  | 'bomber'
  | 'trouser'
  | 'denim_jacket'
  | 'polo'
  | 'dress_shirt';

export type GarmentFit = 'slim' | 'regular' | 'boxy' | 'oversized';
export type GarmentFinish = 'crisp_white' | 'shaded_studio' | 'technical_hatch';

export interface GarmentCalloutSpec {
  id: string;
  code: string;
  title: string;
  measurementCm: number;
  note: string;
  x: number;
  y: number;
  side: 'front' | 'back';
}

export interface GarmentStyleMeta {
  id: GarmentStyleId;
  name: string;
  shortName: string;
  category: 'Tops' | 'Outerwear' | 'Bottoms';
  defaultCode: string;
  summary: string;
  fabricSuggestion: string;
  defaultWeightGsm: number;
  chestOrWaistCm: number;
  lengthCm: number;
}

export type SvgPrimitive =
  | {
      kind: 'path';
      d: string;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      strokeDasharray?: string;
      strokeLinecap?: 'round' | 'butt' | 'square';
      strokeLinejoin?: 'round' | 'miter' | 'bevel';
      opacity?: number;
      layer: 'base' | 'shade' | 'detail' | 'stitch' | 'guide';
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke?: string;
      strokeWidth?: number;
      strokeDasharray?: string;
      opacity?: number;
      layer: 'base' | 'shade' | 'detail' | 'stitch' | 'guide';
    }
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      strokeDasharray?: string;
      transform?: string;
      layer: 'base' | 'shade' | 'detail' | 'stitch' | 'guide';
    }
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      layer: 'base' | 'shade' | 'detail' | 'stitch' | 'guide';
    }
  | {
      kind: 'text';
      x: number;
      y: number;
      text: string;
      fill?: string;
      fontSize?: number;
      textAnchor?: 'start' | 'middle' | 'end';
      fontWeight?: number;
      layer: 'guide';
    };

export interface GarmentRenderOptions {
  styleId: GarmentStyleId;
  fit: GarmentFit;
  finish: GarmentFinish;
  showPockets: boolean;
  showTopstitch: boolean;
  showGuides: boolean;
  units: UnitSystem;
}

export interface GeneratedGarmentCad {
  meta: GarmentStyleMeta;
  frontPrimitives: SvgPrimitive[];
  backPrimitives: SvgPrimitive[];
  callouts: GarmentCalloutSpec[];
}

export const GARMENT_STYLES: ReadonlyArray<GarmentStyleMeta> = [
  {
    id: 'overshirt',
    name: 'Structured Utility Overshirt',
    shortName: 'Overshirt',
    category: 'Outerwear',
    defaultCode: 'MS-2601',
    summary: 'Two-piece stand collar, twin bellows chest pockets, mitered barrel cuffs, box-pleat back yoke.',
    fabricSuggestion: 'Organic cotton brushed twill',
    defaultWeightGsm: 310,
    chestOrWaistCm: 57.0,
    lengthCm: 72.0,
  },
  {
    id: 'tshirt',
    name: 'Heavyweight Boxy T-Shirt',
    shortName: 'T-Shirt',
    category: 'Tops',
    defaultCode: 'MS-2602',
    summary: 'High-tension 1×1 rib crew neck, back neck twill taping, drop shoulder, twin-needle coverstitch hem.',
    fabricSuggestion: 'Combed single jersey knit',
    defaultWeightGsm: 265,
    chestOrWaistCm: 58.0,
    lengthCm: 70.5,
  },
  {
    id: 'hoodie',
    name: 'Drop-Shoulder Pullover Hoodie',
    shortName: 'Hoodie',
    category: 'Tops',
    defaultCode: 'MS-2603',
    summary: '3-piece double-lined hood, gunmetal eyelets, kangaroo pocket with bartacks, 2×2 rib hem & cuffs.',
    fabricSuggestion: 'Heavy loop-back French terry',
    defaultWeightGsm: 440,
    chestOrWaistCm: 62.0,
    lengthCm: 69.0,
  },
  {
    id: 'bomber',
    name: 'MA-1 Flight Bomber Jacket',
    shortName: 'Bomber',
    category: 'Outerwear',
    defaultCode: 'MS-2604',
    summary: '2-way #8 metal zipper, internal storm flap, angled snap welt pockets, sleeve utility zip & pen slots.',
    fabricSuggestion: 'Water-repellent flight nylon twill',
    defaultWeightGsm: 215,
    chestOrWaistCm: 61.0,
    lengthCm: 65.0,
  },
  {
    id: 'trouser',
    name: 'Wide-Leg Pleated Cargo Trouser',
    shortName: 'Trouser',
    category: 'Bottoms',
    defaultCode: 'MS-2605',
    summary: 'Extended button waist tab, J-stitch fly, deep double pleats, bellows cargo pockets, back welt pockets.',
    fabricSuggestion: 'Garment-dyed cotton ripstop / twill',
    defaultWeightGsm: 285,
    chestOrWaistCm: 41.5,
    lengthCm: 105.0,
  },
  {
    id: 'denim_jacket',
    name: 'Type-III Trucker Jacket',
    shortName: 'Trucker',
    category: 'Outerwear',
    defaultCode: 'MS-2606',
    summary: 'Classic V-panel felled front seams, copper/matte shank buttons, pointed flap pockets, waist tabs.',
    fabricSuggestion: '14 oz rigid selvedge denim',
    defaultWeightGsm: 475,
    chestOrWaistCm: 56.0,
    lengthCm: 63.0,
  },
  {
    id: 'polo',
    name: 'Heavy Piqué Knit Polo',
    shortName: 'Polo',
    category: 'Tops',
    defaultCode: 'MS-2607',
    summary: 'Flat-knit collar, 2-button reinforced box placket, knit sleeve rib bands, split tennis-tail hem.',
    fabricSuggestion: 'Combed cotton piqué knit',
    defaultWeightGsm: 245,
    chestOrWaistCm: 54.0,
    lengthCm: 71.0,
  },
  {
    id: 'dress_shirt',
    name: 'Tailored Poplin Dress Shirt',
    shortName: 'Dress Shirt',
    category: 'Tops',
    defaultCode: 'MS-2608',
    summary: 'Spread collar & fused stand, French front placket, rounded chest pocket, curved shirttail hem, yoke pleat.',
    fabricSuggestion: '100/2 crisp cotton poplin',
    defaultWeightGsm: 125,
    chestOrWaistCm: 53.5,
    lengthCm: 76.5,
  },
];

export const GARMENT_STYLE_MAP: Record<GarmentStyleId, GarmentStyleMeta> = GARMENT_STYLES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GarmentStyleId, GarmentStyleMeta>
);

const INK = '#1A1816';
const INK_SOFT = '#57534E';
const INK_GUIDE = '#6E6860';
const STITCH = '#504B45';

interface Palette {
  body: string;
  trim: string;
  inside: string;
  shadow: string;
  rib: string;
  pocket: string;
}

function getPalette(finish: GarmentFinish): Palette {
  if (finish === 'crisp_white') {
    return {
      body: '#FFFFFF',
      trim: '#F7F6F3',
      inside: '#EBE8E2',
      shadow: '#F2F0EC',
      rib: '#F5F3EE',
      pocket: '#FAF9F6',
    };
  }
  if (finish === 'technical_hatch') {
    return {
      body: '#FCFBF8',
      trim: '#EFECE6',
      inside: '#DDD8CE',
      shadow: '#E5E0D7',
      rib: '#E9E5DC',
      pocket: '#F4F1EA',
    };
  }
  return {
    body: '#FBF9F5',
    trim: '#ECE8E1',
    inside: '#DBD6CC',
    shadow: '#E7E3DB',
    rib: '#E5E0D7',
    pocket: '#F3F0EA',
  };
}

function fitDelta(fit: GarmentFit): number {
  if (fit === 'slim') return -9;
  if (fit === 'boxy') return 7;
  if (fit === 'oversized') return 14;
  return 0;
}

function fmtUnit(cm: number, units: UnitSystem): string {
  return units === 'in' ? `${(cm / 2.54).toFixed(1)} in` : `${cm.toFixed(1)} cm`;
}

function ribHatchLines(
  xStart: number,
  xEnd: number,
  yTop: number,
  yBottom: number,
  step = 4,
  stroke = INK_SOFT
): SvgPrimitive[] {
  const out: SvgPrimitive[] = [];
  for (let x = xStart + step; x < xEnd; x += step) {
    out.push({
      kind: 'line',
      x1: Number(x.toFixed(1)),
      y1: yTop,
      x2: Number(x.toFixed(1)),
      y2: yBottom,
      stroke,
      strokeWidth: 0.55,
      opacity: 0.55,
      layer: 'detail',
    });
  }
  return out;
}

function zipperTeeth(
  cx: number,
  yStart: number,
  yEnd: number,
  pitch = 5
): SvgPrimitive[] {
  const out: SvgPrimitive[] = [
    { kind: 'line', x1: cx - 2.6, y1: yStart, x2: cx - 2.6, y2: yEnd, stroke: INK, strokeWidth: 0.8, layer: 'detail' },
    { kind: 'line', x1: cx + 2.6, y1: yStart, x2: cx + 2.6, y2: yEnd, stroke: INK, strokeWidth: 0.8, layer: 'detail' },
  ];
  let toggle = false;
  for (let y = yStart + 2; y < yEnd - 2; y += pitch / 2) {
    out.push({
      kind: 'line',
      x1: toggle ? cx - 2.2 : cx - 0.5,
      y1: y,
      x2: toggle ? cx + 0.5 : cx + 2.2,
      y2: y,
      stroke: INK,
      strokeWidth: 0.9,
      layer: 'detail',
    });
    toggle = !toggle;
  }
  // Slider puller near top
  out.push(
    { kind: 'rect', x: cx - 3.6, y: yStart + 6, width: 7.2, height: 8, rx: 1.2, fill: '#D6D1C7', stroke: INK, strokeWidth: 1, layer: 'detail' },
    { kind: 'rect', x: cx - 1.8, y: yStart + 14, width: 3.6, height: 10, rx: 1.2, fill: '#E8E4DC', stroke: INK, strokeWidth: 0.9, layer: 'detail' }
  );
  return out;
}

function buttonWithHoles(cx: number, cy: number, r = 3.6, withStitchHole = true): SvgPrimitive[] {
  const out: SvgPrimitive[] = [
    { kind: 'circle', cx, cy, r, fill: '#ECE8E0', stroke: INK, strokeWidth: 0.95, layer: 'detail' },
    { kind: 'circle', cx: cx - 1.1, cy: cy - 1.1, r: 0.45, fill: INK, layer: 'detail' },
    { kind: 'circle', cx: cx + 1.1, cy: cy - 1.1, r: 0.45, fill: INK, layer: 'detail' },
    { kind: 'circle', cx: cx - 1.1, cy: cy + 1.1, r: 0.45, fill: INK, layer: 'detail' },
    { kind: 'circle', cx: cx + 1.1, cy: cy + 1.1, r: 0.45, fill: INK, layer: 'detail' },
  ];
  if (withStitchHole) {
    out.push({
      kind: 'line',
      x1: cx - 4.2,
      y1: cy,
      x2: cx + 4.2,
      y2: cy,
      stroke: INK_SOFT,
      strokeWidth: 0.65,
      opacity: 0.7,
      layer: 'detail',
    });
  }
  return out;
}

function barTack(cx: number, cy: number, horizontal = true): SvgPrimitive {
  return {
    kind: 'line',
    x1: horizontal ? cx - 4 : cx,
    y1: horizontal ? cy : cy - 3.5,
    x2: horizontal ? cx + 4 : cx,
    y2: horizontal ? cy : cy + 3.5,
    stroke: INK,
    strokeWidth: 1.5,
    opacity: 0.85,
    layer: 'stitch',
  };
}

function horizontalDimensionGuide(
  x1: number,
  x2: number,
  y: number,
  label: string
): SvgPrimitive[] {
  return [
    { kind: 'line', x1, y1: y, x2, y2: y, stroke: INK_GUIDE, strokeWidth: 0.75, strokeDasharray: '4 2.5', layer: 'guide' },
    { kind: 'line', x1, y1: y - 4, x2: x1, y2: y + 4, stroke: INK_GUIDE, strokeWidth: 0.85, layer: 'guide' },
    { kind: 'line', x1: x2, y1: y - 4, x2: x2, y2: y + 4, stroke: INK_GUIDE, strokeWidth: 0.85, layer: 'guide' },
    { kind: 'text', x: (x1 + x2) / 2, y: y - 5, text: label, fill: INK_GUIDE, fontSize: 8.8, textAnchor: 'middle', layer: 'guide' },
  ];
}

function verticalDimensionGuide(
  x: number,
  y1: number,
  y2: number,
  label: string
): SvgPrimitive[] {
  return [
    { kind: 'line', x1: x, y1, x2: x, y2, stroke: INK_GUIDE, strokeWidth: 0.75, strokeDasharray: '4 2.5', layer: 'guide' },
    { kind: 'line', x1: x - 4, y1, x2: x + 4, y2: y1, stroke: INK_GUIDE, strokeWidth: 0.85, layer: 'guide' },
    { kind: 'line', x1: x - 4, y1: y2, x2: x + 4, y2: y2, stroke: INK_GUIDE, strokeWidth: 0.85, layer: 'guide' },
    { kind: 'text', x: x + 8, y: (y1 + y2) / 2 + 3, text: label, fill: INK_GUIDE, fontSize: 8.8, textAnchor: 'start', layer: 'guide' },
  ];
}

function buildOvershirt(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const hw = 74 + d * 0.6;
  const sw = 80 + d * 0.75;
  const out: SvgPrimitive[] = [];

  // Torso silhouette with realistic shoulder slope & slight waist curve
  const bodyD = `M${cx - 32} 76 Q${cx} 68 ${cx + 32} 76 L${cx + sw} 98 Q${cx + sw + 2} 138 ${cx + hw + 2} 174 Q${cx + hw - 2} 265 ${cx + hw} 364 Q${cx} 368 ${cx - hw} 364 Q${cx - hw + 2} 265 ${cx - hw - 2} 174 Q${cx - sw - 2} 138 ${cx - sw} 98 Z`;
  out.push({ kind: 'path', d: bodyD, fill: p.body, stroke: INK, strokeWidth: 1.65, strokeLinejoin: 'round', layer: 'base' });

  // Left & Right set-in sleeves with elbow fold drape
  const slOuterL = `M${cx - sw} 98 C${cx - sw - 18} 132 ${cx - sw - 38} 214 ${cx - sw - 46} 326 L${cx - sw - 14} 334 C${cx - sw - 10} 262 ${cx - hw - 4} 212 ${cx - hw + 2} 174`;
  const slOuterR = `M${cx + sw} 98 C${cx + sw + 18} 132 ${cx + sw + 38} 214 ${cx + sw + 46} 326 L${cx + sw + 14} 334 C${cx + sw + 10} 262 ${cx + hw + 4} 212 ${cx + hw - 2} 174`;
  out.push(
    { kind: 'path', d: slOuterL, fill: p.body, stroke: INK, strokeWidth: 1.65, strokeLinejoin: 'round', layer: 'base' },
    { kind: 'path', d: slOuterR, fill: p.body, stroke: INK, strokeWidth: 1.65, strokeLinejoin: 'round', layer: 'base' }
  );

  // Subtle sleeve & hem shading
  out.push(
    { kind: 'path', d: `M${cx - hw} 352 Q${cx} 356 ${cx + hw} 352 L${cx + hw} 364 Q${cx} 368 ${cx - hw} 364 Z`, fill: p.shadow, opacity: 0.7, layer: 'shade' },
    { kind: 'path', d: `M${cx - sw - 14} 226 Q${cx - sw - 26} 236 ${cx - sw - 36} 232`, fill: 'none', stroke: INK_SOFT, strokeWidth: 0.7, opacity: 0.65, layer: 'shade' },
    { kind: 'path', d: `M${cx + sw + 14} 226 Q${cx + sw + 26} 236 ${cx + sw + 36} 232`, fill: 'none', stroke: INK_SOFT, strokeWidth: 0.7, opacity: 0.65, layer: 'shade' }
  );

  // Squared mitered cuffs + placket slit
  out.push(
    { kind: 'path', d: `M${cx - sw - 47} 325 L${cx - sw - 13} 333 L${cx - sw - 16} 354 L${cx - sw - 50} 346 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw + 47} 325 L${cx + sw + 13} 333 L${cx + sw + 16} 354 L${cx + sw + 50} 346 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.4, layer: 'detail' }
  );

  // Curved armscye seam lines
  out.push(
    { kind: 'path', d: `M${cx - sw} 98 C${cx - sw + 6} 128 ${cx - hw + 6} 152 ${cx - hw - 1} 174`, fill: 'none', stroke: INK, strokeWidth: 1.15, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw} 98 C${cx + sw - 6} 128 ${cx + hw - 6} 152 ${cx + hw + 1} 174`, fill: 'none', stroke: INK, strokeWidth: 1.15, layer: 'detail' }
  );

  if (side === 'front') {
    // Inside back neck facing shadow + collar stand + rolled collar points
    out.push(
      { kind: 'path', d: `M${cx - 32} 76 Q${cx} 92 ${cx + 32} 76 Q${cx} 62 ${cx - 32} 76 Z`, fill: p.inside, stroke: INK, strokeWidth: 1.0, layer: 'shade' },
      { kind: 'path', d: `M${cx - 32} 74 C${cx - 12} 66 ${cx + 12} 66 ${cx + 32} 74 L${cx + 46} 102 L${cx + 12} 108 L${cx} 88 L${cx - 12} 108 L${cx - 46} 102 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.45, strokeLinejoin: 'round', layer: 'detail' },
      { kind: 'path', d: `M${cx - 30} 76 Q${cx} 90 ${cx + 30} 76`, fill: 'none', stroke: INK, strokeWidth: 1.0, layer: 'detail' }
    );

    // Center front placket + 7 matte horn buttons
    out.push({ kind: 'rect', x: cx - 8, y: 92, width: 16, height: 274, fill: p.trim, stroke: INK, strokeWidth: 1.15, layer: 'detail' });
    [116, 155, 194, 233, 272, 311, 346].forEach((by) => {
      out.push(...buttonWithHoles(cx, by, 3.6, true));
    });

    // Twin bellows chest pockets with mitered flaps
    if (opts.showPockets) {
      [-1, 1].forEach((dir) => {
        const px = dir < 0 ? cx - 64 : cx + 18;
        out.push(
          { kind: 'rect', x: px, y: 162, width: 46, height: 58, rx: 1.5, fill: p.pocket, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
          // Box pleat folds
          { kind: 'line', x1: px + 18, y1: 180, x2: px + 18, y2: 220, stroke: INK_SOFT, strokeWidth: 0.85, layer: 'detail' },
          { kind: 'line', x1: px + 28, y1: 180, x2: px + 28, y2: 220, stroke: INK_SOFT, strokeWidth: 0.85, layer: 'detail' },
          // Pocket flap
          { kind: 'path', d: `M${px - 2} 160 L${px + 48} 160 L${px + 45} 180 L${px + 23} 187 L${px + 1} 180 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.25, strokeLinejoin: 'round', layer: 'detail' },
          ...buttonWithHoles(px + 23, 174, 2.7, false)
        );
        if (opts.showTopstitch) {
          out.push(barTack(px + 3, 165, true), barTack(px + 43, 165, true));
        }
      });
    }

    // Twin-needle topstitching
    if (opts.showTopstitch) {
      out.push(
        { kind: 'line', x1: cx - 5.5, y1: 94, x2: cx - 5.5, y2: 364, stroke: STITCH, strokeWidth: 0.7, strokeDasharray: '3 2.5', layer: 'stitch' },
        { kind: 'line', x1: cx + 5.5, y1: 94, x2: cx + 5.5, y2: 364, stroke: STITCH, strokeWidth: 0.7, strokeDasharray: '3 2.5', layer: 'stitch' },
        { kind: 'path', d: `M${cx - hw + 2} 352 Q${cx} 356 ${cx + hw - 2} 352`, fill: 'none', stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '3 2.5', layer: 'stitch' },
        { kind: 'path', d: `M${cx - sw + 3} 102 C${cx - sw + 9} 131 ${cx - hw + 9} 154 ${cx - hw + 3} 176`, fill: 'none', stroke: STITCH, strokeWidth: 0.7, strokeDasharray: '2.5 2.5', layer: 'stitch' },
        { kind: 'path', d: `M${cx + sw - 3} 102 C${cx + sw - 9} 131 ${cx + hw - 9} 154 ${cx + hw - 3} 176`, fill: 'none', stroke: STITCH, strokeWidth: 0.7, strokeDasharray: '2.5 2.5', layer: 'stitch' }
      );
    }

    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - hw - 1, cx + hw + 1, 140, fmtUnit(57.0 + d * 0.4, opts.units)));
    }
  } else {
    // Back collar stand
    out.push(
      { kind: 'path', d: `M${cx - 34} 75 Q${cx} 62 ${cx + 34} 75 L${cx + 38} 88 Q${cx} 96 ${cx - 38} 88 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.45, layer: 'detail' }
    );
    // Double-needle back yoke + locker loop + box pleat
    out.push(
      { kind: 'path', d: `M${cx - sw + 6} 134 Q${cx} 138 ${cx + sw - 6} 134`, fill: 'none', stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      { kind: 'rect', x: cx - 5, y: 129, width: 10, height: 14, rx: 1, fill: p.inside, stroke: INK, strokeWidth: 0.9, layer: 'detail' },
      { kind: 'line', x1: cx - 10, y1: 137, x2: cx - 10, y2: 205, stroke: INK_SOFT, strokeWidth: 0.85, layer: 'detail' },
      { kind: 'line', x1: cx + 10, y1: 137, x2: cx + 10, y2: 205, stroke: INK_SOFT, strokeWidth: 0.85, layer: 'detail' }
    );
    if (opts.showTopstitch) {
      out.push(
        { kind: 'path', d: `M${cx - sw + 6} 138 Q${cx} 142 ${cx + sw - 6} 138`, fill: 'none', stroke: STITCH, strokeWidth: 0.7, strokeDasharray: '3 2.5', layer: 'stitch' },
        { kind: 'path', d: `M${cx - hw + 2} 352 Q${cx} 356 ${cx + hw - 2} 352`, fill: 'none', stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '3 2.5', layer: 'stitch' }
      );
    }
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + sw + 22, 84, 364, fmtUnit(72.0, opts.units)));
    }
  }
  return out;
}

function buildTshirt(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const hw = 74 + d * 0.7;
  const sw = 80 + d * 0.85;
  const out: SvgPrimitive[] = [];

  // Torso block
  out.push({
    kind: 'path',
    d: `M${cx - 34} 78 Q${cx} ${side === 'front' ? 108 : 88} ${cx + 34} 78 L${cx + sw} 98 Q${cx + sw + 2} 135 ${cx + hw + 2} 174 L${cx + hw} 356 Q${cx} 360 ${cx - hw} 356 L${cx - hw - 2} 174 Q${cx - sw - 2} 135 ${cx - sw} 98 Z`,
    fill: p.body,
    stroke: INK,
    strokeWidth: 1.65,
    strokeLinejoin: 'round',
    layer: 'base',
  });

  // Short drop-shoulder sleeves
  out.push(
    { kind: 'path', d: `M${cx - sw} 98 L${cx - sw - 38} 194 L${cx - sw - 4} 214 L${cx - hw + 1} 174`, fill: p.body, stroke: INK, strokeWidth: 1.65, strokeLinejoin: 'round', layer: 'base' },
    { kind: 'path', d: `M${cx + sw} 98 L${cx + sw + 38} 194 L${cx + sw + 4} 214 L${cx + hw - 1} 174`, fill: p.body, stroke: INK, strokeWidth: 1.65, strokeLinejoin: 'round', layer: 'base' },
    // Armscyes
    { kind: 'path', d: `M${cx - sw} 98 C${cx - sw + 4} 126 ${cx - hw + 6} 152 ${cx - hw - 1} 174`, fill: 'none', stroke: INK, strokeWidth: 1.15, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw} 98 C${cx + sw - 4} 126 ${cx + hw - 6} 152 ${cx + hw + 1} 174`, fill: 'none', stroke: INK, strokeWidth: 1.15, layer: 'detail' }
  );

  // Subtle fabric fold shadows
  out.push(
    { kind: 'path', d: `M${cx - hw} 342 Q${cx} 346 ${cx + hw} 342 L${cx + hw} 356 Q${cx} 360 ${cx - hw} 356 Z`, fill: p.shadow, opacity: 0.7, layer: 'shade' },
    { kind: 'path', d: `M${cx - 42} 195 Q${cx - 38} 250 ${cx - 44} 320`, fill: 'none', stroke: INK_SOFT, strokeWidth: 0.65, opacity: 0.4, layer: 'shade' },
    { kind: 'path', d: `M${cx + 42} 195 Q${cx + 38} 250 ${cx + 44} 320`, fill: 'none', stroke: INK_SOFT, strokeWidth: 0.65, opacity: 0.4, layer: 'shade' }
  );

  // Crew neck rib collar
  if (side === 'front') {
    out.push(
      { kind: 'path', d: `M${cx - 34} 78 Q${cx} 118 ${cx + 34} 78 L${cx + 28} 72 Q${cx} 102 ${cx - 28} 72 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.35, layer: 'detail' },
      // Back neck inside crescent + twill tape
      { kind: 'path', d: `M${cx - 28} 72 Q${cx} 66 ${cx + 28} 72 Q${cx} 96 ${cx - 28} 72 Z`, fill: p.inside, stroke: INK, strokeWidth: 1.0, layer: 'shade' },
      { kind: 'path', d: `M${cx - 27} 77 Q${cx} 71 ${cx + 27} 77`, fill: 'none', stroke: INK_SOFT, strokeWidth: 0.8, layer: 'detail' }
    );
    // Optional chest patch pocket
    if (opts.showPockets) {
      const px = cx + 22;
      out.push({
        kind: 'path',
        d: `M${px} 162 L${px + 36} 162 L${px + 36} 198 L${px + 18} 206 L${px} 198 Z`,
        fill: p.pocket,
        stroke: INK,
        strokeWidth: 1.2,
        layer: 'detail',
      });
      if (opts.showTopstitch) {
        out.push(barTack(px + 3, 165), barTack(px + 33, 165));
      }
    }
    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - hw, cx + hw, 240, fmtUnit(58.0 + d * 0.45, opts.units)));
    }
  } else {
    out.push(
      { kind: 'path', d: `M${cx - 34} 78 Q${cx} 94 ${cx + 34} 78 L${cx + 29} 72 Q${cx} 84 ${cx - 29} 72 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.35, layer: 'detail' }
    );
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + sw + 22, 74, 356, fmtUnit(70.5, opts.units)));
    }
  }

  // Twin-needle coverstitching on hem & sleeves
  if (opts.showTopstitch) {
    out.push(
      { kind: 'path', d: `M${cx - hw + 2} 342 Q${cx} 346 ${cx + hw - 2} 342`, fill: 'none', stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '2.5 2', layer: 'stitch' },
      { kind: 'path', d: `M${cx - hw + 2} 346 Q${cx} 350 ${cx + hw - 2} 346`, fill: 'none', stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '2.5 2', layer: 'stitch' },
      { kind: 'line', x1: cx - sw - 33, y1: 184, x2: cx - sw - 1, y2: 204, stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '2.5 2', layer: 'stitch' },
      { kind: 'line', x1: cx + sw + 33, y1: 184, x2: cx + sw + 1, y2: 204, stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '2.5 2', layer: 'stitch' }
    );
  }
  return out;
}

function buildHoodie(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const hw = 79 + d * 0.65;
  const sw = 88 + d * 0.75;
  const out: SvgPrimitive[] = [];

  // Torso body
  out.push({
    kind: 'path',
    d: `M${cx - 38} 96 L${cx + 38} 96 L${cx + sw} 112 Q${cx + sw + 2} 148 ${cx + hw + 2} 188 L${cx + hw} 322 L${cx - hw} 322 L${cx - hw - 2} 188 Q${cx - sw - 2} 148 ${cx - sw} 112 Z`,
    fill: p.body,
    stroke: INK,
    strokeWidth: 1.7,
    strokeLinejoin: 'round',
    layer: 'base',
  });

  // 2×2 Rib waistband
  out.push(
    { kind: 'rect', x: cx - hw + 4, y: 322, width: (hw - 4) * 2, height: 34, fill: p.rib, stroke: INK, strokeWidth: 1.5, layer: 'detail' },
    ...ribHatchLines(cx - hw + 4, cx + hw - 4, 323, 355, 5)
  );

  // Drop-shoulder wide sleeves + rib cuffs
  out.push(
    { kind: 'path', d: `M${cx - sw} 112 C${cx - sw - 24} 164 ${cx - sw - 42} 234 ${cx - sw - 42} 316 L${cx - sw - 12} 322 C${cx - sw - 8} 254 ${cx - hw - 4} 214 ${cx - hw + 1} 188`, fill: p.body, stroke: INK, strokeWidth: 1.7, strokeLinejoin: 'round', layer: 'base' },
    { kind: 'path', d: `M${cx + sw} 112 C${cx + sw + 24} 164 ${cx + sw + 42} 234 ${cx + sw + 42} 316 L${cx + sw + 12} 322 C${cx + sw + 8} 254 ${cx + hw + 4} 214 ${cx + hw - 1} 188`, fill: p.body, stroke: INK, strokeWidth: 1.7, strokeLinejoin: 'round', layer: 'base' },
    { kind: 'path', d: `M${cx - sw - 41} 316 L${cx - sw - 13} 322 L${cx - sw - 15} 348 L${cx - sw - 43} 342 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw + 41} 316 L${cx + sw + 13} 322 L${cx + sw + 15} 348 L${cx + sw + 43} 342 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.4, layer: 'detail' }
  );

  // Curved drop-shoulder armscye
  out.push(
    { kind: 'path', d: `M${cx - sw} 112 L${cx - hw - 1} 188`, fill: 'none', stroke: INK, strokeWidth: 1.2, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw} 112 L${cx + hw + 1} 188`, fill: 'none', stroke: INK, strokeWidth: 1.2, layer: 'detail' }
  );

  if (side === 'front') {
    // 3-piece lined hood sitting behind neckline with overlap front
    out.push(
      { kind: 'path', d: `M${cx - 38} 96 C${cx - 56} 62 ${cx - 40} 36 ${cx} 36 C${cx + 40} 36 ${cx + 56} 62 ${cx + 38} 96 Z`, fill: p.shadow, stroke: INK, strokeWidth: 1.6, strokeLinejoin: 'round', layer: 'base' },
      { kind: 'path', d: `M${cx - 26} 96 C${cx - 34} 68 ${cx - 24} 46 ${cx} 46 C${cx + 24} 46 ${cx + 34} 68 ${cx + 26} 96 Z`, fill: p.inside, stroke: INK, strokeWidth: 1.1, layer: 'shade' },
      // Crossover neck edge
      { kind: 'path', d: `M${cx - 38} 96 L${cx + 6} 118 L${cx + 38} 96`, fill: 'none', stroke: INK, strokeWidth: 1.3, layer: 'detail' },
      // Eyelets + flat woven drawstrings
      { kind: 'circle', cx: cx - 16, cy: 112, r: 2.6, fill: p.inside, stroke: INK, strokeWidth: 1.1, layer: 'detail' },
      { kind: 'circle', cx: cx + 16, cy: 112, r: 2.6, fill: p.inside, stroke: INK, strokeWidth: 1.1, layer: 'detail' },
      { kind: 'path', d: `M${cx - 16} 114 C${cx - 18} 142 ${cx - 14} 162 ${cx - 15} 184`, fill: 'none', stroke: INK, strokeWidth: 2.0, strokeLinecap: 'round', layer: 'detail' },
      { kind: 'path', d: `M${cx + 16} 114 C${cx + 18} 142 ${cx + 14} 168 ${cx + 16} 192`, fill: 'none', stroke: INK, strokeWidth: 2.0, strokeLinecap: 'round', layer: 'detail' },
      // Metal aglet tips
      { kind: 'rect', x: cx - 16.5, y: 180, width: 3, height: 7, fill: '#B6B0A6', stroke: INK, strokeWidth: 0.7, layer: 'detail' },
      { kind: 'rect', x: cx + 14.5, y: 188, width: 3, height: 7, fill: '#B6B0A6', stroke: INK, strokeWidth: 0.7, layer: 'detail' }
    );

    // Kangaroo pocket
    if (opts.showPockets) {
      out.push({
        kind: 'path',
        d: `M${cx - 46} 230 L${cx + 46} 230 L${cx + 62} 288 L${cx + 58} 322 L${cx - 58} 322 L${cx - 62} 288 Z`,
        fill: p.pocket,
        stroke: INK,
        strokeWidth: 1.4,
        strokeLinejoin: 'round',
        layer: 'detail',
      });
      if (opts.showTopstitch) {
        out.push(
          barTack(cx - 46, 232, true),
          barTack(cx + 46, 232, true),
          { kind: 'path', d: `M${cx - 44} 235 L${cx + 44} 235 L${cx + 57} 286 L${cx + 54} 320 M${cx - 54} 320 L${cx - 57} 286 L${cx - 44} 235`, fill: 'none', stroke: STITCH, strokeWidth: 0.7, strokeDasharray: '3 2.5', layer: 'stitch' }
        );
      }
    }

    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - hw, cx + hw, 166, fmtUnit(62.0 + d * 0.4, opts.units)));
    }
  } else {
    // Back hood resting flat over upper back with center seam gusset
    out.push(
      { kind: 'path', d: `M${cx - 44} 96 C${cx - 58} 138 ${cx - 42} 172 ${cx} 176 C${cx + 42} 172 ${cx + 58} 138 ${cx + 44} 96 C${cx + 40} 52 ${cx + 22} 38 ${cx} 38 C${cx - 22} 38 ${cx - 40} 52 ${cx - 44} 96 Z`, fill: p.shadow, stroke: INK, strokeWidth: 1.6, strokeLinejoin: 'round', layer: 'detail' },
      // 3-piece center panel seams
      { kind: 'path', d: `M${cx - 10} 40 Q${cx - 12} 106 ${cx - 10} 174`, fill: 'none', stroke: INK, strokeWidth: 0.95, layer: 'detail' },
      { kind: 'path', d: `M${cx + 10} 40 Q${cx + 12} 106 ${cx + 10} 174`, fill: 'none', stroke: INK, strokeWidth: 0.95, layer: 'detail' }
    );
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + sw + 22, 96, 356, fmtUnit(69.0, opts.units)));
    }
  }
  return out;
}

function buildBomber(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const hw = 79 + d * 0.6;
  const sw = 84 + d * 0.7;
  const out: SvgPrimitive[] = [];

  // Rounded blouson torso shell
  out.push({
    kind: 'path',
    d: `M${cx - 34} 84 Q${cx} 74 ${cx + 34} 84 L${cx + sw} 100 Q${cx + sw + 8} 195 ${cx + hw + 4} 316 L${cx - hw - 4} 316 Q${cx - sw - 8} 195 ${cx - sw} 100 Z`,
    fill: p.body,
    stroke: INK,
    strokeWidth: 1.7,
    strokeLinejoin: 'round',
    layer: 'base',
  });

  // Full-volume blouson sleeves with subtle ruching lines
  out.push(
    { kind: 'path', d: `M${cx - sw} 100 C${cx - sw - 26} 140 ${cx - sw - 46} 225 ${cx - sw - 40} 312 L${cx - sw - 10} 318 C${cx - sw - 6} 252 ${cx - hw - 2} 214 ${cx - hw} 182`, fill: p.body, stroke: INK, strokeWidth: 1.7, strokeLinejoin: 'round', layer: 'base' },
    { kind: 'path', d: `M${cx + sw} 100 C${cx + sw + 26} 140 ${cx + sw + 46} 225 ${cx + sw + 40} 312 L${cx + sw + 10} 318 C${cx + sw + 6} 252 ${cx + hw + 2} 214 ${cx + hw} 182`, fill: p.body, stroke: INK, strokeWidth: 1.7, strokeLinejoin: 'round', layer: 'base' },
    // Sleeve rib cuffs
    { kind: 'path', d: `M${cx - sw - 39} 312 L${cx - sw - 11} 318 L${cx - sw - 14} 342 L${cx - sw - 41} 336 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw + 39} 312 L${cx + sw + 11} 318 L${cx + sw + 14} 342 L${cx + sw + 41} 336 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
    // Waist rib band
    { kind: 'rect', x: cx - hw + 4, y: 316, width: (hw - 4) * 2, height: 32, fill: p.rib, stroke: INK, strokeWidth: 1.5, layer: 'detail' },
    ...ribHatchLines(cx - hw + 4, cx + hw - 4, 317, 347, 5)
  );

  // Ribbed baseball collar
  out.push(
    { kind: 'path', d: `M${cx - 34} 84 Q${cx} 70 ${cx + 34} 84 Q${cx} ${side === 'front' ? 110 : 94} ${cx - 34} 84 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.45, layer: 'detail' }
  );

  if (side === 'front') {
    // 2-way center metal zipper + storm flap stitch outline
    out.push(...zipperTeeth(cx, 102, 346));
    if (opts.showTopstitch) {
      out.push(
        { kind: 'rect', x: cx - 12, y: 102, width: 24, height: 244, fill: 'none', stroke: STITCH, strokeWidth: 0.7, strokeDasharray: '3 2.5', layer: 'stitch' },
        { kind: 'line', x1: cx - sw + 4, y1: 108, x2: cx - hw + 2, y2: 184, stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '3 2.5', layer: 'stitch' },
        { kind: 'line', x1: cx + sw - 4, y1: 108, x2: cx + hw - 2, y2: 184, stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '3 2.5', layer: 'stitch' }
      );
    }

    // Angled snap welt pockets + utility sleeve zip pocket
    if (opts.showPockets) {
      out.push(
        { kind: 'path', d: `M${cx - 56} 226 L${cx - 34} 282 L${cx - 24} 278 L${cx - 46} 222 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
        { kind: 'path', d: `M${cx + 56} 226 L${cx + 34} 282 L${cx + 24} 278 L${cx + 46} 222 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
        // Sleeve utility zip pocket + pen slots
        { kind: 'rect', x: cx - sw - 33, y: 170, width: 22, height: 38, rx: 1, fill: p.pocket, stroke: INK, strokeWidth: 1.15, transform: `rotate(11 ${cx - sw - 22} 189)`, layer: 'detail' },
        { kind: 'line', x1: cx - sw - 36, y1: 175, x2: cx - sw - 29, y2: 205, stroke: INK, strokeWidth: 1.1, layer: 'detail' }
      );
    }

    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - hw, cx + hw, 150, fmtUnit(61.0 + d * 0.4, opts.units)));
    }
  } else {
    // Classic MA-1 back raglan/yoke panel + horizontal shoulder seams
    out.push(
      { kind: 'path', d: `M${cx - sw} 100 C${cx - sw + 10} 138 ${cx - hw + 4} 166 ${cx - hw} 184`, fill: 'none', stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      { kind: 'path', d: `M${cx + sw} 100 C${cx + sw - 10} 138 ${cx + hw - 4} 166 ${cx + hw} 184`, fill: 'none', stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      { kind: 'path', d: `M${cx - 32} 96 L${cx - 36} 316`, fill: 'none', stroke: INK_SOFT, strokeWidth: 0.75, opacity: 0.55, layer: 'shade' },
      { kind: 'path', d: `M${cx + 32} 96 L${cx + 36} 316`, fill: 'none', stroke: INK_SOFT, strokeWidth: 0.75, opacity: 0.55, layer: 'shade' }
    );
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + sw + 22, 86, 348, fmtUnit(65.0, opts.units)));
    }
  }
  return out;
}

function buildTrouser(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const waistHalf = 52 + d * 0.45;
  const hipHalf = 66 + d * 0.55;
  const hemHalf = 34 + d * 0.4;
  const out: SvgPrimitive[] = [];

  // Full trouser leg block (both legs)
  const legD = `M${cx - waistHalf} 68 L${cx + waistHalf} 68 L${cx + hipHalf} 156 L${cx + hemHalf + 26} 366 L${cx + 8} 366 L${cx} 178 L${cx - 8} 366 L${cx - hemHalf - 26} 366 L${cx - hipHalf} 156 Z`;
  out.push({ kind: 'path', d: legD, fill: p.body, stroke: INK, strokeWidth: 1.7, strokeLinejoin: 'round', layer: 'base' });

  // Waistband + belt loops
  out.push({ kind: 'rect', x: cx - waistHalf, y: 54, width: waistHalf * 2, height: 18, fill: p.trim, stroke: INK, strokeWidth: 1.5, layer: 'detail' });
  [-0.75, -0.32, 0.32, 0.75].forEach((frac) => {
    const lx = cx + waistHalf * frac - 2.5;
    out.push({ kind: 'rect', x: lx, y: 52, width: 5, height: 22, fill: p.body, stroke: INK, strokeWidth: 1.0, layer: 'detail' });
  });

  // Center crease / grainline fold
  out.push(
    { kind: 'line', x1: cx - hipHalf * 0.48, y1: 120, x2: cx - hemHalf * 0.48 - 12, y2: 356, stroke: INK_SOFT, strokeWidth: 0.65, strokeDasharray: '6 4', opacity: 0.45, layer: 'shade' },
    { kind: 'line', x1: cx + hipHalf * 0.48, y1: 120, x2: cx + hemHalf * 0.48 + 12, y2: 356, stroke: INK_SOFT, strokeWidth: 0.65, strokeDasharray: '6 4', opacity: 0.45, layer: 'shade' }
  );

  if (side === 'front') {
    // Extended waistband tab + horn button
    out.push(...buttonWithHoles(cx + 8, 63, 3.2, false));
    // J-stitch zipper fly
    out.push(
      { kind: 'line', x1: cx, y1: 72, x2: cx, y2: 178, stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      { kind: 'path', d: `M${cx + 12} 72 L${cx + 12} 148 Q${cx + 12} 162 ${cx} 162`, fill: 'none', stroke: INK, strokeWidth: 1.05, layer: 'detail' }
    );
    // Double front pleats
    out.push(
      { kind: 'line', x1: cx - 22, y1: 72, x2: cx - 28, y2: 128, stroke: INK, strokeWidth: 1.1, layer: 'detail' },
      { kind: 'line', x1: cx + 22, y1: 72, x2: cx + 28, y2: 128, stroke: INK, strokeWidth: 1.1, layer: 'detail' }
    );
    // Slash hip pockets + optional cargo bellows pockets
    if (opts.showPockets) {
      out.push(
        { kind: 'path', d: `M${cx - waistHalf + 4} 72 L${cx - waistHalf + 18} 138`, fill: 'none', stroke: INK, strokeWidth: 1.25, layer: 'detail' },
        { kind: 'path', d: `M${cx + waistHalf - 4} 72 L${cx + waistHalf - 18} 138`, fill: 'none', stroke: INK, strokeWidth: 1.25, layer: 'detail' },
        // Cargo bellows pockets on mid-thigh
        { kind: 'rect', x: cx - hipHalf + 4, y: 196, width: 32, height: 52, rx: 1, fill: p.pocket, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
        { kind: 'path', d: `M${cx - hipHalf + 2} 196 L${cx - hipHalf + 38} 196 L${cx - hipHalf + 35} 210 L${cx - hipHalf + 5} 210 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.15, layer: 'detail' },
        { kind: 'rect', x: cx + hipHalf - 36, y: 196, width: 32, height: 52, rx: 1, fill: p.pocket, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
        { kind: 'path', d: `M${cx + hipHalf - 38} 196 L${cx + hipHalf - 2} 196 L${cx + hipHalf - 5} 210 L${cx + hipHalf - 35} 210 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.15, layer: 'detail' }
      );
    }
    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - waistHalf, cx + waistHalf, 44, fmtUnit(41.5 + d * 0.35, opts.units)));
    }
  } else {
    // Center back rise seam + back yoke darts + twin welt pockets
    out.push(
      { kind: 'line', x1: cx, y1: 72, x2: cx, y2: 178, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
      { kind: 'line', x1: cx - 26, y1: 72, x2: cx - 24, y2: 102, stroke: INK, strokeWidth: 1.0, layer: 'detail' },
      { kind: 'line', x1: cx + 26, y1: 72, x2: cx + 24, y2: 102, stroke: INK, strokeWidth: 1.0, layer: 'detail' }
    );
    if (opts.showPockets) {
      out.push(
        { kind: 'rect', x: cx - 44, y: 108, width: 30, height: 8, fill: p.trim, stroke: INK, strokeWidth: 1.1, layer: 'detail' },
        ...buttonWithHoles(cx - 29, 112, 2.2, false),
        { kind: 'rect', x: cx + 14, y: 108, width: 30, height: 8, fill: p.trim, stroke: INK, strokeWidth: 1.1, layer: 'detail' },
        ...buttonWithHoles(cx + 29, 112, 2.2, false)
      );
    }
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + hipHalf + 24, 54, 366, fmtUnit(105.0, opts.units)));
    }
  }

  if (opts.showTopstitch) {
    out.push(
      { kind: 'line', x1: cx - hemHalf - 25, y1: 356, x2: cx - 9, y2: 356, stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '3 2', layer: 'stitch' },
      { kind: 'line', x1: cx + 9, y1: 356, x2: cx + hemHalf + 25, y2: 356, stroke: STITCH, strokeWidth: 0.75, strokeDasharray: '3 2', layer: 'stitch' }
    );
  }
  return out;
}

function buildDenimJacket(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const hw = 72 + d * 0.55;
  const sw = 80 + d * 0.65;
  const out: SvgPrimitive[] = [];

  // Shorter cropped boxy silhouette
  out.push({
    kind: 'path',
    d: `M${cx - 32} 84 Q${cx} 74 ${cx + 32} 84 L${cx + sw} 102 L${cx + hw + 2} 178 L${cx + hw - 4} 330 L${cx - hw + 4} 330 L${cx - hw - 2} 178 L${cx - sw} 102 Z`,
    fill: p.body,
    stroke: INK,
    strokeWidth: 1.7,
    strokeLinejoin: 'round',
    layer: 'base',
  });

  // Sleeves + buttoned cuffs
  out.push(
    { kind: 'path', d: `M${cx - sw} 102 L${cx - sw - 42} 318 L${cx - sw - 12} 326 L${cx - hw} 178`, fill: p.body, stroke: INK, strokeWidth: 1.7, strokeLinejoin: 'round', layer: 'base' },
    { kind: 'path', d: `M${cx + sw} 102 L${cx + sw + 42} 318 L${cx + sw + 12} 326 L${cx + hw} 178`, fill: p.body, stroke: INK, strokeWidth: 1.7, strokeLinejoin: 'round', layer: 'base' },
    { kind: 'path', d: `M${cx - sw - 42} 318 L${cx - sw - 12} 326 L${cx - sw - 15} 346 L${cx - sw - 45} 338 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw + 42} 318 L${cx + sw + 12} 326 L${cx + sw + 15} 346 L${cx + sw + 45} 338 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
    // Structured waistband
    { kind: 'rect', x: cx - hw + 4, y: 314, width: (hw - 4) * 2, height: 18, fill: p.trim, stroke: INK, strokeWidth: 1.45, layer: 'detail' }
  );

  if (side === 'front') {
    // Pointed Trucker collar
    out.push(
      { kind: 'path', d: `M${cx - 32} 84 L${cx - 44} 112 L${cx - 10} 116 L${cx} 96 L${cx + 10} 116 L${cx + 44} 112 L${cx + 32} 84 Q${cx} 74 ${cx - 32} 84 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.45, strokeLinejoin: 'round', layer: 'detail' },
      // Signature Type-III V-panel vertical felled seams
      { kind: 'line', x1: cx - 36, y1: 115, x2: cx - 22, y2: 314, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
      { kind: 'line', x1: cx - 26, y1: 115, x2: cx - 14, y2: 314, stroke: INK_SOFT, strokeWidth: 0.9, layer: 'detail' },
      { kind: 'line', x1: cx + 36, y1: 115, x2: cx + 22, y2: 314, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
      { kind: 'line', x1: cx + 26, y1: 115, x2: cx + 14, y2: 314, stroke: INK_SOFT, strokeWidth: 0.9, layer: 'detail' },
      // Placket & shank buttons
      { kind: 'rect', x: cx - 8, y: 98, width: 16, height: 234, fill: p.trim, stroke: INK, strokeWidth: 1.15, layer: 'detail' }
    );
    [126, 170, 214, 258, 300, 323].forEach((by) => {
      out.push(...buttonWithHoles(cx, by, 3.8, true));
    });
    if (opts.showPockets) {
      [-1, 1].forEach((dir) => {
        const px = dir < 0 ? cx - 60 : cx + 18;
        out.push(
          { kind: 'path', d: `M${px} 152 L${px + 42} 152 L${px + 38} 198 L${px + 4} 198 Z`, fill: p.pocket, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
          { kind: 'path', d: `M${px - 2} 150 L${px + 44} 150 L${px + 40} 168 L${px + 21} 176 L${px + 2} 168 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
          ...buttonWithHoles(px + 21, 162, 2.7, false)
        );
      });
    }
    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - hw, cx + hw, 232, fmtUnit(56.0 + d * 0.4, opts.units)));
    }
  } else {
    // Classic back yoke + 2 tapered felled vertical seams + waist adjuster tabs
    out.push(
      { kind: 'path', d: `M${cx - 34} 84 Q${cx} 74 ${cx + 34} 84 L${cx + 36} 96 Q${cx} 102 ${cx - 36} 96 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
      { kind: 'path', d: `M${cx - sw + 4} 138 L${cx + sw - 4} 138`, fill: 'none', stroke: INK, strokeWidth: 1.3, layer: 'detail' },
      { kind: 'line', x1: cx - 44, y1: 138, x2: cx - 32, y2: 314, stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      { kind: 'line', x1: cx + 44, y1: 138, x2: cx + 32, y2: 314, stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      // Waist cinch tabs with buttons
      { kind: 'rect', x: cx - hw + 10, y: 317, width: 24, height: 12, fill: p.body, stroke: INK, strokeWidth: 1.0, layer: 'detail' },
      ...buttonWithHoles(cx - hw + 18, 323, 2.6, false),
      { kind: 'rect', x: cx + hw - 34, y: 317, width: 24, height: 12, fill: p.body, stroke: INK, strokeWidth: 1.0, layer: 'detail' },
      ...buttonWithHoles(cx + hw - 18, 323, 2.6, false)
    );
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + sw + 22, 86, 332, fmtUnit(63.0, opts.units)));
    }
  }
  return out;
}

function buildPolo(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const hw = 71 + d * 0.6;
  const sw = 78 + d * 0.7;
  const out: SvgPrimitive[] = [];

  out.push({
    kind: 'path',
    d: `M${cx - 32} 76 Q${cx} 70 ${cx + 32} 76 L${cx + sw} 98 L${cx + hw} 174 L${cx + hw} 352 Q${cx} 356 ${cx - hw} 352 L${cx - hw} 174 L${cx - sw} 98 Z`,
    fill: p.body,
    stroke: INK,
    strokeWidth: 1.65,
    strokeLinejoin: 'round',
    layer: 'base',
  });

  // Short sleeves with knit rib cuff bands
  out.push(
    { kind: 'path', d: `M${cx - sw} 98 L${cx - sw - 36} 194 L${cx - sw - 2} 214 L${cx - hw} 174`, fill: p.body, stroke: INK, strokeWidth: 1.65, layer: 'base' },
    { kind: 'path', d: `M${cx + sw} 98 L${cx + sw + 36} 194 L${cx + sw + 2} 214 L${cx + hw} 174`, fill: p.body, stroke: INK, strokeWidth: 1.65, layer: 'base' },
    { kind: 'path', d: `M${cx - sw - 36} 194 L${cx - sw - 2} 214 L${cx - sw - 6} 224 L${cx - sw - 40} 204 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.25, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw + 36} 194 L${cx + sw + 2} 214 L${cx + sw + 6} 224 L${cx + sw + 40} 204 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.25, layer: 'detail' }
  );

  // Side split vents at hem
  out.push(
    { kind: 'line', x1: cx - hw, y1: 326, x2: cx - hw, y2: 352, stroke: INK, strokeWidth: 2.0, layer: 'detail' },
    { kind: 'line', x1: cx + hw, y1: 326, x2: cx + hw, y2: 352, stroke: INK, strokeWidth: 2.0, layer: 'detail' }
  );

  if (side === 'front') {
    out.push(
      // Flat knit collar + 2-button reinforced box placket
      { kind: 'path', d: `M${cx - 32} 76 Q${cx} 62 ${cx + 32} 76 L${cx + 42} 106 L${cx + 12} 112 L${cx} 92 L${cx - 12} 112 L${cx - 42} 106 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.4, strokeLinejoin: 'round', layer: 'detail' },
      { kind: 'rect', x: cx - 7, y: 96, width: 14, height: 68, fill: p.trim, stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      ...buttonWithHoles(cx, 118, 3.0, true),
      ...buttonWithHoles(cx, 146, 3.0, true)
    );
    if (opts.showTopstitch) {
      out.push(
        { kind: 'rect', x: cx - 6, y: 156, width: 12, height: 8, fill: 'none', stroke: STITCH, strokeWidth: 0.75, layer: 'stitch' },
        { kind: 'line', x1: cx - 6, y1: 156, x2: cx + 6, y2: 164, stroke: STITCH, strokeWidth: 0.65, layer: 'stitch' },
        { kind: 'line', x1: cx + 6, y1: 156, x2: cx - 6, y2: 164, stroke: STITCH, strokeWidth: 0.65, layer: 'stitch' }
      );
    }
    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - hw, cx + hw, 234, fmtUnit(54.0 + d * 0.4, opts.units)));
    }
  } else {
    out.push(
      { kind: 'path', d: `M${cx - 34} 76 Q${cx} 64 ${cx + 34} 76 L${cx + 38} 92 Q${cx} 100 ${cx - 38} 92 Z`, fill: p.rib, stroke: INK, strokeWidth: 1.4, layer: 'detail' }
    );
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + sw + 22, 76, 352, fmtUnit(71.0, opts.units)));
    }
  }
  return out;
}

function buildDressShirt(opts: GarmentRenderOptions, cx: number, side: 'front' | 'back'): SvgPrimitive[] {
  const p = getPalette(opts.finish);
  const d = fitDelta(opts.fit);
  const hw = 68 + d * 0.55;
  const sw = 76 + d * 0.65;
  const out: SvgPrimitive[] = [];

  // Tailored waist taper + curved shirttail hem
  out.push({
    kind: 'path',
    d: `M${cx - 30} 76 Q${cx} 68 ${cx + 30} 76 L${cx + sw} 98 L${cx + hw} 174 Q${cx + hw - 7} 248 ${cx + hw} 342 Q${cx + hw - 18} 368 ${cx} 370 Q${cx - hw + 18} 368 ${cx - hw} 342 Q${cx - hw + 7} 248 ${cx - hw} 174 L${cx - sw} 98 Z`,
    fill: p.body,
    stroke: INK,
    strokeWidth: 1.6,
    strokeLinejoin: 'round',
    layer: 'base',
  });

  // Fitted long sleeves + single-button barrel cuffs
  out.push(
    { kind: 'path', d: `M${cx - sw} 98 C${cx - sw - 20} 152 ${cx - sw - 38} 234 ${cx - sw - 42} 328 L${cx - sw - 14} 336 C${cx - sw - 10} 262 ${cx - hw - 4} 214 ${cx - hw} 174`, fill: p.body, stroke: INK, strokeWidth: 1.6, layer: 'base' },
    { kind: 'path', d: `M${cx + sw} 98 C${cx + sw + 20} 152 ${cx + sw + 38} 234 ${cx + sw + 42} 328 L${cx + sw + 14} 336 C${cx + sw + 10} 262 ${cx + hw + 4} 214 ${cx + hw} 174`, fill: p.body, stroke: INK, strokeWidth: 1.6, layer: 'base' },
    { kind: 'path', d: `M${cx - sw - 43} 328 L${cx - sw - 13} 336 L${cx - sw - 16} 358 L${cx - sw - 46} 350 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.35, layer: 'detail' },
    { kind: 'path', d: `M${cx + sw + 43} 328 L${cx + sw + 13} 336 L${cx + sw + 16} 358 L${cx + sw + 46} 350 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.35, layer: 'detail' }
  );

  if (side === 'front') {
    // Crisp spread collar & fused stand
    out.push(
      { kind: 'path', d: `M${cx - 30} 76 Q${cx} 92 ${cx + 30} 76 Q${cx} 62 ${cx - 30} 76 Z`, fill: p.inside, stroke: INK, strokeWidth: 1.0, layer: 'shade' },
      { kind: 'path', d: `M${cx - 30} 74 Q${cx} 66 ${cx + 30} 74 L${cx + 48} 102 L${cx + 12} 104 L${cx} 86 L${cx - 12} 104 L${cx - 48} 102 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
      // French placket & mother-of-pearl buttons
      { kind: 'rect', x: cx - 7, y: 92, width: 14, height: 277, fill: p.trim, stroke: INK, strokeWidth: 1.05, layer: 'detail' }
    );
    [114, 152, 190, 228, 266, 304, 342].forEach((by) => {
      out.push(...buttonWithHoles(cx, by, 3.0, true));
    });
    if (opts.showPockets) {
      out.push({
        kind: 'path',
        d: `M${cx + 18} 162 L${cx + 54} 162 L${cx + 54} 200 Q${cx + 54} 210 ${cx + 44} 210 L${cx + 28} 210 Q${cx + 18} 210 ${cx + 18} 200 Z`,
        fill: p.pocket,
        stroke: INK,
        strokeWidth: 1.15,
        layer: 'detail',
      });
    }
    if (opts.showGuides) {
      out.push(...horizontalDimensionGuide(cx - hw, cx + hw, 142, fmtUnit(53.5 + d * 0.35, opts.units)));
    }
  } else {
    out.push(
      { kind: 'path', d: `M${cx - 32} 76 Q${cx} 62 ${cx + 32} 76 L${cx + 35} 90 Q${cx} 96 ${cx - 35} 90 Z`, fill: p.trim, stroke: INK, strokeWidth: 1.4, layer: 'detail' },
      // Back split yoke + double pleats
      { kind: 'line', x1: cx - sw + 4, y1: 132, x2: cx + sw - 4, y2: 132, stroke: INK, strokeWidth: 1.2, layer: 'detail' },
      { kind: 'line', x1: cx - 10, y1: 132, x2: cx - 10, y2: 205, stroke: INK_SOFT, strokeWidth: 0.8, layer: 'detail' },
      { kind: 'line', x1: cx + 10, y1: 132, x2: cx + 10, y2: 205, stroke: INK_SOFT, strokeWidth: 0.8, layer: 'detail' }
    );
    if (opts.showGuides) {
      out.push(...verticalDimensionGuide(cx + sw + 22, 82, 370, fmtUnit(76.5, opts.units)));
    }
  }
  return out;
}

function getCallouts(styleId: GarmentStyleId, fit: GarmentFit): GarmentCalloutSpec[] {
  const meta = GARMENT_STYLE_MAP[styleId];
  const d = fitDelta(fit) * 0.4;
  if (styleId === 'trouser') {
    return [
      { id: 'waist', code: 'W', title: 'Extended waistband (1/2)', measurementCm: meta.chestOrWaistCm + d, note: 'Fused canvas interlining, matte horn closure & 5 belt loops.', x: 190, y: 63, side: 'front' },
      { id: 'fly', code: 'F', title: 'J-stitch front zipper fly', measurementCm: 18.0, note: 'Clean single-needle J-stitch with bartack anchor at bottom.', x: 196, y: 128, side: 'front' },
      { id: 'cargo', code: 'P1', title: 'Bellows cargo thigh pocket', measurementCm: 17.5, note: 'Concealed snap flap, side gusset pleats & tonal bartacks.', x: 136, y: 215, side: 'front' },
      { id: 'outseam', code: 'L', title: 'Total outseam length', measurementCm: meta.lengthCm, note: 'Measured from top edge of waistband down straight outseam.', x: 586, y: 222, side: 'back' },
    ];
  }
  return [
    { id: 'neck', code: 'F', title: 'Collar / neckline construction', measurementCm: 3.8, note: 'Balanced slope with clean edge topstitch & interior stabilizing tape.', x: 190, y: 78, side: 'front' },
    { id: 'chest', code: 'B', title: 'Chest width (1/2 flat)', measurementCm: meta.chestOrWaistCm + d, note: 'Measured straight 2.5 cm below armscye. Tolerance ±0.8 cm.', x: 190, y: 162, side: 'front' },
    { id: 'pocket', code: 'P1', title: 'Primary pocket / closure spec', measurementCm: 13.5, note: 'Reinforced entry corners with dense tonal bartacks.', x: styleId === 'hoodie' ? 190 : 148, y: styleId === 'hoodie' ? 270 : 186, side: 'front' },
    { id: 'cuff', code: 'H', title: 'Sleeve finish & cuff', measurementCm: 6.5, note: 'Clean tension-controlled finishing matching factory SPI spec.', x: 74, y: styleId === 'tshirt' || styleId === 'polo' ? 204 : 340, side: 'front' },
    { id: 'back_len', code: 'A', title: 'Center back length', measurementCm: meta.lengthCm, note: 'Excluding collar stand / hood. Double-needle felled seams.', x: 525, y: 230, side: 'back' },
  ];
}

export function buildGarmentCad(opts: GarmentRenderOptions): GeneratedGarmentCad {
  const meta = GARMENT_STYLE_MAP[opts.styleId];
  const builders: Record<
    GarmentStyleId,
    (o: GarmentRenderOptions, cx: number, side: 'front' | 'back') => SvgPrimitive[]
  > = {
    overshirt: buildOvershirt,
    tshirt: buildTshirt,
    hoodie: buildHoodie,
    bomber: buildBomber,
    trouser: buildTrouser,
    denim_jacket: buildDenimJacket,
    polo: buildPolo,
    dress_shirt: buildDressShirt,
  };
  const fn = builders[opts.styleId];
  return {
    meta,
    frontPrimitives: fn(opts, 190, 'front'),
    backPrimitives: fn(opts, 525, 'back'),
    callouts: getCallouts(opts.styleId, opts.fit),
  };
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function primitiveToXml(p: SvgPrimitive): string {
  const dash = 'strokeDasharray' in p && p.strokeDasharray ? ` stroke-dasharray="${escapeXml(p.strokeDasharray)}"` : '';
  const op = 'opacity' in p && p.opacity !== undefined ? ` opacity="${p.opacity}"` : '';
  if (p.kind === 'path') {
    const fill = p.fill ? ` fill="${escapeXml(p.fill)}"` : ' fill="none"';
    const stroke = p.stroke ? ` stroke="${escapeXml(p.stroke)}"` : '';
    const sw = p.strokeWidth !== undefined ? ` stroke-width="${p.strokeWidth}"` : '';
    const cap = p.strokeLinecap ? ` stroke-linecap="${p.strokeLinecap}"` : '';
    const join = p.strokeLinejoin ? ` stroke-linejoin="${p.strokeLinejoin}"` : '';
    return `  <path d="${escapeXml(p.d)}"${fill}${stroke}${sw}${dash}${cap}${join}${op} />`;
  }
  if (p.kind === 'line') {
    return `  <line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${escapeXml(p.stroke ?? INK)}" stroke-width="${p.strokeWidth ?? 1}"${dash}${op} />`;
  }
  if (p.kind === 'rect') {
    const rx = p.rx ? ` rx="${p.rx}"` : '';
    const tf = p.transform ? ` transform="${escapeXml(p.transform)}"` : '';
    return `  <rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}"${rx} fill="${escapeXml(p.fill ?? 'none')}" stroke="${escapeXml(p.stroke ?? 'none')}" stroke-width="${p.strokeWidth ?? 0}"${dash}${tf} />`;
  }
  if (p.kind === 'circle') {
    return `  <circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="${escapeXml(p.fill ?? 'none')}" stroke="${escapeXml(p.stroke ?? 'none')}" stroke-width="${p.strokeWidth ?? 0}" />`;
  }
  return `  <text x="${p.x}" y="${p.y}" fill="${escapeXml(p.fill ?? INK_GUIDE)}" font-size="${p.fontSize ?? 9}" font-family="monospace" text-anchor="${p.textAnchor ?? 'start'}">${escapeXml(p.text)}</text>`;
}

/**
 * Serializes the exact CAD geometry into a clean, Illustrator/factory-compatible SVG file.
 */
export function serializeGarmentToSvgString(
  opts: GarmentRenderOptions,
  viewMode: 'both' | 'front' | 'back' = 'both',
  styleCode?: string
): string {
  const cad = buildGarmentCad(opts);
  const viewBox =
    viewMode === 'front' ? '20 18 340 410' : viewMode === 'back' ? '355 18 340 410' : '15 18 685 410';
  const width = viewMode === 'both' ? 1370 : 680;
  const height = 820;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}">`,
    `<title>${escapeXml(`${styleCode ?? cad.meta.defaultCode} - ${cad.meta.name} Technical Flat`)}</title>`,
    `<rect x="0" y="0" width="720" height="440" fill="#FBF9F5" />`,
  ];

  if (viewMode === 'both' || viewMode === 'front') {
    parts.push(`<g id="front-elevation">`);
    for (const p of cad.frontPrimitives) parts.push(primitiveToXml(p));
    parts.push(
      `  <text x="190" y="404" text-anchor="middle" fill="${INK_GUIDE}" font-size="10" font-family="monospace">FRONT ELEVATION · ${escapeXml(opts.fit.toUpperCase())}</text>`,
      `</g>`
    );
  }
  if (viewMode === 'both' || viewMode === 'back') {
    parts.push(`<g id="back-elevation">`);
    for (const p of cad.backPrimitives) parts.push(primitiveToXml(p));
    parts.push(
      `  <text x="525" y="404" text-anchor="middle" fill="${INK_GUIDE}" font-size="10" font-family="monospace">BACK ELEVATION · ${escapeXml(opts.fit.toUpperCase())}</text>`,
      `</g>`
    );
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}
