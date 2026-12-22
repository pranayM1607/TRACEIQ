import React from 'react';
import { Sun, Moon, ArrowRight } from 'lucide-react';

interface HomeHeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onEnterApp: () => void;
}

export const HomeHeader: React.FC<HomeHeaderProps> = ({
  theme,
  onToggleTheme,
  onEnterApp,
}) => {
  const isDark = theme === 'dark';

  const scrollToSection = (e: React.MouseEvent, sectionId: string) => {
    e.preventDefault();
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full backdrop-blur-md border-b transition-colors duration-300 font-sans ${
        isDark
          ? 'bg-[#090712]/85 border-[#40355F]/30 text-white'
          : 'bg-[#F8F8F8]/85 border-[#E5E1F2] text-[#40355F]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Left: Brand TRACEIQ */}
        <button
          onClick={(e) => scrollToSection(e, 'hero')}
          className="flex items-center space-x-2.5 group cursor-pointer border-0 bg-transparent text-left"
          title="TraceIQ — Architecture Intelligence"
        >
          <div className="w-8 h-8 rounded-xl bg-[#8C78C0] flex items-center justify-center text-white shadow-xs shadow-[#8C78C0]/30 group-hover:scale-105 transition-transform">
            <span className="font-bold text-xs tracking-wider">IQ</span>
          </div>
          <span className="font-bold tracking-tight text-base sm:text-lg uppercase">
            TRACEIQ
          </span>
        </button>

        {/* Center: Main Navigation */}
        <nav className="hidden md:flex items-center space-x-8 text-xs font-bold tracking-wider uppercase">
          <a
            href="#hero"
            onClick={(e) => scrollToSection(e, 'hero')}
            className="text-[#635B7D] dark:text-[#C9C0E5] hover:text-[#40355F] dark:hover:text-white transition-colors"
          >
            ABOUT
          </a>
          <a
            href="#discover"
            onClick={(e) => scrollToSection(e, 'discover')}
            className="text-[#635B7D] dark:text-[#C9C0E5] hover:text-[#40355F] dark:hover:text-white transition-colors"
          >
            DISCOVER
          </a>
          <a
            href="#privacy"
            onClick={(e) => scrollToSection(e, 'privacy')}
            className="text-[#635B7D] dark:text-[#C9C0E5] hover:text-[#40355F] dark:hover:text-white transition-colors"
          >
            PRIVACY & TERMS
          </a>
          <a
            href="#contact"
            onClick={(e) => scrollToSection(e, 'contact')}
            className="text-[#635B7D] dark:text-[#C9C0E5] hover:text-[#40355F] dark:hover:text-white transition-colors"
          >
            CONTACT
          </a>
        </nav>

        {/* Right: Theme Switcher & Open Workspace CTA */}
        <div className="flex items-center space-x-3">
          {/* Theme Toggle Button */}
          <button
            type="button"
            onClick={onToggleTheme}
            className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/[0.06] border-white/[0.1] text-[#C9C0E5] hover:bg-white/[0.12] hover:text-white'
                : 'bg-white border-[#E5E1F2] text-[#635B7D] hover:bg-[#F2EFF9] hover:text-[#40355F]'
            }`}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-[#8C78C0]" />}
          </button>

          {/* Primary Action Button */}
          <button
            type="button"
            onClick={onEnterApp}
            className="px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl bg-[#8C78C0] hover:bg-[#7964AD] text-white text-xs sm:text-sm font-bold flex items-center space-x-1.5 sm:space-x-2 shadow-md shadow-[#8C78C0]/25 transition-all btn-interaction cursor-pointer"
          >
            <span>Open Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};

export default HomeHeader;
