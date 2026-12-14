import { useRef, useState } from 'react';
import { UploadCloud, FileText, CheckCircle2, AlertCircle, Loader2, X } from 'lucide-react';
import { uploadDocument } from '../services/documentService';
import { extractErrorMessage } from '../services/api';
import { formatFileSize } from '../utils/formatters';

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

export default function PdfDropzone({ onUploadSuccess, compact = false }) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploads, setUploads] = useState([]);

  const updateUploadItem = (id, patch) => {
    setUploads((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeUploadItem = (id) => {
    setUploads((prev) => prev.filter((item) => item.id !== id));
  };

  const validateFile = (file) => {
    if (!file) return 'No file selected.';
    const isPdfName = file.name.toLowerCase().endsWith('.pdf');
    const isPdfMime = !file.type || file.type === 'application/pdf';
    if (!isPdfName || !isPdfMime) {
      return 'Only PDF files (.pdf) are supported.';
    }
    if (file.size === 0) {
      return 'The selected PDF file is empty (0 bytes).';
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `File is too large (${formatFileSize(file.size)}). Maximum allowed size is 25 MB.`;
    }
    return null;
  };

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    for (const file of files) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const validationError = validateFile(file);

      if (validationError) {
        setUploads((prev) => [
          {
            id,
            name: file.name,
            size: file.size,
            status: 'failed',
            progress: 0,
            message: validationError,
          },
          ...prev,
        ]);
        continue;
      }

      setUploads((prev) => [
        {
          id,
          name: file.name,
          size: file.size,
          status: 'uploading',
          progress: 0,
          message: 'Uploading PDF...',
        },
        ...prev,
      ]);

      try {
        const result = await uploadDocument(file, (percent) => {
          if (percent >= 100) {
            updateUploadItem(id, {
              progress: 100,
              status: 'processing',
              message: 'Extracting text & generating FAISS embeddings...',
            });
          } else {
            updateUploadItem(id, {
              progress: percent,
              status: 'uploading',
              message: `Uploading PDF (${percent}%)...`,
            });
          }
        });

        updateUploadItem(id, {
          status: result.status || 'completed',
          progress: 100,
          message: `Indexed ${result.page_count || 0} pages (${result.chunk_count || 0} chunks)`,
        });

        onUploadSuccess?.(result);
      } catch (err) {
        updateUploadItem(id, {
          status: 'failed',
          progress: 0,
          message: extractErrorMessage(err, 'Failed to process PDF document.'),
        });
      }
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={`group cursor-pointer rounded-xl border border-dashed transition-all ${
          compact ? 'p-5' : 'p-8'
        } ${
          isDragging
            ? 'border-[#7C6CFF] bg-[#7C6CFF]/10'
            : 'border-white/15 bg-[#171B25]/70 hover:border-[#7C6CFF]/60 hover:bg-[#171B25]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7C6CFF]/15 border border-[#7C6CFF]/25 text-[#7C6CFF] group-hover:scale-105 transition-transform">
            <UploadCloud className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-medium text-[#F5F5F7]">
            Drag &amp; drop PDF files here, or{' '}
            <span className="text-[#7C6CFF] underline-offset-4 group-hover:underline">
              browse computer
            </span>
          </p>
          <p className="mt-1 text-xs text-[#969BAA]">
            Supports text-based PDFs up to 25 MB. Page numbers are indexed automatically.
          </p>
        </div>
      </div>

      {uploads.length > 0 && (
        <div className="space-y-2">
          {uploads.map((item) => {
            const isFailed = item.status === 'failed';
            const isDone = item.status === 'completed';

            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-white/10 bg-[#171B25] px-3.5 py-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="mt-0.5 shrink-0">
                    {isFailed ? (
                      <AlertCircle className="h-4 w-4 text-rose-400" />
                    ) : isDone ? (
                      <CheckCircle2 className="h-4 w-4 text-[#37C9B5]" />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-[#7C6CFF]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 text-[#969BAA] shrink-0" />
                      <span className="truncate text-sm font-medium text-[#F5F5F7]">
                        {item.name}
                      </span>
                      <span className="text-xs text-[#969BAA] shrink-0">
                        ({formatFileSize(item.size)})
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 text-xs ${
                        isFailed
                          ? 'text-rose-400'
                          : isDone
                          ? 'text-[#37C9B5]'
                          : 'text-[#969BAA]'
                      }`}
                    >
                      {item.message}
                    </p>
                    {(item.status === 'uploading' || item.status === 'processing') && (
                      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full bg-[#7C6CFF] transition-all duration-300"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
                {(isDone || isFailed) && (
                  <button
                    type="button"
                    onClick={() => removeUploadItem(item.id)}
                    className="text-[#969BAA] hover:text-[#F5F5F7] transition-colors"
                    aria-label="Dismiss upload item"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
