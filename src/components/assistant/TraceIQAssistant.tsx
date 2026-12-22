import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bot,
  X,
  Send,
  Key,
  Sparkles,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  RotateCcw,
  Sliders,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type {
  ArchitectureEntity,
  ArchitectureModel,
  ArchitectureComparisonResult,
} from '../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../layout/Sidebar';
import { GraphProjectionService } from '../../engine/graphProjectionService';
import {
  type LiveScreenContext,
  type ChatMessage,
  type AssistantStatusResponse,
  getRouteDisplayName,
  getSuggestedPromptChips,
  fetchAssistantStatus,
  resetAssistantSession,
  registerKeyOnBackend,
  streamAssistantQuery,
} from '../../services/assistantApiClient';
import { getQuickResponse } from '../../services/quickResponseService';
import { MarkdownView } from './MarkdownView';

export interface TraceIQAssistantProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen?: () => void;
  currentRoute: NavRoute | string;
  currentSection?: DecisionSubSection | string;
  model: ArchitectureModel;
  selectedEntity: ArchitectureEntity | null;
  onNavigate?: (route: NavRoute, section?: DecisionSubSection) => void;
  comparisonResult?: ArchitectureComparisonResult | null;
  compareDirection?: 'v1_to_v2' | 'v2_to_v1';
  simulationTarget?: 'v1' | 'v2' | null;
}

const ThinkingIndicator: React.FC = () => {
  const [phaseIndex, setPhaseIndex] = useState(0);
  const phases = [
    'Understanding your question...',
    'Checking architecture...',
    'Preparing your answer...',
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setPhaseIndex((prev) => (prev + 1) % phases.length);
    }, 1800);
    return () => clearInterval(timer);
  }, [phases.length]);

  return (
    <div className="flex flex-col items-start space-y-1.5 animate-in fade-in duration-200">
      <div className="flex items-center gap-1.5 text-[10px] text-slate-400 px-1">
        <div className="relative flex items-center justify-center">
          <div className="w-4 h-4 rounded-full bg-violet-600 text-white flex items-center justify-center font-bold text-[9px] shadow-2xs">
            AI
          </div>
          <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
        </div>
        <span className="font-semibold text-slate-700">TraceIQ Copilot</span>
      </div>

      <div className="px-4 py-3 bg-white border border-violet-100 rounded-2xl rounded-bl-xs shadow-xs flex items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5 py-0.5">
          <span className="w-2 h-2 rounded-full bg-violet-600 animate-bounce [animation-delay:-0.3s]" />
          <span className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce [animation-delay:-0.15s]" />
          <span className="w-2 h-2 rounded-full bg-violet-400 animate-bounce" />
        </div>
        <span className="text-slate-600 font-medium text-xs transition-opacity duration-300">
          {phases[phaseIndex]}
        </span>
      </div>
    </div>
  );
};

