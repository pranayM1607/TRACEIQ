import type {
  ArchitectureModel,
  ArchitectureRelationship,
  RelationshipState,
} from '../../../types/architecture';
import type { DecisionSubSection, NavRoute } from '../../layout/Sidebar';

export type DecisionPillar = 'overview' | 'architecture' | 'risk_decisions' | 'evidence';

export interface DecisionSubTabDef {
  id: string;
  label: string;
  route: NavRoute;
  section?: DecisionSubSection;
  testId: string;
  description: string;
}

export interface DecisionPillarDef {
  id: DecisionPillar;
  numberLabel: string;
  title: string;
  shortTitle: string;
  defaultRoute: NavRoute;
  defaultSection?: DecisionSubSection;
  tabTestId: string;
  description: string;
  subTabs: DecisionSubTabDef[];
}

export const DECISION_PILLARS: DecisionPillarDef[] = [
  {
    id: 'overview',
    numberLabel: '1',
    title: 'Overview',
    shortTitle: 'Overview',
    defaultRoute: 'decision-overview',
    defaultSection: 'overview',
    tabTestId: 'dc-tab-overview',
    description: 'Project context, analysis status, structural health metrics, key risks, and pending decisions.',
    subTabs: [
      {
        id: 'overview-exec',
        label: 'Executive Overview',
        route: 'decision-overview',
        section: 'overview',
        testId: 'dc-subtab-overview',
        description: 'Repository context, analysis readiness, structural risk score, bottlenecks & pending actions.',
      },
    ],
  },
  {
    id: 'architecture',
    numberLabel: '2',
    title: 'Architecture',
    shortTitle: 'Architecture',
    defaultRoute: 'decision-architecture',
    tabTestId: 'dc-tab-architecture',
    description: 'Interactive architecture graph, execution-flow tracing, resizable inspector, topology telemetry & dependencies.',
    subTabs: [
      {
        id: 'arch-graph',
        label: 'Graph & Execution Path',
        route: 'decision-architecture',
        testId: 'dc-subtab-arch-graph',
        description: 'Full dependency graph with Phase 3 Trace Execution Path and adjustable inspector.',
      },
      {
        id: 'arch-topology',
        label: 'Architecture Topology',
        route: 'decision-topology',
        section: 'topology',
        testId: 'dc-subtab-arch-topology',
        description: 'Multi-entity architectural topology map and node centrality telemetry.',
      },
      {
        id: 'arch-dependencies',
        label: 'Dependencies',
        route: 'decision-dependencies',
        testId: 'dc-subtab-arch-dependencies',
        description: 'Reconstructed dependency relationships, protocols, and semantic projections.',
      },
    ],
  },
  {
    id: 'risk_decisions',
    numberLabel: '3',
    title: 'Risk & Decisions',
    shortTitle: 'Risk & Decisions',
    defaultRoute: 'decision-priorities',
    defaultSection: 'priorities',
    tabTestId: 'dc-tab-risk-decisions',
    description: 'Structural risk findings, SPOFs, cycles, priority rankings, blast-radius propagation, simulator & service decisions.',
    subTabs: [
      {
        id: 'rd-priorities',
        label: 'Risk Priorities',
        route: 'decision-priorities',
        section: 'priorities',
        testId: 'dc-subtab-rd-priorities',
        description: 'Deterministically ranked components by risk score, fan-in, betweenness & blast radius.',
      },
      {
        id: 'rd-findings',
        label: 'Risk Findings',
        route: 'decision-risk',
        testId: 'dc-subtab-rd-findings',
        description: 'Seven-dimensional risk findings, SPOFs, coupling, cycles & external exposure.',
      },
      {
        id: 'rd-propagation',
        label: 'Change Propagation',
        route: 'decision-propagation',
        section: 'propagation',
        testId: 'dc-subtab-rd-propagation',
        description: 'Direct callers, transitive propagation and multi-hop blast radius inspection.',
      },
      {
        id: 'rd-simulator',
        label: 'Change Simulator',
        route: 'decision-simulator',
        testId: 'dc-subtab-rd-simulator',
        description: 'Interactive architectural mutation simulator and modeled structural risk attribution ledger.',
      },
      {
        id: 'rd-remediation',
        label: 'Remediation Projection',
        route: 'decision-remediation',
        section: 'remediation',
        testId: 'dc-subtab-rd-remediation',
        description: 'Projected structural risk reduction scenarios and engineering interventions.',
      },
      {
        id: 'rd-insights',
        label: 'Service Insights',
        route: 'decision-insights',
        section: 'insights',
        testId: 'dc-subtab-rd-insights',
        description: 'Component decision dossiers, risk rationale, recommendations & deployment checklists.',
      },
    ],
  },
  {
    id: 'evidence',
    numberLabel: '4',
    title: 'Evidence',
    shortTitle: 'Evidence',
    defaultRoute: 'decision-evidence',
    defaultSection: 'evidence',
    tabTestId: 'dc-tab-evidence',
    description: 'Physical file/line citations, CONFIRMED/INFERRED/UNRESOLVED classifications & execution/risk traceability.',
    subTabs: [
      {
        id: 'ev-source',
        label: 'Source Evidence',
        route: 'decision-evidence',
        section: 'evidence',
        testId: 'dc-subtab-ev-source',
        description: 'Component declarations, manifest origins & line-numbered source snippets.',
      },
      {
        id: 'ev-relationships',
        label: 'Relationship Classifications',
        route: 'decision-rel-evidence',
        testId: 'dc-subtab-ev-relationships',
        description: 'Confirmed, inferred & unresolved relationship evidence matrix with extraction methods.',
      },
      {
        id: 'ev-traceability',
        label: 'Execution & Risk Traceability',
        route: 'decision-traceability',
        testId: 'dc-subtab-ev-traceability',
        description: 'Source file & line traceability behind execution-flow steps and risk findings.',
      },
    ],
  },
];

