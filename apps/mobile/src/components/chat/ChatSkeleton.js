// Grey message bubbles that stand in for a conversation while it loads, as on
// web (apps/web/src/components/chat/ChatSkeleton.js): the same alternating
// rows, theirs grey and mine light red, pulsing. ROWS mirrors web's table; it
// is copied rather than shared because web's component is DOM code. Keep the
// two in step.
//
// Mobile's conversation lists are inverted, so messages sit just above the
// composer: the skeleton is anchored to the bottom to land in the same place.
// The bubbles take the mobile screens' own spacing and corners: a direct chat
// (MessageBubble) by default, a Proxy conversation (ProxyMessage, with Proxy's
// icon column on the left) with `proxy`.
import { View } from "react-native";
import { Bar, Skeleton } from "../ui/Skeleton";

const ROWS = [
  { side: "left", w: "w-3/5", lines: 2 },
  { side: "right", w: "w-2/5", lines: 1 },
  { side: "left", w: "w-4/5", lines: 3 },
  { side: "right", w: "w-1/3", lines: 1 },
  { side: "left", w: "w-1/2", lines: 2 },
];

function Bubble({ row, proxy }) {
  const mine = row.side === "right";
  const corner = mine ? (proxy ? "" : "rounded-tr-sm") : proxy ? "rounded-tl-md" : "rounded-tl-sm";
  return (
    <View className={`${row.w} gap-1.5 rounded-2xl px-3.5 ${proxy ? "py-2" : "py-2.5"} ${corner} ${mine ? "bg-red-100" : "bg-gray-100"}`}>
      {Array.from({ length: row.lines }).map((_, j) => (
        <View
          key={j}
          className={`h-3 rounded ${mine ? "bg-red-200" : "bg-gray-200"} ${j === row.lines - 1 && row.lines > 1 ? "w-2/3" : "w-full"}`}
        />
      ))}
    </View>
  );
}

export function ChatSkeleton({ rows = 5, proxy = false }) {
  return (
    <View className="flex-1 justify-end overflow-hidden py-3">
      <Skeleton label="Loading conversation">
        {ROWS.slice(0, rows).map((row, i) => (
          <View
            key={i}
            className={`flex-row items-start px-4 ${proxy ? "mt-3 gap-2" : "mb-2"} ${row.side === "right" ? "justify-end" : ""}`}
          >
            {proxy && row.side === "left" ? <Bar className="mt-1 h-6 w-6 rounded-full" /> : null}
            <Bubble row={row} proxy={proxy} />
          </View>
        ))}
      </Skeleton>
    </View>
  );
}
