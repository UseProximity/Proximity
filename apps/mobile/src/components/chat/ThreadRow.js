import { Pressable, Text, View } from "react-native";
import { CalendarDays, Check } from "lucide-react-native";
import { ChatAvatar } from "./ChatAvatar";
import { Bar, TextBar } from "../ui/Skeleton";
import { colors } from "../../theme/tokens";
import { formatThreadTime, threadListingLabel, threadPreview } from "../../lib/chatFormat";

// One conversation in the inbox. Unread threads get a bold name and preview
// plus a red count badge. A Proxy conversation (kind "proxy") shows its
// listing's photo, and a conversation with a tour gets web's green tour mark
// (apps/web/src/components/chat/ChatThreadList.js). The threads route sends the
// thread's latest tour whatever its status, so a cancelled or expired one gets
// no mark (the same live statuses as the Proxy screen's LIVE_TOUR).
const LIVE_TOUR = new Set(["requested", "proposed", "messaging", "confirmed"]);

// A conversation row while the inbox loads: avatar, name and time, listing,
// preview, in ThreadRow's own spacing. Pulses inside a Skeleton.
export function ThreadRowSkeleton() {
  return (
    <View className="flex-row items-center px-4 py-3">
      <Bar className="w-11 h-11 rounded-full" />
      <View className="flex-1 ml-3">
        <View className="flex-row items-center justify-between">
          <TextBar size="base" className="w-2/5" />
          <TextBar size="xs" className="w-10" />
        </View>
        <TextBar size="xs" className="w-1/2 mt-0.5" />
        <TextBar size="sm" className="w-4/5 mt-0.5" />
      </View>
    </View>
  );
}

export function ThreadRow({ thread, onPress }) {
  const unread = !!thread.hasUnread;
  const listingLabel = threadListingLabel(thread);
  const name = thread.otherUserName || "Proximity user";
  const image = thread.kind === "proxy" ? thread.listingImage : thread.otherUserImage;
  const tour = thread.tour && LIVE_TOUR.has(thread.tour.status) ? thread.tour : null;
  const tourTitle = tour
    ? tour.status === "confirmed"
      ? "Tour confirmed"
      : tour.status === "proposed"
        ? "Pick a tour time"
        : "Tour requested"
    : null;

  return (
    <Pressable onPress={onPress} className="flex-row items-center px-4 py-3 active:bg-gray-50">
      <ChatAvatar name={name} image={image} />
      <View className="flex-1 ml-3">
        <View className="flex-row items-center justify-between">
          <Text
            numberOfLines={1}
            className={`flex-1 mr-2 text-base text-gray-900 ${unread ? "font-bold" : "font-semibold"}`}
          >
            {name}
          </Text>
          {tourTitle ? (
            <View
              accessible
              accessibilityLabel={tourTitle}
              className="mr-1.5 h-5 w-5 items-center justify-center rounded-full bg-emerald-100"
            >
              {tour.status === "confirmed" ? (
                <Check size={12} color={colors.tourMark} strokeWidth={2.5} />
              ) : (
                <CalendarDays size={12} color={colors.tourMark} strokeWidth={2.5} />
              )}
            </View>
          ) : null}
          <Text className={`text-xs ${unread ? "text-red-600 font-semibold" : "text-gray-400"}`}>
            {formatThreadTime(thread.lastMessageAt ?? thread.updatedAt)}
          </Text>
        </View>
        {listingLabel ? (
          <Text numberOfLines={1} className="text-xs text-gray-500 mt-0.5">
            {listingLabel}
          </Text>
        ) : null}
        <View className="flex-row items-center mt-0.5">
          <Text
            numberOfLines={1}
            className={`flex-1 text-sm ${unread ? "text-gray-900 font-medium" : "text-gray-500"}`}
          >
            {threadPreview(thread)}
          </Text>
          {unread ? (
            <View className="ml-2 min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 items-center justify-center">
              <Text className="text-white text-[11px] font-bold">
                {thread.unreadCount > 99 ? "99+" : thread.unreadCount || ""}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
