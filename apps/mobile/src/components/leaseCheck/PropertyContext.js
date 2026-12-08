import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Building2, MapPin, Star } from "lucide-react-native";
import apiClient from "../../lib/apiClient";
import { getErrorMessage } from "../../lib/apiError";
import { ERROR_MESSAGES } from "../../lib/errorMessages";
import { showError } from "../../lib/showError";
import { colors } from "../../theme/tokens";

// Web's components/lease-check/PropertyContext.js. Reviews for a high-confidence
// match, plus two correction paths: by address and by landlord or company name. When
// the address match is low or none, only the lookup forms render: nothing is ever
// attributed to a building without an exact match or the student's own input.

function ReviewRow({ review }) {
  return (
    <View className="rounded-xl border border-gray-200 bg-white p-4">
      <View className="flex-row items-center gap-2">
        <Star size={14} color={colors.textMuted} strokeWidth={2} />
        <Text className="text-sm font-semibold text-gray-900">{Number(review.rating).toFixed(1)}</Text>
        <Text className="text-xs text-gray-400">
          {new Date(review.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
        </Text>
      </View>
      {review.comment ? <Text className="mt-2 text-sm leading-6 text-gray-600">{review.comment}</Text> : null}
    </View>
  );
}

function Eyebrow({ children }) {
  return <Text className="text-sm font-semibold uppercase tracking-[3px] text-red-500">{children}</Text>;
}

// Reviews across the listings matching a landlord or company name the student typed.
function LandlordReviews({ landlord }) {
  return (
    <View className="overflow-hidden rounded-3xl border border-gray-200 bg-white">
      <View className="border-b border-gray-100 p-6">
        <Eyebrow>Landlord on Proximity</Eyebrow>
        <View className="mt-2 flex-row items-center gap-2">
          <Building2 size={18} color={colors.textMuted} strokeWidth={2} />
          <Text className="flex-1 font-bold text-gray-900">“{landlord.query}”</Text>
        </View>
        <Text className="mt-1 text-sm text-gray-600">
          {landlord.listingCount} {landlord.listingCount === 1 ? "listing" : "listings"} under that name
          {landlord.reviewCount > 0
            ? `, averaging ${Number(landlord.avgRating).toFixed(1)} / 5 across ${landlord.reviewCount} student ${
                landlord.reviewCount === 1 ? "review" : "reviews"
              }`
            : ""}
          .
        </Text>
        <Text className="mt-1 text-xs text-gray-400">
          Matched by the name you entered, not by your exact building.
          {landlord.matchedExamples?.length > 0 ? ` Includes: ${landlord.matchedExamples.join(", ")}.` : ""}
        </Text>
      </View>
      {landlord.lowReviews?.length > 0 && (
        <View className="gap-3 p-6">
          <Text className="text-sm font-bold text-gray-900">What students flagged</Text>
          {landlord.lowReviews.map((r, i) => (
            <ReviewRow key={i} review={r} />
          ))}
        </View>
      )}
    </View>
  );
}

function LookupForm({ value, onChangeText, placeholder, onSubmit, busy, label, busyLabel }) {
  const disabled = busy || !value.trim();
  return (
    <View className="mt-2 flex-row gap-2">
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        className="h-11 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-900"
      />
      <Pressable
        onPress={onSubmit}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        className={`h-11 items-center justify-center rounded-lg bg-red-600 px-5 active:bg-red-700 ${
          disabled ? "opacity-60" : ""
        }`}
      >
        <Text className="text-sm font-semibold text-white">{busy ? busyLabel : label}</Text>
      </Pressable>
    </View>
  );
}

export function PropertyContext({ leaseCheckId, property, landlordName, onProperty }) {
  const [address, setAddress] = useState("");
  const [landlordQuery, setLandlordQuery] = useState(landlordName || "");
  const [landlord, setLandlord] = useState(null);
  const [lookingAddress, setLookingAddress] = useState(false);
  const [lookingLandlord, setLookingLandlord] = useState(false);
  const [showCorrection, setShowCorrection] = useState(false);

  const matched = property?.matchConfidence === "high" && property.listing;

  const submitAddress = async () => {
    if (!address.trim() || lookingAddress) return;
    setLookingAddress(true);
    try {
      const data = await apiClient.leaseCheck.lookupProperty({ leaseCheckId, address: address.trim() });
      if (data.property?.matchConfidence !== "high") {
        showError(ERROR_MESSAGES.LEASE_CHECK.ADDRESS_NOT_FOUND);
      }
      onProperty(data.property);
      setShowCorrection(false);
      setAddress("");
    } catch (err) {
      showError(getErrorMessage(err, ERROR_MESSAGES.LEASE_CHECK.LOOKUP));
    } finally {
      setLookingAddress(false);
    }
  };

  const submitLandlord = async () => {
    if (!landlordQuery.trim() || lookingLandlord) return;
    setLookingLandlord(true);
    try {
      const data = await apiClient.leaseCheck.lookupProperty({ leaseCheckId, landlordName: landlordQuery.trim() });
      if (!data.landlord) showError(ERROR_MESSAGES.LEASE_CHECK.LANDLORD_NOT_FOUND);
      setLandlord(data.landlord);
    } catch (err) {
      showError(getErrorMessage(err, ERROR_MESSAGES.LEASE_CHECK.LOOKUP));
    } finally {
      setLookingLandlord(false);
    }
  };

  const addressForm = (
    <LookupForm
      value={address}
      onChangeText={setAddress}
      placeholder="Street address, e.g. 6633 Clemens Ave"
      onSubmit={submitAddress}
      busy={lookingAddress}
      label="Look it up"
      busyLabel="Looking…"
    />
  );

  if (!matched) {
    return (
      <View className="gap-4">
        <View className="rounded-[28px] border border-dashed border-gray-300 bg-gray-50 p-6">
          <Text className="text-sm font-semibold text-gray-700">
            We couldn't match this lease to a listing on Proximity.
          </Text>
          <Text className="mt-1 text-xs text-gray-500">
            Tell us where, and we'll pull that building's reviews and check for cheaper places nearby.
          </Text>
          {addressForm}
          <Text className="mt-4 text-xs font-semibold uppercase tracking-[2px] text-gray-400">
            Or search by landlord
          </Text>
          <Text className="mt-1 text-xs text-gray-500">
            We'll show student reviews across everything they list here.
          </Text>
          <LookupForm
            value={landlordQuery}
            onChangeText={setLandlordQuery}
            placeholder="Landlord or company, e.g. Clocktower"
            onSubmit={submitLandlord}
            busy={lookingLandlord}
            label="Search"
            busyLabel="Searching…"
          />
        </View>
        {landlord && <LandlordReviews landlord={landlord} />}
      </View>
    );
  }

  const { listing, reviews } = property;

  return (
    <View className="gap-4">
      <View className="overflow-hidden rounded-3xl border border-gray-200 bg-white">
        <View className="border-b border-gray-100 p-6">
          <Eyebrow>What Proximity knows</Eyebrow>
          <View className="mt-2 flex-row items-center gap-2">
            <MapPin size={18} color={colors.textMuted} strokeWidth={2} />
            <Text className="flex-1 font-bold text-gray-900">{listing.title || listing.address}</Text>
          </View>
          {reviews?.reviewCount > 0 && (
            <Text className="mt-1 text-sm text-gray-600">
              {Number(reviews.avgRating).toFixed(1)} / 5 across {reviews.reviewCount}{" "}
              {reviews.reviewCount === 1 ? "review" : "reviews"} from students.
            </Text>
          )}
          <Pressable onPress={() => setShowCorrection((v) => !v)} hitSlop={8} className="mt-2 self-start">
            <Text className="text-xs text-gray-400">Not the right place?</Text>
          </Pressable>
          {showCorrection && addressForm}
        </View>

        {(reviews?.lowReviews?.length > 0 || reviews?.landlordReviews?.length > 0) && (
          <View className="gap-3 border-b border-gray-100 p-6">
            {reviews.lowReviews.length > 0 && (
              <>
                <Text className="text-sm font-bold text-gray-900">What students flagged about this building</Text>
                {reviews.lowReviews.map((r, i) => (
                  <ReviewRow key={`listing-${i}`} review={r} />
                ))}
              </>
            )}
            {reviews.landlordReviews.length > 0 && (
              <>
                <Text className="pt-2 text-sm font-bold text-gray-900">
                  Reviews of this landlord's other properties
                </Text>
                <Text className="text-xs text-gray-500">
                  These are about different buildings from the same landlord, not this one.
                </Text>
                {reviews.landlordReviews.map((r, i) => (
                  <ReviewRow key={`landlord-${i}`} review={r} />
                ))}
              </>
            )}
          </View>
        )}
      </View>
      {landlord && <LandlordReviews landlord={landlord} />}
    </View>
  );
}
