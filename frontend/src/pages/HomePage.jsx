import React, { useState, useEffect } from 'react';
import { getUser, getTheme, setTheme as persistTheme } from '../services/auth';

import HomeHeader from '../components/HomeHeader';
import HomeHero from '../components/HomeHero';
import HomeDiscover from '../components/HomeDiscover';
import HomePrivacyTerms from '../components/HomePrivacyTerms';
import HomeContact from '../components/HomeContact';
import HomeFinalCTA from '../components/HomeFinalCTA';

const HomePage = () => {
  const [user, setUserState] = useState(getUser());
  const [theme, setThemeState] = useState(getTheme());
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    setUserState(getUser());
    setThemeState(getTheme());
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
  };

  const isDark = theme === 'dark';

  return (
    <div className={`min-h-screen transition-colors duration-300 font-sans selection:bg-[#8C78C0]/30 selection:text-[#40355F] relative overflow-x-hidden ${
      isDark 
        ? 'bg-[#090712] text-[#F5F3FF]' 
        : 'bg-[#F8F8F8] text-[#40355F]'
    }`}>
      
      {/* 1. Header with navigation anchors & Account Dropdown */}
      <HomeHeader
        user={user}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {/* 2. Hero Section with Interactive Canvas & Parallax */}
      <HomeHero 
        scrollY={scrollY}
        isDark={isDark}
      />

      {/* 3. Discover Section with 01-06 Feature Switching & Product Mockup */}
      <HomeDiscover 
        isDark={isDark}
      />

      {/* 4. Privacy & Terms Section with Policy Modal & 3D Shield */}
      <HomePrivacyTerms 
        isDark={isDark}
      />

      {/* 5. Contact Section with 3 Actionable Cards */}
      <HomeContact 
        isDark={isDark}
      />

      {/* 6. Final Bottom Banner CTA & Footer */}
      <HomeFinalCTA 
        isDark={isDark}
      />

    </div>
  );
};

export default HomePage;
