import { APP_CONFIG } from '../config';
import type { VideoTemplate } from '../types/template';

export function loadImportedTemplates(): VideoTemplate[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(APP_CONFIG.storageKeys.importedTemplates);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is VideoTemplate =>
        Boolean(item && typeof item.id === 'string' && typeof item.title === 'string' && Array.isArray(item.clips))
    );
  } catch {
    return [];
  }
}

export function saveImportedTemplate(template: VideoTemplate): VideoTemplate[] {
  const existing = loadImportedTemplates();
  const next = [template, ...existing.filter((t) => t.id !== template.id)];
  try {
    window.localStorage.setItem(APP_CONFIG.storageKeys.importedTemplates, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function deleteImportedTemplate(id: string): VideoTemplate[] {
  const existing = loadImportedTemplates();
  const next = existing.filter((t) => t.id !== id);
  try {
    window.localStorage.setItem(APP_CONFIG.storageKeys.importedTemplates, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}
