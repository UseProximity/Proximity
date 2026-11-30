/*
 * All wording and settings for the Front Desk pages (/frontdesk). Change a name,
 * a price or a sentence here and every section picks it up.
 *
 * PLACEHOLDERS: every picture under /frontdesk/placeholder is borrowed reference
 * art, and much of this wording is molded from reference pages. Both must be
 * replaced with our own before the page is public. Until then the page stays
 * noindex (see app/frontdesk/layout.js).
 */

export const PRODUCT = "Proximity Front Desk";
export const PRODUCT_SHORT = "Front Desk";
export const ASSISTANT = "Proxy";
export const COMPANY = "Proximity";
export const SUPPORT_EMAIL = "info@useproximity.org";
export const BASE = "/frontdesk";
export const IMG = "/frontdesk/placeholder";

export const NAV_LINKS = [
  { href: `${BASE}#features`, label: "Features" },
  { href: `${BASE}#assistant`, label: `Meet ${ASSISTANT}` },
  { href: `${BASE}#pricing`, label: "Pricing" },
  { href: `${BASE}#faq`, label: "FAQ" },
  { href: `${BASE}#renters`, label: "For renters" },
];

export const HERO = {
  tags: ["Business number", "Call records", "AI assistant"],
  title: "A business line for your rentals that answers when you can't",
  body: `Every renter and tenant gets a fast, accurate answer, even at 2 AM. ${PRODUCT} gives each property its own number and brings calls, texts, email and listing inquiries into one place.`,
  cta: "Join the waitlist",
  image: { src: `${IMG}/phone-hero.avif`, width: 1764, height: 1680 },
};

export const WORKS_WITH = {
  label: "Everything in one place",
  lead: "Works with",
  items: [
    "Phone calls",
    "Call recordings and transcripts",
    "Texts",
    "Voicemail",
    "Email",
    "Zillow inquiries",
    "Apartments.com inquiries",
    "Craigslist replies",
    "Facebook Marketplace",
    "Proximity listings",
    "Your website form",
  ],
  note: "Listing sites reach your inbox through forwarded inquiry emails. Facebook Marketplace works by putting your Front Desk number on the listing.",
};

export const CORE = {
  label: `${PRODUCT_SHORT} features`,
  title: ["Core features every ", "landlord needs"],
  cta: "Join the waitlist",
  tabs: [
    {
      tab: "Business line",
      title: "One number per property, not your personal cell",
      bullets: [
        "Put a Proximity number on every listing and lease",
        "Calls ring your cell, and your own number stays private",
        "Keep the number when a team member changes",
      ],
      image: { src: `${IMG}/phone-4.avif`, width: 1160, height: 800 },
    },
    {
      tab: "Call records",
      title: "A record of what was said, every time",
      bullets: [
        "Every call is recorded and transcribed",
        "A short summary lands on the contact by caller ID",
        "Search a conversation instead of trying to remember it",
      ],
      image: { src: `${IMG}/phone-3.avif`, width: 1160, height: 800 },
    },
    {
      tab: "The assistant",
      title: `${ASSISTANT} answers when you can't`,
      bullets: [
        "Answers questions about the rental on calls and texts",
        "Prescreens, books tours and takes maintenance requests",
        "Sends anything it can't answer straight to you",
      ],
      image: { src: `${IMG}/assistant-1.avif`, width: 1160, height: 800 },
    },
    {
      tab: "Your rules",
      title: "You decide what rings through",
      bullets: [
        "Choose what always rings you and what gets texted to you",
        "Set quiet hours and the topics the assistant never answers",
        `Pick what ${ASSISTANT} can handle alone`,
      ],
      image: { src: `${IMG}/leasing-2.avif`, width: 1160, height: 800 },
    },
    {
      tab: "Unified inbox",
      title: "One thread per person, across every channel",
      bullets: [
        "Calls, transcripts, texts and email in one view",
        "Listing site inquiries arrive in the same thread",
        "Your team replies from their own logins",
      ],
      image: { src: `${IMG}/phone-1.avif`, width: 1160, height: 800 },
    },
    {
      tab: "Tours that show up",
      title: "Fewer no-shows, without the back and forth",
      bullets: [
        "Renters pick from the times you offer",
        "Confirmations and reminders go out when the renter asks for them",
        "See which listing site each inquiry came from",
      ],
      image: { src: `${IMG}/leasing-3.avif`, width: 1160, height: 800 },
    },
  ],
};

