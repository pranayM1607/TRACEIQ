import React from 'react';

const StatCard = ({ title, value, icon: Icon, valueColor = "text-slate-900", subtitle, loading = false }) => {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 flex items-start space-x-4 hover:shadow-md transition-all duration-200 relative overflow-hidden">
      {Icon && (
        <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
          <Icon className="w-6 h-6" />
        </div>
      )}
      <div className="flex-1">
        <p className="text-sm font-medium text-slate-500 mb-1">{title}</p>
        {loading ? (
           <div className="h-8 bg-slate-200 rounded w-16 animate-pulse"></div>
        ) : (
          <h3 className={`text-2xl font-bold ${valueColor}`}>{value}</h3>
        )}
        {subtitle && !loading && <p className="text-xs text-slate-400 mt-1">{subtitle}</p>}
      </div>
    </div>
  );
};

export default StatCard;
