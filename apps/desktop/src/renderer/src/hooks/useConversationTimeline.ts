import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  firstUnreadId,
  HISTORY_PAGE_SIZE,
  visibleHistory,
  type TimelineMessage,
} from '@echo/shared';
import { getLastSeen, markSeen } from '../services/lastSeen';
import { markResizing } from '../services/resizing';
import { serverNow } from '../services/serverClock';
import { useArePanelsShown } from '../stores/useOverlayStore';
import { useHostWindow } from './useHostWindow';

const BOTTOM_TOLERANCE_PX = 60;
const LOAD_OLDER_AT_PX = 40;
const LOAD_TIMEOUT_MS = 1500;
/** How many pages are searched for a quoted message. */
const MAX_SEARCH_PAGES = 10;
const HIGHLIGHT_MS = 2500;

interface Options<T> {
  conversationId: string | null;
  messages: T[];
  /** Counts the history answers received, so the line waits for messages missed while away. */
  historyVersion: number;
  hasMoreOnServer: boolean;
  isOwn: (message: T) => boolean;
  fetchOlder: (beforeId: string) => void;
  /** A quoted message is gone or too far back. */
  onNotFound?: () => void;
}

interface Timeline<T> {
  listRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  visibleMessages: T[];
  newMessagesFromId: string | null;
  hasOlder: boolean;
  isLoadingOlder: boolean;
  loadOlder: () => void;
  handleScroll: () => void;
  /** Scrolls to a message, loading older ones if needed, and highlights it for a moment. */
  showMessage: (id: string) => void;
  highlightedId: string | null;
  /** Reading further up, with this many messages that came since; null at the end. */
  newerCount: number | null;
  showLatest: () => void;
}

