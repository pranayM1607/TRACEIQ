import React from 'react';
import { 
  RotateCw, 
  Clock, 
  Server, 
  GitFork, 
  ShieldAlert
} from 'lucide-react';

const DashboardHero = ({ 
  project, 
  servicesCount = 0, 
  dependenciesCount = 0, 
  criticalCount = 0,
  isAnalyzing, 
  onRunAnalysis
}) => {
  return (
    <div className="relative pt-4 pb-6 border-b border-[#E5E1F2] text-[#40355F] mb-8 font-sans">
      
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        
        {/* Left Column: Editorial Headline & Context */}
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E5E1F2] border border-[#C9C0E5] text-[#40355F]">
            <span className="w-2 h-2 rounded-full bg-[#8C78C0]"></span>
            <span>ARCHITECTURE INTELLIGENCE SYSTEM</span>
          </div>

          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-[#40355F]">
            See the risk inside your architecture.<br />
            <span className="text-[#8C78C0]">
              Before it becomes a problem.
            </span>
          </h1>

          <p className="text-xs sm:text-sm leading-relaxed max-w-xl text-[#635B7D]">
            Trace direct and indirect dependencies, pinpoint Single Points of Failure, quantify blast radius, and simulate resilience upgrades before deployment.
          </p>
        </div>

        {/* Right Column: Active Architecture Meta Strip */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          
          <div className="px-4 py-3 rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] flex items-center justify-between sm:justify-start space-x-4 shadow-2xs">
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[10px] uppercase tracking-wider font-bold text-[#8E87A5]">
                  PROJECT
                </span>
                {project?.id === 1 && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#E5E1F2] text-[#40355F] font-bold border border-[#C9C0E5]">
                    DEMO
                  </span>
                )}
              </div>
              <div className="font-bold text-xs truncate max-w-[140px] text-[#40355F]">
                {project ? project.name : "Core Platform"}
              </div>
            </div>

            <div className="h-6 w-px bg-[#E5E1F2]"></div>

            <div className="flex items-center space-x-3 text-xs">
              <div className="flex items-center space-x-1" title={`${servicesCount} Microservices`}>
                <Server className="w-3.5 h-3.5 text-[#8C78C0]" />
                <span className="font-bold text-[#40355F]">{servicesCount}</span>
              </div>
              <div className="flex items-center space-x-1" title={`${dependenciesCount} Dependencies`}>
                <GitFork className="w-3.5 h-3.5 text-[#8C78C0]" />
                <span className="font-bold text-[#40355F]">{dependenciesCount}</span>
              </div>
              {criticalCount > 0 && (
                <div className="flex items-center space-x-1" title={`${criticalCount} Critical Services`}>
                  <ShieldAlert className="w-3.5 h-3.5 text-[#40355F]" />
                  <span className="font-bold text-[#40355F]">{criticalCount}</span>
                </div>
              )}
            </div>
          </div>

          <button
            onClick={onRunAnalysis}
            disabled={isAnalyzing}
            className="flex items-center justify-center space-x-2 px-5 py-3 rounded-2xl text-xs font-bold transition-all shadow-md btn-interaction cursor-pointer disabled:opacity-50 bg-[#8C78C0] hover:bg-[#7964AD] text-white shadow-[#8C78C0]/25 shrink-0"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
            <span>{isAnalyzing ? "Running Diagnostics..." : "Analyze Architecture"}</span>
          </button>

        </div>

      </div>

      {/* Sub-meta strip */}
      <div className="mt-4 pt-3 border-t border-[#E5E1F2] flex items-center justify-between text-[11px] text-[#8E87A5]">
        <div className="flex items-center space-x-2">
          <Clock className="w-3.5 h-3.5" />
          <span>Active Architecture: {project?.name || 'Local Blueprint'}</span>
        </div>
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-[#8C78C0]"></span>
          <span className="text-[#40355F] font-semibold">Deterministic Graph Model</span>
        </div>
      </div>

    </div>
  );
};

export default DashboardHero;
