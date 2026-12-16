import {
  Archive,
  Crop,
  Droplets,
  Eraser,
  FileCode2,
  FileOutput,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Hash,
  Image as ImageIcon,
  Images,
  KeyRound,
  Layers,
  Lock,
  Minimize2,
  PenTool,
  Presentation,
  ScanText,
  Scissors,
  ShieldOff,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { ToolCategory, ToolId } from '../types/pdf';

export interface CategoryVisual {
  id: ToolCategory;
  label: string;
  hex: string;
  iconBoxClass: string;
  badgeClass: string;
  hoverBorderClass: string;
  activePillClass: string;
  dotClass: string;
}

export const CATEGORY_VISUALS: Record<ToolCategory, CategoryVisual> = {
  organize: {
    id: 'organize',
    label: 'Organize',
    hex: '#10B981',
    iconBoxClass: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30',
    badgeClass: 'bg-[#10B981]/12 text-[#10B981] border-[#10B981]/25',
    hoverBorderClass: 'hover:border-[#10B981]/60',
    activePillClass: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40',
    dotClass: 'bg-[#10B981]',
  },
  optimize: {
    id: 'optimize',
    label: 'Optimize & Prep',
    hex: '#F59E0B',
    iconBoxClass: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30',
    badgeClass: 'bg-[#F59E0B]/12 text-[#F59E0B] border-[#F59E0B]/25',
    hoverBorderClass: 'hover:border-[#F59E0B]/60',
    activePillClass: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
    dotClass: 'bg-[#F59E0B]',
  },
  edit: {
    id: 'edit',
    label: 'Edit & Sign',
    hex: '#8B5CF6',
    iconBoxClass: 'bg-[#8B5CF6]/15 text-[#8B5CF6] border-[#8B5CF6]/30',
    badgeClass: 'bg-[#8B5CF6]/12 text-[#8B5CF6] border-[#8B5CF6]/25',
    hoverBorderClass: 'hover:border-[#8B5CF6]/60',
    activePillClass: 'bg-[#8B5CF6]/15 text-[#8B5CF6] border-[#8B5CF6]/40',
    dotClass: 'bg-[#8B5CF6]',
  },
  security: {
    id: 'security',
    label: 'Security',
    hex: '#F43F5E',
    iconBoxClass: 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/30',
    badgeClass: 'bg-[#F43F5E]/12 text-[#F43F5E] border-[#F43F5E]/25',
    hoverBorderClass: 'hover:border-[#F43F5E]/60',
    activePillClass: 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/40',
    dotClass: 'bg-[#F43F5E]',
  },
  convert: {
    id: 'convert',
    label: 'Convert',
    hex: '#06B6D4',
    iconBoxClass: 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/30',
    badgeClass: 'bg-[#06B6D4]/12 text-[#06B6D4] border-[#06B6D4]/25',
    hoverBorderClass: 'hover:border-[#06B6D4]/60',
    activePillClass: 'bg-[#06B6D4]/15 text-[#06B6D4] border-[#06B6D4]/40',
    dotClass: 'bg-[#06B6D4]',
  },
};

export const ORDERED_CATEGORY_VISUALS: CategoryVisual[] = [
  CATEGORY_VISUALS.organize,
  CATEGORY_VISUALS.optimize,
  CATEGORY_VISUALS.edit,
  CATEGORY_VISUALS.security,
  CATEGORY_VISUALS.convert,
];

export const TOOL_ICONS: Record<ToolId, ReactNode> = {
  merge: <Layers className="w-4 h-4" />,
  split: <Scissors className="w-4 h-4" />,
  organize: <FilePlus2 className="w-4 h-4" />,
  extract: <FileOutput className="w-4 h-4" />,
  'rotate-crop': <Crop className="w-4 h-4" />,
  compress: <Minimize2 className="w-4 h-4" />,
  'images-to-pdf': <Images className="w-4 h-4" />,
  'pdf-to-images': <ImageIcon className="w-4 h-4" />,
  flatten: <Archive className="w-4 h-4" />,
  annotate: <PenTool className="w-4 h-4" />,
  sign: <FileText className="w-4 h-4" />,
  'page-numbers': <Hash className="w-4 h-4" />,
  watermark: <Droplets className="w-4 h-4" />,
  protect: <Lock className="w-4 h-4" />,
  unlock: <KeyRound className="w-4 h-4" />,
  redact: <Eraser className="w-4 h-4" />,
  'scrub-metadata': <ShieldOff className="w-4 h-4" />,
  ocr: <ScanText className="w-4 h-4" />,
  'pdf-to-text': <FileCode2 className="w-4 h-4" />,
  'office-to-pdf': <FileSpreadsheet className="w-4 h-4" />,
  'pdf-to-ppt': <Presentation className="w-4 h-4" />,
  'ppt-to-pdf': <Presentation className="w-4 h-4" />,
};