/** Scrolling, history length and the "new messages" line, shared by channels and DMs. */
export function useConversationTimeline<T extends TimelineMessage>({
  conversationId,
  messages,
  historyVersion,
  hasMoreOnServer,
  isOwn,
  fetchOlder,
  onNotFound,
}: Options<T>): Timeline<T> {
  const hostWindow = useHostWindow();
  const arePanelsShown = useArePanelsShown();
  const isOnScreen = hostWindow !== window || arePanelsShown;

  const listRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const isAtBottomRef = useRef(true);
  const heightsRef = useRef('');
  const distanceFromEndRef = useRef<number | null>(null);
  /** The last message at the moment the end was left. */
  const [leftAtId, setLeftAtId] = useState<string | null>(null);

  // A visit starts when the conversation is chosen or the panels open on it
  const visitKey = `${conversationId}|${isOnScreen}`;
  const [visit, setVisit] = useState({
    key: '',
    conversationId: null as string | null,
    seenAt: undefined as number | undefined,
    lineId: null as string | null,
    isLineSet: false,
    startVersion: 0,
    openedAt: 0,
    olderCount: 0,
  });
  if (visit.key !== visitKey) {
    const isSameConversation = visit.conversationId === conversationId;
    setVisit({
      key: visitKey,
      conversationId,
      seenAt: conversationId ? getLastSeen(conversationId) : undefined,
      lineId: null,
      isLineSet: false,
      // Messages kept arriving for the open conversation, so there is no answer to wait for
      startVersion: isSameConversation && historyVersion > 0 ? -1 : historyVersion,
      openedAt: serverNow(),
      olderCount: 0,
    });
  }

  const isHistoryReady = historyVersion > visit.startVersion;
  if (visit.key === visitKey && isOnScreen && isHistoryReady && !visit.isLineSet) {
    const lineId = firstUnreadId(messages, visit.seenAt, isOwn);
    setVisit({ ...visit, lineId, isLineSet: true });
  }

  const lineIndex = visit.lineId ? messages.findIndex((m) => m.id === visit.lineId) : -1;
  const hasAnswered = lineIndex >= 0 && messages.slice(lineIndex).some(isOwn);

  const visibleMessages = useMemo(
    () => visibleHistory(messages, visit.openedAt, visit.olderCount),
    [messages, visit.openedAt, visit.olderCount],
  );

  const scrollToBottom = useCallback(() => {
    isAtBottomRef.current = true;
    distanceFromEndRef.current = null;
    setLeftAtId(null);
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, []);

  useLayoutEffect(scrollToBottom, [visitKey, scrollToBottom]);

  // Your own message always comes into view, even while reading further up
  const last = messages.at(-1);
  const lastId = last?.id;
  const isLastOwn = last !== undefined && isOwn(last);
  useLayoutEffect(() => {
    if (isLastOwn || isAtBottomRef.current) scrollToBottom();
  }, [lastId, isLastOwn, scrollToBottom]);

  // Older messages are added above: keep what is being read in place
  const firstId = visibleMessages[0]?.id;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && distanceFromEndRef.current !== null) {
      list.scrollTop = list.scrollHeight - distanceFromEndRef.current;
    }
    distanceFromEndRef.current = null;
  }, [firstId]);

  // Images load late and panels change size; neither may push the last message out of view
  useEffect(() => {
    const list = listRef.current;
    const content = contentRef.current;
    if (!list || !content) return;
    const { ResizeObserver: HostResizeObserver } = hostWindow as Window & typeof globalThis;
    const observer = new HostResizeObserver(() => {
      if (isAtBottomRef.current) list.scrollTop = list.scrollHeight;
      heightsRef.current = `${list.scrollHeight}/${list.clientHeight}`;
    });
    observer.observe(list);
    observer.observe(content);
    const handleResize = (): void => markResizing(hostWindow);
    hostWindow.addEventListener('resize', handleResize);
    return () => {
      observer.disconnect();
      hostWindow.removeEventListener('resize', handleResize);
    };
  }, [hostWindow, conversationId]);

  const lastCreatedAt = last?.createdAt;
  useEffect(() => {
    if (conversationId && isOnScreen && visit.isLineSet && lastCreatedAt !== undefined) {
      markSeen(conversationId, lastCreatedAt);
    }
  }, [conversationId, isOnScreen, visit.isLineSet, lastCreatedAt]);

  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const hiddenCount = messages.length - visibleMessages.length;
  const hasOlder = hiddenCount > 0 || (hasMoreOnServer && messages.length > 0);
  const oldestId = messages[0]?.id;

  useEffect(() => setIsLoadingOlder(false), [oldestId, conversationId]);
  useEffect(() => {
    if (!isLoadingOlder) return;
    const timer = setTimeout(() => setIsLoadingOlder(false), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isLoadingOlder]);

  const loadOlder = useCallback(() => {
    if (!hasOlder || isLoadingOlder) return;
    const list = listRef.current;
    distanceFromEndRef.current = list ? list.scrollHeight - list.scrollTop : null;
    isAtBottomRef.current = false;
    setVisit((current) => ({ ...current, olderCount: current.olderCount + HISTORY_PAGE_SIZE }));
    if (hiddenCount === 0 && oldestId) {
      setIsLoadingOlder(true);
      fetchOlder(oldestId);
    }
  }, [hasOlder, isLoadingOlder, hiddenCount, oldestId, fetchOlder]);

  const handleScroll = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    // The browser also scrolls when the text wraps anew. That is nobody leaving the end, and the
    // observer above goes back to it.
    const heights = `${list.scrollHeight}/${list.clientHeight}`;
    const hasChanged = heights !== heightsRef.current;
    heightsRef.current = heights;
    if (hasChanged && isAtBottomRef.current) return;
    const fromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
    isAtBottomRef.current = fromBottom < BOTTOM_TOLERANCE_PX;
    setLeftAtId((current) => (isAtBottomRef.current ? null : (current ?? lastId ?? null)));
    const canScroll = list.scrollHeight > list.clientHeight;
    if (canScroll && list.scrollTop < LOAD_OLDER_AT_PX && !isAtBottomRef.current) loadOlder();
  }, [loadOlder, lastId]);

  const [target, setTarget] = useState<{ id: string; in: string | null; pages: number } | null>(
    null,
  );
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  // Runs again after each page until the message is there. Must stay below the effect that keeps
  // the place while older messages are added, which would undo the scrolling.
  useLayoutEffect(() => {
    if (!target) return;
    if (target.in !== conversationId) {
      setTarget(null);
      return;
    }
    if (visibleMessages.some((m) => m.id === target.id)) {
      const list = listRef.current;
      const item = list?.querySelector(`[data-message-id="${CSS.escape(target.id)}"]`);
      if (list && item) {
        const box = item.getBoundingClientRect();
        const offset = box.top - list.getBoundingClientRect().top;
        list.scrollTop += offset - Math.max(0, (list.clientHeight - box.height) / 2);
        const fromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
        isAtBottomRef.current = fromBottom < BOTTOM_TOLERANCE_PX;
      }
      setHighlightedId(target.id);
      setTarget(null);
      return;
    }
    if (isLoadingOlder) return;
    if (!hasOlder || target.pages === 0) {
      setTarget(null);
      onNotFound?.();
      return;
    }
    setTarget({ ...target, pages: target.pages - 1 });
    loadOlder();
  }, [target, conversationId, visibleMessages, isLoadingOlder, hasOlder, loadOlder, onNotFound]);

  useEffect(() => {
    if (!highlightedId) return;
    const timer = setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  const showMessage = useCallback(
    (id: string) => {
      setHighlightedId(null);
      setTarget({ id, in: conversationId, pages: MAX_SEARCH_PAGES });
    },
    [conversationId],
  );

  const newerCount = useMemo(() => {
    if (leftAtId === null) return null;
    const index = messages.findIndex((m) => m.id === leftAtId);
    // Deleted in the meantime: then there is nothing to count from.
    return index < 0 ? 0 : messages.length - 1 - index;
  }, [messages, leftAtId]);

  return {
    newerCount,
    showLatest: scrollToBottom,
    showMessage,
    highlightedId,
    listRef,
    contentRef,
    visibleMessages,
    newMessagesFromId: hasAnswered ? null : visit.lineId,
    hasOlder,
    isLoadingOlder,
    loadOlder,
    handleScroll,
  };
}
