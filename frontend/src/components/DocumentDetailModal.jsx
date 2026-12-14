import { X, FileText, Layers, Hash, Calendar, HardDrive, MessageSquare } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatDateTime, formatFileSize } from '../utils/formatters';

export default function DocumentDetailModal({ document, onClose, onAskInChat }) {
  if (!document) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg rounded-xl border border-white/10 bg-[#171B25] p-6 shadow-2xl animate-modal-in"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#7C6CFF]/15 border border-[#7C6CFF]/25 text-[#7C6CFF]">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold text-[#F5F5F7]">
                {document.filename}
              </h3>
              <div className="mt-1.5">
                <StatusBadge status={document.status} />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#969BAA] hover:text-[#F5F5F7] transition-colors"
            aria-label="Close document details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-white/5 bg-[#0B0D12]/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-[#969BAA]">
              <HardDrive className="h-3.5 w-3.5" />
              File Size
            </div>
            <p className="mt-1 text-sm font-medium text-[#F5F5F7]">
              {formatFileSize(document.file_size)}
            </p>
          </div>

          <div className="rounded-lg border border-white/5 bg-[#0B0D12]/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-[#969BAA]">
              <Calendar className="h-3.5 w-3.5" />
              Uploaded
            </div>
            <p className="mt-1 text-sm font-medium text-[#F5F5F7]">
              {formatDateTime(document.created_at)}
            </p>
          </div>

          <div className="rounded-lg border border-white/5 bg-[#0B0D12]/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-[#969BAA]">
              <Layers className="h-3.5 w-3.5" />
              Total Pages
            </div>
            <p className="mt-1 text-sm font-medium text-[#F5F5F7]">
              {document.page_count ?? 0}
            </p>
          </div>

          <div className="rounded-lg border border-white/5 bg-[#0B0D12]/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-[#969BAA]">
              <Hash className="h-3.5 w-3.5" />
              Indexed Chunks
            </div>
            <p className="mt-1 text-sm font-medium text-[#F5F5F7]">
              {document.chunk_count ?? 0}
            </p>
          </div>
        </div>

        {document.error_message && (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {document.error_message}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-[#F5F5F7] hover:bg-white/5 transition-colors"
          >
            Close
          </button>
          {document.status === 'completed' && (
            <button
              type="button"
              onClick={() => onAskInChat?.(document)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#7C6CFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors"
            >
              <MessageSquare className="h-4 w-4" />
              Ask Questions
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
