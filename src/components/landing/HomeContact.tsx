import React, { useState, useRef } from 'react';
import { Mail, MessageSquare, HelpCircle, Headphones, ArrowRight } from 'lucide-react';
import { HomeFAQModal } from './HomeFAQModal';
import { HomeContactModal } from './HomeContactModal';

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  isDark?: boolean;
}

// Interactive 3D Tilt Card with Pointer Spotlight
const TiltCard: React.FC<TiltCardProps> = ({ children, className = '', isDark = false }) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, px: 50, py: 50, isHovered: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;

    // Controlled 1-3 degree tilt
    const rx = ((y - centerY) / centerY) * -3;
    const ry = ((x - centerX) / centerX) * 3;
    const px = (x / rect.width) * 100;
    const py = (y / rect.height) * 100;

    setTilt({ rx, ry, px, py, isHovered: true });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, px: 50, py: 50, isHovered: false });
  };

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: `perspective(1000px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(${tilt.isHovered ? '8px' : '0px'})`,
        transition: tilt.isHovered ? 'transform 0.1s ease-out' : 'transform 0.4s ease-out',
      }}
      className={`relative overflow-hidden rounded-3xl border shadow-xl p-6 sm:p-8 flex flex-col justify-between transition-all duration-300 ${className} ${
        isDark
          ? 'bg-[#181328] border-white/[0.1] hover:border-[#8C78C0]'
          : 'bg-[#FFFFFF] border-[#C9C0E5]/60 hover:border-[#8C78C0] hover:shadow-2xl'
      }`}
    >
      {/* Subtle Pointer Spotlight illumination */}
      {tilt.isHovered && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            background: `radial-gradient(circle at ${tilt.px}% ${tilt.py}%, rgba(140, 120, 192, 0.15) 0%, transparent 65%)`,
          }}
        />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
};

interface HomeContactProps {
  isDark?: boolean;
}

