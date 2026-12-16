import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { useState } from 'react';
import { downloadOutput } from '../engines/runTool';
import { useStudioStore } from '../store/useStudioStore';

export function TextOutputPreview() {
  const { activeTool, lastOutput, files } = useStudioStore();
  const [copied, setCopied] = useState(false);

  const text = lastOutput?.textContent;

  const handleCopy = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="h-full flex flex-col gap-3 max-w-4xl mx-auto">
      <div className="flex items-center justify-between p-3 rounded-xl surface-panel border border-subtle">
        <div className="flex items-center gap-2 text-xs">
          <FileCode2 className="w-4 h-4 text-rose-400" />
          <span className="font-medium text-primary">
            {activeTool === 'ocr' ? 'OCR Recognized Text & Searchable PDF' : 'Extracted Markdown / Text'}
          </span>
          {files[0] && <span className="text-muted">• {files[0].name}</span>}
        </div>

        {text && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1 rounded-md surface-elevated border border-subtle hover:border-strong text-xs text-primary flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            {lastOutput && (
              <button
                type="button"
                onClick={() => downloadOutput(lastOutput)}
                className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download {lastOutput.isPdf ? 'Searchable PDF' : lastOutput.filename}
              </button>
            )}
          </div>
        )}
      </div>

      {text ? (
        <pre className="flex-1 min-h-[360px] p-4 rounded-xl surface-panel border border-subtle font-mono text-xs leading-relaxed text-primary overflow-auto whitespace-pre-wrap">
          {text}
        </pre>
      ) : (
        <div className="flex-1 rounded-xl surface-panel border border-dashed border-subtle flex flex-col items-center justify-center p-8 text-center gap-2">
          <p className="text-sm font-medium text-primary">
            {files.length > 0
              ? `Ready to process ${files[0].name}`
              : 'Drop a PDF to extract text or run OCR'}
          </p>
          <p className="text-xs text-muted max-w-md">
            {activeTool === 'ocr'
              ? 'Click "Run OCR & Download" in the right inspector to lazy-load Tesseract.js WASM and recognize scanned text locally.'
              : 'Click "Extract Text" in the right inspector to convert headings and paragraphs into clean Markdown or plain TXT.'}
          </p>
        </div>
      )}
    </div>
  );
}
