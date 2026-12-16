import { ArrowLeft, FileText, Moon, ShieldCheck, Sun } from 'lucide-react';
import { TOOLS } from '../data/tools';
import { useStudioStore } from '../store/useStudioStore';
import type { ToolId } from '../types/pdf';
import { CATEGORY_VISUALS, ORDERED_CATEGORY_VISUALS } from './toolVisuals';

interface TopBarProps {
  onBackToHome: () => void;
}

export function TopBar({ onBackToHome }: TopBarProps) {
  const { activeTool, setActiveTool, theme, toggleTheme } = useStudioStore();
  const activeVisual =
    CATEGORY_VISUALS[
      TOOLS.find((t) => t.id === activeTool)?.category ?? 'organize'
    ];

  return (
    <header className="h-14 shrink-0 border-b border-subtle surface-panel px-4 sm:px-6 flex items-center justify-between gap-3 select-none z-20">
      {/* Left: Back to Home + Logo + Quick Tool-Switcher Dropdown */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onBackToHome}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs font-semibold text-primary transition-colors shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Tools</span>
        </button>

        <div className="hidden sm:flex items-center gap-2 pl-1">
          <div className="w-7 h-7 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center">
            <FileText className="w-3.5 h-3.5 text-[#10B981]" />
          </div>
          <span className="font-bold text-sm tracking-tight text-primary whitespace-nowrap">
            LocalPDF Studio
          </span>
        </div>

        <span className="hidden sm:inline text-muted">/</span>

        {/* Quick Tool-Switcher Dropdown */}
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${activeVisual.dotClass}`}
          />
          <select
            value={activeTool}
            onChange={(e) => setActiveTool(e.target.value as ToolId)}
            aria-label="Switch active PDF tool"
            className="px-2.5 py-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong focus:outline-none focus:border-strong text-xs font-semibold text-primary max-w-[200px] sm:max-w-[240px] cursor-pointer"
          >
            {ORDERED_CATEGORY_VISUALS.map((cat) => (
              <optgroup key={cat.id} label={cat.label}>
                {TOOLS.filter((t) => t.category === cat.id).map((tool) => (
                  <option key={tool.id} value={tool.id}>
                    {tool.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </div>

      {/* Right: Privacy Pill + Theme Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full surface-elevated border border-subtle text-secondary">
          <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
          <span>Local Browser Processing • No Uploads</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-lg surface-elevated border border-subtle hover:border-strong text-secondary hover:text-primary transition-colors"
          aria-label="Toggle color theme"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  );
}
