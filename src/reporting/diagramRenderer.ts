import type { ArchitectureModel } from '../types/architecture';
import { computeBaseGraphLayout } from '../engine/graphLayout';

export interface RenderedDiagramPng {
  dataUrl: string;
  uint8Array: Uint8Array;
  width: number;
  height: number;
}

const TYPE_COLORS: Record<string, { fill: string; stroke: string; badge: string }> = {
  service: { fill: '#f5f3ff', stroke: '#7c3aed', badge: '#6d28d9' },
  api: { fill: '#ecfeff', stroke: '#0891b2', badge: '#0e7490' },
  database: { fill: '#ecfdf5', stroke: '#059669', badge: '#047857' },
  'external system': { fill: '#fff7ed', stroke: '#ea580c', badge: '#c2410c' },
  module: { fill: '#eff6ff', stroke: '#2563eb', badge: '#1d4ed8' },
  library: { fill: '#f8fafc', stroke: '#475569', badge: '#334155' },
  application: { fill: '#fdf4ff', stroke: '#a21caf', badge: '#86198f' },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const parts = dataUrl.split(',');
  const base64 = parts[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Renders the reconstructed ArchitectureModel into a crisp PNG diagram in browser environments
 * using the deterministic Dagre layout engine (`computeBaseGraphLayout`).
 * Returns null cleanly in headless Node environments without Canvas support.
 */
export function renderArchitectureDiagramPng(model: ArchitectureModel): RenderedDiagramPng | null {
  try {
    if (typeof document === 'undefined' || !model.entities || model.entities.length === 0) {
      return null;
    }

    // Cap rendered nodes at 45 to keep exported diagrams crisp and legible
    const entities = model.entities.slice(0, 45);
    const idSet = new Set(entities.map((e) => e.id));
    const relationships = (model.relationships || []).filter(
      (r) => idSet.has(r.source) && idSet.has(r.target)
    );

    const layout = computeBaseGraphLayout(entities, relationships, 'LR');
    if (layout.positions.size === 0) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    layout.positions.forEach((pos) => {
      minX = Math.min(minX, pos.x);
      minY = Math.min(minY, pos.y);
      maxX = Math.max(maxX, pos.x + pos.width);
      maxY = Math.max(maxY, pos.y + pos.height);
    });

    const padding = 48;
    const rawWidth = Math.max(400, maxX - minX + padding * 2);
    const rawHeight = Math.max(220, maxY - minY + padding * 2 + 36);

    const maxTargetW = 1400;
    const scale = Math.min(1.5, maxTargetW / rawWidth);
    const canvasW = Math.round(rawWidth * scale);
    const canvasH = Math.round(rawHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rawWidth, rawHeight);

    // Subtle border
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, rawWidth - 2, rawHeight - 2);

    const offsetX = padding - minX;
    const offsetY = padding - minY;

    // Draw edges first with arrowheads
    relationships.forEach((rel) => {
      const fromPos = layout.positions.get(rel.source);
      const toPos = layout.positions.get(rel.target);
      if (!fromPos || !toPos) return;

      const x1 = fromPos.x + fromPos.width + offsetX;
      const y1 = fromPos.y + fromPos.height / 2 + offsetY;
      const x2 = toPos.x + offsetX;
      const y2 = toPos.y + toPos.height / 2 + offsetY;

      const isAsync = rel.type === 'PUBLISHES' || rel.type === 'SUBSCRIBES';
      ctx.save();
      ctx.strokeStyle = isAsync ? '#7c3aed' : '#64748b';
      ctx.lineWidth = 1.6;
      if (isAsync) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      const cx1 = x1 + (x2 - x1) * 0.45;
      const cx2 = x1 + (x2 - x1) * 0.55;
      ctx.bezierCurveTo(cx1, y1, cx2, y2, x2, y2);
      ctx.stroke();

      // Arrowhead
      const angle = Math.atan2(y2 - y1, x2 - cx2 || 1);
      const headLen = 7;
      ctx.setLineDash([]);
      ctx.fillStyle = isAsync ? '#7c3aed' : '#64748b';
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });

    // Draw nodes
    entities.forEach((ent) => {
      const pos = layout.positions.get(ent.id);
      if (!pos) return;
      const x = pos.x + offsetX;
      const y = pos.y + offsetY;
      const theme = TYPE_COLORS[ent.type.toLowerCase()] || TYPE_COLORS.module;

      drawRoundedRect(ctx, x, y, pos.width, pos.height, 10);
      ctx.fillStyle = theme.fill;
      ctx.fill();
      ctx.strokeStyle = theme.stroke;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Type badge
      ctx.fillStyle = theme.badge;
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(ent.type.toUpperCase(), x + 12, y + 18);

      // Component name (truncated safely to fit node width)
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 12px sans-serif';
      const maxChars = Math.max(12, Math.floor((pos.width - 24) / 7));
      const label = ent.name.length > maxChars ? `${ent.name.slice(0, maxChars - 1)}…` : ent.name;
      ctx.fillText(label, x + 12, y + 38);

      // Technology sublabel
      ctx.fillStyle = '#475569';
      ctx.font = '10px sans-serif';
      const tech = ent.technology || '';
      const techLabel = tech.length > maxChars + 4 ? `${tech.slice(0, maxChars + 3)}…` : tech;
      ctx.fillText(techLabel, x + 12, y + 55);
    });

    // Caption bar at bottom
    ctx.fillStyle = '#475569';
    ctx.font = '11px sans-serif';
    ctx.fillText(
      `Reconstructed Architecture Diagram (${entities.length}/${model.entities.length} components shown, ${relationships.length} relationships)`,
      16,
      rawHeight - 12
    );

    const dataUrl = canvas.toDataURL('image/png');
    return {
      dataUrl,
      uint8Array: dataUrlToUint8Array(dataUrl),
      width: canvasW,
      height: canvasH,
    };
  } catch {
    return null;
  }
}
