import React from 'react';
import { AlertCircle, Target, X } from 'lucide-react';

const ChangeImpactAnalysis = ({ 
  services = [], 
  impactData, 
  setImpactData, 
  selectedServiceId, 
  setSelectedServiceId, 
  analysisRef,
  onAnalyze,
  loading,
  error
}) => {
  const handleClear = () => {
    setImpactData(null);
    setSelectedServiceId('');
  };

  const getRiskColor = (score) => {
    if (score < 40) return "text-[#40355F] bg-[#E5E1F2] border-[#C9C0E5]";
    if (score < 70) return "text-[#40355F] bg-[#C9C0E5]/50 border-[#C9C0E5]";
    return "text-white bg-[#40355F] border-[#40355F]";
  };

  const getBlastRadiusColor = (radius) => {
    const r = (radius || '').toUpperCase();
    if (r === "LOW") return "text-[#40355F] bg-[#E5E1F2] border-[#C9C0E5]";
    if (r === "MEDIUM") return "text-[#40355F] bg-[#C9C0E5]/50 border-[#C9C0E5]";
    if (r === "HIGH" || r === "CRITICAL") return "text-white bg-[#40355F] border-[#40355F]";
    return "text-[#8E87A5] bg-[#F8F8F8] border-[#E5E1F2]";
  };

  return (
    <div ref={analysisRef} className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-6 mb-8 overflow-hidden scroll-mt-24 shadow-sm font-sans">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E5E1F2] mb-5 gap-2">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl border bg-[#E5E1F2] text-[#40355F] border-[#C9C0E5]">
            <Target className="w-5 h-5 text-[#8C78C0]" />
          </div>
          <div>
            <h3 className="text-base font-bold tracking-tight text-[#40355F]">
              Change Impact Analysis Engine
            </h3>
            <p className="text-xs text-[#635B7D]">
              Select a microservice component to project direct and indirect downstream failure blast radius.
            </p>
          </div>
        </div>

        <span className="text-[10px] font-bold text-[#8E87A5] uppercase">
          GRAPH PROPAGATION ENGINE
        </span>
      </div>
      
      <div>
        <div className="flex flex-col sm:flex-row gap-3 mb-6 items-end">
          <div className="flex-1 w-full">
            <label className="block text-xs font-bold uppercase tracking-wider mb-2 text-[#635B7D]">
              TARGET COMPONENT TO MODIFY:
            </label>
            <select
              className="w-full text-xs rounded-xl p-3 focus:outline-none cursor-pointer border bg-[#F8F8F8] border-[#E5E1F2] text-[#40355F] focus:ring-1 focus:ring-[#8C78C0]"
              value={selectedServiceId || ''}
              onChange={(e) => setSelectedServiceId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Select a service...</option>
              {services.map(s => (
                <option key={s.id} value={s.id}>{s.name} (ID: #{s.id})</option>
              ))}
            </select>
          </div>

          <button
            onClick={onAnalyze}
            disabled={!selectedServiceId || loading}
            className="w-full sm:w-auto px-5 py-3 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center space-x-2 btn-interaction shadow-md cursor-pointer disabled:opacity-40 bg-[#8C78C0] hover:bg-[#7964AD] shadow-[#8C78C0]/20"
          >
            {loading ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <span>Execute Impact Propagation</span>
            )}
          </button>
          
          {impactData && (
            <button
              onClick={handleClear}
              className="w-full sm:w-auto px-4 py-3 text-xs font-semibold rounded-xl border transition-all flex items-center justify-center space-x-1.5 cursor-pointer bg-[#F8F8F8] hover:bg-[#F2EFF9] text-[#40355F] border-[#E5E1F2]"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {error && (
          <div className="bg-[#F2EFF9] border border-[#8C78C0]/40 text-[#40355F] p-4 rounded-xl mb-6 flex items-start space-x-2 text-xs">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#8C78C0]" />
            <p>{error}</p>
          </div>
        )}

        {impactData && (
          <div className="space-y-4 animate-fade-in">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="border border-[#E5E1F2] rounded-xl p-3.5 text-center bg-[#F8F8F8]">
                <span className="text-[10px] font-bold uppercase tracking-wider block mb-1 text-[#8C78C0]">TARGET SERVICE</span>
                <span className="text-sm font-bold truncate block text-[#40355F]">{impactData.changed_service.service_name}</span>
              </div>

              <div className="border border-[#E5E1F2] rounded-xl p-3.5 text-center bg-[#F8F8F8]">
                <span className="text-[10px] font-bold uppercase tracking-wider block mb-1 text-[#8E87A5]">TOTAL AFFECTED</span>
                <span className="text-2xl font-bold tabular-nums text-[#40355F]">{impactData.total_affected_services}</span>
              </div>

              <div className={`rounded-xl p-3.5 text-center border ${getRiskColor(impactData.risk_score)}`}>
                <span className="text-[10px] font-bold uppercase tracking-wider block mb-1">RISK SCORE</span>
                <span className="text-2xl font-bold tabular-nums">{impactData.risk_score}</span>
              </div>

              <div className={`rounded-xl p-3.5 text-center border ${getBlastRadiusColor(impactData.blast_radius)}`}>
                <span className="text-[10px] font-bold uppercase tracking-wider block mb-1">BLAST RADIUS</span>
                <span className="text-xl font-bold">{impactData.blast_radius}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Directly Affected */}
              <div className="border border-[#E5E1F2] bg-[#FFFFFF] rounded-xl p-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#E5E1F2] mb-3">
                  <h4 className="text-xs font-bold flex items-center space-x-1.5 text-[#40355F]">
                    <span className="w-2 h-2 rounded-full bg-[#40355F]"></span>
                    <span>Directly Affected ({impactData.directly_affected_services?.length || 0})</span>
                  </h4>
                </div>
                <div className="space-y-2">
                  {impactData.directly_affected_services?.map(srv => (
                    <div key={srv.service_id} className="flex justify-between items-center p-2 rounded-lg border border-[#E5E1F2] bg-[#F8F8F8] text-xs">
                      <span className="font-semibold text-[#40355F]">{srv.service_name}</span>
                      <span className="text-white bg-[#40355F] text-[10px] font-bold px-1.5 py-0.5 rounded">1-HOP DIRECT</span>
                    </div>
                  ))}
                  {(!impactData.directly_affected_services || impactData.directly_affected_services.length === 0) && (
                    <p className="text-xs italic text-[#8E87A5]">No direct dependencies affected.</p>
                  )}
                </div>
              </div>

              {/* Indirectly Affected */}
              <div className="border border-[#E5E1F2] bg-[#FFFFFF] rounded-xl p-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#E5E1F2] mb-3">
                  <h4 className="text-xs font-bold flex items-center space-x-1.5 text-[#40355F]">
                    <span className="w-2 h-2 rounded-full bg-[#8C78C0]"></span>
                    <span>Indirectly Affected ({impactData.indirectly_affected_services?.length || 0})</span>
                  </h4>
                </div>
                <div className="space-y-2">
                  {impactData.indirectly_affected_services?.map(srv => (
                    <div key={srv.service_id} className="flex justify-between items-center p-2 rounded-lg border border-[#E5E1F2] bg-[#F8F8F8] text-xs">
                      <span className="font-semibold text-[#40355F]">{srv.service_name}</span>
                      <span className="text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5] text-[10px] font-bold px-1.5 py-0.5 rounded">N-HOP CASCADE</span>
                    </div>
                  ))}
                  {(!impactData.indirectly_affected_services || impactData.indirectly_affected_services.length === 0) && (
                    <p className="text-xs italic text-[#8E87A5]">No indirect cascade paths affected.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChangeImpactAnalysis;
