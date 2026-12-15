// Listing Detail's single card treatment: white surface, container radius,
// a soft near-page-color border, the lighter `shadows.subtle` tier, generous
// padding. It's used for every major section (Quick facts, Description,
// Amenities & Utilities, Location, Reviews, Contact landlord) and for their
// loading placeholders (ListingDetailSkeleton). Deliberately not used for
// smaller sub-pieces (e.g. a single walk-time row); the goal is a handful of
// substantial, gently-lifted cards, not a screen full of heavy nested boxes.
import { View } from "react-native";
import { shadows } from "../../theme/tokens";

export function DetailCard({ children }) {
  return (
    <View className="bg-white rounded-2xl border border-gray-50 p-4" style={shadows.subtle}>
      {children}
    </View>
  );
}
