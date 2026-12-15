// Tours: the student's tour requests, as web's student dashboard lists them
// (apps/web/src/components/proxy/StudentTours.js), with its rules and copy. Only
// requested, proposed and confirmed tours are listed (a tour the landlord moved
// to messaging is not, as on web), and Cancel is the one action here: times are
// changed from the listing's Proxy conversation ("Edit tour"), and picking a time
// the landlord proposed is not offered (the server has no such action).
// Opened from Profile; signed in only.
import { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { CalendarDays, ChevronLeft } from "lucide-react-native";
import apiClient from "../src/lib/apiClient";
import { getErrorMessage } from "../src/lib/apiError";
import { ERROR_MESSAGES } from "../src/lib/errorMessages";
import { showError } from "../src/lib/showError";
import { chicagoTimeWorks, refreshTokenIfDue } from "../src/lib/proxy";
import { fmtSlot } from "../src/lib/tourTime";
import { useAuthStore } from "../src/store/authStore";
import { LoggedOutScreen } from "../src/components/brand/LoggedOutScreen";
import { ErrorState } from "../src/components/ui/ErrorMessage";
import { Bar, Skeleton, TextBar } from "../src/components/ui/Skeleton";
import { colors } from "../src/theme/tokens";

const E = ERROR_MESSAGES.PROXY;
const SHOWN = ["requested", "proposed", "confirmed"];

// A tour while the list loads: title and status pill, then the lease line, in
// TourCard's own spacing. Pulses inside a Skeleton.
function TourCardSkeleton() {
  return (
    <View className="rounded-xl border border-gray-200 bg-white p-4">
      <View className="flex-row items-center justify-between gap-2">
        <TextBar size="sm" className="flex-1 mr-8" />
        <Bar className="h-5 w-20 rounded-full" />
      </View>
      <TextBar size="xs" className="w-1/2" />
    </View>
  );
}

function TourCard({ tour, busy, onOpenListing, onOpenConversation, onCancel }) {
  const confirmed = tour.status === "confirmed";
  return (
    <View className="rounded-xl border border-gray-200 bg-white p-4">
      <View className="flex-row items-center justify-between gap-2">
        <Pressable onPress={onOpenListing} accessibilityRole="link" className="flex-1">
          <Text numberOfLines={2} className="text-sm font-semibold text-gray-900">{tour.listingTitle}</Text>
        </Pressable>
        <View className={`rounded-full px-2 py-0.5 ${confirmed ? "bg-emerald-100" : "bg-amber-100"}`}>
          <Text className={`text-[11px] font-semibold ${confirmed ? "text-emerald-800" : "text-amber-800"}`}>
            {confirmed ? "Confirmed" : tour.status === "proposed" ? "Pick a time" : "Waiting on landlord"}
          </Text>
        </View>
      </View>
      {tour.lease ? (
        <Text className="text-xs text-gray-500">
          {tour.lease.unit}
          {tour.lease.rent ? ` at $${Number(tour.lease.rent).toLocaleString("en-US")}/mo` : ""}
        </Text>
      ) : null}
      {confirmed ? (
        <View className="mt-1">
          {/* Only when this phone can show St. Louis time correctly (lib/proxy.js). */}
          {chicagoTimeWorks() ? <Text className="text-sm font-medium text-gray-700">{fmtSlot(tour.confirmedSlot)}</Text> : null}
          {tour.contact ? (
            <Text className="text-sm text-gray-700">
              Landlord: {[tour.contact.name, tour.contact.phone, tour.contact.email].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
          {tour.proxyThreadId ? (
            <Pressable onPress={onOpenConversation} accessibilityRole="link">
              <Text className="text-sm text-red-600 underline">Open the conversation</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" hitSlop={8} className="mt-2 self-start">
        <Text className="text-xs text-gray-500">{busy ? "Canceling..." : "Cancel"}</Text>
      </Pressable>
    </View>
  );
}

export default function ToursScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);
  const [tours, setTours] = useState(null); // null = not loaded yet
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      await refreshTokenIfDue();
      const data = await apiClient.tours.list();
      setTours((data?.tours ?? []).filter((t) => SHOWN.includes(t.status)));
      setError(null);
    } catch (err) {
      if (err?.status === 401) return; // session expired: the api client already signed out
      setError(getErrorMessage(err, E.TOURS_LOAD));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (user?.id) load();
    }, [user?.id, load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const cancel = (tour) => {
    Alert.alert("Cancel this tour request?", tour.listingTitle ?? undefined, [
      { text: "Keep it", style: "cancel" },
      {
        text: "Cancel tour",
        style: "destructive",
        onPress: async () => {
          setBusyId(tour.id);
          try {
            await refreshTokenIfDue();
            await apiClient.tours.cancel(tour.id);
            Alert.alert(E.TOUR_CANCELED);
            await load();
          } catch (err) {
            if (err?.status !== 401) showError(getErrorMessage(err, E.TOUR_CANCEL));
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  if (isAuthHydrated && !user) {
    return <LoggedOutScreen title="Tours" description="Sign in to see the tours you've requested." />;
  }

  return (
    <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
      <View className="flex-row items-center border-b border-gray-100 px-2 py-2.5">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))}
          hitSlop={8}
          className="p-2"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
        <CalendarDays size={20} color={colors.textPrimary} strokeWidth={2} />
        <Text accessibilityRole="header" className="ml-2 text-lg font-bold text-gray-900">Tours</Text>
      </View>

      {tours === null && !error ? (
        <View className="flex-1 overflow-hidden">
          <Skeleton label="Loading tours" className="gap-3 p-4">
            {[0, 1, 2].map((i) => (
              <TourCardSkeleton key={i} />
            ))}
          </Skeleton>
        </View>
      ) : (
        <FlatList
          data={tours ?? []}
          keyExtractor={(t) => t.id}
          contentContainerClassName="grow gap-3 p-4"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          renderItem={({ item }) => (
            <TourCard
              tour={item}
              busy={busyId === item.id}
              onOpenListing={() => router.push({ pathname: "/listings/[id]", params: { id: item.listingId } })}
              onOpenConversation={() => router.push({ pathname: "/proxy/[listingId]", params: { listingId: item.listingId } })}
              onCancel={() => cancel(item)}
            />
          )}
          ListEmptyComponent={
            error ? (
              <ErrorState message={error} onAction={load} />
            ) : (
              <View className="flex-1 items-center justify-center px-8">
                <Text className="text-sm text-gray-500">No tour requests yet.</Text>
              </View>
            )
          }
        />
      )}
    </SafeAreaView>
  );
}
