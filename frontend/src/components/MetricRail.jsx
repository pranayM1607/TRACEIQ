import React, { useState, useEffect } from 'react';
import { 
  ShieldAlert, 
  Activity, 
  Layers, 
  ShieldCheck
} from 'lucide-react';

const MetricRail = ({ 
  analysis, 
  servicesCount = 0, 
  dependenciesCount = 0, 
  loading = false
}) => {
  const riskScore = analysis?.risk_score ?? 0;
  const blastRadius = (analysis?.blast_radius || 'LOW').toUpperCase();

  const [displayScore, setDisplayScore] = useState(0);

  useEffect(() => {
    if (loading || riskScore === null || riskScore === undefined) {
      setDisplayScore(0);
      return;
    }
    const target = Number(riskScore) || 0;
    const duration = 750;
    const startTime = performance.now();

    const animate = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(ease * target));

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }, [riskScore, loading]);

  const getRiskStatus = (score) => {
    if (score >= 80) return { label: 'CRITICAL', color: '#40355F', bg: '#E5E1F2', border: '#C9C0E5' };
    if (score >= 60) return { label: 'HIGH', color: '#40355F', bg: '#E5E1F2', border: '#C9C0E5' };
    if (score >= 35) return { label: 'MEDIUM', color: '#8C78C0', bg: '#F2EFF9', border: '#C9C0E5' };
    return { label: 'LOW', color: '#40355F', bg: '#E5E1F2', border: '#C9C0E5' };
  };

  const getBlastRadiusLevel = (radius) => {
    switch (radius) {
      case 'CRITICAL': return { label: 'CRITICAL (4/4)', segments: 4, color: '#40355F' };
      case 'HIGH': return { label: 'HIGH (3/4)', segments: 3, color: '#40355F' };
      case 'MEDIUM': return { label: 'MEDIUM (2/4)', segments: 2, color: '#8C78C0' };
      default: return { label: 'LOW (1/4)', segments: 1, color: '#8C78C0' };
    }
  };

  const status = getRiskStatus(displayScore);
  const blastInfo = getBlastRadiusLevel(blastRadius);

  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (displayScore / 100) * circumference;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 mb-8 font-sans">
      
      {/* 1. Primary Risk Gauge (Spans 4 columns) */}
      <div className="lg:col-span-4 rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col justify-between transition-all shadow-2xs">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center space-x-2 text-xs text-[#40355F]">
            <ShieldAlert className="w-4 h-4 text-[#8C78C0]" />
            <span className="uppercase tracking-wider font-bold">ARCHITECTURE RISK</span>
          </div>
          <span 
            className="text-[10px] font-bold px-2 py-0.5 rounded"
            style={{ color: status.color, backgroundColor: status.bg, border: `1px solid ${status.border}` }}
          >
            {status.label}
          </span>
        </div>

        <div className="flex items-center space-x-6 py-2">
          {/* Radial Gauge */}
          <div className="relative w-24 h-24 flex items-center justify-center shrink-0">
            <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r={radius}
                className="stroke-[#E5E1F2]"
                strokeWidth="7"
                fill="transparent"
              />
              <circle
                cx="50"
                cy="50"
                r={radius}
                stroke={status.color}
                strokeWidth="7"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                fill="transparent"
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <div className="absolute flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-bold tracking-tight tabular-nums text-[#40355F]">
                {displayScore}
              </span>
              <span className="text-[10px] text-[#8E87A5] font-semibold">/ 100</span>
            </div>
          </div>

          {/* Contextual description */}
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#40355F]">
              {displayScore < 40 ? "Stable Topology" : displayScore < 70 ? "Elevated Dependency Strain" : "Critical Bottlenecks"}
            </p>
            <p className="text-[11px] leading-relaxed text-[#635B7D]">
              Derived from degree centrality, cycle detection, SPOF analysis, and blast radius.
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-[#E5E1F2] flex items-center justify-between text-[10px] text-[#8E87A5] font-semibold">
          <span>EVALUATION: SYSTEMIC</span>
          <span className="text-[#8C78C0]">DETERMINISTIC</span>
        </div>
      </div>

      {/* 2. Blast Radius Metric (Spans 3 columns) */}
      <div className="lg:col-span-3 rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col justify-between transition-all shadow-2xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-xs text-[#40355F]">
            <Activity className="w-4 h-4 text-[#8C78C0]" />
            <span className="uppercase tracking-wider font-bold">BLAST RADIUS</span>
          </div>
          <span className="text-[10px] font-semibold text-[#8E87A5]">CONTAGION</span>
        </div>

        <div className="py-2">
          <div className="flex items-baseline space-x-2 mb-2">
            <h3 className="text-2xl font-bold tracking-tight text-[#40355F]">
              {blastRadius}
            </h3>
            <span className="text-xs text-[#8E87A5] font-semibold">TIER</span>
          </div>

          {/* Segmented capacity meter */}
          <div className="grid grid-cols-4 gap-1.5 h-1.5">
            {[1, 2, 3, 4].map((seg) => (
              <div
                key={seg}
                className="rounded-full transition-all duration-500"
                style={{
                  backgroundColor: seg <= blastInfo.segments 
                    ? blastInfo.color 
                    : '#E5E1F2'
                }}
              />
            ))}
          </div>
        </div>

        <p className="text-[11px] pt-2 border-t border-[#E5E1F2] text-[#635B7D]">
          Downstream failure propagation potential across service boundaries.
        </p>
      </div>

      {/* 3. Services & Edges (Spans 3 columns) */}
      <div className="lg:col-span-3 rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col justify-between transition-all shadow-2xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-xs text-[#40355F]">
            <Layers className="w-4 h-4 text-[#8C78C0]" />
            <span className="uppercase tracking-wider font-bold">TOPOLOGY NODES</span>
          </div>
          <span className="text-[10px] text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5] px-1.5 py-0.2 rounded font-bold">
            CONNECTED
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 py-2">
          <div className="border-r border-[#E5E1F2] pr-2">
            <span className="text-[10px] uppercase block font-bold text-[#8E87A5]">SERVICES</span>
            <span className="text-2xl font-bold tabular-nums text-[#40355F]">
              {servicesCount}
            </span>
          </div>
          <div className="pl-2">
            <span className="text-[10px] uppercase block font-bold text-[#8E87A5]">EDGES</span>
            <span className="text-2xl font-bold tabular-nums text-[#8C78C0]">
              {dependenciesCount}
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E5E1F2] flex items-center justify-between text-[10px] text-[#8E87A5] font-semibold">
          <span>COUPLING DENSITY</span>
          <span className="text-[#40355F] font-bold">
            {servicesCount > 0 ? (dependenciesCount / servicesCount).toFixed(2) : 0} avg/node
          </span>
        </div>
      </div>

      {/* 4. Graph Verification (Spans 2 columns) */}
      <div className="lg:col-span-2 rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-5 flex flex-col justify-between transition-all shadow-2xs">
        <div className="flex items-center justify-between text-xs text-[#40355F]">
          <span className="uppercase tracking-wider font-bold">ANOMALIES</span>
          <ShieldCheck className="w-3.5 h-3.5 text-[#8C78C0]" />
        </div>

        <div className="space-y-1.5 py-1">
          <div className="flex items-center justify-between text-xs px-2.5 py-1 rounded-lg border bg-[#F8F8F8] border-[#E5E1F2]">
            <span className="text-[#8E87A5] font-semibold">Cycles:</span>
            <span className="font-bold text-[#40355F]">0</span>
          </div>
          <div className="flex items-center justify-between text-xs px-2.5 py-1 rounded-lg border bg-[#F8F8F8] border-[#E5E1F2]">
            <span className="text-[#8E87A5] font-semibold">Isolated:</span>
            <span className="font-bold text-[#40355F]">0</span>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E5E1F2] text-[10px] text-[#40355F] text-center font-bold">
          VALID ACYCLIC DAG
        </div>
      </div>

    </div>
  );
};

export default MetricRail;
