// Messages inbox (the Chat tab). Lists the signed-in user's conversations from
// GET /api/chat/threads. Reloads every time the tab gains focus, since there is
// no realtime on mobile yet, and supports pull-to-refresh. Tapping a row opens
// the thread screen at app/chat/[threadId].js.
//
// A student's Proxy conversations come in the same list (fetchInboxThreads).
// Only once there is at least one, the inbox splits into web's two tabs
// (apps/web/src/components/chat/MessagesPanel.js): Landlords, shown only with a
// direct conversation, and Proxy, whose rows open app/proxy/[listingId].js.
// Without any Proxy conversation (including whenever Proxy is off) the inbox is
// the plain list it has always been.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { MessageCircle } from "lucide-react-native";
import { getErrorMessage } from "../../src/lib/apiError";
import { ERROR_MESSAGES } from "../../src/lib/errorMessages";
import { ErrorMessage, ErrorState } from "../../src/components/ui/ErrorMessage";
import { useAuthStore } from "../../src/store/authStore";
import { countUnread, fetchInboxThreads, useChatUnreadStore } from "../../src/store/chatUnreadStore";
import { ThreadRow, ThreadRowSkeleton } from "../../src/components/chat/ThreadRow";
import { Skeleton } from "../../src/components/ui/Skeleton";
import { Button } from "../../src/components/ui/Button";
import { LoggedOutScreen } from "../../src/components/brand/LoggedOutScreen";
import { colors } from "../../src/theme/tokens";

const isProxy = (thread) => String(thread.kind ?? "").startsWith("proxy");

function InboxTab({ label, count, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      className={`flex-1 flex-row items-center justify-center border-b-2 px-3 py-2 ${active ? "border-red-600" : "border-transparent"}`}
    >
      <Text className={`text-sm font-medium ${active ? "text-gray-900" : "text-gray-500"}`}>{label}</Text>
      {count > 0 ? (
        <View className="ml-1.5 rounded-full bg-red-500 px-1.5 py-0.5">
          <Text className="text-[10px] font-bold text-white">{count > 99 ? "99+" : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export default function ChatInboxScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);

  const [threads, setThreads] = useState(null); // null = not loaded yet
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState("landlords");

  const load = useCallback(async () => {
    try {
      const list = await fetchInboxThreads();
      setThreads(list);
      useChatUnreadStore.getState().setFromThreads(list);
      setError(null);
    } catch (err) {
      if (err?.status === 401) return; // session expired: the api client already signed out
      setError(getErrorMessage(err, ERROR_MESSAGES.CHAT.LOAD_THREADS));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user?.id) {
        setThreads(null);
        setError(null);
        return undefined;
      }
      load();
      // While this screen is showing, a realtime message reloads this list
      // directly (the layout otherwise only refreshes the badge count).
      useChatUnreadStore.getState().setInboxActive(true);
      return () => useChatUnreadStore.getState().setInboxActive(false);
    }, [user?.id, load])
  );

  const inboxVersion = useChatUnreadStore((state) => state.inboxVersion);
  const seenVersion = useRef(inboxVersion);
  useEffect(() => {
    if (inboxVersion === seenVersion.current) return;
    seenVersion.current = inboxVersion;
    if (user?.id && useChatUnreadStore.getState().inboxActive) load();
  }, [inboxVersion, user?.id, load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // Web's tabs, only once there is a Proxy conversation.
  const direct = useMemo(() => (threads ?? []).filter((t) => !isProxy(t)), [threads]);
  const proxyThreads = useMemo(() => (threads ?? []).filter(isProxy), [threads]);
  const showTabs = proxyThreads.length > 0;
  const showLandlords = direct.length > 0;
  // A landlord's direct conversations are with students (web).
  const directLabel = direct.length && direct.every((t) => t.isInterestedUser === false) ? "Students" : "Landlords";
  const currentTab = showTabs && (tab === "proxy" || !showLandlords) ? "proxy" : "landlords";
  const shown = !showTabs ? threads ?? [] : currentTab === "proxy" ? proxyThreads : direct;

  const openThread = (thread) => {
    if (thread.kind === "proxy") {
      router.push({ pathname: "/proxy/[listingId]", params: { listingId: thread.listingId } });
      return;
    }
    router.push({
      pathname: "/chat/[threadId]",
      params: {
        threadId: thread.threadId,
        name: thread.otherUserName ?? "",
        image: thread.otherUserImage ?? "",
        unavailable: thread.unavailable ? "1" : "",
        listingTitle: thread.listingCount > 1 ? "" : thread.listingTitle ?? thread.listingAddress ?? "",
      },
    });
  };

  if (!isAuthHydrated) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <LoggedOutScreen
        title="Message landlords"
        description="Sign in to message landlords and keep your conversations in one place."
      />
    );
  }

  const loading = threads === null && !error;

  return (
    <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
      <View className="px-4 py-3 border-b border-gray-100">
        <Text className="text-lg font-bold text-gray-900">Messages</Text>
      </View>

      {loading ? (
        <View className="flex-1 overflow-hidden">
          <Skeleton label="Loading conversations">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <View key={i}>
                {i > 0 ? <View className="h-px bg-gray-100 ml-[72px]" /> : null}
                <ThreadRowSkeleton />
              </View>
            ))}
          </Skeleton>
        </View>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(thread) => thread.threadId}
          renderItem={({ item }) => <ThreadRow thread={item} onPress={() => openThread(item)} />}
          ItemSeparatorComponent={() => <View className="h-px bg-gray-100 ml-[72px]" />}
          contentContainerStyle={{ flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            error ? (
              <ErrorState message={error} onAction={load} />
            ) : currentTab === "proxy" && showTabs ? (
              <Text className="px-8 py-10 text-center text-sm text-gray-500">
                No Proxy conversations yet. Ask Proxy anything about a listing from its Contact tab.
              </Text>
            ) : (
              <View className="flex-1 items-center justify-center px-8">
                <View className="mb-4">
                  <MessageCircle size={40} color={colors.textMuted} strokeWidth={1.5} />
                </View>
                <Text className="text-lg font-bold text-gray-900 mb-1">No messages yet</Text>
                <Text className="text-sm text-gray-500 text-center mb-6">
                  Open a listing and tap Send message to start a conversation with the landlord.
                </Text>
                <Button onPress={() => router.push("/(tabs)")} className="self-stretch">
                  Browse listings
                </Button>
              </View>
            )
          }
          ListHeaderComponent={
            <>
              {showTabs ? (
                <View className="flex-row border-b border-gray-100">
                  {showLandlords ? (
                    <InboxTab
                      label={directLabel}
                      count={countUnread(direct)}
                      active={currentTab === "landlords"}
                      onPress={() => setTab("landlords")}
                    />
                  ) : null}
                  <InboxTab
                    label="Proxy"
                    count={countUnread(proxyThreads)}
                    active={currentTab === "proxy"}
                    onPress={() => setTab("proxy")}
                  />
                </View>
              ) : null}
              {error && threads?.length ? (
                <ErrorMessage compact className="mx-4 my-2">
                  {error}
                </ErrorMessage>
              ) : null}
            </>
          }
        />
      )}
    </SafeAreaView>
  );
}
