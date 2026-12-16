import { useRef, useState } from 'react';
import { Eraser, PenTool, Type, Upload } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';

export function SignatureCreator() {
  const { settings, updateSettings } = useStudioStore();
  const [mode, setMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedText, setTypedText] = useState('A. Joshua');
  const [inkColor, setInkColor] = useState('#0f172a');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    drawingRef.current = true;
    canvas.setPointerCapture(e.pointerId);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d')!;
    ctx.lineTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    ctx.stroke();
  };

  const endDraw = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      updateSettings({ signatureDataUrl: canvas.toDataURL('image/png') });
    }
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    }
    updateSettings({ signatureDataUrl: null });
  };

  const renderTypedSignature = (text: string, color: string) => {
    const c = document.createElement('canvas');
    c.width = 460;
    c.height = 140;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = color;
    ctx.font = 'italic 54px Georgia, "Times New Roman", serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(text || 'Signature', 20, 72);
    updateSettings({ signatureDataUrl: c.toDataURL('image/png') });
  };

  const handleUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateSettings({ signatureDataUrl: String(reader.result) });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg surface-elevated border border-subtle text-[11px]">
        <button
          type="button"
          onClick={() => setMode('draw')}
          className={`py-1 rounded flex items-center justify-center gap-1 ${
            mode === 'draw' ? 'bg-indigo-600 text-white' : 'text-secondary'
          }`}
        >
          <PenTool className="w-3 h-3" /> Draw
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('type');
            renderTypedSignature(typedText, inkColor);
          }}
          className={`py-1 rounded flex items-center justify-center gap-1 ${
            mode === 'type' ? 'bg-indigo-600 text-white' : 'text-secondary'
          }`}
        >
          <Type className="w-3 h-3" /> Type
        </button>
        <button
          type="button"
          onClick={() => setMode('upload')}
          className={`py-1 rounded flex items-center justify-center gap-1 ${
            mode === 'upload' ? 'bg-indigo-600 text-white' : 'text-secondary'
          }`}
        >
          <Upload className="w-3 h-3" /> Image
        </button>
      </div>

      {mode === 'draw' && (
        <div className="space-y-1.5">
          <canvas
            ref={canvasRef}
            width={340}
            height={120}
            onPointerDown={startDraw}
            onPointerMove={moveDraw}
            onPointerUp={endDraw}
            className="w-full h-24 rounded-lg bg-white border border-strong cursor-crosshair touch-none"
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {['#0f172a', '#1d4ed8', '#be123c'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setInkColor(c)}
                  className={`w-4 h-4 rounded-full border ${
                    inkColor === c ? 'ring-2 ring-indigo-400 border-white' : 'border-slate-400'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={clearPad}
              className="text-[11px] text-secondary hover:text-primary flex items-center gap-1"
            >
              <Eraser className="w-3 h-3" /> Clear
            </button>
          </div>
        </div>
      )}

      {mode === 'type' && (
        <div className="space-y-2">
          <input
            type="text"
            value={typedText}
            onChange={(e) => {
              setTypedText(e.target.value);
              renderTypedSignature(e.target.value, inkColor);
            }}
            placeholder="Type your signature..."
            className="w-full px-2.5 py-1.5 text-xs rounded-md surface-elevated border border-subtle text-primary"
          />
          <button
            type="button"
            onClick={() => renderTypedSignature(typedText, inkColor)}
            className="w-full py-1.5 text-xs rounded-md surface-elevated border border-subtle hover:border-strong text-primary"
          >
            Generate Signature Stamp
          </button>
        </div>
      )}

      {mode === 'upload' && (
        <label className="block p-4 rounded-lg border border-dashed border-strong text-center text-xs text-secondary hover:border-indigo-500 cursor-pointer">
          Click to select PNG/JPG signature
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(e) => handleUpload(e.target.files?.[0])}
          />
        </label>
      )}

      {settings.signatureDataUrl && (
        <div className="p-2 rounded-lg bg-white border border-subtle">
          <div className="text-[10px] text-slate-500 mb-1">
            Active stamp — click anywhere on the PDF page to place:
          </div>
          <img
            src={settings.signatureDataUrl}
            alt="Signature preview"
            className="max-h-14 mx-auto object-contain"
          />
        </div>
      )}
    </div>
  );
}