export function getDecisionPillarForRoute(
  route: NavRoute,
  targetSection?: DecisionSubSection
): DecisionPillar {
  if (route === 'decision-architecture' || route === 'decision-topology' || route === 'decision-dependencies') {
    return 'architecture';
  }
  if (
    route === 'decision-priorities' ||
    route === 'decision-risk' ||
    route === 'decision-propagation' ||
    route === 'decision-simulator' ||
    route === 'decision-remediation' ||
    route === 'decision-insights'
  ) {
    return 'risk_decisions';
  }
  if (
    route === 'decision-evidence' ||
    route === 'decision-rel-evidence' ||
    route === 'decision-traceability'
  ) {
    return 'evidence';
  }
  if (route === 'decision-overview' || route === 'decision') {
    if (route === 'decision' && targetSection) {
      if (targetSection === 'topology') return 'architecture';
      if (
        targetSection === 'priorities' ||
        targetSection === 'propagation' ||
        targetSection === 'remediation' ||
        targetSection === 'insights'
      ) {
        return 'risk_decisions';
      }
      if (targetSection === 'evidence') return 'evidence';
    }
    return 'overview';
  }
  return 'overview';
}

export function classifyRelationshipState(rel: ArchitectureRelationship): RelationshipState {
  const explicit = rel.relationshipState || rel.sourceEvidence?.relationshipState;
  if (explicit === 'CONFIRMED' || explicit === 'INFERRED' || explicit === 'UNRESOLVED') {
    return explicit;
  }
  if (rel.resolutionStatus === 'UNRESOLVED' || rel.sourceEvidence?.resolutionStatus === 'UNRESOLVED') {
    return 'UNRESOLVED';
  }
  const confRaw =
    rel.confidence_label ||
    rel.sourceEvidence?.confidence_label ||
    rel.sourceEvidence?.confidence ||
    rel.confidence;
  const confStr = typeof confRaw === 'string' ? confRaw.toUpperCase() : '';
  if (confStr === 'LOW' || (typeof confRaw === 'number' && confRaw < 0.5)) {
    return 'INFERRED';
  }
  if (confStr === 'MEDIUM' || (typeof confRaw === 'number' && confRaw < 0.8)) {
    return 'INFERRED';
  }
  if (rel.sourceEvidence?.file && (rel.sourceEvidence?.line || rel.sourceEvidence?.lineRange)) {
    return 'CONFIRMED';
  }
  if (rel.sourceEvidence?.file && rel.sourceEvidence?.snippet) {
    return 'CONFIRMED';
  }
  return 'INFERRED';
}

export function summarizeModelEvidence(model: ArchitectureModel): {
  totalRelationships: number;
  confirmed: number;
  inferred: number;
  unresolved: number;
  withLineCitations: number;
} {
  const rels = model.relationships || [];
  let confirmed = 0;
  let inferred = 0;
  let unresolved = 0;
  let withLineCitations = 0;

  for (const rel of rels) {
    const state = classifyRelationshipState(rel);
    if (state === 'CONFIRMED') confirmed++;
    else if (state === 'UNRESOLVED') unresolved++;
    else inferred++;

    if (rel.sourceEvidence?.file && (rel.sourceEvidence?.line || rel.sourceEvidence?.lineRange)) {
      withLineCitations++;
    }
  }

  return {
    totalRelationships: rels.length,
    confirmed,
    inferred,
    unresolved,
    withLineCitations,
  };
}
