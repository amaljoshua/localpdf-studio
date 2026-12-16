import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { TOOLS } from '../data/tools';
import { useStudioStore } from '../store/useStudioStore';
import type { ToolId } from '../types/pdf';
import { CATEGORY_VISUALS } from './toolVisuals';

interface CommandPaletteProps {
  onSelectTool?: (toolId: ToolId) => void;
}

export function CommandPalette({ onSelectTool }: CommandPaletteProps) {
  const { isCommandPaletteOpen, setCommandPaletteOpen, setActiveTool } =
    useStudioStore();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = TOOLS.filter((t) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.shortDesc.toLowerCase().includes(q) ||
      CATEGORY_VISUALS[t.category].label.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (isCommandPaletteOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isCommandPaletteOpen]);

  if (!isCommandPaletteOpen) return null;

  const selectTool = (index: number) => {
    const item = filtered[index];
    if (!item) return;
    if (onSelectTool) {
      onSelectTool(item.id);
    } else {
      setActiveTool(item.id);
    }
    setCommandPaletteOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/70 backdrop-blur-xs"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-2xl surface-panel border border-strong shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-subtle">
          <Search className="w-4 h-4 text-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                selectTool(activeIndex);
              } else if (e.key === 'Escape') {
                setCommandPaletteOpen(false);
              }
            }}
            placeholder={`Jump to any of the ${TOOLS.length} PDF tools...`}
            className="flex-1 bg-transparent text-sm text-primary placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(false)}
            className="p-1 text-muted hover:text-primary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted">
              No matching tools found.
            </div>
          ) : (
            filtered.map((tool, idx) => {
              const visual = CATEGORY_VISUALS[tool.category];
              const focused = idx === activeIndex;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectTool(idx)}
                  className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                    focused
                      ? 'surface-elevated text-primary'
                      : 'text-secondary hover:surface-elevated/60'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-primary">
                      {tool.name}
                    </div>
                    <div className="text-[11px] text-secondary">
                      {tool.shortDesc}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${visual.badgeClass}`}
                  >
                    {visual.label}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
