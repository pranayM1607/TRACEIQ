import React, { useState, useEffect } from 'react';
import {
  getTheme,
  setTheme as persistTheme,
} from '../../services/landingSession';

import { HomeHeader } from './HomeHeader';
import { HomeHero } from './HomeHero';
import { HomeDiscover } from './HomeDiscover';
import { HomePrivacyTerms } from './HomePrivacyTerms';
import { HomeContact } from './HomeContact';
import { HomeFinalCTA } from './HomeFinalCTA';

interface LandingPageProps {
  onEnterApp: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterApp }) => {
  const [theme, setThemeState] = useState<'light' | 'dark'>(getTheme());
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const initialTheme = getTheme();
    setThemeState(initialTheme);
    if (initialTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setScrollY(window.scrollY);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleToggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setThemeState(newTheme);
    persistTheme(newTheme);
    if (newTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const isDark = theme === 'dark';

  return (
    <div
      className={`min-h-screen transition-colors duration-300 font-sans selection:bg-[#8C78C0]/30 selection:text-[#40355F] relative ${
        isDark ? 'bg-[#090712] text-[#F5F3FF]' : 'bg-[#F8F8F8] text-[#40355F]'
      }`}
    >
      {/* 1. Header with navigation anchors, theme toggle & workspace CTA */}
      <HomeHeader
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onEnterApp={onEnterApp}
      />

      {/* 2. Hero Section with Interactive Canvas & Parallax */}
      <HomeHero scrollY={scrollY} isDark={isDark} onEnterApp={onEnterApp} />

      {/* 3. Discover Section with 01-06 Feature Switching & Product Mockup */}
      <HomeDiscover isDark={isDark} />

      {/* 4. Privacy & Terms Section with Policy Modal & 3D Shield */}
      <HomePrivacyTerms isDark={isDark} />

      {/* 5. Contact Section with 3 Actionable Cards */}
      <HomeContact isDark={isDark} />

      {/* 6. Final Bottom Banner CTA & Footer */}
      <HomeFinalCTA isDark={isDark} onEnterApp={onEnterApp} />
    </div>
  );
};

export default LandingPage;
