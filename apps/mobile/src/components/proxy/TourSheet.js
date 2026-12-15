// The tour request sheet, the phone's version of web's TourDialog
// (apps/web/src/components/proxy/TourDialog.js), with its copy: the seven-day
// hour grid, prefilled with the open request's times or the hours the student
// usually picks, hours already taken by another booked tour in grey, an optional
// note for Proxy and who is booking. `onSubmit({ slots, note })` sends it; an
// error it throws is shown here and the sheet stays open, so nothing picked is lost.
//
// When this phone cannot work out St. Louis time (lib/proxy.js chicagoTimeWorks),
// the grid is not shown at all: its times would be wrong without anyone knowing.
//
// The KeyboardAvoidingView fills the screen and the middle of the sheet scrolls.
// A KeyboardAvoidingView only as tall as its content recomputes its padding each
// time its height changes, so once the sheet and the keyboard did not fit together
// it grew without end and the screen froze. The note and the error sit outside
// the ScrollView, right above the footer, so the keyboard can never hide the note:
// scrolling to it would race the keyboard's animation.
import { useEffect, useState } from "react";
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Pencil, X } from "lucide-react-native";
import apiClient from "../../lib/apiClient";
import { getErrorMessage } from "../../lib/apiError";
import { ERROR_MESSAGES } from "../../lib/errorMessages";
import { chicagoTimeWorks, refreshTokenIfDue } from "../../lib/proxy";
import { bookedHours, zoneAbbrev } from "../../lib/proxyShared";
import { slotsFromPattern } from "../../lib/tourTime";
import { AvailabilityGrid } from "./AvailabilityGrid";
import { ErrorMessage } from "../ui/ErrorMessage";
import { Skeleton } from "../ui/Skeleton";
import { colors } from "../../theme/tokens";

const E = ERROR_MESSAGES.PROXY;
const GRID_DAYS = 7;

function initials(name, email) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length) return words.slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return String(email || "?").slice(0, 1).toUpperCase();
}

// The grid while the student's times load: empty and out of reach of touches,
// so it takes exactly the real grid's space.
const NO_SLOTS = new Set();
const ignore = () => {};

function Label({ children, right = null }) {
  return (
    <View className="mb-2 flex-row items-center justify-between gap-2">
      <Text className="text-[11px] font-semibold uppercase tracking-[1.3px] text-gray-500">{children}</Text>
      {right}
    </View>
  );
}

