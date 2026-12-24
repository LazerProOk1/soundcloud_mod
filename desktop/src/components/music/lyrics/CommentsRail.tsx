import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, seek, subscribe } from '../../../lib/audio';
import { art, durLong } from '../../../lib/formatters';
import { type Comment, useTrackComments } from '../../../lib/hooks';
import { MessageCircle } from '../../../lib/icons';
import { Button } from '../../ui/Button';
import { LetterAvatar } from '../../ui/LetterAvatar';
import { Nothing, RowsWait } from '../../ui/Waiting';

type When = 'past' | 'now' | 'next';

const CommentRow = React.memo(function CommentRow({
  comment,
  when,
}: {
  comment: Comment;
  when: When;
}) {
  const avatar = art(comment.user.avatar_url, 'small');
  const at = comment.timestamp;
  const body = (
    <>
      <LetterAvatar name={comment.user.username} src={avatar} className="h-10 w-10 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-3 text-[13px]">
          <span className="truncate font-semibold text-white/75">{comment.user.username}</span>
          {at != null && (
            <span className="ml-auto shrink-0 tabular-nums text-white/60">{durLong(at)}</span>
          )}
        </span>
        <span className="comment-body mt-0.5 block break-words text-[15px] leading-snug">
          {comment.body}
        </span>
      </span>
    </>
  );
  const shape =
    'comment-row flex w-full items-start gap-3.5 rounded-[14px] px-3.5 py-2.5 text-left';
  return at == null ? (
    <div className={shape}>{body}</div>
  ) : (
    <button
      type="button"
      data-when={when}
      onClick={() => seek(at / 1000)}
      className={`${shape} cursor-pointer`}
    >
      {body}
    </button>
  );
});

/**
 * Every comment of the track in the order of its moments. The list follows the music until it is
 * scrolled by hand; a click on a comment plays its moment.
 */
export const CommentsRail = React.memo(function CommentsRail({ trackUrn }: { trackUrn: string }) {
  const { t } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const { comments, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    useTrackComments(trackUrn);
  /** How many comments the music has passed. */
  const [passed, setPassed] = useState(0);
  const [follows, setFollows] = useState(true);

  const { timed, rest } = useMemo(() => {
    const said = comments.filter((c) => c.body.trim());
    return {
      timed: said
        .filter((c) => c.timestamp != null)
        .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0)),
      rest: said.filter((c) => c.timestamp == null),
    };
  }, [comments]);

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  useEffect(() => {
    const count = () => {
      const now = getCurrentTime() * 1000;
      const ahead = timed.findIndex((c) => (c.timestamp ?? 0) > now);
      setPassed(ahead < 0 ? timed.length : ahead);
    };
    count();
    return subscribe(count);
  }, [timed]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page of comments moves the rows
  useEffect(() => {
    const box = list.current;
    if (!box || !follows) return;
    const row = box.querySelector<HTMLElement>('[data-when="now"]');
    const top = row ? row.offsetTop - box.clientHeight * 0.42 + row.clientHeight / 2 : 0;
    const far = Math.abs(box.scrollTop - top) > box.clientHeight * 1.5;
    box.scrollTo({ top, behavior: far ? 'auto' : 'smooth' });
  }, [passed, follows, timed]);

  if (isLoading) {
    return (
      <div className="flex-1 px-8 pt-10" aria-busy="true">
        <RowsWait count={7} />
      </div>
    );
  }
  if (timed.length + rest.length === 0) {
    return (
      <div className="grid flex-1 place-items-center">
        <Nothing icon={<MessageCircle size={40} />} title={t('track.noComments')} />
      </div>
    );
  }
  return (
    <div className="relative min-h-0 flex-1">
      {/* Only a hand on the list stops the following, not the scroll it makes itself. */}
      <div
        ref={list}
        onWheel={() => setFollows(false)}
        onTouchMove={() => setFollows(false)}
        className="scrollbar-hide relative h-full overflow-y-auto px-8 pt-10 pb-[45vh] [mask-image:linear-gradient(transparent,#000_9%,#000_88%,transparent)]"
      >
        {timed.map((comment, i) => (
          <CommentRow
            key={comment.id}
            comment={comment}
            when={i === passed - 1 ? 'now' : i < passed ? 'past' : 'next'}
          />
        ))}
        {rest.map((comment) => (
          <CommentRow key={comment.id} comment={comment} when="past" />
        ))}
      </div>
      {!follows && timed.length > 0 && (
        <Button
          onClick={() => setFollows(true)}
          className="ui-float !absolute bottom-8 left-1/2 h-10 -translate-x-1/2 rounded-full px-5 text-[14px]"
        >
          {t('track.commentsFollow')}
        </Button>
      )}
    </div>
  );
});
