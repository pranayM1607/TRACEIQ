import React, { useState, useEffect, useRef } from 'react';
import {
  Layers,
  GitCompare,
  Network,
  ArrowRightLeft,
  FolderTree,
  ShieldAlert,
  Zap,
  FileCheck2,
  FileBarChart2,
  Activity,
  HardDrive,
  Sliders,
  Scale,
  LayoutDashboard,
  FileCode,
  ChevronDown,
  Home,
  Search,
  Bell,
  CheckCircle2,
  Database,
} from 'lucide-react';

export type NavRoute =
  | 'landing'
  | 'analyze'
  | 'decision'
  | 'decision-overview'
  | 'decision-architecture'
  | 'decision-topology'
  | 'decision-dependencies'
  | 'decision-priorities'
  | 'decision-risk'
  | 'decision-propagation'
  | 'decision-simulator'
  | 'decision-remediation'
  | 'decision-insights'
  | 'decision-evidence'
  | 'decision-rel-evidence'
  | 'decision-traceability'
  | 'compare'
  | 'architecture'
  | 'dependencies'
  | 'inventory'
  | 'risk'
  | 'impact'
  | 'evidence'
  | 'simulator'
  | 'reports';

export type DecisionSubSection =
  | 'overview'
  | 'topology'
  | 'priorities'
  | 'propagation'
  | 'remediation'
  | 'insights'
  | 'evidence';

