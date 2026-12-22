import React from 'react';
import { Terminal, Cpu, RefreshCw } from 'lucide-react';

const RecommendationCard = ({ recommendation, onRunAnalysis, isAnalyzing, loading }) => {
  return (
    <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] hover:border-[#C9C0E5] p-5 mb-8 transition-all shadow-2xs font-sans">
      
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#E5E1F2] mb-4 gap-3">
        <div className="flex items-center space-x-2.5">
          <div className="p-1.5 rounded-xl border bg-[#E5E1F2] text-[#8C78C0] border-[#C9C0E5]">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center space-x-2 text-[#40355F]">
              <span>SYSTEMIC RESILIENCE ADVISORY</span>
              <span className="w-2 h-2 rounded-full bg-[#8C78C0]"></span>
            </h3>
            <span className="text-[11px] text-[#8E87A5]">
              Automated architectural recommendation based on risk topology
            </span>
          </div>
        </div>

        <button
          onClick={onRunAnalysis}
          disabled={isAnalyzing}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all btn-interaction disabled:opacity-50 cursor-pointer self-start sm:self-auto bg-[#F8F8F8] hover:bg-[#F2EFF9] text-[#40355F] hover:text-[#8C78C0] border-[#E5E1F2]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin text-[#8C78C0]' : ''}`} />
          <span>{isAnalyzing ? 'Evaluating...' : 'Run Diagnostics'}</span>
        </button>
      </div>

      <div className="rounded-xl p-4 border border-[#E5E1F2] bg-[#F8F8F8] relative">
        {loading ? (
          <div className="space-y-2.5 py-1">
            <div className="h-3.5 rounded w-5/6 animate-pulse bg-[#E5E1F2]"></div>
            <div className="h-3.5 rounded w-2/3 animate-pulse bg-[#E5E1F2]"></div>
          </div>
        ) : recommendation ? (
          <div className="flex items-start space-x-3">
            <div className="p-1 rounded mt-0.5 shrink-0 bg-[#E5E1F2] text-[#8C78C0]">
              <Terminal className="w-3.5 h-3.5" />
            </div>
            <p className="text-xs sm:text-sm font-semibold leading-relaxed text-[#40355F]">
              {recommendation}
            </p>
          </div>
        ) : (
          <p className="text-xs italic text-[#8E87A5]">
            No active recommendation generated. Click "Run Diagnostics" to execute topology evaluation.
          </p>
        )}
      </div>

    </div>
  );
};

export default RecommendationCard;
