// Proxy: the student's conversation with the assistant on one listing, the phone's
// version of web's ProxyPanel and ProxyThread (apps/web/src/components/proxy/
// ProxyPanel.js, components/chat/ProxyThread.js), with their rules and copy.
// Opened from the listing's Ask Proxy card and from a Proxy row in Messages.
// Signed in only (signed-out visitors are web only). The conversation itself
// (opening it, live updates, sending, failures) is useProxyThread.
//
// Params: listingId, and leaseId (the lease picked on the listing), which only
// names a conversation that has none yet: one already started keeps its own.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { CalendarDays, Check, ChevronLeft, Pen } from "lucide-react-native";
import apiClient from "../../src/lib/apiClient";
import { getErrorMessage, userFacingError } from "../../src/lib/apiError";
import { ERROR_MESSAGES } from "../../src/lib/errorMessages";
import { showError } from "../../src/lib/showError";
import { chatThreadFromHref, refreshTokenIfDue } from "../../src/lib/proxy";
import { GREETING, landlordOfferings, leaseChoices, leaseOf } from "../../src/lib/proxyShared";
import { aboutLandlord } from "../../src/lib/leaseSummary";
import { pickApplication } from "../../src/lib/applicationLink";
import { useProxyThread } from "../../src/hooks/useProxyThread";
import { useAuthStore } from "../../src/store/authStore";
import { LoggedOutScreen } from "../../src/components/brand/LoggedOutScreen";
import { ProxyDraft, ProxyMessage, ProxyTyping } from "../../src/components/proxy/ProxyMessage";
import { ChatSkeleton } from "../../src/components/chat/ChatSkeleton";
import { Skeleton, TextBar } from "../../src/components/ui/Skeleton";
import { TourSheet } from "../../src/components/proxy/TourSheet";
import { SourceSheet } from "../../src/components/leaseCheck/SourceSheet";
import { ErrorMessage } from "../../src/components/ui/ErrorMessage";
import { SendButton } from "../../src/components/ui/SendButton";
import { colors } from "../../src/theme/tokens";

const E = ERROR_MESSAGES.PROXY;
// A tour counts while it is any of these (apps/web/src/components/proxy/TourMarker.js).
const LIVE_TOUR = new Set(["requested", "proposed", "messaging", "confirmed"]);
const liveTour = (t) => (t && LIVE_TOUR.has(t.status) ? t : null);
// Shown, not saved; it stays at the top once the conversation starts (web).
const GREETING_MSG = { id: "greeting", body: GREETING, fromProxy: true, type: "proxy_note" };
const sideOf = (m) => (m.leaseSwitch ? "note" : m.isMine ? "me" : "proxy");

// You're already talking with this landlord in Messages (web's ExistingChatCard).
function ExistingChatCard({ chat, onOpen }) {
  return (
    <View className="mx-4 mt-3 flex-row items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
      <Text className="flex-1 text-xs text-gray-700">
        You're already talking with <Text className="font-semibold text-gray-900">{chat.landlordName}</Text>
        {chat.sameListing || !chat.listingLabel ? " about this place." : ` about ${chat.listingLabel}.`}
      </Text>
      <Pressable onPress={onOpen} accessibilityRole="button" className="rounded-lg bg-gray-900 px-3 py-1.5 active:bg-gray-700">
        <Text className="text-xs font-semibold text-white">Open conversation</Text>
      </Pressable>
    </View>
  );
}

