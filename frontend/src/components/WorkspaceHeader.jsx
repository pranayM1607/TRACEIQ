import React, { useState, useRef, useEffect } from 'react';
import { 
  ChevronDown, 
  Check, 
  Menu, 
  FileText, 
  UploadCloud, 
  RotateCw,
  LogOut,
  User
} from 'lucide-react';
import { useNavigate } from '../routerContext';
import { getUser, logout } from '../services/auth';

const WorkspaceHeader = ({
  projects = [],
  selectedProjectId,
  onProjectChange,
  onOpenReport,
  onToggleNewProject,
  isAnalyzing,
  onRunAnalysis,
  onToggleMobileSidebar
}) => {
  const navigate = useNavigate();
  const user = getUser();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const dropdownRef = useRef(null);
  const accountRef = useRef(null);

  const activeProject = projects.find(p => p.id === selectedProjectId) || projects[0];

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSignOut = () => {
    setAccountMenuOpen(false);
    logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-30 w-full bg-[#FFFFFF]/90 backdrop-blur-md border-b border-[#E5E1F2] px-4 sm:px-8 h-16 flex items-center justify-between transition-all font-sans">
      
      {/* Left: Mobile Toggle & Workspace Title / Project Selector */}
      <div className="flex items-center space-x-3 sm:space-x-4">
        {/* Mobile menu hamburger */}
        <button
          onClick={onToggleMobileSidebar}
          className="lg:hidden p-2 rounded-lg text-[#635B7D] hover:bg-[#F2EFF9] transition-colors cursor-pointer"
          aria-label="Toggle sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Project Selector Trigger */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center space-x-2.5 px-3 py-1.5 rounded-xl bg-[#F8F8F8] hover:bg-[#F2EFF9] border border-[#E5E1F2] hover:border-[#C9C0E5] transition-all text-left cursor-pointer group shadow-2xs"
            aria-expanded={dropdownOpen}
          >
            <div className="flex flex-col">
              <span className="text-[9px] font-bold text-[#8E87A5] uppercase tracking-wider">
                CURRENT ARCHITECTURE
              </span>
              <div className="flex items-center space-x-1.5">
                <span className="text-xs sm:text-sm font-bold text-[#40355F] truncate max-w-[140px] sm:max-w-[240px]">
                  {activeProject ? activeProject.name : "Select Project..."}
                </span>
                {activeProject?.id === 1 && (
                  <span className="text-[9px] text-[#40355F] bg-[#E5E1F2] border border-[#C9C0E5] px-1 rounded font-bold">
                    DEMO
                  </span>
                )}
              </div>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 text-[#8E87A5] transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Project Switcher Dropdown */}
          {dropdownOpen && (
            <div className="absolute left-0 mt-2 w-72 rounded-xl bg-[#FFFFFF] border border-[#E5E1F2] shadow-xl z-50 py-1.5 overflow-hidden animate-fade-in">
              <div className="px-3 py-2 border-b border-[#E5E1F2] flex items-center justify-between text-[10px] font-bold text-[#8E87A5] uppercase">
                <span>SELECT ARCHITECTURE</span>
                <span>{projects.length} AVAILABLE</span>
              </div>
              <div className="max-h-64 overflow-y-auto py-1 divide-y divide-[#F2EFF9]">
                {projects.map((p) => {
                  const isSelected = p.id === selectedProjectId;
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        onProjectChange(p.id);
                        setDropdownOpen(false);
                      }}
                      className={`w-full px-3 py-2.5 text-left flex items-center justify-between transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#E5E1F2] text-[#40355F] font-bold' : 'text-[#635B7D] hover:bg-[#F8F8F8] hover:text-[#40355F]'
                      }`}
                    >
                      <div className="truncate pr-2">
                        <div className="flex items-center space-x-1.5">
                          <span className="text-xs font-semibold text-[#40355F] truncate">{p.name}</span>
                          {p.id === 1 && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-[#E5E1F2] text-[#40355F] font-bold">DEMO</span>
                          )}
                        </div>
                        <span className="text-[10px] text-[#8E87A5]">ID: #{p.id}</span>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#8C78C0] shrink-0" />}
                    </button>
                  );
                })}
              </div>
              <div className="p-2 border-t border-[#E5E1F2] bg-[#F8F8F8]">
                <button
                  onClick={() => {
                    setDropdownOpen(false);
                    onToggleNewProject();
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg text-xs text-[#8C78C0] hover:bg-[#E5E1F2] transition-colors flex items-center justify-center space-x-1.5 cursor-pointer font-bold"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Add New Architecture</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Status Indicator */}
        <div className="hidden md:flex items-center space-x-2 text-xs font-semibold text-[#635B7D] pl-2 border-l border-[#E5E1F2]">
          <span className="w-2 h-2 rounded-full bg-[#8C78C0] animate-pulse"></span>
          <span>Evaluated</span>
        </div>
      </div>

      {/* Right: Clean Header Actions */}
      <div className="flex items-center space-x-2 sm:space-x-3">
        
        {/* Re-Analyze Quick Action */}
        <button
          onClick={onRunAnalysis}
          disabled={isAnalyzing}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#FFFFFF] hover:bg-[#F2EFF9] text-[#40355F] border border-[#E5E1F2] hover:border-[#C9C0E5] text-xs font-semibold transition-all shadow-2xs btn-interaction cursor-pointer disabled:opacity-50"
          title="Re-run Graph Intelligence"
        >
          <RotateCw className={`w-3.5 h-3.5 text-[#8C78C0] ${isAnalyzing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{isAnalyzing ? 'Analyzing...' : 'Re-Analyze'}</span>
        </button>

        {/* Executive Report Modal Trigger */}
        <button
          onClick={onOpenReport}
          className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-[#8C78C0] hover:bg-[#7964AD] text-white text-xs font-bold transition-all shadow-xs shadow-[#8C78C0]/20 btn-interaction cursor-pointer"
          title="Open Risk Assessment Report"
        >
          <FileText className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Executive Report</span>
        </button>

        {/* Functional Top-Right Account Avatar with Dropdown */}
        <div className="relative" ref={accountRef}>
          <button
            onClick={() => setAccountMenuOpen(!accountMenuOpen)}
            className="w-8 h-8 rounded-full bg-[#E5E1F2] hover:bg-[#C9C0E5] border border-[#C9C0E5] text-[#40355F] font-bold text-xs flex items-center justify-center shadow-2xs transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#8C78C0]/30"
            aria-label="Account Menu"
            aria-expanded={accountMenuOpen}
          >
            {user?.initials || 'PR'}
          </button>

          {/* Account Dropdown */}
          {accountMenuOpen && (
            <div className="absolute right-0 mt-2 w-48 rounded-xl bg-[#FFFFFF] border border-[#E5E1F2] shadow-xl z-50 py-1.5 overflow-hidden animate-fade-in divide-y divide-[#F2EFF9]">
              <div className="px-3 py-2">
                <div className="text-xs font-bold text-[#40355F] truncate">{user?.firstName} {user?.lastName}</div>
                <div className="text-[10px] text-[#8E87A5] truncate">{user?.email || 'Lead Architect'}</div>
              </div>
              <div className="py-1">
                <button
                  onClick={() => {
                    setAccountMenuOpen(false);
                    navigate('/');
                  }}
                  className="w-full px-3 py-2 text-xs text-[#40355F] hover:bg-[#F2EFF9] flex items-center space-x-2 transition-colors cursor-pointer text-left"
                >
                  <User className="w-3.5 h-3.5 text-[#8C78C0]" />
                  <span>Home Overview</span>
                </button>
                <button
                  onClick={handleSignOut}
                  className="w-full px-3 py-2 text-xs font-bold text-[#40355F] hover:bg-[#F2EFF9] flex items-center space-x-2 transition-colors cursor-pointer text-left"
                >
                  <LogOut className="w-3.5 h-3.5 text-[#8C78C0]" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>

      </div>

    </header>
  );
};

export default WorkspaceHeader;
