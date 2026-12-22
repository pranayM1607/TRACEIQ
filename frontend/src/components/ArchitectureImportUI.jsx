import React, { useState, useRef } from 'react';
import { 
  Upload, 
  FileJson, 
  FileArchive, 
  CheckCircle, 
  AlertCircle, 
  CheckSquare,
  Terminal
} from 'lucide-react';
import { importArchitecture, extractArchitecture } from '../services/api';

const ArchitectureImportUI = ({ onImportComplete, isOpen = true }) => {
  const [uploadMode, setUploadMode] = useState('json');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractingStep, setExtractingStep] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const resetState = () => {
    setFile(null);
    setPreview(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleModeChange = (mode) => {
    setUploadMode(mode);
    resetState();
  };

  const handleJsonUpload = (selectedFile) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target.result);
        if (!json.project || !json.project.name) throw new Error("Missing project.name");
        if (!json.services || !Array.isArray(json.services)) throw new Error("Missing services array");
        if (!json.dependencies || !Array.isArray(json.dependencies)) throw new Error("Missing dependencies array");

        setPreview({
          name: json.project.name,
          serviceCount: json.services.length,
          dependencyCount: json.dependencies.length,
          services: json.services,
          rawData: json,
          isExtracted: false
        });
      } catch (err) {
        setError("Invalid JSON schema: " + err.message);
      }
    };
    reader.onerror = () => setError("Failed to read JSON file");
    reader.readAsText(selectedFile);
  };

  const handleZipUpload = async (selectedFile) => {
    setIsExtracting(true);
    setExtractingStep(1);

    const stepInterval = setInterval(() => {
      setExtractingStep(prev => (prev < 4 ? prev + 1 : prev));
    }, 400);

    try {
      const result = await extractArchitecture(selectedFile);
      clearInterval(stepInterval);
      
      let high = 0, medium = 0, low = 0;
      const processMeta = (meta) => {
        if (!meta) return;
        if (meta.confidence === 'HIGH') high++;
        else if (meta.confidence === 'MEDIUM') medium++;
        else if (meta.confidence === 'LOW') low++;
      };
      
      result.services?.forEach(s => processMeta(s.metadata));
      result.dependencies?.forEach(d => processMeta(d.metadata));

      const techs = new Set();
      result.services?.forEach(s => {
        if (s.technology) techs.add(s.technology);
      });

      setPreview({
        name: result.project.name,
        serviceCount: result.services.length,
        dependencyCount: result.dependencies.length,
        services: result.services,
        dependencies: result.dependencies,
        confidence: { HIGH: high, MEDIUM: medium, LOW: low },
        technologies: Array.from(techs),
        rawData: result,
        isExtracted: true
      });
    } catch (err) {
      clearInterval(stepInterval);
      setError(err.response?.data?.detail || "Archive extraction failed");
    } finally {
      setIsExtracting(false);
      setExtractingStep(0);
    }
  };

  const processSelectedFile = (selectedFile) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    setError(null);
    setPreview(null);

    if (uploadMode === 'json') {
      handleJsonUpload(selectedFile);
    } else {
      handleZipUpload(selectedFile);
    }
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    processSelectedFile(selectedFile);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleAnalyze = async () => {
    if (!preview || !preview.rawData) return;
    setIsImporting(true);
    setError(null);
    try {
      const result = await importArchitecture(preview.rawData);
      resetState();
      if (onImportComplete) {
        onImportComplete(result.id);
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.detail || "Failed to import architecture.");
    } finally {
      setIsImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="rounded-2xl bg-[#080A0D] border border-white/[0.08] p-6 mb-8 overflow-hidden">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.06] mb-5 gap-3">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl bg-[#4DA3FF]/10 text-[#4DA3FF] border border-[#4DA3FF]/20">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              Architecture Ingestion & Onboarding
            </h3>
            <p className="text-xs text-[#B8C0CA]">
              Import structured JSON topology or auto-extract microservices from project archives (docker-compose, manifests, repos).
            </p>
          </div>
        </div>

        {/* Mode Selector Tabs */}
        <div className="flex bg-[#050608] p-1 rounded-xl border border-white/[0.06] text-xs font-tech-mono">
          <button
            className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
              uploadMode === 'json' ? 'bg-[#4DA3FF] text-white shadow-md font-bold' : 'text-[#737C87] hover:text-white'
            }`}
            onClick={() => handleModeChange('json')}
          >
            <div className="flex items-center space-x-1.5">
              <FileJson className="w-3.5 h-3.5" />
              <span>JSON Schema</span>
            </div>
          </button>
          <button
            className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
              uploadMode === 'zip' ? 'bg-[#4DA3FF] text-white shadow-md font-bold' : 'text-[#737C87] hover:text-white'
            }`}
            onClick={() => handleModeChange('zip')}
          >
            <div className="flex items-center space-x-1.5">
              <FileArchive className="w-3.5 h-3.5" />
              <span>Auto-Extract (ZIP)</span>
            </div>
          </button>
        </div>
      </div>

      {/* Upload Zone */}
      <div className="space-y-4">
        
        {/* Dropzone trigger with dragover interaction */}
        <div 
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-2xl p-6 bg-[#050608]/70 text-center transition-all ${
            isDragging 
              ? 'border-[#4DA3FF] bg-[#4DA3FF]/5 scale-[1.005]' 
              : 'border-white/[0.1] hover:border-white/[0.25]'
          }`}
        >
          <input
            type="file"
            accept={uploadMode === 'json' ? ".json" : ".zip"}
            onChange={handleFileChange}
            ref={fileInputRef}
            className="hidden"
            id="architecture-upload-input"
          />
          <label
            htmlFor="architecture-upload-input"
            className="cursor-pointer flex flex-col items-center justify-center space-y-2.5"
          >
            <div className="w-12 h-12 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center text-[#4DA3FF]">
              {uploadMode === 'json' ? <FileJson className="w-6 h-6" /> : <FileArchive className="w-6 h-6" />}
            </div>
            
            <div>
              <span className="text-xs font-tech-mono font-bold text-white block">
                {file ? file.name : `Select or drop ${uploadMode.toUpperCase()} archive`}
              </span>
              <span className="text-[11px] font-tech-mono text-[#737C87]">
                {uploadMode === 'json' ? 'Standard TraceIQ Architecture JSON blueprint' : 'Parses docker-compose.yml, package.json, requirements.txt'}
              </span>
            </div>
          </label>
        </div>

        {/* Extraction in progress simulated telemetry */}
        {isExtracting && (
          <div className="rounded-xl bg-[#050608] border border-[#4DA3FF]/30 p-4 text-xs font-tech-mono space-y-2 animate-fade-in">
            <div className="flex items-center justify-between text-[#4DA3FF]">
              <span className="flex items-center space-x-2">
                <Terminal className="w-4 h-4" />
                <span>STATIC ANALYSIS EXTRACTION ENGINE ACTIVE</span>
              </span>
              <span className="animate-spin">⟳</span>
            </div>
            <div className="text-[#B8C0CA] space-y-1 text-[11px]">
              <p className={extractingStep >= 1 ? 'text-[#69D69A]' : 'opacity-40'}>✓ Scanning project archive contents...</p>
              <p className={extractingStep >= 2 ? 'text-[#69D69A]' : 'opacity-40'}>✓ Detecting services from manifests and docker configs...</p>
              <p className={extractingStep >= 3 ? 'text-[#69D69A]' : 'opacity-40'}>✓ Inferring inter-service dependencies and networks...</p>
              <p className={extractingStep >= 4 ? 'text-[#4DA3FF]' : 'opacity-40'}>⏳ Generating confidence evidence model...</p>
            </div>
          </div>
        )}

        {/* Error notice */}
        {error && (
          <div className="rounded-xl bg-[#14080A] border border-[#FF5C5C]/30 text-[#FF5C5C] p-4 text-xs font-tech-mono flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Validated Architecture Preview */}
        {preview && !error && (
          <div className="rounded-xl bg-[#050608] border border-white/[0.08] p-5 animate-fade-in space-y-4">
            
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <div className="flex items-center space-x-2">
                <CheckCircle className="w-4 h-4 text-[#69D69A]" />
                <span className="text-xs font-tech-mono font-bold text-white uppercase">
                  {preview.isExtracted ? 'EXTRACTION SUMMARY:' : 'ARCHITECTURE VALIDATED:'} {preview.name}
                </span>
              </div>
              <span className="text-[10px] font-tech-mono text-[#69D69A] bg-[#69D69A]/10 px-2 py-0.5 rounded">
                PARSED READY
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-tech-mono">
              <div className="bg-[#080A0D] p-3 rounded-xl border border-white/[0.06]">
                <span className="text-[9px] text-[#737C87] block uppercase">SERVICES</span>
                <span className="text-xl font-bold text-white">{preview.serviceCount}</span>
              </div>
              <div className="bg-[#080A0D] p-3 rounded-xl border border-white/[0.06]">
                <span className="text-[9px] text-[#737C87] block uppercase">DEPENDENCIES</span>
                <span className="text-xl font-bold text-[#4DA3FF]">{preview.dependencyCount}</span>
              </div>
              {preview.isExtracted && (
                <>
                  <div className="bg-[#080A0D] p-3 rounded-xl border border-white/[0.06]">
                    <span className="text-[9px] text-[#737C87] block uppercase">HIGH CONFIDENCE</span>
                    <span className="text-xl font-bold text-[#69D69A]">{preview.confidence?.HIGH || 0}</span>
                  </div>
                  <div className="bg-[#080A0D] p-3 rounded-xl border border-white/[0.06]">
                    <span className="text-[9px] text-[#737C87] block uppercase">MEDIUM CONFIDENCE</span>
                    <span className="text-xl font-bold text-[#F5B84B]">{preview.confidence?.MEDIUM || 0}</span>
                  </div>
                </>
              )}
            </div>

            {/* Extracted Technologies */}
            {preview.technologies && preview.technologies.length > 0 && (
              <div className="text-xs font-tech-mono">
                <span className="text-[10px] text-[#737C87] uppercase block mb-1.5">DETECTED STACKS</span>
                <div className="flex flex-wrap gap-1.5">
                  {preview.technologies.map(t => (
                    <span key={t} className="px-2 py-0.5 rounded bg-white/[0.04] text-[11px] text-[#B8C0CA] border border-white/[0.06]">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Ingest & Analyze Action */}
            <button
              onClick={handleAnalyze}
              disabled={isImporting}
              className="w-full bg-[#4DA3FF] hover:bg-[#3d91eb] text-white text-xs font-tech-mono font-bold py-3 px-4 rounded-xl flex items-center justify-center space-x-2 transition-all btn-interaction shadow-lg shadow-[#4DA3FF]/20 cursor-pointer disabled:opacity-50"
            >
              {isImporting ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <CheckSquare className="w-4 h-4" />
                  <span>Confirm & Run Architecture Risk Intelligence</span>
                </>
              )}
            </button>

          </div>
        )}

      </div>

    </div>
  );
};

export default ArchitectureImportUI;
