import React, { useState, useEffect, useRef } from 'react';
import { 
  getProjects, 
  getServices, 
  getDependencies, 
  getLatestAnalysis, 
  runProjectAnalysis, 
  analyzeChangeImpact,
  getServiceDependencies,
  getRiskAnalysis
} from '../services/api';

import DashboardHero from '../components/DashboardHero';
import MetricRail from '../components/MetricRail';
import DependencyGraph from '../components/DependencyGraph';
import ServicesTable from '../components/ServicesTable';
import ChangeImpactAnalysis from '../components/ChangeImpactAnalysis';
import RecommendationCard from '../components/RecommendationCard';
import ServiceRiskAnalysis from '../components/ServiceRiskAnalysis';
import RiskPriorityCenter from '../components/RiskPriorityCenter';
import EngineeringRiskActionCenter from '../components/EngineeringRiskActionCenter';
import ResilienceRemediationSimulator from '../components/ResilienceRemediationSimulator';
import ArchitectureDecisionCenter from '../components/ArchitectureDecisionCenter';
import EngineeringQualityScorecard from '../components/EngineeringQualityScorecard';
import EngineeringRiskAssessmentReport from '../components/EngineeringRiskAssessmentReport';
import ManageProjectsModal from '../components/ManageProjectsModal';
import WorkspaceSidebar from '../components/WorkspaceSidebar';
import WorkspaceHeader from '../components/WorkspaceHeader';
import WorkspaceNewProject from '../components/WorkspaceNewProject';

import { AlertCircle, Layers } from 'lucide-react';

