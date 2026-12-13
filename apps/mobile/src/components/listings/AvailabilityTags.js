// Availability tags, as web shows them. The card rules and looks come from
// apps/web/src/components/listings/MapPopupCard.js, the "Live availability"
// pill from ListingModalInfo.js.
import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { formatAvailableFrom } from "../../lib/listingFormatters";

// Tailwind's animate-ping: the ring grows to twice its size and fades out by
// 75% of each 1 s cycle. `size` is the dot's classes, `ring`/`dot` its colours,
// `peak` the ring's starting opacity.
export function Ping({ size, ring, dot, peak = 0.75 }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(t, { toValue: 1, duration: 1000, easing: Easing.bezier(0, 0, 0.2, 1), useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [t]);
  return (
    <View className={size}>
      <Animated.View
        className={`absolute inset-0 rounded-full ${ring}`}
        style={{
          opacity: t.interpolate({ inputRange: [0, 0.75, 1], outputRange: [peak, 0, 0] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 2, 2] }) }],
        }}
      />
      <View className={`rounded-full ${size} ${dot}`} />
    </View>
  );
}

export function LivePill({ label, large = false }) {
  return (
    <View className={`flex-row items-center gap-1.5 bg-red-600 rounded-full px-2.5 py-1 ${large ? "shadow-sm" : ""}`}>
      <Ping size={large ? "h-2 w-2" : "h-1.5 w-1.5"} ring="bg-white" dot="bg-white" />
      <Text className="text-white text-xs font-semibold uppercase tracking-wide">{label}</Text>
    </View>
  );
}

// Unavailable wins; otherwise Live and the future move-in date. Nothing when
// none applies. `className` sets the layout (stacked on a photo, a row in text).
export function AvailabilityTags({ listing, className }) {
  if (listing.unavailable) {
    return (
      <View className={className}>
        <View className="bg-gray-800/80 rounded-full px-2.5 py-1">
          <Text className="text-white text-xs font-semibold">Unavailable</Text>
        </View>
      </View>
    );
  }
  const available = formatAvailableFrom(listing.availableFrom);
  if (!listing.verifiedLive && !available) return null;
  return (
    <View className={className}>
      {listing.verifiedLive && <LivePill label="Live" />}
      {!!available && (
        // Web's pill is 18 high (a 10 line plus py-1). iOS draws text with a
        // 10 line height high in its box, so the height is set here and the
        // text, at its natural line height, is centred in it.
        <View className="bg-white/90 rounded-full px-2 h-[18px] justify-center shadow-sm">
          <Text className="text-gray-900 text-[10px] font-semibold">{available}</Text>
        </View>
      )}
    </View>
  );
}
