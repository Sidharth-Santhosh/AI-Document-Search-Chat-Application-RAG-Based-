import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  Search,
  Trash2,
  Eye,
  MessageSquare,
  Plus,
  Loader2,
  Filter,
} from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import PdfDropzone from '../components/PdfDropzone';
import StatusBadge from '../components/StatusBadge';
import DocumentDetailModal from '../components/DocumentDetailModal';
import ConfirmModal from '../components/ConfirmModal';
import { useToast } from '../contexts/ToastContext';
import { listDocuments, getCachedDocuments, deleteDocument, getDocument } from '../services/documentService';
import { extractErrorMessage } from '../services/api';
import { formatDate, formatFileSize } from '../utils/formatters';

export default function DocumentsPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState(() => getCachedDocuments() || []);
  const [loading, setLoading] = useState(() => getCachedDocuments() === null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showUploader, setShowUploader] = useState(false);

  const [selectedDoc, setSelectedDoc] = useState(null);
  const [docToDelete, setDocToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchDocuments = async () => {
    if (getCachedDocuments() === null) setLoading(true);
    try {
      const data = await listDocuments();
      setDocuments(Array.isArray(data) ? data : []);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Unable to load documents.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      const matchesSearch = doc.filename
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase());
      const matchesStatus =
        statusFilter === 'all' || (doc.status || '').toLowerCase() === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [documents, searchQuery, statusFilter]);

  const handleOpenDetails = async (doc) => {
    setSelectedDoc(doc);
    try {
      const fresh = await getDocument(doc.id);
      setSelectedDoc(fresh);
    } catch {
      // Fall back to list item if detail fetch fails
    }
  };

  const handleConfirmDelete = async () => {
    if (!docToDelete) return;
    setDeleting(true);
    try {
      await deleteDocument(docToDelete.id);
      setDocuments((prev) => prev.filter((d) => d.id !== docToDelete.id));
      showToast(`Deleted "${docToDelete.filename}".`, 'success');
      setDocToDelete(null);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete document.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl px-4 sm:px-8 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#F5F5F7]">My Documents</h1>
            <p className="mt-1 text-sm text-[#969BAA]">
              Manage uploaded PDFs, inspect indexing stats, or remove files from your vector store.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowUploader((prev) => !prev)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C6CFF] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors shrink-0"
          >
            <Plus className="h-4 w-4" />
            {showUploader ? 'Hide Uploader' : 'Upload PDF'}
          </button>
        </div>

        {showUploader && (
          <div className="rounded-xl border border-white/10 bg-[#171B25]/60 p-5">
            <PdfDropzone
              compact
              onUploadSuccess={(newDoc) => {
                setDocuments((prev) => [newDoc, ...prev.filter((d) => d.id !== newDoc.id)]);
                showToast(`"${newDoc.filename}" uploaded and indexed.`, 'success');
              }}
            />
          </div>
        )}

        {/* Search & Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#969BAA]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PDFs by filename..."
              className="w-full rounded-lg border border-white/10 bg-[#171B25] py-2.5 pl-10 pr-4 text-sm text-[#F5F5F7] placeholder-[#686E80] focus:border-[#7C6CFF] focus:outline-none"
            />
          </div>

          <div className="relative flex items-center">
            <Filter className="absolute left-3 h-4 w-4 text-[#969BAA] pointer-events-none" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#171B25] py-2.5 pl-9 pr-8 text-sm text-[#F5F5F7] focus:border-[#7C6CFF] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="processing">Processing</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>

        {/* Documents Table / List */}
        <div className="overflow-hidden rounded-xl border border-white/5 bg-[#171B25]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <Loader2 className="h-6 w-6 animate-spin text-[#7C6CFF]" />
              <p className="text-sm text-[#969BAA]">Loading your documents...</p>
            </div>
          ) : filteredDocuments.length === 0 ? (
            <div className="py-16 px-4 text-center">
              <FileText className="mx-auto h-10 w-10 text-[#686E80]" />
              <h3 className="mt-3 text-sm font-medium text-[#F5F5F7]">
                {documents.length === 0 ? 'No PDFs uploaded yet' : 'No matching documents'}
              </h3>
              <p className="mt-1 text-xs text-[#969BAA]">
                {documents.length === 0
                  ? 'Click "Upload PDF" above to index your first document.'
                  : 'Try clearing your search query or changing the status filter.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/5 bg-[#11141C]/80 text-xs uppercase tracking-wider text-[#969BAA]">
                  <tr>
                    <th className="px-5 py-3.5 font-medium">Document Name</th>
                    <th className="px-4 py-3.5 font-medium">Size</th>
                    <th className="px-4 py-3.5 font-medium">Pages</th>
                    <th className="px-4 py-3.5 font-medium">Uploaded</th>
                    <th className="px-4 py-3.5 font-medium">Status</th>
                    <th className="px-5 py-3.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredDocuments.map((doc) => (
                    <tr
                      key={doc.id}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(doc)}
                          className="flex items-center gap-2.5 text-left font-medium text-[#F5F5F7] hover:text-[#A398FF] transition-colors"
                        >
                          <FileText className="h-4 w-4 shrink-0 text-[#7C6CFF]" />
                          <span className="max-w-[260px] truncate">{doc.filename}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#969BAA] whitespace-nowrap">
                        {formatFileSize(doc.file_size)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#969BAA] whitespace-nowrap">
                        {doc.page_count ?? 0}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#969BAA] whitespace-nowrap">
                        {formatDate(doc.created_at)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={doc.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {doc.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => navigate(`/chat?docId=${doc.id}`)}
                              title="Chat with this document"
                              className="rounded-md p-1.5 text-[#969BAA] hover:bg-[#7C6CFF]/15 hover:text-[#A398FF] transition-colors"
                            >
                              <MessageSquare className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenDetails(doc)}
                            title="Document details"
                            className="rounded-md p-1.5 text-[#969BAA] hover:bg-white/10 hover:text-[#F5F5F7] transition-colors"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDocToDelete(doc)}
                            title="Delete document"
                            className="rounded-md p-1.5 text-[#969BAA] hover:bg-rose-500/15 hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <DocumentDetailModal
        document={selectedDoc}
        onClose={() => setSelectedDoc(null)}
        onAskInChat={(doc) => {
          setSelectedDoc(null);
          navigate(`/chat?docId=${doc.id}`);
        }}
      />

      <ConfirmModal
        open={Boolean(docToDelete)}
        title="Delete document?"
        description={`Are you sure you want to delete "${docToDelete?.filename}"? Its PDF file and vector embeddings will be permanently removed.`}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDocToDelete(null)}
      />
    </DashboardLayout>
  );
}
