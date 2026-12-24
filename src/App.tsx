import React, { useState, useCallback, useEffect } from 'react';
import { Sidebar, type NavRoute, type DecisionSubSection } from './components/layout/Sidebar';
import { GlobalSearchModal } from './components/search/GlobalSearchModal';

// Dedicated Page Views
import { AnalyzePage } from './components/pages/AnalyzePage';
import { ComparePage } from './components/pages/ComparePage';
import { ArchitecturePage } from './components/pages/ArchitecturePage';
import { DependenciesPage } from './components/pages/DependenciesPage';
import { RepositoryInventoryPage } from './components/pages/RepositoryInventoryPage';
import { RiskAnalysisPage } from './components/pages/RiskAnalysisPage';
import { ImpactAnalysisPage } from './components/pages/ImpactAnalysisPage';
import { EvidencePage } from './components/pages/EvidencePage';
import { ReportsPage } from './components/pages/ReportsPage';
import { ChangeSimulatorPage } from './components/pages/ChangeSimulatorPage';
import { DecisionCenterPage } from './components/pages/DecisionCenterPage';
import { DecisionCenterShell } from './components/pages/decision/DecisionCenterShell';
import { LandingPage } from './components/landing/LandingPage';

// Modals
import { BlueprintEditorModal } from './components/input/BlueprintEditorModal';
import { CodebaseUploadModal } from './components/input/CodebaseUploadModal';
import { ScenarioSwitcherModal } from './components/input/ScenarioSwitcherModal';
import { CodebaseInventoryModal } from './components/inventory/CodebaseInventoryModal';
import { TraceIQAssistant } from './components/assistant/TraceIQAssistant';

import { DEMO_ARCHITECTURE } from './data/demoArchitecture';
import type { SampleBlueprintItem } from './data/sampleBlueprints';
import type { BlueprintParseResult } from './engine/blueprintParser';
import type { CodebaseAnalysisResult } from './engine/codebaseAnalyzer';
import { reconstructArchitecture } from './engine/architectureReconstructor';
import { saveAnalysisSnapshot } from './reporting/reportHistoryStore';
import type {
  ArchitectureComparisonResult,
  ArchitectureModel,
  ProcessingStep,
} from './types/architecture';
import { FileCode, X } from 'lucide-react';

const INITIAL_PIPELINE_STEPS: ProcessingStep[] = [
  { id: 'reading', stepNumber: '01', title: 'Reading Artifacts', description: 'Ingesting raw source files and blueprints', status: 'completed' },
  { id: 'extraction', stepNumber: '02', title: 'Extracting Entities', description: 'Discovering services, databases, and APIs', status: 'completed' },
  { id: 'dependencies', stepNumber: '03', title: 'Detecting Dependencies', description: 'Resolving calls, drivers, and imports', status: 'completed' },
  { id: 'reconstruction', stepNumber: '04', title: 'Reconstructing Model', description: 'Normalizing architecture topology', status: 'completed' },
  { id: 'graph_generation', stepNumber: '05', title: 'Graph Layout', description: 'Generating automated hierarchical graph', status: 'completed' },
];

const VALID_APP_ROUTES: NavRoute[] = [
  'landing',
  'analyze',
  'decision',
  'decision-overview',
  'decision-architecture',
  'decision-topology',
  'decision-dependencies',
  'decision-priorities',
  'decision-risk',
  'decision-propagation',
  'decision-simulator',
  'decision-remediation',
  'decision-insights',
  'decision-evidence',
  'decision-rel-evidence',
  'decision-traceability',
  'compare',
  'architecture',
  'dependencies',
  'inventory',
  'risk',
  'impact',
  'evidence',
  'simulator',
  'reports',
];

const DECISION_HASH_ALIASES: Record<string, NavRoute> = {
  'decision/overview': 'decision-overview',
  'decision/architecture': 'decision-architecture',
  'decision/risk-decisions': 'decision-priorities',
  'decision/risk': 'decision-priorities',
  'decision/decisions': 'decision-priorities',
  'decision/evidence': 'decision-evidence',
};

const getInitialRoute = (): NavRoute => {
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  if (
    hash === '#/app' ||
    hash === '#/analyze' ||
    hash === '#app' ||
    hash === '#analyze' ||
    path === '/app'
  ) {
    return 'analyze';
  }
  if (hash.startsWith('#/')) {
    const raw = hash.replace('#/', '');
    if (DECISION_HASH_ALIASES[raw]) {
      return DECISION_HASH_ALIASES[raw];
    }
    if (VALID_APP_ROUTES.includes(raw as NavRoute)) {
      return raw as NavRoute;
    }
  }
  if (hash === '#landing' || hash === '#/landing') {
    return 'landing';
  }
  return 'landing';
};

