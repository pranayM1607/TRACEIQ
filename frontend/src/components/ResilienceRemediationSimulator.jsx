import React, { useState, useEffect } from 'react';
import { 
  Play, 
  ShieldCheck, 
  CheckSquare, 
  Square, 
  Activity, 
  AlertCircle, 
  ChevronRight
} from 'lucide-react';
import { simulateRiskRemediation } from '../services/api';

const AVAILABLE_ACTIONS = [
  { id: 'ADD_REDUNDANCY', label: 'Add Redundancy Replicas', description: 'Eliminates single points of failure with standby instances or multi-zone replicas.' },
  { id: 'FAULT_ISOLATION', label: 'Fault Isolation Bulkheads', description: 'Implements circuit breakers to prevent cascading failure propagation across tiers.' },
  { id: 'LOAD_BALANCING', label: 'Active Load Balancing', description: 'Distributes traffic evenly across redundant service topology instances.' },
  { id: 'REDUCE_DEPENDENCY', label: 'Decouple Dependencies', description: 'Converts synchronous coupling to async event streams to mitigate blocking stalls.' }
];

const ResilienceRemediationSimulator = ({ 
  projectId, 
  projectRiskData, 
  externalSimulatorConfig, 
  onSimulationComplete
}) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  
  const [selectedService, setSelectedService] = useState(null);
  const [selectedActions, setSelectedActions] = useState([]);
  
  const [simulationResult, setSimulationResult] = useState(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationError, setSimulationError] = useState(null);

  useEffect(() => {
    if (projectRiskData) {
      setData(projectRiskData);
      setLoading(false);
      setError(null);
      setSimulationResult(null);
      setSelectedActions([]);
      setSelectedService(null);
    } else if (projectId) {
      setLoading(true);
    }
  }, [projectRiskData, projectId]);

  useEffect(() => {
    if (externalSimulatorConfig && data) {
      const srv = data.services.find(s => s.service_id === externalSimulatorConfig.service_id);
      if (srv) {
        setSelectedService(srv);
        setSelectedActions(externalSimulatorConfig.actions);
      }
    }
  }, [externalSimulatorConfig, data]);

  useEffect(() => {
    if (externalSimulatorConfig && externalSimulatorConfig.triggerRun && selectedService && selectedActions.length > 0) {
      if (!isSimulating) {
        runSimulation();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSimulatorConfig?.triggerRun, selectedService, selectedActions]);

  useEffect(() => {
    if (data && data.services && data.services.length > 0 && !selectedService) {
      const highestRiskService = data.services.reduce((prev, current) => {
        return (current.risk_score > prev.risk_score) ? current : prev;
      });
      setSelectedService(highestRiskService);
    }
  }, [data, selectedService]);

  const handleActionToggle = (actionId) => {
    setSelectedActions(prev => 
      prev.includes(actionId) 
        ? prev.filter(a => a !== actionId)
        : [...prev, actionId]
    );
    setSimulationResult(null);
  };

  const handleServiceChange = (e) => {
    const srv = data.services.find(s => s.service_name === e.target.value);
    setSelectedService(srv);
    setSelectedActions([]);
    setSimulationResult(null);
  };

  const runSimulation = async () => {
    if (!selectedService || selectedActions.length === 0) return;
    
    setIsSimulating(true);
    setSimulationError(null);
    try {
      const result = await simulateRiskRemediation(projectId, {
        service_id: selectedService.service_id,
        actions: selectedActions
      });
      setSimulationResult(result);
      if (onSimulationComplete) {
        onSimulationComplete(result);
      }
    } catch (err) {
      console.error(err);
      setSimulationError('Failed to run simulation. Please check connection.');
    } finally {
      setIsSimulating(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-8 flex justify-center shadow-sm mb-8 font-sans">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-[#8E87A5] animate-pulse">
            Initializing Resilience Simulator...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-[#F2EFF9] border border-[#8C78C0]/40 text-[#40355F] px-5 py-4 mb-8 flex items-start space-x-3 text-xs font-sans">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#8C78C0]" />
        <p>{error}</p>
      </div>
    );
  }

  if (!data || !selectedService) return null;

  return (
    <div className="mb-8 space-y-6 font-sans">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-3 border-b border-[#E5E1F2] gap-2">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl border bg-[#E5E1F2] text-[#40355F] border-[#C9C0E5]">
            <ShieldCheck className="w-5 h-5 text-[#8C78C0]" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-[#40355F]">
              Resilience Remediation Simulator
            </h2>
            <p className="text-xs text-[#635B7D]">
              Simulate architectural upgrades, quantify risk delta reduction, and resolve single points of failure.
            </p>
          </div>
        </div>
        <span className="text-[10px] text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5] px-2.5 py-0.5 rounded font-bold uppercase tracking-wider">
          PRE-PROD SIMULATION
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        {/* Left Column: Configuration Workbench (Spans 5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          
          {/* Step 1: Target Component Selection */}
          <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#8C78C0]">STEP 01</span>
              <span className="text-xs font-bold text-[#40355F]">TARGET COMPONENT</span>
            </div>
            
            <select 
              className="w-full rounded-xl px-3 py-2.5 text-xs focus:outline-none cursor-pointer mb-3 border bg-[#F8F8F8] border-[#E5E1F2] text-[#40355F] focus:ring-1 focus:ring-[#8C78C0]"
              value={selectedService ? selectedService.service_name : ''}
              onChange={handleServiceChange}
            >
              {data.services.map(srv => (
                <option key={srv.service_id} value={srv.service_name}>
                  {srv.service_name} (Current Risk: {srv.risk_score})
                </option>
              ))}
            </select>

            <div className="p-3.5 rounded-xl border bg-[#F8F8F8] border-[#E5E1F2] text-xs">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[#8E87A5]">Baseline Score:</span>
                  <strong className="text-[#40355F]">{selectedService.risk_score}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8E87A5]">Risk Level:</span>
                  <strong className="text-[#40355F]">{selectedService.risk_level}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8E87A5]">Criticality:</span>
                  <strong className="text-[#8C78C0]">{selectedService.criticality}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8E87A5]">SPOF Status:</span>
                  <strong className={selectedService.is_single_point_of_failure ? 'text-[#40355F]' : 'text-[#8C78C0]'}>
                    {selectedService.is_single_point_of_failure ? 'YES' : 'NO'}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* Step 2: Toggleable Remediation Directives */}
          <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] uppercase tracking-wider font-bold text-[#8C78C0]">STEP 02</span>
              <span className="text-xs font-bold text-[#40355F]">REMEDIATION DIRECTIVES</span>
            </div>
            
            <div className="space-y-2">
              {AVAILABLE_ACTIONS.map(action => {
                const isSelected = selectedActions.includes(action.id);
                return (
                  <div 
                    key={action.id}
                    onClick={() => handleActionToggle(action.id)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start space-x-3 ${
                      isSelected 
                        ? 'border-[#8C78C0] bg-[#F2EFF9] ring-1 ring-[#8C78C0]/20' 
                        : 'border-[#E5E1F2] hover:border-[#C9C0E5] bg-[#F8F8F8]'
                    }`}
                  >
                    <div className="mt-0.5">
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-[#8C78C0]" />
                      ) : (
                        <Square className="w-4 h-4 text-[#8E87A5]" />
                      )}
                    </div>
                    <div>
                      <div className={`text-xs font-bold ${isSelected ? 'text-[#40355F]' : 'text-[#635B7D]'}`}>
                        {action.label}
                      </div>
                      <div className="text-[11px] mt-0.5 leading-snug text-[#8E87A5]">
                        {action.description}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onClick={runSimulation}
              disabled={selectedActions.length === 0 || isSimulating}
              className={`mt-4 w-full text-xs font-bold py-3 px-4 rounded-xl flex items-center justify-center space-x-2 transition-all btn-interaction ${
                selectedActions.length === 0 
                  ? 'bg-[#F8F8F8] text-[#8E87A5] border border-[#E5E1F2] cursor-not-allowed' 
                  : 'bg-[#8C78C0] hover:bg-[#7964AD] text-white shadow-md shadow-[#8C78C0]/25 cursor-pointer'
              }`}
            >
              {isSimulating ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Execute Resilience Simulation</span>
                </>
              )}
            </button>

            {simulationError && (
              <p className="text-[#40355F] text-xs font-semibold mt-2 text-center">{simulationError}</p>
            )}
          </div>

        </div>

        {/* Right Column: Comparative Before vs After Surface (Spans 7 cols) */}
        <div className="lg:col-span-7 space-y-4 flex flex-col">
          
          <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-6 flex-1 relative overflow-hidden flex flex-col justify-between shadow-2xs">
            
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-[#E5E1F2] mb-5">
                <div className="flex items-center space-x-2">
                  <Activity className="w-4 h-4 text-[#8C78C0]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#40355F]">
                    PROJECTION ENGINE OUTCOME
                  </h3>
                </div>
                <span className="text-[10px] font-bold text-[#8E87A5]">
                  DETERMINISTIC TOPOLOGY MODEL
                </span>
              </div>

              {!simulationResult ? (
                <div className="h-64 flex flex-col items-center justify-center text-center p-6 border border-dashed rounded-xl border-[#C9C0E5] bg-[#F8F8F8]">
                  <Play className="w-10 h-10 mb-2 opacity-40 text-[#8C78C0]" />
                  <p className="font-bold text-sm text-[#40355F]">Simulator Armed & Ready</p>
                  <p className="text-xs mt-1 max-w-sm text-[#635B7D]">
                    Select target remediation directives on the left and trigger the simulation to project architectural resilience improvements.
                  </p>
                </div>
              ) : (
                <div className="space-y-6 animate-fade-in">
                  
                  {/* Big Risk Reduction Banner */}
                  <div className="rounded-xl border border-[#C9C0E5] bg-[#F2EFF9] p-5 flex items-center justify-between shadow-sm">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[#40355F] block mb-1 font-bold">
                        PROJECTED RISK REDUCTION
                      </span>
                      <p className="text-xs text-[#635B7D]">Quantified structural improvement</p>
                    </div>

                    <div className="flex items-center space-x-4">
                      <div className="w-32 h-2 rounded-full overflow-hidden hidden sm:block bg-[#E5E1F2]">
                        <div 
                          className="h-full bg-[#8C78C0] transition-all duration-1000"
                          style={{ width: `${simulationResult.risk_reduction}%` }}
                        />
                      </div>
                      <span className="text-3xl font-bold text-[#40355F] tabular-nums">
                        {simulationResult.risk_reduction}%
                      </span>
                    </div>
                  </div>

                  {/* Comparative Matrix Table */}
                  <div className="rounded-xl border bg-[#F8F8F8] border-[#E5E1F2] p-4 text-xs">
                    <div className="grid grid-cols-3 gap-2 pb-2.5 border-b text-[10px] uppercase border-[#E5E1F2] text-[#8E87A5] font-bold">
                      <div>Metric Parameter</div>
                      <div>Current Baseline</div>
                      <div className="text-[#8C78C0]">Projected Topology</div>
                    </div>

                    {/* Score Row */}
                    <div className="grid grid-cols-3 gap-2 py-2.5 border-b items-center border-[#E5E1F2]">
                      <span className="text-[#635B7D]">Risk Score</span>
                      <span className="font-bold text-[#40355F]">{simulationResult.current.risk_score}</span>
                      <span className="font-bold text-[#40355F] flex items-center space-x-1.5">
                        <span>{simulationResult.projected.risk_score}</span>
                        {simulationResult.projected.risk_score < simulationResult.current.risk_score && (
                          <span className="text-[10px] bg-[#E5E1F2] text-[#40355F] px-1.5 py-0.2 rounded border border-[#C9C0E5] font-bold">
                            -{simulationResult.current.risk_score - simulationResult.projected.risk_score}
                          </span>
                        )}
                      </span>
                    </div>

                    {/* Level Row */}
                    <div className="grid grid-cols-3 gap-2 py-2.5 border-b items-center border-[#E5E1F2]">
                      <span className="text-[#635B7D]">Risk Level</span>
                      <span className="text-[#40355F]">{simulationResult.current.risk_level}</span>
                      <span className="font-bold text-[#8C78C0]">{simulationResult.projected.risk_level}</span>
                    </div>

                    {/* Criticality Row */}
                    <div className="grid grid-cols-3 gap-2 py-2.5 border-b items-center border-[#E5E1F2]">
                      <span className="text-[#635B7D]">Criticality</span>
                      <span className="text-[#40355F]">{simulationResult.current.criticality}</span>
                      <span className="font-bold text-[#8C78C0]">{simulationResult.projected.criticality}</span>
                    </div>

                    {/* SPOF Row */}
                    <div className="grid grid-cols-3 gap-2 py-2.5 items-center">
                      <span className="text-[#635B7D]">Single Point of Failure</span>
                      <span className={simulationResult.current.is_single_point_of_failure ? 'text-[#40355F]' : 'text-[#8C78C0]'}>
                        {simulationResult.current.is_single_point_of_failure ? 'YES' : 'NO'}
                      </span>
                      <span className="text-[#40355F] font-bold">
                        {simulationResult.projected.is_single_point_of_failure ? 'YES' : 'NO (RESOLVED)'}
                      </span>
                    </div>
                  </div>

                </div>
              )}
            </div>

            {/* Simulated Action Trail */}
            {simulationResult && (
              <div className="mt-4 pt-4 border-t border-[#E5E1F2] space-y-2">
                <span className="text-[10px] uppercase tracking-wider block font-bold text-[#8C78C0]">
                  RESOLVED ARCHITECTURAL IMPROVEMENTS
                </span>
                <div className="space-y-1.5">
                  {simulationResult.improvements?.map((imp, idx) => (
                    <div key={idx} className="flex items-start text-xs p-2.5 rounded-lg border bg-[#F8F8F8] border-[#E5E1F2] text-[#40355F]">
                      <ChevronRight className="w-3.5 h-3.5 text-[#8C78C0] mr-2 shrink-0 mt-0.5" />
                      <span>{imp}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>

        </div>

      </div>

    </div>
  );
};

export default ResilienceRemediationSimulator;
