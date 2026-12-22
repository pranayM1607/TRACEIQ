import React, { useState, useEffect, useMemo } from 'react';
import { 
  Shield, 
  CheckCircle, 
  Activity, 
  Target, 
  Info, 
  ArrowRight, 
  ShieldAlert, 
  Zap 
} from 'lucide-react';

import { 
  PieChart, 
  Pie, 
  Cell, 
  Tooltip as RechartsTooltip, 
  Legend, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  ResponsiveContainer 
} from 'recharts';
import { getRiskAnalysis } from '../services/api';

const COLORS = {
  LOW: '#E5E1F2',
  MEDIUM: '#C9C0E5',
  HIGH: '#8C78C0',
  CRITICAL: '#40355F'
};

const getRiskLevelBadge = (level) => {
  const l = (level || '').toUpperCase();
  if (l === 'LOW') return 'text-[#40355F] bg-[#E5E1F2] border-[#C9C0E5]';
  if (l === 'MEDIUM') return 'text-[#40355F] bg-[#C9C0E5]/50 border-[#C9C0E5]';
  if (l === 'HIGH') return 'text-white bg-[#8C78C0] border-[#8C78C0]';
  if (l === 'CRITICAL') return 'text-white bg-[#40355F] border-[#40355F]';
  return 'text-[#8E87A5] bg-[#F8F8F8] border-[#E5E1F2]';
};

const getCriticalityBadge = (level) => {
  const l = (level || '').toUpperCase();
  if (l === 'CRITICAL') return 'text-white bg-[#40355F] border border-[#40355F]';
  if (l === 'HIGH') return 'text-white bg-[#8C78C0] border border-[#8C78C0]';
  if (l === 'MEDIUM') return 'text-[#40355F] bg-[#C9C0E5] border border-[#C9C0E5]';
  return 'text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5]';
};

const CustomTooltip = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const data = payload[0];
    return (
      <div className="rounded-xl border border-[#E5E1F2] p-2.5 shadow-md text-xs bg-[#FFFFFF] text-[#40355F]">
        <p className="font-bold mb-1">{data.name || data.payload?.name}</p>
        <p className="text-[#8C78C0]">Score: {data.value}</p>
      </div>
    );
  }
  return null;
};

