import React, { useState } from 'react';
import { Shield, FileText, ChevronRight, Lock } from 'lucide-react';
import { HomePolicyModal } from './HomePolicyModal';

interface HomePrivacyTermsProps {
  isDark?: boolean;
}

export const HomePrivacyTerms: React.FC<HomePrivacyTermsProps> = ({ isDark = false }) => {
  const [modalType, setModalType] = useState<'privacy' | 'terms' | null>(null);

  return (
    <section id="privacy" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto font-sans scroll-mt-20">
      {/* Policy Modal Viewer */}
      <HomePolicyModal
        isOpen={!!modalType}
        onClose={() => setModalType(null)}
        type={modalType || 'privacy'}
        isDark={isDark}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        {/* Left Column: Heading & 2 Actionable Cards (Spans 6 cols) */}
        <div className="lg:col-span-6 space-y-6 text-left">
          <div>
            <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-[#E5E1F2] dark:bg-[#1D1633] text-[#40355F] dark:text-[#E5E1F2] text-xs font-bold uppercase tracking-wider mb-3 border border-[#C9C0E5] dark:border-[#8C78C0]/30 shadow-2xs">
              <span>COMPLIANCE & GOVERNANCE</span>
            </div>

            {/* Section heading: 32-40px */}
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#40355F] dark:text-white tracking-tight uppercase">
              PRIVACY & TERMS
            </h2>

            {/* Body copy: 17-19px with strong dark contrast */}
            <p className="text-base sm:text-lg text-[#40355F]/85 dark:text-[#C9C0E5] mt-4 leading-relaxed font-normal">
              TraceIQ processes source repositories and architecture configurations in local, isolated environments.
              Your code, models, and blueprints remain <strong>strictly under your control.</strong>
            </p>
          </div>

          <div className="space-y-4 pt-2">
            {/* 1. Privacy Policy Card */}
            <div
              onClick={() => setModalType('privacy')}
              className={`p-5 rounded-2xl border transition-all duration-300 cursor-pointer flex items-center justify-between group shadow-sm ${
                isDark
                  ? 'bg-[#141022] border-white/[0.08] hover:border-[#8C78C0] hover:bg-[#1A142E]'
                  : 'bg-[#FFFFFF] border-[#E5E1F2] hover:border-[#8C78C0] hover:bg-[#FAFAFC]'
              }`}
            >
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 rounded-2xl bg-[#E5E1F2] dark:bg-[#20183A] text-[#8C78C0] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Lock className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-[#40355F] dark:text-white group-hover:text-[#8C78C0] transition-colors">
                    Privacy Policy
                  </h3>
                  <p className="text-sm text-[#635B7D] dark:text-[#8E87A5] mt-0.5">
                    How we collect, use, and protect your information.
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#8E87A5] group-hover:text-[#8C78C0] group-hover:translate-x-1 transition-all" />
            </div>

            {/* 2. Terms of Service Card */}
            <div
              onClick={() => setModalType('terms')}
              className={`p-5 rounded-2xl border transition-all duration-300 cursor-pointer flex items-center justify-between group shadow-sm ${
                isDark
                  ? 'bg-[#141022] border-white/[0.08] hover:border-[#8C78C0] hover:bg-[#1A142E]'
                  : 'bg-[#FFFFFF] border-[#E5E1F2] hover:border-[#8C78C0] hover:bg-[#FAFAFC]'
              }`}
            >
              <div className="flex items-center space-x-4">
                <div className="w-12 h-12 rounded-2xl bg-[#E5E1F2] dark:bg-[#20183A] text-[#8C78C0] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-[#40355F] dark:text-white group-hover:text-[#8C78C0] transition-colors">
                    Terms of Service
                  </h3>
                  <p className="text-sm text-[#635B7D] dark:text-[#8E87A5] mt-0.5">
                    The rules and guidelines for using TraceIQ.
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#8E87A5] group-hover:text-[#8C78C0] group-hover:translate-x-1 transition-all" />
            </div>
          </div>
        </div>

        {/* Right Column: Premium TraceIQ Architectural Security Shield & Orbital Mesh (Spans 6 cols) */}
        <div className="lg:col-span-6 flex items-center justify-center relative">
          <div className="relative w-72 h-72 sm:w-96 sm:h-96 flex items-center justify-center">
            {/* Background Soft Purple Ambient Illumination */}
            <div className="absolute inset-0 rounded-full bg-[#8C78C0]/15 blur-3xl animate-pulse"></div>

            {/* SVG Thin Orbital Paths & Connected Topology Edges */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 380 380">
              {/* Outer Orbit 1 */}
              <ellipse
                cx="190"
                cy="190"
                rx="170"
                ry="75"
                fill="none"
                stroke={isDark ? '#8C78C0' : '#C9C0E5'}
                strokeWidth="1.2"
                strokeDasharray="4 4"
                transform="rotate(-28 190 190)"
                opacity="0.7"
              />

              {/* Outer Orbit 2 */}
              <ellipse
                cx="190"
                cy="190"
                rx="160"
                ry="70"
                fill="none"
                stroke={isDark ? '#C9C0E5' : '#8C78C0'}
                strokeWidth="1.2"
                strokeDasharray="4 4"
                transform="rotate(32 190 190)"
                opacity="0.5"
              />

              {/* Connecting Topology Lines between Shield and Nodes */}
              <line
                x1="190"
                y1="190"
                x2="60"
                y2="120"
                stroke="#8C78C0"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.4"
              />
              <line
                x1="190"
                y1="190"
                x2="320"
                y2="240"
                stroke="#8C78C0"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.4"
              />
              <line
                x1="190"
                y1="190"
                x2="270"
                y2="90"
                stroke="#C9C0E5"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.4"
              />
              <line
                x1="190"
                y1="190"
                x2="110"
                y2="280"
                stroke="#C9C0E5"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.4"
              />

              {/* Floating Architectural Nodes */}
              <circle cx="60" cy="120" r="4.5" fill="#8C78C0" />
              <circle cx="320" cy="240" r="4.5" fill="#C9C0E5" />
              <circle cx="270" cy="90" r="3.5" fill="#8C78C0" />
              <circle cx="110" cy="280" r="3.5" fill="#40355F" />
              <circle cx="190" cy="30" r="3" fill="#8C78C0" />
              <circle cx="190" cy="350" r="3" fill="#C9C0E5" />
            </svg>

            {/* Central 3D Architectural Security Shield */}
            <div className="relative z-10 w-48 h-56 sm:w-56 sm:h-64 rounded-[36px] bg-gradient-to-b from-[#E5E1F2] via-[#C9C0E5] to-[#8C78C0] p-1.5 shadow-2xl flex items-center justify-center transform hover:scale-105 hover:-translate-y-1 transition-all duration-500">
              <div className="w-full h-full rounded-[30px] bg-gradient-to-b from-[#FFFFFF] via-[#F2EFF9] to-[#E5E1F2] dark:from-[#1E1736] dark:via-[#16112A] dark:to-[#0D0A1A] flex flex-col items-center justify-center shadow-inner relative overflow-hidden">
                {/* Internal Shield Structure */}
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-gradient-to-br from-[#8C78C0] to-[#40355F] flex items-center justify-center text-white shadow-xl shadow-[#8C78C0]/30 relative">
                  <Shield className="w-12 h-12 sm:w-14 sm:h-14" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Lock className="w-5 h-5 sm:w-6 sm:h-6 text-white drop-shadow-md" />
                  </div>
                </div>

                <span className="text-xs sm:text-sm font-extrabold uppercase tracking-widest text-[#40355F] dark:text-[#C9C0E5] mt-4">
                  ISOLATED SANDBOX
                </span>
                <span className="text-[10px] text-[#8E87A5] font-mono mt-0.5">
                  Deterministic Graph Security
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default HomePrivacyTerms;
