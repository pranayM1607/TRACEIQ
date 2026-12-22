import React, { useEffect, useRef } from 'react';
import { ShieldCheck, ArrowRight, X, Cpu, Layers } from 'lucide-react';
import { useNavigate } from '../routerContext';

const WorkspaceAccessModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const modalRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleContinue = () => {
    // Remember session preference locally
    try {
      localStorage.setItem('traceiq_workspace_accessed', 'true');
    } catch {
      // ignore
    }
    onClose();
    navigate('/app');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div 
        ref={modalRef}
        className="w-full max-w-md bg-[#080A0D] border border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden p-6 sm:p-8 relative"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-[#737C87] hover:text-[#F5F7FA] p-1.5 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center space-x-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-[#4DA3FF]/10 border border-[#4DA3FF]/20 flex items-center justify-center text-[#4DA3FF]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-tech-mono font-bold text-xs tracking-widest text-[#4DA3FF] uppercase">
                TRACEIQ
              </span>
              <span className="text-[10px] font-tech-mono text-[#737C87] border-l border-white/[0.1] pl-2">
                LOCAL SESSION
              </span>
            </div>
            <h3 className="text-xl font-bold text-white tracking-tight">
              Workspace Access
            </h3>
          </div>
        </div>

        {/* Body Description */}
        <div className="space-y-4 mb-8">
          <p className="text-sm text-[#B8C0CA] leading-relaxed">
            Continue to the TraceIQ engineering workspace. No credentials required — access active architecture graphs, risk simulation sandboxes, and quality scorecards.
          </p>

          <div className="p-3.5 rounded-xl bg-[#0D1014] border border-white/[0.06] text-xs font-tech-mono space-y-2 text-[#737C87]">
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5 text-[#B8C0CA]">
                <Layers className="w-3.5 h-3.5 text-[#4DA3FF]" />
                <span>Environment:</span>
              </span>
              <span className="text-white font-medium">Local Engineering Workspace</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5 text-[#B8C0CA]">
                <Cpu className="w-3.5 h-3.5 text-[#69D69A]" />
                <span>Engine Mode:</span>
              </span>
              <span className="text-[#69D69A] font-medium">Deterministic Graph Engine</span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            onClick={handleContinue}
            className="flex-1 px-5 py-3 rounded-xl bg-[#4DA3FF] hover:bg-[#3d91eb] text-white text-xs font-tech-mono font-bold flex items-center justify-center space-x-2 shadow-lg shadow-[#4DA3FF]/20 btn-interaction cursor-pointer"
          >
            <span>Continue to Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          
          <button
            onClick={onClose}
            className="px-5 py-3 rounded-xl bg-[#0D1014] hover:bg-[#13171F] text-[#B8C0CA] hover:text-white border border-white/[0.08] text-xs font-tech-mono font-medium transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>

      </div>
    </div>
  );
};

export default WorkspaceAccessModal;
