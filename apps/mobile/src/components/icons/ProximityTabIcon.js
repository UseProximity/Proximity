import { createLucideIcon } from "lucide-react-native";

// Line version of ProximityLogoMark for the tab bar: the ring, its four spokes
// (as inward ticks) and the house, on Lucide's 24px grid. Built with
// createLucideIcon so it takes the same color, size and stroke defaults as the
// other tab icons. The filled mark can't be stroked at this size: at a 2px line
// its narrow gaps close up into a solid disc.
export const ProximityTabIcon = createLucideIcon("proximity-tab", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "ring" }],
  ["path", { d: "M12 2v2M22 12h-2M12 22v-2M2 12h2", key: "spokes" }],
  ["path", { d: "m7.5 11.5 4.5-4 4.5 4", key: "roof" }],
  ["path", { d: "M9 10.5v5.5h6v-5.5", key: "walls" }],
]);
