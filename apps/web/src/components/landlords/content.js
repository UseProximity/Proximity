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

export const UPDATED_ISO = "2026-12-18";

// No phone number on the page (Ben, 2026-12-17).
export const CONTACT = {
  email: "info@useproximity.org",
  calendly: "https://calendly.com/bengrayflicker/30min",
};

// Used for the page's structured data, where AI assistants read it.
export const SUMMARY =
  "Proximity is a student housing marketplace for Washington University in St. Louis (WashU) and Saint Louis University (SLU), including undergraduate, graduate, medical and PhD students. Landlords and property managers list for free, with no subscription. Proximity charges a marketing fee only when a student it introduced signs a lease: 25% of one month's base rent for a lease of 10 months or longer ($300 minimum), 20% for 5 to 9 months, 15% under 5 months, and nothing on renewals. Proximity builds the listing and forwards student inquiries; the landlord shows the unit, screens applicants and chooses the tenant.";






// Ordered by what landlords ask first on Ben's calls (Granola, Aug to Dec 2026):
// attribution, cost, what the fee is based on, lead quality, control, exit.
export const FAQ = {
  label: "FAQ",
  title: "Questions landlords ask.",
  items: [
    {
      q: "How do you know a lease came from Proximity?",
      a: "Every message a student sends you through Proximity is logged with a date and time, so there is a clear record for both of us. The fee applies only when a student first found your place or first contacted you through Proximity, then signs a lease during the agreement or within 90 days after it ends. If you think a lease did not come from us, tell us and we will go through the record together.",
    },
    {
      q: "How much does it cost to list on Proximity?",
      a: "Nothing. Listing is free and there is no subscription. You pay a one-time marketing fee only when a student Proximity introduced signs a lease: 25% of one month's base rent for a lease of 10 months or longer ($300 minimum), 20% for 5 to 9 months ($240 minimum) and 15% under 5 months ($180 minimum). If nobody signs, you pay $0.",
    },
    {
      q: "What does that look like for a real lease?",
      a: "A 2 bed at $1,400 a month on a 12 month lease: 25% of $1,400 is $350, paid once, after the lease is signed. A 4 month summer sublet at $1,000 a month: 15% is $150, so the $180 minimum applies. A renewal with the same tenant is $0.",
    },
    {
      q: "Is the fee based on the deposit or fees too?",
      a: "No. It is based on one month's base rent only, not the security deposit, utilities or other charges.",
    },
    {
      q: "How are students qualified before they reach me?",
      a: "Students tell us their budget, move-in month, lease length, group size and how far they will go to campus, and Proximity matches them to places that fit. Every student has an account with a confirmed email, and each message shows their school and class year. Proxy answers the basic questions your listing already covers, so what reaches you is a student who knows the rent, the dates and the walk, and wants to see the place. Proximity does not run credit checks: you screen applicants your usual way.",
    },
    {
      q: "Do you work with grad, med and PhD students?",
      a: "Yes. Proximity is for undergraduate, graduate, medical and PhD students at WashU and SLU, including WashU Medicine in the Central West End and SLU's medical campus on South Grand. Grad, med and PhD students often want 12 month leases and stay more than a year.",
    },
    {
      q: "Do I still choose my own tenant?",
      a: "Yes. You show the unit, run your own screening, set your own guarantor rules and sign your own lease. Proximity does not screen applicants, show units or write leases, and never decides who you rent to.",
    },
    {
      q: "Can I cancel?",
      a: "Yes. Either side can end the agreement with 90 days' written notice. There is no long contract, and you pay nothing unless a lease is signed.",
    },
    {
      q: "Can I keep listing on Zillow and Facebook too?",
      a: "Yes. Proximity is non-exclusive. You only owe the fee when the student who signs found you or first contacted you through Proximity.",
    },
    {
      q: "Do I have to keep another listing up to date?",
      a: "No. Paste a link to any listing you already have, on Zillow, Apartments.com, Furnished Finder or your own website, and we build the Proximity listing from it. Nothing goes live until you approve it.",
    },
    {
      q: "When do students sign leases for next year?",
      a: "At WashU, undergraduates mostly sign between November and January for an August move-in. A second wave signs from February to April, along with spring sublets. Summer brings incoming graduate students and late movers.",
    },
    {
      q: "Where is the best place to list my rental for college students?",
      a: "Use more than one. Near WashU and SLU that means each school's off-campus housing site, Facebook groups, Zillow and Proximity. Proximity is built just for college students in St. Louis, matches them to places that fit, and charges nothing unless a student signs.",
    },
  ],
};

export const LEGAL =
  "Proximity LLC is a licensed Missouri real estate broker acting as a transaction broker. It does not represent the owner or the tenant. Proximity is not affiliated with Washington University in St. Louis or Saint Louis University. Equal Housing Opportunity.";
