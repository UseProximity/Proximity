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






// Every question below was asked by landlords on Ben's calls (Granola, 31
// landlord calls, Sept to Dec 2026), ordered by how often: the fee versus free
// sites, cost, how we know a lease is ours, what we do, exclusivity, licence,
// term, payment. The last few are for search.
export const FAQ = {
  label: "FAQ",
  title: "Questions landlords ask.",
  items: [
    {
      q: "Why pay a fee when Zillow is free?",
      a: "Because you only pay when it works. Listing is free, there is no subscription, and if no student we introduced signs, you pay $0. When one does, the fee is a one-time 25% of one month's rent, far less than the full month many leasing agents charge to place a tenant. And the students who reach you through Proximity have already been matched on budget, dates and lease length.",
    },
    {
      q: "How much does it cost, and is it one-time?",
      a: "One-time, and only when a student Proximity introduced signs a lease: 25% of one month's base rent for a lease of 10 months or longer ($300 minimum), 20% for 5 to 9 months ($240 minimum) and 15% under 5 months ($180 minimum). It is based on base rent only, not the security deposit, utilities or other charges. There is nothing monthly, nothing upfront and no fee on renewals.",
    },
    {
      q: "What does that look like for a real lease?",
      a: "A 2 bed at $1,400 a month on a 12 month lease: 25% of $1,400 is $350, paid once, after the lease is signed. A 4 month summer sublet at $1,000 a month: 15% is $150, so the $180 minimum applies. A renewal with the same tenant is $0.",
    },
    {
      q: "How do you know a student signed through Proximity?",
      a: "Every message a student sends you through Proximity is logged with a date and time, so there is a clear record of who found you through us. After a tour we also check in with the student by text and ask whether they signed, and we confirm with you before anything is invoiced. If a student contacted you before they found you on Proximity, there is no fee. If you think a lease did not come from us, tell us and we will go through the record together.",
    },
    {
      q: "What does Proximity do, and what do I still do?",
      a: "We build your listing, put it in front of WashU and SLU students, match them to your place on budget, dates and lease length, answer the basic questions your listing already covers, and send you the students who want a tour. You show the unit, screen applicants your usual way, choose your tenant and sign your own lease. Proximity does not run credit checks, show units or write leases.",
    },
    {
      q: "Can I keep listing on Zillow or Apartments.com?",
      a: "Yes. Our agreement is non-exclusive, so keep every listing you already have. You only owe the fee when the student who signs found you or first contacted you through Proximity. A lease from Zillow, Apartments.com, a sign in the yard or a referral costs you nothing.",
    },
    {
      q: "Is Proximity a licensed brokerage?",
      a: "Yes. Proximity LLC is a licensed Missouri real estate brokerage. We act only as a transaction broker, so we do not represent you or the student, and the agreement you sign with us is a non-exclusive marketing agreement, not an exclusive listing agreement.",
    },
    {
      q: "How long is the agreement, and can I cancel?",
      a: "There is no long contract. Either side can end the agreement with 90 days' written notice, and you pay nothing unless a lease is signed.",
    },
    {
      q: "How do I pay?",
      a: "We send one invoice after a lease is signed. Pay by bank transfer, Zelle or check. Proximity never charges a card without your OK.",
    },
    {
      q: "How do students find my listing?",
      a: "More than 1,700 students search Proximity every month. They come from campus marketing, student creators and search. Most start with Find Your Place: they answer five questions (budget, move-in month, lease length, group size and distance to campus) and see the places that fit, yours included.",
    },
    {
      q: "Do you work with grad, med and PhD students?",
      a: "Yes. Proximity is for undergraduate, graduate, medical and PhD students at WashU and SLU, including WashU Medicine in the Central West End and SLU's medical campus on South Grand. Grad, med and PhD students often want 12 month leases and stay more than a year.",
    },
    {
      q: "Can students review my property?",
      a: "Only students who lived there. You get an email when a review is posted and can dispute anything factually wrong, or a reviewer who never lived there. Honest reviews, good or bad, stay up, and no landlord can pay to rank higher.",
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
