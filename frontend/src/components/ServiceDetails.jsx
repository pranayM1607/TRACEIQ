import React, { useState, useEffect } from 'react';
import { X, Network, AlertTriangle } from 'lucide-react';
import { getServiceImpact } from '../services/api';

const ServiceDetails = ({ service, dependencies, projectId, onClose }) => {
  const [impactData, setImpactData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchImpact = async () => {
      try {
        setLoading(true);
        const data = await getServiceImpact(projectId, service.id);
        setImpactData(data);
        setError(null);
      } catch (err) {
        console.error("Failed to fetch impact", err);
        setError("Failed to load service impact analysis.");
      } finally {
        setLoading(false);
      }
    };
    if (service && projectId) {
      fetchImpact();
    }
  }, [service, projectId]);

  if (!service) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex justify-between items-center p-5 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center space-x-3">
            <div className="bg-blue-100 text-blue-600 p-2 rounded-lg">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">{service.name}</h2>
              <p className="text-sm text-slate-500">Service ID: {service.id}</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 hover:bg-slate-200 p-2 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="p-6 overflow-y-auto">
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100">
              <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider mb-1">Incoming</p>
              <p className="text-2xl font-bold text-slate-800">{dependencies?.in_degree || 0}</p>
              <p className="text-sm text-slate-600 mt-2 line-clamp-2">
                {dependencies?.incoming_dependencies?.length > 0 ? dependencies.incoming_dependencies.join(', ') : 'None'}
              </p>
            </div>
            <div className="bg-amber-50/50 p-4 rounded-xl border border-amber-100">
              <p className="text-xs font-semibold text-amber-600 uppercase tracking-wider mb-1">Outgoing</p>
              <p className="text-2xl font-bold text-slate-800">{dependencies?.out_degree || 0}</p>
              <p className="text-sm text-slate-600 mt-2 line-clamp-2">
                {dependencies?.outgoing_dependencies?.length > 0 ? dependencies.outgoing_dependencies.join(', ') : 'None'}
              </p>
            </div>
          </div>

          <div className="bg-red-50 rounded-xl p-5 border border-red-100 shadow-sm">
            <div className="flex items-center space-x-2 mb-3">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              <h3 className="font-bold text-red-900">Service Impact</h3>
            </div>
            <p className="text-sm text-red-800 mb-4">
              If <strong>{service.name}</strong> is affected, the following services may be impacted:
            </p>
            
            {loading ? (
              <div className="h-4 bg-red-200/50 rounded w-full animate-pulse mt-2"></div>
            ) : error ? (
              <p className="text-sm text-red-600 font-medium">{error}</p>
            ) : impactData?.impacted_services?.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {impactData.impacted_services.map((name, i) => (
                  <span key={i} className="px-3 py-1 bg-white text-red-700 text-sm font-semibold rounded-full shadow-sm border border-red-200">
                    {name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-600 bg-white/60 p-2 rounded">No other services are directly impacted.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ServiceDetails;