export const MODES = {
  title: "Choose how much the assistant does",
  body: `Not ready to hand over every reply? Start with drafts. ${ASSISTANT} uses the listing, your property knowledge, the conversation so far and your rules, in whichever mode fits you.`,
  cards: [
    {
      name: "Autopilot",
      title: "Answers on its own, inside your rules",
      body: `${ASSISTANT} replies to routine questions the moment they arrive and hands off anything outside the rules you set.`,
      image: { src: `${IMG}/timeline-1.webp`, width: 750, height: 400 },
      tone: "bg-[#0D3349]",
    },
    {
      name: "Suggest",
      title: "Drafts ready for you to approve",
      body: "Every new inquiry arrives with a reply already written. Read it, edit it if you like, and send.",
      image: { src: `${IMG}/timeline-2.webp`, width: 750, height: 400 },
      tone: "bg-[#EF4444]",
    },
    {
      name: "Improve",
      title: "Your reply, made clearer",
      body: "Type a quick answer and let the assistant tidy the grammar and tone before it goes out.",
      image: { src: `${IMG}/timeline-3.webp`, width: 750, height: 400 },
      tone: "bg-[#F3D9D9]",
    },
  ],
  extras: [
    { title: "Inquiry drafts, ready to go", body: "Saves you from starting from scratch on every new renter." },
    { title: "Voice to text", body: "Speak your reply and get it formatted for you.", soon: true },
  ],
};

export const KNOWLEDGE = {
  title: `What does ${ASSISTANT} do with your property info?`,
  items: [
    {
      title: "Answers from your own info",
      body: "Listing facts, house rules, move-in steps, parking, pets, FAQs and files. You add them once and every reply draws on them.",
    },
    {
      title: "Shows what it used",
      body: "Each reply is marked with its sources, such as \"Used: pet policy, parking\", so you can see why it said what it said.",
    },
    {
      title: "Asks you when it doesn't know",
      body: "If the answer isn't in your property knowledge, the question comes to you. Your answer is saved for next time.",
    },
    {
      title: "Knows when to hand off",
      body: "Complaints, emergencies and unusual requests go to you with the full conversation attached.",
    },
    {
      title: "Stays inside your rules",
      body: "Topics you mark as off limits are never answered by the assistant. They are routed to you instead.",
    },
  ],
};

export const LEASING = {
  title: `Qualified renters. Tours booked. All inside ${COMPANY}.`,
  body: "Most inquiries arrive outside working hours, and most never get a second message. Front Desk answers each one straight away and gets the renters who fit into a time slot.",
  cards: [
    {
      title: "Never miss a potential tenant",
      body: "Every inquiry gets a reply the moment it arrives, whatever time it lands. The first response is often the one that wins the tour.",
      image: { src: `${IMG}/leasing-1.avif`, width: 1160, height: 800 },
      tone: "bg-[#EEF3F5]",
    },
    {
      title: "Spend time on renters who fit",
      body: "The assistant asks the prescreening questions you choose and holds borderline cases for you. You make every rental decision.",
      image: { src: `${IMG}/leasing-2.avif`, width: 1160, height: 800 },
      tone: "bg-[#FDECEC]",
    },
    {
      title: "Fill your tour calendar",
      body: "It offers the open times you set and books the tour. No back and forth, no double bookings.",
      image: { src: `${IMG}/leasing-3.avif`, width: 1160, height: 800 },
      tone: "bg-[#FDECEC]",
    },
    {
      title: "Pick up on the same record",
      body: "Everything the renter shared sits on their thread, next to the unit they asked about. You pick up a conversation that has already started.",
      image: { src: `${IMG}/leasing-4.avif`, width: 1160, height: 800 },
      tone: "bg-[#EEF3F5]",
    },
  ],
};