export default function ProxyScreen() {
  const { listingId, leaseId: leaseParam } = useLocalSearchParams();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);
  const signedIn = !!user?.id;

  const proxy = useProxyThread({ listingId, initialLeaseId: leaseParam || null, enabled: signedIn });
  const [listing, setListing] = useState(null);
  // Only a 404 means the listing is gone. Any other failure keeps the
  // conversation usable without the listing's details (no lease line, Tour or
  // Apply), with a "Try again" that loads it again (listingTry).
  const [listingGone, setListingGone] = useState(false);
  const [listingError, setListingError] = useState(false);
  const [listingTry, setListingTry] = useState(0);
  const [tour, setTour] = useState(null);
  const [tourSheet, setTourSheet] = useState(false);
  const [tourBusy, setTourBusy] = useState(false);
  // Android's option sheet ({ options, onSelect }); iOS uses the native one.
  const [menu, setMenu] = useState(null);

  // The listing, for its leases, landlord names and Apply link (as web's ProxyThread).
  useEffect(() => {
    if (!listingId) return;
    let cancelled = false;
    setListingError(false);
    apiClient.listings
      .getListing(listingId)
      .then((data) => {
        if (!cancelled) setListing(data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 404) setListingGone(true);
        else setListingError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [listingId, listingTry]);

  // The open tour here. Reloaded whenever Proxy says something new (the landlord
  // confirmed it, or wrote about it), as web's useTour does.
  const loadTour = useCallback(async () => {
    if (!signedIn || !listingId) return;
    try {
      await refreshTokenIfDue();
      const data = await apiClient.tours.forListing(listingId);
      setTour(liveTour(data?.tour));
    } catch {
      // Keep what is shown.
    }
  }, [signedIn, listingId]);
  useEffect(() => {
    loadTour();
  }, [loadTour, proxy.proxyVersion]);

  const choices = useMemo(() => leaseChoices(listing), [listing]);
  const { lease } = leaseOf(listing, proxy.leaseId);
  const landlordName = lease?.landlordName ?? listing?.owner?.name ?? null;
  const answering = aboutLandlord(landlordName, landlordOfferings(listing, lease));
  const application = pickApplication(listing, lease);
  const tourAllowed = !proxy.testMode && choices.length > 0;
  const started = proxy.messages.length > 0 || proxy.sending || !!proxy.pending;

  const showMenu = (options, onSelect, destructiveButtonIndex) => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...options, "Cancel"], cancelButtonIndex: options.length, destructiveButtonIndex },
        (index) => {
          if (index < options.length) onSelect(index);
        }
      );
    } else {
      setMenu({ options, onSelect });
    }
  };

  const openChat = (href, name = "") => {
    const threadId = chatThreadFromHref(href);
    if (threadId) router.push({ pathname: "/chat/[threadId]", params: { threadId, name } });
  };

  const changeLease = () => {
    showMenu(
      choices.map((c) => c.label),
      async (index) => {
        try {
          await proxy.switchLease(choices[index].id);
        } catch (err) {
          if (err?.status === 401) return;
          showError(getErrorMessage(err, E.LEASE));
        }
      }
    );
  };

  const report = async (message) => {
    try {
      await proxy.report(message);
      Alert.alert("Report sent", E.REPORTED);
    } catch (err) {
      if (err?.status === 401) return;
      showError(getErrorMessage(err, E.REPORT));
    }
  };

  const send = async () => {
    const result = await proxy.send();
    // A tour question opens the tour sheet (web).
    if (result?.intent === "tour" && tourAllowed && tour?.status !== "confirmed") setTourSheet(true);
  };

  /*
   * From the tour sheet: the request goes at once and its messages show in the
   * conversation (the server posts them); then the note, if any, as the
   * student's own message, so Proxy answers it there (web's submitTour).
   */
  const submitTour = async ({ slots, note }) => {
    if (tour?.status === "confirmed") throw userFacingError(E.TOUR_CONFIRMED);
    await refreshTokenIfDue();
    const open = tour && ["requested", "proposed", "messaging"].includes(tour.status);
    const res = open
      ? await apiClient.tours.update(tour.id, slots)
      : await apiClient.tours.create({
          listingId,
          leaseId: proxy.leaseId ?? (choices.length === 1 ? choices[0].id : null),
          slots,
          proxyThreadId: proxy.thread?.id ?? null,
        });
    setTour(liveTour(res?.tour));
    setTourSheet(false);
    await proxy.refetch();
    if (!note) return;
    if (proxy.isSending()) {
      // Proxy is still answering: keep the note in the box rather than drop it.
      proxy.setInput((current) => (current.trim() ? current : note));
      Alert.alert(E.NOTE_KEPT);
    } else {
      await proxy.send(note);
    }
  };

  const cancelTour = async () => {
    if (!tour || tourBusy) return;
    setTourBusy(true);
    try {
      await refreshTokenIfDue();
      await apiClient.tours.cancel(tour.id);
      setTour(null);
      Alert.alert(E.TOUR_CANCELED);
      await proxy.refetch();
    } catch (err) {
      if (err?.status !== 401) showError(getErrorMessage(err, E.TOUR_CANCEL));
    } finally {
      setTourBusy(false);
    }
  };

  // Tour: before a request it opens the sheet; once there is one, a menu offers
  // Edit tour (not once confirmed: changing a booked time is a talk with the
  // landlord) and Cancel tour.
  const onTour = () => {
    if (!tour) {
      setTourSheet(true);
      return;
    }
    if (tour.status === "confirmed") showMenu(["Cancel tour"], () => cancelTour(), 0);
    else showMenu(["Edit tour", "Cancel tour"], (i) => (i === 0 ? setTourSheet(true) : cancelTour()), 1);
  };

  // Apply opens the landlord's application and records it, after the
  // referral-source ask when that landlord has it on (web's ApplyButton).
  const onApply = () => {
    if (!application) return;
    const go = () => {
      WebBrowser.openBrowserAsync(application.url).catch(() => showError(E.APPLY_OPEN));
      if (proxy.testMode) return;
      refreshTokenIfDue()
        .then(() => apiClient.listings.recordApplication({ listingId, leaseId: application.leaseId }))
        .catch(() => {});
    };
    if (!application.askReferralSource) {
      go();
      return;
    }
    Alert.alert(
      "If the application asks for a referral source, enter Proximity.",
      "This helps us and the landlord track which leads come through Proximity, saving everyone extra work.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "I understand, continue", onPress: go },
      ]
    );
  };

  // Oldest first with each message's place in its run, then reversed for the
  // inverted list (newest at the bottom, next to the message box).
  const rows = useMemo(() => {
    const all = [GREETING_MSG, ...proxy.messages];
    if (proxy.pending) all.push({ id: "pending", body: proxy.pending.text, isMine: true, pending: true });
    const out = all.map((m, i) => ({
      key: String(m.id),
      message: m,
      first: i === 0 || sideOf(all[i - 1]) !== sideOf(m),
      last: i === all.length - 1 || sideOf(all[i + 1]) !== sideOf(m),
    }));
    if (proxy.sending) out.push({ key: proxy.draft ? "draft" : "typing", draft: proxy.draft });
    return out.reverse();
  }, [proxy.messages, proxy.pending, proxy.sending, proxy.draft]);

  if (isAuthHydrated && !signedIn) {
    return (
      <LoggedOutScreen
        title="Ask Proxy"
        description="Sign in to ask Proxy about this listing and request a tour."
      />
    );
  }

  const title = listing?.title?.trim() || listing?.address?.trim() || "Proxy";
  const address = listing?.title?.trim() && listing?.address?.trim() !== listing?.title?.trim() ? listing?.address : "";
  const blocked = proxy.unavailable || (listingGone ? E.LISTING_GONE : null);
  // The header holds the listing's name and address; until they arrive it holds their shape.
  const listingLoading = !listing && !listingError && !listingGone;

  return (
    <SafeAreaView className="flex-1 bg-white" edges={["top", "bottom"]}>
      <View className="flex-row items-center border-b border-gray-100 px-2 py-2.5">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/chat"))}
          hitSlop={8}
          className="p-2"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
        <Pressable
          onPress={() => router.push({ pathname: "/listings/[id]", params: { id: listingId } })}
          accessibilityRole="link"
          accessibilityLabel={`View ${title}`}
          className="mx-1 flex-1"
        >
          {listingLoading ? (
            <Skeleton label="Loading listing">
              <TextBar size="base" className="w-3/5" />
              <TextBar size="xs" className="w-2/5" />
            </Skeleton>
          ) : (
            <>
              <Text numberOfLines={1} className="text-base font-bold text-gray-900">{title}</Text>
              {address ? <Text numberOfLines={1} className="text-xs text-gray-400">{address}</Text> : null}
            </>
          )}
        </Pressable>
      </View>
      {listingError ? (
        <View className="flex-row flex-wrap items-center border-b border-gray-100 px-4 py-1.5">
          <Text className="text-[11px] leading-snug text-gray-500">{E.LISTING_LOAD} </Text>
          <Pressable onPress={() => setListingTry((n) => n + 1)} hitSlop={8} accessibilityRole="button">
            <Text className="text-[11px] text-gray-400 underline">Try again</Text>
          </Pressable>
        </View>
      ) : answering ? (
        <View className="flex-row flex-wrap items-center border-b border-gray-100 px-4 py-1.5">
          <Text className="text-[11px] leading-snug text-gray-500">{answering} </Text>
          {choices.length > 1 && !proxy.loading ? (
            <Pressable onPress={changeLease} hitSlop={8} accessibilityRole="button" accessibilityLabel="Change lease">
              <Text className="text-[11px] text-gray-400 underline">Change</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={8}>
        {proxy.testMode ? (
          <View className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
            <Text className="text-xs text-amber-800">
              Test mode: you are trying Proxy on this listing. Answers are real; nothing is logged, counted or sent to a landlord.
            </Text>
          </View>
        ) : null}
        {proxy.existingChat ? (
          <ExistingChatCard
            chat={proxy.existingChat}
            onOpen={() => openChat(proxy.existingChat.href, proxy.existingChat.landlordName ?? "")}
          />
        ) : null}

        {blocked ? (
          <View className="flex-1 px-4 py-4">
            <Text className="text-sm text-gray-600">{blocked}</Text>
          </View>
        ) : proxy.loading || !isAuthHydrated ? (
          <ChatSkeleton rows={3} proxy />
        ) : (
          <FlatList
            data={rows}
            inverted
            keyExtractor={(row) => row.key}
            keyboardShouldPersistTaps="handled"
            contentContainerClassName="py-3"
            renderItem={({ item }) =>
              item.key === "typing" ? (
                <ProxyTyping />
              ) : item.key === "draft" ? (
                <ProxyDraft text={item.draft} />
              ) : (
                <ProxyMessage
                  message={item.message}
                  first={item.first}
                  last={item.last}
                  onReport={item.message.id === "greeting" ? undefined : report}
                  onOpenLink={(link) => openChat(link.href)}
                />
              )
            }
          />
        )}

        {proxy.note === E.DROPPED ? (
          <Text className="mx-4 mb-2 text-xs text-gray-500">{proxy.note}</Text>
        ) : (
          <ErrorMessage compact className="mx-4 mb-2">
            {proxy.note}
          </ErrorMessage>
        )}

        {blocked ? null : (
          <View className="border-t border-gray-100 bg-white px-4 pt-2.5 pb-2">
            {tourAllowed || application ? (
              <View className="mb-2 flex-row gap-2">
                {tourAllowed ? (
                  <Pressable
                    onPress={onTour}
                    disabled={tourBusy || proxy.loading}
                    accessibilityRole="button"
                    accessibilityLabel={tour?.status === "confirmed" ? "Tour confirmed: cancel" : tour ? "Tour requested: edit or cancel" : "Pick tour times"}
                    className="h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white active:bg-gray-50"
                  >
                    {tour ? (
                      <Check size={20} color={colors.textPrimary} strokeWidth={2} />
                    ) : (
                      <CalendarDays size={20} color={colors.textPrimary} strokeWidth={2} />
                    )}
                    <Text className="text-sm font-semibold text-gray-700">{tourBusy ? "Canceling..." : "Tour"}</Text>
                  </Pressable>
                ) : null}
                {application ? (
                  <Pressable
                    onPress={onApply}
                    accessibilityRole="button"
                    accessibilityLabel="Apply on the landlord's application"
                    className="h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-gray-300 bg-white active:bg-gray-50"
                  >
                    <Pen size={20} color={colors.textPrimary} strokeWidth={2} />
                    <Text className="text-sm font-semibold text-gray-700">Apply</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <View className="flex-row items-end gap-2">
              <TextInput
                value={proxy.input}
                onChangeText={(value) => proxy.setInput(value.slice(0, 2000))}
                placeholder={started ? "Ask a follow-up" : "Ask about fees, pets, parking, lease terms, move-in dates..."}
                multiline
                editable={!proxy.loading && !!proxy.thread}
                className="max-h-28 flex-1 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm"
              />
              {proxy.sending ? (
                <View className="h-9 w-9 items-center justify-center">
                  <ActivityIndicator />
                </View>
              ) : (
                <SendButton onPress={send} disabled={proxy.loading || !proxy.thread || !proxy.input.trim()} />
              )}
            </View>
            <Text className="mt-2 text-[11px] leading-4 text-gray-400">
              Proximity LLC · (914) 584-1003 · Licensed Missouri real estate broker
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>

      <TourSheet
        visible={tourSheet && tourAllowed}
        listing={listing}
        tour={tour}
        user={user}
        onSubmit={submitTour}
        onClose={() => setTourSheet(false)}
      />
      <SourceSheet
        visible={!!menu}
        options={menu?.options ?? []}
        onSelect={(index) => {
          const current = menu;
          setMenu(null);
          current?.onSelect(index);
        }}
        onCancel={() => setMenu(null)}
      />
    </SafeAreaView>
  );
}
