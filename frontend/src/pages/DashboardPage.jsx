import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, MessageSquare, ArrowRight } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import PdfDropzone from '../components/PdfDropzone';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { listDocuments } from '../services/documentService';
import { listChats } from '../services/chatService';
import { formatFileSize, formatRelativeTime } from '../utils/formatters';

const QUICK_SUGGESTIONS = [
  'Summarize the key concepts from my PDFs',
  'What are the main advantages and limitations?',
  'List important definitions or formulas',
  'Compare the main approaches covered',
];

export default function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState([]);
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshSignal, setRefreshSignal] = useState(0);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        const [docsData, chatsData] = await Promise.all([
          listDocuments().catch(() => []),
          listChats().catch(() => []),
        ]);
        setDocuments(Array.isArray(docsData) ? docsData : []);
        setChats(Array.isArray(chatsData) ? chatsData : []);
      } finally {
        setLoading(false);
      }
    };
    loadDashboardData();
  }, [refreshSignal]);

  const completedDocs = documents.filter((d) => d.status === 'completed');
  const totalPages = completedDocs.reduce((sum, d) => sum + (d.page_count || 0), 0);
  const recentDocs = documents.slice(0, 4);
  const recentChats = chats.slice(0, 4);
  const firstName = user?.displayName ? user.displayName.split(' ')[0] : 'there';

  const handleUploadSuccess = (doc) => {
    showToast(`"${doc.filename}" is ready. Opening chat...`, 'success');
    navigate(`/chat?docId=${doc.id}`);
  };

  return (
    <DashboardLayout refreshSignal={refreshSignal}>
      <div className="mx-auto max-w-4xl px-4 sm:px-8 py-10 space-y-10">
        {/* Clean Header + Compact Stats */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F7]">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1.5 text-sm text-[#969BAA]">
              {loading
                ? 'Loading workspace...'
                : `${documents.length} ${documents.length === 1 ? 'document' : 'documents'} · ${totalPages} pages · ${chats.length} ${chats.length === 1 ? 'chat' : 'chats'}`}
            </p>
          </div>

          <Link
            to="/chat"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C6CFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors shrink-0"
          >
            <MessageSquare className="h-4 w-4" />
            Ask AI
          </Link>
        </div>

        {/* Direct Dropzone (No Outer Wrapper Box) */}
        <section className="space-y-4">
          <PdfDropzone onUploadSuccess={handleUploadSuccess} />

          {/* Simple Quick Suggestions */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-[#686E80] mr-1">Try asking:</span>
            {QUICK_SUGGESTIONS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => navigate(`/chat?q=${encodeURIComponent(prompt)}`)}
                className="rounded-full border border-white/10 bg-[#171B25]/70 px-3 py-1 text-xs text-[#969BAA] hover:border-[#7C6CFF]/50 hover:text-[#F5F5F7] transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </section>

        {/* Clean Two-Column Lists (No Heavy Nested Boxes) */}
        <div className="grid gap-8 md:grid-cols-2 pt-2 border-t border-white/8">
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
                    className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 bg-[#171B25]/60 hover:bg-[#171B25] transition-colors"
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

          {/* Recent Conversations */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-medium text-[#F5F5F7]">Recent Conversations</h2>
              <Link
                to="/chat"
                className="text-xs text-[#969BAA] hover:text-[#F5F5F7] transition-colors"
              >
                New chat &rarr;
              </Link>
            </div>

            {recentChats.length === 0 ? (
              <p className="py-4 text-xs text-[#686E80]">
                No conversations yet. Start a chat to ask questions.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {recentChats.map((chat) => (
                  <li key={chat.id}>
                    <Link
                      to={`/chat/${chat.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 bg-[#171B25]/60 hover:bg-[#171B25] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MessageSquare className="h-4 w-4 shrink-0 text-[#37C9B5]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm text-[#F5F5F7]">
                            {chat.title || 'Untitled Chat'}
                          </p>
                          <p className="text-xs text-[#686E80]">
                            {formatRelativeTime(chat.updated_at || chat.created_at)}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#686E80]" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
