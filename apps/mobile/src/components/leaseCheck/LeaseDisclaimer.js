import { Text, View } from "react-native";

// Web's components/lease-check/LeaseDisclaimer.js: the one-liner under the button
// and the block under the results.
export function LeaseDisclaimer({ variant = "footer" }) {
  if (variant === "inline") {
    return (
      <Text className="text-xs text-gray-400 mt-2">
        Not legal advice. AI makes mistakes. Lease Check explains terms; it doesn't tell you whether to sign.
      </Text>
    );
  }
  return (
    <View className="rounded-2xl border border-gray-200 bg-gray-50 p-5">
      <Text className="text-sm leading-5 text-gray-600">
        This isn't legal advice. Proximity isn't a law firm, and AI makes mistakes. It can miss things, and it
        can be wrong about what it finds. Read your lease. If something matters, talk to a lawyer or WashU
        Student Legal Services. Lease Check explains what your lease says; it doesn't tell you whether to sign
        or how to negotiate.
      </Text>
    </View>
  );
}
