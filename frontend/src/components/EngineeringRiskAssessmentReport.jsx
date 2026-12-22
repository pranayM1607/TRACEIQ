import React, { useState, useEffect, useMemo } from 'react';
import { 
  Activity, 
  ArrowRight, 
  X, 
  AlertCircle, 
  Target, 
  FileText, 
  Printer
} from 'lucide-react';

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

const PIE_COLORS = {
  LOW: '#E5E1F2',
  MEDIUM: '#C9C0E5',
  HIGH: '#8C78C0',
  CRITICAL: '#40355F'
};

const EngineeringRiskAssessmentReport = ({ latestSimulation, projectRiskData, isOpen, setIsOpen }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedService, setSelectedService] = useState(null);

  useEffect(() => {
    if (isOpen && projectRiskData) {
      setData(projectRiskData);
      setLoading(false);
      setError(null);
    } else if (isOpen) {
      setLoading(true);
    }
  }, [isOpen, projectRiskData]);

  useEffect(() => {
    setSelectedService(null);
  }, [projectRiskData]);

  const { sortedServices, distribution, topService } = useMemo(() => {
    if (!data || !data.services) return { sortedServices: [], distribution: [], topService: null };
    
    const sorted = [...data.services].sort((a, b) => b.risk_score - a.risk_score);
    
    const counts = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    sorted.forEach(s => {
      const level = s.risk_level || 'LOW';
      if (counts[level] !== undefined) counts[level]++;
    });
    
    const dist = [
      { name: 'LOW', value: counts.LOW },
      { name: 'MEDIUM', value: counts.MEDIUM },
      { name: 'HIGH', value: counts.HIGH + counts.CRITICAL }
    ].filter(d => d.value > 0);

    return {
      sortedServices: sorted,
      distribution: dist,
      topService: sorted[0] || null
    };
  }, [data]);

  const handlePrint = () => {
    window.print();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/40 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in font-sans">
      <div className="bg-[#FFFFFF] border border-[#E5E1F2] rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Modal Header Bar */}
        <div className="px-6 py-4 border-b border-[#E5E1F2] bg-[#F8F8F8] flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-lg bg-[#E5E1F2] text-[#8C78C0]">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#40355F]">
                Executive Risk Assessment Report
              </h2>
              <p className="text-[11px] text-[#8E87A5]">
                Architecture topology evaluation and resilience advisory summary.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="p-1.5 rounded-lg text-[#635B7D] hover:text-[#40355F] hover:bg-[#E5E1F2] transition-colors cursor-pointer"
              title="Print / Save PDF"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-[#8E87A5] hover:text-[#40355F] hover:bg-[#E5E1F2] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          
          {loading ? (
            <div className="py-16 text-center">
              <div className="w-8 h-8 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="text-xs text-[#8E87A5] animate-pulse">
                Generating Executive Architecture Report...
              </p>
            </div>
          ) : error ? (
            <div className="bg-[#F2EFF9] border border-[#8C78C0]/40 text-[#40355F] p-4 rounded-xl flex items-start space-x-2 text-xs">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#8C78C0]" />
              <p>{error}</p>
            </div>
          ) : data ? (
            <>
              {/* Executive Summary Header */}
              <div className="border border-[#E5E1F2] rounded-2xl p-5 bg-[#FAFAFC]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-[#8C78C0] tracking-wider block mb-1">
                      TOPOLOGY AUDIT SUMMARY
                    </span>
                    <h3 className="text-xl font-bold text-[#40355F]">
                      Architecture Health & Structural Exposure
                    </h3>
                    <p className="text-xs text-[#635B7D] mt-1">
                      Evaluated {data.services.length} services with {data.single_points_of_failure?.length || 0} single points of failure detected.
                    </p>
                  </div>

                  <div className="flex items-center space-x-4">
                    <div className="text-center px-4 py-2 bg-[#FFFFFF] border border-[#E5E1F2] rounded-xl">
                      <span className="text-2xl font-bold tabular-nums text-[#40355F]">
                        {data.overall_risk_score}
                      </span>
                      <span className="block text-[9px] uppercase font-bold text-[#8E87A5]">
                        OVERALL RISK
                      </span>
                    </div>

                    <div className="text-center px-4 py-2 bg-[#FFFFFF] border border-[#E5E1F2] rounded-xl">
                      <span className="text-2xl font-bold text-[#40355F]">
                        {data.overall_risk_level}
                      </span>
                      <span className="block text-[9px] uppercase font-bold text-[#8E87A5]">
                        RISK LEVEL
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Distribution & Top Bottleneck */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* Risk Breakdown Donut */}
                <div className="border border-[#E5E1F2] rounded-2xl p-5 bg-[#FFFFFF]">
                  <h4 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center text-[#40355F]">
                    <Activity className="w-3.5 h-3.5 mr-1.5 text-[#8C78C0]" />
                    Risk Severity Distribution
                  </h4>
                  <div className="h-44 relative flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={distribution}
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={65}
                          paddingAngle={5}
                          dataKey="value"
                        >
                          {distribution.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={PIE_COLORS[entry.name]} stroke="#FFFFFF" strokeWidth={2} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xl font-bold text-[#40355F]">{data.services.length}</span>
                      <span className="text-[9px] text-[#8E87A5] uppercase font-bold">SERVICES</span>
                    </div>
                  </div>
                </div>

                {/* Priority Bottleneck */}
                <div className="border border-[#E5E1F2] rounded-2xl p-5 bg-[#FFFFFF] flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center text-[#40355F]">
                      <Target className="w-3.5 h-3.5 mr-1.5 text-[#8C78C0]" />
                      Primary Systemic Bottleneck
                    </h4>
                    {topService ? (
                      <div className="p-3.5 rounded-xl border border-[#E5E1F2] bg-[#F8F8F8] space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-sm text-[#40355F]">{topService.service_name}</span>
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#E5E1F2] text-[#40355F] border border-[#C9C0E5]">
                            Score: {topService.risk_score}
                          </span>
                        </div>
                        <p className="text-xs text-[#635B7D] leading-relaxed">
                          {topService.recommendation}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-[#8E87A5]">No bottleneck detected.</p>
                    )}
                  </div>

                  {latestSimulation && (
                    <div className="mt-3 p-3 rounded-xl border border-[#C9C0E5] bg-[#F2EFF9] flex items-center justify-between text-xs">
                      <div>
                        <span className="text-[10px] text-[#40355F] uppercase font-bold block">SIMULATED IMPROVEMENT</span>
                        <span className="font-bold text-[#40355F]">-{latestSimulation.risk_reduction}% projected risk reduction</span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#8C78C0]" />
                    </div>
                  )}
                </div>

              </div>

              {/* Service Inventory Table */}
              <div className="border border-[#E5E1F2] rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E5E1F2] bg-[#F8F8F8] flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#40355F]">
                    Evaluated Service Components
                  </span>
                  <span className="text-[11px] text-[#8E87A5] font-semibold">
                    {sortedServices.length} Components Ranked by Severity
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b bg-[#FAFAFC] border-[#E5E1F2] text-[#8E87A5]">
                      <tr>
                        <th className="px-4 py-2.5 font-bold uppercase">Component</th>
                        <th className="px-4 py-2.5 font-bold uppercase">Score</th>
                        <th className="px-4 py-2.5 font-bold uppercase">Criticality</th>
                        <th className="px-4 py-2.5 font-bold uppercase">SPOF</th>
                        <th className="px-4 py-2.5 font-bold uppercase">Downstream Blast</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E1F2]">
                      {sortedServices.map(srv => (
                        <tr 
                          key={srv.service_name} 
                          onClick={() => setSelectedService(srv)}
                          className={`hover:bg-[#F2EFF9] transition-colors cursor-pointer ${
                            selectedService?.service_name === srv.service_name ? 'bg-[#F2EFF9]' : ''
                          }`}
                        >
                          <td className="px-4 py-3 font-bold text-[#40355F]">{srv.service_name}</td>
                          <td className="px-4 py-3 font-bold tabular-nums text-[#40355F]">{srv.risk_score}</td>
                          <td className="px-4 py-3 text-[#635B7D]">{srv.criticality}</td>
                          <td className="px-4 py-3">
                            <span className={`font-bold ${srv.is_single_point_of_failure ? 'text-[#40355F]' : 'text-[#8C78C0]'}`}>
                              {srv.is_single_point_of_failure ? 'YES' : 'NO'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#635B7D]">{srv.affected_services} services</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

        </div>

      </div>
    </div>
  );
};

export default EngineeringRiskAssessmentReport;
