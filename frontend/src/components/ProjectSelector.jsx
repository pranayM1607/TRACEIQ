import React from 'react';

const ProjectSelector = ({ projects, selectedProjectId, onProjectChange }) => {
  if (!projects || projects.length === 0) {
    return <span className="text-sm text-slate-500">No projects available</span>;
  }

  return (
    <div className="flex items-center space-x-2">
      <label htmlFor="project-select" className="text-sm font-medium text-slate-600">Project:</label>
      <select
        id="project-select"
        value={selectedProjectId || ''}
        onChange={(e) => onProjectChange(Number(e.target.value))}
        className="block w-56 rounded-md border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm bg-white p-2 border outline-none cursor-pointer"
      >
        <option value="" disabled>Select a project</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </div>
  );
};

export default ProjectSelector;
