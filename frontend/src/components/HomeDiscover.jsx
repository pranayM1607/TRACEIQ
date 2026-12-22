import React, { useState, useEffect, useRef } from 'react';
import { 
  Layers, 
  Award, 
  AlertTriangle, 
  ShieldCheck, 
  Compass, 
  Server, 
  RotateCw,
  Play,
  ArrowRight,
  Zap,
  CheckCircle2
} from 'lucide-react';

const FEATURES = [
  {
    id: '01',
    number: '01',
    title: 'Architecture',
    subtitle: 'Understand your architecture at every level',
    icon: Layers,
    badge: 'Topology Engine'
  },
  {
    id: '02',
    number: '02',
    title: 'Quality',
    subtitle: 'Evaluate engineering quality across key dimensions',
    icon: Award,
    badge: 'Quality Scorecard'
  },
  {
    id: '03',
    number: '03',
    title: 'Risk & Triage',
    subtitle: 'Identify, prioritize and act on critical risks',
    icon: AlertTriangle,
    badge: 'Priority Center'
  },
  {
    id: '04',
    number: '04',
    title: 'Resilience Simulator',
    subtitle: 'Simulate changes and predict their impact',
    icon: ShieldCheck,
    badge: 'Remediation Sandbox'
  },
  {
    id: '05',
    number: '05',
    title: 'Decision Center',
    subtitle: 'Make informed architecture decisions with confidence',
    icon: Compass,
    badge: 'Trade-off Intelligence'
  },
  {
    id: '06',
    number: '06',
    title: 'Nodes & Impact',
    subtitle: 'Analyze inventory, dependencies and change impact',
    icon: Server,
    badge: 'Blast Radius Matrix'
  }
];

