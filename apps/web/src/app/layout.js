/*
 * Root layout — the single server component that wraps every page in the app. Fetches
 * the NextAuth session server-side so it is available to Header and ProfileCompletionModal
 * without a client-side waterfall. Renders the global shell: Inter font, Leaflet CSS,
 * toast notifications, the site Header, the profile completion gate modal, and the
 * URL-driven GlobalListingModal that can open any listing from any page via ?listing=.
 * Also mounts FeedbackWidget (bottom-left). Messages live at /messages (header entry).
 * MarketingBeacon sends the marketing attribution session beacon on each route change.
 * Also mounts the Vercel Analytics and Speed Insights beacons and Google Analytics (GA4) tag. All client
 * state providers (SessionProvider, FavoritesProvider, MessagesProvider) are composed
 * inside Providers.
 * Defines the site-wide <title> and <description> used for SEO.
 */
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import { Header } from "@/components/layout/Header";
import StagingBanner from "@/components/layout/StagingBanner";
import StagingEmailPicker from "@/components/layout/StagingEmailPicker";
import { auth } from "@/auth";
import { appEnv, indexingEnabled } from "@/lib/appEnv";
import ProfileCompletionModal from "@/components/auth/ProfileCompletionModal";
import GlobalListingModal from "@/components/listings/GlobalListingModal";
import GlobalMessagesPanel from "@/components/chat/GlobalMessagesPanel";
import ErrorReporter from "@/components/ErrorReporter";
import FeedbackWidget from "@/components/feedback/FeedbackWidget";
import MarketingBeacon from "@/components/marketing/MarketingBeacon";
import Providers from "@/components/layout/Providers";
import { serializeJsonLd } from "@/lib/jsonLd";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { GoogleAnalytics } from "@next/third-parties/google";

const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  metadataBase: new URL("https://useproximity.org"),
  title: "Off-Campus Housing Near WashU & Honest Peer Reviews | Proximity",
  description:
    "Find your off-campus apartment near WashU with honest peer reviews, verified listings, and free personalized matchmaking — built by students, for students.",
  // "./" resolves against each route, giving every page a self-canonical
  // (query strings dropped). Pages that set their own canonical override it.
  alternates: { canonical: "./" },
  // Staging serves a copy of production content on a public URL, so it has to say
  // noindex on every page. robots.txt alone isn't enough — it stops crawlers fetching
  // a page, but a URL linked from elsewhere can still be indexed as a bare result.
  // Inherited by every route unless a page sets its own `robots`.
  ...(indexingEnabled() ? {} : { robots: { index: false, follow: false } }),
  openGraph: {
    siteName: "Proximity",
    title: "Off-Campus Housing Near WashU & Honest Peer Reviews | Proximity",
    description:
      "Find your off-campus apartment near WashU with honest peer reviews, verified listings, and free personalized matchmaking — built by students, for students.",
    url: "https://useproximity.org/",
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
};

export default async function RootLayout({ children }) {
  const session = await auth();
  return (
    <html lang="en" data-theme="">
      <head>
        <link rel="icon" href="/logo.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta
          name="impact-site-verification"
          value="adb0995a-e102-4c41-90cd-dc3477fc8b5b"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "@id": "https://useproximity.org/#website",
                  name: "WashU Student Housing",
                  alternateName: "Proximity",
                  url: "https://useproximity.org/",
                  publisher: { "@id": "https://useproximity.org/#organization" },
                },
                {
                  "@type": "Organization",
                  "@id": "https://useproximity.org/#organization",
                  name: "Proximity",
                  url: "https://useproximity.org/",
                  logo: "https://useproximity.org/logo.png",
                  sameAs: [
                    "https://www.instagram.com/useproximity",
                    "https://www.tiktok.com/@useproximity",
                  ],
                },
              ],
            }),
          }}
        />
      </head>
      <body className={inter.className}>
        <StagingBanner />
        <StagingEmailPicker env={appEnv()} />
        <div>
          <Toaster />
        </div>
        <Providers session={session} gaEnabled={appEnv() === "production"}>
          <Header session={session} />
          <ProfileCompletionModal session={session} />
          <GlobalListingModal />
          <GlobalMessagesPanel />
          <ErrorReporter />
          <FeedbackWidget />
          <MarketingBeacon />
          {children}
          <Analytics />
          <SpeedInsights />
          {/* GA only on the real site — staging/preview/local sessions would land in
              the same property and skew the funnels. Vercel Analytics separates
              environments on its own, so it stays mounted everywhere. */}
          {appEnv() === "production" && <GoogleAnalytics gaId="G-QJCHSZJXQY" />}
        </Providers>
      </body>
    </html>
  );
}
