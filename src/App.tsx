import { useEffect, useRef, useState } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { Inspector } from './components/Inspector';
import { MainStage } from './components/MainStage';
import { ShareModal } from './components/ShareModal';
import { ToolDock } from './components/ToolDock';
import { TopBar } from './components/TopBar';
import { TOOL_MAP } from './data/tools';
import { useStudioStore } from './store/useStudioStore';

export function App() {
  const {
    activeTool,
    loadFiles,
    setCommandPaletteOpen,
    undo,
    redo,
  } = useStudioStore();

  const [mobileDockOpen, setMobileDockOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    <div className="h-screen w-screen flex flex-col overflow-hidden surface-app text-primary">
      <TopBar onToggleMobileDock={() => setMobileDockOpen((v) => !v)} />

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <ToolDock
          mobileOpen={mobileDockOpen}
          onCloseMobile={() => setMobileDockOpen(false)}
          onOpenFilePicker={openFilePicker}
        />

        <MainStage onOpenFilePicker={openFilePicker} />

        <Inspector onOpenFilePicker={openFilePicker} />
      </div>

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

      <CommandPalette />
      <ShareModal />
    </div>
  );
}

export default App;
