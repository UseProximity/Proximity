// Lease Check: upload a lease, get the terms worth reading closely. The same flow,
// rules, copy and API as the website's /lease-check
// (apps/web/src/components/lease-check/LeaseCheckClient.js), laid out for a phone.
// Opened from Profile, so signed in only (like Find Your Place); the website's
// signed-out step, which holds the files while the visitor signs in, has no
// counterpart here. Files are picked from the camera, the photo library or Files
// (lib/leaseCheckFiles.js), compressed by web's rules, uploaded straight to R2, then
// analyzed in one long request.
import { useEffect, useRef, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { ChevronLeft, Copy, FileText, Upload, X } from "lucide-react-native";
import apiClient from "../src/lib/apiClient";
import { getErrorMessage } from "../src/lib/apiError";
import { ERROR_MESSAGES } from "../src/lib/errorMessages";
import { showError } from "../src/lib/showError";
import {
  LEASE_MAX_FILES,
  LEASE_MAX_TOTAL_BYTES,
  isAllowedType,
  pickFromCamera,
  pickFromLibrary,
  pickPdfs,
  prepareLeaseFile,
  uploadLeaseFile,
} from "../src/lib/leaseCheckFiles";
import { useAuthStore } from "../src/store/authStore";
import { LoggedOutScreen } from "../src/components/brand/LoggedOutScreen";
import { Button } from "../src/components/ui/Button";
import { FlagCard } from "../src/components/leaseCheck/FlagCard";
import { PropertyContext } from "../src/components/leaseCheck/PropertyContext";
import { LeaseDisclaimer } from "../src/components/leaseCheck/LeaseDisclaimer";
import { PastChecks } from "../src/components/leaseCheck/PastChecks";
import { SourceSheet } from "../src/components/leaseCheck/SourceSheet";
import { colors } from "../src/theme/tokens";

const E = ERROR_MESSAGES.LEASE_CHECK;
const SEVERITY_ORDER = { red: 0, yellow: 1, green: 2 };
const SOURCES = ["Take Photo", "Photo Library", "Choose File"];
const PHASE_LABELS = {
  uploading: "Uploading",
  reading: "Reading your lease",
  checking: "Checking Proximity",
  done: "Done",
};

const bySeverity = (flags) =>
  [...(flags || [])].sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3));

