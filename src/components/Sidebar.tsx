import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookmarkCheck,
  Check,
  FileText,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { Conversation, WorkspaceView } from '../types/workspace';
import { BrandMark } from './BrandMark';

interface SidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: WorkspaceView;
  searchQuery: string;
  showArchived: boolean;
  savedPlansCount: number;
  uploadedFilesCount: number;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onChangeView: (view: WorkspaceView) => void;
  onSearchChange: (q: string) => void;
  onToggleArchived: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onArchiveConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onSaveAsProject: (id: string) => void;
  onOpenSearchModal: () => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  activeView,
  searchQuery,
  showArchived,
  savedPlansCount,
  uploadedFilesCount,
  isOpenMobile,
  onCloseMobile,
  onSelectConversation,
  onNewConversation,
  onChangeView,
  onSearchChange,
  onToggleArchived,
  onRenameConversation,
  onArchiveConversation,
  onDeleteConversation,
  onSaveAsProject,
  onOpenSearchModal,
}: SidebarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = conversations
    .filter((c) => (showArchived ? c.archived : !c.archived))
    .filter((c) =>
      searchQuery.trim()
        ? c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (c.context.product ?? '').toLowerCase().includes(searchQuery.toLowerCase())
        : true
    )
    .sort((a, b) => b.updatedTimestamp - a.updatedTimestamp);

  const commitRename = (id: string) => {
    const cleaned = renameDraft.trim();
    if (cleaned) {
      onRenameConversation(id, cleaned);
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const archivedCount = conversations.filter((c) => c.archived).length;

  const sidebarBody = (
    <aside
      className="flex h-full w-full flex-col rounded-[22px] border border-[#1E2B42] bg-[#0D1422] p-4 text-[#EDF2FA]"
      aria-label="Workspace navigation"
    >
      {/* Brand header */}
      <div className="mb-5 flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          onClick={() => {
            onChangeView('chat');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-90"
        >
          <BrandMark size="md" />
          <span className="font-display text-[17px] font-semibold tracking-tight text-white whitespace-nowrap">
            Spend It Right
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#8FA0BC] hover:bg-[#182339] hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary New Conversation button */}
      <button
        type="button"
        onClick={() => {
          onNewConversation();
          onCloseMobile();
        }}
        className="sir-gradient-bg sir-gradient-bg-hover mb-5 flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-[#08101E] transition-all active:scale-[0.99] whitespace-nowrap"
      >
        <Plus className="h-4 w-4 stroke-[2.3]" />
        <span>New conversation</span>
      </button>

      {/* Active workspace card */}
      <div className="mb-5">
        <p className="mb-2 px-1 text-[11px] font-medium tracking-[0.04em] text-[#7082A0]">
          Workspace
        </p>
        <button
          type="button"
          onClick={() => {
            onChangeView('chat');
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${
            activeView === 'chat'
              ? 'border-[#2B3D5C] bg-[#162135] text-white'
              : 'border-transparent bg-[#121B2B]/60 text-[#A6B4CC] hover:bg-[#162135] hover:text-white'
          }`}
        >
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-semibold leading-tight text-white">
              Campaign planning
            </p>
            <p className="mt-0.5 text-[11.5px] text-[#8495B2]">
              Active workspace
            </p>
          </div>
          <span
            className="ml-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5EEAD4]/80"
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Quick filter search */}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7082A0]" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter conversations..."
          className="h-9 w-full rounded-lg border border-[#1E2B42] bg-[#111A2B] pl-8 pr-3 text-[12.5px] text-[#EDF2FA] placeholder:text-[#657795] transition-colors focus:border-[#3A517A] focus:outline-none"
        />
      </div>

      {/* Recent conversations list */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-2 flex items-center justify-between px-1">
          <p className="text-[11px] font-medium tracking-[0.04em] text-[#7082A0]">
            {showArchived ? 'Archived' : 'Recent conversations'}
          </p>
          {(archivedCount > 0 || showArchived) && (
            <button
              type="button"
              onClick={onToggleArchived}
              className="text-[11px] text-[#8FA0BC] transition-colors hover:text-[#5EEAD4]"
            >
              {showArchived ? 'Active' : `Archived (${archivedCount})`}
            </button>
          )}
        </div>

        <div className="sir-scroll -mx-1 flex-1 space-y-1 overflow-y-auto px-1 pb-2">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1F2D46] px-3 py-5 text-center">
              <p className="text-[12.5px] text-[#8495B2]">
                {searchQuery
                  ? 'No matching conversations.'
                  : showArchived
                    ? 'No archived conversations.'
                    : 'No conversations yet.'}
              </p>
            </div>
          ) : (
            filtered.map((conv) => {
              const isActive = activeView === 'chat' && conv.id === activeConversationId;
              const isRenaming = renamingId === conv.id;

              return (
                <div
                  key={conv.id}
                  className={`group relative rounded-xl transition-colors ${
                    isActive
                      ? 'bg-[#19253C] text-white'
                      : 'text-[#C5D0E3] hover:bg-[#141E30]'
                  }`}
                >
                  {isRenaming ? (
                    <div className="flex items-center gap-1.5 px-2.5 py-2">
                      <input
                        autoFocus
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(conv.id);
                          if (e.key === 'Escape') {
                            setRenamingId(null);
                            setRenameDraft('');
                          }
                        }}
                        className="h-7 min-w-0 flex-1 rounded-md border border-[#3A517A] bg-[#0B121E] px-2 text-[13px] text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(conv.id)}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#243656] text-[#5EEAD4] hover:bg-[#2F456D]"
                        aria-label="Save name"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          onChangeView('chat');
                          onCloseMobile();
                        }}
                        className="min-w-0 flex-1 px-3 py-2.5 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-medium leading-snug text-[#EDF2FA]">
                            {conv.title}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11.5px] text-[#7D8FAA] tabular-nums">
                          {conv.updatedAt}
                          {conv.isReusableProject ? ' · Project' : ''}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(openMenuId === conv.id ? null : conv.id);
                        }}
                        className={`mr-1.5 mt-2 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#7D8FAA] transition-opacity hover:bg-[#23324D] hover:text-white ${
                          openMenuId === conv.id || isActive
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                        }`}
                        aria-label={`Actions for ${conv.title}`}
                        aria-expanded={openMenuId === conv.id}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {openMenuId === conv.id && (
                    <div
                      ref={menuRef}
                      className="absolute right-2 top-10 z-30 w-44 rounded-xl border border-[#2B3D5C] bg-[#131D30] p-1.5 shadow-xl shadow-black/45"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          setRenamingId(conv.id);
                          setRenameDraft(conv.title);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] text-[#D7E0F0] hover:bg-[#1E2C47] hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#8FA0BC]" />
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onSaveAsProject(conv.id);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] text-[#D7E0F0] hover:bg-[#1E2C47] hover:text-white"
                      >
                        <FolderPlus className="h-3.5 w-3.5 text-[#8FA0BC]" />
                        <span>{conv.isReusableProject ? 'Saved as project' : 'Save as project'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onArchiveConversation(conv.id);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] text-[#D7E0F0] hover:bg-[#1E2C47] hover:text-white"
                      >
                        {conv.archived ? (
                          <>
                            <ArchiveRestore className="h-3.5 w-3.5 text-[#8FA0BC]" />
                            <span>Restore</span>
                          </>
                        ) : (
                          <>
                            <Archive className="h-3.5 w-3.5 text-[#8FA0BC]" />
                            <span>Archive</span>
                          </>
                        )}
                      </button>
                      <div className="my-1 h-px bg-[#22314C]" />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onDeleteConversation(conv.id);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] text-[#FB7185] hover:bg-[#3A1C28]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Secondary navigation links */}
      <div className="mt-3 space-y-0.5 border-t border-[#1A263C] pt-3">
        <button
          type="button"
          onClick={() => {
            onChangeView('plans');
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] transition-colors whitespace-nowrap ${
            activeView === 'plans'
              ? 'bg-[#19253C] font-medium text-white'
              : 'text-[#A6B4CC] hover:bg-[#141E30] hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <BookmarkCheck className="h-4 w-4 text-[#8FA0BC]" />
            <span>Saved plans</span>
          </span>
          <span className="font-mono text-[11.5px] text-[#7D8FAA] tabular-nums">
            {savedPlansCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeView('files');
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] transition-colors whitespace-nowrap ${
            activeView === 'files'
              ? 'bg-[#19253C] font-medium text-white'
              : 'text-[#A6B4CC] hover:bg-[#141E30] hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-[#8FA0BC]" />
            <span>Uploaded files</span>
          </span>
          <span className="font-mono text-[11.5px] text-[#7D8FAA] tabular-nums">
            {uploadedFilesCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSearchModal();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] text-[#A6B4CC] transition-colors hover:bg-[#141E30] hover:text-white whitespace-nowrap"
        >
          <span className="flex items-center gap-2.5">
            <Search className="h-4 w-4 text-[#8FA0BC]" />
            <span>Search conversations</span>
          </span>
          <span className="font-mono text-[11px] text-[#667794]">⌘K</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeView('settings');
            onCloseMobile();
          }}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors whitespace-nowrap ${
            activeView === 'settings'
              ? 'bg-[#19253C] font-medium text-white'
              : 'text-[#A6B4CC] hover:bg-[#141E30] hover:text-white'
          }`}
        >
          <Settings className="h-4 w-4 text-[#8FA0BC]" />
          <span>Settings</span>
        </button>
      </div>

      {/* Workspace profile footer */}
      <div className="mt-4 flex items-center gap-3 rounded-xl bg-[#131C2E] px-3 py-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#6C63FF] text-[13px] font-semibold text-white">
          A
        </div>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold leading-tight text-white">
            Ananya Sharma
          </p>
          <p className="truncate text-[11.5px] text-[#8495B2]">
            Personal workspace
          </p>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop rail */}
      <div className="hidden h-full w-[256px] shrink-0 lg:block">
        {sidebarBody}
      </div>

      {/* Tablet / Mobile drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-[280px] max-w-[86vw] p-2.5">
            {sidebarBody}
          </div>
        </div>
      )}
    </>
  );
}
