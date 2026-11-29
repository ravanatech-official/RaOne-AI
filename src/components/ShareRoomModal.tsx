import React, { useState, useEffect, useCallback } from 'react';
import { X, Share2, MessageSquare, Send, Copy, Check, RefreshCw } from 'lucide-react';

interface ShareRoomComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

interface ShareRoomData {
  roomId: string;
  title: string;
  content: string;
  comments: ShareRoomComment[];
  createdAt: string;
}

interface ShareRoomModalProps {
  roomId: string | null;
  onClose: () => void;
}

export const ShareRoomModal: React.FC<ShareRoomModalProps> = ({ roomId, onClose }) => {
  const [room, setRoom] = useState<ShareRoomData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [author, setAuthor] = useState('Teammate');
  const [commentText, setCommentText] = useState('');
  const [posting, setPosting] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadRoom = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/super/share-room/${encodeURIComponent(roomId)}`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Share room could not be found or expired.');
      }
      const data = await res.json();
      setRoom(data.room || data);
    } catch (e: any) {
      setError(e?.message || 'Failed to load shared collaboration room.');
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    if (roomId) loadRoom();
  }, [roomId, loadRoom]);

  if (!roomId) return null;

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?room=${roomId}` : `/?room=${roomId}`;

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || posting) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/super/share-room/${encodeURIComponent(roomId)}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author: author.trim() || 'Guest',
          text: commentText.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setRoom(data.room);
        setCommentText('');
      }
    } catch {
      setError('Could not post comment right now.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-xl">
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col bg-[#0B0F17] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-800 bg-[#0E1420]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Share2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                {room?.title || 'RaOne Live Collaboration Room'}
              </h2>
              <p className="text-[11px] text-slate-400 font-mono truncate">{roomId}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={loadRoom}
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
              title="Refresh comments"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(shareUrl).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-xs font-semibold flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Share Room"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 chat-scroll-area">
          {error ? (
            <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          ) : loading && !room ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Loading shared workspace...
            </div>
          ) : room ? (
            <>
              <div className="p-4 rounded-xl bg-[#101726] border border-slate-800 text-xs sm:text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                {room.content}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <MessageSquare className="w-4 h-4 text-sky-400" />
                  <span>Team Feedback &amp; Comments ({room.comments?.length || 0})</span>
                </div>

                {(room.comments || []).length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
                    No comments yet. Leave the first note below.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {room.comments.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl bg-[#101726] border border-slate-800 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sky-300">{c.author}</span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(c.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-slate-200 whitespace-pre-wrap">{c.text}</div>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleAddComment}
                  className="p-3 rounded-xl bg-[#101726] border border-slate-800 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Your name"
                      className="sm:w-40 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Write feedback or review comment..."
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={posting || !commentText.trim()}
                      className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Post</span>
                    </button>
                  </div>
                </form>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
