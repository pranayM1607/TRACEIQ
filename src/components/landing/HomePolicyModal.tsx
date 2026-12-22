import React from 'react';
import { X, ShieldCheck, FileText } from 'lucide-react';

interface HomePolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  type?: 'privacy' | 'terms';
  isDark?: boolean;
}

export const HomePolicyModal: React.FC<HomePolicyModalProps> = ({
  isOpen,
  onClose,
  type = 'privacy',
  isDark = false,
}) => {
  if (!isOpen) return null;

  const isPrivacy = type === 'privacy';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in font-sans">
      <div
        className={`w-full max-w-xl rounded-3xl border shadow-2xl p-6 sm:p-8 overflow-hidden relative max-h-[85vh] flex flex-col ${
          isDark ? 'bg-[#141022] border-[#40355F] text-[#F5F3FF]' : 'bg-[#FFFFFF] border-[#E5E1F2] text-[#40355F]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E1F2]/50 mb-4">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-xl bg-[#E5E1F2] text-[#8C78C0]">
              {isPrivacy ? <ShieldCheck className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="font-bold text-base">
                {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
              </h3>
              <p className="text-xs text-[#8E87A5]">
                {isPrivacy
                  ? 'TraceIQ data protection and architectural confidentiality.'
                  : 'Guidelines and rules for utilizing TraceIQ.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-xl text-[#8E87A5] hover:text-[#40355F] hover:bg-[#E5E1F2] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto flex-1 text-xs sm:text-sm space-y-4 pr-1 text-[#635B7D] dark:text-[#C9C0E5] leading-relaxed">
          {isPrivacy ? (
            <>
              <p>
                <strong>1. Data Confidentiality:</strong> TraceIQ processes architectural metadata, service dependency definitions, and component schemas strictly within your local session sandbox. We do not transmit or sell source code topology.
              </p>
              <p>
                <strong>2. Graph Diagnostics:</strong> Structural algorithms (degree centrality, acyclic verification, cycle detection, and blast radius propagation) are computed deterministically.
              </p>
              <p>
                <strong>3. Storage & Persistence:</strong> Project architecture models, snapshots, and simulated scenarios are managed locally within your active workspace session.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>1. Permitted Use:</strong> TraceIQ is designed for software architects, engineering managers, and development teams evaluating architecture resilience, failure contagion, and service modularity.
              </p>
              <p>
                <strong>2. Deterministic Advice:</strong> Remediation directives and risk reduction projections represent mathematical topology simulations based on provided service dependency meshes.
              </p>
              <p>
                <strong>3. Service Continuity:</strong> TraceIQ provides local architectural evaluation tools without runtime dependency interception.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default HomePolicyModal;