export const TraceIQAssistant: React.FC<TraceIQAssistantProps> = ({
  isOpen,
  onClose,
  onOpen,
  currentRoute,
  currentSection,
  model,
  selectedEntity,
  onNavigate,
  comparisonResult,
  compareDirection,
  simulationTarget,
}) => {
  // Session & Chat State
  const [sessionId] = useState<string>(() => `sess-${Math.random().toString(36).substring(2, 10)}`);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  // Status & Key Health State
  const [statusData, setStatusData] = useState<AssistantStatusResponse | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [newKeyProvider, setNewKeyProvider] = useState<'groq' | 'gemini' | 'grok' | 'openai'>('groq');
  const [newKeyInput, setNewKeyInput] = useState('');
  const [adminTokenInput, setAdminTokenInput] = useState('');
  const [registerSuccessToast, setRegisterSuccessToast] = useState<string | null>(null);
  const [registerErrorToast, setRegisterErrorToast] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeAbortControllerRef = useRef<AbortController | null>(null);
  const activeStreamMsgIdRef = useRef<string | null>(null);

  // Live Screen Context
  const screenContext: LiveScreenContext = {
    currentRoute,
    currentSection,
    model,
    selectedEntity,
    comparisonResult,
    compareDirection,
    simulationTarget,
  };

  const screenTitle = getRouteDisplayName(String(currentRoute), currentSection);

  // Poll / refresh backend status on open or mount
  const refreshStatus = useCallback(async () => {
    const data = await fetchAssistantStatus();
    if (data) {
      setStatusData(data);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    const interval = setInterval(refreshStatus, 20000); // refresh every 20s
    return () => clearInterval(interval);
  }, [refreshStatus]);

  // Initial welcome message
  useEffect(() => {
    if (messages.length === 0) {
      const chips = getSuggestedPromptChips(screenContext);
      const welcomeMsg: ChatMessage = {
        id: 'welcome-msg',
        sender: 'assistant',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: `### Hi! I'm TraceIQ AI Copilot\n` +
          `I'm here to help you understand your system's architecture, pinpoint single points of failure (SPOFs), and see how changes impact connected services.\n\n` +
          `- **Current View**: \`${screenTitle}\`\n` +
          `- **System**: **${model.systemName || 'Active System'}** (${model.entities.length} components, ${GraphProjectionService.getDependencyRelationships(model).length} dependencies / ${model.relationships.length} total edges)\n` +
          `- **Selected Node**: ${selectedEntity ? `\`${selectedEntity.name}\`` : '*(None selected)*'}\n\n` +
          `Ask a question below or click **Analyze Screen** for a quick architectural summary.`,
        chips,
        isAiGenerated: false,
      };
      setMessages([welcomeMsg]);
    }
  }, [currentRoute, currentSection, model.systemName, model.entities.length, model.relationships.length, selectedEntity]);

  const finalizeAbortedStreamState = useCallback((msgId: string | null) => {
    if (msgId) {
      setMessages((prev) =>
        prev
          .filter((m) => !(m.id === msgId && !m.text))
          .map((m) => (m.id === msgId ? { ...m, isStreaming: false } : m))
      );
    }
    setIsLoading(false);
  }, []);

  const abortActiveStream = useCallback(() => {
    const controller = activeAbortControllerRef.current;
    if (!controller) return;
    activeAbortControllerRef.current = null;
    const msgId = activeStreamMsgIdRef.current;
    activeStreamMsgIdRef.current = null;
    controller.abort();
    finalizeAbortedStreamState(msgId);
  }, [finalizeAbortedStreamState]);

  useEffect(() => {
    if (!isOpen) {
      abortActiveStream();
    }
  }, [isOpen, abortActiveStream]);

  useEffect(() => {
    return () => {
      activeAbortControllerRef.current?.abort();
      activeAbortControllerRef.current = null;
      activeStreamMsgIdRef.current = null;
    };
  }, []);

  // Auto-scroll to bottom
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isLoading]);

  // Clear Chat Session
  const handleClearChat = async () => {
    abortActiveStream();
    await resetAssistantSession(sessionId);
    const chips = getSuggestedPromptChips(screenContext);
    setMessages([
      {
        id: `cleared-${Date.now()}`,
        sender: 'assistant',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: `Conversation memory reset. Grounded in **${screenTitle}** (${model.entities.length} components). How can I assist with your architecture?`,
        chips,
      },
    ]);
  };

  // Copy Message Markdown
  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMessageId(id);
    setTimeout(() => setCopiedMessageId(null), 2000);
  };

  // Register New API Key to Backend Pool
  const handleRegisterKey = async () => {
    if (!newKeyInput.trim()) return;
    setRegisterErrorToast(null);
    setRegisterSuccessToast(null);

    const res = await registerKeyOnBackend(newKeyProvider, newKeyInput.trim(), adminTokenInput.trim());
    if (res.success) {
      setRegisterSuccessToast(`Successfully added ${newKeyProvider.toUpperCase()} key (${res.masked_key}) to backend failover pool!`);
      setNewKeyInput('');
      await refreshStatus();
      setTimeout(() => setRegisterSuccessToast(null), 3000);
    } else {
      setRegisterErrorToast(res.error || 'Failed to register key.');
      setTimeout(() => setRegisterErrorToast(null), 4000);
    }
  };

  // Execute Stream Query with Multi-Key Failover
  const handleExecuteQuery = useCallback(
    async (queryText: string) => {
      if (!queryText.trim() || isLoading) return;

      const trimmedQuery = queryText.trim();

      // Fast-path: Instant reply for greetings or accidental input (0ms latency)
      const quickReply = getQuickResponse(trimmedQuery);
      if (quickReply) {
        const userMsg: ChatMessage = {
          id: `user-${Date.now()}`,
          sender: 'user',
          text: trimmedQuery,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        const assistantMsg: ChatMessage = {
          id: `asst-${Date.now()}`,
          sender: 'assistant',
          text: quickReply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isAiGenerated: false,
          isStreaming: false,
          chips: getSuggestedPromptChips(screenContext),
        };
        setMessages((prev) => [...prev, userMsg, assistantMsg]);
        return;
      }

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: trimmedQuery,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const assistantMsgId = `assistant-${Date.now()}`;
      const placeholderAssistantMsg: ChatMessage = {
        id: assistantMsgId,
        sender: 'assistant',
        text: '',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isAiGenerated: true,
        isStreaming: true,
        provider: statusData?.primary_provider || 'groq',
      };

      setMessages((prev) => [...prev, userMsg, placeholderAssistantMsg]);
      setIsLoading(true);

      abortActiveStream();
      const abortController = new AbortController();
      activeAbortControllerRef.current = abortController;
      activeStreamMsgIdRef.current = assistantMsgId;

      let accumulatedText = '';
      let activeProvider = statusData?.primary_provider || 'grok';
      let activeMaskedKey = '';

      await streamAssistantQuery(
        queryText,
        screenContext,
        sessionId,
        {
          onStart: (prov, masked) => {
            activeProvider = prov;
            activeMaskedKey = masked;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, provider: prov, maskedKey: masked }
                  : m
              )
            );
          },
          onChunk: (delta) => {
            accumulatedText += delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, text: accumulatedText }
                  : m
              )
            );
          },
          onInterrupted: (failoverNotice) => {
            accumulatedText += `\n\n*(Failover: ${failoverNotice})*\n\n`;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, text: accumulatedText }
                  : m
              )
            );
          },
          onRecovered: (_recoveryMsg, prov, masked) => {
            activeProvider = prov;
            activeMaskedKey = masked;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      provider: prov,
                      maskedKey: masked,
                    }
                  : m
              )
            );
          },
          onWarning: (warningMsg) => {
            accumulatedText += warningMsg;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, text: accumulatedText }
                  : m
              )
            );
          },
          onError: (errorMsg) => {
            if (activeAbortControllerRef.current === abortController) {
              activeAbortControllerRef.current = null;
              activeStreamMsgIdRef.current = null;
            }
            accumulatedText += `\n\n> [!CAUTION]\n> **AI Assistant Error**: ${errorMsg}\n\n*Configure API keys in your backend \`.env\` file or click the Key Settings icon above.*`;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: accumulatedText,
                      isStreaming: false,
                      chips: ['Check backend API key status', 'Retry query'],
                    }
                  : m
              )
            );
            setIsLoading(false);
            refreshStatus();
          },
          onDone: (prov, masked) => {
            if (activeAbortControllerRef.current === abortController) {
              activeAbortControllerRef.current = null;
              activeStreamMsgIdRef.current = null;
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: accumulatedText,
                      isStreaming: false,
                      provider: prov || activeProvider,
                      maskedKey: masked || activeMaskedKey,
                      chips: getSuggestedPromptChips(screenContext),
                    }
                  : m
              )
            );
            setIsLoading(false);
            refreshStatus();
          },
          onAbort: () => {
            if (activeAbortControllerRef.current === abortController) {
              activeAbortControllerRef.current = null;
              activeStreamMsgIdRef.current = null;
              finalizeAbortedStreamState(assistantMsgId);
            }
          },
        },
        abortController.signal
      );
    },
    [isLoading, screenContext, sessionId, statusData, refreshStatus, abortActiveStream, finalizeAbortedStreamState]
  );

  const handleSend = () => {
    if (!inputText.trim()) return;
    const q = inputText.trim();
    setInputText('');
    handleExecuteQuery(q);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleAnalyzeScreen = () => {
    handleExecuteQuery(
      `Review my current view (${screenTitle}). In simple terms, what are the main architectural risks or single points of failure, and what should we watch out for?`
    );
  };

  // If closed: show floating launcher pill
  if (!isOpen) {
    return (
      <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2 group">
        <button
          data-testid="traceiq-assistant-launcher"
          onClick={onOpen}
          className="relative flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-violet-600 via-indigo-600 to-indigo-800 hover:from-violet-700 hover:to-indigo-900 text-white shadow-xl shadow-indigo-600/30 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-white/20 select-none"
          title="Open TraceIQ AI Copilot"
        >
          <Bot className="w-5 h-5 text-white" />
          <span className="text-xs font-semibold tracking-tight">TraceIQ AI Copilot</span>
        </button>
      </div>
    );
  }

  const activeKeys = statusData?.active_keys_count || 0;
  const groqActive = statusData?.providers?.['groq']?.active_keys || 0;
  const geminiActive = statusData?.providers?.['gemini']?.active_keys || 0;

  const getProviderState = (providerName: string) => {
    const prov = statusData?.providers?.[providerName];
    if (!prov || prov.total_keys === 0) {
      return { status: 'Unconfigured', color: 'text-slate-400' };
    }
    if (prov.active_keys > 0) {
      return { status: 'Configured & Active', color: 'text-emerald-400' };
    }
    if (prov.cooldown_keys > 0) {
      return { status: 'Rate-limited', color: 'text-amber-400' };
    }
    return { status: 'Unavailable', color: 'text-rose-400' };
  };

  const groqState = getProviderState('groq');
  const geminiState = getProviderState('gemini');

  return (
    <div
      data-testid="traceiq-assistant-drawer"
      className={`fixed bottom-4 right-4 z-40 bg-white rounded-2xl shadow-2xl border border-slate-200/90 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-200 transition-all ${
        isExpanded
          ? 'w-[740px] max-w-[calc(100vw-2rem)] h-[780px] max-h-[calc(100vh-2rem)]'
          : 'w-[460px] max-w-[calc(100vw-2rem)] h-[620px]'
      }`}
    >
      {/* 1. Header Bar — Minimal Clean Design */}
      <div className="px-4 py-3 bg-gradient-to-r from-violet-900 via-indigo-900 to-slate-900 text-white flex items-center justify-between shrink-0 shadow-sm select-none border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-violet-500/20 flex items-center justify-center shrink-0 border border-violet-400/30">
            <Bot className="w-4 h-4 text-violet-200" />
          </div>
          <span className="font-semibold text-sm tracking-tight text-white whitespace-nowrap">
            TraceIQ AI Copilot
          </span>
        </div>

        {/* Header Action Controls */}
        <div className="flex items-center gap-1 shrink-0 ml-2">
          {/* Key Settings Button (Admin) — Icon only */}
          <button
            onClick={() => setShowSettingsModal((v) => !v)}
            className={`p-1.5 rounded-lg text-xs flex items-center justify-center transition-colors cursor-pointer ${
              showSettingsModal
                ? 'bg-white/25 text-white'
                : 'bg-white/10 hover:bg-white/20 text-violet-100'
            }`}
            title="Manage API Keys & Failover Status"
          >
            <Key className="w-3.5 h-3.5" />
          </button>

          {/* Clear / Refresh Chat Button */}
          <button
            onClick={handleClearChat}
            className="p-1.5 rounded-lg hover:bg-white/15 text-violet-200 hover:text-white transition-colors cursor-pointer"
            title="Refresh & Clear Chat"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Expand / Minimize Toggle */}
          <button
            onClick={() => setIsExpanded((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-white/15 text-violet-200 hover:text-white transition-colors cursor-pointer"
            title={isExpanded ? 'Restore Size' : 'Expand View'}
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          {/* Close Button */}
          <button
            data-testid="traceiq-assistant-close"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 text-violet-200 hover:text-white transition-colors cursor-pointer ml-0.5"
            title="Minimize Assistant"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. Key Management & Failover Health Modal / Drawer */}
      {showSettingsModal && (
        <div className="bg-slate-900 text-white p-3.5 border-b border-slate-800 text-xs shadow-inner animate-in fade-in duration-150 max-h-[300px] overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-violet-400" />
              <span className="font-bold text-slate-100">AI Key Pool & Failover Health</span>
            </div>
            <button
              onClick={() => setShowSettingsModal(false)}
              className="text-slate-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-[11px] text-slate-300 mb-2.5 leading-relaxed">
            API keys are managed securely on the backend. When a rate limit (HTTP 429) or quota exhaustion occurs on <strong>Groq Cloud (Primary)</strong>, TraceIQ automatically fails over to <strong>Google Gemini (Backup)</strong> without interrupting your session.
          </p>

          {/* Provider Hierarchy & Availability Summary */}
          <div className="grid grid-cols-2 gap-2 mb-3">
            {/* Groq Cloud (Primary) Card */}
            <div className="p-2.5 rounded-lg bg-slate-800/95 border border-slate-700/80">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-[11px] text-white flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${groqActive > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                  Groq Cloud
                </span>
                <span className="text-[9px] uppercase px-1.5 py-0.2 rounded font-semibold bg-violet-500/20 text-violet-300 border border-violet-400/30">
                  Primary
                </span>
              </div>
              <div className="text-[10px] space-y-0.5 text-slate-300">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Status:</span>
                  <span className={`font-semibold ${groqState.color}`}>{groqState.status}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Model:</span>
                  <span className="font-mono text-slate-300">{statusData?.models?.groq || 'llama-3.3-70b-versatile'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Pool:</span>
                  <span>{statusData?.providers?.['groq']?.active_keys || 0} active / {statusData?.providers?.['groq']?.total_keys || 0} total</span>
                </div>
                {statusData?.providers?.['groq']?.keys?.find((k) => k.last_error)?.last_error && (
                  <div className="text-[9px] text-rose-300 truncate pt-1 border-t border-slate-700/50 mt-1">
                    Last: {statusData.providers['groq'].keys.find((k) => k.last_error)?.last_error}
                  </div>
                )}
              </div>
            </div>

            {/* Gemini (Backup) Card */}
            <div className="p-2.5 rounded-lg bg-slate-800/95 border border-slate-700/80">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-[11px] text-white flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${geminiActive > 0 ? 'bg-indigo-400 animate-pulse' : 'bg-slate-500'}`} />
                  Google Gemini
                </span>
                <span className="text-[9px] uppercase px-1.5 py-0.2 rounded font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                  Backup
                </span>
              </div>
              <div className="text-[10px] space-y-0.5 text-slate-300">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Status:</span>
                  <span className={`font-semibold ${geminiState.color}`}>{geminiState.status}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Model:</span>
                  <span className="font-mono text-slate-300">{statusData?.models?.gemini || 'gemini-2.5-flash'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Pool:</span>
                  <span>{statusData?.providers?.['gemini']?.active_keys || 0} active / {statusData?.providers?.['gemini']?.total_keys || 0} total</span>
                </div>
                {statusData?.providers?.['gemini']?.keys?.find((k) => k.last_error)?.last_error && (
                  <div className="text-[9px] text-rose-300 truncate pt-1 border-t border-slate-700/50 mt-1">
                    Last: {statusData.providers['gemini'].keys.find((k) => k.last_error)?.last_error}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Configured Keys List */}
          <div className="space-y-1.5 mb-3">
            {statusData?.providers ? (
              Object.entries(statusData.providers).map(([providerName, provData]) => (
                <div key={providerName} className="p-2 bg-slate-800/90 rounded-lg border border-slate-700/80">
                  <div className="flex items-center justify-between font-semibold text-[11px] text-slate-200 mb-1">
                    <span className="uppercase tracking-wider text-violet-300">{providerName}</span>
                    <span className="text-[10px] text-slate-400">
                      {provData.active_keys} active / {provData.total_keys} total
                    </span>
                  </div>
                  {provData.keys.length === 0 ? (
                    <div className="text-[10px] text-slate-500 italic">No keys configured in .env</div>
                  ) : (
                    <div className="space-y-1">
                      {provData.keys.map((k, idx) => (
                        <div key={idx} className="flex items-center justify-between text-[10px] bg-slate-900/60 px-2 py-1 rounded">
                          <span className="font-mono text-slate-300">{k.masked_key}</span>
                          <div className="flex items-center gap-1.5">
                            {k.status === 'active' && (
                              <span className="text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Active
                              </span>
                            )}
                            {k.status === 'cooldown' && (
                              <span className="text-amber-400 flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" /> Cooldown ({k.cooldown_remaining_sec}s)
                              </span>
                            )}
                            {k.status === 'invalid' && (
                              <span className="text-rose-400 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" /> Invalid
                              </span>
                            )}
                            <span className="text-slate-500">({k.success_count} ok)</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="text-[11px] text-slate-400">Loading provider health...</div>
            )}
          </div>

          {/* Add Runtime Key Input */}
          <div className="p-2.5 bg-slate-800/80 rounded-lg border border-slate-700">
            <span className="font-bold text-[11px] text-slate-200 block mb-1">
              Add Additional API Key to Pool (Authorized Admin)
            </span>
            <div className="mb-1.5">
              <input
                type="password"
                value={adminTokenInput}
                onChange={(e) => setAdminTokenInput(e.target.value)}
                placeholder="Enter administrator token (configured in TRACEIQ_ADMIN_TOKEN)..."
                className="w-full bg-slate-900 border border-slate-700 text-white text-[11px] px-2.5 py-1 rounded focus:outline-none focus:border-violet-500 font-mono"
              />
            </div>
            <div className="flex items-center gap-2 mb-1.5">
              <select
                value={newKeyProvider}
                onChange={(e) => setNewKeyProvider(e.target.value as 'groq' | 'gemini' | 'grok' | 'openai')}
                className="bg-slate-900 border border-slate-700 text-white rounded px-2 py-1 text-[11px] focus:outline-none focus:border-violet-500 font-medium"
              >
                <option value="groq">Groq Cloud — Primary</option>
                <option value="gemini">Gemini — Backup</option>
                <option value="grok">xAI Grok — Preserved</option>
                <option value="openai">OpenAI — Preserved</option>
              </select>
              <input
                type="password"
                value={newKeyInput}
                onChange={(e) => setNewKeyInput(e.target.value)}
                placeholder="Paste API key (never stored in browser)..."
                className="flex-1 bg-slate-900 border border-slate-700 text-white text-xs px-2.5 py-1 rounded focus:outline-none focus:border-violet-500 font-mono"
              />
              <button
                onClick={handleRegisterKey}
                disabled={!newKeyInput.trim()}
                className="px-2.5 py-1 bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white rounded font-medium text-[11px] shrink-0 transition-colors cursor-pointer"
              >
                Register Key
              </button>
            </div>
            {registerSuccessToast && (
              <div className="text-emerald-400 text-[10px] mt-1 flex items-center gap-1">
                <Check className="w-3 h-3" /> {registerSuccessToast}
              </div>
            )}
            {registerErrorToast && (
              <div className="text-rose-400 text-[10px] mt-1 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> {registerErrorToast}
              </div>
            )}
            <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1">
              <div className="flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                <span>Groq Primary • Gemini Backup • Multi-Key Failover</span>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noreferrer"
                  className="text-violet-400 hover:text-violet-300 flex items-center gap-0.5"
                >
                  <span>Groq Cloud</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="text-violet-400 hover:text-violet-300 flex items-center gap-0.5"
                >
                  <span>Gemini Free Key</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Live Screen Context Bar */}
      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between text-[11px] text-slate-600 gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-violet-500 shrink-0 animate-pulse" />
          <span className="font-semibold text-slate-800 truncate" title={screenTitle}>
            {screenTitle}
          </span>
          <span className="text-[10px] text-slate-500 font-medium hidden sm:inline">
            ({model.entities.length} components)
          </span>
          {selectedEntity && (
            <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 font-medium truncate max-w-[140px]">
              {selectedEntity.name}
            </span>
          )}
        </div>

        {/* Quick Screen Analysis Button */}
        <button
          onClick={handleAnalyzeScreen}
          disabled={isLoading}
          className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-medium text-[11px] shadow-xs transition-colors shrink-0 cursor-pointer"
          title="Extract all metrics on current screen and ask AI for an architectural breakdown"
        >
          <Sparkles className="w-3 h-3 text-amber-300" />
          <span>Analyze Screen</span>
        </button>
      </div>

      {/* 4. Chat Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs bg-slate-50/40">
        {messages.map((msg) => {
          // If assistant message is currently streaming but hasn't received any text yet, show the ThinkingIndicator!
          if (msg.sender === 'assistant' && msg.isStreaming && !msg.text) {
            return (
              <div key={msg.id} className="pt-1">
                <ThinkingIndicator />
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
            >
              {/* Sender header */}
              <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] text-slate-400">
                {msg.sender === 'assistant' ? (
                  <>
                    <div className="w-4 h-4 rounded-full bg-violet-600 text-white flex items-center justify-center font-bold text-[9px] shadow-2xs">
                      AI
                    </div>
                    <span className="font-semibold text-slate-700">TraceIQ Copilot</span>
                  </>
                ) : (
                  <span className="font-semibold text-slate-600">You</span>
                )}
                <span>•</span>
                <span>{msg.timestamp}</span>
              </div>

              {/* Bubble */}
              <div
                className={`relative group rounded-2xl p-3.5 leading-relaxed max-w-[92%] shadow-xs ${
                  msg.sender === 'user'
                    ? 'bg-violet-600 text-white rounded-br-xs'
                    : 'bg-white text-slate-800 rounded-bl-xs border border-slate-200/90'
                }`}
              >
                {msg.sender === 'user' ? (
                  <div className="whitespace-pre-wrap font-sans text-xs">{msg.text}</div>
                ) : (
                  <>
                    <MarkdownView content={msg.text} />
                    {msg.isStreaming && (
                      <span className="inline-block w-1.5 h-3 bg-violet-500 animate-pulse ml-0.5" />
                    )}
                  </>
                )}

                {/* Copy Button for Assistant messages */}
                {msg.sender === 'assistant' && msg.text && !msg.isStreaming && (
                  <button
                    onClick={() => handleCopy(msg.id, msg.text)}
                    className="absolute top-2 right-2 p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    title="Copy markdown text"
                  >
                    {copiedMessageId === msg.id ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                )}
              </div>

              {/* Interactive Prompt Chips */}
              {msg.chips && msg.chips.length > 0 && !msg.isStreaming && (
                <div className="flex flex-wrap gap-1.5 mt-2 max-w-[95%]">
                  {msg.chips.map((chip, idx) => (
                    <button
                      key={idx}
                      disabled={isLoading}
                      onClick={() => {
                        if (chip.toLowerCase().includes('navigate to inventory')) {
                          onNavigate?.('inventory');
                        } else if (chip.toLowerCase().includes('navigate to decision center')) {
                          onNavigate?.('decision');
                        } else {
                          handleExecuteQuery(chip);
                        }
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-full bg-white hover:bg-violet-50 text-violet-700 border border-violet-200/80 hover:border-violet-300 shadow-2xs transition-colors cursor-pointer text-left font-medium disabled:opacity-50 flex items-center gap-1"
                    >
                      <span>💬</span>
                      <span>{chip}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* 5. Input Box & Action Footer */}
      <div className="p-3 border-t border-slate-200 bg-white">
        {activeKeys === 0 && (
          <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>No API keys detected in backend .env. Configure GROQ_API_KEY (Primary) or GEMINI_API_KEY (Backup).</span>
            </div>
            <button
              onClick={() => setShowSettingsModal(true)}
              className="text-violet-700 hover:text-violet-800 font-bold underline shrink-0 cursor-pointer"
            >
              Configure
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isLoading}
            placeholder={
              selectedEntity
                ? `Ask about ${selectedEntity.name} or current view...`
                : 'Ask a question in plain English (e.g., what happens if the database fails?)...'
            }
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300/80 text-slate-900 text-xs placeholder:text-slate-400 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500 focus:bg-white transition-all disabled:opacity-50"
          />

          <button
            onClick={handleSend}
            disabled={!inputText.trim() || isLoading}
            className="p-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-40 disabled:hover:bg-violet-600 transition-all cursor-pointer shadow-xs shrink-0 flex items-center justify-center"
            title="Send Message (Enter)"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>

        {/* Footer info */}
        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 px-1">
          <span>TraceIQ Architecture Intelligence</span>
          <span>Press Enter to send</span>
        </div>
      </div>
    </div>
  );
};
