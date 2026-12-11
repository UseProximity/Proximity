// The student's Proxy conversation on one listing, for app/proxy/[listingId].js.
// The same calls and rules as web's ProxyPanel (apps/web/src/components/proxy/
// ProxyPanel.js), with what a phone adds:
//
//   Live updates   web's way: the thread is reloaded every 4 seconds while the
//                  screen is open and the app is in the foreground (DELIVERY).
//                  Realtime is kept behind the same switch: Proxy messages are
//                  chat_messages rows the student can read, so the chat
//                  subscription sees them, but it does not reach the phone on the
//                  dev database yet.
//   During a send  no reload starts, and one that was already under way is
//                  dropped; the thread is reloaded once the send settles, so an
//                  answer that lands mid-send is never missed or overwritten.
//   A failed send  the server saves the question before Proxy answers, so a send
//                  that fails or is cut off may still have been saved. Nothing is
//                  resent automatically: the thread is reloaded and the question
//                  looked for. Saved: it stays, and the answer comes in when
//                  ready. Not saved: the text goes back in the message box. The
//                  reload itself failed: the question waits as unconfirmed until
//                  the next successful reload settles it.
//   Leaving        the stream is stopped when the screen closes or the app goes
//                  to the background; the server finishes the answer on its own,
//                  and coming back reloads the thread.
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import apiClient from "../lib/apiClient";
import { getErrorMessage, isNetworkError } from "../lib/apiError";
import { ERROR_MESSAGES } from "../lib/errorMessages";
import { subscribeThread } from "../lib/chatRealtime";
import { isSameQuestion, refreshTokenIfDue } from "../lib/proxy";
import { useChatUnreadStore } from "../store/chatUnreadStore";

const E = ERROR_MESSAGES.PROXY;
// "realtime", or "poll" (web's way: every 4 seconds while the screen is open).
const DELIVERY = "poll";
const POLL_MS = 4000;
const REFETCH_DEBOUNCE_MS = 300;

// Whether Proxy has said anything after the message with this id.
function answeredAfter(messages, id) {
  const at = messages.findIndex((m) => m.id === id);
  return at !== -1 && messages.slice(at + 1).some((m) => m.fromProxy);
}

