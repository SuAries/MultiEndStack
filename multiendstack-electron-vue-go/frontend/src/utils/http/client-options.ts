import type { CreateAxiosDefaults } from 'axios';
import { desktopAxiosAdapter } from '../../desktop/transport';

export function resolveBaseURL(): string {
  return 'http://multiendstack.desktop';
}

export const axiosClientOptions: CreateAxiosDefaults = {
  baseURL: 'http://multiendstack.desktop',
  timeout: 15_000,
  withCredentials: true,
  adapter: desktopAxiosAdapter,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
  validateStatus: (status) => status >= 200 && status < 300,
};
