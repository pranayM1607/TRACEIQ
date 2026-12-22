import React, { useState, useEffect } from 'react';
import { ShieldAlert, Activity, Target, AlertCircle } from 'lucide-react';
import { getRiskAnalysis } from '../services/api';

const getRiskLevelBadge = (level) => {
  const l = (level || '').toUpperCase();
  if (l === 'LOW') return 'text-[#40355F] bg-[#E5E1F2] border-[#C9C0E5]';
  if (l === 'MEDIUM') return 'text-[#40355F] bg-[#C9C0E5]/50 border-[#C9C0E5]';
  if (l === 'HIGH') return 'text-white bg-[#8C78C0] border-[#8C78C0]';
  if (l === 'CRITICAL') return 'text-white bg-[#40355F] border-[#40355F]';
  return 'text-[#8E87A5] bg-[#F8F8F8] border-[#E5E1F2]';
};

const ServiceRiskAnalysis = ({ projectId }) => {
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
        setError('Failed to load risk analysis data.');
      } finally {
        setLoading(false);
      }
    };

    fetchRiskData();
  }, [projectId]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-8 flex justify-center shadow-sm mb-8 font-sans">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-[#8E87A5] animate-pulse">
            Loading Criticality Analysis...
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

  if (!data) return null;

  return (
    <div className="mb-8 space-y-6 font-sans">
      
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-3 border-b border-[#E5E1F2] gap-2">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl border bg-[#E5E1F2] text-[#40355F] border-[#C9C0E5]">
            <ShieldAlert className="w-5 h-5 text-[#8C78C0]" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-[#40355F]">
              Service Criticality & Structural Exposure
            </h2>
            <p className="text-xs text-[#635B7D]">
              Detailed breakdown of service risk profiles, degree connectivity, and Single Point of Failure (SPOF) risks.
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-[#8E87A5]">
          STATIC & GRAPH DEGREE METRICS
        </span>
      </div>

      {/* 3 Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Overall Risk Card */}
        <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center space-x-2 text-xs mb-2 text-[#40355F]">
            <Activity className="w-4 h-4 text-[#8C78C0]" />
            <h3 className="uppercase tracking-wider font-bold">OVERALL RISK SCORE</h3>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <div>
              <p className="text-3xl font-bold text-[#40355F] tabular-nums">
                {data.overall_risk_score ?? 'N/A'}
              </p>
              <p className="text-[10px] uppercase font-bold text-[#8E87A5]">COMPOSITE TOPOLOGY INDEX</p>
            </div>
            {data.overall_risk_level && (
              <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold border ${getRiskLevelBadge(data.overall_risk_level)}`}>
                {data.overall_risk_level}
              </span>
            )}
          </div>
        </div>

        {/* Critical Services Card */}
        <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center space-x-2 text-xs mb-2 text-[#40355F]">
            <Target className="w-4 h-4 text-[#8C78C0]" />
            <h3 className="uppercase tracking-wider font-bold">CRITICAL SERVICES</h3>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {data.critical_services?.length > 0 ? (
              data.critical_services.map((srv, idx) => (
                <span key={idx} className="px-2 py-0.5 bg-[#E5E1F2] text-[#40355F] border border-[#C9C0E5] rounded text-[10px] font-bold">
                  {srv}
                </span>
              ))
            ) : (
              <span className="text-xs text-[#8E87A5]">None Detected</span>
            )}
          </div>
        </div>

        {/* SPOF Card */}
        <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col justify-between shadow-2xs">
          <div className="flex items-center space-x-2 text-xs mb-2 text-[#40355F]">
            <ShieldAlert className="w-4 h-4 text-[#8C78C0]" />
            <h3 className="uppercase tracking-wider font-bold">SINGLE POINTS OF FAILURE</h3>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {data.single_points_of_failure?.length > 0 ? (
              data.single_points_of_failure.map((srv, idx) => (
                <span key={idx} className="px-2 py-0.5 bg-[#40355F] text-white rounded text-[10px] font-bold">
                  {srv}
                </span>
              ))
            ) : (
              <span className="text-[#40355F] text-xs font-bold bg-[#E5E1F2] px-2 py-0.5 rounded border border-[#C9C0E5]">
                0 SPOFs Detected
              </span>
            )}
          </div>
        </div>
      </div>

    </div>
  );
};

export default ServiceRiskAnalysis;