interface SubNavItem {
  id: NavRoute;
  sectionId: DecisionSubSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavItem {
  id: NavRoute;
  label: string;
  description: string;
  groupLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  badgeColor?: string;
  sectionId?: DecisionSubSection;
  subItems?: SubNavItem[];
}

interface NavSection {
  key: string;
  title: string;
  sectionIcon?: React.ComponentType<{ className?: string }>;
  collapsible: boolean;
  items: NavItem[];
}

interface SidebarProps {
  currentRoute: NavRoute;
  currentSection?: DecisionSubSection;
  onNavigate: (route: NavRoute, section?: DecisionSubSection) => void;
  inventoryCount?: number;
  entitiesCount?: number;
  highRiskCount?: number;
  systemName?: string;
  inputType?: 'blueprint' | 'codebase';
  isProcessing?: boolean;
  onOpenSearch?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentRoute,
  currentSection = 'overview',
  onNavigate,
  inventoryCount,
  entitiesCount,
  highRiskCount = 0,
  systemName,
  inputType = 'blueprint',
  isProcessing,
  onOpenSearch,
}) => {
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    overview: true,
    architecture: true,
    insights: true,
    change_intelligence: true,
    decision: true,
  });

  const routeToSectionMap: Record<NavRoute, string> = {
    landing: 'overview',
    analyze: 'overview',
    compare: 'overview',
    architecture: 'architecture',
    dependencies: 'architecture',
    inventory: 'architecture',
    risk: 'insights',
    impact: 'insights',
    evidence: 'insights',
    simulator: 'change_intelligence',
    decision: 'decision',
    'decision-overview': 'decision',
    'decision-architecture': 'decision',
    'decision-topology': 'decision',
    'decision-dependencies': 'decision',
    'decision-priorities': 'decision',
    'decision-risk': 'decision',
    'decision-propagation': 'decision',
    'decision-simulator': 'decision',
    'decision-remediation': 'decision',
    'decision-insights': 'decision',
    'decision-evidence': 'decision',
    'decision-rel-evidence': 'decision',
    'decision-traceability': 'decision',
    reports: 'reports',
  };

  // Automatically keep parent group expanded when active route changes
  const lastRouteRef = useRef<NavRoute>(currentRoute);
  useEffect(() => {
    if (lastRouteRef.current !== currentRoute) {
      lastRouteRef.current = currentRoute;
      const activeSection = routeToSectionMap[currentRoute];
      if (activeSection && activeSection !== 'reports') {
        setExpandedSections((prev) => {
          if (prev[activeSection]) return prev;
          return { ...prev, [activeSection]: true };
        });
      }
    }
  }, [currentRoute]);

  const toggleSection = (sectionKey: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  const navSections: NavSection[] = [
    {
      key: 'overview',
      title: 'OVERVIEW',
      collapsible: true,
      items: [
        {
          id: 'analyze',
          label: 'Analyze',
          description: 'Upload & repository analysis',
          icon: Layers,
          badge: isProcessing ? 'Processing' : undefined,
          badgeColor: 'bg-amber-100 text-amber-700 animate-pulse',
        },
        {
          id: 'compare',
          label: 'Compare',
          description: 'Compare architectures & diffs',
          icon: GitCompare,
        },
      ],
    },
    {
      key: 'architecture',
      title: 'ARCHITECTURE',
      collapsible: true,
      items: [
        {
          id: 'architecture',
          label: 'Architecture Graph',
          description: 'Interactive component canvas',
          icon: Network,
          badge: entitiesCount !== undefined ? `${entitiesCount} nodes` : undefined,
          badgeColor: 'bg-slate-100 text-slate-600',
        },
        {
          id: 'dependencies',
          label: 'Dependencies',
          description: 'Service calls & protocols',
          icon: ArrowRightLeft,
        },
        {
          id: 'inventory',
          label: 'Repository Inventory',
          description: '100% file retention audit',
          icon: FolderTree,
          badge: inventoryCount !== undefined ? `${inventoryCount}` : undefined,
          badgeColor: 'bg-violet-100 text-violet-700',
        },
      ],
    },
    {
      key: 'insights',
      title: 'INSIGHTS',
      collapsible: true,
      items: [
        {
          id: 'risk',
          label: 'Risk Analysis',
          description: 'Coupling & architectural risks',
          icon: ShieldAlert,
          badge: highRiskCount > 0 ? `${highRiskCount} High` : undefined,
          badgeColor: 'bg-rose-100 text-rose-700',
        },
        {
          id: 'impact',
          label: 'Impact Analysis',
          description: 'Blast radius & callers',
          icon: Zap,
        },
        {
          id: 'evidence',
          label: 'Evidence',
          description: 'Code provenance & citations',
          icon: FileCheck2,
        },
      ],
    },
    {
      key: 'change_intelligence',
      title: 'CHANGE INTELLIGENCE',
      collapsible: true,
      items: [
        {
          id: 'simulator',
          label: 'Change Simulator',
          description: 'Hypothetical changes & risk delta',
          icon: Sliders,
        },
      ],
    },
    {
      key: 'decision',
      title: 'DECISION CENTER',
      sectionIcon: Scale,
      collapsible: true,
      items: [
        {
          id: 'decision-overview',
          sectionId: 'overview',
          label: '1. Overview',
          description: 'Executive summary & risks',
          icon: LayoutDashboard,
        },
        {
          id: 'decision-architecture',
          label: '2. Architecture',
          description: 'Graph, topology & dependencies',
          icon: Network,
        },
        {
          id: 'decision-priorities',
          sectionId: 'priorities',
          label: '3. Risk & Decisions',
          description: 'Risk, impact & simulator',
          icon: ShieldAlert,
        },
        {
          id: 'decision-evidence',
          sectionId: 'evidence',
          label: '4. Evidence',
          description: 'Source proof & traceability',
          icon: FileCode,
        },
      ],
    },
    {
      key: 'reports',
      title: 'REPORTS',
      collapsible: false,
      items: [
        {
          id: 'reports',
          label: 'Reports',
          description: 'Architecture & risk ledger',
          icon: FileBarChart2,
        },
      ],
    },
  ];

  return (
    <aside className="w-64 bg-white border-r border-slate-200 flex flex-col h-full shrink-0 select-none z-20">
      {/* Brand Header / Home Navigation */}
      <div
        role="button"
        tabIndex={0}
        data-testid="sidebar-home-btn"
        onClick={() => onNavigate('landing')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate('landing');
          }
        }}
        className="p-4 border-b border-slate-100 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition-colors group select-none"
        title="TraceIQ Home — Back to Landing Page"
        aria-label="TraceIQ Home — Back to Landing Page"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-purple-700 flex items-center justify-center text-white shadow-xs shadow-violet-200 group-hover:scale-105 transition-transform">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-base tracking-tight text-slate-900 group-hover:text-violet-700 transition-colors">TRACEIQ</span>
            </div>
            <p className="text-[11px] font-medium text-slate-500 leading-tight">
              Architecture Intelligence
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 group-hover:text-violet-600 px-1.5 py-0.5 rounded-md bg-slate-50 group-hover:bg-violet-50 border border-slate-200/60 group-hover:border-violet-200 transition-colors">
          <Home className="w-3 h-3 text-slate-400 group-hover:text-violet-600" />
          <span>Home</span>
        </div>
      </div>

      {/* Active Workspace Pill & Global Search Trigger */}
      {(systemName || onOpenSearch) && (
        <div className="px-3 pt-3 pb-1 space-y-2">
          {systemName && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs">
              <HardDrive className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              <div className="truncate flex-1">
                <div className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider">Current System</div>
                <div className="font-medium text-slate-800 truncate" title={systemName}>
                  {systemName}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {inputType === 'codebase'
                    ? `ZIP Repo (${inventoryCount ?? 0} files)`
                    : 'Architecture Blueprint'}
                </div>
              </div>
            </div>
          )}

          {onOpenSearch && (
            <button
              type="button"
              data-testid="sidebar-global-search-btn"
              onClick={onOpenSearch}
              title="Search components, files, dependencies (Ctrl+K)"
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-xs text-slate-500 transition-colors cursor-pointer group"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 shrink-0" />
                <span className="truncate">Search...</span>
              </span>
              <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 bg-white border border-slate-200 rounded shrink-0">
                Ctrl K
              </kbd>
            </button>
          )}
        </div>
      )}

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
        {navSections.map((section) => {
          const SectionIcon = section.sectionIcon;
          const isSectionExpanded = section.collapsible ? !!expandedSections[section.key] : true;

          return (
            <div key={section.key} className="space-y-1">
              {/* Section Header with Chevron */}
              <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                <div className="flex items-center gap-1.5 min-w-0">
                  {SectionIcon && <SectionIcon className="w-3 h-3 text-slate-400 shrink-0" />}
                  <span className="truncate">{section.title}</span>
                </div>

                {section.collapsible && (
                  <button
                    type="button"
                    data-testid={`collapse-toggle-${section.key}`}
                    aria-label={`Toggle ${section.title} group`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSection(section.key);
                    }}
                    className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        isSectionExpanded ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </button>
                )}
              </div>

              {/* Collapsible Section Body */}
              {isSectionExpanded && (
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const isDecisionItem = section.key === 'decision';
                    const routeMatchesPillar =
                      (item.id === 'decision-overview' &&
                        (currentRoute === 'decision-overview' ||
                          (currentRoute === 'decision' && (currentSection === 'overview' || !currentSection)))) ||
                      (item.id === 'decision-architecture' &&
                        (currentRoute === 'decision-architecture' ||
                          currentRoute === 'decision-topology' ||
                          currentRoute === 'decision-dependencies' ||
                          (currentRoute === 'decision' && currentSection === 'topology'))) ||
                      (item.id === 'decision-priorities' &&
                        (currentRoute === 'decision-priorities' ||
                          currentRoute === 'decision-risk' ||
                          currentRoute === 'decision-propagation' ||
                          currentRoute === 'decision-simulator' ||
                          currentRoute === 'decision-remediation' ||
                          currentRoute === 'decision-insights' ||
                          (currentRoute === 'decision' &&
                            ['priorities', 'propagation', 'remediation', 'insights'].includes(currentSection || '')))) ||
                      (item.id === 'decision-evidence' &&
                        (currentRoute === 'decision-evidence' ||
                          currentRoute === 'decision-rel-evidence' ||
                          currentRoute === 'decision-traceability' ||
                          (currentRoute === 'decision' && currentSection === 'evidence')));
                    const isActive = isDecisionItem ? routeMatchesPillar : currentRoute === item.id;
                    const Icon = item.icon;

                    return (
                      <div key={item.id} className="space-y-1">
                        <button
                          data-testid={item.id === 'decision-overview' ? 'sidebar-decision-overview' : `sidebar-${item.id}`}
                          id={item.id === 'decision-overview' ? 'sidebar-decision' : undefined}
                          onClick={() => {
                            if (isDecisionItem && item.sectionId) {
                              onNavigate(item.id, item.sectionId);
                            } else {
                              onNavigate(item.id);
                            }
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer group ${
                            isActive
                              ? 'bg-violet-50 text-violet-700 font-semibold border border-violet-200/70 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 transition-colors ${
                                isActive
                                  ? 'text-violet-600'
                                  : 'text-slate-500 group-hover:text-slate-700'
                              }`}
                            />
                            <span className="text-xs truncate">{item.label}</span>
                          </div>
                          {item.badge && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0 ml-1.5 ${item.badgeColor || 'bg-slate-100 text-slate-600'}`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Status Bar + Notifications */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/70 relative" ref={notifRef}>
        {isNotifOpen && (
          <div
            data-testid="sidebar-notifications-popover"
            className="absolute bottom-12 left-3 right-3 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-50"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-900">System Activity</span>
              <span className="text-[10px] text-slate-500">Live Workspace</span>
            </div>
            <div className="pt-2 space-y-2 text-xs">
              <div className="flex items-start gap-2 p-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold text-emerald-950">Workspace Loaded</div>
                  <div className="text-[11px] text-emerald-700 truncate">{systemName || 'System'} ready</div>
                </div>
              </div>
              <div className="flex items-start gap-2 p-2 rounded-lg bg-violet-50/70 border border-violet-100">
                <Database className="w-3.5 h-3.5 text-violet-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-violet-950">100% Files Preserved</div>
                  <div className="text-[11px] text-violet-700">Full inventory catalog retained</div>
                </div>
              </div>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between px-2 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-600">TraceIQ</span>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Workspace Ready
            </span>
            <button
              type="button"
              data-testid="sidebar-notifications-btn"
              onClick={() => setIsNotifOpen((prev) => !prev)}
              title="Activity & Notifications"
              aria-label="Activity & Notifications"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer relative"
            >
              <Bell className="w-3.5 h-3.5" />
              <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-violet-600"></span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
