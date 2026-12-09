import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ChevronDown } from "lucide-react-native";
import { colors } from "../../theme/tokens";

// Web's components/lease-check/FlagCard.js: collapsed by default, severity and title
// only; expanding shows the explanation, the quoted clause and the question to ask.
const SEVERITY_STYLES = {
  red: { box: "bg-red-50 border border-red-200", text: "text-red-700", icon: colors.primaryPressed },
  yellow: { box: "bg-amber-50 border border-amber-400", text: "text-amber-900", icon: colors.flagYellowText },
  green: { box: "bg-emerald-50 border border-emerald-200", text: "text-emerald-800", icon: colors.flagGreenText },
};

const SEVERITY_LABELS = {
  red: "Read this closely",
  yellow: "Worth asking about",
  green: "Worth noting",
};

export function FlagCard({ flag }) {
  const [open, setOpen] = useState(false);
  const style = SEVERITY_STYLES[flag.severity] ?? SEVERITY_STYLES.yellow;

  return (
    <View className={`rounded-2xl ${style.box}`}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="flex-row items-center gap-3 p-5"
      >
        <View className="flex-1">
          <Text className={`text-[11px] font-semibold uppercase tracking-[2px] opacity-70 ${style.text}`}>
            {SEVERITY_LABELS[flag.severity] ?? flag.severity}
          </Text>
          <Text className={`mt-0.5 text-base font-bold ${style.text}`}>{flag.title}</Text>
        </View>
        <View className="opacity-60" style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <ChevronDown size={18} color={style.icon} strokeWidth={2} />
        </View>
      </Pressable>
      {open && (
        <View className="px-5 pb-5">
          <Text className={`text-sm leading-6 ${style.text}`}>{flag.explanation}</Text>
          {flag.quote ? (
            <View className="mt-3 border-l-2 border-gray-300 pl-3">
              <Text className={`text-xs italic opacity-80 ${style.text}`}>“{flag.quote}”</Text>
            </View>
          ) : null}
          <Text className={`mt-3 text-sm ${style.text}`}>
            <Text className="font-semibold">Ask the landlord:</Text> {flag.question}
          </Text>
        </View>
      )}
    </View>
  );
}
