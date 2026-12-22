import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

const api = axios.create({
  baseURL: `${API_BASE_URL}/api/v1`,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const getProjects = async () => {
  const response = await api.get('/projects/');
  return response.data;
};

export const getServices = async () => {
  const response = await api.get('/services/');
  return response.data;
};

export const getDependencies = async () => {
  const response = await api.get('/dependencies/');
  return response.data;
};

export const runProjectAnalysis = async (projectId) => {
  const response = await api.post(`/projects/${projectId}/analysis`);
  return response.data;
};

export const getLatestAnalysis = async (projectId) => {
  const response = await api.get(`/projects/${projectId}/analysis`);
  return response.data;
};

export const getServiceImpact = async (projectId, serviceId) => {
  const response = await api.get(`/projects/${projectId}/services/${serviceId}/impact`);
  return response.data;
};

export const getServiceDependencies = async (projectId, serviceId) => {
  const response = await api.get(`/projects/${projectId}/services/${serviceId}/dependencies`);
  return response.data;
};

export const analyzeChangeImpact = async (projectId, serviceId) => {
  const response = await api.post(`/projects/${projectId}/impact-analysis`, { service_id: serviceId });
  return response.data;
};

export const getRiskAnalysis = async (projectId) => {
  const response = await api.get(`/projects/${projectId}/risk-analysis`);
  return response.data;
};

export const simulateRiskRemediation = async (projectId, requestData) => {
  const response = await api.post(`/projects/${projectId}/risk-simulation`, requestData);
  return response.data;
};

export const deleteProject = async (projectId) => {
  const response = await api.delete(`/projects/${projectId}`);
  return response.data;
};

export const importArchitecture = async (architectureData) => {
  const response = await api.post(`/architecture/import`, architectureData);
  return response.data;
};

export const extractArchitecture = async (file) => {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post(`/architecture/extract`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

export default api;
