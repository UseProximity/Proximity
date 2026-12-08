import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Where to add a lease from, on Android. iOS uses the native action sheet (see
// app/lease-check.js); Android's Alert holds at most three buttons, too few for three
// sources and Cancel, so this sheet carries the same four entries. The back button
// and a tap on the backdrop cancel too.
export function SourceSheet({ visible, options, onSelect, onCancel }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable className="flex-1 bg-black/40" onPress={onCancel} accessibilityLabel="Cancel" />
      <View className="rounded-t-2xl bg-white px-2 pt-2" style={{ paddingBottom: insets.bottom + 8 }}>
        {options.map((label, index) => (
          <Pressable
            key={label}
            onPress={() => onSelect(index)}
            accessibilityRole="button"
            className="h-14 justify-center rounded-xl px-4 active:bg-gray-50"
          >
            <Text className="text-base text-gray-900">{label}</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          className="h-14 justify-center rounded-xl px-4 active:bg-gray-50"
        >
          <Text className="text-base font-semibold text-gray-500">Cancel</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
