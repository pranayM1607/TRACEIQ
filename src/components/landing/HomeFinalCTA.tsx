import React, { useRef, useEffect } from 'react';
import { Rocket, ArrowRight } from 'lucide-react';

interface HomeFinalCTAProps {
  isDark?: boolean;
  onEnterApp?: () => void;
}

export const HomeFinalCTA: React.FC<HomeFinalCTAProps> = ({ isDark = false, onEnterApp }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Subtle converging particle network in the background
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let animationFrameId: number;

    let width = (canvas.width = canvas.offsetWidth);
    let height = (canvas.height = canvas.offsetHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth;
      height = canvas.height = canvas.offsetHeight;
    };
    window.addEventListener('resize', handleResize);

    const pCount = 20;
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
      color: string;
    }> = [];
    for (let i = 0; i < pCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        radius: Math.random() * 1.5 + 1.0,
        color: i % 2 === 0 ? '#8C78C0' : '#C9C0E5',
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Subtle convergence toward center
      const centerX = width * 0.5;
      const centerY = height * 0.5;

      particles.forEach((p, i) => {
        const dx = centerX - p.x;
        const dy = centerY - p.y;
        p.x += p.vx + dx * 0.0004;
        p.y += p.vy + dy * 0.0004;

        if (p.x < 0 || p.x > width) p.x = Math.random() * width;
        if (p.y < 0 || p.y > height) p.y = Math.random() * height;

        // Draw connections
        for (let j = i + 1; j < particles.length; j++) {
          const other = particles[j];
          const ndx = p.x - other.x;
          const ndy = p.y - other.y;
          const dist = Math.sqrt(ndx * ndx + ndy * ndy);

          if (dist < 100) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(other.x, other.y);
            ctx.strokeStyle = isDark
              ? `rgba(201, 192, 229, ${0.12 * (1 - dist / 100)})`
              : `rgba(140, 120, 192, ${0.16 * (1 - dist / 100)})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.6;
        ctx.fill();
      });
      ctx.globalAlpha = 1.0;

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, [isDark]);

  const handleCtaClick = () => {
    if (onEnterApp) {
      onEnterApp();
    } else {
      window.location.hash = '#/app';
    }
  };

  return (
    <section className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto font-sans relative">
      {/* Background Converging Particles Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* Dominant Bottom Banner */}
      <div
        className={`relative z-10 rounded-[32px] border shadow-2xl p-8 sm:p-12 flex flex-col sm:flex-row items-center justify-between gap-8 transition-all duration-300 ${
          isDark
            ? 'bg-gradient-to-r from-[#18122C] to-[#120D22] border-[#40355F]/80 text-white'
            : 'bg-gradient-to-r from-[#FFFFFF] to-[#F2EFF9] border-[#C9C0E5]/70 text-[#40355F]'
        }`}
      >
        {/* Left: Rocket Emblem & Story Conclusion Copy */}
        <div className="flex items-center space-x-5 text-left">
          <div className="w-16 h-16 rounded-3xl bg-[#E5E1F2] dark:bg-[#251D42] text-[#8C78C0] flex items-center justify-center shrink-0 shadow-md shadow-[#8C78C0]/20">
            <Rocket className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Understand your architecture before you change it.
            </h3>
            <p className="text-sm sm:text-base text-[#635B7D] dark:text-[#C9C0E5]">
              Reconstruct your codebase, analyze dependencies and structural risk, and evaluate changes with confidence.
            </p>
          </div>
        </div>

        {/* Right: Open Workspace CTA Button */}
        <button
          type="button"
          onClick={handleCtaClick}
          className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-[#8C78C0] hover:bg-[#7964AD] text-white text-sm sm:text-base font-bold flex items-center justify-center space-x-3 shadow-xl shadow-[#8C78C0]/35 transition-all transform hover:-translate-y-0.5 group cursor-pointer shrink-0"
        >
          <span>Open TraceIQ Workspace</span>
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </button>
      </div>

      {/* Editorial Minimal Footer */}
      <footer className="mt-16 text-center text-xs text-[#8E87A5] font-semibold tracking-wide">
        © 2026 TraceIQ. All rights reserved. • Architecture Intelligence Platform
      </footer>
    </section>
  );
};

export default HomeFinalCTA;
