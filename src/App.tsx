import { useEffect, useRef, useState } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { HomeDirectory } from './components/HomeDirectory';
import { Inspector } from './components/Inspector';
import { MainStage } from './components/MainStage';
import { ShareModal } from './components/ShareModal';
import { TopBar } from './components/TopBar';
import { TOOL_MAP } from './data/tools';
import { useStudioStore } from './store/useStudioStore';
import type { ToolId } from './types/pdf';

export function App() {
  const {
    activeTool,
    setActiveTool,
    loadFiles,
    setCommandPaletteOpen,
    undo,
    redo,
  } = useStudioStore();

  const [view, setView] = useState<'home' | 'workspace'>('home');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openToolWorkspace = (toolId: ToolId) => {
    setActiveTool(toolId);
    setView('workspace');
  };

  const openFilePicker = (accept?: string, multiple?: boolean) => {
    const input = fileInputRef.current;
    if (!input) return;
    const tool = TOOL_MAP[activeTool];
    input.accept = accept ?? tool.accept;
    input.multiple = multiple ?? Boolean(tool.multiple);
    input.value = '';
    input.click();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandPaletteOpen, undo, redo]);

  return (
    <>
      {view === 'home' ? (
        <HomeDirectory
          onSelectTool={openToolWorkspace}
          onOpenFilePicker={openFilePicker}
        />
      ) : (
        <div className="h-screen w-screen flex flex-col overflow-hidden surface-app text-primary">
          <TopBar onBackToHome={() => setView('home')} />

          <div className="flex-1 min-h-0 px-2 py-2 md:p-4 max-w-[1600px] w-full mx-auto flex flex-col lg:flex-row gap-2 md:gap-4 overflow-hidden">
            <MainStage onOpenFilePicker={openFilePicker} />
            <Inspector onOpenFilePicker={openFilePicker} />
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            loadFiles(e.target.files);
          }
        }}
      />

      <CommandPalette onSelectTool={openToolWorkspace} />
      <ShareModal />
    </>
  );
}

export default App;
