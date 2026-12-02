import { http } from '../../utils/http';
import type { Menu, PageSettings } from '../types';

export function menus() {
  return http.get<Menu[]>('/api/me/menus');
}

export function settings() {
  return http.get<PageSettings>('/api/me/settings');
}

export function saveSettings(settings: PageSettings) {
  return http.put<PageSettings>('/api/me/settings', settings);
}

export function profile(displayName: string, email: string) {
  return http.put<void>('/api/me/profile', { displayName, email });
}

export function password(currentPassword: string, newPassword: string) {
  return http.put<void>('/api/me/password', { currentPassword, newPassword });
}
