// Listing Detail while the listing loads. As web's ListingDetailSkeleton
// (apps/web/src/components/listings/ListingModalInfo.js) does for its layout,
// it holds the same boxes in the same places as the mobile screen
// (app/listings/[id].js): the header over the photo, the hero, the headline,
// then the first cards (quick facts, units and leases, description). The Back
// button works, so a slow listing can be left.
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft } from "lucide-react-native";
import { Bar, Skeleton, TextBar } from "../ui/Skeleton";
import { DetailCard } from "./DetailCard";

function QuickFactSkeleton() {
  return (
    <View className="flex-1 items-center">
      <TextBar size="sm" className="w-12" />
      <Bar className="h-2.5 w-8 mt-1" />
    </View>
  );
}

function LeaseRowSkeleton() {
  return (
    <View className="flex-row mt-3">
      {[0, 1].map((i) => (
        <View key={i} className="w-1/2 pr-3">
          <Bar className="h-2.5 w-12" />
          <TextBar size="xs" className="w-20 mt-0.5" />
        </View>
      ))}
    </View>
  );
}

export function ListingDetailSkeleton({ onBack }) {
  return (
    <SafeAreaView className="flex-1 bg-gray-50" edges={["top"]}>
      {/* In-flow wrapper, as the real screen's KeyboardAvoidingView: an absolute
          child of SafeAreaView itself would ignore its safe-area padding and sit
          under the notch. */}
      <View className="flex-1">
      <View className="absolute top-0 left-0 right-0 z-10 flex-row items-center justify-between h-14 px-3">
        {/* The translucent circles the header's buttons have over the photo. */}
        <Pressable
          onPress={onBack}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Back"
          className="w-10 h-10 rounded-full bg-black/40 items-center justify-center"
        >
          <ChevronLeft size={20} color="#ffffff" strokeWidth={2.5} />
        </Pressable>
        <View className="flex-row items-center gap-2">
          <View className="w-10 h-10 rounded-full bg-black/40" />
          <View className="w-10 h-10 rounded-full bg-black/40" />
        </View>
      </View>

      <Skeleton label="Loading listing" className="flex-1 overflow-hidden">
        <View className="w-full aspect-video bg-gray-200" />

        <View className="px-4 pt-4 pb-2">
          <TextBar size="xl" className="w-3/4" />
          <TextBar size="sm" className="w-1/2 mt-1" />
          <TextBar size="lg" className="w-28 mt-3" />
        </View>

        <View className="px-4 pb-4 gap-4">
          <DetailCard>
            <View className="flex-row items-center">
              <QuickFactSkeleton />
              <View className="w-px h-8 bg-gray-200" />
              <QuickFactSkeleton />
              <View className="w-px h-8 bg-gray-200" />
              <QuickFactSkeleton />
            </View>
          </DetailCard>

          <DetailCard>
            <TextBar size="base" className="w-1/3" />
            <TextBar size="sm" className="w-2/3 mt-1" />
            {[0, 1, 2].map((i) => (
              <LeaseRowSkeleton key={i} />
            ))}
          </DetailCard>

          <DetailCard>
            <View className="flex-row items-center gap-2 mb-3">
              <Bar className="w-7 h-7 rounded-full" />
              <TextBar size="base" className="w-28" />
            </View>
            <TextBar size="sm" className="w-full" />
            <TextBar size="sm" className="w-full" />
            <TextBar size="sm" className="w-2/3" />
          </DetailCard>
        </View>
      </Skeleton>
      </View>
    </SafeAreaView>
  );
}
