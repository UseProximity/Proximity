// Saved/favorites tab. Displays user's saved listings with pull-to-refresh.
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, View, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Heart } from "lucide-react-native";
import { useFavoritesStore } from "../../src/store/favoritesStore";
import { useAuthStore } from "../../src/store/authStore";
import { ListingCard, ListingCardSkeleton } from "../../src/components/listings/ListingCard";
import { ErrorState } from "../../src/components/ui/ErrorMessage";
import { Skeleton } from "../../src/components/ui/Skeleton";
import { LoggedOutScreen } from "../../src/components/brand/LoggedOutScreen";
import { colors } from "../../src/theme/tokens";

function SavedHeader({ count = null }) {
  return (
    <View className="px-4 py-3 border-b border-gray-100">
      <Text className="text-lg font-bold text-gray-900">
        Saved Listings{count == null ? "" : ` (${count})`}
      </Text>
    </View>
  );
}

export default function SavedScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);
  const { savedListings, isHydrated, loadError, hydrate, reload, refresh } = useFavoritesStore();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!isHydrated && user) {
      hydrate();
    }
  }, [isHydrated, user, hydrate]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  // Until the stored session is read, signed in or out is not known yet.
  if (!isAuthHydrated) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  // Not logged in
  if (!user) {
    return (
      <LoggedOutScreen
        title="Save your favorites"
        description="Sign in to save listings and access them anytime, anywhere."
      />
    );
  }

  // First load. A pull-to-refresh keeps what is on screen under its own indicator.
  if (!isHydrated) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
        <SavedHeader />
        <View className="flex-1 overflow-hidden">
          <Skeleton label="Loading saved listings" className="px-4 pt-2">
            {[0, 1, 2].map((i) => (
              <ListingCardSkeleton key={i} />
            ))}
          </Skeleton>
        </View>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
        <SavedHeader />
        <ErrorState message={loadError} onAction={reload} />
      </SafeAreaView>
    );
  }

  // Empty state
  if (savedListings.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
        <SavedHeader />
        <FlatList
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View className="items-center">
              <View className="mb-4">
                <Heart size={40} color={colors.textMuted} strokeWidth={1.5} />
              </View>
              <Text className="text-lg font-bold text-gray-900 mb-2">No saved listings yet</Text>
              <Text className="text-sm text-gray-500 text-center mb-6">
                Start browsing to save your favorites!
              </Text>
              <Pressable
                onPress={() => router.push("/(tabs)")}
                className="bg-red-600 rounded-xl px-6 py-3"
              >
                <Text className="text-white font-semibold text-sm">Browse Listings</Text>
              </Pressable>
            </View>
          }
        />
      </SafeAreaView>
    );
  }

  // Has saved listings
  return (
    <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
      <SavedHeader count={savedListings.length} />
      <FlatList
        data={savedListings}
        keyExtractor={(item) => item._id}
        contentContainerStyle={{ padding: 16, paddingTop: 8 }}
        renderItem={({ item }) => <ListingCard listing={item} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      />
    </SafeAreaView>
  );
}
