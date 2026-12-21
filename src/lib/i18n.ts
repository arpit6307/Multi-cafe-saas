import type { LanguageMode } from "./types";

export interface GuestCopy {
  searchPlaceholder: string;
  vegOnly: string;
  allItems: string;
  happyHourBadge: string;
  soldOut: string;
  allergens: string;
  milk: string;
  size: string;
  sugar: string;
  addons: string;
  specialNote: string;
  specialNotePlaceholder: string;
  dealBanner: string;
  addToOrder: string;
  viewCart: string;
  placeOrder: string;
  orderBrewingTitle: string;
  orderReadyTitle: string;
  orderServedTitle: string;
  minLeft: string;
  placed: string;
  confirmed: string;
  preparing: string;
  ready: string;
  freeWifi: string;
  password: string;
  followInstagram: string;
  whileYouWait: string;
  coffeeQuiz: string;
  topScorerTreat: string;
  needSomething: string;
  callWaiter: string;
  waiterEta: string;
  waiterCalled: string;
  yourBill: string;
  subtotal: string;
  discount: string;
  gst: string;
  tipLabel: string;
  total: string;
  split: string;
  ways: string;
  payNow: string;
  payTitle: string;
  scanAnyUpi: string;
  payWithUpiApp: string;
  payCashCounter: string;
  waitingTitle: string;
  waitingSubtitle: string;
  utrPlaceholder: string;
  submitUtr: string;
  receiptSent: string;
  howWasVisit: string;
  tellUsLoved: string;
  submitReview: string;
  loyaltyEarned: string;
  repeatLastOrder: string;
  tabs: {
    menu: string;
    track: string;
    quiz: string;
    waiter: string;
    bill: string;
    review: string;
  };
}

