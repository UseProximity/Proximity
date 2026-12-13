// The tour time grid, as web's DateGrid (apps/web/src/components/proxy/
// AvailabilityGrid.js): the next seven real dates across, 8am to 7pm down (St.
// Louis time), one cell per one-hour block. A tap or a drag paints cells: the
// first cell decides whether the drag selects or clears, as on web. Hours already
// held by another booked tour are grey and can still be picked.
//
// `selected` is a Set of ISO strings; onChange gets the next Set. The drag is a
// PanResponder over the whole grid and the cell under the finger is worked out
// from the grid's fixed geometry, so it never depends on which view the touch
// started in. `onDragging(true/false)` lets a ScrollView around the grid stop
// scrolling while a drag is painting (as FilterSheet does for its sliders).
import { useMemo, useRef } from "react";
import { PanResponder, Text, View } from "react-native";
import { HOURS, HOUR_MAX, hourLabel, upcomingDays, chicagoToUtc } from "../../lib/tourTime";

// Kept in step with the h-[22px] cells below: the drag works out rows from it.
const CELL_HEIGHT = 22;

export function AvailabilityGrid({ selected, onChange, days = 7, booked = null, onDragging = null }) {
  const list = useMemo(() => upcomingDays({ days }), [days]);
  const cells = useMemo(
    () => list.map((day) => HOURS.map((h) => chicagoToUtc(day.y, day.m, day.d, h).toISOString())),
    [list]
  );

  // The latest selection, so a fast drag never paints from a stale render.
  const latest = useRef(selected);
  latest.current = selected;
  const drag = useRef(null); // { mode: true to select, false to clear }
  const body = useRef(null);
  const box = useRef(null); // the cell area's { x, y, width } in the window

  const paint = (iso) => {
    if (!drag.current || !iso) return;
    const cur = latest.current;
    if (drag.current.mode ? cur.has(iso) : !cur.has(iso)) return;
    const next = new Set(cur);
    if (drag.current.mode) next.add(iso);
    else next.delete(iso);
    latest.current = next;
    onChange(next);
  };

  const cellAt = (pageX, pageY) => {
    const b = box.current;
    if (!b || b.width <= 0) return null;
    const col = Math.floor(((pageX - b.x) / b.width) * cells.length);
    const row = Math.floor((pageY - b.y) / CELL_HEIGHT);
    if (col < 0 || col >= cells.length || row < 0 || row >= HOURS.length) return null;
    return cells[col][row];
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { pageX, pageY } = e.nativeEvent;
          onDragging?.(true);
          // Measured at the start of every drag: the sheet may have moved.
          body.current?.measureInWindow((x, y, width) => {
            box.current = { x, y, width };
            const iso = cellAt(pageX, pageY);
            if (!iso) return;
            drag.current = { mode: !latest.current.has(iso) };
            paint(iso);
          });
        },
        onPanResponderMove: (e) => paint(cellAt(e.nativeEvent.pageX, e.nativeEvent.pageY)),
        onPanResponderRelease: () => {
          drag.current = null;
          onDragging?.(false);
        },
        onPanResponderTerminate: () => {
          drag.current = null;
          onDragging?.(false);
        },
      }),
    [cells, onDragging] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // VoiceOver: a double tap toggles the one cell.
  const toggle = (iso) => {
    const next = new Set(latest.current);
    if (next.has(iso)) next.delete(iso);
    else next.add(iso);
    latest.current = next;
    onChange(next);
  };

  return (
    <View>
      <View className="flex-row pb-1">
        <View className="w-11" />
        {list.map((d) => (
          <View key={d.key} className="flex-1 items-center">
            <Text className="text-[11px] font-semibold text-gray-700">{d.label.split(" ")[0]}</Text>
            <Text className="text-[11px] text-gray-500">{d.label.split(" ").slice(1).join(" ")}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row">
        <View className="w-11">
          {[...HOURS, HOUR_MAX + 1].map((h) => (
            <View key={h} className={`pr-1 ${h === HOUR_MAX + 1 ? "h-2" : "h-[22px]"}`}>
              {/* Each label sits at the top edge of its row: the time is when the block starts. */}
              <Text className="-mt-[5px] text-right text-[11px] leading-none text-gray-500">
                {hourLabel(h)}
              </Text>
            </View>
          ))}
        </View>
        <View ref={body} className="flex-1 flex-row self-start" {...responder.panHandlers}>
          {cells.map((col, c) => (
            <View key={list[c].key} className="flex-1">
              {col.map((iso, r) => {
                const on = selected.has(iso);
                const taken = booked?.get(iso) ?? null;
                return (
                  <View
                    key={iso}
                    accessible
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${list[c].label} ${hourLabel(HOURS[r])}${taken ? `, tour booked at ${taken}` : ""}`}
                    onAccessibilityTap={() => toggle(iso)}
                    className={`h-[22px] border border-gray-200 ${on ? (taken ? "bg-red-300" : "bg-red-500") : taken ? "bg-gray-300" : "bg-white"}`}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
