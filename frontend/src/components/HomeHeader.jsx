import React, { useState, useRef, useEffect } from 'react';
import { Link } from '../router';
import { useNavigate } from '../routerContext';
import { Sun, Moon, LogOut, ShieldCheck } from 'lucide-react';
import { logout } from '../services/auth';

const HomeHeader = ({ user, theme, onToggleTheme }) => {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSignOut = () => {
    setMenuOpen(false);
    logout();
    navigate('/login');
  };

  const scrollToSection = (e, sectionId) => {
    e.preventDefault();
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className={`sticky top-0 z-40 w-full backdrop-blur-md border-b transition-colors duration-300 font-sans ${
      isDark 
        ? 'bg-[#090712]/85 border-[#40355F]/30 text-white' 
        : 'bg-[#F8F8F8]/85 border-[#E5E1F2] text-[#40355F]'
    }`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Left: Brand TRACEIQ */}
        <Link to="/" className="flex items-center space-x-2.5 group cursor-pointer">
          <div className="w-8 h-8 rounded-xl bg-[#8C78C0] flex items-center justify-center text-white shadow-xs shadow-[#8C78C0]/30 group-hover:scale-105 transition-transform">
            <span className="font-bold text-xs tracking-wider">IQ</span>
          </div>
          <span className="font-bold tracking-tight text-base sm:text-lg uppercase">
            TRACEIQ
          </span>
        </Link>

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

        {/* Right: Account Avatar with Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#8C78C0] hover:bg-[#7964AD] text-white font-bold text-xs sm:text-sm flex items-center justify-center shadow-md shadow-[#8C78C0]/25 transition-transform hover:scale-105 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#8C78C0]/40"
            aria-label="User Account Menu"
            aria-expanded={menuOpen}
          >
            {user?.initials || 'PP'}
          </button>

          {/* Dropdown Menu */}
          {menuOpen && (
            <div className={`absolute right-0 mt-3 w-64 rounded-2xl border shadow-2xl p-2 z-50 animate-fade-in font-sans ${
              isDark 
                ? 'bg-[#141022] border-[#40355F] text-[#F5F3FF]' 
                : 'bg-[#FFFFFF] border-[#E5E1F2] text-[#40355F]'
            }`}>
              
              {/* User Email Strip */}
              <div className="px-3 py-2.5 mb-1 rounded-xl bg-[#E5E1F2]/30 dark:bg-white/[0.04]">
                <div className="text-[10px] uppercase font-bold text-[#8E87A5] tracking-wider">
                  Signed in as
                </div>
                <div className="text-xs font-bold truncate mt-0.5">
                  {user?.email || 'pranav@example.com'}
                </div>
              </div>

              {/* Theme Switcher Toggle */}
              <button
                onClick={() => {
                  onToggleTheme();
                }}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                  isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-[#F2EFF9]'
                }`}
              >
                <span className="flex items-center space-x-2">
                  {isDark ? <Moon className="w-4 h-4 text-[#C9C0E5]" /> : <Sun className="w-4 h-4 text-[#8C78C0]" />}
                  <span>{isDark ? 'Dark Theme' : 'Light Theme'}</span>
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#8C78C0]/20 text-[#8C78C0]">
                  TOGGLE
                </span>
              </button>

              <div className="h-px bg-[#E5E1F2] dark:bg-white/[0.08] my-1.5"></div>

              {/* Workspace Navigation */}
              <Link
                to="/app"
                onClick={() => setMenuOpen(false)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center space-x-2 transition-colors cursor-pointer ${
                  isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-[#F2EFF9]'
                }`}
              >
                <ShieldCheck className="w-4 h-4 text-[#8C78C0]" />
                <span>Go to Workspace</span>
              </Link>

              {/* Sign Out */}
              <button
                onClick={handleSignOut}
                className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-2 transition-colors cursor-pointer text-left ${
                  isDark ? 'hover:bg-white/[0.06] text-[#E5E1F2]' : 'hover:bg-[#F2EFF9] text-[#40355F]'
                }`}
              >
                <LogOut className="w-4 h-4 text-[#8C78C0]" />
                <span>Sign Out</span>
              </button>

            </div>
          )}
        </div>

      </div>
    </header>
  );
};

export default HomeHeader;