export const ASSISTANT_SECTION = {
  label: `Meet ${ASSISTANT}`,
  title: "Meet the team that never clocks out",
  body: `${ASSISTANT} is the assistant inside ${PRODUCT}. It answers tenants and renters on calls and texts, within the rules you set.`,
  image: { src: `${IMG}/assistant-hero.avif`, width: 1974, height: 1107 },
  cards: [
    {
      title: "Every tenant question, answered",
      body: "The assistant picks up every call and text, around the clock. It answers what your property knowledge already covers and hands you anything unusual with the full context attached.",
      image: { src: `${IMG}/assistant-1.avif`, width: 1160, height: 800 },
    },
    {
      title: "Maintenance requests, written down",
      body: "A tenant describes the problem and sends photos. The request is logged against the unit and you are told right away. Real emergencies ring through.",
      image: { src: `${IMG}/assistant-2.avif`, width: 1160, height: 800 },
    },
  ],
  control: {
    label: "Anything the assistant does, you control",
    title: `Why ${ASSISTANT}?`,
    points: [
      "Every action is logged with what happened and why",
      "You decide when the assistant can act on its own",
      "It works from the same property info you already keep",
    ],
    image: { src: `${IMG}/assistant-control.avif`, width: 1740, height: 1200 },
  },
};

export const PHONE = {
  title: "A business line that knows who's calling",
  body: "Calls and texts sit next to the property and the person they are about. Every conversation is connected to its record, and answered even when you can't pick up.",
  cards: [
    {
      title: "Know who's calling before you answer",
      body: "Front Desk matches the caller to the contact and the property, with their past calls and texts already on screen.",
      image: { src: `${IMG}/phone-1.avif`, width: 1160, height: 800 },
    },
    {
      title: "Calls and texts on one record",
      body: "Every conversation lands on one thread per person, so nothing lives only on someone's personal phone.",
      image: { src: `${IMG}/phone-3.avif`, width: 1160, height: 800 },
    },
    {
      title: "Your number, not your cell",
      body: "Give out one business line per property. The history stays with the property when people change.",
      image: { src: `${IMG}/phone-4.avif`, width: 1160, height: 800 },
    },
  ],
};

export const SIGNS = {
  label: `Why do you need ${PRODUCT_SHORT}?`,
  title: `Signs ${PRODUCT_SHORT} is right for you`,
  cta: "Join the waitlist",
  cards: [
    {
      sign: "Tenants call you at 2 AM",
      title: "Let the assistant take the night shift",
      body: "After hours, Proxy answers, logs the request and only rings you for a real emergency.",
      hover: `${IMG}/signs-hover-1.webp`,
      look: "teal",
    },
    {
      sign: "You have no record of what was said",
      title: "Every call recorded and summarized",
      body: "Transcripts and summaries are saved to the contact, so you can check instead of guess.",
      hover: `${IMG}/signs-hover-2.webp`,
      look: "photo",
      photo: `${IMG}/signs-photo-1.png`,
    },
    {
      sign: "You miss calls from renters",
      title: "Every inquiry gets an answer",
      body: "Missed calls and new texts are answered right away, and the renter is offered a tour time.",
      hover: `${IMG}/signs-hover-3.webp`,
      look: "red",
    },
    {
      sign: "People book tours and don't show",
      title: "Tours that show up",
      body: "Prescreening questions and confirmations cut down on wasted trips to the property.",
      hover: `${IMG}/signs-hover-4.webp`,
      look: "photo",
      photo: `${IMG}/signs-photo-2.png`,
    },
    {
      sign: "Your messages are spread across apps",
      title: "One inbox for all of it",
      body: "Calls, texts, email and listing site inquiries land in one thread per person.",
      hover: `${IMG}/signs-hover-5.webp`,
      look: "blush",
    },
    {
      sign: "Your personal cell is on every listing",
      title: "A number that belongs to the property",
      body: "Renters call and text a Proximity number. Your own number stays private.",
      hover: `${IMG}/signs-hover-6.webp`,
      look: "photo",
      photo: `${IMG}/signs-photo-3.png`,
    },
  ],
};

