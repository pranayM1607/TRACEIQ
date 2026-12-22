import type {
  ArchitectureModel,
  ArchitectureEntity,
  ArchitectureComparisonResult,
} from '../types/architecture';
import type { NavRoute } from '../components/layout/Sidebar';
import { Objective2AnalysisEngine } from '../engine/objective2AnalysisEngine';

export interface LiveScreenContext {
  currentRoute: NavRoute | string;
  currentSection?: string;
  model: ArchitectureModel;
  selectedEntity?: ArchitectureEntity | null;
  comparisonResult?: ArchitectureComparisonResult | null;
  compareDirection?: 'v1_to_v2' | 'v2_to_v1';
  simulationTarget?: 'v1' | 'v2' | null;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isAiGenerated?: boolean;
  provider?: string;
  maskedKey?: string;
  chips?: string[];
  isStreaming?: boolean;
}

export interface AssistantStatusResponse {
  status: 'ready' | 'no_active_keys';
  primary_provider: string;
  total_keys_configured: number;
  active_keys_count: number;
  providers: Record<
    string,
    {
      total_keys: number;
      active_keys: number;
      cooldown_keys: number;
      invalid_keys: number;
      keys: Array<{
        masked_key: string;
        provider: string;
        status: string;
        cooldown_remaining_sec: number;
        success_count: number;
        failure_count: number;
        last_error?: string | null;
      }>;
    }
  >;
  models: {
    groq?: string;
    gemini: string;
    grok?: string;
    openai: string;
  };
}

export function getRouteDisplayName(route: string, section?: string): string {
  switch (route) {
    case 'analyze':
      return 'Analyze Workspace (Ingestion & Extraction)';
    case 'architecture':
      return 'Architecture Graph & Interactive Topology';
    case 'dependencies':
      return 'Dependencies & Connection Matrix';
    case 'inventory':
      return 'Repository & Artifact Inventory';
    case 'risk':
      return 'Topological Risk & Failure Mode Analysis';
    case 'impact':
      return 'Downstream Impact & Vulnerability Radar';
    case 'evidence':
      return 'Source Evidence Matrix';
    case 'simulator':
      return 'Hypothetical Change Impact Simulator';
    case 'reports':
      return 'Executive Architectural Reports';
    case 'decision':
    case 'decision-overview':
      return 'Decision Center — Executive Overview';
    case 'decision-topology':
      return 'Decision Center — Architecture Topology';
    case 'decision-priorities':
      return 'Decision Center — Risk Priorities';
    case 'decision-propagation':
      return 'Decision Center — Change Propagation';
    case 'decision-remediation':
      return 'Decision Center — Remediation Projection';
    case 'decision-insights':
      return 'Decision Center — Service Insights';
    case 'decision-evidence':
      return 'Decision Center — Source Evidence';
    case 'compare':
      return 'Architecture Blueprint Version Comparison';
    default:
      return section ? `Decision Center (${section})` : 'Architecture Workspace';
  }
}

export function getSuggestedPromptChips(ctx: LiveScreenContext): string[] {
  const chips: string[] = [];
  const route = (ctx.currentRoute || '').toLowerCase();

  if (ctx.selectedEntity) {
    chips.push(`What happens if '${ctx.selectedEntity.name}' fails?`);
    chips.push(`Which components depend on '${ctx.selectedEntity.name}'?`);
    chips.push(`Show technical details for '${ctx.selectedEntity.name}'`);
    return chips.slice(0, 3);
  }

  if (route.includes('risk') || route.includes('priorities')) {
    chips.push('What are the highest risk components?');
    chips.push('How can we reduce risk for top services?');
    chips.push('Show technical details');
  } else if (route.includes('spof')) {
    chips.push('What is a single point of failure?');
    chips.push('Which services are single points of failure?');
    chips.push('How can we make these services redundant?');
  } else if (route.includes('simulator') || route.includes('propagation')) {
    chips.push('What happens if the database fails?');
    chips.push('What happens if the payment service fails?');
    chips.push('What is the safest deployment sequence?');
  } else if (route.includes('dependenc')) {
    chips.push('Explain the architecture of this project');
    chips.push('Are there circular dependencies?');
    chips.push('Show technical details');
  } else {
    chips.push('What is a single point of failure?');
    chips.push('What happens if the payment service fails?');
    chips.push('Explain the architecture of this project');
  }

  return chips.slice(0, 3);
}

/**
 * Fetch backend AI Assistant Status (keys, providers, cooldowns).
 */
