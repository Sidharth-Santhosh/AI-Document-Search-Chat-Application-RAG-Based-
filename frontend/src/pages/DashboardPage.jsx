import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import PdfDropzone from '../components/PdfDropzone';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { listDocuments, getCachedDocuments } from '../services/documentService';
import { listChats, getCachedChats } from '../services/chatService';
import { formatFileSize } from '../utils/formatters';

export default function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState(() => getCachedDocuments() || []);
  const [chatCount, setChatCount] = useState(() => (getCachedChats() || []).length);
  const [loading, setLoading] = useState(() => getCachedDocuments() === null);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        const [docsData, chatsData] = await Promise.all([
          listDocuments().catch(() => []),
          listChats().catch(() => []),
        ]);
        setDocuments(Array.isArray(docsData) ? docsData : []);
        setChatCount(Array.isArray(chatsData) ? chatsData.length : 0);
      } finally {
        setLoading(false);
      }
    };
    loadDashboardData();
  }, []);

  const completedDocs = documents.filter((d) => d.status === 'completed');
  const totalPages = completedDocs.reduce((sum, d) => sum + (d.page_count || 0), 0);
  const recentDocs = documents.slice(0, 5);
  const firstName = user?.displayName ? user.displayName.split(' ')[0] : 'there';

  const handleUploadSuccess = (doc) => {
    showToast(`"${doc.filename}" is ready. Opening chat...`, 'success');
    navigate(`/chat?docId=${doc.id}`);
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl px-4 sm:px-8 py-10 space-y-9">
        {/* Clean Header */}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F7]">
            Welcome back, {firstName}
          </h1>
          <p className="mt-1.5 text-sm text-[#969BAA]">
            {loading
              ? 'Loading workspace...'
              : `${documents.length} ${documents.length === 1 ? 'document' : 'documents'} · ${totalPages} pages · ${chatCount} ${chatCount === 1 ? 'chat' : 'chats'}`}
          </p>
        </div>

        {/* Upload Dropzone */}
        <section>
          <PdfDropzone onUploadSuccess={handleUploadSuccess} />
        </section>

        {/* Recent Documents */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium text-[#F5F5F7]">Recent Documents</h2>
            <Link
              to="/documents"
              className="text-xs text-[#969BAA] hover:text-[#F5F5F7] transition-colors"
            >
              View all &rarr;
            </Link>
          </div>

          {recentDocs.length === 0 ? (
            <p className="py-4 text-xs text-[#686E80]">
              No PDFs uploaded yet. Drop a file above to get started.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {recentDocs.map((doc) => (
                <li
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 bg-[#171B25]/60 hover:bg-[#171B25] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="h-4 w-4 shrink-0 text-[#7C6CFF]" />
                    <div className="min-w-0">
                      <p className="truncate text-sm text-[#F5F5F7]">{doc.filename}</p>
                      <p className="text-xs text-[#686E80]">
                        {formatFileSize(doc.file_size)} &bull; {doc.page_count || 0} pages
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {doc.status !== 'completed' && <StatusBadge status={doc.status} />}
                    {doc.status === 'completed' && (
                      <button
                        type="button"
                        onClick={() => navigate(`/chat?docId=${doc.id}`)}
                        className="rounded-md px-2.5 py-1 text-xs font-medium text-[#A398FF] hover:bg-[#7C6CFF]/15 transition-colors"
                      >
                        Chat
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