export const WHY = {
  title: ["Why ", "choose", ` ${COMPANY}`],
  rows: [
    {
      title: "Built for small landlords",
      body: "Made for owners with a handful of units up to a few hundred doors, not for enterprise leasing offices.",
      stat: "3 to 300",
      statLabel: "doors is who we build for",
      chips: ["Owner operators", "Small managers", "Student housing"],
    },
    {
      title: "Priced for small portfolios",
      body: "Simple monthly plans that start at $19, shown openly. No setup fee and no long contract.",
      stat: "$19",
      statLabel: "a month to start",
      chips: ["No setup fee", "Cancel any time"],
    },
    {
      title: "Works alongside the tools you use",
      body: "Keep your rent collection and accounting where they are. Front Desk handles the conversations.",
      stat: "1 inbox",
      statLabel: "for calls, texts, email and listing inquiries",
      chips: ["Zillow", "Apartments.com", "Craigslist", "Email"],
    },
    {
      title: "A licensed brokerage behind it",
      body: "Proximity LLC is a licensed Missouri real estate brokerage, so the product is built by people who work in rentals.",
      stat: "Licensed",
      statLabel: "Missouri real estate brokerage",
      chips: ["Equal Housing Opportunity"],
    },
    {
      title: "Free near our campuses",
      body: "Student housing landlords near a Proximity campus get the Campus plan at no cost.",
      stat: "$0",
      statLabel: "on the Campus plan",
      chips: ["WashU area", "More campuses to come"],
    },
  ],
};

export const PRICING = {
  title: "Pricing",
  body: "Plans for small landlords. Pay only for what you need.",
  note: "Founding prices for waitlist members. More than 25 units? Tell us on the waitlist form and we will send a per-door quote.",
  plans: [
    {
      name: "Campus",
      who: "For student housing landlords near a Proximity campus",
      price: "Free",
      per: "",
      cta: "Join the waitlist",
      bar: "bg-[#BFD3DC]",
      features: [
        "A business number for your listings",
        "Call recording, transcripts and summaries",
        "Unified inbox",
        "30 minutes of AI voice each month",
        "AI replies to texts and email",
      ],
    },
    {
      name: "Basic",
      who: "For landlords with up to 10 units",
      price: "$19",
      per: "/month",
      cta: "Join the waitlist",
      bar: "bg-[#EF4444]",
      featured: true,
      features: [
        "Everything in Campus",
        "Your own property numbers",
        "30 minutes of AI voice each month",
        "Owner rules and quiet hours",
        "Tour booking and a weekly summary",
      ],
    },
    {
      name: "Pro",
      who: "For landlords with up to 25 units",
      price: "$49",
      per: "/month",
      cta: "Join the waitlist",
      bar: "bg-[#0D3349]",
      features: [
        "Everything in Basic",
        "100 minutes of AI voice each month",
        "Team logins",
        "Photos and documents in conversations",
        "Webhooks and Zapier",
      ],
    },
  ],
};

