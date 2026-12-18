import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, FolderDown, Link2, Loader2, Music2, Search, X } from 'lucide-react';
import { APP_CONFIG } from '../config';
import { TimelineAudioController, synthesizeBeatAudioBuffer } from '../engine/audioEngine';
import type { TemplateCategory, VideoTemplate } from '../types/template';
import { importTemplateFromLink } from '../utils/linkImporter';
import { TemplateCard } from './TemplateCard';

type FilterTab = 'Semua' | TemplateCategory;

const FILTER_TABS: FilterTab[] = ['Semua', 'Jedag-Jedug', 'Estetik', 'Import Saya'];

interface HomeViewProps {
  templates: VideoTemplate[];
  onSelectTemplate: (template: VideoTemplate) => void;
  onImportFromLinkSuccess: (template: VideoTemplate) => void;
  onOpenImport: () => void;
  onDeleteImported: (id: string) => void;
}

export function HomeView({
  templates,
  onSelectTemplate,
  onImportFromLinkSuccess,
  onOpenImport,
  onDeleteImported,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('Semua');
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [isImportingLink, setIsImportingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const audioRef = useRef<TimelineAudioController | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.dispose();
        audioRef.current = null;
      }
    };
  }, []);

  const handleSubmitLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isImportingLink) return;

    setLinkError(null);
    setIsImportingLink(true);
    try {
      const { summary } = await importTemplateFromLink(linkUrl);
      setLinkUrl('');
      audioRef.current?.pause();
      setPreviewingId(null);
      onImportFromLinkSuccess(summary.template);
    } catch (err) {
      setLinkError(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil template dari link. Silakan coba lagi.'
      );
    } finally {
      setIsImportingLink(false);
    }
  };

  const handleToggleCardAudio = async (template: VideoTemplate) => {
    if (previewingId === template.id) {
      audioRef.current?.pause();
      setPreviewingId(null);
      return;
    }

    if (!audioRef.current) {
      audioRef.current = new TimelineAudioController();
    }

    try {
      setPreviewingId(template.id);
      audioRef.current.pause();
      audioRef.current.setDuration(template.duration);
      const buf = await synthesizeBeatAudioBuffer(template.bpm, Math.min(template.duration, 8));
      audioRef.current.setBuffer(buf);
      audioRef.current.setMuted(false);
      await audioRef.current.play(0);
    } catch {
      setPreviewingId(null);
    }
  };

  const handleSelect = (template: VideoTemplate) => {
    audioRef.current?.pause();
    setPreviewingId(null);
    onSelectTemplate(template);
  };

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((tpl) => {
      const matchesTab = activeTab === 'Semua' || tpl.category === activeTab;
      if (!matchesTab) return false;
      if (!q) return true;
      const inTitle = tpl.title.toLowerCase().includes(q);
      const inTags = tpl.tags.some((tag) => tag.toLowerCase().includes(q));
      const inCat = tpl.category.toLowerCase().includes(q);
      return inTitle || inTags || inCat;
    });
  }, [templates, activeTab, searchQuery]);

  return (
    <div className="min-h-dvh bg-[#0A0A0A] pb-12">
      {/* Sticky translucent blur header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0A0A0A]/80 backdrop-blur-md">
        <div className="flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#D4FF38]/30 bg-[#D4FF38]/10 text-[#D4FF38]">
              <Music2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-lg font-extrabold tracking-tight text-[#F5F5F5]">
              {APP_CONFIG.appName}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenImport}
            aria-label="Import XML/JSON"
            title="Import XML/JSON"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#D4FF38] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38]"
          >
            <FolderDown className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="px-4 pt-6">
        {/* Compact Hero */}
        <section className="mb-7">
          <h1 className="mx-auto max-w-[340px] text-center text-[28px] font-extrabold leading-[1.15] tracking-tight text-[#F5F5F5] [text-wrap:balance]">
            Pake <span className="text-[#D4FF38]">template viral</span> dengan fotomu sendiri
          </h1>

          <div className="mt-5">
            <p className="mb-2 text-xs font-bold text-[#F5F5F5]">Bikin template dari link</p>
            <form
              onSubmit={handleSubmitLink}
              className="rounded-2xl border border-white/[0.08] bg-[#141414] p-3.5"
            >
              <div className="relative">
                <Link2
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  inputMode="url"
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  disabled={isImportingLink}
                  placeholder="Tempel link video atau template..."
                  aria-label="Tempel link video atau template"
                  className="h-12 w-full rounded-xl border border-white/[0.08] bg-[#0A0A0A] pl-10 pr-9 text-sm text-[#F5F5F5] placeholder-[#9CA3AF] focus:border-[#D4FF38] focus:outline-none disabled:opacity-60"
                />
                {linkUrl && !isImportingLink && (
                  <button
                    type="button"
                    onClick={() => {
                      setLinkUrl('');
                      setLinkError(null);
                    }}
                    aria-label="Hapus link"
                    className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#9CA3AF] hover:text-[#F5F5F5]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isImportingLink}
                className="mt-3 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D4FF38] px-5 text-sm font-bold text-[#0A0A0A] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {isImportingLink && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>{isImportingLink ? 'Mengambil template...' : 'Buat Template'}</span>
              </button>

              {linkError && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{linkError}</span>
                </div>
              )}

              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex min-h-[36px] cursor-pointer items-center justify-center px-2 text-xs font-medium text-[#D4FF38] underline decoration-[#D4FF38]/50 underline-offset-4 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38]"
                >
                  atau upload file .xml / .json manual
                </button>
              </div>
            </form>

            <p className="mt-2.5 text-center text-xs leading-relaxed text-[#9CA3AF]">
              Mendukung <span className="text-[#F5F5F5]">Alight Motion share link</span>, link direct{' '}
              <span className="text-[#F5F5F5]">XML/JSON</span>, atau link{' '}
              <span className="text-[#F5F5F5]">TikTok &amp; YouTube</span> yang memuat link template.
            </p>
          </div>
        </section>

        {/* Gallery Section Header & Search */}
        <section aria-label="Galeri template">
          <div className="mb-3">
            <h2 className="text-base font-bold text-[#F5F5F5]">Pakai template yang sudah ada</h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Pilih template di bawah, ganti dengan fotomu, lalu simpan jadi video langsung di browser.
            </p>
          </div>

          {/* Search Bar */}
          <div className="relative mb-3">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul atau tag template..."
              aria-label="Cari judul atau tag template"
              className="h-11 w-full rounded-xl border border-white/[0.08] bg-[#141414] pl-10 pr-10 text-sm text-[#F5F5F5] placeholder-[#9CA3AF] focus:border-[#D4FF38] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#9CA3AF] hover:text-[#F5F5F5]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter kategori template"
            className="mb-4 flex flex-wrap items-center gap-1.5"
          >
            {FILTER_TABS.map((tab) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab)}
                  className={`min-h-[40px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4FF38] ${
                    isActive
                      ? 'bg-[#D4FF38] text-[#0A0A0A]'
                      : 'border border-white/[0.08] bg-[#141414] text-[#9CA3AF] hover:text-[#F5F5F5]'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* 2-Column Template Grid */}
          {filteredTemplates.length > 0 ? (
            <div className="grid grid-cols-2 gap-3.5" data-testid="template-grid">
              {filteredTemplates.map((tpl) => (
                <TemplateCard
                  key={tpl.id}
                  template={tpl}
                  isAudioPreviewing={previewingId === tpl.id}
                  onToggleAudio={handleToggleCardAudio}
                  onSelect={handleSelect}
                  onDeleteImported={onDeleteImported}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.08] bg-[#141414] px-4 py-10 text-center">
              <p className="text-sm font-semibold text-[#F5F5F5]">
                {activeTab === 'Import Saya' && !searchQuery
                  ? 'Belum ada template yang diimport'
                  : 'Template tidak ditemukan'}
              </p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                {activeTab === 'Import Saya' && !searchQuery
                  ? 'Import file .xml Alight Motion atau .json template untuk menyimpannya di sini.'
                  : 'Coba kata kunci lain atau pilih kategori Semua.'}
              </p>
              {activeTab === 'Import Saya' && !searchQuery && (
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-[#D4FF38] px-4 text-xs font-bold text-[#0A0A0A]"
                >
                  Import Sekarang
                </button>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
