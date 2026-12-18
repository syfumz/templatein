export const APP_CONFIG = {
  appName: 'Templatein',
  storageKeys: {
    importedTemplates: 'templatein_imported_templates_v1',
  },
  defaultAspectRatio: {
    width: 1080,
    height: 1920,
  },
  previewScale: 0.52,
  exportPresets: {
    resolutions: [
      { id: '720p', label: '720p HD', dimensionsLabel: '720 × 1280', width: 720, height: 1280 },
      { id: '1080p', label: '1080p Full HD', dimensionsLabel: '1080 × 1920', width: 1080, height: 1920 },
    ],
    fpsOptions: [30, 60] as const,
  },
} as const;