export const FAQ = {
  label: "Frequently asked questions",
  title: ["Here's what landlords ", "wanted to know", " before signing up"],
  items: [
    {
      q: `What is ${PRODUCT}?`,
      a: `${PRODUCT} is a business phone line and inbox for rental properties. Each property gets its own Proximity number. Calls ring your cell, every call and text is logged, and an automated assistant called ${ASSISTANT} answers when you can't.`,
    },
    {
      q: "Do I still give tenants my personal number?",
      a: "No. Renters and tenants call and text the property's Proximity number. Texts are relayed through Proximity, so neither side sees the other's personal number.",
    },
    {
      q: "What happens to calls after hours?",
      a: "You set quiet hours. During them, the assistant answers, takes the request and logs it. Real emergencies can still ring through to you, based on your rules.",
    },
    {
      q: "Can I choose what the assistant answers and what comes to me?",
      a: "Yes. Owner rules let you pick what always rings you, what gets texted to you, what the assistant handles alone and which topics it never answers.",
    },
    {
      q: "Can I have it draft replies instead of sending them?",
      a: "Yes. In Suggest mode the assistant writes a draft and you approve it. In Improve mode you write the reply and it tidies the wording. Autopilot sends on its own within your rules.",
    },
    {
      q: "Will renters know they're talking to an assistant?",
      a: "Yes. The assistant says it is automated, and it always answers truthfully if someone asks whether it is a person. Renters can reply HUMAN at any time to reach the owner.",
    },
    {
      q: "Are calls recorded?",
      a: "Yes. A notice plays at the start of each call. Calls are recorded and transcribed so there is an accurate record. Anyone who prefers not to be recorded can hang up and text the number instead.",
    },
    {
      q: "Does it work with Zillow, Apartments.com, Facebook Marketplace and Craigslist?",
      a: "Inquiries from Zillow, Apartments.com and Craigslist arrive through the inquiry emails those sites send, which you forward to Front Desk. For Facebook Marketplace, you put your Front Desk number on the listing so renters text it.",
    },
    {
      q: "Does it replace my rent tool?",
      a: "No. Front Desk handles conversations: calls, texts, email and listing inquiries. Keep collecting rent and doing your books in the tool you already use.",
    },
    {
      q: "What does it cost, and is there a minimum?",
      a: "Basic is $19 a month for up to 10 units and Pro is $49 a month for up to 25 units. Campus is free for student housing landlords near a Proximity campus. There is no setup fee.",
    },
    {
      q: "Can my team use it?",
      a: "Yes. Team members reply from their own logins and conversations update for everyone as they happen.",
    },
    {
      q: "Can I send photos and documents?",
      a: "Yes, by text and email. Some listing sites remove attachments from their inquiry emails, so photos work best once the conversation has moved to text.",
    },
    {
      q: "How is it different from property management software or an answering service?",
      a: "Property management software is built around rent and accounting, with messaging added on. An answering service takes a message and passes it along. Front Desk answers from your own property info, books the tour, and keeps the full record in one place.",
    },
    {
      q: "Is it free for student housing landlords near your campuses?",
      a: "Yes. The Campus plan is free for student housing landlords near a Proximity campus, starting with the WashU area in St. Louis.",
    },
  ],
};

export const RENTERS = {
  label: "For renters and tenants",
  title: "How calls and texts work",
  body: [
    `When you call or text a ${PRODUCT} number, you're communicating with Proximity LLC on behalf of the property owner. Proximity relays texts between you and the owner, so neither of you sees the other's personal phone number.`,
    "Some replies are automated. The automated assistant says so, does not make rental or screening decisions, and routes anything it can't answer to the owner. You can reply HUMAN at any time to reach the owner.",
    "Calls are recorded and transcribed, and a notice plays at the start of each call. If you'd rather not be recorded, hang up and text the number instead.",
    "Message frequency varies. Message and data rates may apply. Reply STOP to opt out at any time, or HELP for help. Consent to receive texts is not required to rent.",
  ],
  points: [
    { title: "Masked numbers", body: "Texts are relayed so personal numbers stay private." },
    { title: "Automated assistant", body: "Some replies come from Proximity's automated assistant." },
    { title: "Call recording", body: "Calls are recorded and transcribed, with a notice first." },
    { title: "STOP and HELP", body: "Reply STOP to opt out or HELP for help, at any time." },
  ],
  form: {
    title: "Current tenants: get texts about your rental",
    // Exact wording from the texting registration. Do not edit without updating the registration.
    consent:
      "I agree to receive text messages from Proximity about my rental, including messages relayed from my landlord and replies from Proximity's automated assistant. Msg frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help.",
    button: "Sign up",
  },
  // Shown next to any Front Desk number that appears on a Proximity page.
  numberNotice:
    "Texts are relayed by Proximity to protect your number and may be answered by Proximity's AI assistant. Msg frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help.",
};

export const WAITLIST = {
  title: "Be first in line",
  body: `${PRODUCT} is opening to a first group of landlords. Join the waitlist and we will be in touch when your spot is ready.`,
  button: "Join the waitlist",
  done: "You're on the list. We will email you when your spot is ready.",
};

export const FOOTER = {
  line: "Proximity LLC, a licensed Missouri real estate brokerage.",
  eho: "Equal Housing Opportunity",
};
