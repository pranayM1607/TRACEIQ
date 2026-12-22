import React, { useState } from 'react';
import { X, ChevronDown, HelpCircle } from 'lucide-react';

const FAQS = [
  {
    q: 'How does TraceIQ reconstruct software architecture?',
    a: 'TraceIQ analyzes software repositories directly, extracts architectural entities (services, modules, APIs, databases) from source and configuration evidence, constructs an evidence-backed dependency graph, and evaluates structural risks like cycles and single points of failure.',
  },
  {
    q: 'Does TraceIQ execute or send my codebase to external servers?',
    a: 'No. All architectural extraction, dependency mapping, and deterministic risk algorithms run locally inside your workspace with full data isolation.',
  },
  {
    q: 'What formats can I analyze with TraceIQ?',
    a: 'TraceIQ natively supports source code repositories (ZIP archives containing Java Maven, Python, or TypeScript/Node.js codebases) as well as structured architecture blueprints.',
  },
  {
    q: 'How does the Change Simulator work?',
    a: 'The Change Simulator lets you model proposed architectural changes—such as adding services, updating dependencies, or decoupling modules—in an isolated simulation to evaluate the impact and risk delta before making changes in code.',
  },
];

interface HomeFAQModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
}

export const HomeFAQModal: React.FC<HomeFAQModalProps> = ({ isOpen, onClose, isDark = false }) => {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(0);

  if (!isOpen) return null;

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
              <HelpCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base">Frequently Asked Questions</h3>
              <p className="text-xs text-[#8E87A5]">Everything you need to know about TraceIQ architecture intelligence.</p>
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

        {/* FAQ Accordion */}
        <div className="overflow-y-auto flex-1 space-y-3 pr-1">
          {FAQS.map((faq, idx) => {
            const isExpanded = expandedIdx === idx;
            return (
              <div
                key={idx}
                className={`rounded-2xl border transition-all overflow-hidden ${
                  isExpanded
                    ? isDark
                      ? 'border-[#8C78C0] bg-[#1C1630]'
                      : 'border-[#8C78C0] bg-[#F2EFF9]'
                    : isDark
                    ? 'border-white/[0.08] bg-[#0E0B1A]'
                    : 'border-[#E5E1F2] bg-[#F8F8F8]'
                }`}
              >
                <button
                  onClick={() => setExpandedIdx(isExpanded ? null : idx)}
                  className="w-full px-4 py-3.5 text-left flex items-center justify-between text-xs sm:text-sm font-bold cursor-pointer"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#8C78C0] transition-transform duration-200 shrink-0 ml-2 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isExpanded && (
                  <div className="px-4 pb-4 text-xs leading-relaxed text-[#635B7D] dark:text-[#C9C0E5]">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default HomeFAQModal;
