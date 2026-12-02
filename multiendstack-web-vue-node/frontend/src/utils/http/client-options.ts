import type { CreateAxiosDefaults } from 'axios';

export function resolveBaseURL(): string {
  const value = (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_API_BASE_URL;
  return typeof value === 'string' ? value.replace(/\/$/, '') : '';
}

/** Web default — desktop targets replace this file. */
export const axiosClientOptions: CreateAxiosDefaults = {
  baseURL: resolveBaseURL(),
  timeout: 15_000,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
  validateStatus: (status) => status >= 200 && status < 300,
};
