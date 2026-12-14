import { FileText } from 'lucide-react';

export default function SourceCitations({ sources, activeSource, onSelectSource }) {
  if (!Array.isArray(sources) || sources.length === 0) return null;

  return (
    <div className="mt-3 pt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-[#686E80] mr-1">Sources:</span>
      {sources.map((src, idx) => {
        const isSelected =
          activeSource &&
          activeSource.document_id === src.document_id &&
          activeSource.page === src.page &&
          (activeSource.excerpt || '') === (src.excerpt || '');

        return (
          <button
            key={`${src.document_id}-${src.page}-${idx}`}
            type="button"
            onClick={() => onSelectSource?.(src)}
            title="Click to highlight this section in the PDF"
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors ${
              isSelected
                ? 'bg-[#7C6CFF]/20 text-white ring-1 ring-[#7C6CFF]/60'
                : 'bg-[#0B0D12]/70 text-[#969BAA] hover:bg-[#0B0D12] hover:text-[#F5F5F7]'
            }`}
          >
            <FileText className="h-3 w-3 shrink-0 text-[#7C6CFF]" />
            <span className="max-w-[140px] truncate">{src.document_name || 'PDF'}</span>
            {src.page && (
              <span className="text-[11px] font-medium text-[#37C9B5]">
                p.{src.page}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