function formatPageList(pages) {
  const sorted = [...pages].sort((a, b) => a - b);
  const parts = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (const p of sorted.slice(1)) {
    if (p === prev + 1) {
      prev = p;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = prev = p;
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(", ");
}

export default function LeaseCheckScreen() {
  const router = useRouter();
  const userId = useAuthStore((s) => s.user?.id);
  const [files, setFiles] = useState([]);
  const [phase, setPhase] = useState("idle"); // idle | uploading | reading | checking | done
  const [pct, setPct] = useState(0);
  const [result, setResult] = useState(null);
  const [pastChecks, setPastChecks] = useState([]);
  const [viewingPast, setViewingPast] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const creepTimer = useRef(null);
  const copiedTimer = useRef(null);
  // False once the screen is closed: a check still in flight then finishes without
  // touching it (its result shows under Past checks next time).
  const mounted = useRef(true);

  const loadHistory = () =>
    apiClient.leaseCheck
      .history()
      .then((data) => setPastChecks(data.checks || []))
      .catch(() => {});

  useEffect(() => {
    if (userId) loadHistory();
  }, [userId]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearInterval(creepTimer.current);
      clearTimeout(copiedTimer.current);
    };
  }, []);

  const busy = phase === "uploading" || phase === "reading" || phase === "checking";

  const fail = (message) => {
    clearInterval(creepTimer.current);
    if (!mounted.current) return;
    showError(message);
    setPhase("idle");
    setPct(0);
  };

  const addFiles = (incoming) => {
    if (incoming.some((f) => !isAllowedType(f.type))) showError(E.FILE_TYPE);
    const accepted = incoming.filter((f) => isAllowedType(f.type));
    if (files.length + accepted.length > LEASE_MAX_FILES) showError(E.maxFiles(LEASE_MAX_FILES));
    setFiles((prev) => [...prev, ...accepted].slice(0, LEASE_MAX_FILES));
  };

  const removeFile = (index) => setFiles((prev) => prev.filter((_, i) => i !== index));

  const addFrom = async (index) => {
    const [pick, accessTitle, access, openFailed] = [
      [pickFromCamera, E.CAMERA_ACCESS_TITLE, E.CAMERA_ACCESS, E.OPEN_CAMERA],
      [pickFromLibrary, E.PHOTO_ACCESS_TITLE, E.PHOTO_ACCESS, E.OPEN_PHOTOS],
      [pickPdfs, null, null, E.OPEN_FILES],
    ][index];
    try {
      if (pick === pickFromLibrary && files.length >= LEASE_MAX_FILES) {
        showError(E.maxFiles(LEASE_MAX_FILES));
        return;
      }
      const picked = await pick({ startIndex: files.length, limit: LEASE_MAX_FILES - files.length });
      if (picked.status === "denied") {
        Alert.alert(accessTitle, access, [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ]);
        return;
      }
      if (picked.status === "ok") addFiles(picked.files);
    } catch {
      showError(openFailed);
    }
  };

  const openSources = () => {
    if (busy) return;
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...SOURCES, "Cancel"], cancelButtonIndex: SOURCES.length },
        (index) => {
          if (index < SOURCES.length) addFrom(index);
        }
      );
    } else {
      setSheetOpen(true);
    }
  };

  // A slow, honestly-labeled creep while the lease is read (60-120s). Never fakes 100%.
  const startCreep = () => {
    clearInterval(creepTimer.current);
    if (!mounted.current) return;
    creepTimer.current = setInterval(() => {
      setPct((current) => Math.min(90, current + (90 - current) * 0.025));
    }, 1000);
  };

  const runCheck = async () => {
    if (files.length === 0 || busy) return;
    setResult(null);
    setViewingPast(null);
    setPhase("uploading");
    setPct(2);

    try {
      // 1. Compress images (PDFs pass through).
      const prepared = [];
      for (const file of files) prepared.push(await prepareLeaseFile(file));
      const totalBytes = prepared.reduce((sum, f) => sum + f.size, 0);
      if (totalBytes > LEASE_MAX_TOTAL_BYTES) return fail(E.TOO_LARGE);

      // 2. Presigned upload URLs, each locked to the size sent here.
      let presignData;
      try {
        presignData = await apiClient.leaseCheck.presign(
          prepared.map((f) => ({ name: f.name, type: f.type, size: f.size }))
        );
      } catch (err) {
        return fail(getErrorMessage(err, E.START));
      }
      const { leaseCheckId, presigned } = presignData;

      // 3. Upload straight to R2.
      for (let i = 0; i < prepared.length; i++) {
        try {
          await uploadLeaseFile(presigned[i].uploadUrl, prepared[i]);
        } catch {
          return fail(E.UPLOAD);
        }
        setPct(2 + ((i + 1) / prepared.length) * 28);
      }

      // 4. Analyze. This is the long wait, so keep the bar honest but moving.
      setPhase("reading");
      startCreep();
      let data;
      try {
        data = await apiClient.leaseCheck.analyze(leaseCheckId, presigned.map((p) => p.key));
      } catch (err) {
        return fail(getErrorMessage(err, E.ANALYZE));
      }
      clearInterval(creepTimer.current);

      setPhase("checking");
      setPct(96);
      setResult({ ...data, flags: bySeverity(data.flags) });
      setPhase("done");
      setPct(100);
      setFiles([]);
      loadHistory();
    } catch (err) {
      fail(getErrorMessage(err, E.ANALYZE));
    }
  };

  const copyQuestions = async () => {
    const questions = (result?.flags || []).map((f) => `- ${f.question}`).join("\n");
    try {
      if ((await Clipboard.setStringAsync(questions)) === false) throw new Error("copy failed");
      setCopied(true);
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      showError(E.COPY_FAILED);
    }
  };

  if (!userId) {
    return (
      <LoggedOutScreen
        title="Lease Check"
        description="Upload your lease before you sign it. AI flags what to read closely, in plain English."
      />
    );
  }

  const active = viewingPast
    ? {
        flags: bySeverity(viewingPast.flags),
        summary: viewingPast.summary,
        unreadablePages: viewingPast.unreadablePages || [],
        isPast: true,
      }
    : result;

  return (
    <SafeAreaView className="flex-1 bg-white" edges={["top"]}>
      <View className="flex-row items-center px-2 py-1">
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))}
          hitSlop={8}
          className="p-2"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
      </View>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="px-5 pt-2 pb-10"
        >
          <Text className="text-sm font-semibold uppercase tracking-[3px] text-red-500">Lease Check</Text>
          <Text accessibilityRole="header" className="mt-4 text-[28px] font-bold leading-9 tracking-tight text-gray-900">
            AI flags the stuff that's easy to miss and expensive to ignore.
          </Text>
          <Text className="mt-4 text-lg leading-7 text-gray-600">Upload your lease. AI pulls out what to read closely.</Text>

          {/* Upload */}
          <Pressable
            onPress={openSources}
            disabled={busy}
            accessibilityRole="button"
            className="mt-8 h-28 items-center justify-center rounded-xl border-2 border-dashed border-gray-300 px-4 active:border-red-400 active:bg-red-50"
          >
            <Upload size={24} color={colors.textMuted} strokeWidth={2} />
            <Text className="mt-1 text-sm font-medium text-gray-500">Tap to add your lease</Text>
            <Text className="mt-0.5 text-center text-xs text-gray-400">
              PDF or photos. Up to 32MB. We delete it the second we're done.
            </Text>
          </Pressable>

          {files.length > 0 && (
            <View className="mt-3 gap-1.5">
              {files.map((file, i) => (
                <View
                  key={`${file.uri}-${i}`}
                  className="flex-row items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2"
                >
                  <FileText size={16} color={colors.textMuted} strokeWidth={2} />
                  <Text numberOfLines={1} className="flex-1 text-sm text-gray-700">
                    {file.name}
                  </Text>
                  <Text className="text-xs text-gray-400">{(file.size / (1024 * 1024)).toFixed(1)}MB</Text>
                  {!busy && (
                    <Pressable
                      onPress={() => removeFile(i)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${file.name}`}
                    >
                      <X size={16} color={colors.textMuted} strokeWidth={2} />
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}

          {busy ? (
            <View className="mt-4">
              <View className="flex-row items-center gap-3">
                <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <View className="h-full rounded-full bg-red-600" style={{ width: `${pct}%` }} />
                </View>
                <Text className="text-xs font-medium text-gray-500">{PHASE_LABELS[phase]}</Text>
              </View>
              {phase === "reading" && (
                <Text className="mt-2 text-xs text-gray-400">Leases are long. This takes a minute or two. Worth it.</Text>
              )}
            </View>
          ) : (
            <View className="mt-4">
              <Button onPress={runCheck} disabled={files.length === 0}>
                Check my lease
              </Button>
              <LeaseDisclaimer variant="inline" />
              <Text className="mt-3 text-xs leading-5 text-gray-400">
                What we keep: your flagged results and the file's name, linked to your account. Never the lease
                itself, and never the address, rent, or landlord from inside it. The file is deleted the second
                we're done reading it.
              </Text>
            </View>
          )}

          {/* Results: flags, then property context and the disclaimer */}
          {active && (
            <View className="mt-12 gap-4">
              {active.isPast && (
                <Text className="text-xs text-gray-400">
                  A past check. Property info isn't stored, so only the flags are shown.{" "}
                  <Text className="underline" onPress={() => setViewingPast(null)} accessibilityRole="button">
                    Back
                  </Text>
                </Text>
              )}

              <View className="rounded-3xl border border-gray-200 bg-white p-6">
                <Text className="text-sm font-semibold uppercase tracking-[3px] text-red-500">The read</Text>
                <Text className="mt-2 text-base leading-7 text-gray-700">{active.summary}</Text>
              </View>

              {active.unreadablePages?.length > 0 && (
                <View className="rounded-2xl border border-amber-400 bg-amber-50 p-4">
                  <Text className="text-sm text-amber-900">
                    We couldn't read {active.unreadablePages.length === 1 ? "page" : "pages"}{" "}
                    {formatPageList(active.unreadablePages)}. Anything on{" "}
                    {active.unreadablePages.length === 1 ? "it" : "them"} isn't covered below.
                  </Text>
                </View>
              )}

              {active.flags.length === 0 ? (
                <View className="items-center rounded-[28px] border border-dashed border-gray-300 bg-gray-50 p-10">
                  <Text className="text-center text-sm font-semibold text-gray-700">
                    Nothing jumped out. Read it anyway.
                  </Text>
                </View>
              ) : (
                <>
                  <View className="gap-3">
                    {active.flags.map((flag, i) => (
                      <FlagCard key={i} flag={flag} />
                    ))}
                  </View>
                  {!active.isPast && (
                    <Pressable
                      onPress={copyQuestions}
                      accessibilityRole="button"
                      className="flex-row items-center justify-center gap-2 self-start rounded-2xl bg-gray-950 px-5 py-3 active:bg-black"
                    >
                      <Copy size={16} color={colors.white} strokeWidth={2} />
                      <Text className="text-sm font-semibold text-white">
                        {copied ? "Copied. Go ask." : "Copy questions for your landlord"}
                      </Text>
                    </Pressable>
                  )}
                </>
              )}

              {!active.isPast && (
                <PropertyContext
                  leaseCheckId={active.leaseCheckId}
                  property={active.property}
                  landlordName={active.landlordName}
                  onProperty={(property) => setResult((prev) => ({ ...prev, property }))}
                />
              )}
              <LeaseDisclaimer variant="footer" />
            </View>
          )}

          <PastChecks
            checks={pastChecks}
            onSelect={(check) => {
              setViewingPast(check);
              setResult(null);
            }}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      {Platform.OS !== "ios" && (
        <SourceSheet
          visible={sheetOpen}
          options={SOURCES}
          onCancel={() => setSheetOpen(false)}
          onSelect={(index) => {
            setSheetOpen(false);
            addFrom(index);
          }}
        />
      )}
    </SafeAreaView>
  );
}
