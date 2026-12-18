import { useEffect, useState } from 'react';
import { EditorView } from './components/EditorView';
import { HomeView } from './components/HomeView';
import { ImportModal } from './components/ImportModal';
import { PRESET_TEMPLATES } from './data/presetTemplates';
import type { VideoTemplate } from './types/template';
import {
  deleteImportedTemplate,
  loadImportedTemplates,
  saveImportedTemplate,
} from './utils/storage';

export default function App() {
  const [importedTemplates, setImportedTemplates] = useState<VideoTemplate[]>(() =>
    loadImportedTemplates()
  );
  const [activeTemplate, setActiveTemplate] = useState<VideoTemplate | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return PRESET_TEMPLATES[0];
      }
    }
    return null;
  });
  const [showImportModal, setShowImportModal] = useState(false);

  // Sync page scroll to top when switching views
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTemplate]);

  const allTemplates = [...importedTemplates, ...PRESET_TEMPLATES];

  const handleImportComplete = (template: VideoTemplate) => {
    const updated = saveImportedTemplate(template);
    setImportedTemplates(updated);
    setShowImportModal(false);
    setActiveTemplate(template);
  };

  const handleDeleteImported = (id: string) => {
    const updated = deleteImportedTemplate(id);
    setImportedTemplates(updated);
  };

  return (
    <div className="min-h-dvh bg-[#0A0A0A] text-[#F5F5F5]">
      <div className="mx-auto min-h-dvh w-full max-w-md border-x border-white/[0.04] bg-[#0A0A0A] shadow-2xl">
        {activeTemplate ? (
          <EditorView
            template={activeTemplate}
            onBack={() => setActiveTemplate(null)}
          />
        ) : (
          <HomeView
            templates={allTemplates}
            onSelectTemplate={(tpl) => setActiveTemplate(tpl)}
            onImportFromLinkSuccess={handleImportComplete}
            onOpenImport={() => setShowImportModal(true)}
            onDeleteImported={handleDeleteImported}
          />
        )}
      </div>

      {showImportModal && (
        <ImportModal
          onClose={() => setShowImportModal(false)}
          onImportComplete={handleImportComplete}
        />
      )}
    </div>
  );
}
