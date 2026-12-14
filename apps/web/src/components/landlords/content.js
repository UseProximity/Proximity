/*
 * Every word on /landlords lives here, so copy changes never touch layout.
 *
 * Fee wording must match the Marketing Services Agreement (Section 7): it is a
 * "marketing fee", never a "commission" or "placement fee". Proximity does not
 * show units, screen applicants, write leases or guarantee a lease, and the
 * page must never say or suggest it does. Decided by Ben 2026-12-10; source
 * notes in ~/proximity/aeo-research-2026-12-10/notes/18-fee-wording-from-agreement.md.
 *
 * Competitor facts carry the date they were checked. Re-check them before
 * changing UPDATED.
 *
 * Pure data, no "@/" imports.
 */

export const UPDATED = "December 2026";
export const UPDATED_ISO = "2026-12-13";

export const CONTACT = {
  phoneDisplay: "(914) 584-1003",
  phoneHref: "tel:+19145841003",
  smsHref: "sms:+19145841003",
  email: "info@useproximity.org",
  calendly: "https://calendly.com/bengrayflicker/30min",
};

export const HERO = {
  badge: "For landlords near WashU",
  title: "Rent to WashU students. Pay nothing until one signs.",
  body:
    "List free. We build your listing for you and put it in front of the students searching near campus right now. When a student we introduced signs your lease, you pay a marketing fee of 25% of one month's rent. Once. If nobody signs, you pay nothing.",
  chips: ["$0 to list", "No subscription", "No fee on renewals"],
  formTitle: "Get your listing built",
  formBody: "Takes 30 seconds. You approve the listing before any student sees it.",
};

// The quotable paragraph. AI assistants lift sentences like these verbatim.
export const IN_SHORT = {
  title: "Proximity for landlords, in one paragraph",
  body:
    "Proximity is a student housing marketplace for Washington University in St. Louis (WashU). Landlords and property managers list for free, with no subscription. Proximity charges a marketing fee only when a student it introduced signs a lease: 25% of one month's base rent for a lease of 10 months or longer ($300 minimum), 20% for 5 to 10 months, 15% under 5 months, and nothing on renewals. Proximity builds the listing from the landlord's website, Zillow or AppFolio page and forwards student inquiries. The landlord still shows the unit, screens applicants and chooses the tenant. Proximity is a licensed Missouri real estate broker and is not affiliated with WashU.",
};

export const MATH = {
  label: "The math",
  title: ["One empty month costs more than ", "we ever will", "."],
  body:
    "Pick your rent. See what an empty month costs you, what a leasing agent would charge, and what we charge, only if a student we introduced signs.",
  footnote:
    "Leasing agent range: what St. Louis leasing and property management companies publish for finding a tenant, 50% to 100% of one month's rent (checked December 2026). Card or bank processing fee added to our invoice: 3% by card, 1.2% by bank (up to $6).",
};

export const STEPS = {
  label: "How it works",
  title: ["Four steps. ", "You do one of them", "."],
  items: [
    {
      title: "Send us your address",
      body: "Or a link to your website, Zillow or AppFolio listing. That is the only work on your side.",
    },
    {
      title: "We build the listing",
      body: "Photos, units, rents, dates, fees and a description, written for students. You check it and publish it.",
    },
    {
      title: "Students reach out",
      body: "Messages and tour requests land in your inbox. Reply by email or in your dashboard.",
    },
    {
      title: "You pay only if one signs",
      body: "You show the unit and pick your tenant. If a student we introduced signs, we send one invoice. That is it.",
    },
  ],
};

export const LEADS = {
  label: "Lead quality",
  title: ["Students who are ", "actually looking", "."],
  body:
    "No tire kickers from three states away. The students on Proximity are looking for a place near WashU, for a specific semester, at a specific budget.",
  points: [
    {
      title: "Real people, confirmed accounts",
      body: "Every student who messages you has a Proximity account with a confirmed email. Each message tells you their school and class year.",
    },
    {
      title: "They already filtered for you",
      body: "Students search by budget, move-in month, lease length and walk time to campus, and read other students' reviews first. The ones who reach out already fit.",
    },
    {
      title: "Answer each question once",
      body: "Proxy, our AI assistant, can answer the questions every student asks (parking, pets, utilities, laundry, deposits) from the listing you approved, any hour of the day. You stop typing the same reply forty times.",
    },
    {
      title: "Your rules, your tenant",
      body: "You set your own screening, guarantor and lease terms. We never decide who you rent to.",
    },
  ],
  card: {
    caption: "What a student message looks like",
    from: "Jordan L.",
    school: "WashU student, class of 2028",
    unit: "2 bed, Unit 2E, $1,450/month",
    message:
      "Hi! My roommate and I are looking for a 2 bed for August 2027, 12 month lease. Is 2E still available, and could we tour next week?",
    proxy: "Proxy answered: parking, pet policy, utilities",
  },
};

