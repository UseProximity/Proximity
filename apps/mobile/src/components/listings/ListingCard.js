import { Alert, Image, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Star } from "lucide-react-native";
import { getRentRangeLabel, getCampusWalkMinutes } from "@proximity/shared";
import { HeartIcon } from "../ui/HeartIcon";
import { Bar, TextBar } from "../ui/Skeleton";
import { AvailabilityTags } from "./AvailabilityTags";
import { useFavoritesStore } from "../../store/favoritesStore";
import { useAuthStore } from "../../store/authStore";
import { getErrorMessage } from "../../lib/apiError";
import { ERROR_MESSAGES } from "../../lib/errorMessages";
import { showError } from "../../lib/showError";

// Ported from apps/web/src/components/listings/MapPopupCard.js's ListingCard.
// Omitted vs. web (cosmetic/non-essential, not a functional gap): analytics
// trackEvent calls, the cached-image-load spinner, the "See all N photos"
// badge, and the hover progress-bar indicator (no hover on mobile anyway).
function rangeLabel(values) {
  if (values.length === 0) return "N/A";
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? String(min) : `${min}-${max}`;
}

export function WalkBadge({ minutes, label }) {
  if (minutes == null) return null;
  const isCampus = label === "campus";
  const filled = isCampus
    ? minutes < 12 ? 1 : minutes < 20 ? 2 : minutes < 30 ? 3 : minutes < 45 ? 4 : 5
    : minutes <= 2 ? 1 : minutes <= 5 ? 2 : minutes <= 10 ? 3 : minutes <= 15 ? 4 : 5;
  const color =
    filled <= 1 ? "#22c55e" : filled <= 2 ? "#84cc16" : filled <= 3 ? "#eab308" : filled <= 4 ? "#f97316" : "#ef4444";
  return (
    <View className="flex-row items-center gap-1">
      <Text style={{ color }} className="text-[10px] font-medium">
        {minutes} min
      </Text>
      <Text className="text-[10px] text-gray-400 capitalize">{label}</Text>
    </View>
  );
}

// Rating and review count, as on web's MapPopupCard: a red star, the average to
// one decimal, then the count in brackets. Only legit reviews count (the feed
// already filters them) and rating is 0 when there are none, so the review
// count is the gate; nothing renders without a real rating.
const RED_400 = "#f87171";

export function RatingBadge({ listing }) {
  const numReviews = Number(listing.numReviews) || 0;
  const rating = Number(listing.rating);
  if (!(numReviews > 0 && Number.isFinite(rating) && rating > 0)) return null;
  return (
    <View
      className="flex-row items-center gap-0.5 ml-2"
      accessible
      accessibilityLabel={`${rating.toFixed(1)} out of 5 from ${numReviews} review${numReviews === 1 ? "" : "s"}`}
    >
      <Star size={12} color={RED_400} fill={RED_400} strokeWidth={2} />
      <Text className="text-xs font-semibold text-gray-700">{rating.toFixed(1)}</Text>
      <Text className="text-xs text-gray-400">({numReviews})</Text>
    </View>
  );
}

