import React, { useMemo, useState } from 'react';
import { 
  ShieldCheck, 
  Zap, 
  ChevronRight, 
  ArrowRight, 
  FileText, 
  ChevronDown, 
  ChevronUp
} from 'lucide-react';

const ArchitectureDecisionCenter = ({ 
  projectRiskData, 
  latestSimulation, 
  onSimulateTarget, 
  onOpenReport
}) => {
  const [isEvidenceExpanded, setIsEvidenceExpanded] = useState(false);

  const topService = useMemo(() => {
    if (!projectRiskData || !projectRiskData.services || projectRiskData.services.length === 0) {
      return null;
    }
    const sorted = [...projectRiskData.services].sort((a, b) => b.risk_score - a.risk_score);
    return sorted[0];
  }, [projectRiskData]);

  if (!topService) return null;

  const extractActionsFromRec = (rec, isSpof, downstreamCount) => {
    const text = (rec || '').toLowerCase();
    const actions = [];
    
    if (text.includes('redundancy')) {
      actions.push({ 
        id: 'ADD_REDUNDANCY', 
        label: 'Add Redundancy Replicas',
        trace: isSpof ? 'Eliminates single point of failure (SPOF) condition.' : 'Reduces single dependency risk.'
      });
    }
    
    if (text.includes('failover') || text.includes('load balancing')) {
      actions.push({ 
        id: 'LOAD_BALANCING', 
        label: 'Provision Load Balancers',
        trace: 'Reduces traffic concentration on central bottleneck node.'
      });
    }
    
    if (text.includes('fault isolation')) {
      actions.push({ 
        id: 'FAULT_ISOLATION', 
        label: 'Fault Isolation Bulkheads',
        trace: `Protects ${downstreamCount} downstream services from failure propagation.`
      });
    }
    
    if (text.includes('single point') || text.includes('spof') || text.includes('bottleneck')) {
      actions.push({ 
        id: 'REDUCE_DEPENDENCY', 
        label: 'Decouple Synchronous Dependencies',
        trace: 'Decreases direct coupling paths and mitigates cascading downtime.'
      });
    }
    
    if (actions.length === 0) {
      actions.push({ 
        id: 'ADD_REDUNDANCY', 
        label: 'Review Architecture Topology',
        trace: 'General structural review recommended based on cumulative risk factors.'
      });
    }
    return actions;
  };

  const recommendedActions = extractActionsFromRec(topService.recommendation, topService.is_single_point_of_failure, topService.affected_services);
  const primaryAction = recommendedActions[0];
  const secondaryActions = recommendedActions.slice(1);

  const hasRelevantSimulation = latestSimulation && latestSimulation.service_id === topService.service_id;

  const handleSimulateFix = () => {
    if (onSimulateTarget && primaryAction) {
      onSimulateTarget({
        service_id: topService.service_id,
        actions: [primaryAction.id],
        triggerRun: true
      });
    }
  };

  return (
    <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-6 mb-8 overflow-hidden shadow-sm font-sans">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E5E1F2] mb-6 gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl border bg-[#E5E1F2] text-[#40355F] border-[#C9C0E5]">
            <ShieldCheck className="w-5 h-5 text-[#8C78C0]" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-[#40355F]">
              Architecture Decision Center
            </h2>
            <p className="text-xs text-[#635B7D]">
              Executive architecture decision surface, evidence trail, and projected outcome verification.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 text-xs font-semibold text-[#8E87A5]">
          <span>EVIDENCE</span>
          <ChevronRight className="w-3 h-3 text-[#8C78C0]" />
          <span className="text-[#8C78C0]">DIRECTIVE</span>
          <ChevronRight className="w-3 h-3 text-[#8C78C0]" />
          <span className="text-[#40355F]">OUTCOME</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* 1. Priority P1 Breakdown (Spans 4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-[#E5E1F2] bg-[#F8F8F8] p-4.5">
            <div className="flex items-center justify-between mb-3">
              <span className="bg-[#40355F] text-white text-[10px] font-bold px-2 py-0.5 rounded">
                P1 DECISION
              </span>
              <span className="text-[10px] font-bold text-[#8E87A5]">TOP PRIORITY</span>
            </div>

            <h4 className="text-base font-bold mb-2 text-[#40355F]">{topService.service_name}</h4>
            
            <div className="grid grid-cols-2 gap-2 text-xs mb-4">
              <div className="p-2 rounded-xl border bg-[#FFFFFF] border-[#E5E1F2]">
                <span className="block text-[10px] text-[#8E87A5] font-bold">RISK SCORE</span>
                <span className="font-bold text-sm text-[#40355F]">{topService.risk_score}</span>
              </div>
              <div className="p-2 rounded-xl border bg-[#FFFFFF] border-[#E5E1F2]">
                <span className="block text-[10px] text-[#8E87A5] font-bold">RISK LEVEL</span>
                <span className="font-bold text-sm text-[#40355F]">{topService.risk_level}</span>
              </div>
            </div>

            {/* Evidence Accordion */}
            <div className="border-t border-[#E5E1F2] pt-3">
              <button 
                onClick={() => setIsEvidenceExpanded(!isEvidenceExpanded)}
                className="w-full flex items-center justify-between text-xs transition-colors cursor-pointer font-bold text-[#8C78C0] hover:text-[#40355F]"
              >
                <span>Inspect Structural Evidence</span>
                {isEvidenceExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              
              {isEvidenceExpanded && (
                <div className="mt-3 rounded-xl p-3 text-xs space-y-2 border bg-[#FFFFFF] border-[#E5E1F2] text-[#635B7D]">
                  <div className="flex justify-between">
                    <span>Criticality:</span> <strong className="text-[#40355F]">{topService.criticality}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Inbound Deps:</span> <strong className="text-[#40355F]">{topService.incoming_dependencies}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Outbound Deps:</span> <strong className="text-[#40355F]">{topService.outgoing_dependencies}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Downstream Blast:</span> <strong className="text-[#40355F]">{topService.affected_services} services</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>SPOF Status:</span> <strong className={topService.is_single_point_of_failure ? 'text-[#40355F]' : 'text-[#8C78C0]'}>
                      {topService.is_single_point_of_failure ? 'YES' : 'NO'}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2. Decision Directives & Actions (Spans 4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-[#E5E1F2] bg-[#F8F8F8] p-4.5 h-full flex flex-col justify-between">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-[#40355F] block mb-1 font-bold">
                PRIMARY DIRECTIVE
              </span>
              <h4 className="text-sm font-bold flex items-center mb-2 text-[#40355F]">
                <Zap className="w-4 h-4 text-[#8C78C0] mr-2 shrink-0" />
                {primaryAction?.label}
              </h4>

              <div className="border border-[#C9C0E5] rounded-xl p-3 text-xs mb-3 leading-relaxed bg-[#FFFFFF] text-[#635B7D]">
                <strong className="text-[#40355F] block mb-1 font-bold">Reasoning:</strong>
                {primaryAction?.trace}
              </div>

              {secondaryActions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#E5E1F2]">
                  <span className="text-[10px] uppercase block font-bold text-[#8E87A5]">SECONDARY ACTIONS</span>
                  {secondaryActions.map((act, idx) => (
                    <div key={idx} className="text-xs p-2 rounded-lg border bg-[#FFFFFF] border-[#E5E1F2] text-[#635B7D]">
                      <span className="font-semibold block text-[#40355F]">{act.label}</span>
                      <span className="text-[10px] text-[#8E87A5]">{act.trace}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Expected Outcome & Report Bridge (Spans 4 cols) */}
        <div className="lg:col-span-4 space-y-4 flex flex-col justify-between">
          <div className="rounded-2xl border border-[#E5E1F2] bg-[#F8F8F8] p-4.5 h-full flex flex-col justify-between">
            <div>
              <span className="text-[10px] uppercase tracking-wider block mb-2 font-bold text-[#8C78C0]">
                EXPECTED IMPACT
              </span>

              {hasRelevantSimulation ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 rounded-xl border border-[#C9C0E5] bg-[#F2EFF9] text-xs">
                    <div className="text-center">
                      <span className="text-[10px] block text-[#8E87A5] font-bold">BASELINE</span>
                      <span className="text-base font-bold text-[#40355F]">{topService.risk_score}</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8C78C0]" />
                    <div className="text-center">
                      <span className="text-[10px] text-[#40355F] block font-bold">PROJECTED</span>
                      <span className="text-base font-bold text-[#40355F]">{latestSimulation.projected.risk_score}</span>
                    </div>
                  </div>

                  <div className="text-xs space-y-1.5 p-3 rounded-xl border bg-[#FFFFFF] border-[#E5E1F2] text-[#635B7D]">
                    <div className="flex justify-between">
                      <span>Risk Delta:</span>
                      <strong className="text-[#40355F]">-{latestSimulation.risk_reduction}%</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>SPOF Status:</span>
                      <strong className="text-[#40355F]">Resolved</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 border border-dashed border-[#C9C0E5] rounded-xl p-4 bg-[#FFFFFF]">
                  <p className="text-xs mb-3 text-[#635B7D]">No simulation run yet for this decision.</p>
                  <button 
                    onClick={handleSimulateFix}
                    className="w-full text-white text-xs font-bold py-2.5 px-3 rounded-xl transition-all btn-interaction shadow-xs cursor-pointer bg-[#8C78C0] hover:bg-[#7964AD] shadow-[#8C78C0]/20"
                  >
                    Simulate This Decision
                  </button>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#E5E1F2] mt-4">
              <button 
                onClick={onOpenReport}
                className="w-full text-xs font-bold py-2.5 px-3 rounded-xl transition-all flex items-center justify-center space-x-2 btn-interaction cursor-pointer border bg-[#FFFFFF] hover:bg-[#F2EFF9] text-[#40355F] border-[#C9C0E5]"
              >
                <FileText className="w-3.5 h-3.5 text-[#8C78C0]" />
                <span>Export Architecture Risk Report</span>
              </button>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};

export default ArchitectureDecisionCenter;
