import React, { useState, useRef, useEffect } from 'react';
import { 
  PlusCircle, 
  Layers, 
  Award, 
  AlertTriangle, 
  ShieldCheck, 
  Compass, 
  Server, 
  LogOut, 
  UserPlus, 
  MoreVertical,
  X
} from 'lucide-react';
import { Link } from '../router';
import { useNavigate } from '../routerContext';
import { getUser, logout } from '../services/auth';

const NAV_ITEMS = [
  { id: '00-new-project', number: '00', label: 'NEW PROJECT', icon: PlusCircle, highlight: true },
  { id: '01-architecture', number: '01', label: 'ARCHITECTURE', icon: Layers },
  { id: '02-quality', number: '02', label: 'QUALITY', icon: Award },
  { id: '03-risk', number: '03', label: 'RISK & TRIAGE', icon: AlertTriangle },
  { id: '04-resilience', number: '04', label: 'RESILIENCE SIMULATOR', icon: ShieldCheck },
  { id: '05-decisions', number: '05', label: 'DECISION CENTER', icon: Compass },
  { id: '06-inventory', number: '06', label: 'NODES & IMPACT', icon: Server }
];

const WorkspaceSidebar = ({
  activeSection = '01-architecture',
  onSelectSection,
  projects = [],
  selectedProjectId,
  onSelectProject,
  isOpen = false,
  onCloseMobile
}) => {
  const navigate = useNavigate();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef(null);

  // Close account menu on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const user = getUser();

  const handleAccountAction = () => {
    setAccountMenuOpen(false);
    logout();
    navigate('/login');
  };

  return (
    <aside
      className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-[#FFFFFF] border-r border-[#E5E1F2] flex flex-col justify-between transition-transform duration-300 ease-in-out font-sans ${
        isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      }`}
    >
      
      {/* Top Brand & Navigation Header */}
      <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
        
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-[#E5E1F2] flex items-center justify-between">
          <Link to="/" className="flex items-center space-x-2.5 group">
            <div className="w-8 h-8 rounded-xl bg-[#8C78C0] flex items-center justify-center shadow-xs shadow-[#8C78C0]/30 group-hover:scale-105 transition-transform">
              <span className="font-bold text-white text-xs tracking-wider">IQ</span>
            </div>
            <div>
              <div className="text-xs font-bold text-[#40355F] tracking-wider uppercase">
                TRACEIQ WORKSPACE
              </div>
            </div>
          </Link>

          {/* Mobile close button */}
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-[#635B7D] hover:bg-[#F2EFF9] transition-colors cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 00 to 06 Navigation Sections */}
        <div className="px-3 py-4 space-y-1">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-[#8E87A5]">
            WORKSPACE SECTIONS
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectSection(item.id);
                  if (onCloseMobile) onCloseMobile();
                }}
                className={`w-full px-3 py-2.5 rounded-xl text-xs flex items-center justify-between transition-all cursor-pointer text-left ${
                  isActive
                    ? 'bg-[#E5E1F2] text-[#40355F] font-bold border border-[#C9C0E5] shadow-2xs'
                    : item.highlight
                    ? 'text-[#40355F] hover:bg-[#F2EFF9] font-semibold border border-dashed border-[#8C78C0]/40'
                    : 'text-[#635B7D] hover:bg-[#F8F8F8] hover:text-[#40355F] border border-transparent'
                }`}
              >
                <div className="flex items-center space-x-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#40355F]' : item.highlight ? 'text-[#8C78C0]' : 'text-[#8E87A5]'}`} />
                  <span className="truncate">{item.label}</span>
                </div>
                <span className={`text-[10px] shrink-0 ml-1 ${isActive ? 'text-[#40355F] font-bold' : 'text-[#8E87A5]'}`}>
                  {item.number}
                </span>
              </button>
            );
          })}
        </div>

        {/* RECENT PROJECTS List */}
        <div className="px-3 py-3 border-t border-[#E5E1F2] flex-1">
          <div className="px-3 pb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#8E87A5]">
            <span>RECENT PROJECTS</span>
            <span>{projects.length}</span>
          </div>

          <div className="space-y-1 max-h-48 overflow-y-auto">
            {projects.map((proj) => {
              const isSelected = proj.id === selectedProjectId;
              return (
                <button
                  key={proj.id}
                  onClick={() => {
                    onSelectProject(proj.id);
                    if (onCloseMobile) onCloseMobile();
                  }}
                  className={`w-full px-3 py-2 rounded-lg text-xs text-left transition-all flex items-center justify-between cursor-pointer truncate ${
                    isSelected
                      ? 'bg-[#F2EFF9] text-[#40355F] font-bold border border-[#C9C0E5]'
                      : 'text-[#635B7D] hover:bg-[#F8F8F8] hover:text-[#40355F]'
                  }`}
                >
                  <span className="truncate pr-1">{proj.name}</span>
                  {proj.id === 1 && (
                    <span className="text-[9px] px-1 py-0.2 rounded bg-[#E5E1F2] text-[#40355F] font-bold shrink-0">
                      DEMO
                    </span>
                  )}
                </button>
              );
            })}

            {projects.length === 0 && (
              <div className="px-3 py-2 text-xs text-[#8E87A5] italic">
                No projects yet
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Bottom Account Avatar & Popup Menu */}
      <div className="p-3 border-t border-[#E5E1F2] bg-[#FFFFFF] relative" ref={accountMenuRef}>
        
        {/* Account Button Trigger */}
        <button
          onClick={() => setAccountMenuOpen(!accountMenuOpen)}
          className="w-full flex items-center justify-between p-2 rounded-xl bg-[#F8F8F8] hover:bg-[#F2EFF9] border border-[#E5E1F2] hover:border-[#C9C0E5] transition-all cursor-pointer text-left shadow-2xs"
          aria-expanded={accountMenuOpen}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#E5E1F2] border border-[#C9C0E5] text-[#40355F] font-bold text-xs flex items-center justify-center shrink-0">
              {user?.initials || 'PR'}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#40355F] truncate">
                {user?.firstName} {user?.lastName}
              </div>
              <div className="text-[10px] text-[#8E87A5] truncate">
                {user?.email || 'Lead Architect'}
              </div>
            </div>
          </div>
          <MoreVertical className="w-3.5 h-3.5 text-[#8E87A5] shrink-0" />
        </button>

        {/* Account Popup Menu */}
        {accountMenuOpen && (
          <div className="absolute bottom-16 left-3 right-3 rounded-xl bg-[#FFFFFF] border border-[#E5E1F2] shadow-xl py-1 z-50 animate-fade-in divide-y divide-[#F2EFF9]">
            <div className="px-3 py-2 text-[10px] font-bold text-[#8E87A5]">
              WORKSPACE ACCOUNT
            </div>
            <div className="py-1">
              <button
                onClick={() => handleAccountAction()}
                className="w-full px-3 py-2 text-xs text-[#40355F] hover:bg-[#F2EFF9] flex items-center space-x-2 transition-colors cursor-pointer text-left"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#8C78C0]" />
                <span>Add New Account</span>
              </button>
              <button
                onClick={() => handleAccountAction()}
                className="w-full px-3 py-2 text-xs font-bold text-[#40355F] hover:bg-[#F2EFF9] flex items-center space-x-2 transition-colors cursor-pointer text-left"
              >
                <LogOut className="w-3.5 h-3.5 text-[#8C78C0]" />
                <span>Log Out</span>
              </button>
            </div>
          </div>
        )}

      </div>

    </aside>
  );
};

export default WorkspaceSidebar;