const RiskPriorityCenter = ({ projectId, onSelectService }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedService, setSelectedService] = useState(null);

  useEffect(() => {
    if (!projectId) return;
    const fetchRiskData = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await getRiskAnalysis(projectId);
        setData(response);
      } catch (err) {
        console.error('Error fetching risk analysis:', err);
        setError('Failed to load risk analysis data.');
      } finally {
        setLoading(false);
      }
    };
    fetchRiskData();
  }, [projectId]);

  // Derived Data
  const { pieData, barData, sortedServices } = useMemo(() => {
    if (!data || !data.services) return { pieData: [], barData: [], sortedServices: [] };

    const counts = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    data.services.forEach(s => {
      const level = (s.risk_level || 'LOW').toUpperCase();
      if (counts[level] !== undefined) counts[level]++;
    });

    const pie = [
      { name: 'LOW', value: counts.LOW },
      { name: 'MEDIUM', value: counts.MEDIUM },
      { name: 'HIGH', value: counts.HIGH + counts.CRITICAL }
    ].filter(d => d.value > 0);

    const bar = data.services.map(s => ({
      name: s.service_name,
      score: s.risk_score,
      level: (s.risk_level || 'LOW').toUpperCase()
    })).sort((a, b) => b.score - a.score);

    const sorted = [...data.services].sort((a, b) => b.risk_score - a.risk_score);

    return { pieData: pie, barData: bar, sortedServices: sorted };
  }, [data]);

  useEffect(() => {
    if (data && data.services && data.services.length > 0) {
      const sorted = [...data.services].sort((a, b) => b.risk_score - a.risk_score);
      setSelectedService(sorted[0]);
    }
  }, [data]);

  const handleServiceClick = (srv) => {
    setSelectedService(srv);
    if (onSelectService) {
      onSelectService(srv);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-8 flex justify-center shadow-sm mb-8">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-[#8E87A5] animate-pulse">
            Evaluating Architecture Risk Matrix...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-[#F2EFF9] border border-[#8C78C0]/40 text-[#40355F] px-5 py-4 mb-8 flex items-start space-x-3 text-xs">
        <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-[#8C78C0]" />
        <p>{error}</p>
      </div>
    );
  }

  if (!data || !data.services || data.services.length === 0) return null;

  return (
    <div className="mb-8 space-y-6 font-sans">
      
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-3 border-b border-[#E5E1F2] gap-2">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl border bg-[#E5E1F2] text-[#40355F] border-[#C9C0E5]">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#40355F] tracking-tight">
              Risk Priority & Triage Matrix
            </h2>
            <p className="text-xs text-[#635B7D]">
              Ranked critical bottlenecks, Single Point of Failure (SPOF) risks, and mitigation priorities.
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-[#8E87A5]">
          {data.services.length} Evaluated Components
        </span>
      </div>

      {/* Visual Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        
        {/* Risk Distribution Donut */}
        <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 shadow-2xs">
          <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center text-[#40355F]">
            <Activity className="w-3.5 h-3.5 mr-2 text-[#8C78C0]" />
            Risk Distribution Profile
          </h3>
          <div className="h-[220px] flex items-center relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={75}
                  paddingAngle={6}
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[entry.name]} stroke="#FFFFFF" strokeWidth={2} />
                  ))}
                </Pie>
                <RechartsTooltip content={<CustomTooltip />} />
                <Legend verticalAlign="bottom" height={32} wrapperStyle={{ fontSize: '11px', fontWeight: 600, color: '#40355F' }} />
              </PieChart>
            </ResponsiveContainer>
            
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-6">
              <span className="text-2xl font-bold text-[#40355F]">{data.services.length}</span>
              <span className="text-[10px] font-bold uppercase text-[#8E87A5]">SERVICES</span>
            </div>
          </div>
        </div>

        {/* Risk Score by Service Bar Chart */}
        <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 shadow-2xs">
          <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center text-[#40355F]">
            <ShieldAlert className="w-3.5 h-3.5 mr-2 text-[#8C78C0]" />
            Component Risk Severity Ranking
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
                layout="vertical"
                margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E5E1F2" />
                <XAxis type="number" domain={[0, 100]} hide />
                <YAxis 
                  dataKey="name" 
                  type="category" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fill: '#40355F', fontSize: 11, fontWeight: 600 }} 
                  width={110}
                />
                <RechartsTooltip content={<CustomTooltip />} />
                <Bar 
                  dataKey="score" 
                  radius={[0, 6, 6, 0]} 
                  barSize={18}
                  onClick={(entry) => {
                    const srv = data.services.find(s => s.service_name === entry.name);
                    if (srv) handleServiceClick(srv);
                  }}
                  className="cursor-pointer"
                >
                  {barData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[entry.level]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Priority List & Actionable Remediation Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        
        {/* Priority List */}
        <div className="lg:col-span-1 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider flex items-center text-[#40355F]">
            <Target className="w-3.5 h-3.5 mr-2 text-[#8C78C0]" />
            Priority Queue
          </h3>
          
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {sortedServices.map((srv, idx) => {
              const isSelected = selectedService?.service_name === srv.service_name;
              return (
                <div 
                  key={srv.service_name}
                  onClick={() => handleServiceClick(srv)}
                  className={`rounded-2xl border p-3.5 cursor-pointer transition-all duration-200 ${
                    isSelected 
                      ? 'bg-[#F2EFF9] border-[#8C78C0] ring-1 ring-[#8C78C0]/30 shadow-xs' 
                      : 'bg-[#FFFFFF] border-[#E5E1F2] hover:border-[#C9C0E5] hover:bg-[#FAFAFC]'
                  }`}
                >
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-[#E5E1F2] text-[#40355F] border-[#C9C0E5]">
                        P{idx + 1}
                      </span>
                      <h4 className="font-bold text-xs truncate max-w-[130px] sm:max-w-[160px] text-[#40355F]">
                        {srv.service_name}
                      </h4>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getRiskLevelBadge(srv.risk_level)}`}>
                      {srv.risk_score}
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-2 text-[11px] mb-2">
                    <div className="p-1.5 rounded-lg border bg-[#F8F8F8] border-[#E5E1F2]">
                      <span className="block text-[9px] text-[#8E87A5] uppercase font-bold">CRITICALITY</span>
                      <span className="font-bold text-[#40355F]">{srv.criticality}</span>
                    </div>
                    <div className="p-1.5 rounded-lg border bg-[#F8F8F8] border-[#E5E1F2]">
                      <span className="block text-[9px] text-[#8E87A5] uppercase font-bold">SPOF</span>
                      <span className={`font-bold ${srv.is_single_point_of_failure ? 'text-[#40355F]' : 'text-[#8C78C0]'}`}>
                        {srv.is_single_point_of_failure ? 'YES' : 'NO'}
                      </span>
                    </div>
                  </div>

                  {srv.risk_factors && srv.risk_factors.length > 0 && (
                    <p className="text-[11px] line-clamp-1 text-[#635B7D]">
                      {srv.risk_factors[0]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Detailed Remediation Workbench */}
        <div className="lg:col-span-2">
          <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center text-[#40355F]">
            <CheckCircle className="w-3.5 h-3.5 mr-2 text-[#8C78C0]" />
            Actionable Remediation Blueprint
          </h3>
          
          {selectedService ? (
            <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col h-full justify-between shadow-2xs">
              
              <div>
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E5E1F2] mb-5 gap-3">
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-[#40355F]">
                      {selectedService.service_name}
                    </h3>
                    <div className="flex flex-wrap gap-2 mt-1.5">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${getRiskLevelBadge(selectedService.risk_level)}`}>
                        Risk: {selectedService.risk_level}
                      </span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${getCriticalityBadge(selectedService.criticality)}`}>
                        Criticality: {selectedService.criticality}
                      </span>
                      {selectedService.is_single_point_of_failure && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border border-[#40355F] bg-[#40355F] text-white">
                          SPOF
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-center px-4 py-2.5 rounded-xl border bg-[#F8F8F8] border-[#E5E1F2] self-start sm:self-auto">
                    <span className="block text-2xl font-bold text-[#40355F] tabular-nums">
                      {selectedService.risk_score}
                    </span>
                    <span className="block text-[9px] uppercase tracking-wider text-[#8E87A5] font-bold">
                      RISK SCORE
                    </span>
                  </div>
                </div>

                {/* Topology & Risk Factors */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                  <div className="p-3.5 rounded-xl border bg-[#F8F8F8] border-[#E5E1F2]">
                    <h4 className="text-[10px] uppercase tracking-wider mb-2.5 flex items-center font-bold text-[#8E87A5]">
                      <Info className="w-3 h-3 mr-1.5 text-[#8C78C0]" /> Topology Metrics
                    </h4>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#635B7D]">Inbound Deps:</span>
                        <span className="font-bold text-[#40355F]">{selectedService.incoming_dependencies}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#635B7D]">Outbound Deps:</span>
                        <span className="font-bold text-[#40355F]">{selectedService.outgoing_dependencies}</span>
                      </div>
                      <div className="flex justify-between pt-1.5 border-t border-[#E5E1F2]">
                        <span className="text-[#635B7D]">Downstream Blast:</span>
                        <span className="font-bold text-[#40355F]">{selectedService.affected_services} components</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border bg-[#F8F8F8] border-[#E5E1F2]">
                    <h4 className="text-[10px] uppercase tracking-wider mb-2.5 flex items-center font-bold text-[#8E87A5]">
                      <ShieldAlert className="w-3 h-3 mr-1.5 text-[#8C78C0]" /> Detected Risk Factors
                    </h4>
                    {selectedService.risk_factors && selectedService.risk_factors.length > 0 ? (
                      <ul className="space-y-1.5 text-xs text-[#635B7D]">
                        {selectedService.risk_factors.map((rf, idx) => (
                          <li key={idx} className="flex items-start">
                            <span className="text-[#8C78C0] mr-1.5">•</span>
                            <span>{rf}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs italic text-[#8E87A5]">
                        No critical structural risk factors.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Actionable Remediation Guidance */}
              <div className="border border-[#C9C0E5] bg-[#F2EFF9] p-4 rounded-xl">
                <h4 className="text-[10px] uppercase tracking-wider mb-2 flex items-center font-bold text-[#40355F]">
                  <Zap className="w-3 h-3 mr-1.5 text-[#8C78C0]" /> Engineering Remediation Plan
                </h4>
                <p className="text-xs font-semibold leading-relaxed mb-3 text-[#40355F]">
                  {selectedService.recommendation}
                </p>
                <div className="flex flex-wrap gap-2 text-[11px] text-[#635B7D]">
                  {selectedService.recommendation?.toLowerCase().includes('redundancy') && (
                    <span className="px-2.5 py-1 rounded-lg border bg-[#FFFFFF] border-[#E5E1F2] flex items-center font-semibold text-[#40355F]">
                      <ArrowRight className="w-2.5 h-2.5 mr-1 text-[#8C78C0]" /> Add Redundancy
                    </span>
                  )}
                  {selectedService.recommendation?.toLowerCase().includes('fault isolation') && (
                    <span className="px-2.5 py-1 rounded-lg border bg-[#FFFFFF] border-[#E5E1F2] flex items-center font-semibold text-[#40355F]">
                      <ArrowRight className="w-2.5 h-2.5 mr-1 text-[#8C78C0]" /> Fault Isolation Bulkheads
                    </span>
                  )}
                  {selectedService.recommendation?.toLowerCase().includes('load balancing') && (
                    <span className="px-2.5 py-1 rounded-lg border bg-[#FFFFFF] border-[#E5E1F2] flex items-center font-semibold text-[#40355F]">
                      <ArrowRight className="w-2.5 h-2.5 mr-1 text-[#8C78C0]" /> Load Balancer / Failover
                    </span>
                  )}
                </div>
              </div>

            </div>
          ) : (
            <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] h-full min-h-[300px] flex flex-col items-center justify-center p-8 text-center text-[#8E87A5]">
              <Shield className="w-10 h-10 mb-2 opacity-40 text-[#8C78C0]" />
              <p className="text-xs">Select a component from the Priority Queue to inspect remediation actions.</p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
};

export default RiskPriorityCenter;
