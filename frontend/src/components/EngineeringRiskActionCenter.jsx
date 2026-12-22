import React, { useState, useEffect, useMemo } from 'react';
import { 
  Activity, 
  AlertCircle, 
  ShieldAlert, 
  Play 
} from 'lucide-react';

import { 
  ScatterChart, 
  Scatter, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  ResponsiveContainer, 
  ReferenceLine, 
  Cell 
} from 'recharts';
import { getRiskAnalysis } from '../services/api';

const CustomScatterTooltip = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const item = payload[0].payload;
    return (
      <div className="rounded-xl border border-[#E5E1F2] p-2.5 shadow-md text-xs bg-[#FFFFFF] text-[#40355F] font-sans">
        <p className="font-bold mb-1">{item.name}</p>
        <p className="text-[#40355F] font-semibold">Risk Score: {item.y}/100</p>
        <p className="text-[#8C78C0]">Dependencies: {item.x}</p>
        <p className="text-[#635B7D]">Blast: {item.affected} services</p>
      </div>
    );
  }
  return null;
};

const EngineeringRiskActionCenter = ({ projectId, onAnalyzeImpact }) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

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
        setError('Failed to load engineering risk data.');
      } finally {
        setLoading(false);
      }
    };
    fetchRiskData();
  }, [projectId]);

  const { topService, matrixData } = useMemo(() => {
    if (!data || !data.services || data.services.length === 0) {
      return { topService: null, matrixData: [] };
    }

    const sorted = [...data.services].sort((a, b) => b.risk_score - a.risk_score);
    const top = sorted[0];

    const matrix = data.services.map(s => ({
      name: s.service_name,
      x: (s.incoming_dependencies || 0) + (s.outgoing_dependencies || 0),
      y: s.risk_score,
      affected: s.affected_services || 0,
      isSpof: s.is_single_point_of_failure,
      service_id: s.service_id,
      level: (s.risk_level || 'LOW').toUpperCase()
    }));

    return { topService: top, matrixData: matrix };
  }, [data]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-8 flex justify-center shadow-sm mb-8 font-sans">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-[#8E87A5] animate-pulse">
            Loading Action Center...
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

  if (!data || !topService) return null;

  return (
    <div className="mb-8 space-y-6 font-sans">
      
      {/* 2-Column Grid: Risk Matrix & Failure Contagion */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Risk Matrix (Scatter Plot) */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-6 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-[#E5E1F2] mb-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider flex items-center text-[#40355F]">
                <Activity className="w-3.5 h-3.5 mr-2 text-[#8C78C0]" />
                Risk Matrix: Complexity vs Severity
              </h3>
              <p className="text-[11px] text-[#635B7D] mt-0.5">
                X: Coupling Density • Y: Calculated Risk Score
              </p>
            </div>
            <span className="text-[10px] font-bold text-[#8E87A5] uppercase">
              QUADRANT MATRIX
            </span>
          </div>

          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E1F2" />
                <XAxis 
                  type="number" 
                  dataKey="x" 
                  name="Dependencies" 
                  unit=" deps"
                  stroke="#8E87A5"
                  fontSize={11}
                  fontWeight={600}
                />
                <YAxis 
                  type="number" 
                  dataKey="y" 
                  name="Risk Score" 
                  domain={[0, 100]}
                  stroke="#8E87A5"
                  fontSize={11}
                  fontWeight={600}
                />
                <RechartsTooltip content={<CustomScatterTooltip />} />
                <ReferenceLine y={60} stroke="#40355F" strokeDasharray="3 3" />
                <ReferenceLine x={4} stroke="#C9C0E5" strokeDasharray="3 3" />
                <Scatter name="Services" data={matrixData}>
                  {matrixData.map((entry, index) => {
                    const color = entry.y >= 60 ? '#40355F' : entry.y >= 35 ? '#8C78C0' : '#C9C0E5';
                    return <Cell key={`cell-${index}`} fill={color} />;
                  })}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Failure Contagion & Action Center */}
        <div className="lg:col-span-5 rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-6 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E1F2] mb-4">
              <div className="flex items-center space-x-2">
                <ShieldAlert className="w-4 h-4 text-[#40355F]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#40355F]">
                  Failure Contagion Radar
                </h3>
              </div>
              <span className="text-[10px] font-bold text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5] px-2 py-0.5 rounded">
                P1 TARGET
              </span>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl border border-[#E5E1F2] bg-[#F8F8F8]">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="text-sm font-bold truncate text-[#40355F]">
                      {topService.service_name}
                    </h4>
                    <p className="text-[11px] text-[#8E87A5]">
                      Highest Risk Score Component
                    </p>
                  </div>
                  <span className="text-lg font-bold text-[#40355F]">
                    {topService.risk_score}/100
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-[#E5E1F2] bg-[#F8F8F8]">
                  <span className="text-[10px] block uppercase font-bold text-[#8E87A5]">
                    DOWNSTREAM BLAST
                  </span>
                  <span className="text-xl font-bold text-[#40355F]">
                    {topService.affected_services}
                  </span>
                  <span className="text-[10px] block text-[#635B7D]">
                    services at risk
                  </span>
                </div>

                <div className="p-3 rounded-xl border border-[#E5E1F2] bg-[#F8F8F8]">
                  <span className="text-[10px] block uppercase font-bold text-[#8E87A5]">
                    SPOF CONDITION
                  </span>
                  <span className={`text-xl font-bold ${topService.is_single_point_of_failure ? 'text-[#40355F]' : 'text-[#8C78C0]'}`}>
                    {topService.is_single_point_of_failure ? 'YES' : 'NO'}
                  </span>
                  <span className="text-[10px] block text-[#635B7D]">
                    {topService.is_single_point_of_failure ? 'Zero redundancy' : 'Redundant'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-[#E5E1F2]">
            <button
              onClick={() => onAnalyzeImpact && onAnalyzeImpact(topService.service_id)}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all shadow-xs btn-interaction cursor-pointer bg-[#8C78C0] hover:bg-[#7964AD] text-white shadow-[#8C78C0]/20"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Simulate Downstream Blast Radius</span>
            </button>
          </div>
        </div>

      </div>

    </div>
  );
};

export default EngineeringRiskActionCenter;
