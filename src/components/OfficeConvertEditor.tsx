import { FileSpreadsheet, Upload } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';

export function OfficeConvertEditor({
  onBrowseClick,
}: {
  onBrowseClick: () => void;
}) {
  const { settings, updateSettings } = useStudioStore();

  return (
    <div className="h-full flex flex-col gap-3 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl surface-panel border border-subtle">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-rose-400" />
          <span className="text-xs font-medium text-primary">
            Source: {settings.officeSourceName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg surface-elevated border border-subtle p-0.5 text-xs">
            <button
              type="button"
              onClick={() => updateSettings({ officeInputMode: 'markdown' })}
              className={`px-2.5 py-1 rounded-md ${
                settings.officeInputMode === 'markdown'
                  ? 'bg-indigo-600 text-white'
                  : 'text-secondary'
              }`}
            >
              Markdown
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ officeInputMode: 'html' })}
              className={`px-2.5 py-1 rounded-md ${
                settings.officeInputMode === 'html'
                  ? 'bg-indigo-600 text-white'
                  : 'text-secondary'
              }`}
            >
              HTML / DOCX
            </button>
          </div>

          <button
            type="button"
            onClick={onBrowseClick}
            className="px-2.5 py-1.5 rounded-lg surface-elevated border border-subtle hover:border-strong text-xs text-primary flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Import .docx / .md / .html
          </button>
        </div>
      </div>

      <textarea
        value={
          settings.officeInputMode === 'markdown'
            ? settings.officeMarkdownContent
            : settings.officeHtmlContent
        }
        onChange={(e) =>
          settings.officeInputMode === 'markdown'
            ? updateSettings({ officeMarkdownContent: e.target.value })
            : updateSettings({ officeHtmlContent: e.target.value })
        }
        spellCheck={false}
        className="flex-1 min-h-[380px] w-full p-4 rounded-xl surface-panel border border-subtle font-mono text-xs leading-relaxed text-primary focus:outline-none focus:border-indigo-500 resize-none"
        placeholder={
          settings.officeInputMode === 'markdown'
            ? 'Write Markdown here...'
            : 'Write or paste HTML here...'
        }
      />
    </div>
  );
}