export async function fetchAssistantStatus(): Promise<AssistantStatusResponse | null> {
  try {
    const res = await fetch('/api/v1/assistant/status');
    if (!res.ok) {
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn('Failed to fetch assistant status from backend:', err);
    return null;
  }
}

/**
 * Reset conversation memory on backend.
 */
export async function resetAssistantSession(sessionId: string): Promise<boolean> {
  try {
    const res = await fetch('/api/v1/assistant/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Securely register an additional API key at runtime into the backend key pool.
 * Requires administrator token.
 */
export async function registerKeyOnBackend(
  provider: string,
  apiKey: string,
  adminToken?: string
): Promise<{ success: boolean; masked_key?: string; error?: string }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (adminToken) {
      headers['X-Admin-Token'] = adminToken;
    }
    const res = await fetch('/api/v1/assistant/register-key', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        provider,
        api_key: apiKey,
        admin_token: adminToken || undefined,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      return { success: true, masked_key: data.masked_key };
    }
    return { success: false, error: data.detail || 'Failed to register key' };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}

/**
 * Streams real-time AI answer from backend `/api/v1/assistant/stream` with SSE.
 */
export async function streamAssistantQuery(
  query: string,
  screenContext: LiveScreenContext,
  sessionId: string,
  callbacks: {
    onStart?: (provider: string, maskedKey: string) => void;
    onChunk: (delta: string) => void;
    onWarning?: (message: string) => void;
    onInterrupted?: (message: string) => void;
    onRecovered?: (message: string, provider: string, maskedKey: string) => void;
    onError: (errorMsg: string) => void;
    onDone: (provider?: string, maskedKey?: string) => void;
    onAbort?: () => void;
  },
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) {
    callbacks.onAbort?.();
    return;
  }
  // Compute Objective 2 metrics in client to pass along with request
  let computedMetrics: any = null;
  try {
    if (screenContext.model?.entities?.length > 0) {
      computedMetrics = Objective2AnalysisEngine.analyzeArchitecture(screenContext.model);
    }
  } catch (err) {
    console.warn('Could not compute local metrics for grounding:', err);
  }

  // Detect whether the active workspace is explicitly a demo workspace or empty/real
  const isDemo = Boolean(
    (screenContext.model as any)?.sourceType === 'DEMO' ||
    (screenContext.model?.systemName && screenContext.model.systemName.toLowerCase().includes('demo'))
  );
  const projectId = (screenContext.model as any)?.project_id || (screenContext.model as any)?.id || null;

  const payload = {
    session_id: sessionId,
    query,
    active_route: String(screenContext.currentRoute || '/'),
    selected_node: screenContext.selectedEntity?.name || null,
    project_id: projectId,
    is_demo_workspace: isDemo,
    architecture: screenContext.model,
    metrics: computedMetrics,
    simulation: screenContext.comparisonResult
      ? {
          affected_components: [
            ...(screenContext.comparisonResult.architectureDiff?.addedNodes?.map((n) => n.name) || []),
            ...(screenContext.comparisonResult.architectureDiff?.modifiedNodes?.map((n) => n.name) || []),
            ...(screenContext.comparisonResult.architectureDiff?.removedNodes?.map((n) => n.name) || []),
          ],
          risk_score_delta: screenContext.comparisonResult.structuralRisk?.delta || 0,
        }
      : null,
  };

  try {
    const response = await fetch('/api/v1/assistant/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (signal?.aborted) {
      callbacks.onAbort?.();
      return;
    }

    if (!response.ok) {
      const errText = await response.text();
      callbacks.onError(`Assistant API returned status ${response.status}: ${errText}`);
      return;
    }

    if (!response.body) {
      callbacks.onError('Response body is empty. Streaming not supported by browser.');
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let currentProvider = '';
    let currentMaskedKey = '';
    let receivedTerminalEvent = false;
    let shouldStop = false;

    const processSseLine = (rawLine: string) => {
      const trimmed = rawLine.trim();
      // Ignore blank lines and RFC SSE comment keepalives (e.g. `: heartbeat`)
      if (!trimmed || trimmed.startsWith(':') || !trimmed.startsWith('data:')) return;

      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) return;

      try {
        const event = JSON.parse(jsonStr);
        if (event.type === 'start') {
          currentProvider = event.provider;
          currentMaskedKey = event.masked_key;
          callbacks.onStart?.(event.provider, event.masked_key);
        } else if (event.type === 'chunk') {
          callbacks.onChunk(event.delta || '');
        } else if (event.type === 'interrupted') {
          callbacks.onInterrupted?.(event.message || 'Stream interrupted. Reconnecting with backup key...');
        } else if (event.type === 'recovered') {
          currentProvider = event.provider;
          currentMaskedKey = event.masked_key;
          callbacks.onRecovered?.(
            event.message || 'Recovered connection.',
            event.provider,
            event.masked_key
          );
        } else if (event.type === 'warning') {
          callbacks.onWarning?.(event.message || '');
        } else if (event.type === 'error') {
          callbacks.onError(event.message || 'Error occurred during generation');
          shouldStop = true;
        } else if (event.type === 'done' || event.type === 'end') {
          receivedTerminalEvent = true;
          callbacks.onDone(event.provider || currentProvider, event.masked_key || currentMaskedKey);
          shouldStop = true;
        }
      } catch (e) {
        console.warn('SSE JSON parse error:', e, jsonStr);
      }
    };

    const handleAbort = () => {
      reader.cancel().catch(() => {});
    };
    signal?.addEventListener('abort', handleAbort, { once: true });

    try {
      while (!shouldStop) {
        if (signal?.aborted) {
          callbacks.onAbort?.();
          return;
        }

        const { done, value } = await reader.read();
        if (done) {
          if (signal?.aborted) {
            callbacks.onAbort?.();
            return;
          }
          buffer += decoder.decode();
          if (buffer.trim()) {
            for (const trailingLine of buffer.split('\n')) {
              processSseLine(trailingLine);
              if (shouldStop) break;
            }
          }
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          processSseLine(line);
          if (shouldStop) break;
        }
      }
    } finally {
      signal?.removeEventListener('abort', handleAbort);
      try {
        reader.releaseLock();
      } catch {
        // Ignore if reader already released or errored
      }
    }

    if (shouldStop) {
      return;
    }

    if (signal?.aborted) {
      callbacks.onAbort?.();
      return;
    }

    if (!receivedTerminalEvent) {
      callbacks.onError('Assistant response stream ended unexpectedly before completion.');
      return;
    }

    callbacks.onDone(currentProvider, currentMaskedKey);
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') {
      callbacks.onAbort?.();
      return;
    }
    callbacks.onError(err?.message || 'Network error connecting to TraceIQ Assistant backend.');
  }
}