const COPY: Record<LanguageMode, GuestCopy> = {
  hinglish: {
    searchPlaceholder: "Search drinks, bites...",
    vegOnly: "Veg only",
    allItems: "All",
    happyHourBadge: "Happy Hour Live",
    soldOut: "Out of stock",
    allergens: "ALLERGENS",
    milk: "MILK",
    size: "SIZE",
    sugar: "SUGAR",
    addons: "ADD-ONS",
    specialNote: "SPECIAL NOTE",
    specialNotePlaceholder: "Jaise: less ice, extra hot, no foam...",
    dealBanner: "DEAL",
    addToOrder: "Add to order",
    viewCart: "Cart dekhein",
    placeOrder: "Order bhejein",
    orderBrewingTitle: "Aapka order ban raha hai",
    orderReadyTitle: "Aapka order ready hai!",
    orderServedTitle: "Order serve ho gaya — enjoy!",
    minLeft: "MIN LEFT",
    placed: "Placed",
    confirmed: "Confirmed",
    preparing: "Preparing",
    ready: "Ready",
    freeWifi: "FREE WI-FI",
    password: "PASSWORD",
    followInstagram: "Instagram par follow karein",
    whileYouWait: "WHILE YOU WAIT",
    coffeeQuiz: "Coffee Quiz",
    topScorerTreat: "Top scorer ko free cookie ya loyalty points!",
    needSomething: "Kuch aur chahiye?",
    callWaiter: "Call waiter",
    waiterEta: "Waiter usually ~2 min mein aata hai",
    waiterCalled: "Waiter ko alert bhej diya gaya hai!",
    yourBill: "Your bill",
    subtotal: "Subtotal",
    discount: "Happy Hour Savings",
    gst: "GST (5%)",
    tipLabel: "Tip",
    total: "Total",
    split: "SPLIT",
    ways: "ways",
    payNow: "Pay via Paytm UPI",
    payTitle: "Pay",
    scanAnyUpi: "Kisi bhi UPI app se scan karein",
    payWithUpiApp: "Pay with UPI app",
    payCashCounter: "Ya Cash se pay karein",
    waitingTitle: "Confirmation ka wait ho raha hai",
    waitingSubtitle: "Staff aapki payment Paytm Business par check kar raha hai (~1 min)",
    utrPlaceholder: "UTR ke aakhri 6 digits (optional)",
    submitUtr: "UTR save karein",
    receiptSent: "Receipt aapke email / WhatsApp par bhej di gayi",
    howWasVisit: "Aaj ka experience kaisa raha?",
    tellUsLoved: "Kya pasand aaya? Bataiye...",
    submitReview: "Submit",
    loyaltyEarned: "+10 loyalty points mile!",
    repeatLastOrder: "Pichla order repeat karein",
    tabs: {
      menu: "Menu",
      track: "Track",
      quiz: "Quiz",
      waiter: "Waiter",
      bill: "Bill",
      review: "Review",
    },
  },
  en: {
    searchPlaceholder: "Search drinks, bites...",
    vegOnly: "Veg only",
    allItems: "All",
    happyHourBadge: "Happy Hour Active",
    soldOut: "Sold out",
    allergens: "ALLERGENS",
    milk: "MILK",
    size: "SIZE",
    sugar: "SUGAR",
    addons: "ADD-ONS",
    specialNote: "SPECIAL NOTE",
    specialNotePlaceholder: "e.g. less ice, extra hot, no foam...",
    dealBanner: "DEAL",
    addToOrder: "Add to order",
    viewCart: "View Cart",
    placeOrder: "Place Order",
    orderBrewingTitle: "Your order is brewing",
    orderReadyTitle: "Your order is ready!",
    orderServedTitle: "Order served — enjoy!",
    minLeft: "MIN LEFT",
    placed: "Placed",
    confirmed: "Confirmed",
    preparing: "Preparing",
    ready: "Ready",
    freeWifi: "FREE WI-FI",
    password: "PASSWORD",
    followInstagram: "Follow us on Instagram",
    whileYouWait: "WHILE YOU WAIT",
    coffeeQuiz: "Coffee Quiz",
    topScorerTreat: "Top scorer gets a treat or bonus points!",
    needSomething: "Need something?",
    callWaiter: "Call waiter",
    waiterEta: "Waiter usually arrives in ~2 min",
    waiterCalled: "Staff alerted — someone is on the way!",
    yourBill: "Your bill",
    subtotal: "Subtotal",
    discount: "Happy Hour Savings",
    gst: "GST (5%)",
    tipLabel: "Tip",
    total: "Total",
    split: "SPLIT",
    ways: "ways",
    payNow: "Pay via Paytm UPI",
    payTitle: "Pay",
    scanAnyUpi: "Scan with any UPI app",
    payWithUpiApp: "Pay with UPI app",
    payCashCounter: "Or pay with Cash at table",
    waitingTitle: "Waiting for confirmation",
    waitingSubtitle: "Staff is verifying your payment on Paytm Business (~1 min)",
    utrPlaceholder: "UTR last 6 digits (optional)",
    submitUtr: "Save UTR",
    receiptSent: "Receipt sent to your email & WhatsApp",
    howWasVisit: "How was your visit?",
    tellUsLoved: "Tell us what you loved...",
    submitReview: "Submit",
    loyaltyEarned: "+10 loyalty points earned",
    repeatLastOrder: "Repeat last order",
    tabs: {
      menu: "Menu",
      track: "Track",
      quiz: "Quiz",
      waiter: "Waiter",
      bill: "Bill",
      review: "Review",
    },
  },
  hi: {
    searchPlaceholder: "कॉफ़ी, स्नैक्स खोजें...",
    vegOnly: "केवल शाकाहारी",
    allItems: "सभी",
    happyHourBadge: "हैप्पी आवर ऑफर",
    soldOut: "उपलब्ध नहीं",
    allergens: "एलर्जी जानकारी",
    milk: "दूध विकल्प",
    size: "साइज़",
    sugar: "शुगर",
    addons: "अतिरिक्त",
    specialNote: "विशेष निर्देश",
    specialNotePlaceholder: "जैसे: कम बर्फ, ज़्यादा गर्म...",
    dealBanner: "कॉम्बो डील",
    addToOrder: "ऑर्डर में जोड़ें",
    viewCart: "कार्ट देखें",
    placeOrder: "ऑर्डर भेजें",
    orderBrewingTitle: "आपका ऑर्डर बन रहा है",
    orderReadyTitle: "आपका ऑर्डर तैयार है!",
    orderServedTitle: "ऑर्डर सर्व हो गया — आनंद लें!",
    minLeft: "मिनट बाकी",
    placed: "भेजा गया",
    confirmed: "स्वीकृत",
    preparing: "बन रहा है",
    ready: "तैयार",
    freeWifi: "मुफ़्त वाई-फ़ाई",
    password: "पासवर्ड",
    followInstagram: "Instagram पर फॉलो करें",
    whileYouWait: "इंतज़ार के दौरान",
    coffeeQuiz: "कॉफ़ी क्विज़",
    topScorerTreat: "टॉप स्कोरर को फ्री कुकी या पॉइंट्स!",
    needSomething: "कुछ और चाहिए?",
    callWaiter: "वेटर बुलाएं",
    waiterEta: "वेटर ~2 मिनट में आ जाएंगे",
    waiterCalled: "वेटर को सूचना भेज दी गई है!",
    yourBill: "आपका बिल",
    subtotal: "उप-योग",
    discount: "हैप्पी आवर छूट",
    gst: "जीएसटी (5%)",
    tipLabel: "टिप",
    total: "कुल राशि",
    split: "बिल बाँटें",
    ways: "हिस्से",
    payNow: "Paytm UPI से भुगतान करें",
    payTitle: "भुगतान",
    scanAnyUpi: "किसी भी UPI ऐप से स्कैन करें",
    payWithUpiApp: "UPI ऐप से भुगतान करें",
    payCashCounter: "या नकद (Cash) से भुगतान करें",
    waitingTitle: "पुष्टि की प्रतीक्षा है",
    waitingSubtitle: "स्टाफ Paytm Business पर भुगतान की जांच कर रहा है (~1 मिनट)",
    utrPlaceholder: "UTR के आखिरी 6 अंक (वैकल्पिक)",
    submitUtr: "UTR सेव करें",
    receiptSent: "रसीद आपके ईमेल / WhatsApp पर भेजी गई",
    howWasVisit: "आज का अनुभव कैसा रहा?",
    tellUsLoved: "आपको क्या पसंद आया? बताएं...",
    submitReview: "सबमिट करें",
    loyaltyEarned: "+10 लॉयल्टी पॉइंट्स मिले!",
    repeatLastOrder: "पिछला ऑर्डर दोहराएं",
    tabs: {
      menu: "मेनू",
      track: "स्टेटस",
      quiz: "क्विज़",
      waiter: "वेटर",
      bill: "बिल",
      review: "रिव्यू",
    },
  },
};

export function getGuestCopy(lang: LanguageMode): GuestCopy {
  return COPY[lang] || COPY.hinglish;
}
