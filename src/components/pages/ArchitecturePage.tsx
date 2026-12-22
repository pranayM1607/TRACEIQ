import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  Network,
  GripVertical,
} from 'lucide-react';
import type {
  ArchitectureEntity,
  ArchitectureModel,
  ArchitectureRelationship,
} from '../../types/architecture';
import { ArchitectureGraph } from '../graph/ArchitectureGraph';
import { ArchitectureDetailsPanel } from '../details/ArchitectureDetailsPanel';
import { ExecutionPathInspector } from '../details/ExecutionPathInspector';
import {
  listExecutionEntryPoints,
  traceExecutionPath,
} from '../../engine/executionFlowEngine';
import type { ExecutionFlowGraphOverlay } from '../../engine/graphLayout';
import {
  INSPECTOR_DIVIDER_WIDTH,
  KEYBOARD_RESIZE_STEP,
  KEYBOARD_RESIZE_LARGE_STEP,
  computeInspectorBounds,
  getDefaultInspectorWidth,
  clampInspectorWidth,
} from '../../utils/inspectorResize';

interface ArchitecturePageProps {
  model: ArchitectureModel;
  currentEntities: ArchitectureEntity[];
  currentRelationships: ArchitectureRelationship[];
  selectedEntityId: string | null;
  selectedEdgeId: string | null;
  onSelectEntity: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  isVisible?: boolean;
}

