import axios from 'axios';

const api = axios.create({
  baseURL: 'http://api-service:8080/v1'
});

export const getUser = async (id) => {
  return await api.get(`/users/${id}`);
};