const HomeDiscover = ({ isDark = false }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const sectionRef = useRef(null);
  const isClickingRef = useRef(false);

  // Scroll driven feature switcher
  useEffect(() => {
    const handleScroll = () => {
      if (isClickingRef.current || !sectionRef.current) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const sectionHeight = rect.height;
      const topOffset = -rect.top;
      
      if (topOffset >= 0 && topOffset <= sectionHeight) {
        const progress = Math.min(0.99, Math.max(0, topOffset / (sectionHeight - window.innerHeight * 0.4)));
        const calculatedIdx = Math.floor(progress * FEATURES.length);
        if (calculatedIdx !== activeIdx && calculatedIdx >= 0 && calculatedIdx < FEATURES.length) {
          setActiveIdx(calculatedIdx);
        }
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeIdx]);

  const handleSelectFeature = (idx) => {
    setActiveIdx(idx);
    isClickingRef.current = true;
    setTimeout(() => {
      isClickingRef.current = false;
    }, 600);
  };

  return (
    <section 
      id="discover" 
      ref={sectionRef}
      className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto font-sans scroll-mt-20 relative"
    >
      
      {/* Section Heading */}
      <div className="text-center max-w-xl mx-auto mb-16">
        <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-[#E5E1F2] dark:bg-[#1D1633] text-[#40355F] dark:text-[#E5E1F2] text-xs font-bold uppercase tracking-wider mb-3 border border-[#C9C0E5] dark:border-[#8C78C0]/30 shadow-2xs">
          <span>DISCOVER</span>
        </div>
        <h2 className="text-3xl sm:text-4xl font-extrabold text-[#40355F] dark:text-white tracking-tight">
          Everything you need to build reliable systems
        </h2>
        <p className="text-xs sm:text-sm text-[#635B7D] dark:text-[#C9C0E5] mt-2">
          Navigate through TraceIQ's continuous intelligence architecture capabilities.
        </p>
      </div>

      {/* Pinned 2-Column Showcase Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        
        {/* Left Feature Navigator (Spans 5 columns) */}
        <div className="lg:col-span-5 space-y-3">
          {FEATURES.map((item, idx) => {
            const isActive = activeIdx === idx;
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                onClick={() => handleSelectFeature(idx)}
                className={`p-4 sm:p-5 rounded-2xl border transition-all duration-300 cursor-pointer text-left flex items-start space-x-4 relative overflow-hidden group ${
                  isActive
                    ? isDark 
                      ? 'bg-[#1C1630] border-[#8C78C0] ring-1 ring-[#8C78C0]/50 shadow-lg' 
                      : 'bg-[#E5E1F2] border-[#C9C0E5] ring-1 ring-[#8C78C0]/40 shadow-sm'
                    : isDark 
                      ? 'bg-[#0E0B1A]/60 border-white/[0.06] hover:bg-[#141024] hover:border-white/[0.14]' 
                      : 'bg-[#FFFFFF] border-[#E5E1F2] hover:bg-[#FAFAFC] hover:border-[#C9C0E5]'
                }`}
              >
                {/* Active Indicator Bar */}
                {isActive && (
                  <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#8C78C0]"></div>
                )}

                <div className={`p-2.5 rounded-xl transition-all duration-300 ${
                  isActive 
                    ? 'bg-[#8C78C0] text-white shadow-xs shadow-[#8C78C0]/40' 
                    : isDark ? 'bg-white/[0.06] text-[#8E87A5] group-hover:text-white' : 'bg-[#F2EFF9] text-[#635B7D] group-hover:text-[#40355F]'
                }`}>
                  <Icon className="w-5 h-5" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className={`text-[10px] font-mono font-bold tracking-wider ${isActive ? 'text-[#8C78C0] dark:text-[#C9C0E5]' : 'text-[#8E87A5]'}`}>
                        {item.number}
                      </span>
                      <h3 className={`text-sm sm:text-base font-bold truncate ${
                        isActive ? 'text-[#40355F] dark:text-white' : 'text-[#40355F] dark:text-[#E5E1F2]'
                      }`}>
                        {item.title}
                      </h3>
                    </div>
                    {isActive && (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-md bg-[#8C78C0]/20 text-[#8C78C0] dark:text-[#C9C0E5]">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#635B7D] dark:text-[#8E87A5] mt-1 leading-snug">
                    {item.subtitle}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Sticky 3D Architectural Viewport (Spans 7 columns) */}
        <div className="lg:col-span-7 lg:sticky lg:top-24">
          <div className={`rounded-3xl border shadow-2xl p-6 sm:p-8 overflow-hidden transition-all duration-300 ${
            isDark ? 'bg-[#110D20] border-[#40355F]/60' : 'bg-[#FFFFFF] border-[#E5E1F2]'
          }`}>
            
            {/* Viewport Top Bar */}
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E1F2]/60 dark:border-white/[0.08] mb-6">
              <div className="flex items-center space-x-3">
                <div className="flex space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#8C78C0]/30"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#8C78C0]/60"></span>
                  <span className="w-2.5 h-2.5 rounded-full bg-[#8C78C0]"></span>
                </div>
                <div className="flex items-center space-x-2">
                  <h4 className="text-xs sm:text-sm font-bold text-[#40355F] dark:text-white uppercase tracking-tight">
                    {FEATURES[activeIdx].badge}
                  </h4>
                  <span className="text-[10px] text-[#8E87A5] font-mono">• 3D Space View</span>
                </div>
              </div>

              <div className="flex items-center space-x-2 text-xs">
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#E5E1F2] dark:bg-white/[0.06] text-[#40355F] dark:text-[#C9C0E5] font-bold">
                  v1.2.0 • Live Graph
                </span>
                <RotateCw className="w-3.5 h-3.5 text-[#8C78C0] animate-spin" style={{ animationDuration: '10s' }} />
              </div>
            </div>

            {/* Continuous Morphing Architecture Visualization Canvas */}
            <div className="relative min-h-[380px] flex items-center justify-center overflow-hidden">
              
              {/* ============================================================= */}
              {/* Visual 01: Architecture Topology Blueprint                    */}
              {/* ============================================================= */}
              <div 
                className={`w-full space-y-4 transition-all duration-500 absolute inset-0 flex flex-col justify-center ${
                  activeIdx === 0 
                    ? 'opacity-100 scale-100 pointer-events-auto filter blur-0' 
                    : 'opacity-0 scale-95 pointer-events-none filter blur-xs'
                }`}
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08] text-left">
                    <span className="text-[9px] uppercase font-bold text-[#8E87A5]">TOTAL SERVICES</span>
                    <div className="text-xl font-extrabold text-[#40355F] dark:text-white">24</div>
                    <span className="text-[9px] text-[#8C78C0] font-semibold">+3 from repository</span>
                  </div>
                  <div className="p-3 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08] text-left">
                    <span className="text-[9px] uppercase font-bold text-[#8E87A5]">CRITICAL SPOFS</span>
                    <div className="text-xl font-extrabold text-[#40355F] dark:text-white">3</div>
                    <span className="text-[9px] text-[#8E87A5]">12.5% of topology</span>
                  </div>
                  <div className="p-3 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08] text-left">
                    <span className="text-[9px] uppercase font-bold text-[#8E87A5]">DEPENDENCIES</span>
                    <div className="text-xl font-extrabold text-[#40355F] dark:text-white">47</div>
                    <span className="text-[9px] text-[#8C78C0] font-semibold">Active DAG edges</span>
                  </div>
                  <div className="p-3 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08] text-left">
                    <span className="text-[9px] uppercase font-bold text-[#8E87A5]">RISK SCORE</span>
                    <div className="text-xl font-extrabold text-[#40355F] dark:text-white">68<span className="text-xs text-[#8E87A5]">/100</span></div>
                    <span className="text-[9px] text-[#8C78C0] font-bold">Medium Risk</span>
                  </div>
                </div>

                {/* Microservice Flow Mesh Preview */}
                <div className="rounded-2xl border border-[#E5E1F2] dark:border-white/[0.08] p-4 bg-[#F8F8F8] dark:bg-[#0E0B1A] flex flex-wrap items-center justify-around gap-2 text-xs">
                  <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#18132C] border border-[#E5E1F2] dark:border-white/[0.1] text-center shadow-xs">
                    <div className="font-bold text-[#40355F] dark:text-white">Web Frontend</div>
                    <span className="text-[9px] text-[#8E87A5]">React / Client</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8C78C0]" />
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#E5E1F2] dark:bg-[#251D42] border border-[#C9C0E5] dark:border-[#8C78C0] text-center shadow-xs">
                    <div className="font-bold text-[#40355F] dark:text-white">API Gateway</div>
                    <span className="text-[9px] text-[#8C78C0] font-semibold">Kong / Envoy</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8C78C0]" />
                  <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#18132C] border border-[#E5E1F2] dark:border-white/[0.1] text-center shadow-xs">
                    <div className="font-bold text-[#40355F] dark:text-white">Order Service</div>
                    <span className="text-[9px] text-[#8E87A5]">Node.js Backend</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8C78C0]" />
                  <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#18132C] border border-[#E5E1F2] dark:border-white/[0.1] text-center shadow-xs">
                    <div className="font-bold text-[#40355F] dark:text-white">PostgreSQL DB</div>
                    <span className="text-[9px] text-[#8E87A5]">State Store</span>
                  </div>
                </div>
              </div>

              {/* ============================================================= */}
              {/* Visual 02: 7-Dimension Engineering Quality                    */}
              {/* ============================================================= */}
              <div 
                className={`w-full space-y-3 transition-all duration-500 absolute inset-0 flex flex-col justify-center text-left ${
                  activeIdx === 1 
                    ? 'opacity-100 scale-100 pointer-events-auto filter blur-0' 
                    : 'opacity-0 scale-95 pointer-events-none filter blur-xs'
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08]">
                    <div className="flex justify-between font-bold text-[#40355F] dark:text-white mb-1.5">
                      <span>Code Quality & Modularity</span>
                      <span className="text-[#8C78C0] font-mono">92/100</span>
                    </div>
                    <div className="w-full bg-[#E5E1F2] dark:bg-white/[0.08] h-2 rounded-full overflow-hidden">
                      <div className="bg-[#8C78C0] h-full w-[92%] transition-all duration-700"></div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08]">
                    <div className="flex justify-between font-bold text-[#40355F] dark:text-white mb-1.5">
                      <span>Security & Isolation</span>
                      <span className="text-[#8C78C0] font-mono">88/100</span>
                    </div>
                    <div className="w-full bg-[#E5E1F2] dark:bg-white/[0.08] h-2 rounded-full overflow-hidden">
                      <div className="bg-[#8C78C0] h-full w-[88%] transition-all duration-700"></div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08]">
                    <div className="flex justify-between font-bold text-[#40355F] dark:text-white mb-1.5">
                      <span>Hop Density & Efficiency</span>
                      <span className="text-[#8C78C0] font-mono">85/100</span>
                    </div>
                    <div className="w-full bg-[#E5E1F2] dark:bg-white/[0.08] h-2 rounded-full overflow-hidden">
                      <div className="bg-[#8C78C0] h-full w-[85%] transition-all duration-700"></div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08]">
                    <div className="flex justify-between font-bold text-[#40355F] dark:text-white mb-1.5">
                      <span>Structural Resilience</span>
                      <span className="text-[#8C78C0] font-mono">94/100</span>
                    </div>
                    <div className="w-full bg-[#E5E1F2] dark:bg-white/[0.08] h-2 rounded-full overflow-hidden">
                      <div className="bg-[#8C78C0] h-full w-[94%] transition-all duration-700"></div>
                    </div>
                  </div>
                </div>
              </div>

              {/* ============================================================= */}
              {/* Visual 03: Risk & Triage Priority Center                      */}
              {/* ============================================================= */}
              <div 
                className={`w-full space-y-3 transition-all duration-500 absolute inset-0 flex flex-col justify-center text-left ${
                  activeIdx === 2 
                    ? 'opacity-100 scale-100 pointer-events-auto filter blur-0' 
                    : 'opacity-0 scale-95 pointer-events-none filter blur-xs'
                }`}
              >
                <div className="p-4 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08] flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-[#40355F] dark:text-[#C9C0E5] bg-[#E5E1F2] dark:bg-[#251D42] px-2.5 py-0.5 rounded-md">
                      P1 BOTTLENECK • SPOF DETECTED
                    </span>
                    <h4 className="font-bold text-sm text-[#40355F] dark:text-white">Payment Processing Cluster</h4>
                    <p className="text-xs text-[#635B7D] dark:text-[#8E87A5]">Single Point of Failure with 4 dependent downstream services.</p>
                  </div>
                  <div className="text-center px-4 py-2 bg-[#E5E1F2] dark:bg-[#20183A] rounded-xl border border-[#C9C0E5] dark:border-[#8C78C0]">
                    <span className="text-2xl font-black text-[#40355F] dark:text-white font-mono">85</span>
                    <span className="block text-[8px] uppercase font-bold text-[#8E87A5]">SEVERITY</span>
                  </div>
                </div>
              </div>

              {/* ============================================================= */}
              {/* Visual 04: Resilience Remediation Simulator                   */}
              {/* ============================================================= */}
              <div 
                className={`w-full space-y-3 transition-all duration-500 absolute inset-0 flex flex-col justify-center text-left ${
                  activeIdx === 3 
                    ? 'opacity-100 scale-100 pointer-events-auto filter blur-0' 
                    : 'opacity-0 scale-95 pointer-events-none filter blur-xs'
                }`}
              >
                <div className="p-5 rounded-2xl border border-[#C9C0E5] dark:border-[#8C78C0]/40 bg-[#F2EFF9] dark:bg-[#1C1630] flex items-center justify-between">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-[#40355F] dark:text-[#C9C0E5] flex items-center space-x-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#8C78C0]" />
                      <span>PROJECTED RISK REDUCTION DELTA</span>
                    </span>
                    <div className="text-3xl font-extrabold text-[#40355F] dark:text-white font-mono">-38% Delta</div>
                    <p className="text-xs text-[#635B7D] dark:text-[#C9C0E5]">Standby replica directive eliminates critical single-point failure.</p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-[#8C78C0] text-white flex items-center justify-center shadow-md shadow-[#8C78C0]/30">
                    <Play className="w-6 h-6 ml-0.5" />
                  </div>
                </div>
              </div>

              {/* ============================================================= */}
              {/* Visual 05: Decision Center                                    */}
              {/* ============================================================= */}
              <div 
                className={`w-full space-y-3 transition-all duration-500 absolute inset-0 flex flex-col justify-center text-left ${
                  activeIdx === 4 
                    ? 'opacity-100 scale-100 pointer-events-auto filter blur-0' 
                    : 'opacity-0 scale-95 pointer-events-none filter blur-xs'
                }`}
              >
                <div className="p-5 rounded-2xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08] space-y-2.5">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-[#8C78C0]" />
                    <span className="text-[10px] uppercase font-bold text-[#8C78C0] tracking-wider">
                      PRIMARY ARCHITECTURAL DIRECTIVE
                    </span>
                  </div>
                  <h4 className="font-bold text-sm sm:text-base text-[#40355F] dark:text-white">
                    Provision Multi-Zone Standby Redundancy
                  </h4>
                  <p className="text-xs text-[#635B7D] dark:text-[#8E87A5] leading-relaxed">
                    Decreases direct coupling concentration on the auth & payment mesh, isolating blast radius during node degradation.
                  </p>
                </div>
              </div>

              {/* ============================================================= */}
              {/* Visual 06: Node Inventory & Blast Radius                      */}
              {/* ============================================================= */}
              <div 
                className={`w-full space-y-3 transition-all duration-500 absolute inset-0 flex flex-col justify-center text-left ${
                  activeIdx === 5 
                    ? 'opacity-100 scale-100 pointer-events-auto filter blur-0' 
                    : 'opacity-0 scale-95 pointer-events-none filter blur-xs'
                }`}
              >
                <div className="grid grid-cols-3 gap-3 text-center text-xs">
                  <div className="p-3.5 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08]">
                    <span className="text-[9px] uppercase font-bold text-[#8E87A5]">TARGET NODE</span>
                    <div className="font-bold text-xs text-[#40355F] dark:text-white mt-1">User Service</div>
                    <span className="text-[9px] text-[#8C78C0]">Auth Subsystem</span>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08]">
                    <span className="text-[9px] uppercase font-bold text-[#8E87A5]">DIRECT IMPACT</span>
                    <div className="font-bold text-lg text-[#40355F] dark:text-white mt-0.5">3 Nodes</div>
                    <span className="text-[9px] text-[#8E87A5]">1st degree</span>
                  </div>
                  <div className="p-3.5 rounded-xl border bg-[#FAFAFC] dark:bg-[#161228] border-[#E5E1F2] dark:border-white/[0.08]">
                    <span className="text-[9px] uppercase font-bold text-[#8E87A5]">CASCADE RADIUS</span>
                    <div className="font-bold text-lg text-[#8C78C0] mt-0.5">5 Nodes</div>
                    <span className="text-[9px] text-[#8C78C0]">21% total mesh</span>
                  </div>
                </div>
              </div>

            </div>

            {/* Pagination Controls */}
            <div className="flex justify-center space-x-2 pt-5 border-t border-[#E5E1F2]/60 dark:border-white/[0.08]">
              {FEATURES.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSelectFeature(idx)}
                  className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                    activeIdx === idx 
                      ? 'w-8 bg-[#8C78C0]' 
                      : 'w-2 bg-[#C9C0E5] dark:bg-white/[0.2] hover:bg-[#8C78C0]'
                  }`}
                  aria-label={`Go to feature ${idx + 1}`}
                />
              ))}
            </div>

          </div>
        </div>

      </div>

    </section>
  );
};

export default HomeDiscover;