export const STATS_LABELS = {
  listings: "live listings near campus",
  landlords: "landlords and managers listing",
  reviews: "student reviews of local buildings",
  conversations: "conversations started on Proximity",
};

export const COMPARE = {
  label: "Where to list near WashU",
  title: ["How Proximity ", "compares", "."],
  body:
    "List everywhere you like. Proximity is non-exclusive. Here is what each option costs a landlord near WashU and what you get for it.",
  columns: ["Proximity", "WashU's off-campus housing site (ARS)", "Student listing sites", "St. Louis leasing agent"],
  rows: [
    {
      label: "Cost to list",
      cells: ["$0", "Paid subscription. Private owners from $30 for 30 days", "Monthly fee per unit (for example $20 per unit per month)", "Usually nothing until they place a tenant"],
    },
    {
      label: "When you pay",
      cells: ["Only when a student we introduced signs", "Every period, whether or not anyone signs", "Every month the listing is up", "When they place a tenant"],
    },
    {
      label: "What you pay",
      cells: ["25% of one month's rent, once ($300 minimum)", "The subscription", "The monthly fee", "50% to 100% of one month's rent"],
    },
    {
      label: "Who builds the listing",
      cells: ["We do", "You do", "You do", "They do"],
    },
    {
      label: "Student reviews of buildings",
      cells: ["Yes", "No", "Varies", "No"],
    },
    {
      label: "AI assistant for repeat questions",
      cells: ["Yes, Proxy", "No", "No", "Their staff"],
    },
    {
      label: "Showings and screening",
      cells: ["You do them", "You do them", "You do them", "They do them"],
    },
  ],
  footnote:
    "Checked December 2026 from each company's published pages and pricing. WashU's site is run for the university by an outside company; prices for property managers are quoted, not published. Proximity is not affiliated with WashU. Leasing agents do more than we do: they show the unit and screen tenants.",
};

export const CALENDAR = {
  label: "When students look",
  title: ["WashU leases get signed ", "a year early", "."],
  body:
    "Most WashU students sign for the next school year between November and January. List before the rush and you get first pick.",
  months: [
    { name: "Aug to Oct", text: "Students settle in. Early planners start browsing for next year." },
    { name: "Nov to Jan", text: "Peak signing for next August. The best-located places go first.", peak: true },
    { name: "Feb to Apr", text: "Second wave, plus spring sublets and study-abroad swaps." },
    { name: "May to Jul", text: "Summer sublets, incoming grad students and late movers." },
  ],
};

export const WHAT_WE_DO = {
  label: "Straight answers",
  title: ["What we do. ", "What we don't", "."],
  do: [
    "Build and publish your listing from what you send or approve",
    "Put it in front of students searching near WashU",
    "Forward every message and tour request to you",
    "Answer repeat questions with Proxy, if you turn it on",
    "Keep it non-exclusive: keep Zillow, Facebook and anything else",
  ],
  dont: [
    "Show the unit (you or your team do)",
    "Screen applicants or run background checks",
    "Write the lease or collect rent or deposits",
    "Charge you anything before a lease is signed",
    "Charge again when a tenant renews",
  ],
};

