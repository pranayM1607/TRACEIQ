export const INSPECTOR_DIVIDER_WIDTH = 8;
export const INSPECTOR_MIN_WIDTH = 280;
export const GRAPH_MIN_WIDTH = 360;
export const NARROW_LAYOUT_BREAKPOINT = 768;
export const KEYBOARD_RESIZE_STEP = 24;
export const KEYBOARD_RESIZE_LARGE_STEP = 48;

export interface InspectorBounds {
  minInspector: number;
  maxInspector: number;
  minGraph: number;
  isNarrow: boolean;
}

/**
 * Computes responsive minimum/maximum width constraints from the current container width,
 * preserving usable space for both the Architecture Graph and the right-side Inspector.
 */
export function computeInspectorBounds(
  containerWidth: number,
  dividerWidth: number = INSPECTOR_DIVIDER_WIDTH
): InspectorBounds {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return {
      minInspector: INSPECTOR_MIN_WIDTH,
      maxInspector: 640,
      minGraph: GRAPH_MIN_WIDTH,
      isNarrow: false,
    };
  }

  if (containerWidth < NARROW_LAYOUT_BREAKPOINT) {
    return {
      minInspector: Math.min(INSPECTOR_MIN_WIDTH, containerWidth),
      maxInspector: containerWidth,
      minGraph: containerWidth,
      isNarrow: true,
    };
  }

  const available = Math.max(0, containerWidth - dividerWidth);
  // On standard desktops (>= 860px) keep >= 360px for the graph; on compact tablets (768–859px) keep >= 42%
  const minGraph = Math.min(GRAPH_MIN_WIDTH, Math.floor(containerWidth * 0.42));
  const minInspector = Math.min(INSPECTOR_MIN_WIDTH, Math.max(220, available - minGraph));
  const maxInspector = Math.max(minInspector, available - minGraph);

  return {
    minInspector,
    maxInspector,
    minGraph,
    isNarrow: false,
  };
}

/**
 * Matches the existing Tailwind baseline (`w-80` = 320px below `lg`, `lg:w-96` = 384px at >=1024px),
 * clamped safely inside current container bounds.
 */
export function getDefaultInspectorWidth(
  containerWidth: number,
  dividerWidth: number = INSPECTOR_DIVIDER_WIDTH
): number {
  const preferred = containerWidth > 0 && containerWidth < 1024 ? 320 : 384;
  return clampInspectorWidth(preferred, containerWidth, dividerWidth);
}

/**
 * Clamps desired inspector width within `[minInspector, maxInspector]` so neither
 * the inspector nor the graph can collapse or overflow the container.
 */
export function clampInspectorWidth(
  desiredWidth: number,
  containerWidth: number,
  dividerWidth: number = INSPECTOR_DIVIDER_WIDTH
): number {
  const bounds = computeInspectorBounds(containerWidth, dividerWidth);
  if (!Number.isFinite(desiredWidth)) {
    return getDefaultInspectorWidth(containerWidth, dividerWidth);
  }
  return Math.max(bounds.minInspector, Math.min(bounds.maxInspector, Math.round(desiredWidth)));
}
