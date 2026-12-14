import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Send,
  FileText,
  Check,
  Copy,
  RotateCcw,
  Trash2,
  Loader2,
  AlertCircle,
  ChevronDown,
  Bot,
  User as UserIcon,
  Upload,
  PanelRightOpen,
  PanelRightClose,
  Download,
} from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import MarkdownRenderer from '../components/MarkdownRenderer';
import SourceCitations from '../components/SourceCitations';
import ConfirmModal from '../components/ConfirmModal';
import { useToast } from '../contexts/ToastContext';
import { listDocuments, getCachedDocuments, uploadDocument } from '../services/documentService';
import { getChat, getCachedChatDetail, deleteChat, streamChatMessage } from '../services/chatService';
import { extractErrorMessage } from '../services/api';
import { exportChatAsMarkdown, exportChatAsPdf } from '../utils/exportChat';

const PdfViewerPanel = lazy(() => import('../components/PdfViewerPanel'));

export default function ChatPage() {
  const { chatId: routeChatId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [documents, setDocuments] = useState(() =>
    (getCachedDocuments() || []).filter((d) => d.status === 'completed')
  );
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [docSelectorOpen, setDocSelectorOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Split-screen PDF viewer state
  const [pdfOpen, setPdfOpen] = useState(false);
  const [viewerDocId, setViewerDocId] = useState(null);
  const [viewerPage, setViewerPage] = useState(1);
  const [viewerHighlight, setViewerHighlight] = useState('');
  const [activeSource, setActiveSource] = useState(null);

  const [activeChatId, setActiveChatId] = useState(routeChatId || null);
  const [chatTitle, setChatTitle] = useState('New Conversation');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');

  const [loadingChat, setLoadingChat] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [error, setError] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const messagesEndRef = useRef(null);
  const dropdownRef = useRef(null);
  const exportMenuRef = useRef(null);
  const uploadInputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDocSelectorOpen(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  // Load user's completed documents
  useEffect(() => {
    const loadDocs = async () => {
      try {
        const docs = await listDocuments();
        const completed = (Array.isArray(docs) ? docs : []).filter(
          (d) => d.status === 'completed'
        );
        setDocuments(completed);

        const paramDocId = searchParams.get('docId');
        if (paramDocId && completed.some((d) => d.id === paramDocId)) {
          setSelectedDocIds([paramDocId]);
          setViewerDocId(paramDocId);
          setViewerPage(1);
          setViewerHighlight('');
          setPdfOpen(true);
        } else if (completed.length > 0 && selectedDocIds.length === 0 && !routeChatId) {
          setSelectedDocIds(completed.map((d) => d.id));
          setViewerDocId(completed[0].id);
        }
      } catch {
        // Handled cleanly if backend is offline
      }
    };
    loadDocs();
  }, []);

  // Sync ?docId=... when navigating to chat from Dashboard or Documents
  useEffect(() => {
    const paramDocId = searchParams.get('docId');
    if (paramDocId && documents.some((d) => d.id === paramDocId)) {
      setSelectedDocIds([paramDocId]);
      setViewerDocId(paramDocId);
      setViewerPage(1);
      setViewerHighlight('');
      setPdfOpen(true);
    }
  }, [searchParams, documents]);

  // Prefill prompt from Dashboard quick suggestions (?q=...)
  useEffect(() => {
    const q = searchParams.get('q');
    if (q) {
      setInput(q);
      const next = new URLSearchParams(searchParams);
      next.delete('q');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Load existing conversation when routeChatId changes (including recent chats!)
  useEffect(() => {
    if (!routeChatId) {
      setActiveChatId(null);
      setChatTitle('New Conversation');
      setMessages([]);
      setError('');
      setActiveSource(null);
      setViewerHighlight('');
      return;
    }

    const fetchExistingChat = async () => {
      const cached = getCachedChatDetail(routeChatId);
      if (cached) {
        setActiveChatId(cached.id);
        setChatTitle(cached.title || 'Conversation');
        setMessages(Array.isArray(cached.messages) ? cached.messages : []);
        if (Array.isArray(cached.document_ids) && cached.document_ids.length > 0) {
          setSelectedDocIds(cached.document_ids);
        }
      } else {
        setLoadingChat(true);
      }
      setError('');
      try {
        const data = await getChat(routeChatId);
        setActiveChatId(data.id);
        setChatTitle(data.title || 'Conversation');
        const loadedMessages = Array.isArray(data.messages) ? data.messages : [];
        setMessages(loadedMessages);

        if (Array.isArray(data.document_ids) && data.document_ids.length > 0) {
          setSelectedDocIds(data.document_ids);
        }

        // Open PDF viewer for recent chat & highlight the latest cited source if present
        const lastWithSources = [...loadedMessages]
          .reverse()
          .find((m) => Array.isArray(m.sources) && m.sources.length > 0);

        if (lastWithSources) {
          const firstSrc = lastWithSources.sources[0];
          setActiveSource(firstSrc);
          setViewerDocId(firstSrc.document_id);
          setViewerPage(firstSrc.page || 1);
          setViewerHighlight(firstSrc.excerpt || '');
          setPdfOpen(true);
        } else if (Array.isArray(data.document_ids) && data.document_ids.length > 0) {
          setViewerDocId(data.document_ids[0]);
          setViewerPage(1);
          setViewerHighlight('');
          setPdfOpen(true);
        }
      } catch (err) {
        setError(extractErrorMessage(err, 'Could not load this conversation.'));
      } finally {
        setLoadingChat(false);
      }
    };

    fetchExistingChat();
  }, [routeChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isGenerating]);

  const handleSelectSource = (src) => {
    if (!src) return;
    setActiveSource(src);
    setViewerDocId(src.document_id);
    setViewerPage(src.page || 1);
    setViewerHighlight(src.excerpt || '');
    setPdfOpen(true);
  };

  const handleInlinePdfUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Only PDF (.pdf) files are supported.', 'error');
      return;
    }

    setUploadingPdf(true);
    try {
      const newDoc = await uploadDocument(file);
      setDocuments((prev) => [newDoc, ...prev.filter((d) => d.id !== newDoc.id)]);
      setSelectedDocIds((prev) => Array.from(new Set([...prev, newDoc.id])));
      setViewerDocId(newDoc.id);
      setViewerPage(1);
      setViewerHighlight('');
      setPdfOpen(true);
      showToast(`"${newDoc.filename}" uploaded and ready.`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to upload PDF.'), 'error');
    } finally {
      setUploadingPdf(false);
    }
  };

  const toggleDocSelection = (docId) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleCopyAnswer = async (msgId, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 1800);
    } catch {
      showToast('Unable to copy to clipboard.', 'error');
    }
  };

  const runPrompt = async (promptText, { isRegenerate = false } = {}) => {
    const trimmed = promptText.trim();
    if (!trimmed || isGenerating) return;

    if (documents.length === 0) {
      setError('Please upload at least one PDF document before asking questions.');
      return;
    }

    if (selectedDocIds.length === 0) {
      setError('Select at least one document in the selector above to search.');
      return;
    }

    setError('');
    setIsGenerating(true);

    const userMsgId = `user-${Date.now()}`;
    const assistantMsgId = `assistant-${Date.now() + 1}`;

    setMessages((prev) => {
      const base = isRegenerate
        ? prev.slice(0, -1)
        : [...prev, { id: userMsgId, role: 'user', content: trimmed }];
      return [
        ...base,
        {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          sources: [],
          streaming: true,
        },
      ];
    });

    if (!isRegenerate) {
      setInput('');
    }

    abortRef.current = new AbortController();
    let resolvedChatId = activeChatId;

    try {
      await streamChatMessage(
        {
          chatId: activeChatId,
          message: trimmed,
          documentIds: selectedDocIds,
        },
        {
          signal: abortRef.current.signal,
          onMeta: (meta) => {
            if (meta.chat_id) {
              resolvedChatId = meta.chat_id;
              setActiveChatId(meta.chat_id);
            }
            if (meta.title) {
              setChatTitle(meta.title);
            }
          },
          onToken: (chunk) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: (m.content || '') + chunk } : m
              )
            );
          },
          onSources: (sources) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, sources } : m))
            );
            if (Array.isArray(sources) && sources.length > 0) {
              handleSelectSource(sources[0]);
            }
          },
          onDone: (doneEvent) => {
            const finalSources = doneEvent?.sources || [];
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: doneEvent?.answer ?? m.content,
                      sources: finalSources,
                      streaming: false,
                    }
                  : m
              )
            );
            if (finalSources.length > 0) {
              handleSelectSource(finalSources[0]);
            }
          },
        }
      );

      setRefreshSignal((s) => s + 1);
      if (!routeChatId && resolvedChatId) {
        navigate(`/chat/${resolvedChatId}`, { replace: true });
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      const friendly = err.message || 'Unable to generate a response. Please try again.';
      setError(friendly);
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId || m.content));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runPrompt(input);
  };

  const handleRegenerate = () => {
    if (isGenerating || messages.length < 2) return;
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUserMessage) {
      runPrompt(lastUserMessage.content, { isRegenerate: true });
    }
  };

  const handleClearChat = async () => {
    if (!activeChatId) {
      setMessages([]);
      setError('');
      setClearConfirmOpen(false);
      return;
    }
    setClearing(true);
    try {
      await deleteChat(activeChatId);
      setMessages([]);
      setActiveChatId(null);
      setChatTitle('New Conversation');
      setRefreshSignal((s) => s + 1);
      setClearConfirmOpen(false);
      navigate('/chat', { replace: true });
      showToast('Conversation cleared.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to clear conversation.'), 'error');
    } finally {
      setClearing(false);
    }
  };

  const selectedDocs = documents.filter((d) => selectedDocIds.includes(d.id));
  const viewerDocuments = selectedDocs.length > 0 ? selectedDocs : documents;

  const selectedLabel =
    documents.length === 0
      ? 'No PDFs'
      : selectedDocIds.length === documents.length
      ? `All PDFs (${documents.length})`
      : selectedDocIds.length === 0
      ? 'Select PDF'
      : selectedDocIds.length === 1
      ? documents.find((d) => d.id === selectedDocIds[0])?.filename || '1 PDF'
      : `${selectedDocIds.length} PDFs`;

  return (
    <DashboardLayout refreshSignal={refreshSignal}>
      <div className="flex h-full overflow-hidden">
        {/* Left: Chat Section */}
        <div className="flex flex-1 flex-col min-w-0 h-full">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B0D12] px-4 py-2.5">
            <h1 className="truncate text-sm font-medium text-[#F5F5F7] max-w-[220px] sm:max-w-xs">
              {chatTitle}
            </h1>

            <div className="flex items-center gap-2">
              {/* Hidden file input for quick upload inside chat */}
              <input
                ref={uploadInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={handleInlinePdfUpload}
              />

              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#171B25] px-2.5 py-1.5 text-xs text-[#F5F5F7] hover:bg-[#1D2230] transition-colors disabled:opacity-50"
              >
                {uploadingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7C6CFF]" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-[#7C6CFF]" />
                )}
                <span className="hidden sm:inline">
                  {uploadingPdf ? 'Indexing...' : 'Upload PDF'}
                </span>
              </button>

              {/* Document Selector */}
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setDocSelectorOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#171B25] px-2.5 py-1.5 text-xs text-[#F5F5F7] hover:bg-[#1D2230] transition-colors"
                >
                  <FileText className="h-3.5 w-3.5 text-[#37C9B5]" />
                  <span className="max-w-[130px] truncate">{selectedLabel}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#969BAA]" />
                </button>

                {docSelectorOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl border border-white/10 bg-[#171B25] p-2 shadow-2xl z-30">
                    <div className="flex items-center justify-between px-2 py-1.5 border-b border-white/5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#969BAA]">
                        Documents to Search
                      </span>
                      {documents.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDocIds(
                              selectedDocIds.length === documents.length
                                ? []
                                : documents.map((d) => d.id)
                            )
                          }
                          className="text-[11px] text-[#7C6CFF] hover:text-[#A398FF]"
                        >
                          {selectedDocIds.length === documents.length ? 'Clear all' : 'Select all'}
                        </button>
                      )}
                    </div>

                    {documents.length === 0 ? (
                      <p className="p-3 text-center text-xs text-[#969BAA]">
                        Upload a PDF to start chatting.
                      </p>
                    ) : (
                      <ul className="mt-1 max-h-60 overflow-y-auto space-y-1">
                        {documents.map((doc) => {
                          const checked = selectedDocIds.includes(doc.id);
                          return (
                            <li key={doc.id}>
                              <button
                                type="button"
                                onClick={() => toggleDocSelection(doc.id)}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-white/5 transition-colors"
                              >
                                <span className="truncate text-[#F5F5F7]">{doc.filename}</span>
                                <span
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                    checked
                                      ? 'border-[#7C6CFF] bg-[#7C6CFF] text-white'
                                      : 'border-white/20 bg-transparent'
                                  }`}
                                >
                                  {checked && <Check className="h-3 w-3" />}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Toggle PDF Viewer */}
              {documents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!viewerDocId && viewerDocuments[0]) {
                      setViewerDocId(viewerDocuments[0].id);
                    }
                    setPdfOpen((prev) => !prev);
                  }}
                  title={pdfOpen ? 'Hide PDF panel' : 'Show PDF panel'}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                    pdfOpen
                      ? 'bg-[#7C6CFF]/15 text-[#D7D2FF]'
                      : 'bg-[#171B25] text-[#969BAA] hover:text-[#F5F5F7]'
                  }`}
                >
                  {pdfOpen ? (
                    <PanelRightClose className="h-3.5 w-3.5" />
                  ) : (
                    <PanelRightOpen className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden md:inline">{pdfOpen ? 'Hide PDF' : 'Show PDF'}</span>
                </button>
              )}

              {messages.length > 0 && (
                <>
                  <div className="relative" ref={exportMenuRef}>
                    <button
                      type="button"
                      onClick={() => setExportMenuOpen((prev) => !prev)}
                      title="Export conversation"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#171B25] px-2.5 py-1.5 text-xs text-[#969BAA] hover:bg-[#1D2230] hover:text-[#F5F5F7] transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Export</span>
                    </button>

                    {exportMenuOpen && (
                      <div className="absolute right-0 mt-2 w-48 rounded-xl border border-white/10 bg-[#171B25] p-1.5 shadow-2xl z-30 animate-modal-in">
                        <button
                          type="button"
                          onClick={() => {
                            exportChatAsMarkdown({
                              title: chatTitle,
                              messages,
                              documents: selectedDocs,
                            });
                            setExportMenuOpen(false);
                            showToast('Exported chat as Markdown (.md).', 'success');
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[#F5F5F7] hover:bg-white/5 transition-colors"
                        >
                          Export as Markdown (.md)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const opened = exportChatAsPdf({
                              title: chatTitle,
                              messages,
                              documents: selectedDocs,
                            });
                            setExportMenuOpen(false);
                            if (!opened) {
                              showToast(
                                'Pop-up blocked. Allow pop-ups to print or save as PDF.',
                                'error'
                              );
                            }
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[#F5F5F7] hover:bg-white/5 transition-colors"
                        >
                          Print / Save as PDF
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setClearConfirmOpen(true)}
                    title="Clear conversation"
                    className="rounded-lg bg-[#171B25] p-1.5 text-[#969BAA] hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            <div className="mx-auto max-w-2xl space-y-6">
              {loadingChat ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3">
                  <Loader2 className="h-6 w-6 animate-spin text-[#7C6CFF]" />
                  <p className="text-sm text-[#969BAA]">Loading conversation...</p>
                </div>
              ) : messages.length === 0 ? (
                <div className="py-16 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#7C6CFF]/15 text-[#7C6CFF]">
                    <Bot className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-[#F5F5F7]">
                    Ask anything about your PDF
                  </h2>
                  <p className="mt-1.5 text-sm text-[#969BAA] max-w-sm mx-auto">
                    {documents.length === 0
                      ? 'Upload a PDF to view it alongside the chat and ask questions.'
                      : 'Ask a question below — the matching section will highlight in the PDF viewer.'}
                  </p>

                  {documents.length > 0 && (
                    <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-md mx-auto">
                      {[
                        'Summarize this document',
                        'What are the key takeaways?',
                        'Explain the main concepts',
                      ].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => runPrompt(suggestion)}
                          className="rounded-full bg-[#171B25] px-3 py-1.5 text-xs text-[#969BAA] hover:bg-[#1D2230] hover:text-[#F5F5F7] transition-colors"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}

                  {documents.length === 0 && (
                    <button
                      type="button"
                      disabled={uploadingPdf}
                      onClick={() => uploadInputRef.current?.click()}
                      className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#7C6CFF] px-4 py-2 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors"
                    >
                      <Upload className="h-4 w-4" />
                      Upload PDF
                    </button>
                  )}
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const isLastAssistant = !isUser && idx === messages.length - 1;

                  return (
                    <div
                      key={msg.id || idx}
                      className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isUser && (
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#7C6CFF]/15 text-[#7C6CFF] mt-0.5">
                          <Bot className="h-4 w-4" />
                        </div>
                      )}

                      <div
                        className={`max-w-[88%] rounded-xl px-4 py-3 ${
                          isUser
                            ? 'bg-[#7C6CFF]/20 text-[#F5F5F7]'
                            : 'bg-[#171B25] text-[#F5F5F7] w-full'
                        }`}
                      >
                        {isUser ? (
                          <p className="text-sm whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </p>
                        ) : (
                          <>
                            {msg.streaming && !msg.content ? (
                              <div className="flex items-center gap-2 text-xs text-[#969BAA] py-1">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7C6CFF]" />
                                Searching PDF...
                              </div>
                            ) : (
                              <MarkdownRenderer content={msg.content} />
                            )}

                            <SourceCitations
                              sources={msg.sources}
                              activeSource={activeSource}
                              onSelectSource={handleSelectSource}
                            />

                            {!msg.streaming && msg.content && (
                              <div className="mt-2.5 flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleCopyAnswer(msg.id || idx, msg.content)}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#969BAA] hover:bg-white/5 hover:text-[#F5F5F7] transition-colors"
                                >
                                  {copiedMsgId === (msg.id || idx) ? (
                                    <>
                                      <Check className="h-3 w-3 text-[#37C9B5]" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      Copy
                                    </>
                                  )}
                                </button>

                                {isLastAssistant && (
                                  <button
                                    type="button"
                                    disabled={isGenerating}
                                    onClick={handleRegenerate}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#969BAA] hover:bg-white/5 hover:text-[#F5F5F7] transition-colors disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Regenerate
                                  </button>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {isUser && (
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#171B25] text-[#969BAA] mt-0.5">
                          <UserIcon className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {error && (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Input Composer */}
          <div className="bg-[#0B0D12] px-4 sm:px-6 py-3.5">
            <form onSubmit={handleSubmit} className="mx-auto max-w-2xl">
              <div className="flex items-end gap-2 rounded-xl bg-[#171B25] p-2 focus-within:ring-1 focus-within:ring-[#7C6CFF]/50 transition-all">
                <textarea
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit(e);
                    }
                  }}
                  placeholder="Ask a question about your PDF... (Enter to send)"
                  className="max-h-36 flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm text-[#F5F5F7] placeholder-[#686E80] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isGenerating || !input.trim()}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#7C6CFF] text-white hover:bg-[#6A58F5] transition-colors disabled:opacity-40"
                  aria-label="Send message"
                >
                  {isGenerating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Interactive PDF Viewer Panel (Desktop Split + Mobile Drawer) */}
        {pdfOpen && viewerDocuments.length > 0 && (
          <div className="fixed inset-0 z-40 lg:static lg:z-auto lg:w-[46%] xl:w-[48%] lg:shrink-0 h-full animate-panel-in">
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center border-l border-white/10 bg-[#11141C]">
                  <Loader2 className="h-5 w-5 animate-spin text-[#7C6CFF]" />
                </div>
              }
            >
              <PdfViewerPanel
                documents={viewerDocuments}
                activeDocumentId={viewerDocId}
                targetPage={viewerPage}
                highlightText={viewerHighlight}
                onSelectDocument={(id) => {
                  setViewerDocId(id);
                  setViewerPage(1);
                  setViewerHighlight('');
                }}
                onClose={() => setPdfOpen(false)}
              />
            </Suspense>
          </div>
        )}
      </div>

      <ConfirmModal
        open={clearConfirmOpen}
        title="Clear conversation?"
        description="This removes the current conversation history permanently."
        confirmLabel="Clear Chat"
        loading={clearing}
        onConfirm={handleClearChat}
        onCancel={() => setClearConfirmOpen(false)}
      />
    </DashboardLayout>
  );
}
