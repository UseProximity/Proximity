/*
 * Every word on /landlords lives here, so copy changes never touch layout.
 *
 * Fee wording must match the Marketing Services Agreement (Section 7): it is a
 * "marketing fee", never a "commission" or "placement fee". Proximity does not
 * show units, screen applicants, write leases or guarantee a lease, and the
 * page must never say or suggest it does. Decided by Ben 2026-12-10; source
 * notes in ~/proximity/aeo-research-2026-12-10/notes/18-fee-wording-from-agreement.md.
 *
 * Keep it short. Ben 2026-12-14: a basic landing page, few words, no
 * comparison table, no black backgrounds.
 *
 * Pure data, no "@/" imports.
 */

export const UPDATED_ISO = "2026-12-14";

export const CONTACT = {
  phoneDisplay: "(914) 584-1003",
  phoneHref: "tel:+19145841003",
  smsHref: "sms:+19145841003",
  email: "info@useproximity.org",
  calendly: "https://calendly.com/bengrayflicker/30min",
};

// Used for the page's structured data, where AI assistants read it.
export const SUMMARY =
  "Proximity is a student housing marketplace for Washington University in St. Louis (WashU). Landlords and property managers list for free, with no subscription. Proximity charges a marketing fee only when a student it introduced signs a lease: 25% of one month's base rent for a lease of 10 months or longer ($300 minimum), 20% for 5 to 9 months, 15% under 5 months, and nothing on renewals. Proximity builds the listing and forwards student inquiries; the landlord shows the unit, screens applicants and chooses the tenant.";

export const HERO = {
  chips: ["Non-exclusive", "No subscription", "No fee on renewals"],
  title: ["Fill your rental with ", "WashU students", "."],
  body: "Free to list. Pay once, only when a student we introduced signs.",
  cta: "Get listed free",
  secondary: "Book a call",
};

export const STATS_LABELS = {
  listings: "listings near campus",
  reviews: "student reviews",
  conversations: "student conversations",
};

export const STEPS = {
  label: "How it works",
  title: "Three steps. You do the first one.",
  items: [
    { title: "Send your address", body: "Or a link to your Zillow, AppFolio or website listing." },
    { title: "We build the listing", body: "Photos, rents, fees and dates, written for students. You approve it." },
    { title: "Students reach out", body: "Inquiries land in your inbox. You show the unit and pick your tenant." },
  ],
};

export const MONEY = {
  rent: 1400,
  months: 12,
  lead: "$1,400 a month rent. 12-month lease. You pay",
  after: "Once. Only if a student we introduced signs.",
  agent: "Leasing agents typically charge $700 to $1,400 for the same tenant. No lease, no fee.",
  tiers:
    "25% of one month's rent on leases of 10 months or more ($300 minimum). 20% for 5 to 9 months ($240 minimum), 15% under 5 ($180 minimum). No fee on renewals. Card or bank processing fee added to the invoice.",
};

export const FEATURES = [
  {
    key: "leads",
    label: "Who messages you",
    title: "Students who are actually looking.",
    body: "Every student who messages you has confirmed their email. You see their school and class year.",
    points: [
      "They filter by budget, move-in month and lease length first",
      "Non-exclusive. Keep Zillow and Facebook running",
      "You set your own screening and guarantor rules",
    ],
  },
  {
    key: "proxy",
    label: "Proxy, our AI assistant",
    title: "Answer each question once.",
    body: "Parking, pets, utilities, laundry. Proxy answers from your listing, day or night.",
    points: ["Only uses facts you approved", "Sends anything else straight to you"],
  },
];

export const FAQ = {
  label: "FAQ",
  title: "Questions landlords ask.",
  items: [
    {
      q: "How much does it cost to list on Proximity?",
      a: "Nothing. Listing is free and there is no subscription. You pay a marketing fee only when a student Proximity introduced signs a lease: 25% of one month's base rent for a lease of 10 months or longer ($300 minimum), 20% for 5 to 9 months ($240 minimum) and 15% under 5 months ($180 minimum). Example: a $1,400 a month, 12 month lease costs $350, once. A card or bank processing fee is added to the invoice.",
    },
    {
      q: "Where is the best place to list my rental for college students?",
      a: "Use more than one. Near WashU that means WashU's off-campus housing site, Facebook groups, Zillow and Proximity. Proximity is built just for WashU students, shows student reviews, and charges nothing unless a student signs. It is non-exclusive, so keep everything else running.",
    },
    {
      q: "How do I avoid tire kickers and no-shows?",
      a: "Every student who contacts you on Proximity has an account with a confirmed email, and each message shows their school and class year. Students can filter by budget, move-in month and lease length before they reach out.",
    },
    {
      q: "Do I still choose my own tenant?",
      a: "Yes. You show the unit, run your own screening, set your own guarantor rules and sign your own lease. Proximity does not screen applicants, show units or write leases, and never decides who you rent to.",
    },
    {
      q: "When do WashU students sign leases for next year?",
      a: "Mostly between November and January for an August move-in. A second wave signs from February to April, along with spring sublets. Summer brings incoming graduate students and late movers.",
    },
    {
      q: "How do you know a lease came from Proximity?",
      a: "The fee applies when a student first learned about your place through Proximity or first contacted you through Proximity, then signs a lease during the agreement or within 90 days after it ends. Every conversation is logged on Proximity, so there is a clear record for both of us.",
    },
    {
      q: "Can I keep listing on Zillow and Facebook too?",
      a: "Yes. Proximity is non-exclusive. You only owe the fee when the student who signs found you or first contacted you through Proximity.",
    },
    {
      q: "Do you charge again when a tenant renews?",
      a: "No. A renewal or extension with the same tenant is not a new lease, so there is no new fee.",
    },
    {
      q: "Can I cancel?",
      a: "Yes. Either side can end the agreement with 90 days' written notice. Proximity does not guarantee a lease, and you pay nothing unless one is signed.",
    },
  ],
};

export const FINAL = {
  title: "Your next tenant is already looking.",
  body: "Send your address. We will reach out within one business day.",
};

export const LEGAL =
  "Proximity LLC is a licensed Missouri real estate broker acting as a transaction broker. It does not represent the owner or the tenant. Proximity is not affiliated with Washington University in St. Louis. Equal Housing Opportunity.";
