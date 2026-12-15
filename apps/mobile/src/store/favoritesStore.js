import { create } from "zustand";
import apiClient from "../lib/apiClient";
import { getErrorMessage } from "../lib/apiError";
import { ERROR_MESSAGES } from "../lib/errorMessages";

export const useFavoritesStore = create((set, get) => ({
  // Set of saved listing IDs for fast lookup
  savedIds: new Set(),
  // Array of full listing objects (for the Saved tab)
  savedListings: [],
  isHydrated: false,
  // Why the last load failed, for the Saved tab's error state; null otherwise.
  loadError: null,

  // Initialize favorites from backend
  hydrate: async () => {
    try {
      const favorites = await apiClient.favorites.getFavorites();
      const ids = new Set(favorites.map((listing) => listing._id));
      set({
        savedIds: ids,
        savedListings: favorites,
        isHydrated: true,
        loadError: null,
      });
    } catch (error) {
      // Hydrated with nothing saved, and the reason kept so the Saved tab can
      // say the load failed instead of showing an empty list.
      set({
        savedIds: new Set(),
        savedListings: [],
        isHydrated: true,
        loadError: getErrorMessage(error, ERROR_MESSAGES.LISTINGS.SAVED_LOAD),
      });
    }
  },

  // Try the load again: the Saved tab hydrates whenever this is false.
  reload: () => {
    set({ isHydrated: false, loadError: null });
  },

  // Refresh favorites (for pull-to-refresh)
  refresh: async () => {
    try {
      const favorites = await apiClient.favorites.getFavorites();
      const ids = new Set(favorites.map((listing) => listing._id));
      set({
        savedIds: ids,
        savedListings: favorites,
      });
    } catch (error) {
      console.error("Failed to refresh favorites:", error);
    }
  },

  // Check if a listing is saved
  isSaved: (listingId) => {
    return get().savedIds.has(listingId);
  },

  // Add a favorite (optimistic update)
  addFavorite: async (listingId, listingData = null) => {
    const { savedIds, savedListings } = get();
    
    // Optimistic update
    const newIds = new Set(savedIds);
    newIds.add(listingId);
    const newListings = listingData
      ? [listingData, ...savedListings]
      : savedListings;
    
    set({
      savedIds: newIds,
      savedListings: newListings,
    });

    // Call API. POST /api/favorites is a toggle, not an idempotent add: if
    // the server disagrees with our optimistic guess (e.g. it was already
    // favorited and this call just removed it), resync to server truth
    // instead of trusting the optimistic update blindly.
    try {
      const data = await apiClient.favorites.addFavorite(listingId);
      if (data?.favorited === false) {
        set({ savedIds, savedListings });
      }
    } catch (error) {
      // Rollback on error
      set({
        savedIds,
        savedListings,
      });
      throw error;
    }
  },

  // Remove a favorite (optimistic update)
  removeFavorite: async (listingId) => {
    const { savedIds, savedListings } = get();
    
    // Optimistic update
    const newIds = new Set(savedIds);
    newIds.delete(listingId);
    const newListings = savedListings.filter((l) => l._id !== listingId);
    
    set({
      savedIds: newIds,
      savedListings: newListings,
    });

    // Call API
    try {
      await apiClient.favorites.removeFavorite(listingId);
    } catch (error) {
      // Rollback on error
      set({
        savedIds,
        savedListings,
      });
      throw error;
    }
  },

  // Toggle favorite
  toggleFavorite: async (listingId, listingData = null) => {
    const isSaved = get().isSaved(listingId);
    if (isSaved) {
      await get().removeFavorite(listingId);
    } else {
      await get().addFavorite(listingId, listingData);
    }
  },

  // Clear all favorites (on logout)
  clear: () => {
    set({
      savedIds: new Set(),
      savedListings: [],
      isHydrated: false,
      loadError: null,
    });
  },
}));
