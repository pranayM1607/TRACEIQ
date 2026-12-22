import React, { useEffect, useState } from 'react';

const TraceIQLoader = ({ onComplete, duration = 1800 }) => {
  const [phase, setPhase] = useState(1); // 1: Isolated nodes, 2: Linking edges, 3: Stabilized topology, 4: Exit

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(2), duration * 0.28);
    const t2 = setTimeout(() => setPhase(3), duration * 0.62);
    const t3 = setTimeout(() => setPhase(4), duration * 0.90);
    const t4 = setTimeout(() => {
      if (onComplete) onComplete();
    }, duration);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [duration, onComplete]);

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-[#07050E] transition-all duration-500 font-sans ${
      phase === 4 ? 'opacity-0 scale-105 pointer-events-none filter blur-md' : 'opacity-100 scale-100'
    }`}>
      
      {/* Soft Living Purple Glow Field */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
        <div className="w-[540px] h-[540px] rounded-full bg-[#8C78C0]/15 blur-[120px] animate-pulse"></div>
      </div>

      <div className="relative z-10 flex flex-col items-center max-w-sm text-center px-6">
        
        {/* Animated Network Topology Emblem */}
        <div className="relative w-32 h-32 mb-8 flex items-center justify-center">
          
          {/* Orbital Rotating Ambient Ring */}
          <div className={`absolute inset-0 rounded-full border border-[#8C78C0]/30 transition-all duration-700 ${
            phase >= 2 ? 'scale-110 opacity-70 animate-spin' : 'scale-90 opacity-20'
          }`} style={{ animationDuration: '8s' }}></div>

          {/* SVG Animated Topology Edges */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 128 128">
            <line 
              x1="64" y1="64" x2="24" y2="32" 
              stroke="#8C78C0" 
              strokeWidth="1.5" 
              strokeDasharray="4 3" 
              className={`transition-all duration-500 ${phase >= 2 ? 'opacity-90 stroke-dashoffset-0' : 'opacity-0'}`} 
            />
            <line 
              x1="64" y1="64" x2="104" y2="32" 
              stroke="#8C78C0" 
              strokeWidth="1.5" 
              strokeDasharray="4 3" 
              className={`transition-all duration-500 ${phase >= 2 ? 'opacity-90 stroke-dashoffset-0' : 'opacity-0'}`} 
            />
            <line 
              x1="64" y1="64" x2="32" y2="98" 
              stroke="#C9C0E5" 
              strokeWidth="1.5" 
              className={`transition-all duration-500 ${phase >= 2 ? 'opacity-70' : 'opacity-0'}`} 
            />
            <line 
              x1="64" y1="64" x2="96" y2="98" 
              stroke="#C9C0E5" 
              strokeWidth="1.5" 
              className={`transition-all duration-500 ${phase >= 2 ? 'opacity-70' : 'opacity-0'}`} 
            />
          </svg>

          {/* Peripheral Topology Nodes */}
          <div className={`absolute top-2 left-2 w-3.5 h-3.5 rounded-full bg-[#8C78C0] border border-white/70 shadow-xs shadow-[#8C78C0] transition-all duration-500 ${
            phase >= 1 ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
          }`}></div>
          <div className={`absolute top-2 right-2 w-3.5 h-3.5 rounded-full bg-[#C9C0E5] border border-white/70 shadow-xs shadow-[#C9C0E5] transition-all duration-500 delay-100 ${
            phase >= 1 ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
          }`}></div>
          <div className={`absolute bottom-3 left-4 w-3 h-3 rounded-full bg-[#E5E1F2] border border-[#8C78C0] transition-all duration-500 delay-150 ${
            phase >= 1 ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
          }`}></div>
          <div className={`absolute bottom-3 right-4 w-3.5 h-3.5 rounded-full bg-[#8C78C0] border border-white/70 shadow-xs shadow-[#8C78C0] transition-all duration-500 delay-200 ${
            phase >= 1 ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
          }`}></div>

          {/* Central TraceIQ Core Node */}
          <div className={`relative w-16 h-16 rounded-2xl bg-gradient-to-br from-[#8C78C0] to-[#40355F] p-0.5 shadow-xl shadow-[#8C78C0]/30 transition-all duration-500 ${
            phase >= 3 ? 'scale-105 shadow-[#8C78C0]/50' : 'scale-100'
          }`}>
            <div className="w-full h-full bg-[#120E22] rounded-[14px] flex items-center justify-center">
              <span className="text-white font-extrabold text-lg tracking-wider">IQ</span>
            </div>
          </div>
        </div>

        {/* Status Indicators & Progress Bar */}
        <div className="space-y-3 w-full max-w-[260px]">
          <div className="flex items-center justify-center space-x-2 text-[11px] font-bold text-[#C9C0E5] uppercase tracking-widest">
            <span className="w-1.5 h-1.5 rounded-full bg-[#8C78C0] animate-ping"></span>
            <span>
              {phase === 1 && "Initializing Architecture Mesh..."}
              {phase === 2 && "Linking Dependency Topology..."}
              {phase >= 3 && "Workspace Topology Ready"}
            </span>
          </div>

          {/* Smooth High-Precision Progress Bar */}
          <div className="h-1 w-full bg-[#1C172E] rounded-full overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-[#8C78C0] via-[#C9C0E5] to-white transition-all duration-500 ease-out"
              style={{
                width: phase === 1 ? '30%' : phase === 2 ? '72%' : '100%'
              }}
            ></div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default TraceIQLoader;
