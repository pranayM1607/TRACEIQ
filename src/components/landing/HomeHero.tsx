import React, { useRef, useEffect, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';

interface HomeHeroProps {
  scrollY?: number;
  isDark?: boolean;
  onEnterApp?: () => void;
}

export const HomeHero: React.FC<HomeHeroProps> = ({
  scrollY = 0,
  isDark = false,
  onEnterApp,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mousePos, setMousePos] = useState({ x: -1000, y: -1000 });
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsLoaded(true), 60);
    return () => clearTimeout(timer);
  }, []);

  // 3-Layer Depth Architectural Canvas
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

    // Layer 1: Architectural background particles (Slow)
    const pCount = 32;
    const layer1Particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
      alpha: number;
    }> = [];
    for (let i = 0; i < pCount; i++) {
      layer1Particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.18,
        vy: (Math.random() - 0.5) * 0.18,
        radius: Math.random() * 1.5 + 1.0,
        alpha: Math.random() * 0.4 + 0.2,
      });
    }

    // Layer 2: Network connection nodes (Medium speed)
    const nCount = 22;
    const layer2Nodes: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
      color: string;
    }> = [];
    for (let i = 0; i < nCount; i++) {
      layer2Nodes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        radius: Math.random() * 2.2 + 1.8,
        color: i % 2 === 0 ? '#8C78C0' : '#C9C0E5',
      });
    }

    let time = 0;

    const render = () => {
      time += 0.009;
      ctx.clearRect(0, 0, width, height);

      // Parallax mouse factors
      const mouseParallaxX = mousePos.x > 0 ? (mousePos.x - width * 0.5) * 0.025 : 0;
      const mouseParallaxY = mousePos.y > 0 ? (mousePos.y - height * 0.5) * 0.025 : 0;

      // =========================================================================
      // Layer 3: Large Soft Flowing Topology Wave Structure (Extremely slow)
      // =========================================================================
      const rows = 10;
      const cols = 38;
      const spacingX = width / cols;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * spacingX + mouseParallaxX * 0.3;
          const baseY = height * 0.58 + r * 16 + mouseParallaxY * 0.3;
          const wave = Math.sin(time * 0.6 + c * 0.14 + r * 0.22) * 18;
          const y = baseY + wave;

          // Proximity to mouse
          const dx = x - mousePos.x;
          const dy = y - mousePos.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const mouseEffect = Math.max(0, (120 - dist) / 120);

          ctx.beginPath();
          ctx.arc(x, y - mouseEffect * 10, 1.2 + mouseEffect * 1.2, 0, Math.PI * 2);
          ctx.fillStyle = isDark
            ? `rgba(140, 120, 192, ${0.1 + mouseEffect * 0.35})`
            : `rgba(140, 120, 192, ${0.16 + mouseEffect * 0.4})`;
          ctx.fill();
        }
      }

      // =========================================================================
      // Layer 1: Background Floating Dust Particles (Slow)
      // =========================================================================
      layer1Particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = width;
        if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        if (p.y > height) p.y = 0;

        ctx.beginPath();
        ctx.arc(p.x + mouseParallaxX * 0.6, p.y + mouseParallaxY * 0.6, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(201, 192, 229, ${p.alpha * 0.6})`
          : `rgba(140, 120, 192, ${p.alpha * 0.8})`;
        ctx.fill();
      });

      // =========================================================================
      // Layer 2: Foreground Network Connections (Medium speed)
      // =========================================================================
      layer2Nodes.forEach((node, i) => {
        node.x += node.vx;
        node.y += node.vy;

        if (node.x < 0 || node.x > width) node.vx *= -1;
        if (node.y < 0 || node.y > height) node.vy *= -1;

        // Subtle mouse attraction
        if (mousePos.x > 0 && mousePos.y > 0) {
          const dx = mousePos.x - node.x;
          const dy = mousePos.y - node.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 130) {
            node.x += (dx / dist) * 0.4;
            node.y += (dy / dist) * 0.4;
          }
        }

        const renderX = node.x + mouseParallaxX;
        const renderY = node.y + mouseParallaxY;

        // Draw connections
        for (let j = i + 1; j < layer2Nodes.length; j++) {
          const other = layer2Nodes[j];
          const ndx = node.x - other.x;
          const ndy = node.y - other.y;
          const nDist = Math.sqrt(ndx * ndx + ndy * ndy);

          if (nDist < 125) {
            ctx.beginPath();
            ctx.moveTo(renderX, renderY);
            ctx.lineTo(other.x + mouseParallaxX, other.y + mouseParallaxY);
            ctx.strokeStyle = isDark
              ? `rgba(201, 192, 229, ${0.14 * (1 - nDist / 125)})`
              : `rgba(140, 120, 192, ${0.2 * (1 - nDist / 125)})`;
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }

        // Draw node
        ctx.beginPath();
        ctx.arc(renderX, renderY, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = node.color;
        ctx.fill();
      });

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, [mousePos, isDark]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMousePos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handleMouseLeave = () => {
    setMousePos({ x: -1000, y: -1000 });
  };

  // Continuous scroll transformation
  const scrollRatio = Math.min(1, Math.max(0, scrollY / 600));
  const heroContentOpacity = Math.max(0, 1 - scrollRatio * 1.4);
  const heroContentBlur = scrollRatio * 6;
  const heroContentScale = 1 - scrollRatio * 0.05;
  const heroContentTranslateY = -scrollY * 0.25;

  const handleCtaClick = () => {
    if (onEnterApp) {
      onEnterApp();
    } else {
      window.location.hash = '#/app';
    }
  };

  return (
    <section
      id="hero"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative min-h-[88vh] sm:min-h-[92vh] flex items-center justify-center overflow-hidden px-4 sm:px-6 lg:px-8 font-sans"
    >
      {/* 3-Layer Interactive Architectural Topology Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          transform: `translateY(${scrollY * 0.12}px)`,
        }}
      />

      {/* Main Hero Content with Staggered Entrance & Scroll Continuity */}
      <div
        className="relative z-10 max-w-4xl mx-auto text-center space-y-6 sm:space-y-8 transition-transform duration-100 ease-out"
        style={{
          opacity: isLoaded ? heroContentOpacity : 0,
          filter: isLoaded ? `blur(${heroContentBlur}px)` : 'blur(10px)',
          transform: isLoaded
            ? `translateY(${heroContentTranslateY}px) scale(${heroContentScale})`
            : 'translateY(40px) scale(0.97)',
        }}
      >
        {/* Top Tag Badge (Enters first: translateY 20 -> 0) */}
        <div
          className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-[#E5E1F2] dark:bg-[#1D1633] text-[#40355F] dark:text-[#E5E1F2] text-xs font-bold border border-[#C9C0E5] dark:border-[#8C78C0]/40 shadow-2xs transition-all duration-700 delay-100"
          style={{
            opacity: isLoaded ? 1 : 0,
            transform: isLoaded ? 'translateY(0)' : 'translateY(20px)',
          }}
        >
          <Sparkles className="w-3.5 h-3.5 text-[#8C78C0]" />
          <span className="tracking-wide uppercase">EVIDENCE-BASED ARCHITECTURE RECONSTRUCTION</span>
        </div>

        {/* Hero Title & Sub-headline (Enters next: translateY 45 -> 0, blur -> sharp) */}
        <div
          className="space-y-2 transition-all duration-700 delay-200"
          style={{
            opacity: isLoaded ? 1 : 0,
            transform: isLoaded ? 'translateY(0)' : 'translateY(45px)',
          }}
        >
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#40355F] dark:text-white">
            Trace<span className="text-[#8C78C0]">IQ</span>
          </h1>

          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight leading-snug text-[#40355F] dark:text-[#F5F3FF]">
            Understand your architecture{' '}
            <br className="hidden sm:inline" />
            before you{' '}
            <span className="text-[#8C78C0] underline decoration-[#C9C0E5] decoration-2 underline-offset-4">
              change it.
            </span>
          </h2>
        </div>

        {/* Subtitle Description (Slightly delayed) */}
        <p
          className="text-xs sm:text-sm md:text-base leading-relaxed text-[#635B7D] dark:text-[#C9C0E5] max-w-2xl mx-auto transition-all duration-700 delay-300"
          style={{
            opacity: isLoaded ? 1 : 0,
            transform: isLoaded ? 'translateY(0)' : 'translateY(30px)',
          }}
        >
          TraceIQ reconstructs software architecture directly from your repository, reveals dependencies and structural risk, and helps you evaluate the impact of architectural changes before implementation.
        </p>

        {/* Primary CTA (Slightly delayed) */}
        <div
          className="pt-2 flex justify-center transition-all duration-700 delay-400"
          style={{
            opacity: isLoaded ? 1 : 0,
            transform: isLoaded ? 'translateY(0)' : 'translateY(25px)',
          }}
        >
          <button
            type="button"
            onClick={handleCtaClick}
            className="px-8 py-3.5 rounded-2xl bg-[#8C78C0] hover:bg-[#7964AD] text-white text-xs sm:text-sm font-bold flex items-center space-x-2.5 shadow-lg shadow-[#8C78C0]/30 transition-all btn-interaction cursor-pointer"
          >
            <span>Open Workspace</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};

export default HomeHero;
