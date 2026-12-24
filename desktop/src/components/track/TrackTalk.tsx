import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getAudioSecond, subscribe } from '../../lib/audio';
import { ago, art, durLong } from '../../lib/formatters';
import { type Comment, useInfiniteScroll, usePostComment } from '../../lib/hooks';
import { Clock, Loader2, MessageCircle, Send } from '../../lib/icons';
import { useAuthStore } from '../../stores/auth';
import { type Track, usePlayerStore } from '../../stores/player';
import { Button } from '../ui/Button';
import { LetterAvatar } from '../ui/LetterAvatar';
import { Nothing, RowsWait } from '../ui/Waiting';

/** The second the song is at; null while another one plays. */
function useSecond(urn: string): number | null {
  const isThis = usePlayerStore((s) => s.currentTrack?.urn === urn);
  const [second, setSecond] = useState(0);
  useEffect(() => {
    if (!isThis) return;
    const look = () => setSecond(getAudioSecond());
    look();
    return subscribe(look);
  }, [isThis]);
  return isThis ? second : null;
}

const CommentForm = React.memo(function CommentForm({ track }: { track: Track }) {
  const { t } = useTranslation();
  const me = useAuthStore((s) => s.user);
  const [body, setBody] = useState('');
  const second = useSecond(track.urn);
  /** The comment belongs to the moment at which its writing began. */
  const [at, setAt] = useState<number | null>(null);
  const post = usePostComment(track.urn);

  const write = (text: string) => {
    if (!text) setAt(null);
    else if (!body) setAt(second);
    setBody(text);
  };
  const submit = () => {
    const text = body.trim();
    if (!text || post.isPending) return;
    post.mutate(
      { body: text, timestamp: at === null ? undefined : at * 1000 },
      { onSuccess: () => write('') },
    );
  };
  const moment = at ?? second;

  return (
    <form
      className="track-say"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <LetterAvatar
        name={me?.username ?? ''}
        src={art(me?.avatar_url, 'small')}
        className="h-10 w-10 shrink-0"
      />
      <textarea
        value={body}
        rows={1}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
        placeholder={t('track.addComment')}
        aria-label={t('track.addComment')}
      />
      {moment !== null && (
        <span className="track-moment" title={t('track.commentMoment')}>
          <Clock size={13} />
          {durLong(moment * 1000)}
        </span>
      )}
      <Button
        type="submit"
        disabled={!body.trim() || post.isPending}
        title={t('track.sendComment')}
        aria-label={t('track.sendComment')}
        icon={post.isPending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
      />
    </form>
  );
});

const Said = React.memo(function Said({
  comment,
  onMoment,
}: {
  comment: Comment;
  onMoment: (seconds: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const home = `/user/${encodeURIComponent(comment.user.urn)}`;
  const at = comment.timestamp;
  return (
    <li className="track-comment">
      <Link to={home} tabIndex={-1} aria-hidden="true">
        <LetterAvatar
          name={comment.user.username}
          src={art(comment.user.avatar_url, 'small')}
          className="h-10 w-10"
        />
      </Link>
      <div className="min-w-0">
        <p className="flex items-baseline gap-2.5 text-[13px] text-white/62">
          <Link to={home} className="truncate font-semibold text-white/85 hover:underline">
            {comment.user.username}
          </Link>
          <span className="shrink-0">{ago(comment.created_at, i18n.language)}</span>
        </p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-snug text-white">
          {comment.body}
        </p>
      </div>
      {at != null && (
        <button
          type="button"
          className="track-moment"
          title={t('track.playFromHere')}
          onClick={() => onMoment(at / 1000)}
        >
          {durLong(at)}
        </button>
      )}
    </li>
  );
});

/** What the listeners wrote, each comment with the moment it is about. */
export const TrackTalk = React.memo(function TrackTalk({
  track,
  comments,
  loading,
  more,
  onMoment,
}: {
  track: Track;
  comments: Comment[];
  loading: boolean;
  more: { has: boolean; fetching: boolean; fetch: () => void };
  onMoment: (seconds: number) => void;
}) {
  const { t } = useTranslation();
  const end = useInfiniteScroll(more.has, more.fetching, more.fetch);
  return (
    <section>
      <h2 className="track-h2">{t('track.comments')}</h2>
      <CommentForm track={track} />
      {loading ? (
        <RowsWait count={4} />
      ) : comments.length === 0 ? (
        <Nothing icon={<MessageCircle size={40} />} title={t('track.noComments')} />
      ) : (
        <ul className="mt-3">
          {comments.map((comment) => (
            <Said key={comment.id} comment={comment} onMoment={onMoment} />
          ))}
        </ul>
      )}
      <div ref={end} className="grid h-10 place-items-center text-white/70">
        {more.fetching && <Loader2 size={18} className="animate-spin" />}
      </div>
    </section>
  );
});
