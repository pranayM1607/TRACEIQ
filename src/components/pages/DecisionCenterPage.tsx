import React from 'react';
import type { ArchitectureModel, ArchitectureComparisonResult } from '../../types/architecture';
import type { NavRoute, DecisionSubSection } from '../layout/Sidebar';
import { ExecutiveOverviewPage } from './decision/ExecutiveOverviewPage';
import { ArchitectureTopologyPage } from './decision/ArchitectureTopologyPage';
import { RiskPrioritiesPage } from './decision/RiskPrioritiesPage';
import { ChangePropagationPage } from './decision/ChangePropagationPage';
import { RemediationProjectionPage } from './decision/RemediationProjectionPage';
import { ServiceInsightsPage } from './decision/ServiceInsightsPage';
import { SourceEvidencePage } from './decision/SourceEvidencePage';
import { DecisionCenterShell } from './decision/DecisionCenterShell';
import { DependenciesPage } from './DependenciesPage';
import { RiskAnalysisPage } from './RiskAnalysisPage';
import { ChangeSimulatorPage } from './ChangeSimulatorPage';
import {
  RelationshipClassificationsView,
  ExecutionAndRiskTraceabilityView,
} from './decision/EvidenceClassificationViews';

interface DecisionCenterPageProps {
  model: ArchitectureModel;
  currentRoute: NavRoute;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
  selectedEntityId?: string | null;
  onSelectEntity?: (id: string | null) => void;
  selectedEdgeId?: string | null;
  onSelectEdge?: (id: string | null) => void;
  comparisonResult?: ArchitectureComparisonResult | null;
  compareDirection?: 'v1_to_v2' | 'v2_to_v1';
  simulationTarget?: 'v1' | 'v2' | null;
  onSelectSimulationTarget?: (target: 'v1' | 'v2') => void;
  targetSection?: DecisionSubSection;
  children?: React.ReactNode;
}

export const DecisionCenterPage: React.FC<DecisionCenterPageProps> = ({
  model,
  currentRoute,
  onNavigate,
  selectedEntityId = null,
  onSelectEntity = () => {},
  onSelectEdge = () => {},
  comparisonResult = null,
  compareDirection = 'v1_to_v2',
  simulationTarget = 'v1',
  onSelectSimulationTarget,
  targetSection,
  children,
}) => {
  const renderSectionBody = () => {
    // Persistent Graph & Execution Path slot passed by App.tsx
    if (currentRoute === 'decision-architecture') {
      return children ?? null;
    }
    if (currentRoute === 'decision-dependencies') {
      return (
        <DependenciesPage
          model={model}
          onNavigate={onNavigate}
          onSelectEntity={(id) => onSelectEntity(id)}
          onSelectEdge={(id) => onSelectEdge(id)}
        />
      );
    }
    if (currentRoute === 'decision-risk') {
      return (
        <RiskAnalysisPage
          model={model}
          onNavigate={onNavigate}
          onSelectEntity={(id) => onSelectEntity(id)}
        />
      );
    }
    if (currentRoute === 'decision-simulator') {
      return (
        <ChangeSimulatorPage
          model={model}
          onNavigate={onNavigate}
          comparisonResult={comparisonResult}
          compareDirection={compareDirection}
          simulationTarget={simulationTarget || 'v1'}
          onSelectSimulationTarget={onSelectSimulationTarget}
        />
      );
    }
    if (currentRoute === 'decision-rel-evidence') {
      return (
        <RelationshipClassificationsView
          model={model}
          onNavigate={onNavigate}
          onSelectEntity={(id) => onSelectEntity(id)}
          onSelectEdge={(id) => onSelectEdge(id)}
        />
      );
    }
    if (currentRoute === 'decision-traceability') {
      return (
        <ExecutionAndRiskTraceabilityView
          model={model}
          onNavigate={onNavigate}
          onSelectEntity={(id) => onSelectEntity(id)}
        />
      );
    }

    // Legacy & canonical section mapping (all 7 existing capabilities preserved)
    const effectiveSection: DecisionSubSection =
      currentRoute === 'decision-overview'
        ? 'overview'
        : currentRoute === 'decision-topology'
        ? 'topology'
        : currentRoute === 'decision-priorities'
        ? 'priorities'
        : currentRoute === 'decision-propagation'
        ? 'propagation'
        : currentRoute === 'decision-remediation'
        ? 'remediation'
        : currentRoute === 'decision-insights'
        ? 'insights'
        : currentRoute === 'decision-evidence'
        ? 'evidence'
        : targetSection || 'overview';

    switch (effectiveSection) {
      case 'topology':
        return (
          <ArchitectureTopologyPage
            model={model}
            selectedEntityId={selectedEntityId}
            onSelectEntity={onSelectEntity}
            onNavigate={onNavigate}
          />
        );
      case 'priorities':
        return (
          <RiskPrioritiesPage
            model={model}
            selectedEntityId={selectedEntityId}
            onSelectEntity={onSelectEntity}
            onNavigate={onNavigate}
          />
        );
      case 'propagation':
        return (
          <ChangePropagationPage
            model={model}
            selectedEntityId={selectedEntityId}
            onSelectEntity={onSelectEntity}
            onNavigate={onNavigate}
          />
        );
      case 'remediation':
        return <RemediationProjectionPage model={model} onNavigate={onNavigate} />;
      case 'insights':
        return (
          <ServiceInsightsPage
            model={model}
            selectedEntityId={selectedEntityId}
            onSelectEntity={onSelectEntity}
            onNavigate={onNavigate}
          />
        );
      case 'evidence':
        return (
          <SourceEvidencePage
            model={model}
            selectedEntityId={selectedEntityId}
            onSelectEntity={onSelectEntity}
          />
        );
      case 'overview':
      default:
        return <ExecutiveOverviewPage model={model} onNavigate={onNavigate} />;
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-50">
      <DecisionCenterShell
        model={model}
        currentRoute={currentRoute}
        targetSection={targetSection}
        onNavigate={onNavigate}
      />
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {renderSectionBody()}
      </div>
    </div>
  );
};