export const App: React.FC = () => {
  // Navigation Route State (Defaults to 'landing'; routes to 'analyze' on workspace entry)
  const [currentRoute, setCurrentRoute] = useState<NavRoute>(getInitialRoute);
  const [decisionSection, setDecisionSection] = useState<DecisionSubSection>('overview');

  // Architecture Model State (Current Workspace)
  const [model, setModel] = useState<ArchitectureModel>(DEMO_ARCHITECTURE);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [pipelineSteps, setPipelineSteps] = useState<ProcessingStep[]>(INITIAL_PIPELINE_STEPS);

  // Persisted Compare State across page navigation (null by default; only active when comparing two repositories)
  const [persistedComparison, setPersistedComparison] = useState<ArchitectureComparisonResult | null>(null);
  const [persistedOrigFile, setPersistedOrigFile] = useState<File | null>(null);
  const [persistedChgFile, setPersistedChgFile] = useState<File | null>(null);
  const [persistedActiveTab, setPersistedActiveTab] = useState<
    'repo_diff' | 'arch_diff' | 'impact' | 'risk' | 'evidence' | 'story' | 'try_change' | 'json_payload'
  >('repo_diff');
  const [persistedCompareDirection, setPersistedCompareDirection] = useState<'v1_to_v2' | 'v2_to_v1'>('v1_to_v2');
  const [persistedSimulationTarget, setPersistedSimulationTarget] = useState<'v1' | 'v2'>('v1');

  // Search State
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  // AI Assistant State
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);

  // Active selected entity object for context
  const selectedEntity = model.entities.find((e) => e.id === selectedEntityId) || null;

  // Modals
  const [isBlueprintModalOpen, setIsBlueprintModalOpen] = useState(false);
  const [isCodebaseModalOpen, setIsCodebaseModalOpen] = useState(false);
  const [isScenarioModalOpen, setIsScenarioModalOpen] = useState(false);
  const [isInventoryModalOpen, setIsInventoryModalOpen] = useState(false);
  const [isRawPayloadModalOpen, setIsRawPayloadModalOpen] = useState(false);

  // Global keyboard shortcut for Ctrl+K search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Track whether the stateful interactive ArchitecturePage canvas has been mounted
  const isArchitectureGraphActive =
    currentRoute === 'architecture' || currentRoute === 'decision-architecture';
  const [hasMountedArchGraph, setHasMountedArchGraph] = useState<boolean>(
    () => isArchitectureGraphActive
  );

  useEffect(() => {
    if (isArchitectureGraphActive) {
      setHasMountedArchGraph(true);
    }
  }, [isArchitectureGraphActive]);

  // Sync route on hash changes (e.g. browser back/forward or direct URL change)
  useEffect(() => {
    const handleHashChange = () => {
      const next = getInitialRoute();
      setCurrentRoute(next);
      if (next === 'decision-overview' || next === 'decision') setDecisionSection('overview');
      else if (next === 'decision-topology') setDecisionSection('topology');
      else if (next === 'decision-priorities') setDecisionSection('priorities');
      else if (next === 'decision-propagation') setDecisionSection('propagation');
      else if (next === 'decision-remediation') setDecisionSection('remediation');
      else if (next === 'decision-insights') setDecisionSection('insights');
      else if (next === 'decision-evidence') setDecisionSection('evidence');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Run pipeline animation sequence
  const executePipelineSequence = useCallback(
    async (finalModel: ArchitectureModel) => {
      setIsProcessing(true);
      setSelectedEntityId(null);
      setSelectedEdgeId(null);

      const stepIds: Array<ProcessingStep['id']> = [
        'reading',
        'extraction',
        'dependencies',
        'reconstruction',
        'graph_generation',
      ];

      for (let i = 0; i < stepIds.length; i++) {
        setPipelineSteps((prev) =>
          prev.map((step, idx) => ({
            ...step,
            status: idx < i ? 'completed' : idx === i ? 'active' : 'pending',
          }))
        );
        await new Promise((resolve) => setTimeout(resolve, 200));
      }

      setPipelineSteps((prev) => prev.map((step) => ({ ...step, status: 'completed' })));
      setModel(finalModel);
      if (finalModel.inputType !== 'demo') {
        saveAnalysisSnapshot(finalModel);
      }
      setIsProcessing(false);
    },
    []
  );

  // Action: Load Default Demo Architecture
  const handleLoadDemo = useCallback(() => {
    setPersistedComparison(null);
    setPersistedOrigFile(null);
    setPersistedChgFile(null);
    setPersistedSimulationTarget('v1');
    executePipelineSequence(DEMO_ARCHITECTURE);
  }, [executePipelineSequence]);

  // Action: Apply Blueprint JSON
  const handleApplyBlueprint = useCallback(
    (result: BlueprintParseResult) => {
      setPersistedComparison(null);
      setPersistedOrigFile(null);
      setPersistedChgFile(null);
      setPersistedSimulationTarget('v1');
      const inputId = `input_${Math.random().toString(36).substring(2, 9)}_${Date.now()}`;
      const reconstructed = reconstructArchitecture({
        systemName: result.systemName,
        version: result.version || '1.0.0',
        inputType: 'blueprint',
        entities: result.entities,
        relationships: result.relationships,
        sourceArtifacts: ['blueprint.json'],
        inputIdentity: {
          id: inputId,
          filename: 'blueprint.json',
          inputType: 'blueprint',
          uploadedAt: new Date().toISOString(),
          filesCount: 1,
          foldersCount: 1,
          scope: 'complete',
        },
        originalJsonPayload: result.originalJsonPayload,
        rawJsonString: result.rawJsonString,
        scope: 'complete',
      });
      executePipelineSequence(reconstructed);
      setCurrentRoute('architecture');
    },
    [executePipelineSequence]
  );

  // Action: Apply Codebase ZIP Analysis
  const handleApplyCodebase = useCallback(
    (result: CodebaseAnalysisResult, fileName: string) => {
      setPersistedComparison(null);
      setPersistedOrigFile(null);
      setPersistedChgFile(null);
      setPersistedSimulationTarget('v1');
      const inputId = `input_${Math.random().toString(36).substring(2, 9)}_${Date.now()}`;
      const totalFiles = result.inventory?.total_files || result.filesScanned;
      const totalFolders = result.inventory?.total_folders || 0;
      const resolvedScope = result.scope || (result.isLimitedArchitecture ? 'partial' : 'complete');

      const reconstructed = reconstructArchitecture({
        systemName: result.systemName,
        version: '1.0.0',
        inputType: 'codebase',
        entities: result.entities,
        relationships: result.relationships,
        sourceArtifacts: result.manifestsFound.length > 0 ? result.manifestsFound : [fileName],
        inventory: result.inventory,
        codebaseGraph: result.codebaseGraph,
        isLimitedArchitecture: result.isLimitedArchitecture,
        limitedArchitectureReason: result.limitedArchitectureReason,
        inputIdentity: {
          id: inputId,
          filename: fileName,
          inputType: 'codebase',
          uploadedAt: new Date().toISOString(),
          filesCount: totalFiles,
          foldersCount: totalFolders,
          scope: resolvedScope,
        },
        scope: resolvedScope,
        executionHints: result.executionHints,
      });
      executePipelineSequence(reconstructed);
      setCurrentRoute('architecture');
    },
    [executePipelineSequence]
  );

  // Action: Apply Sample Scenario
  const handleSelectSampleBlueprint = useCallback(
    (sample: SampleBlueprintItem) => {
      setPersistedComparison(null);
      setPersistedOrigFile(null);
      setPersistedChgFile(null);
      setPersistedSimulationTarget('v1');
      const entities = (sample.blueprint.entities || []).map((e) => ({
        ...e,
        technology: e.technology || 'Generic / Undefined',
        source: 'User-provided' as const,
        description: e.description || `${e.type} component`,
        metadata: { filePath: 'preset-blueprint.json' },
      }));

      const relationships = (sample.blueprint.relationships || []).map((r, i) => ({
        id: `rel-${r.source}-${r.target}-${i}`,
        source: r.source,
        target: r.target,
        type: r.type || 'CALLS',
        protocol: r.protocol || 'Default Protocol',
        sourceEvidence: {
          file: 'preset-blueprint.json',
          description: `${r.source} ${r.type || 'CALLS'} ${r.target}`,
          confidence: 'HIGH' as const,
        },
        description: `${r.source} ${r.type || 'CALLS'} ${r.target}`,
      }));

      const reconstructed = reconstructArchitecture({
        systemName: sample.blueprint.systemName || sample.name,
        version: sample.blueprint.version || '1.0.0',
        inputType: 'blueprint',
        entities,
        relationships,
        sourceArtifacts: ['preset-blueprint.json'],
      });

      executePipelineSequence(reconstructed);
      setCurrentRoute('architecture');
    },
    [executePipelineSequence]
  );

  // Active elements in current workspace
  const currentEntities = model.entities;
  const currentRelationships = model.relationships;

  const handleNavigate = useCallback((route: NavRoute, section?: DecisionSubSection) => {
    let targetRoute = route;
    if (route === 'decision' && section) {
      const subRouteMap: Record<DecisionSubSection, NavRoute> = {
        overview: 'decision-overview',
        topology: 'decision-topology',
        priorities: 'decision-priorities',
        propagation: 'decision-propagation',
        remediation: 'decision-remediation',
        insights: 'decision-insights',
        evidence: 'decision-evidence',
      };
      targetRoute = subRouteMap[section] || 'decision';
      setCurrentRoute(targetRoute);
      setDecisionSection(section);
    } else {
      setCurrentRoute(route);
      if (route.startsWith('decision-')) {
        const sub = route.replace('decision-', '') as DecisionSubSection;
        setDecisionSection(sub);
      } else if (route === 'decision') {
        setDecisionSection('overview');
      }
    }

    if (targetRoute === 'landing') {
      window.location.hash = '#landing';
    } else {
      window.location.hash = `#/${targetRoute}`;
    }
  }, []);

  if (currentRoute === 'landing') {
    return (
      <LandingPage
        onEnterApp={() => {
          handleNavigate('analyze');
        }}
      />
    );
  }

  return (
    <div className="flex h-screen w-screen bg-slate-100 overflow-hidden select-none font-sans">
      {/* 1. Persistent Left Navigation Sidebar */}
      <Sidebar
        currentRoute={currentRoute}
        currentSection={decisionSection}
        onNavigate={handleNavigate}
        inventoryCount={model.inventory?.total_files}
        entitiesCount={model.entities.length}
        highRiskCount={model.relationships.length > 5 ? 2 : 0}
        systemName={model.systemName}
        inputType={model.inputType === 'codebase' ? 'codebase' : 'blueprint'}
        isProcessing={isProcessing}
        onOpenSearch={() => setIsSearchOpen(true)}
      />

      {/* 2. Main Content Area */}
      <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
        {/* View Routing */}
        <main className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
          {currentRoute === 'analyze' && (
            <AnalyzePage
              model={model}
              isProcessing={isProcessing}
              pipelineSteps={pipelineSteps}
              onNavigate={handleNavigate}
              onOpenCodebaseModal={() => setIsCodebaseModalOpen(true)}
              onOpenBlueprintModal={() => setIsBlueprintModalOpen(true)}
              onOpenScenarioModal={() => setIsScenarioModalOpen(true)}
              onLoadDemo={handleLoadDemo}
              onOpenRawPayload={model.rawJsonString ? () => setIsRawPayloadModalOpen(true) : undefined}
            />
          )}

          {/* Decision Center Shell when viewing the persistent Graph inside Decision Center -> Architecture */}
          {currentRoute === 'decision-architecture' && (
            <DecisionCenterShell
              model={model}
              currentRoute={currentRoute}
              targetSection={decisionSection}
              onNavigate={handleNavigate}
            />
          )}

          {/* Persistent stateful ArchitecturePage kept mounted once visited so selection, zoom, pan, execution step & inspector width survive route changes without collapsing layout bounds */}
          {hasMountedArchGraph && (
            <div
              data-testid="persistent-architecture-wrapper"
              aria-hidden={!isArchitectureGraphActive}
              className={
                isArchitectureGraphActive
                  ? 'flex-1 flex flex-col min-h-0 overflow-hidden'
                  : 'absolute inset-0 invisible pointer-events-none -z-10 overflow-hidden'
              }
            >
              <ArchitecturePage
                model={model}
                currentEntities={currentEntities}
                currentRelationships={currentRelationships}
                selectedEntityId={selectedEntityId}
                selectedEdgeId={selectedEdgeId}
                onSelectEntity={setSelectedEntityId}
                onSelectEdge={setSelectedEdgeId}
                isVisible={isArchitectureGraphActive}
              />
            </div>
          )}

          {(currentRoute === 'decision' ||
            (currentRoute.startsWith('decision-') && currentRoute !== 'decision-architecture')) && (
            <DecisionCenterPage
              model={model}
              currentRoute={currentRoute}
              targetSection={decisionSection}
              onNavigate={handleNavigate}
              selectedEntityId={selectedEntityId}
              onSelectEntity={setSelectedEntityId}
              selectedEdgeId={selectedEdgeId}
              onSelectEdge={setSelectedEdgeId}
              comparisonResult={persistedComparison}
              compareDirection={persistedCompareDirection}
              simulationTarget={persistedSimulationTarget}
              onSelectSimulationTarget={setPersistedSimulationTarget}
            />
          )}

          {currentRoute === 'compare' && (
            <ComparePage
              persistedComparison={persistedComparison}
              onSetPersistedComparison={setPersistedComparison}
              persistedOrigFile={persistedOrigFile}
              onSetPersistedOrigFile={setPersistedOrigFile}
              persistedChgFile={persistedChgFile}
              onSetPersistedChgFile={setPersistedChgFile}
              persistedActiveTab={persistedActiveTab}
              onSetPersistedActiveTab={setPersistedActiveTab}
              persistedCompareDirection={persistedCompareDirection}
              onSetPersistedCompareDirection={setPersistedCompareDirection}
              persistedSimulationTarget={persistedSimulationTarget}
              onSetPersistedSimulationTarget={setPersistedSimulationTarget}
              onSelectEntity={(id) => {
                setSelectedEntityId(id);
                handleNavigate('architecture');
              }}
            />
          )}

          {currentRoute === 'dependencies' && (
            <DependenciesPage
              model={model}
              onNavigate={handleNavigate}
              onSelectEntity={setSelectedEntityId}
              onSelectEdge={setSelectedEdgeId}
            />
          )}

          {currentRoute === 'inventory' && (
            <RepositoryInventoryPage model={model} />
          )}

          {currentRoute === 'risk' && (
            <RiskAnalysisPage
              model={model}
              onNavigate={handleNavigate}
              onSelectEntity={setSelectedEntityId}
            />
          )}

          {currentRoute === 'impact' && (
            <ImpactAnalysisPage
              model={model}
              onNavigate={handleNavigate}
              onSelectEntity={setSelectedEntityId}
            />
          )}

          {currentRoute === 'evidence' && (
            <EvidencePage
              model={model}
              onNavigate={handleNavigate}
              onSelectEntity={setSelectedEntityId}
            />
          )}

          {currentRoute === 'simulator' && (
            <ChangeSimulatorPage
              model={model}
              onNavigate={handleNavigate}
              comparisonResult={persistedComparison}
              compareDirection={persistedCompareDirection}
              simulationTarget={persistedSimulationTarget}
              onSelectSimulationTarget={setPersistedSimulationTarget}
            />
          )}

          {currentRoute === 'reports' && (
            <ReportsPage
              model={model}
              selectedEntityId={selectedEntityId}
              onNavigate={handleNavigate}
            />
          )}
        </main>
      </div>

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        model={model}
        onNavigate={setCurrentRoute}
        onSelectEntity={setSelectedEntityId}
        onSelectEdge={setSelectedEdgeId}
      />

      {/* Upload & Preset Modals */}
      <BlueprintEditorModal
        isOpen={isBlueprintModalOpen}
        onClose={() => setIsBlueprintModalOpen(false)}
        onApplyBlueprint={handleApplyBlueprint}
      />

      <CodebaseUploadModal
        isOpen={isCodebaseModalOpen}
        onClose={() => setIsCodebaseModalOpen(false)}
        onApplyCodebase={handleApplyCodebase}
      />

      <ScenarioSwitcherModal
        isOpen={isScenarioModalOpen}
        onClose={() => setIsScenarioModalOpen(false)}
        onSelectSampleBlueprint={handleSelectSampleBlueprint}
        onSelectDemo={handleLoadDemo}
      />

      <CodebaseInventoryModal
        isOpen={isInventoryModalOpen}
        onClose={() => setIsInventoryModalOpen(false)}
        inventory={model.inventory}
        systemName={model.systemName}
      />

      {/* Raw JSON Blueprint Payload Modal */}
      {isRawPayloadModalOpen && model.rawJsonString && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <FileCode className="w-5 h-5 text-violet-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  100% Preserved Original JSON Blueprint Payload ({model.systemName})
                </h3>
              </div>
              <button
                onClick={() => setIsRawPayloadModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed">
              <pre>{model.rawJsonString}</pre>
            </div>
          </div>
        </div>
      )}

      {/* TraceIQ AI Architecture & Decision Copilot (Live Screen Aware) */}
      <TraceIQAssistant
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        onOpen={() => setIsAssistantOpen(true)}
        currentRoute={currentRoute}
        currentSection={decisionSection}
        model={model}
        selectedEntity={selectedEntity}
        onNavigate={handleNavigate}
        comparisonResult={persistedComparison}
        compareDirection={persistedCompareDirection}
        simulationTarget={persistedSimulationTarget}
      />
    </div>
  );
};

export default App;