export const HomeContact: React.FC<HomeContactProps> = ({ isDark = false }) => {
  const [isFAQOpen, setIsFAQOpen] = useState(false);
  const [contactModalTopic, setContactModalTopic] = useState<string | null>(null);

  return (
    <section
      id="contact"
      className={`py-24 px-4 sm:px-6 lg:px-8 transition-colors duration-300 font-sans scroll-mt-20 relative overflow-hidden ${
        isDark
          ? 'bg-gradient-to-b from-[#160F2B] via-[#100B20] to-[#0A0714] text-white'
          : 'bg-gradient-to-b from-[#D8D0EB] via-[#E5E1F2] to-[#ECE7F7] text-[#40355F]'
      }`}
    >
      {/* FAQ & Contact Modals */}
      <HomeFAQModal isOpen={isFAQOpen} onClose={() => setIsFAQOpen(false)} isDark={isDark} />

      <HomeContactModal
        isOpen={!!contactModalTopic}
        onClose={() => setContactModalTopic(null)}
        defaultTopic={contactModalTopic || 'General Inquiry'}
        isDark={isDark}
      />

      {/* Decorative Architecture Grid Matrix */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(rgba(64, 53, 95, 0.5) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="max-w-6xl mx-auto relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-xl mx-auto mb-16">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-[#FFFFFF]/90 dark:bg-[#1D1633] text-[#40355F] dark:text-[#E5E1F2] text-xs font-bold uppercase tracking-wider mb-3 border border-[#C9C0E5] dark:border-[#8C78C0]/30 shadow-2xs">
            <span>GET IN TOUCH</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-[#40355F] dark:text-white tracking-tight">
            We're here to help you build
            <br />
            safer, better software.
          </h2>
          <p className="text-xs sm:text-sm text-[#40355F]/80 dark:text-[#C9C0E5] mt-2">
            Reach out to our engineering intelligence team for guidance, support, or architecture reviews.
          </p>
        </div>

        {/* 3 Actionable 3D Light Surface Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {/* Card 1: CONTACT */}
          <TiltCard isDark={isDark}>
            <div>
              <div className="w-12 h-12 rounded-2xl bg-[#E5E1F2] dark:bg-[#251D42] text-[#8C78C0] flex items-center justify-center mb-5 shadow-xs">
                <MessageSquare className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold uppercase tracking-wide text-[#40355F] dark:text-white mb-2">
                CONTACT
              </h3>
              <p className="text-xs sm:text-sm text-[#635B7D] dark:text-[#C9C0E5] leading-relaxed mb-6">
                Have a question or want to learn more about TraceIQ?
              </p>
            </div>

            <div className="space-y-3 pt-5 border-t border-[#E5E1F2]/80 dark:border-white/[0.08] text-xs sm:text-sm">
              <a
                href="mailto:hello@traceiq.com"
                className="flex items-center space-x-2.5 text-[#40355F] dark:text-white font-semibold hover:text-[#8C78C0] transition-colors"
              >
                <Mail className="w-4 h-4 text-[#8C78C0]" />
                <span>hello@traceiq.com</span>
              </a>
              <div className="flex items-center space-x-2.5 text-[#635B7D] dark:text-[#8E87A5]">
                <svg className="w-4 h-4 fill-current text-[#8C78C0]" viewBox="0 0 24 24">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.45 1.45 0 0 0 1.45-1.45 1.46 1.46 0 0 0-1.46-1.46 1.45 1.45 0 0 0-1.45 1.46c0 .8.65 1.45 1.46 1.45m1.39 9.74v-8.37H5.07v8.37h2.78z" />
                </svg>
                <span>LinkedIn</span>
              </div>
              <button
                type="button"
                onClick={() => setContactModalTopic('General Inquiry')}
                className="flex items-center space-x-2 text-[#8C78C0] font-bold hover:underline cursor-pointer pt-1 text-xs"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Send us a message</span>
              </button>
            </div>
          </TiltCard>

          {/* Card 2: FAQ */}
          <TiltCard isDark={isDark}>
            <div>
              <div className="w-12 h-12 rounded-2xl bg-[#E5E1F2] dark:bg-[#251D42] text-[#8C78C0] flex items-center justify-center mb-5 shadow-xs">
                <HelpCircle className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold uppercase tracking-wide text-[#40355F] dark:text-white mb-2">
                FAQ
              </h3>
              <p className="text-xs sm:text-sm text-[#635B7D] dark:text-[#C9C0E5] leading-relaxed mb-6">
                Find answers to common questions about TraceIQ architecture intelligence.
              </p>
            </div>

            <div className="pt-5 border-t border-[#E5E1F2]/80 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsFAQOpen(true)}
                className="w-full py-3 px-4 rounded-xl bg-[#E5E1F2] dark:bg-[#251D42] hover:bg-[#8C78C0] dark:hover:bg-[#8C78C0] text-[#40355F] dark:text-white hover:text-white text-xs sm:text-sm font-bold flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-xs"
              >
                <span>View FAQ</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </TiltCard>

          {/* Card 3: SUPPORT */}
          <TiltCard isDark={isDark}>
            <div>
              <div className="w-12 h-12 rounded-2xl bg-[#E5E1F2] dark:bg-[#251D42] text-[#8C78C0] flex items-center justify-center mb-5 shadow-xs">
                <Headphones className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold uppercase tracking-wide text-[#40355F] dark:text-white mb-2">
                SUPPORT
              </h3>
              <p className="text-xs sm:text-sm text-[#635B7D] dark:text-[#C9C0E5] leading-relaxed mb-6">
                Need technical guidance or help analyzing your codebase?
              </p>
            </div>

            <div className="space-y-3 pt-5 border-t border-[#E5E1F2]/80 dark:border-white/[0.08] text-xs sm:text-sm">
              <a
                href="mailto:support@traceiq.com"
                className="flex items-center space-x-2.5 text-[#40355F] dark:text-white font-semibold hover:text-[#8C78C0] transition-colors"
              >
                <Mail className="w-4 h-4 text-[#8C78C0]" />
                <span>support@traceiq.com</span>
              </a>
              <div className="flex items-center space-x-2.5 text-[#635B7D] dark:text-[#8E87A5]">
                <svg className="w-4 h-4 fill-current text-[#8C78C0]" viewBox="0 0 24 24">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.45 1.45 0 0 0 1.45-1.45 1.46 1.46 0 0 0-1.46-1.46 1.45 1.45 0 0 0-1.45 1.46c0 .8.65 1.45 1.46 1.45m1.39 9.74v-8.37H5.07v8.37h2.78z" />
                </svg>
                <span>LinkedIn</span>
              </div>
              <button
                type="button"
                onClick={() => setContactModalTopic('Technical Support')}
                className="flex items-center space-x-2 text-[#8C78C0] font-bold hover:underline cursor-pointer pt-1 text-xs"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Send us a message</span>
              </button>
            </div>
          </TiltCard>
        </div>
      </div>
    </section>
  );
};

export default HomeContact;
