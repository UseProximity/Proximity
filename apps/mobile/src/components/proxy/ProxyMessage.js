// One message in a Proxy conversation, as web's ProxyPanel draws it
// (apps/web/src/components/proxy/ProxyPanel.js): the student's own on the right in
// red, everything from Proxy in one grey bubble on the left behind a Sparkles
// icon (shown once per run of Proxy messages), and a lease switch ("Now
// answering about ...") as a centred line in no one's voice. Under the last
// answer of a run: when its details were updated, and Report.
import { useEffect, useRef } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { Flag, Sparkles } from "lucide-react-native";
import { dateLabel } from "../../lib/proxyShared";
import { colors } from "../../theme/tokens";

function ProxyIcon() {
  return (
    <View className="mt-1 h-6 w-6 items-center justify-center rounded-full bg-red-50">
      <Sparkles size={12} color={colors.primary} strokeWidth={2} />
    </View>
  );
}

export function ProxyMessage({ message, first = true, last = true, onReport, onOpenLink }) {
  if (message.leaseSwitch) {
    return (
      <View className="my-3 px-4" accessibilityRole="text">
        <Text className="text-center text-xs text-gray-500">{message.body}</Text>
      </View>
    );
  }

  if (message.isMine) {
    return (
      <View className={`flex-row justify-end px-4 ${first ? "mt-3" : "mt-0.5"}`}>
        <View className={`max-w-[85%] rounded-2xl bg-red-600 px-3.5 py-2 ${message.pending ? "opacity-60" : ""}`}>
          <Text className="text-sm leading-relaxed text-white">{message.body}</Text>
        </View>
      </View>
    );
  }

  const showFooter = message.type === "proxy_answer" && last && onReport;
  return (
    <View className={`flex-row items-start gap-2 px-4 ${first ? "mt-3" : "mt-0.5"}`}>
      <View className="w-6">{first ? <ProxyIcon /> : null}</View>
      <View className="max-w-[85%]">
        <View className="rounded-2xl rounded-tl-md bg-gray-100 px-3.5 py-2">
          <Text className="text-sm leading-relaxed text-gray-900">{message.body}</Text>
        </View>
        {message.link && onOpenLink ? (
          <Pressable
            onPress={() => onOpenLink(message.link)}
            accessibilityRole="button"
            className="mt-1.5 self-start rounded-lg bg-gray-900 px-3 py-1.5 active:bg-gray-700"
          >
            <Text className="text-xs font-semibold text-white">{message.link.label}</Text>
          </Pressable>
        ) : null}
        {showFooter ? (
          <View className="mt-0.5 flex-row items-center gap-3">
            {message.updatedAt ? (
              <Text className="text-[11px] text-gray-400">Based on details updated {dateLabel(message.updatedAt)}</Text>
            ) : null}
            <Pressable
              onPress={() => onReport(message)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Report this answer"
              className="flex-row items-center gap-1"
            >
              <Flag size={12} color={colors.textMuted} strokeWidth={2} />
              <Text className="text-[11px] text-gray-400">Report</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

// Proxy's reply while it streams in.
export function ProxyDraft({ text }) {
  return <ProxyMessage message={{ id: "draft", body: text, fromProxy: true, type: "proxy_note" }} />;
}

// Three pulsing dots in a Proxy bubble while an answer is being looked up.
export function ProxyTyping() {
  const pulse = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.3, duration: 450, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View className="mt-3 flex-row items-start gap-2 px-4" accessibilityLabel="Proxy is typing">
      <ProxyIcon />
      <Animated.View className="flex-row items-center gap-1 rounded-2xl rounded-tl-md bg-gray-100 px-3.5 py-3" style={{ opacity: pulse }}>
        <View className="h-1.5 w-1.5 rounded-full bg-gray-400" />
        <View className="h-1.5 w-1.5 rounded-full bg-gray-400" />
        <View className="h-1.5 w-1.5 rounded-full bg-gray-400" />
      </Animated.View>
    </View>
  );
}
