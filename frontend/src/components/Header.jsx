import React, { useState } from 'react';
import { Link } from '../router';
import { 
  ShieldCheck, 
  ChevronDown, 
  Settings2, 
  FileText, 
  UploadCloud, 
  Check,
  ArrowLeft
} from 'lucide-react';

const Header = ({ 
  projects = [], 
  selectedProjectId, 
  onProjectChange, 
  onManageProjects,
  onOpenReport,
  onToggleImport,
  isImportOpen
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const activeProject = projects.find(p => p.id === selectedProjectId) || projects[0];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/[0.08] bg-[#050608]/90 backdrop-blur-xl transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          
          {/* Left: Brand Identity & Return to Home */}
          <div className="flex items-center space-x-4">
            <Link to="/" className="flex items-center space-x-2.5 group cursor-pointer" title="Return to Overview">
              <div className="w-8 h-8 rounded-lg bg-[#4DA3FF]/10 border border-[#4DA3FF]/25 flex items-center justify-center text-[#4DA3FF] group-hover:border-[#4DA3FF]/50 transition-colors">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-tech-mono font-bold tracking-tight text-white text-sm">
                    TRACEIQ
                  </span>
                  <span className="text-[9px] font-tech-mono font-semibold uppercase tracking-wider text-[#4DA3FF] bg-[#4DA3FF]/10 border border-[#4DA3FF]/20 px-1.5 py-0.5 rounded">
                    WORKSPACE
                  </span>
                </div>
              </div>
            </Link>

            <div className="hidden lg:block h-4 w-px bg-white/[0.08]"></div>

            <Link
              to="/"
              className="hidden lg:flex items-center space-x-1.5 text-xs font-tech-mono text-[#737C87] hover:text-[#B8C0CA] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Overview</span>
            </Link>
          </div>

          {/* Center / Right: Project Command & Actions */}
          <div className="flex items-center space-x-2.5">
            
            {/* Project Command Selector */}
            <div className="relative">
              <button
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center space-x-2.5 px-3 py-1.5 rounded-lg bg-[#0D1014] hover:bg-[#13171F] border border-white/[0.08] hover:border-white/[0.14] transition-all text-left focus:outline-none focus:ring-1 focus:ring-[#4DA3FF] cursor-pointer"
                aria-expanded={dropdownOpen}
                aria-haspopup="listbox"
              >
                <div className="flex flex-col">
                  <span className="text-[9px] font-tech-mono text-[#737C87] uppercase tracking-wider">Architecture</span>
                  <span className="text-xs font-semibold text-[#F5F7FA] truncate max-w-[150px] sm:max-w-[200px]">
                    {activeProject ? activeProject.name : "Select Project..."}
                  </span>
                </div>
                {activeProject?.id === 1 && (
                  <span className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[9px] font-tech-mono font-medium text-[#F5B84B] bg-[#F5B84B]/10 border border-[#F5B84B]/20 rounded">
                    DEMO
                  </span>
                )}
                <ChevronDown className={`w-3.5 h-3.5 text-[#737C87] transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* Dropdown Menu */}
              {dropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setDropdownOpen(false)} 
                  />
                  <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[#080A0D] border border-white/[0.1] shadow-2xl z-50 py-1.5 overflow-hidden animate-fade-in">
                    <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between text-[10px] font-tech-mono text-[#737C87]">
                      <span>SELECT ARCHITECTURE</span>
                      <span>{projects.length} AVAILABLE</span>
                    </div>
                    <div className="max-h-64 overflow-y-auto py-1 divide-y divide-white/[0.03]">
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
                              isSelected ? 'bg-[#4DA3FF]/10 text-white' : 'text-[#B8C0CA] hover:bg-white/[0.03] hover:text-white'
                            }`}
                          >
                            <div className="truncate pr-2">
                              <div className="flex items-center space-x-1.5">
                                <span className="text-xs font-medium text-[#F5F7FA] truncate">{p.name}</span>
                                {p.id === 1 && (
                                  <span className="text-[9px] font-tech-mono px-1 py-0.2 rounded bg-[#F5B84B]/20 text-[#F5B84B]">DEMO</span>
                                )}
                              </div>
                              <span className="text-[10px] font-tech-mono text-[#737C87]">ID: #{p.id}</span>
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 text-[#4DA3FF] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="p-2 border-t border-white/[0.06] bg-white/[0.01]">
                      <button
                        onClick={() => {
                          setDropdownOpen(false);
                          onManageProjects();
                        }}
                        className="w-full py-1.5 px-2.5 rounded-lg text-xs font-tech-mono text-[#B8C0CA] hover:text-white hover:bg-white/[0.04] transition-colors flex items-center justify-center space-x-1.5 cursor-pointer"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Manage & Delete Projects</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Import Toggle Action */}
            <button
              onClick={onToggleImport}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-tech-mono transition-all btn-interaction cursor-pointer ${
                isImportOpen 
                  ? 'bg-[#4DA3FF] text-white shadow-md shadow-[#4DA3FF]/20 font-bold' 
                  : 'bg-[#0D1014] hover:bg-[#13171F] text-[#B8C0CA] hover:text-white border border-white/[0.08]'
              }`}
              title="Import Architecture (JSON or ZIP)"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Import</span>
            </button>

            {/* Risk Assessment Report Action */}
            <button
              onClick={onOpenReport}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-tech-mono bg-[#0D1014] hover:bg-[#13171F] text-[#B8C0CA] hover:text-white border border-white/[0.08] transition-all btn-interaction cursor-pointer"
              title="Open Executive Risk Assessment"
            >
              <FileText className="w-3.5 h-3.5 text-[#4DA3FF]" />
              <span className="hidden sm:inline">Report</span>
            </button>

            {/* Manage Projects Direct Trigger */}
            <button
              onClick={onManageProjects}
              className="p-2 rounded-lg bg-[#0D1014] hover:bg-[#13171F] text-[#737C87] hover:text-white border border-white/[0.08] transition-all btn-interaction cursor-pointer"
              title="Manage Projects"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>

          </div>

        </div>
      </div>
    </header>
  );
};

export default Header;