const Dashboard = () => {
  // Navigation & Sections
  const [activeSection, setActiveSection] = useState('01-architecture');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Projects & Active Architecture
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  
  // Data State
  const [services, setServices] = useState([]);
  const [dependencies, setDependencies] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [projectRiskData, setProjectRiskData] = useState(null);
  const [serviceDependenciesMap, setServiceDependenciesMap] = useState({});

  // Impact Analysis State
  const [impactData, setImpactData] = useState(null);
  const [selectedImpactServiceId, setSelectedImpactServiceId] = useState('');
  const [isImpactLoading, setIsImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState(null);

  // Decision & Simulator State
  const [latestSimulation, setLatestSimulation] = useState(null);
  const [simulatorConfig, setSimulatorConfig] = useState(null);

  // Modals & Popups
  const [isManageModalOpen, setIsManageModalOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);

  // Loading States
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState(null);

  const analysisRef = useRef(null);

  // Initial Load: Fetch Projects
  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const data = await getProjects();
        setProjects(data);
        if (data.length > 0) {
          const defaultProject = data.find(p => p.id === 1) || data[0];
          const projectId = defaultProject.id;
          setSelectedProjectId(projectId);
          
          try {
            const riskData = await getRiskAnalysis(projectId);
            setProjectRiskData(riskData);
          } catch (e) {
            console.error('Failed to load risk analysis data', e);
          }
        }
      } catch (err) {
        console.error(err);
        setError("Unable to connect to TraceIQ backend. Please verify that the server is running on http://127.0.0.1:8000.");
      } finally {
        setLoadingInitial(false);
      }
    };
    fetchProjects();
  }, []);

  // Fetch Project Data when selectedProjectId changes
  useEffect(() => {
    const fetchProjectData = async () => {
      if (!selectedProjectId) return;
      
      setLoadingData(true);
      setError(null);
      setLatestSimulation(null);
      setSimulatorConfig(null);

      try {
        const [srvsData, depsData, analysisData, riskData] = await Promise.all([
          getServices(),
          getDependencies(),
          getLatestAnalysis(selectedProjectId).catch(() => null),
          getRiskAnalysis(selectedProjectId).catch(() => null)
        ]);

        setProjectRiskData(riskData);

        const projectServices = srvsData.filter(s => s.project_id === selectedProjectId);
        setServices(projectServices);
        
        const serviceIds = new Set(projectServices.map(s => s.id));
        const projectDeps = depsData.filter(d => serviceIds.has(d.source_service_id) || serviceIds.has(d.target_service_id));
        setDependencies(projectDeps);
        
        setAnalysis(analysisData);

        const depsMap = {};
        await Promise.all(
          projectServices.map(async (srv) => {
            try {
              const details = await getServiceDependencies(selectedProjectId, srv.id);
              depsMap[srv.id] = details;
            } catch (e) {
              console.error(`Failed to fetch dependencies for service ${srv.id}`, e);
            }
          })
        );
        setServiceDependenciesMap(depsMap);

      } catch (err) {
        console.error(err);
        setError("Failed to load project topology and risk data.");
      } finally {
        setLoadingData(false);
      }
    };

    fetchProjectData();
  }, [selectedProjectId]);

  const handleImportSuccess = async (newProjectId) => {
    try {
      const data = await getProjects();
      setProjects(data);
      setSelectedProjectId(newProjectId);
      setActiveSection('01-architecture');

      setTimeout(async () => {
        setIsAnalyzing(true);
        try {
          await runProjectAnalysis(newProjectId);
          const newAnalysis = await getLatestAnalysis(newProjectId);
          setAnalysis(newAnalysis);
          const riskData = await getRiskAnalysis(newProjectId);
          setProjectRiskData(riskData);
        } catch (err) {
          console.error(err);
        } finally {
          setIsAnalyzing(false);
        }
      }, 400);
    } catch (err) {
      console.error("Failed to refresh projects after import", err);
    }
  };

  const handleProjectDeleted = async (deletedProjectId) => {
    try {
      const data = await getProjects();
      setProjects(data);
      
      if (selectedProjectId === deletedProjectId) {
        const fallbackProject = data.find(p => p.id === 1) || data[0];
        if (fallbackProject) {
          setSelectedProjectId(fallbackProject.id);
        } else {
          setSelectedProjectId(null);
        }
      }
    } catch (err) {
      console.error("Failed to refresh projects after deletion", err);
    }
  };

  const handleRunAnalysis = async () => {
    if (!selectedProjectId) return;
    setIsAnalyzing(true);
    try {
      await runProjectAnalysis(selectedProjectId);
      const newAnalysis = await getLatestAnalysis(selectedProjectId);
      setAnalysis(newAnalysis);
      const riskData = await getRiskAnalysis(selectedProjectId);
      setProjectRiskData(riskData);
    } catch (err) {
      console.error(err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeImpact = async (serviceId = selectedImpactServiceId) => {
    if (!serviceId || !selectedProjectId) return;
    setIsImpactLoading(true);
    setImpactError(null);
    setSelectedImpactServiceId(serviceId);
    try {
      const data = await analyzeChangeImpact(selectedProjectId, serviceId);
      setImpactData(data);
      if (analysisRef.current) {
        analysisRef.current.scrollIntoView({ behavior: 'smooth' });
      }
    } catch (err) {
      console.error(err);
      setImpactError("Failed to run impact analysis.");
    } finally {
      setIsImpactLoading(false);
    }
  };

  const handleSectionSelect = (sectionId) => {
    setActiveSection(sectionId);
    if (sectionId !== '00-new-project') {
      const element = document.getElementById(sectionId);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  const activeProject = projects.find(p => p.id === selectedProjectId);
  const criticalCount = projectRiskData?.critical_services?.length || 0;

  if (loadingInitial) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F8F8] text-[#40355F] font-sans">
        <div className="flex flex-col items-center space-y-4">
          <div className="w-10 h-10 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin"></div>
          <div className="text-center">
            <h2 className="font-bold text-xs tracking-wider text-[#40355F] uppercase">INITIALIZING TRACEIQ WORKSPACE</h2>
            <p className="text-xs text-[#8E87A5] mt-1">Connecting to Deterministic Graph Engine...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F8F8] text-[#40355F] flex font-sans selection:bg-[#8C78C0]/20 selection:text-[#40355F] relative">
      
      {/* Mobile Backdrop */}
      {mobileSidebarOpen && (
        <div 
          className="fixed inset-0 z-30 bg-black/40 lg:hidden backdrop-blur-xs"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* ===================================================================== */}
      {/* 1. LEFT SIDEBAR                                                       */}
      {/* ===================================================================== */}
      <WorkspaceSidebar
        activeSection={activeSection}
        onSelectSection={handleSectionSelect}
        projects={projects}
        selectedProjectId={selectedProjectId}
        onSelectProject={(id) => {
          setSelectedProjectId(id);
          setActiveSection('01-architecture');
        }}
        isOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* ===================================================================== */}
      {/* 2. MAIN CONTENT AREA                                                  */}
      {/* ===================================================================== */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        
        {/* Main Workspace Header */}
        <WorkspaceHeader
          projects={projects}
          selectedProjectId={selectedProjectId}
          onProjectChange={setSelectedProjectId}
          onOpenReport={() => setIsReportOpen(true)}
          onToggleNewProject={() => setActiveSection('00-new-project')}
          isAnalyzing={isAnalyzing}
          onRunAnalysis={handleRunAnalysis}
          onToggleMobileSidebar={() => setMobileSidebarOpen(!mobileSidebarOpen)}
        />

        {/* Manage Projects Modal */}
        <ManageProjectsModal
          isOpen={isManageModalOpen}
          onClose={() => setIsManageModalOpen(false)}
          projects={projects}
          onProjectDeleted={handleProjectDeleted}
          currentProjectId={selectedProjectId}
        />

        {/* Executive Risk Assessment Report Modal */}
        <EngineeringRiskAssessmentReport 
          projectId={selectedProjectId} 
          latestSimulation={latestSimulation}
          projectRiskData={projectRiskData}
          isOpen={isReportOpen}
          setIsOpen={setIsReportOpen}
        />

        {/* Main Content Workspace Container */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          
          {/* Error Alert */}
          {error && (
            <div className="bg-[#F2EFF9] border border-[#8C78C0]/40 text-[#40355F] px-5 py-4 rounded-xl mb-6 flex items-start space-x-3 text-xs animate-fade-in">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#8C78C0]" />
              <p>{error}</p>
            </div>
          )}

          {/* VIEW A: 00 NEW PROJECT (Architecture Import & Projects List) */}
          {activeSection === '00-new-project' ? (
            <WorkspaceNewProject 
              onImportSuccess={handleImportSuccess}
              projects={projects}
              onSelectProject={(id) => {
                setSelectedProjectId(id);
                setActiveSection('01-architecture');
              }}
              onProjectDeleted={handleProjectDeleted}
              selectedProjectId={selectedProjectId}
            />
          ) : !projects.length && !loadingInitial ? (
            /* Empty State */
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E5E1F2] p-12 text-center mt-8 shadow-sm">
              <div className="mx-auto w-14 h-14 bg-[#E5E1F2] text-[#8C78C0] rounded-2xl flex items-center justify-center mb-4">
                <Layers className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-[#40355F] mb-1">No Active Architectures Found</h3>
              <p className="text-xs text-[#635B7D] max-w-sm mx-auto mb-4">
                Upload a JSON architecture blueprint or auto-extract from a ZIP archive to initialize the topology.
              </p>
              <button
                onClick={() => setActiveSection('00-new-project')}
                className="px-5 py-2.5 bg-[#8C78C0] text-white text-xs font-bold rounded-xl shadow-md shadow-[#8C78C0]/25 btn-interaction cursor-pointer"
              >
                Add Project / Architecture
              </button>
            </div>
          ) : (
            /* VIEW B: 01 to 06 ARCHITECTURE WORKSPACE SECTIONS */
            <div className="space-y-8">

              {/* Sticky Workspace Navigation Rail */}
              <nav className="flex items-center space-x-1 sm:space-x-2 py-2 overflow-x-auto text-xs scrollbar-none border-b border-[#E5E1F2]">
                {[
                  { id: '01-architecture', label: '01 ARCHITECTURE' },
                  { id: '02-quality', label: '02 QUALITY' },
                  { id: '03-risk', label: '03 RISK & TRIAGE' },
                  { id: '04-resilience', label: '04 RESILIENCE SIMULATOR' },
                  { id: '05-decisions', label: '05 DECISION CENTER' },
                  { id: '06-inventory', label: '06 NODES & IMPACT' }
                ].map(sec => (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    onClick={() => setActiveSection(sec.id)}
                    className={`px-3 py-1.5 rounded-xl transition-all whitespace-nowrap font-bold ${
                      activeSection === sec.id 
                        ? 'bg-[#E5E1F2] text-[#40355F] border border-[#C9C0E5]' 
                        : 'text-[#635B7D] hover:text-[#40355F] hover:bg-[#F2EFF9]'
                    }`}
                  >
                    {sec.label}
                  </a>
                ))}
              </nav>

              {/* ============================================================= */}
              {/* SECTION 01: ARCHITECTURE                                      */}
              {/* ============================================================= */}
              <section id="01-architecture" className="scroll-mt-24">
                <DashboardHero 
                  project={activeProject}
                  servicesCount={services.length}
                  dependenciesCount={dependencies.length}
                  criticalCount={criticalCount}
                  isAnalyzing={isAnalyzing}
                  onRunAnalysis={handleRunAnalysis}
                />

                <MetricRail 
                  analysis={analysis}
                  servicesCount={services.length}
                  dependenciesCount={dependencies.length}
                  loading={loadingData}
                />

                <RecommendationCard 
                  recommendation={analysis?.ai_recommendation} 
                  onRunAnalysis={handleRunAnalysis}
                  isAnalyzing={isAnalyzing}
                  loading={loadingData}
                />

                <div className="mb-8">
                  <DependencyGraph 
                    services={services} 
                    dependencies={dependencies} 
                    loading={loadingData}
                    impactData={impactData}
                  />
                </div>
              </section>

              {/* ============================================================= */}
              {/* SECTION 02: QUALITY (7 DIMENSIONS SCORECARD)                  */}
              {/* ============================================================= */}
              <section id="02-quality" className="scroll-mt-24">
                <EngineeringQualityScorecard 
                  services={services}
                  dependencies={dependencies}
                  projectRiskData={projectRiskData}
                />
              </section>

              {/* ============================================================= */}
              {/* SECTION 03: RISK & TRIAGE                                     */}
              {/* ============================================================= */}
              <section id="03-risk" className="scroll-mt-24">
                <RiskPriorityCenter 
                  projectId={selectedProjectId} 
                />

                <EngineeringRiskActionCenter 
                  projectId={selectedProjectId} 
                  onAnalyzeImpact={handleAnalyzeImpact} 
                />
              </section>

              {/* ============================================================= */}
              {/* SECTION 04: RESILIENCE SIMULATOR                              */}
              {/* ============================================================= */}
              <section id="04-resilience" className="scroll-mt-24">
                <div id="resilience-simulator">
                  <ResilienceRemediationSimulator 
                    projectId={selectedProjectId} 
                    onSimulationComplete={setLatestSimulation}
                    projectRiskData={projectRiskData}
                    externalSimulatorConfig={simulatorConfig}
                  />
                </div>
              </section>

              {/* ============================================================= */}
              {/* SECTION 05: DECISION CENTER                                   */}
              {/* ============================================================= */}
              <section id="05-decisions" className="scroll-mt-24">
                <ArchitectureDecisionCenter 
                  projectRiskData={projectRiskData}
                  latestSimulation={latestSimulation}
                  onSimulateTarget={setSimulatorConfig}
                  onOpenReport={() => setIsReportOpen(true)}
                />
              </section>

              {/* ============================================================= */}
              {/* SECTION 06: NODES & IMPACT                                    */}
              {/* ============================================================= */}
              <section id="06-inventory" className="scroll-mt-24">
                <ServiceRiskAnalysis 
                  projectId={selectedProjectId} 
                />

                <ServicesTable 
                  services={services} 
                  serviceDependenciesMap={serviceDependenciesMap} 
                  loading={loadingData}
                  onServiceClick={(srv) => {
                    handleAnalyzeImpact(srv.id);
                  }}
                />

                <ChangeImpactAnalysis 
                  services={services}
                  impactData={impactData}
                  setImpactData={setImpactData}
                  selectedServiceId={selectedImpactServiceId}
                  setSelectedServiceId={setSelectedImpactServiceId}
                  analysisRef={analysisRef}
                  onAnalyze={() => handleAnalyzeImpact(selectedImpactServiceId)}
                  loading={isImpactLoading}
                  error={impactError}
                />
              </section>

            </div>
          )}

        </main>

        {/* Clean Workspace Footer */}
        <footer className="border-t border-[#E5E1F2] bg-[#FFFFFF] py-4 px-4 sm:px-8 text-xs text-[#8E87A5] flex flex-col sm:flex-row items-center justify-between gap-2 mt-auto">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-[#40355F]">TRACEIQ</span>
            <span>•</span>
            <span>Deterministic Architecture Intelligence Platform</span>
          </div>
          <div>
            <span>Local Engineering Session</span>
          </div>
        </footer>

      </div>

    </div>
  );
};

export default Dashboard;
