import React, { useState } from 'react';
import { X, Trash2, Shield, AlertCircle, Layers } from 'lucide-react';
import { deleteProject } from '../services/api';

const ManageProjectsModal = ({ 
  isOpen, 
  onClose, 
  projects = [], 
  onProjectDeleted, 
  currentProjectId
}) => {
  const [deletingId, setDeletingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const handleDelete = async (projectId) => {
    setDeletingId(projectId);
    setError(null);
    try {
      await deleteProject(projectId);
      setConfirmId(null);
      if (onProjectDeleted) {
        onProjectDeleted(projectId);
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.detail || "Failed to delete project.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-fade-in font-sans">
      <div className="border border-[#E5E1F2] bg-[#FFFFFF] rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5E1F2] bg-[#F8F8F8] flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-lg bg-[#E5E1F2] text-[#8C78C0]">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#40355F]">
                Manage Architectures
              </h2>
              <p className="text-xs text-[#8E87A5]">
                Manage imported architectures or delete obsolete project topologies.
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors cursor-pointer text-[#8E87A5] hover:text-[#40355F] hover:bg-[#E5E1F2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error notice */}
        {error && (
          <div className="px-6 pt-4">
            <div className="bg-[#F2EFF9] border border-[#8C78C0]/40 text-[#40355F] px-4 py-3 rounded-xl flex items-start space-x-2 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#8C78C0]" />
              <span>{error}</span>
            </div>
          </div>
        )}

        {/* Project List */}
        <div className="p-6 overflow-y-auto flex-1 space-y-3">
          {projects.map((project) => (
            <div 
              key={project.id} 
              className={`border rounded-2xl p-4 transition-all ${
                project.id === currentProjectId 
                  ? 'border-[#8C78C0] bg-[#F2EFF9]' 
                  : 'border-[#E5E1F2] hover:border-[#C9C0E5] bg-[#FFFFFF]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="font-bold text-sm text-[#40355F]">{project.name}</h3>
                    {project.id === currentProjectId && (
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded border text-[#40355F] bg-[#E5E1F2] border-[#C9C0E5]">
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#8E87A5] mt-1">
                    ID: #{project.id} • Created: {new Date(project.created_at || Date.now()).toLocaleDateString()}
                  </p>
                </div>
                
                <div>
                  {project.id === 1 ? (
                    <div className="flex items-center text-[10px] font-bold px-2.5 py-1 rounded-md border text-[#40355F] bg-[#E5E1F2] border-[#C9C0E5]">
                      <Shield className="w-3 h-3 mr-1 text-[#8C78C0]" />
                      PROTECTED DEMO
                    </div>
                  ) : confirmId === project.id ? (
                    <div className="flex items-center space-x-2 text-xs">
                      <button
                        onClick={() => setConfirmId(null)}
                        className="px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer text-[#635B7D] bg-[#F8F8F8] hover:bg-[#E5E1F2]"
                        disabled={deletingId === project.id}
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleDelete(project.id)}
                        disabled={deletingId === project.id}
                        className="px-3 py-1.5 text-white bg-[#40355F] hover:bg-[#32294A] rounded-lg transition-colors flex items-center shadow-xs btn-interaction cursor-pointer font-bold"
                      >
                        {deletingId === project.id ? (
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin mr-1.5"></div>
                        ) : (
                          <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Confirm Delete
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmId(project.id)}
                      className="p-2 rounded-lg transition-colors cursor-pointer text-[#8E87A5] hover:text-[#40355F] hover:bg-[#E5E1F2]"
                      title="Delete Project"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Confirm deletion warning */}
              {confirmId === project.id && (
                <div className="mt-3 bg-[#F2EFF9] border border-[#8C78C0]/30 p-3 rounded-xl flex items-start space-x-2 text-xs">
                  <AlertCircle className="w-4 h-4 text-[#8C78C0] shrink-0 mt-0.5" />
                  <div className="text-[#40355F]">
                    <p className="font-bold">Permanently delete "{project.name}"?</p>
                    <p className="text-[11px] text-[#635B7D] mt-0.5">
                      Removes all graph nodes, dependencies, and risk records. This cannot be undone.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}

          {projects.length === 0 && (
            <div className="text-center py-8 text-xs text-[#8E87A5]">
              No projects found in database.
            </div>
          )}
        </div>

      </div>
    </div>
  );
};

export default ManageProjectsModal;