export const ArchitecturePage: React.FC<ArchitecturePageProps> = ({
  model,
  currentEntities,
  currentRelationships,
  selectedEntityId,
  selectedEdgeId,
  onSelectEntity,
  onSelectEdge,
  isVisible = true,
}) => {
  const [traceActive, setTraceActive] = useState(false);
  const [traceEntryId, setTraceEntryId] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  // Reset active execution trace when a genuinely different architecture input is loaded
  useEffect(() => {
    setTraceActive(false);
    setTraceEntryId(null);
    setActiveStepIndex(0);
  }, [model.inputIdentity?.id, model.extractedAt]);

  // Adjustable Inspector Split State
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [customInspectorWidth, setCustomInspectorWidth] = useState<number | null>(null);
  const [isDraggingDivider, setIsDraggingDivider] = useState(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = splitContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setContainerWidth(Math.round(rect.width));
      }
    };
    updateWidth();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.round(entry.contentRect.width);
          if (w > 0) setContainerWidth(w);
        }
      });
      observer.observe(el);
    }
    window.addEventListener('resize', updateWidth);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const bounds = useMemo(
    () => computeInspectorBounds(containerWidth, INSPECTOR_DIVIDER_WIDTH),
    [containerWidth]
  );

  const defaultInspectorWidth = useMemo(
    () => getDefaultInspectorWidth(containerWidth, INSPECTOR_DIVIDER_WIDTH),
    [containerWidth]
  );

  const effectiveInspectorWidth = useMemo(() => {
    if (customInspectorWidth === null) return defaultInspectorWidth;
    return clampInspectorWidth(customInspectorWidth, containerWidth, INSPECTOR_DIVIDER_WIDTH);
  }, [customInspectorWidth, defaultInspectorWidth, containerWidth]);

  const handleResetInspectorWidth = useCallback(() => {
    setCustomInspectorWidth(null);
  }, []);

  const handleDividerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (bounds.isNarrow) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();

      dragCleanupRef.current?.();

      const startX = e.clientX;
      const startWidth = effectiveInspectorWidth;
      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      setIsDraggingDivider(true);

      if (typeof e.currentTarget.setPointerCapture === 'function') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic events without active pointerId
        }
      }

      const handlePointerMove = (moveEvt: PointerEvent) => {
        const deltaX = startX - moveEvt.clientX;
        const nextWidth = clampInspectorWidth(
          startWidth + deltaX,
          containerWidth,
          INSPECTOR_DIVIDER_WIDTH
        );
        setCustomInspectorWidth(nextWidth);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        setIsDraggingDivider(false);
        dragCleanupRef.current = null;
      };

      dragCleanupRef.current = cleanup;
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
    },
    [bounds.isNarrow, containerWidth, effectiveInspectorWidth]
  );

  const handleDividerKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (bounds.isNarrow) return;
      const step = e.shiftKey ? KEYBOARD_RESIZE_LARGE_STEP : KEYBOARD_RESIZE_STEP;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCustomInspectorWidth(
          clampInspectorWidth(effectiveInspectorWidth + step, containerWidth, INSPECTOR_DIVIDER_WIDTH)
        );
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCustomInspectorWidth(
          clampInspectorWidth(effectiveInspectorWidth - step, containerWidth, INSPECTOR_DIVIDER_WIDTH)
        );
      } else if (e.key === 'Home') {
        e.preventDefault();
        setCustomInspectorWidth(bounds.maxInspector);
      } else if (e.key === 'End') {
        e.preventDefault();
        setCustomInspectorWidth(bounds.minInspector);
      } else if (e.key === 'Enter' || e.key === '0') {
        e.preventDefault();
        handleResetInspectorWidth();
      }
    },
    [bounds, containerWidth, effectiveInspectorWidth, handleResetInspectorWidth]
  );

  const selectedEntity = currentEntities.find((e) => e.id === selectedEntityId) || null;
  const selectedRelationship =
    currentRelationships.find((r) => r.id === selectedEdgeId) || null;

  const entryOptions = useMemo(() => listExecutionEntryPoints(model), [model]);

  // Reset trace selection when architecture model changes
  useEffect(() => {
    setTraceActive(false);
    setTraceEntryId(null);
    setActiveStepIndex(0);
  }, [model.extractedAt, model.systemName]);

  const effectiveEntryId = useMemo(() => {
    if (traceEntryId && currentEntities.some((e) => e.id === traceEntryId)) {
      return traceEntryId;
    }
    if (selectedEntityId && entryOptions.some((o) => o.entryPointId === selectedEntityId)) {
      return selectedEntityId;
    }
    return entryOptions[0]?.entryPointId || null;
  }, [traceEntryId, selectedEntityId, currentEntities, entryOptions]);

  const activeExecutionPath = useMemo(() => {
    if (!traceActive || !effectiveEntryId) return null;
    return traceExecutionPath(model, effectiveEntryId);
  }, [traceActive, effectiveEntryId, model]);

  const executionFlowOverlay = useMemo<ExecutionFlowGraphOverlay | null>(() => {
    if (!traceActive || !activeExecutionPath) return null;
    const stepNumbersByNode = new Map<string, number[]>();
    for (const s of activeExecutionPath.steps) {
      const existing = stepNumbersByNode.get(s.componentId) || [];
      existing.push(s.order);
      stepNumbersByNode.set(s.componentId, existing);
    }
    const activeStep = activeExecutionPath.steps[activeStepIndex];
    const activeStepEdgeIds = new Set<string>(
      activeStep ? [...activeStep.incomingRelationships, ...activeStep.outgoingRelationships] : []
    );
    return {
      highlightedNodeIds: new Set(activeExecutionPath.highlightedNodeIds),
      highlightedEdgeIds: new Set(activeExecutionPath.highlightedEdgeIds),
      asyncEdgeIds: new Set(activeExecutionPath.asyncEdgeIds),
      stepNumbersByNode,
      activeStepComponentId: activeStep?.componentId || null,
      activeStepEdgeIds,
    };
  }, [traceActive, activeExecutionPath, activeStepIndex]);

  const handleToggleExecutionFlow = useCallback(
    (active: boolean) => {
      setTraceActive(active);
      setActiveStepIndex(0);
      if (active) {
        if (selectedEntityId && entryOptions.some((o) => o.entryPointId === selectedEntityId)) {
          setTraceEntryId(selectedEntityId);
        } else if (entryOptions[0]) {
          setTraceEntryId(entryOptions[0].entryPointId);
        }
      }
    },
    [selectedEntityId, entryOptions]
  );

  const handleTraceFromEntity = useCallback((entityId: string) => {
    setTraceEntryId(entityId);
    setActiveStepIndex(0);
    setTraceActive(true);
    onSelectEdge(null);
  }, [onSelectEdge]);

  const handleSelectFlowEntry = useCallback((entryId: string) => {
    setTraceEntryId(entryId);
    setActiveStepIndex(0);
    setTraceActive(true);
    onSelectEntity(entryId);
    onSelectEdge(null);
  }, [onSelectEntity, onSelectEdge]);

  const isCustomWidth =
    customInspectorWidth !== null && effectiveInspectorWidth !== defaultInspectorWidth;

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-50">
      {/* Clean Single-Version Top Bar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-purple-600 text-white shadow-xs">
              <Network className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 leading-none">
                  {model.systemName}
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Software architecture overview
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <span className="font-mono bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-slate-700 font-bold">
            {currentEntities.length} Components
          </span>
          <span>•</span>
          <span className="font-mono bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-slate-700 font-bold">
            {currentRelationships.length} Relationships
          </span>
        </div>
      </div>

      {/* Main Single-Version Graph Canvas & Adjustable Contextual Details Panel */}
      <div
        ref={splitContainerRef}
        data-testid="architecture-split-container"
        className={`flex-1 flex ${bounds.isNarrow ? 'flex-col' : 'flex-row'} overflow-hidden relative`}
      >
        <div
          data-testid="architecture-graph-pane"
          className={`flex-1 min-w-0 flex overflow-hidden ${bounds.isNarrow ? 'min-h-[260px]' : 'h-full'}`}
        >
          <ArchitectureGraph
            entities={currentEntities}
            relationships={currentRelationships}
            selectedEntityId={selectedEntityId}
            onSelectEntity={(id) => {
              onSelectEntity(id);
              if (id) onSelectEdge(null);
            }}
            selectedEdgeId={selectedEdgeId}
            onSelectEdge={(edgeId) => {
              onSelectEdge(edgeId);
              if (edgeId) onSelectEntity(null);
            }}
            extractedAt={model.extractedAt}
            isLimitedArchitecture={model.isLimitedArchitecture}
            limitedArchitectureReason={model.limitedArchitectureReason}
            diffMode={false}
            executionFlowActive={traceActive}
            executionFlowOverlay={executionFlowOverlay}
            executionEntryOptions={entryOptions}
            selectedFlowEntryId={effectiveEntryId}
            onToggleExecutionFlow={handleToggleExecutionFlow}
            onSelectFlowEntry={handleSelectFlowEntry}
            isVisible={isVisible}
          />
        </div>

        {/* Draggable & Keyboard-Accessible Vertical Divider */}
        {!bounds.isNarrow && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize architecture inspector panel"
            aria-valuemin={bounds.minInspector}
            aria-valuemax={bounds.maxInspector}
            aria-valuenow={effectiveInspectorWidth}
            data-testid="inspector-resize-divider"
            title="Drag left/right or use ArrowLeft/ArrowRight to resize inspector (double-click or Enter to reset)"
            onPointerDown={handleDividerPointerDown}
            onDoubleClick={handleResetInspectorWidth}
            onKeyDown={handleDividerKeyDown}
            className={`w-2 shrink-0 h-full flex items-center justify-center cursor-col-resize select-none transition-colors border-l border-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 z-30 group ${
              isDraggingDivider
                ? 'bg-blue-100/90 border-l-blue-500'
                : 'bg-slate-100/80 hover:bg-blue-50 hover:border-l-blue-400'
            }`}
          >
            <div
              className={`flex flex-col items-center justify-center rounded py-1.5 transition-colors ${
                isDraggingDivider
                  ? 'text-blue-700'
                  : 'text-slate-400 group-hover:text-blue-600'
              }`}
            >
              <GripVertical className="w-3 h-3" />
            </div>
          </div>
        )}

        {/* Contextual Right Panel: Execution Path Inspector (when tracing) or Architecture Details */}
        <div
          data-testid="architecture-inspector-pane"
          style={bounds.isNarrow ? undefined : { width: `${effectiveInspectorWidth}px` }}
          className={
            bounds.isNarrow
              ? 'w-full h-[44%] min-h-[220px] shrink-0 border-t border-slate-200 flex overflow-hidden'
              : 'shrink-0 h-full flex overflow-hidden'
          }
        >
          {traceActive && activeExecutionPath ? (
            <ExecutionPathInspector
              executionPath={activeExecutionPath}
              entryOptions={entryOptions}
              activeStepIndex={activeStepIndex}
              onSelectStepIndex={setActiveStepIndex}
              onSelectEntry={handleSelectFlowEntry}
              onSelectEntity={(id) => {
                onSelectEntity(id);
                onSelectEdge(null);
              }}
              onBackToDetails={() => setTraceActive(false)}
              onCloseTrace={() => {
                setTraceActive(false);
                setTraceEntryId(null);
                setActiveStepIndex(0);
              }}
              fillContainer={true}
              onResetWidth={bounds.isNarrow ? undefined : handleResetInspectorWidth}
              isCustomWidth={isCustomWidth}
            />
          ) : (
            <ArchitectureDetailsPanel
              selectedEntity={selectedEntity}
              selectedRelationship={selectedRelationship}
              allEntities={currentEntities}
              relationships={currentRelationships}
              onClose={() => {
                onSelectEntity(null);
                onSelectEdge(null);
              }}
              onSelectEntity={(id) => {
                onSelectEntity(id);
                onSelectEdge(null);
              }}
              onTraceExecutionPath={handleTraceFromEntity}
              fillContainer={true}
              onResetWidth={bounds.isNarrow ? undefined : handleResetInspectorWidth}
              isCustomWidth={isCustomWidth}
              diffMode={false}
            />
          )}
        </div>
      </div>
    </div>
  );
};
export default ArchitecturePage;