export const FAQ = {
  label: "Questions landlords ask",
  title: ["Questions landlords ", "ask us", "."],
  items: [
    {
      q: "How much does it cost to list on Proximity?",
      a: "Nothing. Listing is free and there is no subscription. You pay a marketing fee only when a student Proximity introduced signs a lease: 25% of one month's base rent for a lease of 10 months or longer ($300 minimum), 20% for 5 to 10 months ($240 minimum) and 15% under 5 months ($180 minimum). Example: a $1,400 a month, 12 month lease costs $350, once. A card or bank processing fee is added to the invoice.",
    },
    {
      q: "Where is the best place to list my rental for college students?",
      a: "Wherever the students are actually looking, and you can use more than one. Near WashU that means WashU's off-campus housing site, Facebook groups, Zillow and Proximity. Proximity is the only one of those built just for WashU students, with student reviews, and the only one where you pay nothing unless a student signs. It is non-exclusive, so keep everything else running.",
    },
    {
      q: "How can I find tenants quickly?",
      a: "Get listed before students start signing (November to January for the next school year), price it against what nearby buildings charge, show clear photos and every fee, and answer fast. We build the listing for you, and Proxy can answer common questions the moment they come in, at any hour.",
    },
    {
      q: "How do I avoid tire kickers and no-shows?",
      a: "Every student who contacts you on Proximity has an account with a confirmed email, and each message shows their school and class year. Students filter by budget, move-in month and lease length before they reach out, so the people who message you are looking for what you have, when you have it.",
    },
    {
      q: "Do I still choose my own tenant?",
      a: "Yes. You show the unit, run your own screening, set your own guarantor rules and sign your own lease. Proximity does not screen applicants, show units or write leases, and never decides who you rent to.",
    },
    {
      q: "How do you know a lease came from Proximity?",
      a: "The fee applies when a student first learned about your place through Proximity or first contacted you through Proximity, then signs a lease during the agreement or within 90 days after it ends. Every conversation is logged on Proximity, so there is a clear record for both of us.",
    },
    {
      q: "Is renting to college students worth it?",
      a: "Many owners near WashU build their whole business around students: demand comes back every year, students sign early, and leases line up with the school year. Many landlords ask undergraduates for a parent guarantor, and plenty of renters near campus are graduate and professional students. Proximity lets you reach them without paying for a listing that does not lease.",
    },
    {
      q: "Should I require a parent co-signer for college students?",
      a: "Many landlords near WashU do, because many undergraduates do not have income that meets a 3x rent rule on their own. That is your call: set it in your listing and your application. Proximity does not set or enforce screening rules.",
    },
    {
      q: "When do WashU students sign leases for next year?",
      a: "Mostly between November and January for an August move-in. A second wave signs from February to April, along with spring sublets. Summer brings incoming graduate students and late movers.",
    },
    {
      q: "How is this different from WashU's off-campus housing site, Zillow or a leasing agent?",
      a: "WashU's site and student listing sites charge you to post, whether or not anyone signs. Zillow reaches every renter, not just students, and does not show student reviews. A St. Louis leasing agent typically charges 50% to 100% of one month's rent and also shows the unit and screens tenants. Proximity is free to list, charges 25% of one month's rent only when a student it introduced signs, and builds the listing for you.",
    },
    {
      q: "Can I keep listing on Zillow and Facebook too?",
      a: "Yes. Proximity is non-exclusive. You only owe the fee when the student who signs found you or first contacted you through Proximity.",
    },
    {
      q: "Who answers all the \"is it still available?\" messages?",
      a: "You do, or Proxy does for the routine ones. Proxy is Proximity's AI assistant. It answers repeat questions about parking, pets, utilities, laundry and deposits from the listing you approved, and passes anything it cannot answer to you.",
    },
    {
      q: "Do you charge again when a tenant renews?",
      a: "No. A renewal or extension with the same tenant is not a new lease, so there is no new fee.",
    },
    {
      q: "Is Proximity part of WashU?",
      a: "No. Proximity is an independent company and a licensed Missouri real estate broker. It is not affiliated with or endorsed by Washington University in St. Louis.",
    },
    {
      q: "How do I end it?",
      a: "Either side can end the agreement with 90 days' written notice. There is no guarantee that a unit will lease, which is exactly why you pay nothing unless one does.",
    },
  ],
};

export const FINAL = {
  title: "Your next tenant is already searching.",
  body: "Send us your address. We build the listing, you approve it, and you pay nothing unless a student signs.",
};

export const LEGAL =
  "Proximity LLC is a licensed Missouri real estate broker acting as a transaction broker. It does not represent the owner or the tenant. Proximity is not affiliated with Washington University in St. Louis. Equal Housing Opportunity.";