export function useProxyThread({ listingId, initialLeaseId = null, enabled = true }) {
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [existingChat, setExistingChat] = useState(null);
  const [testMode, setTestMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(null);
  const [leaseId, setLeaseId] = useState(initialLeaseId);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  // Proxy's reply as it streams in, until the saved messages replace it.
  const [draft, setDraft] = useState("");
  // The question being sent, or one whose fate is not known yet:
  // { text, status: "sending" | "unconfirmed" }.
  const [pending, setPending] = useState(null);
  // A line under the conversation about the last send (see the header).
  const [note, setNote] = useState(null);
  // Bumped when Proxy says something new (a relayed answer, a tour update), so
  // the screen reloads the tour.
  const [proxyVersion, setProxyVersion] = useState(0);

  const mounted = useRef(true);
  const threadRef = useRef(null);
  const messagesRef = useRef([]);
  const sendingRef = useRef(false);
  const refetchWanted = useRef(false);
  const abortRef = useRef(null);
  const pendingRef = useRef(null);
  // The ids on screen when the last send started, and the saved question that is
  // still waiting for an answer (its note clears when one arrives).
  const knownIds = useRef(new Set());
  const waitingFor = useRef(null);
  messagesRef.current = messages;
  pendingRef.current = pending;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // The server's list is the whole conversation (up to 200 messages), so it
  // replaces what is on screen. Settles an unconfirmed question and clears the
  // "answer will show up" line once the answer has.
  const applyMessages = useCallback((list) => {
    const incoming = Array.isArray(list) ? list : [];
    const before = new Set(messagesRef.current.map((m) => m.id));
    if (incoming.some((m) => m.fromProxy && !before.has(m.id))) setProxyVersion((v) => v + 1);
    messagesRef.current = incoming;
    setMessages(incoming);

    const waiting = pendingRef.current;
    if (waiting?.status === "unconfirmed") {
      const saved = incoming.find((m) => !knownIds.current.has(m.id) && isSameQuestion(m, waiting.text));
      pendingRef.current = null;
      setPending(null);
      if (saved) {
        waitingFor.current = saved.id;
        setNote(answeredAfter(incoming, saved.id) ? null : E.DROPPED);
      } else {
        setInput((current) => (current.trim() ? current : waiting.text));
        setNote(E.NOT_SENT);
      }
    }
    if (waitingFor.current && answeredAfter(incoming, waitingFor.current)) {
      waitingFor.current = null;
      setNote(null);
    }
  }, []);

  // GET the thread (which also marks it read), or null when it could not be read.
  const fetchThread = useCallback(async () => {
    const current = threadRef.current;
    if (!current) return null;
    try {
      await refreshTokenIfDue();
      return await apiClient.proxy.getThread(current.id);
    } catch {
      return null;
    }
  }, []);

  const refetch = useCallback(async () => {
    if (!threadRef.current) return;
    if (sendingRef.current) {
      refetchWanted.current = true;
      return;
    }
    const data = await fetchThread();
    if (!data || !mounted.current) return;
    // A send started while this was loading: the reload after it covers this one.
    if (sendingRef.current) {
      refetchWanted.current = true;
      return;
    }
    applyMessages(data.messages);
    useChatUnreadStore.getState().refresh();
  }, [fetchThread, applyMessages]);

  // Open (or start) the conversation.
  useEffect(() => {
    if (!enabled || !listingId) return undefined;
    let cancelled = false;
    setLoading(true);
    setUnavailable(null);
    (async () => {
      try {
        await refreshTokenIfDue();
        const data = await apiClient.proxy.openThread({ listingId, leaseId: initialLeaseId });
        if (cancelled) return;
        threadRef.current = data.thread;
        setThread(data.thread);
        // The lease the conversation was last about wins over the listing's
        // default, as on web.
        setLeaseId(data.thread?.leaseId ?? initialLeaseId ?? null);
        setTestMode(!!data.testMode);
        setExistingChat(data.existingChat ?? null);
        applyMessages(data.messages);
        useChatUnreadStore.getState().refresh();
      } catch (err) {
        if (cancelled || err?.status === 401) return;
        setUnavailable(getErrorMessage(err, E.LOAD));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Opened once per listing; the lease rides on each message.
  }, [enabled, listingId]); // eslint-disable-line react-hooks/exhaustive-deps

  // This conversation is read as it arrives: the Chat tab badge leaves it alone.
  useEffect(() => {
    if (!thread?.id) return undefined;
    useChatUnreadStore.getState().setActiveThreadId(thread.id);
    return () => useChatUnreadStore.getState().setActiveThreadId(null);
  }, [thread?.id]);

  // Live updates.
  useEffect(() => {
    if (!thread?.id) return undefined;
    if (DELIVERY === "poll") {
      const timer = setInterval(() => {
        if (AppState.currentState === "active") refetch();
      }, POLL_MS);
      return () => clearInterval(timer);
    }
    let timer = null;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(refetch, REFETCH_DEBOUNCE_MS);
    };
    const unsubscribe = subscribeThread(thread.id, { onInsert: soon, onSubscribed: soon });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [thread?.id, refetch]);

  // Background: stop a stream in flight. Back to the foreground: reload.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refetch();
      else abortRef.current?.abort();
    });
    return () => sub.remove();
  }, [refetch]);

  /*
   * A question to Proxy: `text`, or what is in the message box. Resolves with the
   * route's answer ({ messages, outcome, intent, ... }) or null when it failed.
   */
  const send = useCallback(
    async (text = null) => {
      const fromInput = typeof text !== "string";
      const body = (fromInput ? input : text).trim();
      if (!body || !threadRef.current || sendingRef.current) return null;

      sendingRef.current = true;
      setSending(true);
      setDraft("");
      setNote(null);
      waitingFor.current = null;
      if (fromInput) setInput("");
      knownIds.current = new Set(messagesRef.current.map((m) => m.id));
      setPending({ text: body, status: "sending" });

      const controller = new AbortController();
      abortRef.current = controller;
      let result = null;
      let failure = null;
      try {
        await refreshTokenIfDue();
        let streamed = "";
        result = await apiClient.proxy.sendMessage(
          threadRef.current.id,
          { body, leaseId },
          {
            signal: controller.signal,
            onDelta: (piece) => {
              streamed += piece;
              if (mounted.current) setDraft(streamed);
            },
          }
        );
      } catch (err) {
        failure = err;
      }
      abortRef.current = null;
      // Left the screen: the server carries on, and reopening shows the answer.
      if (!mounted.current) return null;

      if (result) {
        const incoming = Array.isArray(result.messages) ? result.messages : [];
        const have = new Set(messagesRef.current.map((m) => m.id));
        applyMessages([...messagesRef.current, ...incoming.filter((m) => !have.has(m.id))]);
        setPending(null);
        setDraft("");
        sendingRef.current = false;
        setSending(false);
        // Always once after a send: anything that arrived meanwhile, and the read mark.
        refetchWanted.current = false;
        await refetch();
        return result;
      }

      setDraft("");
      if (failure?.status === 401) {
        // The session ended: the api client already signed the user out.
        setPending(null);
        sendingRef.current = false;
        setSending(false);
        return null;
      }
      // Whether the question was saved decides what to show; look before anything else.
      const data = await fetchThread();
      sendingRef.current = false;
      refetchWanted.current = false;
      if (!mounted.current) return null;
      setSending(false);
      if (!data) {
        // Not known yet: the next reload that works settles it (applyMessages).
        const unconfirmed = { text: body, status: "unconfirmed" };
        pendingRef.current = unconfirmed;
        setPending(unconfirmed);
        setNote(E.UNCONFIRMED);
        return null;
      }
      const list = Array.isArray(data.messages) ? data.messages : [];
      const saved = list.find((m) => !knownIds.current.has(m.id) && isSameQuestion(m, body));
      pendingRef.current = null;
      setPending(null);
      applyMessages(list);
      useChatUnreadStore.getState().refresh();
      const droppedOff = failure?.cutOff || controller.signal.aborted || isNetworkError(failure);
      if (saved) {
        if (!answeredAfter(list, saved.id)) {
          waitingFor.current = saved.id;
          setNote(droppedOff ? E.DROPPED : getErrorMessage(failure, E.ANSWER));
        }
      } else {
        setInput((current) => (current.trim() ? current : body));
        setNote(droppedOff ? E.NOT_SENT : getErrorMessage(failure, E.ANSWER));
      }
      return null;
    },
    [input, leaseId, applyMessages, fetchThread, refetch]
  );

  // Moves the conversation onto another lease; the server's "Now answering
  // about ..." line joins the conversation. Throws for the caller to show.
  const switchLease = useCallback(
    async (nextLeaseId) => {
      if (!threadRef.current || !nextLeaseId || nextLeaseId === leaseId) return;
      await refreshTokenIfDue();
      const res = await apiClient.proxy.switchLease(threadRef.current.id, nextLeaseId);
      if (!mounted.current) return;
      setLeaseId(res?.leaseId ?? nextLeaseId);
      if (res?.message && !messagesRef.current.some((m) => m.id === res.message.id)) {
        applyMessages([...messagesRef.current, res.message]);
      }
    },
    [leaseId, applyMessages]
  );

  // Reports one of Proxy's answers. Throws for the caller to show.
  const report = useCallback(async (message) => {
    if (!threadRef.current) return;
    await refreshTokenIfDue();
    await apiClient.proxy.report(threadRef.current.id, message.id);
  }, []);

  // Whether a send is in flight right now (read after an await, where the
  // `sending` state the caller holds would be stale).
  const isSending = useCallback(() => sendingRef.current, []);

  return {
    thread,
    messages,
    existingChat,
    testMode,
    loading,
    unavailable,
    leaseId,
    input,
    setInput,
    sending,
    isSending,
    draft,
    pending,
    note,
    proxyVersion,
    send,
    refetch,
    switchLease,
    report,
  };
}
