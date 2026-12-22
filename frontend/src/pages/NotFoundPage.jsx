import React from 'react';
import { Link } from '../router';
import { useNavigate } from '../routerContext';
import { 
  ShieldCheck, 
  Home, 
  Server, 
  Database, 
  Layers, 
  Cpu, 
  ZapOff,
  GitFork,
  ArrowRight,
  AlertCircle
} from 'lucide-react';

const NotFoundPage = () => {
  const navigate = useNavigate();

  const architectureNodes = [
    { id: 'gateway', name: 'API Gateway', ip: '10.0.1.1', role: 'Ingress routing', x: '12%', y: '22%', icon: Server, status: 'ONLINE' },
    { id: 'auth', name: 'User Auth Service', ip: '10.0.2.4', role: 'OAuth / JWT', x: '82%', y: '18%', icon: ShieldCheck, status: 'ONLINE' },
    { id: 'payment', name: 'Payment Service', ip: '10.0.3.8', role: 'Transaction Core', x: '15%', y: '75%', icon: Layers, status: 'ONLINE' },
    { id: 'inventory', name: 'Inventory Service', ip: '10.0.4.12', role: 'Catalog Engine', x: '84%', y: '72%', icon: Cpu, status: 'ONLINE' },
    { id: 'database', name: 'PostgreSQL Primary', ip: '10.0.5.20', role: 'ACID Storage', x: '50%', y: '12%', icon: Database, status: 'ONLINE' },
  ];

  return (
    <div className="min-h-screen bg-[#F8F8F8] text-[#40355F] flex flex-col justify-between selection:bg-[#8C78C0]/20 selection:text-[#40355F] relative overflow-hidden font-sans">
      
      {/* Subtle Background Pattern & Atmosphere */}
      <div className="absolute inset-0 pointer-events-none">
        {/* Soft radial glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-radial from-[#E5E1F2]/60 via-[#E5E1F2]/20 to-transparent rounded-full blur-3xl"></div>
        {/* Subtle grid pattern */}
        <div 
          className="absolute inset-0 opacity-[0.4]"
          style={{
            backgroundImage: `
              linear-gradient(to right, #E5E1F2 1px, transparent 1px),
              linear-gradient(to bottom, #E5E1F2 1px, transparent 1px)
            `,
            backgroundSize: '36px 36px'
          }}
        />
      </div>

      {/* ========================================================================= */}
      {/* 404 HEADER BAR                                                            */}
      {/* ========================================================================= */}
      <header className="sticky top-0 z-50 bg-[#FFFFFF]/80 backdrop-blur-md border-b border-[#E5E1F2] px-4 sm:px-8 h-16 flex items-center justify-between">
        {/* Brand identity */}
        <Link to="/" className="flex items-center space-x-2.5 group cursor-pointer">
          <div className="w-8 h-8 rounded-xl bg-[#E5E1F2] border border-[#C9C0E5] flex items-center justify-center text-[#8C78C0] group-hover:bg-[#8C78C0] group-hover:text-white transition-all shadow-sm">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="flex items-center space-x-2">
            <span className="font-bold tracking-tight text-[#40355F] text-sm">
              TRACEIQ
            </span>
            <span className="text-[10px] uppercase font-bold tracking-wider text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5] px-2 py-0.5 rounded">
              DIAGNOSTICS
            </span>
          </div>
        </Link>

        {/* Back to Home CTA */}
        <Link
          to="/"
          className="flex items-center space-x-2 px-3.5 py-1.5 rounded-xl bg-[#FFFFFF] hover:bg-[#F2EFF9] text-[#40355F] border border-[#E5E1F2] hover:border-[#C9C0E5] text-xs font-semibold transition-all shadow-sm group cursor-pointer"
        >
          <Home className="w-3.5 h-3.5 text-[#8C78C0] group-hover:-translate-y-0.5 transition-transform" />
          <span>Back to Home</span>
        </Link>
      </header>

      {/* ========================================================================= */}
      {/* 404 MAIN ARCHITECTURE CANVAS                                              */}
      {/* ========================================================================= */}
      <main className="flex-1 flex items-center justify-center px-4 py-12 relative max-w-7xl mx-auto w-full">
        
        {/* Background Architecture SVG Paths */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none hidden md:block" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="purpleGradLeft" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8C78C0" stopOpacity="0.6" />
              <stop offset="70%" stopColor="#C9C0E5" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#40355F" stopOpacity="0.8" />
            </linearGradient>
            <linearGradient id="purpleGradRight" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8C78C0" stopOpacity="0.6" />
              <stop offset="70%" stopColor="#C9C0E5" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#40355F" stopOpacity="0.8" />
            </linearGradient>
          </defs>

          {/* Lines from perimeter nodes toward center with deliberate breaks */}
          {/* Top-Left to Center */}
          <path
            d="M 180 180 C 280 240, 360 280, 440 320"
            fill="none"
            stroke="url(#purpleGradLeft)"
            strokeWidth="1.5"
            strokeDasharray="6 4"
            className="animate-pulse"
          />
          {/* Top-Right to Center */}
          <path
            d="M 880 160 C 780 220, 700 280, 620 320"
            fill="none"
            stroke="url(#purpleGradRight)"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          {/* Bottom-Left to Center */}
          <path
            d="M 220 520 C 320 460, 380 420, 440 380"
            fill="none"
            stroke="url(#purpleGradLeft)"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          {/* Bottom-Right to Center */}
          <path
            d="M 860 500 C 760 450, 700 420, 620 380"
            fill="none"
            stroke="url(#purpleGradRight)"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          {/* Top-Center to Center */}
          <path
            d="M 530 140 L 530 260"
            fill="none"
            stroke="#C9C0E5"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
        </svg>

        {/* Ambient Architecture Nodes (Desktop Floating Canvas) */}
        {architectureNodes.map((node) => {
          const NodeIcon = node.icon;
          return (
            <div
              key={node.id}
              className="absolute hidden lg:flex items-center space-x-3 px-3 py-2 rounded-2xl bg-white/95 border border-[#E5E1F2] shadow-sm backdrop-blur-sm transition-all duration-300 hover:scale-105 hover:border-[#C9C0E5] hover:shadow-md pointer-events-auto cursor-default"
              style={{ left: node.x, top: node.y }}
            >
              <div className="w-7 h-7 rounded-xl bg-[#E5E1F2] text-[#8C78C0] flex items-center justify-center">
                <NodeIcon className="w-3.5 h-3.5" />
              </div>
              <div className="text-left">
                <div className="text-xs font-bold text-[#40355F] leading-none">{node.name}</div>
                <div className="text-[10px] text-[#8E87A5] mt-1 flex items-center space-x-1.5">
                  <span>{node.ip}</span>
                  <span>•</span>
                  <span className="text-[#8C78C0] font-bold">{node.status}</span>
                </div>
              </div>
            </div>
          );
        })}

        {/* ===================================================================== */}
        {/* CENTRAL "ROUTE NOT FOUND" OBJECT & 404 CARD                           */}
        {/* ===================================================================== */}
        <div className="w-full max-w-lg bg-white/95 border border-[#E5E1F2] rounded-3xl shadow-xl p-8 sm:p-10 text-center relative z-10 backdrop-blur-xl animate-fade-in">
          
          {/* Disconnected Signal Beacon */}
          <div className="relative mx-auto w-20 h-20 mb-6 flex items-center justify-center">
            {/* Animated outer pulsing rings */}
            <div className="absolute inset-0 rounded-full bg-[#E5E1F2] animate-ping opacity-30"></div>
            <div className="absolute -inset-2 rounded-full border border-[#C9C0E5]/60"></div>
            <div className="w-16 h-16 rounded-2xl bg-[#F2EFF9] border border-[#C9C0E5] flex items-center justify-center text-[#8C78C0] shadow-sm">
              <ZapOff className="w-8 h-8 text-[#8C78C0]" />
            </div>
            {/* Broken Status Tag */}
            <div className="absolute -bottom-2 px-2.5 py-0.5 rounded-full bg-[#E5E1F2] border border-[#C9C0E5] text-[#40355F] text-[9px] font-bold tracking-wider uppercase">
              DISCONNECTED
            </div>
          </div>

          {/* Large 404 Typography */}
          <div className="mb-2">
            <span className="text-6xl sm:text-7xl font-extrabold tracking-tight text-[#40355F] block leading-none">
              404
            </span>
          </div>

          {/* Subtitle & Concept Message */}
          <h1 className="text-xl sm:text-2xl font-bold text-[#40355F] tracking-tight mb-2">
            Architecture not found.
          </h1>
          <p className="text-xs sm:text-sm text-[#635B7D] leading-relaxed max-w-md mx-auto mb-6">
            The path you're looking for isn't part of this system. The route is unmapped in the current dependency topology graph.
          </p>

          {/* Diagnostic Metadata Strip */}
          <div className="bg-[#F8F8F8] border border-[#E5E1F2] rounded-2xl p-3.5 mb-8 text-xs text-left space-y-1.5 text-[#635B7D]">
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5">
                <GitFork className="w-3.5 h-3.5 text-[#8C78C0]" />
                <span>Topology Ingress:</span>
              </span>
              <span className="font-bold text-[#40355F]">UNRESOLVED EDGE</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center space-x-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-[#8C78C0]" />
                <span>Error Code:</span>
              </span>
              <span className="text-[#40355F] font-bold">ERR_TOPOLOGY_404</span>
            </div>
          </div>

          {/* Primary & Secondary CTAs */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <button
              onClick={() => navigate('/')}
              className="px-6 py-3 rounded-xl bg-[#8C78C0] hover:bg-[#7964AD] text-white text-xs font-bold flex items-center justify-center space-x-2 shadow-md shadow-[#8C78C0]/25 transition-all btn-interaction cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Return to TraceIQ Home</span>
            </button>

            <Link
              to="/app"
              className="px-6 py-3 rounded-xl bg-[#FFFFFF] hover:bg-[#F2EFF9] text-[#40355F] border border-[#E5E1F2] hover:border-[#C9C0E5] text-xs font-bold flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-sm"
            >
              <span>Go to Workspace</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#8C78C0]" />
            </Link>
          </div>

        </div>

      </main>

      {/* ========================================================================= */}
      {/* 404 FOOTER                                                                */}
      {/* ========================================================================= */}
      <footer className="border-t border-[#E5E1F2] bg-white/70 py-4 px-4 sm:px-8 text-center text-xs text-[#8E87A5] flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <span className="font-bold text-[#40355F]">TRACEIQ</span>
          <span>•</span>
          <span>Deterministic Architecture Intelligence Engine</span>
        </div>
        <div>
          <span>Local Session Diagnostic Mode</span>
        </div>
      </footer>

    </div>
  );
};

export default NotFoundPage;
