import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Cpu,
  Code2,
  Image as ImageIcon,
  Video,
  Music,
  FileText,
  FolderOpen,
  Plug,
  Settings,
  ShieldCheck,
  Activity,
  Sparkles,
  X,
} from 'lucide-react';

export interface CommandPaletteAction {
  id: string;
  label: string;
  subtitle: string;
  keywords: string;
  icon: 'jarvis' | 'agent' | 'code' | 'vision' | 'cinema' | 'music' | 'doc' | 'library' | 'plugins' | 'settings' | 'super' | 'contrast';
  onRun: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  actions: CommandPaletteAction[];
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  actions,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q)
    );
  }, [actions, query]);

  if (!isOpen) return null;

  const renderIcon = (kind: CommandPaletteAction['icon']) => {
    switch (kind) {
      case 'jarvis':
      case 'agent':
        return <Cpu className="w-4 h-4 text-sky-400" />;
      case 'code':
        return <Code2 className="w-4 h-4 text-cyan-400" />;
      case 'vision':
        return <ImageIcon className="w-4 h-4 text-purple-400" />;
      case 'cinema':
        return <Video className="w-4 h-4 text-pink-400" />;
      case 'music':
        return <Music className="w-4 h-4 text-emerald-400" />;
      case 'doc':
        return <FileText className="w-4 h-4 text-amber-400" />;
      case 'library':
        return <FolderOpen className="w-4 h-4 text-sky-300" />;
      case 'plugins':
        return <Plug className="w-4 h-4 text-indigo-400" />;
      case 'settings':
        return <Settings className="w-4 h-4 text-slate-300" />;
      case 'super':
        return <Activity className="w-4 h-4 text-emerald-400" />;
      default:
        return <Sparkles className="w-4 h-4 text-amber-300" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-start justify-center pt-[12vh] px-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#0E131F] border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800">
          <Search className="w-4 h-4 text-sky-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[selectedIdx]) {
                e.preventDefault();
                filtered[selectedIdx].onRun();
                onClose();
              }
            }}
            placeholder="Type a command or studio (e.g. jarvis, code, audit, deploy, tour)..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No matching command found.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onRun();
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                  idx === selectedIdx
                    ? 'bg-sky-500/20 border border-sky-500/40'
                    : 'hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 shrink-0">
                    {renderIcon(item.icon)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{item.label}</div>
                    <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                  </div>
                </div>
                <ShieldCheck className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
