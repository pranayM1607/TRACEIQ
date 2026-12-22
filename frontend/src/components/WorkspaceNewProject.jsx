import React, { useState, useRef } from 'react';
import { 
  FileText, 
  FileArchive, 
  Trash2, 
  AlertCircle, 
  CheckCircle2, 
  ChevronRight, 
  Loader2,
  Sparkles
} from 'lucide-react';
import { importArchitecture, extractArchitecture, runProjectAnalysis, deleteProject } from '../services/api';

const WorkspaceNewProject = ({
  onImportSuccess,
  projects = [],
  onSelectProject,
  onProjectDeleted,
  selectedProjectId
}) => {
  const [file, setFile] = useState(null);
  const [fileType, setFileType] = useState(null); // 'json' | 'zip'
  const [projectName, setProjectName] = useState('');
  
  // Upload and Analysis state
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('');
  const [error, setError] = useState(null);

  // Deletion state
  const [deletingId, setDeletingId] = useState(null);

  const jsonInputRef = useRef(null);
  const zipInputRef = useRef(null);

  const handleJsonSelect = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setError(null);

    try {
      const text = await selected.text();
      const json = JSON.parse(text);

      if (!json.services || !Array.isArray(json.services)) {
        throw new Error("Invalid format: JSON must contain a 'services' array.");
      }
      if (!json.dependencies || !Array.isArray(json.dependencies)) {
        throw new Error("Invalid format: JSON must contain a 'dependencies' array.");
      }

      setFile(selected);
      setFileType('json');

      const inferredName = json.project?.name || selected.name.replace(/\.json$/i, '').replace(/[-_]/g, ' ');
      setProjectName(inferredName.charAt(0).toUpperCase() + inferredName.slice(1));
    } catch (err) {
      console.error("JSON validation error:", err);
      setError("Invalid JSON file. Please verify it contains 'services' and 'dependencies' arrays.");
      setFile(null);
      setFileType(null);
    }
  };

  const handleZipSelect = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setError(null);

    if (!selected.name.toLowerCase().endsWith('.zip')) {
      setError("Please select a valid ZIP archive file.");
      return;
    }

    setFile(selected);
    setFileType('zip');

    const inferredName = selected.name.replace(/\.zip$/i, '').replace(/[-_]/g, ' ');
    setProjectName(inferredName.charAt(0).toUpperCase() + inferredName.slice(1));
  };

  const handleStartAnalysis = async () => {
    if (!file || !projectName.trim() || isProcessing) return;

    setIsProcessing(true);
    setProcessingStatus('Uploading...');
    setError(null);

    try {
      let createdProject = null;

      if (fileType === 'zip') {
        setProcessingStatus('Uploading & extracting codebase...');
        // Call real ZIP extraction endpoint
        const extractRes = await extractArchitecture(file);
        
        setProcessingStatus('Analyzing architecture...');
        const importPayload = {
          project: {
            name: projectName.trim() || extractRes.project?.name || "Imported Project",
            description: extractRes.project?.description || "Imported Architecture from ZIP"
          },
          services: extractRes.services || [],
          dependencies: extractRes.dependencies || []
        };

        // Persist to database
        createdProject = await importArchitecture(importPayload);
      } else {
        setProcessingStatus('Analyzing architecture...');
        const text = await file.text();
        const json = JSON.parse(text);

        const importPayload = {
          project: {
            name: projectName.trim() || json.project?.name || "Imported Project",
            description: json.project?.description || "Imported Architecture"
          },
          services: json.services || [],
          dependencies: json.dependencies || []
        };

        // Persist to database
        createdProject = await importArchitecture(importPayload);
      }

      if (createdProject && createdProject.id) {
        setProcessingStatus('Running graph intelligence...');
        // Execute real project analysis
        await runProjectAnalysis(createdProject.id);

        setProcessingStatus('Opening workspace...');
        setTimeout(() => {
          setIsProcessing(false);
          if (onImportSuccess) {
            onImportSuccess(createdProject.id);
          }
        }, 400);
      } else {
        throw new Error("Project creation did not return a valid project ID.");
      }

    } catch (err) {
      setIsProcessing(false);
      console.error("Architecture Analysis Failure:", err);
      const detail = err.response?.data?.detail || err.message || "Unable to analyze this architecture. Please check the file and try again.";
      setError(`Analysis failed: ${detail}`);
    }
  };

  const handleDeleteProject = async (projId, e) => {
    e.stopPropagation();
    if (projId === 1) return; // protected demo
    setDeletingId(projId);
    try {
      await deleteProject(projId);
      if (onProjectDeleted) {
        onProjectDeleted(projId);
      }
    } catch (err) {
      console.error("Project Deletion Error:", err);
      setError("Failed to delete project.");
    } finally {
      setDeletingId(null);
    }
  };

  const isAnalyzeDisabled = !file || !projectName.trim() || isProcessing;

  return (
    <div className="max-w-4xl mx-auto py-4 space-y-10 animate-fade-in font-sans">
      
      {/* ===================================================================== */}
      {/* 1. HERO SECTION & UPLOAD CONTAINER                                   */}
      {/* ===================================================================== */}
      <div className="bg-[#FFFFFF] border border-[#E5E1F2] rounded-2xl p-6 sm:p-10 shadow-sm text-center">
        
        {/* Title & Subtitle */}
        <div className="max-w-xl mx-auto mb-8">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-[#E5E1F2] text-[#40355F] text-xs font-semibold mb-3 border border-[#C9C0E5]">
            <Sparkles className="w-3.5 h-3.5 text-[#8C78C0]" />
            <span>ARCHITECTURE INGESTION</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#40355F] tracking-tight mb-2">
            Add Project / Architecture
          </h1>
          <p className="text-xs sm:text-sm text-[#635B7D] leading-relaxed">
            Upload your architecture files to analyze and generate insights. Choose a structured JSON blueprint or an automated ZIP repo archive.
          </p>
        </div>

        {/* Inline Error Display */}
        {error && (
          <div className="max-w-lg mx-auto mb-6 bg-[#F2EFF9] border border-[#8C78C0]/40 text-[#40355F] p-4 rounded-xl flex items-start space-x-3 text-xs text-left shadow-2xs">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#8C78C0]" />
            <div>
              <p className="font-bold">Analysis failed</p>
              <p className="text-[#635B7D] mt-0.5">{error}</p>
            </div>
          </div>
        )}

        {/* Dual Upload Option Cards */}
        {!file && !isProcessing && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl mx-auto mb-6">
            
            {/* 1. JSON Blueprint Option */}
            <div 
              onClick={() => jsonInputRef.current?.click()}
              className="border-2 border-dashed border-[#C9C0E5] hover:border-[#8C78C0] bg-[#FAFAFC] hover:bg-[#F2EFF9] rounded-2xl p-6 transition-all duration-200 cursor-pointer flex flex-col items-center justify-between group shadow-2xs"
            >
              <input 
                type="file" 
                ref={jsonInputRef} 
                onChange={handleJsonSelect} 
                accept=".json" 
                className="hidden" 
              />
              <div className="w-12 h-12 rounded-2xl bg-[#E5E1F2] text-[#8C78C0] flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#40355F] mb-1 uppercase tracking-wide">
                  UPLOAD JSON FILE
                </h3>
                <p className="text-xs text-[#635B7D] leading-snug">
                  Direct topology with services and dependencies definitions
                </p>
              </div>
              <span className="mt-4 text-xs text-[#8C78C0] font-bold group-hover:underline flex items-center">
                <span>Select .json</span>
                <ChevronRight className="w-3 h-3 ml-0.5" />
              </span>
            </div>

            {/* 2. ZIP Archive Option */}
            <div 
              onClick={() => zipInputRef.current?.click()}
              className="border-2 border-dashed border-[#C9C0E5] hover:border-[#8C78C0] bg-[#FAFAFC] hover:bg-[#F2EFF9] rounded-2xl p-6 transition-all duration-200 cursor-pointer flex flex-col items-center justify-between group shadow-2xs"
            >
              <input 
                type="file" 
                ref={zipInputRef} 
                onChange={handleZipSelect} 
                accept=".zip" 
                className="hidden" 
              />
              <div className="w-12 h-12 rounded-2xl bg-[#E5E1F2] text-[#8C78C0] flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                <FileArchive className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#40355F] mb-1 uppercase tracking-wide">
                  UPLOAD ZIP FILE
                </h3>
                <p className="text-xs text-[#635B7D] leading-snug">
                  Automated codebase parsing & dependency extraction
                </p>
              </div>
              <span className="mt-4 text-xs text-[#8C78C0] font-bold group-hover:underline flex items-center">
                <span>Select .zip</span>
                <ChevronRight className="w-3 h-3 ml-0.5" />
              </span>
            </div>

          </div>
        )}

        {/* File Loaded State & Confirmation */}
        {file && !isProcessing && (
          <div className="max-w-xl mx-auto bg-[#FAFAFC] border border-[#C9C0E5] rounded-2xl p-6 text-left space-y-4 shadow-sm animate-fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E1F2]">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-[#E5E1F2] text-[#8C78C0] flex items-center justify-center">
                  {fileType === 'zip' ? <FileArchive className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                </div>
                <div>
                  <div className="flex items-center space-x-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#8C78C0]" />
                    <span className="text-xs font-bold text-[#40355F]">
                      File loaded successfully
                    </span>
                  </div>
                  <span className="text-xs text-[#635B7D] truncate block max-w-xs">{file.name}</span>
                </div>
              </div>
              <span className="text-xs text-[#8E87A5]">
                {(file.size / 1024).toFixed(1)} KB
              </span>
            </div>

            {/* Architecture / Project Name Input */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#635B7D] mb-1.5">
                ARCHITECTURE / PROJECT NAME
              </label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. Core Banking System"
                className="w-full bg-[#FFFFFF] border border-[#E5E1F2] focus:border-[#8C78C0] text-[#40355F] rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#8C78C0]/20"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setFileType(null);
                  setError(null);
                }}
                className="text-xs font-semibold text-[#635B7D] hover:text-[#40355F] cursor-pointer"
              >
                Change File
              </button>
              
              <button
                type="button"
                onClick={handleStartAnalysis}
                disabled={isAnalyzeDisabled}
                className="px-6 py-2.5 bg-[#8C78C0] hover:bg-[#7964AD] disabled:opacity-40 text-white text-xs font-bold rounded-xl shadow-md shadow-[#8C78C0]/25 transition-all btn-interaction cursor-pointer"
              >
                Analyze Architecture
              </button>
            </div>
          </div>
        )}

        {/* Honest Simple Processing State */}
        {isProcessing && (
          <div className="max-w-md mx-auto py-8 space-y-4 animate-fade-in">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E5E1F2] text-[#8C78C0] flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#8C78C0]" />
            </div>
            
            <div>
              <h3 className="text-sm font-bold text-[#40355F] uppercase tracking-wider">
                ANALYZING ARCHITECTURE
              </h3>
              <p className="text-xs text-[#8C78C0] font-semibold mt-1 animate-pulse">
                {processingStatus || 'Processing architecture data...'}
              </p>
            </div>
          </div>
        )}

      </div>

      {/* ===================================================================== */}
      {/* 2. EXISTING PROJECTS SECTION                                          */}
      {/* ===================================================================== */}
      <div className="bg-[#FFFFFF] border border-[#E5E1F2] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E1F2] mb-5">
          <div>
            <h2 className="text-base font-bold text-[#40355F] tracking-tight">
              Existing Projects
            </h2>
            <p className="text-xs text-[#635B7D]">
              Select an existing architecture workspace or delete obsolete records.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#8E87A5]">
            {projects.length} Architectures
          </span>
        </div>

        {/* Projects List Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAFAFC] text-[#8E87A5] border-b border-[#E5E1F2]">
              <tr>
                <th className="px-4 py-3 font-semibold uppercase">Project Name</th>
                <th className="px-4 py-3 font-semibold uppercase">Architecture ID</th>
                <th className="px-4 py-3 font-semibold uppercase">Status</th>
                <th className="px-4 py-3 font-semibold uppercase text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E1F2]">
              {projects.map((proj) => {
                const isSelected = proj.id === selectedProjectId;
                return (
                  <tr 
                    key={proj.id} 
                    onClick={() => onSelectProject(proj.id)}
                    className={`transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#F2EFF9]' : 'hover:bg-[#FAFAFC]'
                    }`}
                  >
                    <td className="px-4 py-3.5 font-bold text-[#40355F]">
                      <div className="flex items-center space-x-2">
                        <span>{proj.name}</span>
                        {proj.id === 1 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#E5E1F2] text-[#40355F] font-bold border border-[#C9C0E5]">
                            DEMO
                          </span>
                        )}
                        {isSelected && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#8C78C0] text-white font-bold">
                            ACTIVE
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[#8E87A5]">
                      #{proj.id}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-[#E5E1F2] text-[#40355F] border border-[#C9C0E5]">
                        Evaluated
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectProject(proj.id);
                          }}
                          className="px-3 py-1 bg-[#E5E1F2] hover:bg-[#8C78C0] text-[#40355F] hover:text-white rounded-lg transition-colors font-bold text-xs cursor-pointer"
                        >
                          Open
                        </button>
                        {proj.id !== 1 && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteProject(proj.id, e)}
                            disabled={deletingId === proj.id}
                            className="p-1.5 text-[#8E87A5] hover:text-[#40355F] hover:bg-[#E5E1F2] rounded-lg transition-colors cursor-pointer"
                            title="Delete Project"
                          >
                            {deletingId === proj.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {projects.length === 0 && (
                <tr>
                  <td colSpan="4" className="px-4 py-8 text-center text-[#8E87A5]">
                    No architecture projects available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

      </div>

    </div>
  );
};

export default WorkspaceNewProject;
