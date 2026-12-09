import { Pressable, Text, View } from "react-native";
import { FileText } from "lucide-react-native";
import { colors } from "../../theme/tokens";

// Web's components/lease-check/PastChecks.js.
function flaggedCount(flags) {
  return (flags || []).filter((flag) => ["red", "yellow", "green"].includes(flag.severity)).length;
}

export function PastChecks({ checks, onSelect }) {
  if (!checks || checks.length === 0) return null;

  return (
    <View className="mt-12">
      <Text className="text-sm font-semibold uppercase tracking-[3px] text-gray-400">Past checks</Text>
      <View className="mt-3 gap-2">
        {checks.map((check) => {
          const count = flaggedCount(check.flags);
          return (
            <Pressable
              key={check.id}
              onPress={() => onSelect(check)}
              accessibilityRole="button"
              className="flex-row items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 active:border-red-400 active:bg-red-50"
            >
              <FileText size={18} color={colors.textMuted} strokeWidth={2} />
              <View className="flex-1">
                <Text numberOfLines={1} className="text-sm font-semibold text-gray-900">
                  {check.fileName}
                </Text>
                <Text className="text-xs text-gray-500">
                  {new Date(check.createdAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
              </View>
              {count === 0 ? (
                <Text className="text-xs font-semibold text-gray-400">nothing flagged</Text>
              ) : (
                <Text className="text-xs font-semibold text-gray-500">
                  {count} {count === 1 ? "term" : "terms"} flagged
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
