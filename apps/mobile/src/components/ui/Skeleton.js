// Loading placeholders shaped like the content they stand in for, as on web
// (Tailwind's animate-pulse on a container of grey bars). One Skeleton wraps a
// whole placeholder so its parts pulse together; with reduced motion on it
// stays still. Screen readers get it as one element with its label.
import { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { useReduceMotion } from "../../hooks/useReduceMotion";

// Tailwind's animate-pulse: opacity 1 to 0.5 and back over 2s.
const PULSE_MS = 1000;
const PULSE_EASING = Easing.bezier(0.4, 0, 0.6, 1);

export function Skeleton({ label = "Loading", className = "", children }) {
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return undefined;
    }
    const step = (toValue) => Animated.timing(opacity, { toValue, duration: PULSE_MS, easing: PULSE_EASING, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([step(0.5), step(1)]));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, opacity]);

  return (
    <Animated.View
      accessible
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      className={className}
      style={{ opacity }}
    >
      {children}
    </Animated.View>
  );
}

// A grey block, as web's Bar. A rounded-* class passed in replaces the default
// corner rather than competing with it.
export function Bar({ className = "" }) {
  const corner = /(^|\s)rounded/.test(className) ? "" : "rounded";
  return <View className={`${corner} bg-gray-200 ${className}`} />;
}

// One line of text: exactly as tall as a line at that text size (Tailwind's
// line heights), with a shorter bar centred in it, so the real text takes the
// same height when it replaces the placeholder.
const LINE = {
  xs: { line: "h-4", bar: "h-3" },
  sm: { line: "h-5", bar: "h-3.5" },
  base: { line: "h-6", bar: "h-4" },
  lg: { line: "h-7", bar: "h-5" },
  xl: { line: "h-7", bar: "h-6" },
};

export function TextBar({ size = "sm", className = "" }) {
  const { line, bar } = LINE[size];
  return (
    <View className={`${line} justify-center ${className}`}>
      <Bar className={`${bar} w-full`} />
    </View>
  );
}
