import React from 'react';
import { Server, ChevronRight } from 'lucide-react';

const ServicesTable = ({ 
  services = [], 
  serviceDependenciesMap = {}, 
  loading = false, 
  onServiceClick
}) => {
  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] p-8 flex justify-center shadow-sm mb-8 font-sans">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-3 border-[#8C78C0] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-[#8E87A5] animate-pulse">
            Loading Topology Nodes...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#E5E1F2] bg-[#FFFFFF] overflow-hidden mb-8 shadow-sm font-sans">
      <div className="px-6 py-4 border-b border-[#E5E1F2] bg-[#F8F8F8] flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <Server className="w-4 h-4 text-[#8C78C0]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#40355F]">
            Architecture Node Inventory
          </h3>
        </div>
        <span className="text-xs font-semibold text-[#8E87A5]">
          {services.length} Registered Nodes
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-sans">
          <thead className="border-b bg-[#F8F8F8] border-[#E5E1F2] text-[#8E87A5]">
            <tr>
              <th className="px-5 py-3 font-bold uppercase">Node ID</th>
              <th className="px-5 py-3 font-bold uppercase">Service Identifier</th>
              <th className="px-5 py-3 font-bold uppercase text-center">Inbound</th>
              <th className="px-5 py-3 font-bold uppercase text-center">Outbound</th>
              <th className="px-5 py-3 font-bold uppercase text-center">Degree</th>
              <th className="px-5 py-3 font-bold uppercase text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E1F2]">
            {services.length === 0 ? (
              <tr>
                <td colSpan="6" className="px-6 py-8 text-center text-[#8E87A5]">
                  No services registered in this architecture.
                </td>
              </tr>
            ) : (
              services.map((srv) => {
                const deps = serviceDependenciesMap[srv.id] || { incoming_dependencies: [], outgoing_dependencies: [], total_degree: 0 };
                return (
                  <tr key={srv.id} className="transition-colors hover:bg-[#F2EFF9]">
                    <td className="px-5 py-3.5 text-[#8E87A5]">#{srv.id}</td>
                    <td className="px-5 py-3.5 font-bold text-[#40355F]">
                      <div className="flex items-center space-x-2">
                        <span>{srv.name}</span>
                        {srv.technology && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded border bg-[#F8F8F8] text-[#8C78C0] border-[#E5E1F2] font-semibold">
                            {srv.technology}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border bg-[#E5E1F2] text-[#40355F] border-[#C9C0E5]">
                        {deps.incoming_dependencies?.length || 0}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border bg-[#C9C0E5]/50 text-[#40355F] border-[#C9C0E5]">
                        {deps.outgoing_dependencies?.length || 0}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-center font-bold tabular-nums text-[#40355F]">
                      {deps.degree?.total_degree || 0}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => onServiceClick(srv, deps)}
                        className="text-xs font-bold px-3 py-1 rounded-lg border transition-all btn-interaction cursor-pointer inline-flex items-center space-x-1 text-[#40355F] hover:text-white bg-[#E5E1F2] hover:bg-[#8C78C0] border-[#C9C0E5]"
                      >
                        <span>Inspect Impact</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ServicesTable;
