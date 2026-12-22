import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from '../routerContext';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { setUser } from '../services/auth';
import TraceIQLoader from '../components/TraceIQLoader';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const LoginPage = () => {
  const navigate = useNavigate();
  const canvasRef = useRef(null);

  // Mode: 'signup' (Create New Profile) or 'login' (Member Log in)
  const [isLoginMode, setIsLoginMode] = useState(false);

  // Form Fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // UI & Error States
  const [error, setError] = useState(null);
  const [showLoader, setShowLoader] = useState(false);

  // Subtle architectural motion canvas for the Left Panel
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationFrameId;

    let width = (canvas.width = canvas.offsetWidth);
    let height = (canvas.height = canvas.offsetHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth;
      height = canvas.height = canvas.offsetHeight;
    };
    window.addEventListener('resize', handleResize);

    // Nodes for the architecture intelligence network
    const nodeCount = 28;
    const nodes = [];
    for (let i = 0; i < nodeCount; i++) {
      nodes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        radius: Math.random() * 2 + 1.2,
        pulseOffset: Math.random() * Math.PI * 2,
        baseColor: i % 3 === 0 ? '#8C78C0' : i % 3 === 1 ? '#C9C0E5' : '#E5E1F2'
      });
    }

    let time = 0;

    const render = () => {
      time += 0.008;
      ctx.clearRect(0, 0, width, height);

      // 1. Soft moving purple ambient glow
      const glowX = width * 0.5 + Math.sin(time * 0.5) * 40;
      const glowY = height * 0.45 + Math.cos(time * 0.4) * 35;
      const ambientGlow = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, 180);
      ambientGlow.addColorStop(0, 'rgba(140, 120, 192, 0.18)');
      ambientGlow.addColorStop(0.6, 'rgba(64, 53, 95, 0.08)');
      ambientGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = ambientGlow;
      ctx.fillRect(0, 0, width, height);

      // 2. Draw thin connecting lines between nearby nodes
      for (let i = 0; i < nodes.length; i++) {
        const nodeA = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const nodeB = nodes[j];
          const dx = nodeA.x - nodeB.x;
          const dy = nodeA.y - nodeB.y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < 110) {
            const alpha = (1 - dist / 110) * 0.22;
            ctx.beginPath();
            ctx.moveTo(nodeA.x, nodeA.y);
            ctx.lineTo(nodeB.x, nodeB.y);
            ctx.strokeStyle = `rgba(140, 120, 192, ${alpha})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      }

      // 3. Draw nodes with gentle pulse illumination
      nodes.forEach((node) => {
        node.x += node.vx;
        node.y += node.vy;

        if (node.x < 0 || node.x > width) node.vx *= -1;
        if (node.y < 0 || node.y > height) node.vy *= -1;

        const pulse = (Math.sin(time * 2 + node.pulseOffset) + 1) * 0.5;
        const currentRadius = node.radius + pulse * 0.8;

        // Node core
        ctx.beginPath();
        ctx.arc(node.x, node.y, currentRadius, 0, Math.PI * 2);
        ctx.fillStyle = node.baseColor;
        ctx.globalAlpha = 0.6 + pulse * 0.4;
        ctx.fill();

        // Occasional soft halo
        if (pulse > 0.7) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, currentRadius * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(140, 120, 192, 0.15)';
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1.0;

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const trimmedFirstName = firstName.trim();
    const trimmedLastName = lastName.trim();

    // 1. First & Last name validation (for signup mode)
    if (!isLoginMode) {
      if (!trimmedFirstName) {
        setError('First name is required.');
        return;
      }
      if (!trimmedLastName) {
        setError('Last name is required.');
        return;
      }
    }

    // 2. Strict Email validation
    if (!trimmedEmail) {
      setError('Email address is required.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address (e.g., name@domain.com).');
      return;
    }

    // 3. Password validation
    if (!password) {
      setError('Password is required.');
      return;
    }
    if (password.length < 8) {
      setError('Password must contain at least 8 characters.');
      return;
    }

    // Save authentic session
    setUser({
      firstName: isLoginMode ? (trimmedFirstName || 'Architect') : trimmedFirstName,
      lastName: isLoginMode ? (trimmedLastName || 'User') : trimmedLastName,
      email: trimmedEmail
    });

    // Trigger cinematic architecture activation loader
    setShowLoader(true);
  };

  // Google / GitHub authentic notification (DO NOT fake successful login)
  const handleSocialAuth = (provider) => {
    setError(`${provider} sign-in is not configured yet.`);
  };

  const handleLoaderComplete = () => {
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#050508] text-white flex items-center justify-center p-4 sm:p-8 font-sans selection:bg-[#8C78C0]/30 selection:text-white">
      
      {/* Cinematic Architecture Activation Loader */}
      {showLoader && <TraceIQLoader onComplete={handleLoaderComplete} duration={1800} />}

      {/* Main 2-Column Responsive Layout Matching Reference B */}
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        
        {/* =================================================================== */}
        {/* LEFT COLUMN: Large Rounded Textured Visual Panel with Motion         */}
        {/* =================================================================== */}
        <div className="lg:col-span-6 w-full aspect-[4/4.5] sm:aspect-square lg:aspect-[4/4.6] rounded-[32px] relative overflow-hidden flex flex-col justify-center items-center text-center p-8 sm:p-12 border border-white/[0.06] shadow-2xl">
          
          {/* Deep Purple Atmosphere Background */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#1E1238] via-[#110A22] to-[#080512]"></div>
          
          {/* Subtle Radial Purple Ambient Vignette */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-[#8C78C0]/20 rounded-full blur-3xl pointer-events-none"></div>

          {/* Living Architecture Intelligence Canvas */}
          <canvas
            ref={canvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Micro dot grid texture */}
          <div 
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(rgba(201, 192, 229, 0.4) 1px, transparent 1px)',
              backgroundSize: '24px 24px'
            }}
          />

          {/* Centered Brand Identity Surface (ONLY TRACE IQ + Mission) */}
          <div className="relative z-10 max-w-sm space-y-6 animate-fade-in">
            
            {/* Top Tag: ● TRACE IQ */}
            <div className="inline-flex items-center space-x-2 text-white/90 text-xs sm:text-sm font-bold tracking-[0.2em] uppercase">
              <span className="w-2.5 h-2.5 rounded-full bg-white inline-block"></span>
              <span>TRACE IQ</span>
            </div>

            {/* Main Brand Title */}
            <h1 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight">
              TraceIQ
            </h1>

            {/* Clear Mission Statement */}
            <p className="text-xs sm:text-sm text-[#C9C0E5]/80 leading-relaxed max-w-xs mx-auto">
              Engineering Intelligence Platform for Architecture Risk Analysis and Resilience.
            </p>

          </div>

          {/* Subtle bottom accent line */}
          <div className="absolute bottom-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-[#8C78C0]/30 to-transparent"></div>
        </div>

        {/* =================================================================== */}
        {/* RIGHT COLUMN: Authentication Form                                   */}
        {/* =================================================================== */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto py-4 px-2 sm:px-6">
          
          {/* Header */}
          <div className="mb-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {isLoginMode ? 'Welcome Back' : 'Create New Profile'}
            </h2>
            <p className="text-xs sm:text-sm text-[#8E87A5] mt-1.5">
              {isLoginMode 
                ? 'Sign in to access your architecture workspace.' 
                : 'Input your basic details to begin the journey.'}
            </p>
          </div>

          {/* Social Auth Buttons with Official Icons */}
          <div className="grid grid-cols-2 gap-3 mb-6">
            <button
              type="button"
              onClick={() => handleSocialAuth('Google')}
              className="flex items-center justify-center space-x-2.5 py-3 px-4 rounded-xl bg-[#121216] hover:bg-[#1C1C22] border border-white/[0.08] hover:border-white/[0.2] transition-all text-xs font-semibold text-white/90 cursor-pointer shadow-xs active:scale-98"
            >
              {/* Official Google G Logo */}
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Google</span>
            </button>

            <button
              type="button"
              onClick={() => handleSocialAuth('Github')}
              className="flex items-center justify-center space-x-2.5 py-3 px-4 rounded-xl bg-[#121216] hover:bg-[#1C1C22] border border-white/[0.08] hover:border-white/[0.2] transition-all text-xs font-semibold text-white/90 cursor-pointer shadow-xs active:scale-98"
            >
              {/* Official GitHub Octocat Logo */}
              <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24">
                <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              <span>Github</span>
            </button>
          </div>

          {/* OR Divider */}
          <div className="flex items-center my-5">
            <div className="flex-1 h-px bg-white/[0.08]"></div>
            <span className="px-3 text-[10px] uppercase font-bold text-[#8E87A5] tracking-wider">OR</span>
            <div className="flex-1 h-px bg-white/[0.08]"></div>
          </div>

          {/* Inline Validation / Status Alert in TraceIQ Purple Palette */}
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-[#1D172E] border border-[#8C78C0]/60 text-[#E5E1F2] text-xs flex items-start space-x-2 animate-fade-in shadow-xs">
              <AlertCircle className="w-4 h-4 text-[#C9C0E5] shrink-0 mt-0.5" />
              <span className="leading-snug">{error}</span>
            </div>
          )}

          {/* Primary Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            
            {/* First & Last Name row (in Signup mode) */}
            {!isLoginMode && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-white/80 mb-1.5">
                    First Name <span className="text-[#8C78C0]">*</span>
                  </label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Jane"
                    className="w-full bg-[#121216] border border-white/[0.08] focus:border-[#8C78C0] text-white rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#8C78C0]/40 transition-all placeholder:text-[#635B7D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-white/80 mb-1.5">
                    Last Name <span className="text-[#8C78C0]">*</span>
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Doe"
                    className="w-full bg-[#121216] border border-white/[0.08] focus:border-[#8C78C0] text-white rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#8C78C0]/40 transition-all placeholder:text-[#635B7D]"
                  />
                </div>
              </div>
            )}

            {/* Email */}
            <div>
              <label className="block text-xs font-semibold text-white/80 mb-1.5">
                Email <span className="text-[#8C78C0]">*</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@traceiq.com"
                className="w-full bg-[#121216] border border-white/[0.08] focus:border-[#8C78C0] text-white rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#8C78C0]/40 transition-all placeholder:text-[#635B7D]"
              />
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-white/80 mb-1.5">
                Password <span className="text-[#8C78C0]">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="••••••••"
                  className="w-full bg-[#121216] border border-white/[0.08] focus:border-[#8C78C0] text-white rounded-xl pl-3.5 pr-10 py-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#8C78C0]/40 transition-all placeholder:text-[#635B7D]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8E87A5] hover:text-white transition-colors cursor-pointer"
                  tabIndex={-1}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-[#8E87A5] mt-1.5">
                Requires at least 8 symbols.
              </p>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              className="w-full py-3 px-4 rounded-xl bg-white hover:bg-white/90 text-black text-xs font-bold transition-all shadow-lg hover:shadow-white/10 btn-interaction cursor-pointer mt-4"
            >
              {isLoginMode ? 'Sign In' : 'Create Account'}
            </button>

          </form>

          {/* Bottom Switch Link */}
          <div className="text-center mt-6 text-xs text-[#8E87A5]">
            {isLoginMode ? (
              <span>
                Don't have a profile?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setIsLoginMode(false);
                    setError(null);
                  }}
                  className="text-white hover:text-[#C9C0E5] font-semibold underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Create account
                </button>
              </span>
            ) : (
              <span>
                Member of the team?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setIsLoginMode(true);
                    setError(null);
                  }}
                  className="text-white hover:text-[#C9C0E5] font-semibold underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Log in
                </button>
              </span>
            )}
          </div>

        </div>

      </div>

    </div>
  );
};

export default LoginPage;