// The card while its listing loads: the same shell and rows as ListingCard, so
// the real card takes its place without moving. `walk` keeps the walk-times row
// (cards that show one); `children` adds rows below, for the cards built on this
// one (My Listings' footer, Find Your Place's reason). Wrap a group of these in
// one Skeleton so they pulse together.
export function ListingCardSkeleton({ walk = true, children = null }) {
  return (
    <View className="bg-white rounded-2xl border border-gray-100 overflow-hidden mb-4">
      <View className="aspect-video bg-gray-200" />
      <View className="p-3">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 min-w-0">
            <TextBar size="sm" className="w-2/3" />
            <TextBar size="xs" className="w-1/2 mt-0.5" />
          </View>
          <TextBar size="sm" className="w-20" />
        </View>
        <TextBar size="xs" className="w-2/5 mt-2" />
        {walk ? (
          <View className="flex-row gap-3 mt-1.5">
            <Bar className="h-3 w-16" />
            <Bar className="h-3 w-16" />
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

export function ListingCard({ listing }) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isSaved = useFavoritesStore((state) => state.isSaved(listing._id));
  const toggleFavorite = useFavoritesStore((state) => state.toggleFavorite);

  const addressBeforeComma = listing.address.split(",")[0].trim();
  const title = listing.title || addressBeforeComma;
  const cityStateZip =
    listing.title && listing.title !== addressBeforeComma
      ? listing.address
      : listing.address.replace(/^[^,]+,\s*/, "");

  const bedLabel = rangeLabel(listing.unitTypes.map((u) => u.bedrooms).filter(Number.isFinite));
  const bathLabel = rangeLabel(listing.unitTypes.map((u) => u.bathrooms).filter(Number.isFinite));

  const imageUrl = listing.images?.[0];
  const rentLabel = getRentRangeLabel(listing.unitTypes);
  const campusMin = getCampusWalkMinutes(listing.placeWalkMinutes);
  const shuttleMin = typeof listing.shuttleWalkMinutes === "number" ? listing.shuttleWalkMinutes : null;

  const handleHeartPress = async (e) => {
    e.stopPropagation();
    
    if (!user) {
      Alert.alert(
        "Sign in required",
        "Sign in to save listings and access them anytime.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Sign In", onPress: () => router.push("/(auth)/login") },
        ]
      );
      return;
    }

    try {
      await toggleFavorite(listing._id, listing);
    } catch (error) {
      showError(getErrorMessage(error, ERROR_MESSAGES.LISTINGS.FAVORITE));
    }
  };

  return (
    <Pressable
      onPress={() => router.push(`/listings/${listing._id}`)}
      className="bg-white rounded-2xl border border-gray-100 overflow-hidden mb-4"
    >
      <View className="relative aspect-video bg-gray-100">
        {imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            className={`w-full h-full ${listing.unavailable ? "opacity-50" : ""}`}
            resizeMode="cover"
          />
        ) : (
          <View className="flex-1 items-center justify-center">
            <Text className="text-gray-400">No image</Text>
          </View>
        )}
        <AvailabilityTags listing={listing} className="absolute top-3 left-3 items-start gap-1.5" />
        {/* Heart icon in top-right corner with no background circle (design-
            system polish pass): a thick white outline reads clearly against
            any photo on its own, with fill (solid red vs. semi-transparent
            black) distinguishing saved from unsaved, so a filled backing
            pill isn't needed. HeartIcon's own Pressable still carries the
            44x44 touch target via inline style, so removing the wrapper
            doesn't shrink the tap area, only its visible background. */}
        <View className="absolute top-2 right-2">
          <HeartIcon isSaved={isSaved} onPress={handleHeartPress} size="lg" onImage />
        </View>
      </View>

      <View className="p-3">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 min-w-0">
            <Text numberOfLines={1} className="font-bold text-gray-900 text-sm">
              {title}
            </Text>
            {!!cityStateZip && (
              <Text numberOfLines={1} className="text-xs text-gray-500 mt-0.5">
                {cityStateZip}
              </Text>
            )}
          </View>
          <Text className={`font-bold text-sm ${listing.unavailable ? "text-gray-400" : "text-gray-800"}`}>
            {rentLabel}
            {rentLabel !== "Contact for Pricing" && <Text className="text-xs font-normal">/mo</Text>}
          </Text>
        </View>

        <View className="flex-row items-center justify-between mt-2">
          <Text className="text-gray-500 text-xs flex-1" numberOfLines={1}>
            {bedLabel} bed | {bathLabel} bath
            {listing.leaseType ? ` | ${listing.leaseType}` : ""}
          </Text>
          <RatingBadge listing={listing} />
          {!!listing.owner?.name && (
            <Text className="text-gray-400 text-xs ml-2 max-w-[90px]" numberOfLines={1}>
              {listing.owner.name}
            </Text>
          )}
        </View>

        {(campusMin != null || shuttleMin != null) && (
          <View className="flex-row gap-3 mt-1.5">
            <WalkBadge minutes={campusMin} label="campus" />
            <WalkBadge minutes={shuttleMin} label="shuttle" />
          </View>
        )}
      </View>
    </Pressable>
  );
}
