import { useEffect, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  MessageSquarePlus,
  MessageSquare,
  Settings,
  LogOut,
  Menu,
  X,
  Pencil,
  Trash2,
  Check,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import ConfirmModal from '../components/ConfirmModal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { listChats, getCachedChats, renameChat, deleteChat } from '../services/chatService';
import { extractErrorMessage } from '../services/api';
import { getInitials } from '../utils/formatters';

export default function DashboardLayout({ children, refreshSignal = 0, onChatsUpdated }) {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { chatId: activeChatId } = useParams();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [chats, setChats] = useState(() => getCachedChats() || []);
  const [editingChatId, setEditingChatId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [chatToDelete, setChatToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchChats = async () => {
    try {
      const data = await listChats();
      setChats(Array.isArray(data) ? data : []);
    } catch {
      // Backend may not be running yet; avoid noisy errors on sidebar mount
    }
  };

  useEffect(() => {
    fetchChats();
  }, [refreshSignal, activeChatId]);

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login');
    } catch {
      showToast('Failed to log out. Please try again.', 'error');
    }
  };

  const handleStartRename = (e, chat) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingChatId(chat.id);
    setEditingTitle(chat.title);
  };

  const handleSaveRename = async (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingChatId(null);
      return;
    }
    try {
      await renameChat(id, trimmed);
      setChats((prev) => prev.map((c) => (c.id === id ? { ...c, title: trimmed } : c)));
      onChatsUpdated?.();
    } catch (err) {
      showToast(extractErrorMessage(err, 'Unable to rename conversation.'), 'error');
    } finally {
      setEditingChatId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!chatToDelete) return;
    setDeleting(true);
    try {
      await deleteChat(chatToDelete.id);
      setChats((prev) => prev.filter((c) => c.id !== chatToDelete.id));
      showToast('Conversation deleted.', 'success');
      onChatsUpdated?.();
      if (activeChatId === chatToDelete.id) {
        navigate('/chat');
      }
      setChatToDelete(null);
    } catch (err) {
      showToast(extractErrorMessage(err, 'Failed to delete conversation.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const navLinkClass = ({ isActive }) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#7C6CFF]/15 text-[#F5F5F7] border border-[#7C6CFF]/25'
        : 'text-[#969BAA] hover:bg-white/5 hover:text-[#F5F5F7] border border-transparent'
    }`;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#11141C]">
      <div className="flex items-center justify-between px-4 py-4">
        <BrandLogo to="/dashboard" size="sm" showSubtitle />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-[#969BAA] hover:text-[#F5F5F7]"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            navigate('/chat');
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7C6CFF] px-3 py-2.5 text-sm font-medium text-white hover:bg-[#6A58F5] transition-colors"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Chat
        </button>
      </div>

      <nav className="px-3 space-y-1">
        <NavLink to="/dashboard" className={navLinkClass} onClick={() => setMobileOpen(false)}>
          <LayoutDashboard className="h-4 w-4" />
          Dashboard
        </NavLink>
        <NavLink to="/documents" className={navLinkClass} onClick={() => setMobileOpen(false)}>
          <FileText className="h-4 w-4" />
          My Documents
        </NavLink>
        <NavLink to="/settings" className={navLinkClass} onClick={() => setMobileOpen(false)}>
          <Settings className="h-4 w-4" />
          Settings
        </NavLink>
      </nav>

      {/* Chat History */}
      <div className="mt-5 flex-1 overflow-y-auto px-3">
        <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#686E80]">
          Chat History
        </div>
        {chats.length === 0 ? (
          <p className="px-2 py-2 text-xs text-[#686E80]">
            No conversations yet. Start a new chat to ask questions.
          </p>
        ) : (
          <ul className="space-y-1">
            {chats.map((chat) => {
              const isSelected = activeChatId === chat.id;
              const isEditing = editingChatId === chat.id;

              return (
                <li key={chat.id} className="group relative">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => handleSaveRename(e, chat.id)}
                      className="flex items-center gap-1 rounded-lg border border-[#7C6CFF]/40 bg-[#171B25] px-2 py-1.5"
                    >
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setEditingChatId(null);
                        }}
                        className="w-full bg-transparent text-xs text-[#F5F5F7] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="text-[#37C9B5] hover:text-white"
                        aria-label="Save title"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <NavLink
                      to={`/chat/${chat.id}`}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                        isSelected
                          ? 'bg-[#171B25] text-[#F5F5F7] border border-white/10'
                          : 'text-[#969BAA] hover:bg-white/5 hover:text-[#F5F5F7] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#969BAA]" />
                        <span className="truncate">{chat.title || 'Untitled Chat'}</span>
                      </div>
                      <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleStartRename(e, chat)}
                          className="rounded p-1 text-[#969BAA] hover:bg-white/10 hover:text-[#F5F5F7]"
                          aria-label="Rename conversation"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setChatToDelete(chat);
                          }}
                          className="rounded p-1 text-[#969BAA] hover:bg-rose-500/20 hover:text-rose-400"
                          aria-label="Delete conversation"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </NavLink>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* User Profile & Logout */}
      <div className="p-3">
        <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7C6CFF]/20 border border-[#7C6CFF]/40 text-xs font-semibold text-[#F5F5F7]">
              {getInitials(user?.displayName, user?.email)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[#F5F5F7]">
                {user?.displayName || 'User'}
              </p>
              <p className="truncate text-[11px] text-[#969BAA]">{user?.email || ''}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="rounded-md p-1.5 text-[#969BAA] hover:bg-white/10 hover:text-rose-400 transition-colors"
            aria-label="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#0B0D12] text-[#F5F5F7]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-full">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Mobile Top Bar */}
        <header className="flex lg:hidden items-center justify-between border-b border-white/5 bg-[#11141C] px-4 py-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-[#969BAA] hover:bg-white/5 hover:text-[#F5F5F7]"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandLogo to="/dashboard" size="sm" />
          <div className="w-8" />
        </header>

        <main className="flex-1 overflow-y-auto">
          <div className="h-full animate-page-in">{children}</div>
        </main>
      </div>

      <ConfirmModal
        open={Boolean(chatToDelete)}
        title="Delete conversation?"
        description={`This will permanently delete "${chatToDelete?.title || 'this conversation'}" and all its messages.`}
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setChatToDelete(null)}
      />
    </div>
  );
}