export function TourSheet({ visible, listing, tour, user, onSubmit, onClose }) {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState(() => new Set());
  const [loading, setLoading] = useState(true);
  const [booked, setBooked] = useState(() => new Map());
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // A drag on the grid paints cells; the sheet must not scroll under it.
  const [dragging, setDragging] = useState(false);
  const open = tour && ["requested", "proposed", "messaging"].includes(tour.status);
  const confirmed = tour?.status === "confirmed";
  const timesWork = chicagoTimeWorks();

  // The open request's times, else the hours this student usually picks,
  // painted onto this week's dates; plus the hours other tours already hold.
  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNote("");
    setNoteOpen(false);
    if (!timesWork) {
      setLoading(false);
      return undefined;
    }
    (async () => {
      let a = {};
      try {
        await refreshTokenIfDue();
        a = await apiClient.tours.availability();
      } catch {
        // As on web: an empty grid to fill in.
      }
      if (cancelled) return;
      setBooked(bookedHours(a.booked ?? []));
      if (open && tour.studentSlots?.length) setSelected(new Set(tour.studentSlots));
      else setSelected(new Set(slotsFromPattern(a.pattern ?? {}, { days: GRID_DAYS })));
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!selected.size || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSubmit({ slots: [...selected].sort(), note: note.trim() });
    } catch (err) {
      setError(getErrorMessage(err, E.TOUR_SEND));
    } finally {
      setSending(false);
    }
  };

  const name = listing?.title || listing?.address || "this place";
  const photo = Array.isArray(listing?.images) ? listing.images[0] : null;
  const disabled = sending || loading || !selected.size || !timesWork;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable
          className="flex-1 bg-black/40"
          style={{ minHeight: insets.top + 16 }}
          onPress={onClose}
          accessibilityLabel="Close"
        />
        <View className="shrink rounded-t-2xl bg-white">
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close"
            className="absolute right-4 top-4 z-10 rounded-full p-1"
          >
            <X size={20} color={colors.textMuted} strokeWidth={2} />
          </Pressable>

          <ScrollView
            className="grow-0"
            contentContainerClassName="px-5 pt-4"
            scrollEnabled={!dragging}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <Text className="text-[11px] font-semibold uppercase tracking-[1.5px] text-gray-500">
              {open ? "Change your tour times" : confirmed ? "Request another time" : "Request a tour"}
            </Text>
            <Text accessibilityRole="header" className="mt-1.5 pr-8 text-xl font-bold leading-tight text-gray-900">
              When can you tour <Text className="text-red-600">{name}</Text>?
            </Text>

            <View className="mt-3 flex-row items-center gap-3 rounded-xl border border-gray-200 p-2.5">
              {photo ? (
                <Image source={{ uri: photo }} alt="" className="h-10 w-10 rounded-lg bg-gray-100" />
              ) : (
                <View className="h-10 w-10 rounded-lg bg-gray-100" />
              )}
              <View className="flex-1">
                <Text numberOfLines={1} className="text-sm font-semibold text-gray-900">{name}</Text>
                {listing?.title && listing?.address ? (
                  <Text numberOfLines={1} className="text-xs text-gray-500">{listing.address}</Text>
                ) : null}
              </View>
            </View>

            {timesWork ? (
              <View className="mt-3">
                <Label
                  right={
                    <Text className="text-[11px] font-medium text-gray-500">
                      {selected.size} hour{selected.size === 1 ? "" : "s"} selected
                    </Text>
                  }
                >
                  Times that work, your time ({zoneAbbrev()})
                </Label>
                {loading ? (
                  <Skeleton label="Loading your times">
                    <View pointerEvents="none">
                      <AvailabilityGrid selected={NO_SLOTS} onChange={ignore} days={GRID_DAYS} />
                    </View>
                  </Skeleton>
                ) : (
                  <AvailabilityGrid
                    selected={selected}
                    onChange={setSelected}
                    days={GRID_DAYS}
                    booked={booked}
                    onDragging={setDragging}
                  />
                )}
                <Text className="mt-1 text-[11px] text-gray-500">
                  Drag across the hours you can make it.
                  {!loading && booked.size > 0 ? " Grey hours are tours you already have booked." : ""}
                </Text>
              </View>
            ) : (
              <ErrorMessage className="mt-3">{E.TIME_ZONE}</ErrorMessage>
            )}
          </ScrollView>

          <View className="px-5 pb-3">
            {timesWork ? (
              <View className="mt-3">
                {noteOpen ? (
                  <View>
                    <Text className="text-[11px] font-semibold uppercase tracking-[1.3px] text-gray-500">Note for Proxy</Text>
                    <TextInput
                      autoFocus
                      value={note}
                      onChangeText={(value) => setNote(value.slice(0, 2000))}
                      multiline
                      placeholder="Anything to know before the tour, or a question about the place"
                      className="mt-1.5 max-h-[96px] min-h-[56px] rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                  </View>
                ) : (
                  <Pressable onPress={() => setNoteOpen(true)} accessibilityRole="button" className="flex-row items-center gap-2">
                    <Pencil size={16} color={colors.textSecondary} strokeWidth={2} />
                    <Text className="text-sm text-gray-700">
                      Add a note for Proxy <Text className="text-gray-400">(optional)</Text>
                    </Text>
                  </Pressable>
                )}
              </View>
            ) : null}

            <ErrorMessage compact className="mt-3">{error}</ErrorMessage>
          </View>

          <View className="flex-row items-center gap-3 border-t border-gray-100 px-5 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
            <View className="flex-1 flex-row items-center gap-3">
              <View className="h-9 w-9 items-center justify-center rounded-full bg-red-50">
                <Text className="text-xs font-semibold text-red-700">{initials(user?.name, user?.email)}</Text>
              </View>
              <View className="flex-1">
                <Text className="text-[10px] font-semibold uppercase tracking-[1.2px] text-gray-400">Booking as</Text>
                <Text numberOfLines={1} className="text-sm font-semibold text-gray-900">{user?.name || user?.email}</Text>
                {user?.name && user?.email ? <Text numberOfLines={1} className="text-xs text-gray-500">{user.email}</Text> : null}
              </View>
            </View>
            <Pressable
              onPress={submit}
              disabled={disabled}
              accessibilityRole="button"
              className={`h-11 justify-center rounded-xl bg-red-600 px-4 ${disabled ? "opacity-40" : "active:bg-red-700"}`}
            >
              <Text className="text-sm font-semibold text-white">
                {sending ? "Sending..." : open ? "Update tour times" : "Send tour request"}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
