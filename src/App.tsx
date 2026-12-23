"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BookOpen,
  ChevronDown,
  CircleHelp,
  Clock3,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Languages,
  LayoutDashboard,
  Menu,
  MessageCircle,
  MessageSquareText,
  Plus,
  Printer,
  Search,
  Settings2,
  ShoppingBag,
  Ticket,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  allocatePaymentOldestFirst,
  allocateStockOldestFirst,
  customerBalanceCents,
  dailyCashExpectedCents,
  duplicateWinningTicket,
  formatLkr,
  inventorySummary,
  lastDayStatus,
  localDateKey,
  parseLkrToCents,
  saleOutstandingCents,
  supplierBalanceCents,
  type BankDeposit,
  type CashExpense,
  type CustomerAccount,
  type CustomerPayment,
  type DayClose,
  type DayStatusEvent,
  type OpeningBalance,
  type Purchase,
  type Sale,
  type SupplierOpeningBalance,
  type SupplierPayment,
  type TicketReturn,
  type LotteryCode,
  type WinningTicket,
} from "@/lib/ledger";
import {
  buildReportSummary,
  reportCsv,
  reportDateRange,
  type ReportPeriod,
} from "@/lib/reports";

type Language = "en" | "si" | "ta" | "both";
type View = "today" | "sales" | "customers" | "purchases" | "winning" | "suppliers" | "cash" | "reports" | "settings";
type Modal = "sale" | "purchase" | "return" | "payment" | "customer" | "winning" | "handover" | "supplierOpening" | "supplierPayment" | "deposit" | "expense" | null;

interface Settings {
  prices: Record<LotteryCode, number>;
  suppliers: string[];
  bankAccounts: string[];
  maxPrizeCents: number | null;
  terms: Record<string, { costCents: number | null; cutoff: string; commissionCents: number | null }>;
}

interface AppData {
  customers: CustomerAccount[];
  purchases: Purchase[];
  sales: Sale[];
  returns: TicketReturn[];
  payments: CustomerPayment[];
  openingBalances: OpeningBalance[];
  winningTickets: WinningTicket[];
  supplierOpeningBalances: SupplierOpeningBalance[];
  supplierPayments: SupplierPayment[];
  bankDeposits: BankDeposit[];
  expenses: CashExpense[];
  dayCloses: DayClose[];
  dayStatusEvents: DayStatusEvent[];
  settings: Settings;
}

const LANGUAGE_KEY = "lottery-agent-language-v1";
const LOTTERIES: LotteryCode[] = ["NLB", "DLB"];
const EXPENSE_CATEGORIES = ["General expense", "Prize change paid", "Transport", "Other"];
const EMPTY_DATA: AppData = {
  customers: [],
  purchases: [],
  sales: [],
  returns: [],
  payments: [],
  openingBalances: [],
  winningTickets: [],
  supplierOpeningBalances: [],
  supplierPayments: [],
  bankDeposits: [],
  expenses: [],
  dayCloses: [],
  dayStatusEvents: [],
  settings: {
    prices: { NLB: 4000, DLB: 4000 },
    suppliers: [],
    bankAccounts: [],
    maxPrizeCents: null,
    terms: {},
  },
};

const copy = {
  today: ["Today", "අද", "இன்று"],
  sales: ["Sales", "විකුණුම්", "விற்பனை"],
  customers: ["Customers", "ගනුදෙනුකරුවන්", "வாடிக்கையாளர்கள்"],
  purchases: ["Purchases", "මිලදී ගැනීම්", "கொள்முதல்"],
  settings: ["Settings", "සැකසුම්", "அமைப்புகள்"],
  newSale: ["New sale", "නව අලෙවිය", "புதிய விற்பனை"],
  addPurchase: ["Add purchase", "මිලදී ගැනීමක් එක් කරන්න", "கொள்முதலைச் சேர்க்க"],
  receivePayment: ["Receive payment", "ගෙවීමක් ලබාගන්න", "பணம் பெறுக"],
  onHand: ["Tickets on hand", "අතේ ඇති ටිකට්පත්", "கையிருப்பு சீட்டுகள்"],
  customerDebt: ["Customers owe", "ගනුදෙනුකරුවන්ගෙන් ලැබිය යුතු", "வாடிக்கையாளர் நிலுவை"],
  salesToday: ["Sales today", "අද විකුණුම්", "இன்றைய விற்பனை"],
  cashIn: ["Cash collected", "ලැබුණු මුදල්", "பெற்ற பணம்"],
} as const;

const translatedText: Record<string, [string, string]> = {
  "Workspace": ["කාර්යස්ථානය", "பணியிடம்"],
  "WORKSPACE": ["කාර්යස්ථානය", "பணியிடம்"],
  "Getting started": ["ආරම්භ කිරීම", "தொடங்குதல்"],
  "Add your suppliers and first ticket delivery to begin.": ["ආරම්භ කිරීමට සැපයුම්කරුවන් සහ පළමු ටිකට් භාරගැනීම එක් කරන්න.", "தொடங்க வழங்குநர்களையும் முதல் சீட்டு விநியோகத்தையும் சேர்க்கவும்."],
  "Set up workspace": ["කාර්යස්ථානය සකසන්න", "பணியிடத்தை அமைக்கவும்"],
  "Offline desktop app": ["අන්තර්ජාල රහිත ඩෙස්ක්ටොප් යෙදුම", "ஆஃப்லைன் டெஸ்க்டாப் செயலி"],
  "Good day": ["සුබ දවසක්", "இனிய நாள்"],
  "A clear picture of your ticket business, all in one place.": ["ඔබගේ ටිකට් ව්‍යාපාරයේ තත්ත්වය එකම තැනකින් බලන්න.", "உங்கள் சீட்டு வணிகத்தின் நிலையை ஒரே இடத்தில் பாருங்கள்."],
  "Recent sales": ["මෑත විකුණුම්", "சமீபத்திய விற்பனைகள்"],
  "Your latest ticket activity": ["ඔබගේ මෑත ටිකට් ගනුදෙනු", "உங்கள் சமீபத்திய சீட்டு நடவடிக்கைகள்"],
  "View all": ["සියල්ල බලන්න", "அனைத்தையும் காண்க"],
  "At a glance": ["කෙටි සාරාංශය", "ஒரு பார்வையில்"],
  "Balances that need your attention": ["අවධානය යොමු කළ යුතු ශේෂ", "கவனிக்க வேண்டிய நிலுவைகள்"],
  "All clear for now": ["දැනට සියල්ල හරි", "இப்போது எல்லாம் சரி"],
  "Customer balances will show here when credit is recorded.": ["ණය සටහන් කළ විට පාරිභෝගික ශේෂ මෙහි පෙන්වයි.", "கடன் பதிவு செய்யப்பட்டதும் வாடிக்கையாளர் நிலுவை இங்கே தோன்றும்."],
  "Open customer accounts": ["පාරිභෝගික ගිණුම් විවෘත කරන්න", "வாடிக்கையாளர் கணக்குகளைத் திறக்கவும்"],
  "Quick actions": ["ඉක්මන් ක්‍රියා", "விரைவு செயல்கள்"],
  "Common tasks, one tap away": ["නිතර කරන කාර්යයන් එක් තට්ටුවකින්", "அடிக்கடி செய்யும் பணிகள் ஒரே தொடுதலில்"],
  "Record tickets sold": ["විකුණු ටිකට් සටහන් කරන්න", "விற்ற சீட்டுகளைப் பதிவு செய்யவும்"],
  "Update a customer balance": ["පාරිභෝගික ශේෂය යාවත්කාලීන කරන්න", "வாடிக்கையாளர் நிலுவையைப் புதுப்பிக்கவும்"],
  "Log a supplier delivery": ["සැපයුම් භාරගැනීම සටහන් කරන්න", "வழங்குநர் விநியோகத்தைப் பதிவு செய்யவும்"],
  "A SMALL TIP": ["කුඩා උපදෙසක්", "சிறு குறிப்பு"],
  "Keep every delivery traceable.": ["සෑම භාරගැනීමක්ම සොයාගත හැකි ලෙස තබන්න.", "ஒவ்வொரு விநியோகத்தையும் கண்காணிக்கக்கூடியதாக வைத்திருங்கள்."],
  "Record the supplier, draw date and serial range when tickets arrive. It makes stock checks much easier.": ["ටිකට් ලැබුණු විට සැපයුම්කරු, දිනුම් දිනය සහ අනුක්‍රමික අංක සටහන් කරන්න. එවිට තොග පරීක්ෂා කිරීම පහසු වේ.", "சீட்டுகள் வந்ததும் வழங்குநர், குலுக்கல் தேதி மற்றும் தொடர் எண்களைப் பதிவு செய்யுங்கள். கையிருப்பு சரிபார்ப்பு எளிதாகும்."],
  "DAILY RECORD": ["දෛනික සටහන", "தினசரி பதிவு"],
  "Every ticket sold, with its payment status.": ["විකුණු සෑම ටිකට්පතක්ම සහ ගෙවීම් තත්ත්වය.", "விற்கப்பட்ட ஒவ்வொரு சீட்டும் அதன் கட்டண நிலையுடன்."],
  "No sales yet": ["තවම විකුණුම් නැත", "இன்னும் விற்பனை இல்லை"],
  "Record a sale after adding tickets to stock.": ["තොගයට ටිකට් එක් කළ පසු විකුණුම සටහන් කරන්න.", "சீட்டுகளை கையிருப்பில் சேர்த்த பின் விற்பனையைப் பதிவு செய்யுங்கள்."],
  "PEOPLE & CREDIT": ["පාරිභෝගිකයන් සහ ණය", "வாடிக்கையாளர்கள் மற்றும் கடன்"],
  "See who owes what, record payments, and keep statements together.": ["හිඟ මුදල්, ගෙවීම් සහ ගිණුම් ප්‍රකාශ එකම තැනක බලන්න.", "யார் எவ்வளவு நிலுவை வைத்துள்ளனர், கட்டணங்கள் மற்றும் கணக்கு அறிக்கைகளைப் பாருங்கள்."],
  "Add customer": ["පාරිභෝගිකයෙකු එක් කරන්න", "வாடிக்கையாளரைச் சேர்க்கவும்"],
  "Search name or phone": ["නම හෝ දුරකථනය සොයන්න", "பெயர் அல்லது தொலைபேசியைத் தேடுங்கள்"],
  "Total outstanding": ["මුළු ලැබිය යුතු මුදල", "மொத்த நிலுவை"],
  "No matching customers": ["ගැළපෙන පාරිභෝගිකයන් නැත", "பொருந்தும் வாடிக்கையாளர்கள் இல்லை"],
  "Try another name or phone number.": ["වෙනත් නමක් හෝ දුරකථන අංකයක් උත්සාහ කරන්න.", "வேறு பெயர் அல்லது தொலைபேசி எண்ணை முயற்சிக்கவும்."],
  "No customers added": ["පාරිභෝගිකයන් එක් කර නැත", "வாடிக்கையாளர்கள் சேர்க்கப்படவில்லை"],
  "Customers added during sales will also appear here.": ["විකුණුම් අතරතුර එක් කරන පාරිභෝගිකයන් ද මෙහි පෙන්වයි.", "விற்பனையின் போது சேர்க்கும் வாடிக்கையாளர்களும் இங்கே தோன்றுவர்."],
  "Add a customer": ["පාරිභෝගිකයෙකු එක් කරන්න", "வாடிக்கையாளரைச் சேர்க்கவும்"],
  "CUSTOMER": ["පාරිභෝගිකයා", "வாடிக்கையாளர்"],
  "PHONE": ["දුරකථනය", "தொலைபேசி"],
  "OPEN BALANCE": ["විවෘත ශේෂය", "திறந்த நிலுவை"],
  "ACTIONS": ["ක්‍රියා", "செயல்கள்"],
  "Payment": ["ගෙවීම", "கட்டணம்"],
  "New sale": ["නව විකුණුම", "புதிய விற்பனை"],
  "Balances are calculated from sales, opening balances, and payments. They are not overwritten when a payment is recorded.": ["ශේෂ ගණනය වන්නේ විකුණුම්, ආරම්භක ශේෂ සහ ගෙවීම් අනුවය. ගෙවීමක් සටහන් කළ විට ශේෂය මකා නැවත ලියන්නේ නැත.", "விற்பனை, தொடக்க நிலுவை மற்றும் கட்டணங்களிலிருந்து இருப்புகள் கணக்கிடப்படும். கட்டணம் பதிவு செய்யும்போது இருப்பு மேலெழுதப்படாது."],
  "TICKET STOCK": ["ටිකට් තොගය", "சீட்டு கையிருப்பு"],
  "Purchases & returns": ["මිලදී ගැනීම් සහ ආපසු භාරදීම්", "கொள்முதல் மற்றும் திருப்பி வழங்கல்"],
  "Log deliveries from each supplier and record tickets returned.": ["සෑම සැපයුම්කරුවෙකුගෙන්ම ලැබුණු සහ ආපසු දුන් ටිකට් සටහන් කරන්න.", "ஒவ்வொரு வழங்குநரிடமிருந்தும் பெற்ற மற்றும் திருப்பிய சீட்டுகளைப் பதிவு செய்யுங்கள்."],
  "Record return": ["ආපසු භාරදීම සටහන් කරන්න", "திருப்பியதைப் பதிவு செய்யவும்"],
  "No deliveries recorded": ["භාරගැනීම් සටහන් කර නැත", "விநியோகங்கள் பதிவு செய்யப்படவில்லை"],
  "Enter the actual supplier cost and serial range from the delivery. Values are not pre-filled.": ["භාරදීමේ සැබෑ සැපයුම් මිල සහ අනුක්‍රමික අංක ඇතුළත් කරන්න. අගයන් අනුමාන කර පුරවා නැත.", "வழங்குநரின் உண்மையான விலை மற்றும் தொடர் எண்களை உள்ளிடுங்கள். மதிப்புகள் முன்கூட்டியே நிரப்பப்படவில்லை."],
  "Add first delivery": ["පළමු භාරගැනීම එක් කරන්න", "முதல் விநியோகத்தைச் சேர்க்கவும்"],
  "PRIZE CONTROL": ["ජයග්‍රාහී ටිකට් පාලනය", "பரிசுச் சீட்டு கட்டுப்பாடு"],
  "Winning tickets": ["ජයග්‍රාහී ටිකට්", "வெற்றிச் சீட்டுகள்"],
  "Track each serial from receipt to confirmed credit. Unconfirmed tickets never reduce customer debt.": ["සෑම අනුක්‍රමික අංකයක්ම ලැබීමේ සිට තහවුරු කළ බැර කිරීම දක්වා සටහන් කරන්න. තහවුරු නොකළ ටිකට් පාරිභෝගික ණය අඩු නොකරයි.", "ஒவ்வொரு தொடர் எண்ணையும் பெற்றதிலிருந்து உறுதிப்படுத்தப்பட்ட வரவு வரை கண்காணிக்கவும். உறுதிப்படுத்தாத சீட்டுகள் வாடிக்கையாளர் கடனை குறைக்காது."],
  "Record ticket": ["ටිකට් සටහන් කරන්න", "சீட்டைப் பதிவு செய்யவும்"],
  "No winning tickets recorded": ["ජයග්‍රාහී ටිකට් සටහන් කර නැත", "வெற்றிச் சீட்டுகள் பதிவு செய்யப்படவில்லை"],
  "Record the draw, ticket serial, customer, and confirmed prize amount.": ["දිනුම් අංකය, ටිකට් අනුක්‍රමික අංකය, පාරිභෝගිකයා සහ තහවුරු කළ ත්‍යාගය සටහන් කරන්න.", "குலுக்கல் எண், சீட்டு தொடர் எண், வாடிக்கையாளர் மற்றும் உறுதிப்படுத்திய பரிசுத் தொகையைப் பதிவு செய்யுங்கள்."],
  "SUPPLIER LEDGERS": ["සැපයුම්කරු ලෙජර", "வழங்குநர் பேரேடுகள்"],
  "Supplier accounts": ["සැපයුම්කරු ගිණුම්", "வழங்குநர் கணக்குகள்"],
  "Balances are calculated from opening amounts, deliveries, returns, payments, deposits, and credited prizes.": ["ශේෂ ගණනය වන්නේ ආරම්භක මුදල්, භාරගැනීම්, ආපසු දීම්, ගෙවීම්, තැන්පතු සහ බැර කළ ත්‍යාග අනුවය.", "தொடக்கத் தொகைகள், விநியோகங்கள், திருப்பல்கள், கட்டணங்கள், வைப்புகள் மற்றும் வரவு வைக்கப்பட்ட பரிசுகளிலிருந்து இருப்புகள் கணக்கிடப்படும்."],
  "Opening balance": ["ආරම්භක ශේෂය", "தொடக்க இருப்பு"],
  "Cash payment": ["මුදල් ගෙවීම", "பணக் கட்டணம்"],
  "No suppliers set up": ["සැපයුම්කරුවන් සකසා නැත", "வழங்குநர்கள் அமைக்கப்படவில்லை"],
  "Add your supplier names in Settings before recording supplier balances or payments.": ["සැපයුම් ශේෂ හෝ ගෙවීම් සටහන් කිරීමට පෙර සැකසුම් තුළ සැපයුම්කරුවන් එක් කරන්න.", "வழங்குநர் இருப்பு அல்லது கட்டணங்களை பதிவு செய்வதற்கு முன் அமைப்புகளில் வழங்குநர் பெயர்களைச் சேர்க்கவும்."],
  "Open settings": ["සැකසුම් විවෘත කරන්න", "அமைப்புகளைத் திறக்கவும்"],
  "CASH CONTROL": ["මුදල් පාලනය", "பணக் கட்டுப்பாடு"],
  "Bank & day close": ["බැංකු සහ දින අවසන් කිරීම", "வங்கி மற்றும் நாள் முடிப்பு"],
  "Record deposits and expenses, then compare expected cash with the physical count.": ["තැන්පතු සහ වියදම් සටහන් කර, බලාපොරොත්තු මුදල සැබෑ ගණනය සමඟ සසඳන්න.", "வைப்புகள் மற்றும் செலவுகளைப் பதிவு செய்து, எதிர்பார்க்கும் பணத்தை கையிருப்பு எண்ணிக்கையுடன் ஒப்பிடுங்கள்."],
  "Record expense": ["වියදම සටහන් කරන්න", "செலவைப் பதிவு செய்யவும்"],
  "Add deposit": ["තැන්පතුවක් එක් කරන්න", "வைப்பைச் சேர்க்கவும்"],
  "BUSINESS SUMMARY": ["ව්‍යාපාර සාරාංශය", "வணிகச் சுருக்கம்"],
  "Reports": ["වාර්තා", "அறிக்கைகள்"],
  "Review ticket movement, customer credit, supplier debt, and estimated operating results.": ["ටිකට් ගමනාගමනය, පාරිභෝගික ණය, සැපයුම්කරු ණය සහ ඇස්තමේන්තුගත ප්‍රතිඵල සමාලෝචනය කරන්න.", "சீட்டு இயக்கம், வாடிக்கையாளர் கடன், வழங்குநர் நிலுவை மற்றும் மதிப்பிடப்பட்ட செயல்பாட்டு முடிவுகளைப் பாருங்கள்."],
  "Save as PDF": ["PDF ලෙස සුරකින්න", "PDF ஆகச் சேமிக்கவும்"],
  "Export Excel / CSV": ["Excel / CSV අපනයනය කරන්න", "Excel / CSV ஏற்றுமதி"],
  "Daily": ["දෛනික", "தினசரி"],
  "Weekly (7 days)": ["සතිපතා (දින 7)", "வாராந்திரம் (7 நாட்கள்)"],
  "Month to date": ["මාසය අද දක්වා", "மாதம் இன்று வரை"],
  "Ending date": ["අවසන් දිනය", "முடிவு தேதி"],
  "Selected dates": ["තෝරාගත් දිනයන්", "தேர்ந்தெடுத்த தேதிகள்"],
  "Ticket movement": ["ටිකට් ගමනාගමනය", "சீட்டு இயக்கம்"],
  "Tickets bought": ["මිලදී ගත් ටිකට්", "வாங்கிய சீட்டுகள்"],
  "Tickets sold": ["විකුණු ටිකට්", "விற்ற சீட்டுகள்"],
  "Tickets returned": ["ආපසු දුන් ටිකට්", "திருப்பிய சீட்டுகள்"],
  "Remaining stock": ["ඉතිරි තොගය", "மீதமுள்ள கையிருப்பு"],
  "No claim limit is assumed.": ["ත්‍යාග සීමාවක් අනුමාන කර නැත.", "பரிசு வரம்பு எதுவும் கருதப்படவில்லை."],
  "Settings": ["සැකසුම්", "அமைப்புகள்"],
  "Ticket selling price": ["ටිකට් විකුණුම් මිල", "சீட்டு விற்பனை விலை"],
  "Suppliers & terms": ["සැපයුම්කරුවන් සහ කොන්දේසි", "வழங்குநர்கள் மற்றும் நிபந்தனைகள்"],
  "Banks & prize limit": ["බැංකු සහ ත්‍යාග සීමාව", "வங்கிகள் மற்றும் பரிசு வரம்பு"],
  "Language": ["භාෂාව", "மொழி"],
  "English + Sinhala": ["ඉංග්‍රීසි + සිංහල", "ஆங்கிலம் + சிங்களம்"],
  "Maximum prize accepted": ["පිළිගන්නා උපරිම ත්‍යාගය", "ஏற்கும் அதிகபட்ச பரிசு"],
  "Customer name": ["පාරිභෝගික නම", "வாடிக்கையாளர் பெயர்"],
  "Phone": ["දුරකථනය", "தொலைபேசி"],
  "Lottery": ["ලොතරැයිය", "லாட்டரி"],
  "Draw date": ["දිනුම් දිනය", "குலுக்கல் தேதி"],
  "Number of tickets": ["ටිකට් ගණන", "சீட்டுகளின் எண்ணிக்கை"],
  "Paid now": ["දැන් ගෙවා ඇත", "இப்போது செலுத்தியது"],
  "Part paid": ["කොටසක් ගෙවා ඇත", "பகுதி செலுத்தியது"],
  "Credit": ["ණය", "கடன்"],
  "Save record": ["සටහන සුරකින්න", "பதிவைச் சேமிக்கவும்"],
  "Cancel": ["අවලංගු කරන්න", "ரத்துசெய்"],
  "Supplier / higher agent": ["සැපයුම්කරු / ඉහළ නියෝජිතයා", "வழங்குநர் / மேல் முகவர்"],
  "Quantity received": ["ලැබුණු ප්‍රමාණය", "பெற்ற அளவு"],
  "Actual unit cost": ["සැබෑ ඒකක පිරිවැය", "உண்மையான அலகு செலவு"],
  "Customer": ["පාරිභෝගිකයා", "வாடிக்கையாளர்"],
  "Amount received": ["ලැබුණු මුදල", "பெற்ற தொகை"],
  "Opening cash": ["ආරම්භක මුදල්", "தொடக்கப் பணம்"],
  "Physical cash count": ["සැබෑ මුදල් ගණනය", "கையிருப்பு பண எண்ணிக்கை"],
  "Variance note": ["වෙනස පිළිබඳ සටහන", "வேறுபாடு குறிப்பு"],
  "Close business day": ["ව්‍යාපාර දිනය වසන්න", "வணிக நாளை முடிக்கவும்"],
  "Record a sale": ["විකුණුමක් සටහන් කරන්න", "விற்பனையைப் பதிவு செய்யவும்"],
  "Bank & cash": ["බැංකු සහ මුදල්", "வங்கி மற்றும் பணம்"],
  "Close day": ["දිනය වසන්න", "நாளை முடிக்கவும்"],
  "Save settings": ["සැකසුම් සුරකින්න", "அமைப்புகளைச் சேமிக்கவும்"],
  "Current customer debt": ["දැනට පාරිභෝගික ණය", "தற்போதைய வாடிக்கையாளர் கடன்"],
  "Current supplier debt": ["දැනට සැපයුම්කරුට ගෙවිය යුතු", "தற்போதைய வழங்குநர் நிலுவை"],
  "Lottery agent desk": ["ලොතරැයි නියෝජිත කාර්යාලය", "லாட்டரி முகவர் மேசை"],
  "Lottery business": ["ලොතරැයි ව්‍යාපාරය", "லாட்டரி வணிகம்"],
  "Saved on this computer": ["මෙම පරිගණකයේ සුරකියි", "இந்தக் கணினியில் சேமிக்கப்படுகிறது"],
  "Sales": ["විකුණුම්", "விற்பனை"],
  "A prize only reduces a customer balance after supplier or board credit is confirmed. Large prizes above your configured limit are referred to the board.": ["සැපයුම්කරු හෝ මණ්ඩලය තහවුරු කළ පසු පමණක් ත්‍යාගය පාරිභෝගික ශේෂය අඩු කරයි. සීමාව ඉක්මවන ත්‍යාග මණ්ඩලයට යොමු කෙරේ.", "வழங்குநர் அல்லது வாரியம் உறுதிப்படுத்திய பிறகே பரிசு வாடிக்கையாளர் நிலுவையைக் குறைக்கும். வரம்பை மீறும் பரிசுகள் வாரியத்துக்கு அனுப்பப்படும்."],
  "Expected cash in hand": ["අතේ තිබිය යුතු මුදල", "கையிலிருக்க வேண்டிய பணம்"],
  "Set opening cash": ["ආරම්භක මුදල සකසන්න", "தொடக்கப் பணத்தை அமைக்கவும்"],
  "Opening + collected − outgoings": ["ආරම්භක මුදල + ලැබීම් − පිටවීම්", "தொடக்கம் + வசூல் − வெளியேற்றம்"],
  "Bank deposits today": ["අද බැංකු තැන්පතු", "இன்றைய வங்கி வைப்புகள்"],
  "Counted once as cash leaving": ["මුදල් පිටවීමක් ලෙස එක් වරක් ගණනය වේ", "பணம் வெளியேறியதாக ஒருமுறை கணக்கிடப்படும்"],
  "Cash expenses today": ["අද මුදල් වියදම්", "இன்றைய பணச் செலவுகள்"],
  "Including prize change paid": ["ත්‍යාග ඉතිරි මුදල් ගෙවීම් ඇතුළුව", "பரிசு மீதித் தொகை செலுத்தியதும் உட்பட"],
  "Bank accounts": ["බැංකු ගිණුම්", "வங்கி கணக்குகள்"],
  "Configured in Settings": ["සැකසුම් තුළ සකසා ඇත", "அமைப்புகளில் அமைக்கப்பட்டுள்ளது"],
  "Day closed": ["දිනය වසා ඇත", "நாள் முடிக்கப்பட்டது"],
  "Reopen day": ["දිනය නැවත විවෘත කරන්න", "நாளை மீண்டும் திறக்கவும்"],
  "End-of-day cash count": ["දවස අවසානයේ මුදල් ගණනය", "நாள் முடிவு பண எண்ணிக்கை"],
  "Enter counted opening cash": ["ගණන් කළ ආරම්භක මුදල ඇතුළත් කරන්න", "எண்ணிய தொடக்கப் பணத்தை உள்ளிடுங்கள்"],
  "Count the cash in hand": ["අතේ ඇති මුදල් ගණන් කරන්න", "கையிலுள்ள பணத்தை எண்ணுங்கள்"],
  "Required if count differs": ["ගණනය වෙනස් නම් අනිවාර්යයි", "எண்ணிக்கை மாறினால் அவசியம்"],
  "Explain any shortage or excess": ["අඩුව හෝ වැඩිවීම පැහැදිලි කරන්න", "பற்றாக்குறை அல்லது அதிகத்தை விளக்குங்கள்"],
  "Closing locks today's sales, payments, deposits, and expenses. Reopening requires an owner reason.": ["දිනය වැසූ විට අද විකුණුම්, ගෙවීම්, තැන්පතු සහ වියදම් අගුළු දමයි. නැවත විවෘත කිරීමට හිමිකරුගේ හේතුවක් අවශ්‍යයි.", "நாள் முடித்ததும் இன்றைய விற்பனை, கட்டணம், வைப்புகள், செலவுகள் பூட்டப்படும். மீண்டும் திறக்க உரிமையாளரின் காரணம் தேவை."],
  "Ticket counts cover recorded purchases through the selected period end.": ["තෝරාගත් කාලසීමාව අවසානය දක්වා සටහන් කළ මිලදී ගැනීම් ටිකට් ගණනට ඇතුළත් වේ.", "தேர்ந்தெடுத்த கால முடிவு வரை பதிவு செய்யப்பட்ட கொள்முதல்கள் சீட்டு எண்ணிக்கையில் சேர்க்கப்படும்."],
  "Received during this period": ["මෙම කාලය තුළ ලැබුණු", "இந்தக் காலத்தில் பெற்றவை"],
  "Sold during this period": ["මෙම කාලය තුළ විකුණු", "இந்தக் காலத்தில் விற்றவை"],
  "Returned during this period": ["මෙම කාලය තුළ ආපසු දුන්", "இந்தக் காலத்தில் திருப்பியவை"],
  "Opening stock": ["ආරම්භක තොගය", "தொடக்க கையிருப்பு"],
  "Sales, cash & operating result": ["විකුණුම්, මුදල් සහ මෙහෙයුම් ප්‍රතිඵලය", "விற்பனை, பணம் மற்றும் செயல்பாட்டு முடிவு"],
  "Commission is shown separately; it is not added into the profit estimate.": ["කොමිස් මුදල වෙනම පෙන්වයි; ලාභ ඇස්තමේන්තුවට එකතු කර නැත.", "கமிஷன் தனியாகக் காட்டப்படுகிறது; லாப மதிப்பீட்டில் சேர்க்கப்படவில்லை."],
  "Ticket sales": ["ටිකට් විකුණුම්", "சீட்டு விற்பனை"],
  "Credit given": ["දුන් ණය", "வழங்கிய கடன்"],
  "Money collected": ["එකතු කළ මුදල්", "வசூலித்த பணம்"],
  "Sold ticket cost": ["විකුණු ටිකට් පිරිවැය", "விற்ற சீட்டின் செலவு"],
  "Recorded commission": ["සටහන් කළ කොමිස්", "பதிவு செய்த கமிஷன்"],
  "Cash expenses": ["මුදල් වියදම්", "பணச் செலவுகள்"],
  "Estimated operating result": ["ඇස්තමේන්තුගත මෙහෙයුම් ප්‍රතිඵලය", "மதிப்பிடப்பட்ட செயல்பாட்டு முடிவு"],
  "Ticket counts by lottery": ["ලොතරැයිය අනුව ටිකට් ගණන", "லாட்டரி வாரியான சீட்டு எண்ணிக்கை"],
  "Open": ["විවෘතයි", "திறந்தது"],
  "Transactions recorded within the selected period.": ["තෝරාගත් කාලසීමාව තුළ සටහන් කළ ගනුදෙනු.", "தேர்ந்தெடுத்த காலத்தில் பதிவு செய்த பரிவர்த்தனைகள்."],
  "Estimated stock remaining": ["ඇස්තමේන්තුගත ඉතිරි තොගය", "மதிப்பிடப்பட்ட மீதிக் கையிருப்பு"],
  "Estimate formula: ticket sales − allocated cost of tickets sold − recorded expenses. Commission is separate because its accounting treatment has not been confirmed.": ["ඇස්තමේන්තුව: ටිකට් විකුණුම් − විකුණු ටිකට්වල පිරිවැය − සටහන් කළ වියදම්. ගිණුම්කරණ ක්‍රමය තහවුරු නොකළ නිසා කොමිස් වෙනම පෙන්වයි.", "மதிப்பீடு: சீட்டு விற்பனை − விற்ற சீட்டுகளின் செலவு − பதிவு செய்த செலவுகள். கணக்கியல் முறை உறுதி செய்யப்படாததால் கமிஷன் தனியாக உள்ளது."],
  "Set your selling prices and record supplier terms only when confirmed.": ["විකුණුම් මිල සකසා තහවුරු කළ සැපයුම් කොන්දේසි පමණක් සටහන් කරන්න.", "விற்பனை விலைகளை அமைத்து உறுதிப்படுத்திய வழங்குநர் நிபந்தனைகளை மட்டும் பதிவு செய்யுங்கள்."],
  "Effective for new sales; old sales keep their recorded amount.": ["නව විකුණුම් සඳහා බලපැවෙයි; පැරණි විකුණුම්වල සටහන් කළ මුදල එලෙසම පවතී.", "புதிய விற்பனைக்கு மட்டும் பொருந்தும்; பழைய விற்பனையின் தொகை மாறாது."],
  "The current selling price starts at LKR 40 as you specified. Change it here when needed.": ["ඔබ සඳහන් කළ පරිදි ආරම්භක විකුණුම් මිල රු. 40යි. අවශ්‍ය විට මෙහි වෙනස් කරන්න.", "நீங்கள் கூறியபடி தொடக்க விற்பனை விலை LKR 40. தேவையானால் இங்கே மாற்றவும்."],
  "Costs, commissions, and return cutoffs are not assumed.": ["පිරිවැය, කොමිස් සහ ආපසු භාරදීමේ වේලාව අනුමාන කර නැත.", "செலவு, கமிஷன் மற்றும் திருப்பும் நேரம் கருதப்படவில்லை."],
  "Add supplier": ["සැපයුම්කරු එක් කරන්න", "வழங்குநரைச் சேர்க்கவும்"],
  "Supplier / higher agent name": ["සැපයුම්කරු / ඉහළ නියෝජිතයාගේ නම", "வழங்குநர் / மேல் முகவர் பெயர்"],
  "Choose supplier to set terms": ["කොන්දේසි සකස් කිරීමට සැපයුම්කරු තෝරන්න", "நிபந்தனைகளை அமைக்க வழங்குநரைத் தேர்ந்தெடுக்கவும்"],
  "Select a supplier": ["සැපයුම්කරුවෙකු තෝරන්න", "வழங்குநரைத் தேர்ந்தெடுக்கவும்"],
  "Actual supplier cost": ["සැබෑ සැපයුම්කරු පිරිවැය", "உண்மையான வழங்குநர் செலவு"],
  "per ticket": ["ටිකට් එකකට", "ஒரு சீட்டுக்கு"],
  "Leave blank until confirmed": ["තහවුරු කරන තෙක් හිස්ව තබන්න", "உறுதி செய்யும் வரை காலியாக விடவும்"],
  "Commission": ["කොමිස්", "கமிஷன்"],
  "Return cutoff": ["ආපසු භාරදීමේ අවසන් වේලාව", "திருப்பும் கடைசி நேரம்"],
  "Local time": ["දේශීය වේලාව", "உள்ளூர் நேரம்"],
  "Enter each supplier's actual terms after confirming them. A return without a configured cutoff asks you to confirm before recording.": ["සෑම සැපයුම්කරුගේම කොන්දේසි තහවුරු කර පසුව ඇතුළත් කරන්න. ආපසු භාරදීමේ වේලාවක් සකසා නැත්නම් සටහන් කිරීමට පෙර තහවුරු කිරීමක් අසයි.", "ஒவ்வொரு வழங்குநரின் நிபந்தனைகளையும் உறுதிசெய்து பதிவு செய்யுங்கள். திருப்பும் நேரம் அமைக்கப்படாவிட்டால் பதிவு செய்வதற்கு முன் உறுதி கேட்கப்படும்."],
  "Configure accounts for deposits and the maximum prize you accept.": ["තැන්පතු ගිණුම් සහ පිළිගන්නා උපරිම ත්‍යාගය සකසන්න.", "வைப்பு கணக்குகளையும் ஏற்கும் அதிகபட்ச பரிசையும் அமைக்கவும்."],
  "Add bank account": ["බැංකු ගිණුමක් එක් කරන්න", "வங்கி கணக்கைச் சேர்க்கவும்"],
  "Bank and account name": ["බැංකුව සහ ගිණුමේ නම", "வங்கி மற்றும் கணக்குப் பெயர்"],
  "Set before recording prizes": ["ත්‍යාග සටහන් කිරීමට පෙර සකසන්න", "பரிசுகளைப் பதிவு செய்வதற்கு முன் அமைக்கவும்"],
  "Prizes above your limit are referred to the board. A winning ticket does not change customer or supplier balances until it is confirmed as credited.": ["ඔබගේ සීමාවට වැඩි ත්‍යාග මණ්ඩලයට යොමු කෙරේ. බැර කිරීම තහවුරු වන තුරු ජයග්‍රාහී ටිකට් පාරිභෝගික හෝ සැපයුම්කරු ශේෂ වෙනස් නොකරයි.", "உங்கள் வரம்பை மீறும் பரிசுகள் வாரியத்துக்கு அனுப்பப்படும். வரவு உறுதி செய்யப்படும் வரை வெற்றிச் சீட்டு வாடிக்கையாளர் அல்லது வழங்குநர் நிலுவையை மாற்றாது."],
  "Choose English, Sinhala, Tamil, or English with Sinhala on the screen.": ["තිරයේ ඉංග්‍රීසි, සිංහල, දෙමළ හෝ ඉංග්‍රීසි සහ සිංහල තෝරන්න.", "திரையில் ஆங்கிலம், சிங்களம், தமிழ் அல்லது ஆங்கிலம் மற்றும் சிங்களத்தைத் தேர்ந்தெடுக்கவும்."],
  "Your data stays in a local SQLite database on this computer.": ["ඔබගේ දත්ත මෙම පරිගණකයේ SQLite දත්ත ගබඩාවේ පවතී.", "உங்கள் தரவு இந்தக் கணினியின் SQLite தரவுத்தளத்தில் சேமிக்கப்படுகிறது."],
  "Create backup": ["උපස්ථයක් සාදන්න", "காப்புப்பிரதி உருவாக்கவும்"],
  "Bank deposit": ["බැංකු තැන්පතුව", "வங்கி வைப்பு"],
  "Report start": ["වාර්තා ආරම්භය", "அறிக்கை தொடக்கம்"],
  "Lottery Agent Business Report": ["ලොතරැයි ව්‍යාපාර වාර්තාව", "லாட்டரி வணிக அறிக்கை"],
  "Select a customer": ["පාරිභෝගිකයෙකු තෝරන්න", "வாடிக்கையாளரைத் தேர்ந்தெடுக்கவும்"],
  "Select a lottery": ["ලොතරැයියක් තෝරන්න", "லாட்டரியைத் தேர்ந்தெடுக்கவும்"],
  "Set the maximum prize you accept in Settings before recording a winning ticket.": ["ජයග්‍රාහී ටිකට් සටහන් කිරීමට පෙර සැකසුම් තුළ පිළිගන්නා උපරිම ත්‍යාගය සකසන්න.", "வெற்றிச் சீட்டைப் பதிவு செய்வதற்கு முன் அமைப்புகளில் ஏற்கும் அதிகபட்ச பரிசை அமைக்கவும்."],
};

function tx(language: Language, english: string) {
  const translation = translatedText[english];
  if (!translation) return english;
  if (language === "si") return translation[0];
  if (language === "ta") return translation[1];
  return language === "both" ? `${english} · ${translation[0]}` : english;
}

function label(key: keyof typeof copy, language: Language) {
  const [english, sinhala, tamil] = copy[key];
  if (language === "si") return sinhala;
  if (language === "ta") return tamil;
  return language === "both" ? `${english} · ${sinhala}` : english;
}

function todayString() {
  return localDateKey(new Date());
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function balanceFor(data: AppData, customerId: string) {
  return customerBalanceCents(
    customerId,
    data.sales,
    data.payments,
    data.openingBalances,
    data.winningTickets,
  );
}

function supplierBalanceFor(data: AppData, supplierId: string) {
  return supplierBalanceCents(
    supplierId,
    data.purchases,
    data.returns,
    data.supplierPayments,
    data.bankDeposits,
    data.supplierOpeningBalances,
    data.winningTickets,
  );
}

function openingCashFor(data: AppData, date: string) {
  const previousClose = [...data.dayCloses]
    .filter((close) => close.date < date && lastDayStatus(data.dayStatusEvents, close.date) === "closed")
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt),
    )[0];
  return previousClose?.countedCashCents ?? null;
}

interface SupplierLedgerRow {
  id: string;
  date: string;
  description: string;
  changeCents: number;
}

function supplierLedgerRows(data: AppData, supplierId: string): SupplierLedgerRow[] {
  const rows: SupplierLedgerRow[] = [
    ...data.supplierOpeningBalances
      .filter((entry) => entry.supplierId === supplierId)
      .map((entry) => ({
        id: entry.id,
        date: entry.createdAt,
        description: "Opening balance",
        changeCents: entry.amountCents,
      })),
    ...data.purchases
      .filter((purchase) => purchase.supplier === supplierId)
      .map((purchase) => ({
        id: purchase.id,
        date: purchase.createdAt,
        description: `${purchase.lottery} delivery · ${purchase.quantity} tickets`,
        changeCents: purchase.quantity * (purchase.unitCostCents ?? 0),
      })),
    ...data.returns.flatMap((ticketReturn) => {
      const purchase = data.purchases.find(
        (item) => item.id === ticketReturn.purchaseId && item.supplier === supplierId,
      );
      return purchase
        ? [{
            id: ticketReturn.id,
            date: ticketReturn.createdAt,
            description: `${purchase.lottery} return · ${ticketReturn.quantity} tickets`,
            changeCents: -ticketReturn.quantity * (purchase.unitCostCents ?? 0),
          }]
        : [];
    }),
    ...data.supplierPayments
      .filter((payment) => payment.supplierId === supplierId)
      .map((payment) => ({
        id: payment.id,
        date: payment.createdAt,
        description: payment.note || "Cash paid",
        changeCents: -payment.amountCents,
      })),
    ...data.bankDeposits
      .filter((deposit) => deposit.supplierId === supplierId)
      .map((deposit) => ({
        id: deposit.id,
        date: deposit.createdAt,
        description: `Bank deposit · ${deposit.bankAccount}`,
        changeCents: -deposit.amountCents,
      })),
    ...data.winningTickets
      .filter((ticket) => ticket.supplierId === supplierId && (ticket.status === "credited" || ticket.status === "reimbursed"))
      .map((ticket) => ({
        id: ticket.id,
        date: ticket.handedOverAt ?? ticket.createdAt,
        description: `Credited prize ticket · ${ticket.receiptReference ?? ticket.serial}`,
        changeCents: -ticket.prizeCents,
      })),
  ];
  return rows.sort((left, right) => left.date.localeCompare(right.date));
}

function winningStatusLabel(status: WinningTicket["status"]) {
  return {
    received: "Received · pending",
    handed_to_supplier: "With supplier · pending credit",
    handed_to_board: "With board · pending credit",
    credited: "Credited",
    reimbursed: "Reimbursed",
    rejected: "Rejected",
    referred_to_board: "Refer to board",
  }[status];
}

function availableForPurchase(data: AppData, purchase: Purchase) {
  const sold = data.sales.reduce(
    (total, sale) =>
      total +
      sale.allocations
        .filter((allocation) => allocation.purchaseId === purchase.id)
        .reduce((sum, allocation) => sum + allocation.quantity, 0),
    0,
  );
  const returned = data.returns
    .filter((ticketReturn) => ticketReturn.purchaseId === purchase.id)
    .reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);
  return purchase.quantity - sold - returned;
}

function buttonClass(kind: "primary" | "secondary" | "quiet" = "secondary") {
  if (kind === "primary") return "button button-primary";
  if (kind === "quiet") return "button button-quiet";
  return "button button-secondary";
}

function moneyInput(formData: FormData, key: string) {
  return parseLkrToCents(String(formData.get(key) ?? ""));
}

export default function Home() {
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [language, setLanguage] = useState<Language>("en");
  const [view, setView] = useState<View>("today");
  const [modal, setModal] = useState<Modal>(null);
  const [selectedCustomer, setSelectedCustomer] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [search, setSearch] = useState("");
  const [cashOpeningInput, setCashOpeningInput] = useState("");
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>("daily");
  const [reportEndDate, setReportEndDate] = useState(todayString());
  const [notice, setNotice] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const skipFirstPersist = useRef(true);

  useEffect(() => {
    let active = true;
    try {
      const savedLanguage = localStorage.getItem(LANGUAGE_KEY) as Language | null;
      if (savedLanguage === "en" || savedLanguage === "si" || savedLanguage === "ta" || savedLanguage === "both") {
        setLanguage(savedLanguage);
      }
    } catch {
      setNotice("Language preference could not be read.");
    }
    window.lotteryDesk.loadState()
      .then((saved) => {
        if (!active || !saved) return;
        const restored = JSON.parse(saved) as Partial<AppData>;
        setData({
          ...EMPTY_DATA,
          ...restored,
          customers: restored.customers ?? [],
          purchases: restored.purchases ?? [],
          sales: restored.sales ?? [],
          returns: restored.returns ?? [],
          payments: restored.payments ?? [],
          openingBalances: restored.openingBalances ?? [],
          winningTickets: restored.winningTickets ?? [],
          supplierOpeningBalances: restored.supplierOpeningBalances ?? [],
          supplierPayments: restored.supplierPayments ?? [],
          bankDeposits: restored.bankDeposits ?? [],
          expenses: restored.expenses ?? [],
          dayCloses: restored.dayCloses ?? [],
          dayStatusEvents: restored.dayStatusEvents ?? [],
          settings: {
            ...EMPTY_DATA.settings,
            ...restored.settings,
            prices: { ...EMPTY_DATA.settings.prices, ...restored.settings?.prices },
            suppliers: restored.settings?.suppliers ?? [],
            bankAccounts: restored.settings?.bankAccounts ?? [],
            terms: { ...EMPTY_DATA.settings.terms, ...restored.settings?.terms },
          },
        });
      })
      .catch((error: unknown) => {
        console.error("Could not load the local database.", error);
        if (active) setNotice("The local database could not be opened. Please restart the application.");
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (skipFirstPersist.current) {
      skipFirstPersist.current = false;
      return;
    }
    window.lotteryDesk.saveState(JSON.stringify(data)).catch((error: unknown) => {
      console.error("Could not save to the local database.", error);
      setNotice("The change could not be saved to the database.");
    });
  }, [data, hydrated]);

  useEffect(() => {
    if (hydrated) localStorage.setItem(LANGUAGE_KEY, language);
  }, [language, hydrated]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const activeDrawStock = useMemo(
    () =>
      LOTTERIES.reduce(
        (total, lottery) =>
          total +
          data.purchases
            .filter((purchase) => purchase.lottery === lottery)
            .map((purchase) => purchase.drawDate)
            .filter((drawDate, index, dates) => dates.indexOf(drawDate) === index)
            .filter((drawDate) => drawDate >= todayString())
            .reduce(
              (sum, drawDate) =>
                sum +
                inventorySummary(data.purchases, data.sales, data.returns, lottery, drawDate)
                  .closing,
              0,
            ),
        0,
      ),
    [data],
  );

  const totalCustomerDebt = data.customers.reduce(
    (total, customer) => total + Math.max(0, balanceFor(data, customer.id)),
    0,
  );
  const todaySales = data.sales
    .filter((sale) => localDateKey(sale.createdAt) === todayString())
    .reduce((total, sale) => total + sale.totalCents, 0);
  const todayCash =
    data.sales
      .filter((sale) => localDateKey(sale.createdAt) === todayString())
      .reduce((total, sale) => total + sale.paidCents, 0) +
    data.payments
      .filter((payment) => localDateKey(payment.createdAt) === todayString())
      .reduce((total, payment) => total + payment.amountCents, 0);

  const filteredCustomers = data.customers.filter((customer) =>
    `${customer.name} ${customer.phone}`.toLowerCase().includes(search.toLowerCase()),
  );
  const reportRange = useMemo(
    () => reportDateRange(reportPeriod, reportEndDate),
    [reportPeriod, reportEndDate],
  );
  const reportSummary = useMemo(
    () =>
      buildReportSummary(
        reportRange.from,
        reportRange.to,
        data.customers,
        data.purchases,
        data.sales,
        data.returns,
        data.payments,
        data.openingBalances,
        data.winningTickets,
        data.supplierPayments,
        data.bankDeposits,
        data.supplierOpeningBalances,
        data.expenses,
      ),
    [data, reportRange],
  );

  function navigate(nextView: View) {
    setView(nextView);
    setMobileMenuOpen(false);
  }

  function closeModal() {
    setModal(null);
    setSelectedCustomer("");
    setSelectedTicketId("");
  }

  function rejectIfDayClosed(date = todayString()) {
    if (lastDayStatus(data.dayStatusEvents, date) !== "closed") return false;
    setNotice(`The business day ${date} is closed. Reopen it with an owner reason before recording more entries.`);
    return true;
  }

  function saveSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const customerName = String(form.get("customerName") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const lottery = String(form.get("lottery")) as LotteryCode;
    const drawDate = String(form.get("drawDate") ?? "");
    const quantity = Number(form.get("quantity"));
    const paymentMode = String(form.get("paymentMode"));
    const partialPaid = moneyInput(form, "paidNow");

    if (
      !customerName ||
      !LOTTERIES.includes(lottery) ||
      !drawDate ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      setNotice("Enter a customer, draw date, and a whole-ticket quantity.");
      return;
    }
    if (paymentMode === "partial" && (partialPaid === null || partialPaid < 0)) {
      setNotice("Enter a valid partial payment in LKR.");
      return;
    }

    const unitPrice = data.settings.prices[lottery];
    const totalCents = unitPrice * quantity;
    const paidCents =
      paymentMode === "paid" ? totalCents : paymentMode === "partial" ? partialPaid ?? 0 : 0;
    if (paidCents > totalCents) {
      setNotice("Payment cannot be greater than the sale total. Record extra as a customer payment.");
      return;
    }

    const stock = inventorySummary(data.purchases, data.sales, data.returns, lottery, drawDate)
      .closing;
    if (quantity > stock) {
      setNotice(`Only ${stock} ${lottery} tickets are available for that draw.`);
      return;
    }

    const existing = phone
      ? data.customers.find((customer) => customer.phone === phone)
      : data.customers.find(
          (customer) => customer.name.trim().toLowerCase() === customerName.toLowerCase(),
        );
    const customerId = existing?.id ?? newId();
    const allocations = allocateStockOldestFirst(
      data.purchases,
      data.sales,
      data.returns,
      lottery,
      drawDate,
      quantity,
    );
    const sale: Sale = {
      id: newId(),
      customerId,
      lottery,
      drawDate,
      quantity,
      totalCents,
      paidCents,
      commissionCents: (existing?.commissionPerTicketCents ?? 0) * quantity,
      createdAt: new Date().toISOString(),
      allocations,
    };
    const nextCustomers = existing
      ? data.customers
      : [
          ...data.customers,
          {
            id: customerId,
            name: customerName,
            phone,
            creditLimitCents: null,
            commissionPerTicketCents: null,
          },
        ];
    const nextData = { ...data, customers: nextCustomers, sales: [...data.sales, sale] };
    const balanceAfter = balanceFor(nextData, customerId);
    const customer = nextCustomers.find((item) => item.id === customerId);
    if (
      customer?.creditLimitCents !== null &&
      customer?.creditLimitCents !== undefined &&
      balanceAfter > customer.creditLimitCents
    ) {
      setNotice(`This sale would exceed ${customer.name}'s credit limit.`);
      return;
    }

    setData(nextData);
    setNotice(`Sale saved: ${quantity} ${lottery} ticket${quantity === 1 ? "" : "s"} · ${formatLkr(totalCents)}.`);
    closeModal();
  }

  function savePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const supplier = String(form.get("supplier") ?? "").trim();
    const lottery = String(form.get("lottery")) as LotteryCode;
    const drawDate = String(form.get("drawDate") ?? "");
    const quantity = Number(form.get("quantity"));
    const unitCostCents = moneyInput(form, "unitCost");
    const serialStart = String(form.get("serialStart") ?? "").trim();
    const serialEnd = String(form.get("serialEnd") ?? "").trim();
    if (
      !supplier ||
      !LOTTERIES.includes(lottery) ||
      !drawDate ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      setNotice("Enter the supplier, lottery, draw date, and ticket quantity.");
      return;
    }
    if (unitCostCents === null) {
      setNotice("Enter the actual unit cost from the supplier; no cost is assumed.");
      return;
    }
    if (serialStart && serialEnd && quantity === 1 && serialStart !== serialEnd) {
      setNotice("For a single ticket, the start and end serials must match.");
      return;
    }

    const purchase: Purchase = {
      id: newId(),
      supplier,
      lottery,
      drawDate,
      quantity,
      unitCostCents,
      serialStart,
      serialEnd,
      createdAt: new Date().toISOString(),
    };
    setData({
      ...data,
      purchases: [...data.purchases, purchase],
      settings: {
        ...data.settings,
        suppliers: data.settings.suppliers.includes(supplier)
          ? data.settings.suppliers
          : [...data.settings.suppliers, supplier],
      },
    });
    setNotice(`Purchase recorded: ${quantity} ${lottery} tickets received.`);
    closeModal();
  }

  function saveReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const purchaseId = String(form.get("purchaseId") ?? "");
    const quantity = Number(form.get("quantity"));
    const serials = String(form.get("serials") ?? "").trim();
    const receivedBy = String(form.get("receivedBy") ?? "").trim();
    const purchase = data.purchases.find((item) => item.id === purchaseId);
    if (!purchase || !Number.isSafeInteger(quantity) || quantity < 1 || !receivedBy) {
      setNotice("Choose a purchase, return a whole-ticket quantity, and record who received it.");
      return;
    }
    if (quantity > availableForPurchase(data, purchase)) {
      setNotice(`Only ${availableForPurchase(data, purchase)} tickets from this delivery remain unaccounted for.`);
      return;
    }

    const cutoff = data.settings.terms[`${purchase.supplier}::${purchase.lottery}`]?.cutoff;
    if (cutoff && new Date().toTimeString().slice(0, 5) > cutoff) {
      setNotice(`The configured return cutoff (${cutoff}) has passed. Confirm with the supplier before recording.`);
      return;
    }
    if (
      !cutoff &&
      !window.confirm(
        "No return cutoff is set for this supplier. Confirm they will accept the return before continuing.",
      )
    ) {
      return;
    }
    const ticketReturn: TicketReturn = {
      id: newId(),
      purchaseId,
      quantity,
      serials,
      receivedBy,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, returns: [...data.returns, ticketReturn] });
    setNotice(`Return recorded: ${quantity} tickets from ${purchase.supplier}.`);
    closeModal();
  }

  function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const customerId = String(form.get("customerId") ?? "");
    const amountCents = moneyInput(form, "amount");
    if (
      !data.customers.some((customer) => customer.id === customerId) ||
      amountCents === null ||
      amountCents <= 0
    ) {
      setNotice("Choose a customer and enter a payment greater than LKR 0.");
      return;
    }
    const allocation = allocatePaymentOldestFirst(customerId, amountCents, data.sales, data.payments);
    const payment: CustomerPayment = {
      id: newId(),
      customerId,
      amountCents,
      allocations: allocation.allocations,
      creditCents: allocation.creditCents,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, payments: [...data.payments, payment] });
    setNotice(
      allocation.creditCents > 0
        ? `Payment recorded. ${formatLkr(allocation.creditCents)} is held as customer credit.`
        : "Payment recorded and applied to the oldest debt first.",
    );
    closeModal();
  }

  function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const commissionRaw = String(form.get("commission") ?? "").trim();
    const limitRaw = String(form.get("creditLimit") ?? "").trim();
    const openingRaw = String(form.get("openingBalance") ?? "").trim();
    const direction = String(form.get("openingDirection"));
    const creditLimitCents = limitRaw ? parseLkrToCents(limitRaw) : null;
    const commissionPerTicketCents = commissionRaw ? parseLkrToCents(commissionRaw) : null;
    const openingAmount = openingRaw ? parseLkrToCents(openingRaw) : 0;
    if (
      !name ||
      (limitRaw && creditLimitCents === null) ||
      (openingRaw && openingAmount === null) ||
      (commissionRaw && commissionPerTicketCents === null)
    ) {
      setNotice("Enter a customer name and valid LKR amounts.");
      return;
    }
    const customer: CustomerAccount = {
      id: newId(),
      name,
      phone,
      creditLimitCents,
      commissionPerTicketCents,
    };
    const openingBalance: OpeningBalance | null =
      openingAmount && openingAmount > 0
        ? {
            id: newId(),
            customerId: customer.id,
            amountCents: direction === "credit" ? -openingAmount : openingAmount,
            createdAt: new Date().toISOString(),
          }
        : null;
    setData({
      ...data,
      customers: [...data.customers, customer],
      openingBalances: openingBalance
        ? [...data.openingBalances, openingBalance]
        : data.openingBalances,
    });
    setNotice(`Customer added: ${name}.`);
    closeModal();
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextPrices = { ...data.settings.prices };
    for (const lottery of LOTTERIES) {
      const price = moneyInput(form, `price-${lottery}`);
      if (price === null || price <= 0) {
        setNotice(`Enter a valid selling price for ${lottery}.`);
        return;
      }
      nextPrices[lottery] = price;
    }
    const supplierDraft = String(form.get("newSupplier") ?? "").trim();
    const bankAccountDraft = String(form.get("newBankAccount") ?? "").trim();
    const maxPrizeRaw = String(form.get("maxPrize") ?? "").trim();
    const maxPrizeCents = maxPrizeRaw ? parseLkrToCents(maxPrizeRaw) : null;
    const supplier = String(form.get("termSupplier") ?? "");
    const termLottery = String(form.get("termLottery")) as LotteryCode;
    const termCostRaw = String(form.get("termCost") ?? "").trim();
    const commissionRaw = String(form.get("termCommission") ?? "").trim();
    const unitCost = termCostRaw ? moneyInput(form, "termCost") : null;
    const commission = commissionRaw ? moneyInput(form, "termCommission") : null;
    const cutoff = String(form.get("termCutoff") ?? "");
    if ((termCostRaw && unitCost === null) || (commissionRaw && commission === null)) {
      setNotice("Supplier cost and commission must be valid LKR amounts.");
      return;
    }
    if (maxPrizeRaw && (maxPrizeCents === null || maxPrizeCents <= 0)) {
      setNotice("Enter a valid maximum accepted prize, or leave it blank until confirmed.");
      return;
    }
    const suppliers =
      supplierDraft && !data.settings.suppliers.includes(supplierDraft)
        ? [...data.settings.suppliers, supplierDraft]
        : data.settings.suppliers;
    const bankAccounts =
      bankAccountDraft && !data.settings.bankAccounts.includes(bankAccountDraft)
        ? [...data.settings.bankAccounts, bankAccountDraft]
        : data.settings.bankAccounts;
    const terms = { ...data.settings.terms };
    if (supplier && LOTTERIES.includes(termLottery)) {
      const key = `${supplier}::${termLottery}`;
      const currentTerms = terms[key];
      terms[key] = {
        costCents: unitCost ?? currentTerms?.costCents ?? null,
        cutoff: cutoff || currentTerms?.cutoff || "",
        commissionCents: commission ?? currentTerms?.commissionCents ?? null,
      };
    }
    setData({
      ...data,
      settings: {
        ...data.settings,
        prices: nextPrices,
        suppliers,
        bankAccounts,
        maxPrizeCents,
        terms,
      },
    });
    setNotice("Settings saved on this device.");
  }

  async function backupDatabase() {
    try {
      const backupPath = await window.lotteryDesk.createBackup();
      if (backupPath) setNotice(`Backup saved: ${backupPath}`);
    } catch (error) {
      console.error("Could not create a local database backup.", error);
      setNotice("Backup could not be created. Please try again.");
    }
  }

  function downloadReport() {
    const blob = new Blob([`\uFEFF${reportCsv(reportSummary)}`], {
      type: "text/csv;charset=utf-8",
    });
    const address = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = address;
    link.download = `lottery-report-${reportRange.from}-to-${reportRange.to}.csv`;
    link.click();
    URL.revokeObjectURL(address);
    setNotice("Excel-compatible report downloaded as CSV.");
  }

  async function sendCustomerReminder(customer: CustomerAccount, method: "whatsapp" | "sms") {
    const balance = balanceFor(data, customer.id);
    if (balance <= 0) {
      setNotice("This customer has no outstanding balance to remind them about.");
      return;
    }
    let phone = customer.phone.replace(/\D/g, "");
    if (phone.startsWith("0")) phone = `94${phone.slice(1)}`;
    if (!/^\d{8,15}$/.test(phone)) {
      setNotice("Add a valid phone number, including its country code, to send a reminder.");
      return;
    }
    const amount = formatLkr(balance);
    const message = language === "si"
      ? `ආයුබෝවන් ${customer.name}, ඔබගේ ලොතරැයි ටිකට්පත් හිඟ මුදල ${amount}කි. ස්තුතියි.`
      : language === "ta"
        ? `வணக்கம் ${customer.name}, உங்கள் லாட்டரி சீட்டு நிலுவை ${amount}. நன்றி.`
        : language === "both"
          ? `Hello ${customer.name}, your lottery ticket balance is ${amount}. ආයුබෝවන්, ඔබගේ ලොතරැයි ටිකට්පත් හිඟ මුදල ${amount}කි.`
          : `Hello ${customer.name}, this is a friendly reminder that your lottery ticket balance is ${amount}. Thank you.`;
    const url = method === "whatsapp"
      ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      : `sms:+${phone}?body=${encodeURIComponent(message)}`;
    try {
      await window.lotteryDesk.openExternal(url);
    } catch (error) {
      console.error("Could not open the reminder link.", error);
      setNotice("Could not open the WhatsApp or SMS app on this computer.");
    }
  }

  function saveWinningTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    if (data.settings.maxPrizeCents === null) {
      setNotice("Set the maximum prize you accept in Settings before recording a winning ticket.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const lottery = String(form.get("lottery")) as LotteryCode;
    const drawNumber = String(form.get("drawNumber") ?? "").trim();
    const serial = String(form.get("serial") ?? "").trim();
    const customerId = String(form.get("customerId") ?? "");
    const prizeCents = moneyInput(form, "prize");
    if (
      !LOTTERIES.includes(lottery) ||
      !drawNumber ||
      !serial ||
      !data.customers.some((customer) => customer.id === customerId) ||
      prizeCents === null ||
      prizeCents <= 0
    ) {
      setNotice("Enter the lottery, draw number, serial, customer, and a valid prize amount.");
      return;
    }
    if (duplicateWinningTicket(data.winningTickets, lottery, drawNumber, serial)) {
      setNotice("That lottery, draw number, and serial are already recorded.");
      return;
    }
    const referred = prizeCents > data.settings.maxPrizeCents;
    const ticket: WinningTicket = {
      id: newId(),
      lottery,
      drawNumber,
      serial,
      customerId,
      prizeCents,
      status: referred ? "referred_to_board" : "received",
      supplierId: null,
      createdAt: new Date().toISOString(),
      handedOverAt: null,
      receivedBy: null,
      receiptReference: null,
    };
    setData({ ...data, winningTickets: [...data.winningTickets, ticket] });
    setNotice(
      referred
        ? `Prize exceeds your limit. Ticket recorded for board referral; it was not treated as money.`
        : "Winning ticket recorded. Customer credit waits until the ticket is confirmed as credited.",
    );
    closeModal();
  }

  function saveHandover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const ticketId = String(form.get("ticketId") ?? "");
    const supplierId = String(form.get("supplierId") ?? "");
    const receivedBy = String(form.get("receivedBy") ?? "").trim();
    const receiptReference = String(form.get("receiptReference") ?? "").trim();
    const ticket = data.winningTickets.find((item) => item.id === ticketId);
    if (
      !ticket ||
      !data.settings.suppliers.includes(supplierId) ||
      !receivedBy ||
      ticket.status !== "received"
    ) {
      setNotice("Choose an eligible ticket, supplier, and the supplier representative who received it.");
      return;
    }
    const receipt = receiptReference || `H-${localDateKey(new Date())}-${ticket.serial}`;
    setData({
      ...data,
      winningTickets: data.winningTickets.map((item) =>
        item.id === ticket.id
          ? {
              ...item,
              status: "handed_to_supplier",
              supplierId,
              handedOverAt: new Date().toISOString(),
              receivedBy,
              receiptReference: receipt,
            }
          : item,
      ),
    });
    setNotice(`Handover recorded. Receipt ${receipt}; supplier credit is still pending.`);
    closeModal();
  }

  function markTicketHandedToBoard(ticketId: string) {
    if (rejectIfDayClosed()) return;
    setData({
      ...data,
      winningTickets: data.winningTickets.map((ticket) =>
        ticket.id === ticketId && ticket.status === "referred_to_board"
          ? { ...ticket, status: "handed_to_board", handedOverAt: new Date().toISOString() }
          : ticket,
      ),
    });
    setNotice("Board handover recorded. Wait for confirmation before applying the prize.");
  }

  function settleWinningTicket(ticketId: string, status: "credited" | "reimbursed") {
    if (rejectIfDayClosed()) return;
    const ticket = data.winningTickets.find((item) => item.id === ticketId);
    if (!ticket || !["handed_to_supplier", "handed_to_board"].includes(ticket.status)) {
      setNotice("Only a ticket already handed to a supplier or the board can be marked credited.");
      return;
    }
    setData({
      ...data,
      winningTickets: data.winningTickets.map((item) =>
        item.id === ticketId ? { ...item, status } : item,
      ),
    });
    setNotice(
      `${formatLkr(ticket.prizeCents)} ${status} for ${data.customers.find((customer) => customer.id === ticket.customerId)?.name ?? "the customer"}; supplier balance updates only if it was handed to a supplier.`,
    );
  }

  function saveSupplierOpening(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const supplierId = String(form.get("supplierId") ?? "");
    const amountCents = moneyInput(form, "amount");
    const direction = String(form.get("direction"));
    if (!data.settings.suppliers.includes(supplierId) || amountCents === null || amountCents < 0) {
      setNotice("Choose a supplier and enter a valid opening balance.");
      return;
    }
    const entry: SupplierOpeningBalance = {
      id: newId(),
      supplierId,
      amountCents: direction === "they_owe" ? -amountCents : amountCents,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, supplierOpeningBalances: [...data.supplierOpeningBalances, entry] });
    setNotice(`Opening balance recorded for ${supplierId}.`);
    closeModal();
  }

  function saveSupplierPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const supplierId = String(form.get("supplierId") ?? "");
    const amountCents = moneyInput(form, "amount");
    const note = String(form.get("note") ?? "").trim();
    if (!data.settings.suppliers.includes(supplierId) || amountCents === null || amountCents <= 0) {
      setNotice("Choose a supplier and enter a cash payment greater than LKR 0.");
      return;
    }
    const payment: SupplierPayment = {
      id: newId(),
      supplierId,
      amountCents,
      method: "cash",
      note,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, supplierPayments: [...data.supplierPayments, payment] });
    setNotice(`Cash payment of ${formatLkr(amountCents)} recorded for ${supplierId}.`);
    closeModal();
  }

  function saveDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const bankAccount = String(form.get("bankAccount") ?? "");
    const supplierValue = String(form.get("supplierId") ?? "");
    const amountCents = moneyInput(form, "amount");
    const slipReference = String(form.get("slipReference") ?? "").trim();
    if (
      !data.settings.bankAccounts.includes(bankAccount) ||
      amountCents === null ||
      amountCents <= 0 ||
      (supplierValue && !data.settings.suppliers.includes(supplierValue))
    ) {
      setNotice("Choose a configured bank account and enter a deposit amount greater than LKR 0.");
      return;
    }
    const deposit: BankDeposit = {
      id: newId(),
      bankAccount,
      amountCents,
      supplierId: supplierValue || null,
      slipReference,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, bankDeposits: [...data.bankDeposits, deposit] });
    setNotice(
      supplierValue
        ? `Deposit recorded once as cash out and as a ${supplierValue} supplier payment.`
        : "Bank deposit recorded once as cash out.",
    );
    closeModal();
  }

  function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const amountCents = moneyInput(form, "amount");
    const category = String(form.get("category") ?? "");
    if (amountCents === null || amountCents <= 0 || !EXPENSE_CATEGORIES.includes(category)) {
      setNotice("Choose an expense category and enter an amount greater than LKR 0.");
      return;
    }
    const expense: CashExpense = {
      id: newId(),
      amountCents,
      category,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, expenses: [...data.expenses, expense] });
    setNotice(`Cash expense recorded: ${formatLkr(amountCents)}.`);
    closeModal();
  }

  function closeBusinessDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = todayString();
    if (rejectIfDayClosed(date)) return;
    const form = new FormData(event.currentTarget);
    const openingCashCents = moneyInput(form, "openingCash");
    const countedCashCents = moneyInput(form, "countedCash");
    const varianceNote = String(form.get("varianceNote") ?? "").trim();
    if (openingCashCents === null || countedCashCents === null || openingCashCents < 0 || countedCashCents < 0) {
      setNotice("Enter a valid opening cash amount and physical cash count.");
      return;
    }
    const expectedCashCents = dailyCashExpectedCents(
      date,
      openingCashCents,
      data.sales,
      data.payments,
      data.supplierPayments,
      data.bankDeposits,
      data.expenses,
    );
    if (expectedCashCents !== countedCashCents && !varianceNote) {
      setNotice("Add a note explaining the cash shortage or excess before closing.");
      return;
    }
    const now = new Date().toISOString();
    const close: DayClose = {
      id: newId(),
      date,
      openingCashCents,
      expectedCashCents,
      countedCashCents,
      varianceNote,
      createdAt: now,
    };
    const statusEvent: DayStatusEvent = {
      id: newId(),
      date,
      status: "closed",
      reason: varianceNote || "Day closed by owner.",
      createdAt: now,
    };
    setData({
      ...data,
      dayCloses: [...data.dayCloses, close],
      dayStatusEvents: [...data.dayStatusEvents, statusEvent],
    });
    setNotice(
      expectedCashCents === countedCashCents
        ? `Day closed. Cash matches at ${formatLkr(countedCashCents)}.`
        : `Day closed with a ${formatLkr(countedCashCents - expectedCashCents)} variance.`,
    );
  }

  function reopenBusinessDay() {
    const date = todayString();
    if (lastDayStatus(data.dayStatusEvents, date) !== "closed") return;
    const reason = window.prompt("Why is this closed day being reopened? This will be recorded.");
    if (!reason?.trim()) {
      setNotice("A reason is required to reopen the day.");
      return;
    }
    const event: DayStatusEvent = {
      id: newId(),
      date,
      status: "reopened",
      reason: `Owner reopened: ${reason.trim()}`,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, dayStatusEvents: [...data.dayStatusEvents, event] });
    setNotice("Day reopened. The owner action and reason were recorded.");
  }

  const pageTitle = {
    today: label("today", language),
    sales: label("sales", language),
    customers: label("customers", language),
    purchases: label("purchases", language),
    winning: tx(language, "Winning tickets"),
    suppliers: tx(language, "Supplier accounts"),
    cash: tx(language, "Bank & day close"),
    reports: tx(language, "Reports"),
    settings: label("settings", language),
  }[view];

  const navItems: Array<{ id: View; title: string; icon: typeof LayoutDashboard }> = [
    { id: "today", title: label("today", language), icon: LayoutDashboard },
    { id: "sales", title: label("sales", language), icon: Ticket },
    { id: "customers", title: label("customers", language), icon: Users },
    { id: "purchases", title: label("purchases", language), icon: ShoppingBag },
    { id: "winning", title: tx(language, "Winning tickets"), icon: Ticket },
    { id: "suppliers", title: tx(language, "Supplier accounts"), icon: Landmark },
    { id: "cash", title: tx(language, "Bank & cash"), icon: Wallet },
    { id: "reports", title: tx(language, "Reports"), icon: FileSpreadsheet },
    { id: "settings", title: label("settings", language), icon: Settings2 },
  ];

  const modalTitle = {
    sale: label("newSale", language),
    purchase: label("addPurchase", language),
    return: "Record a return",
    payment: label("receivePayment", language),
    customer: "Add customer",
    winning: "Record a winning ticket",
    handover: "Record supplier handover",
    supplierOpening: "Set supplier opening balance",
    supplierPayment: "Record cash payment",
    deposit: "Record bank deposit",
    expense: "Record cash expense",
  };

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Ticket size={21} strokeWidth={2.4} /></div>
          <div><strong>TicketLedger</strong><span>{tx(language, "Lottery agent desk")}</span></div>
          <button className="mobile-close icon-button" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <div className="agency-picker">
          <div className="agency-avatar">A</div>
          <div><strong>{tx(language, "Lottery business")}</strong><span>{tx(language, "Saved on this computer")}</span></div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">{tx(language, "WORKSPACE")}</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navItems.map(({ id, title, icon: Icon }) => (
            <button key={id} onClick={() => navigate(id)} className={`nav-item ${view === id ? "nav-active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} /><span>{title}</span>
              {id === "customers" && totalCustomerDebt > 0 && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><CircleHelp size={17} /></div>
            <strong>{tx(language, "Getting started")}</strong>
            <span>{tx(language, "Add your suppliers and first ticket delivery to begin.")}</span>
            <button onClick={() => navigate("settings")}>{tx(language, "Set up workspace")} <ArrowUpRight size={14} /></button>
          </div>
          <div className="profile-row">
            <div className="profile-avatar">O</div>
            <div className="profile-copy"><strong>Desktop app</strong><span>Local computer</span></div>
            <ChevronDown size={15} />
          </div>
        </div>
      </aside>
      {mobileMenuOpen && <button className="sidebar-backdrop" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation" />}

      <section className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu"><Menu size={21} /></button>
          <div className="breadcrumb"><span>{tx(language, "Workspace")}</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
          <div className="topbar-actions">
            <div className="language-control">
              <Languages size={16} />
              <select aria-label="Screen language" value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
                <option value="en">English</option>
                <option value="si">සිංහල</option>
                <option value="ta">தமிழ்</option>
                <option value="both">English + Sinhala</option>
              </select>
            </div>
            <span className="preview-pill"><span /> {tx(language, "Offline desktop app")}</span>
          </div>
        </header>

        <div className="page-content">
          {view === "today" && (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow"><span className="eyebrow-line" /> {new Date().toLocaleDateString("en-LK", { weekday: "long", day: "numeric", month: "long" })}</div>
                  <h1>{tx(language, "Good day")}<span className="heading-period">.</span></h1>
                  <p className="page-subtitle">{tx(language, "A clear picture of your ticket business, all in one place.")}</p>
                </div>
                <div className="primary-actions">
                  <button className={buttonClass("secondary")} onClick={() => setModal("purchase")}><Plus size={17} /> {label("addPurchase", language)}</button>
                  <button className={buttonClass("primary")} onClick={() => setModal("sale")}><Plus size={18} /> {label("newSale", language)}</button>
                </div>
              </div>

              <div className="metric-grid">
                <MetricCard title={label("salesToday", language)} value={formatLkr(todaySales)} caption={`${data.sales.filter((sale) => localDateKey(sale.createdAt) === todayString()).length} sales recorded`} icon={ArrowUpRight} color="violet" />
                <MetricCard title={label("customerDebt", language)} value={formatLkr(totalCustomerDebt)} caption={`${data.customers.filter((customer) => balanceFor(data, customer.id) > 0).length} customers with a balance`} icon={Users} color="amber" />
                <MetricCard title={label("onHand", language)} value={String(activeDrawStock)} caption="Across recorded NLB and DLB draws" icon={Ticket} color="green" />
                <MetricCard title={label("cashIn", language)} value={formatLkr(todayCash)} caption="Sales paid + customer payments" icon={Banknote} color="blue" />
              </div>

              <div className="content-grid">
                <section className="panel sales-panel">
                  <div className="panel-heading">
                    <div><h2>{tx(language, "Recent sales")}</h2><p>{tx(language, "Your latest ticket activity")}</p></div>
                    <button className="text-link" onClick={() => navigate("sales")}>{tx(language, "View all")} <ArrowUpRight size={14} /></button>
                  </div>
                  {data.sales.length === 0 ? (
                    <EmptyState icon={Ticket} title="No sales recorded yet" detail="Once you receive tickets, your sales will appear here." action="Record your first sale" onAction={() => setModal("sale")} />
                  ) : (
                    <SalesTable data={data} sales={[...data.sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)} />
                  )}
                </section>
                <section className="panel glance-panel">
                  <div className="panel-heading"><div><h2>{tx(language, "At a glance")}</h2><p>{tx(language, "Balances that need your attention")}</p></div><BookOpen size={19} className="muted-icon" /></div>
                  {data.customers.filter((customer) => balanceFor(data, customer.id) > 0).length === 0 ? (
                    <div className="glance-empty"><div className="check-circle">✓</div><strong>{tx(language, "All clear for now")}</strong><span>{tx(language, "Customer balances will show here when credit is recorded.")}</span></div>
                  ) : data.customers.filter((customer) => balanceFor(data, customer.id) > 0).slice(0, 4).map((customer) => (
                    <button className="debt-row" key={customer.id} onClick={() => { setSelectedCustomer(customer.id); navigate("customers"); }}>
                      <div className="customer-avatar">{customer.name.slice(0, 1).toUpperCase()}</div>
                      <div className="debt-name"><strong>{customer.name}</strong><span>{customer.phone || "No phone added"}</span></div>
                      <strong className="debt-amount">{formatLkr(balanceFor(data, customer.id))}</strong>
                    </button>
                  ))}
                  <button className="glance-footer" onClick={() => navigate("customers")}>{tx(language, "Open customer accounts")} <ArrowUpRight size={14} /></button>
                </section>
              </div>

              <div className="bottom-grid">
                <section className="panel quick-panel">
                  <div className="panel-heading"><div><h2>{tx(language, "Quick actions")}</h2><p>{tx(language, "Common tasks, one tap away")}</p></div></div>
                  <div className="quick-actions">
                    <QuickAction icon={Ticket} title={label("newSale", language)} subtitle={tx(language, "Record tickets sold")} onClick={() => setModal("sale")} />
                    <QuickAction icon={ArrowDownLeft} title={label("receivePayment", language)} subtitle={tx(language, "Update a customer balance")} onClick={() => setModal("payment")} />
                    <QuickAction icon={ShoppingBag} title={label("addPurchase", language)} subtitle={tx(language, "Log a supplier delivery")} onClick={() => setModal("purchase")} />
                  </div>
                </section>
                <section className="tip-card">
                  <div className="tip-orb"><Clock3 size={20} /></div>
                  <div><span className="tip-label">{tx(language, "A SMALL TIP")}</span><h3>{tx(language, "Keep every delivery traceable.")}</h3><p>{tx(language, "Record the supplier, draw date and serial range when tickets arrive. It makes stock checks much easier.")}</p></div>
                </section>
              </div>
            </>
          )}

          {view === "sales" && (
            <PageSection
              eyebrow={tx(language, "DAILY RECORD")}
              title={tx(language, "Sales")}
              subtitle={tx(language, "Every ticket sold, with its payment status.")}
              action={<button className={buttonClass("primary")} onClick={() => setModal("sale")}><Plus size={17} /> {label("newSale", language)}</button>}
            >
              <section className="panel table-panel">
                {data.sales.length ? <SalesTable data={data} sales={[...data.sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt))} /> : <EmptyState icon={Ticket} title={tx(language, "No sales yet")} detail={tx(language, "Record a sale after adding tickets to stock.")} action={tx(language, "Record a sale")} onAction={() => setModal("sale")} />}
              </section>
            </PageSection>
          )}

          {view === "customers" && (
            <PageSection
              eyebrow={tx(language, "PEOPLE & CREDIT")}
              title={label("customers", language)}
              subtitle={tx(language, "See who owes what, record payments, and keep statements together.")}
              action={<button className={buttonClass("primary")} onClick={() => setModal("customer")}><Plus size={17} /> {tx(language, "Add customer")}</button>}
            >
              <div className="customer-toolbar">
                <div className="search-box"><Search size={17} /><input aria-label={tx(language, "Search name or phone")} placeholder={tx(language, "Search name or phone")} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
                <div className="balance-total"><span>{tx(language, "Total outstanding")}</span><strong>{formatLkr(totalCustomerDebt)}</strong></div>
              </div>
              {filteredCustomers.length === 0 ? (
                <section className="panel"><EmptyState icon={Users} title={tx(language, search ? "No matching customers" : "No customers added")} detail={tx(language, search ? "Try another name or phone number." : "Customers added during sales will also appear here.")} action={tx(language, "Add a customer")} onAction={() => setModal("customer")} /></section>
              ) : (
                <section className="panel customer-list">
                  <div className="list-header"><span>{tx(language, "CUSTOMER")}</span><span>{tx(language, "PHONE")}</span><span>{tx(language, "OPEN BALANCE")}</span><span>{tx(language, "ACTIONS")}</span></div>
                  {filteredCustomers.map((customer) => {
                    const balance = balanceFor(data, customer.id);
                    const lastSale = [...data.sales].reverse().find((sale) => sale.customerId === customer.id);
                    return (
                      <div className="customer-list-row" key={customer.id}>
                        <div className="customer-cell"><div className="customer-avatar">{customer.name.slice(0, 1).toUpperCase()}</div><div><strong>{customer.name}</strong><span>{lastSale ? `Last sale ${new Date(lastSale.createdAt).toLocaleDateString("en-LK")}` : "Opening balance"}</span></div></div>
                        <span className="phone-cell">{customer.phone || "—"}</span>
                        <strong className={balance > 0 ? "debt-amount" : balance < 0 ? "credit-amount" : "neutral-amount"}>{balance < 0 ? `Credit ${formatLkr(Math.abs(balance))}` : formatLkr(balance)}</strong>
                        <div className="row-actions">
                          <button className="small-action" onClick={() => { setSelectedCustomer(customer.id); setModal("payment"); }}>{tx(language, "Payment")}</button>
                          <button className="small-action" onClick={() => { setSelectedCustomer(customer.id); setModal("sale"); }}>{label("newSale", language)}</button>
                          <button className="small-action reminder-icon" title="WhatsApp reminder" aria-label={`WhatsApp reminder for ${customer.name}`} onClick={() => void sendCustomerReminder(customer, "whatsapp")}><MessageCircle size={14} /></button>
                          <button className="small-action reminder-icon" title="SMS reminder" aria-label={`SMS reminder for ${customer.name}`} onClick={() => void sendCustomerReminder(customer, "sms")}><MessageSquareText size={14} /></button>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}
              <div className="ledger-note"><BookOpen size={17} /><span>{tx(language, "Balances are calculated from sales, opening balances, and payments. They are not overwritten when a payment is recorded.")}</span></div>
            </PageSection>
          )}

          {view === "purchases" && (
            <PageSection
              eyebrow={tx(language, "TICKET STOCK")}
              title={tx(language, "Purchases & returns")}
              subtitle={tx(language, "Log deliveries from each supplier and record tickets returned.")}
              action={<div className="inline-actions"><button className={buttonClass("secondary")} onClick={() => setModal("return")}><ArrowUpRight size={16} /> {tx(language, "Record return")}</button><button className={buttonClass("primary")} onClick={() => setModal("purchase")}><Plus size={17} /> {label("addPurchase", language)}</button></div>}
            >
              {data.purchases.length === 0 ? (
                <section className="panel"><EmptyState icon={ShoppingBag} title={tx(language, "No deliveries recorded")} detail={tx(language, "Enter the actual supplier cost and serial range from the delivery. Values are not pre-filled.")} action={tx(language, "Add first delivery")} onAction={() => setModal("purchase")} /></section>
              ) : (
                <>
                  <div className="metric-grid purchase-metrics">
                    {LOTTERIES.map((lottery) => {
                      const drawDates = data.purchases.filter((purchase) => purchase.lottery === lottery).map((purchase) => purchase.drawDate).filter((date, index, all) => all.indexOf(date) === index);
                      const stock = drawDates.reduce((sum, date) => sum + inventorySummary(data.purchases, data.sales, data.returns, lottery, date).closing, 0);
                      return <MetricCard key={lottery} title={`${lottery} tickets on hand`} value={String(stock)} caption={`${drawDates.length} draw${drawDates.length === 1 ? "" : "s"} recorded`} icon={Ticket} color={lottery === "NLB" ? "violet" : "green"} />;
                    })}
                  </div>
                  <section className="panel table-panel"><PurchasesTable data={data} /></section>
                </>
              )}
            </PageSection>
          )}

          {view === "winning" && (
            <PageSection
              eyebrow={tx(language, "PRIZE CONTROL")}
              title={tx(language, "Winning tickets")}
              subtitle={tx(language, "Track each serial from receipt to confirmed credit. Unconfirmed tickets never reduce customer debt.")}
              action={<button className={buttonClass("primary")} onClick={() => setModal("winning")}><Plus size={17} /> {tx(language, "Record ticket")}</button>}
            >
              {data.settings.maxPrizeCents === null && (
                <div className="ledger-note warning-hint"><CircleHelp size={17} /><span>Set the maximum prize you accept in Settings before recording a winning ticket. No claim limit is assumed.</span><button className="text-link" onClick={() => navigate("settings")}>Open settings</button></div>
              )}
              {data.winningTickets.length === 0 ? (
                <section className="panel"><EmptyState icon={Ticket} title={tx(language, "No winning tickets recorded")} detail={tx(language, "Record the draw, ticket serial, customer, and confirmed prize amount.")} action={tx(language, "Record ticket")} onAction={() => setModal("winning")} /></section>
              ) : (
                <section className="panel table-panel">
                  <div className="table-scroll"><table className="data-table"><thead><tr><th>Ticket / customer</th><th>Draw</th><th>Prize</th><th>Status</th><th>Supplier receipt</th><th>Next action</th></tr></thead><tbody>
                    {[...data.winningTickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((ticket) => {
                      const customer = data.customers.find((item) => item.id === ticket.customerId);
                      return <tr key={ticket.id}>
                        <td><strong>{ticket.lottery} · {ticket.serial}</strong><small>{customer?.name ?? "Customer"} · {new Date(ticket.createdAt).toLocaleDateString("en-LK")}</small></td>
                        <td>{ticket.drawNumber}</td>
                        <td>{formatLkr(ticket.prizeCents)}</td>
                        <td><span className={`status-pill ${ticket.status === "credited" ? "status-paid" : "status-credit"}`}>{winningStatusLabel(ticket.status)}</span></td>
                        <td>{ticket.receiptReference ?? "—"}{ticket.receivedBy && <small>Received by {ticket.receivedBy}</small>}</td>
                        <td><div className="row-actions">
                          {ticket.status === "received" && <button className="small-action" onClick={() => { setSelectedTicketId(ticket.id); setModal("handover"); }}>Hand to supplier</button>}
                          {ticket.status === "referred_to_board" && <button className="small-action" onClick={() => markTicketHandedToBoard(ticket.id)}>Record board handover</button>}
                          {(ticket.status === "handed_to_supplier" || ticket.status === "handed_to_board") && <>
                            <button className="small-action" onClick={() => settleWinningTicket(ticket.id, "credited")}>Mark credited</button>
                            <button className="small-action" onClick={() => settleWinningTicket(ticket.id, "reimbursed")}>Mark reimbursed</button>
                          </>}
                          {["received", "referred_to_board", "handed_to_supplier", "handed_to_board"].includes(ticket.status) && <button className="small-action" onClick={() => {
                            if (rejectIfDayClosed()) return;
                            if (window.confirm("Mark this ticket as rejected? This records the rejection and does not apply its prize to the customer.")) {
                              setData({ ...data, winningTickets: data.winningTickets.map((item) => item.id === ticket.id ? { ...item, status: "rejected" } : item) });
                              setNotice("Ticket marked rejected; no customer or supplier credit was applied.");
                            }
                          }}>Reject</button>}
                        </div></td>
                      </tr>;
                    })}
                  </tbody></table></div>
                </section>
              )}
              <div className="ledger-note"><BookOpen size={17} /><span>{tx(language, "A prize only reduces a customer balance after supplier or board credit is confirmed. Large prizes above your configured limit are referred to the board.")}</span></div>
            </PageSection>
          )}

          {view === "suppliers" && (
            <PageSection
              eyebrow={tx(language, "SUPPLIER LEDGERS")}
              title={tx(language, "Supplier accounts")}
              subtitle={tx(language, "Balances are calculated from opening amounts, deliveries, returns, payments, deposits, and credited prizes.")}
              action={<div className="inline-actions"><button className={buttonClass("secondary")} onClick={() => setModal("supplierOpening")}>{tx(language, "Opening balance")}</button><button className={buttonClass("secondary")} onClick={() => setModal("supplierPayment")}><Banknote size={16} /> {tx(language, "Cash payment")}</button><button className={buttonClass("primary")} onClick={() => navigate("cash")}><Landmark size={16} /> {tx(language, "Bank deposit")}</button></div>}
            >
              {data.settings.suppliers.length === 0 ? (
                <section className="panel"><EmptyState icon={Landmark} title={tx(language, "No suppliers set up")} detail={tx(language, "Add your supplier names in Settings before recording supplier balances or payments.")} action={tx(language, "Open settings")} onAction={() => navigate("settings")} /></section>
              ) : (
                <>
                  <div className="supplier-account-grid">
                    {data.settings.suppliers.map((supplier) => {
                      const balance = supplierBalanceFor(data, supplier);
                      return <button key={supplier} className={`supplier-account-card ${supplier === (selectedSupplier || data.settings.suppliers[0]) ? "supplier-account-selected" : ""}`} onClick={() => setSelectedSupplier(supplier)}>
                        <span className="supplier-card-icon"><Landmark size={18} /></span><span className="supplier-card-name">{supplier}</span><strong>{formatLkr(Math.abs(balance))}</strong><small>{balance >= 0 ? "We owe this supplier" : "Supplier owes us"}</small>
                      </button>;
                    })}
                  </div>
                  {(() => {
                    const supplier = selectedSupplier && data.settings.suppliers.includes(selectedSupplier) ? selectedSupplier : data.settings.suppliers[0];
                    const rows = supplierLedgerRows(data, supplier);
                    let runningBalance = 0;
                    return <section className="panel supplier-ledger-panel">
                      <div className="panel-heading"><div><h2>{supplier} ledger</h2><p>Each line changes the running amount we owe.</p></div><strong className={supplierBalanceFor(data, supplier) < 0 ? "credit-amount" : "debt-amount"}>{supplierBalanceFor(data, supplier) < 0 ? "Supplier owes us " : "We owe "}{formatLkr(Math.abs(supplierBalanceFor(data, supplier)))}</strong></div>
                      {rows.length === 0 ? <EmptyState icon={BookOpen} title="No ledger entries yet" detail="Record an opening balance or a delivery to start this account." action="Set opening balance" onAction={() => setModal("supplierOpening")} /> :
                        <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Entry</th><th>Change</th><th>Balance</th></tr></thead><tbody>{rows.map((row) => {
                          runningBalance += row.changeCents;
                          return <tr key={row.id}><td>{new Date(row.date).toLocaleDateString("en-LK")}</td><td>{row.description}</td><td className={row.changeCents < 0 ? "credit-amount" : "debt-amount"}>{row.changeCents < 0 ? "−" : "+"}{formatLkr(Math.abs(row.changeCents))}</td><td><strong>{formatLkr(runningBalance)}</strong></td></tr>;
                        })}</tbody></table></div>}
                    </section>;
                  })()}
                  <div className="ledger-note"><CircleHelp size={17} /><span>Deposits linked to a supplier reduce that account once; they are not duplicated as separate payments. Winning tickets only count after they are marked credited.</span></div>
                </>
              )}
            </PageSection>
          )}

          {view === "cash" && (() => {
            const date = todayString();
            const todayClose = [...data.dayCloses].reverse().find((close) => close.date === date);
            const openingCash = todayClose?.openingCashCents ?? openingCashFor(data, date);
            const openingCashPreview = parseLkrToCents(cashOpeningInput) ?? openingCash;
            const expectedCash = openingCashPreview === null ? null : dailyCashExpectedCents(date, openingCashPreview, data.sales, data.payments, data.supplierPayments, data.bankDeposits, data.expenses);
            const isClosed = lastDayStatus(data.dayStatusEvents, date) === "closed";
            return <PageSection
              eyebrow={tx(language, "CASH CONTROL")}
              title={tx(language, "Bank & day close")}
              subtitle={tx(language, "Record deposits and expenses, then compare expected cash with the physical count.")}
              action={<div className="inline-actions"><button className={buttonClass("secondary")} onClick={() => setModal("expense")}>{tx(language, "Record expense")}</button><button className={buttonClass("primary")} onClick={() => setModal("deposit")}><Plus size={17} /> {tx(language, "Add deposit")}</button></div>}
            >
              <div className="metric-grid cash-metrics">
                <MetricCard title={tx(language, "Expected cash in hand")} value={todayClose ? formatLkr(todayClose.expectedCashCents) : expectedCash === null ? tx(language, "Set opening cash") : formatLkr(expectedCash)} caption={tx(language, "Opening + collected − outgoings")} icon={Wallet} color="green" />
                <MetricCard title={tx(language, "Bank deposits today")} value={formatLkr(data.bankDeposits.filter((deposit) => localDateKey(deposit.createdAt) === date).reduce((sum, deposit) => sum + deposit.amountCents, 0))} caption={tx(language, "Counted once as cash leaving")} icon={Landmark} color="blue" />
                <MetricCard title={tx(language, "Cash expenses today")} value={formatLkr(data.expenses.filter((expense) => localDateKey(expense.createdAt) === date).reduce((sum, expense) => sum + expense.amountCents, 0))} caption={tx(language, "Including prize change paid")} icon={ArrowUpRight} color="amber" />
                <MetricCard title={tx(language, "Bank accounts")} value={String(data.settings.bankAccounts.length)} caption={tx(language, "Configured in Settings")} icon={CreditCard} color="violet" />
              </div>
              {isClosed && todayClose ? (
                <section className="panel close-summary">
                  <div className="close-status"><div className="check-circle">✓</div><div><strong>{tx(language, "Day closed")}</strong><span>{new Date(todayClose.createdAt).toLocaleString("en-LK")}</span></div><button className={buttonClass("secondary")} onClick={reopenBusinessDay}>{tx(language, "Reopen day")}</button></div>
                  <div className="close-values"><div><span>Expected</span><strong>{formatLkr(todayClose.expectedCashCents)}</strong></div><div><span>Counted</span><strong>{formatLkr(todayClose.countedCashCents)}</strong></div><div><span>Difference</span><strong className={todayClose.countedCashCents === todayClose.expectedCashCents ? "credit-amount" : "debt-amount"}>{formatLkr(todayClose.countedCashCents - todayClose.expectedCashCents)}</strong></div></div>
                  {todayClose.varianceNote && <div className="field-hint"><CircleHelp size={15} /> {todayClose.varianceNote}</div>}
                </section>
              ) : (
                <form className="panel day-close-form" onSubmit={closeBusinessDay}>
                  <div className="panel-heading"><div><h2>{tx(language, "End-of-day cash count")}</h2><p>{new Date(`${date}T00:00:00`).toLocaleDateString("en-LK", { weekday: "long", day: "numeric", month: "long" })}</p></div><span className="status-pill status-credit">{tx(language, "Open")}</span></div>
                  <div className="close-input-grid">
                    <label className="field"><span>{tx(language, "Opening cash")} <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="openingCash" inputMode="decimal" value={cashOpeningInput || (openingCash === null ? "" : (openingCash / 100).toFixed(2))} onChange={(event) => setCashOpeningInput(event.target.value)} placeholder={tx(language, "Enter counted opening cash")} required /></div></label>
                    <div className="expected-preview"><span>Calculated expected cash</span><strong>{expectedCash === null ? "Enter opening cash" : formatLkr(expectedCash)}</strong></div>
                    <label className="field"><span>{tx(language, "Physical cash count")} <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="countedCash" inputMode="decimal" placeholder={tx(language, "Count the cash in hand")} required /></div></label>
                    <label className="field"><span>{tx(language, "Variance note")} <small>{tx(language, "Required if count differs")}</small></span><input name="varianceNote" placeholder={tx(language, "Explain any shortage or excess")} /></label>
                  </div>
                  <div className="field-hint"><CircleHelp size={15} /> Expected = opening cash + cash from sales and customer payments − supplier cash payments − deposits − expenses. A linked deposit reduces cash and the supplier balance once.</div>
                  <div className="form-footer"><span className="form-hint">{tx(language, "Closing locks today's sales, payments, deposits, and expenses. Reopening requires an owner reason.")}</span><button type="submit" className={buttonClass("primary")}>{tx(language, "Close business day")}</button></div>
                </form>
              )}
              <div className="cash-record-grid">
                <section className="panel settings-panel"><div className="panel-heading"><div><h2>Recent deposits</h2><p>Bank slip references and supplier allocation</p></div></div>{data.bankDeposits.length === 0 ? <p className="muted-copy">No bank deposits recorded.</p> : <div className="compact-record-list">{[...data.bankDeposits].reverse().slice(0, 6).map((deposit) => <div className="compact-record" key={deposit.id}><div><strong>{deposit.bankAccount}</strong><span>{deposit.supplierId ? `For ${deposit.supplierId}` : "Own account"}{deposit.slipReference ? ` · Slip ${deposit.slipReference}` : ""}</span></div><strong>{formatLkr(deposit.amountCents)}</strong></div>)}</div>}</section>
                <section className="panel settings-panel"><div className="panel-heading"><div><h2>Recent expenses</h2><p>Cash out including prize change paid</p></div></div>{data.expenses.length === 0 ? <p className="muted-copy">No cash expenses recorded.</p> : <div className="compact-record-list">{[...data.expenses].reverse().slice(0, 6).map((expense) => <div className="compact-record" key={expense.id}><div><strong>{expense.category}</strong><span>{new Date(expense.createdAt).toLocaleDateString("en-LK")}</span></div><strong>{formatLkr(expense.amountCents)}</strong></div>)}</div>}</section>
              </div>
              <section className="panel day-history-panel"><div className="panel-heading"><div><h2>Day-close history</h2><p>Close counts and owner reopen actions are retained.</p></div></div>{data.dayCloses.length === 0 ? <p className="muted-copy">No days closed yet.</p> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Opening</th><th>Expected</th><th>Counted</th><th>Variance</th><th>Reason</th></tr></thead><tbody>{[...data.dayCloses].reverse().map((close) => <tr key={close.id}><td>{close.date}</td><td>{formatLkr(close.openingCashCents)}</td><td>{formatLkr(close.expectedCashCents)}</td><td>{formatLkr(close.countedCashCents)}</td><td>{formatLkr(close.countedCashCents - close.expectedCashCents)}</td><td>{close.varianceNote || "—"}</td></tr>)}</tbody></table></div>}
                {data.dayStatusEvents.length > 0 && <div className="day-audit-list"><strong>Owner audit history</strong>{[...data.dayStatusEvents].reverse().map((event) => <div className="compact-record" key={event.id}><div><strong>{event.date} · {event.status === "closed" ? "Day closed" : "Day reopened"}</strong><span>{event.reason}</span></div><small>{new Date(event.createdAt).toLocaleString("en-LK")}</small></div>)}</div>}
              </section>
            </PageSection>;
          })()}

          {view === "reports" && (
            <PageSection
              eyebrow={tx(language, "BUSINESS SUMMARY")}
              title={tx(language, "Reports")}
              subtitle={tx(language, "Review ticket movement, customer credit, supplier debt, and estimated operating results.")}
              action={<div className="inline-actions report-actions"><button className={buttonClass("secondary")} onClick={() => window.print()}><Printer size={16} /> Save as PDF</button><button className={buttonClass("primary")} onClick={downloadReport}><FileSpreadsheet size={16} /> Export Excel / CSV</button></div>}
            >
              <div className="report-toolbar">
                <label className="field"><span>Report period</span><select value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value as ReportPeriod)}><option value="daily">Daily</option><option value="weekly">Weekly (7 days)</option><option value="monthly">Month to date</option></select></label>
                <label className="field"><span>Ending date</span><input type="date" value={reportEndDate} onChange={(event) => setReportEndDate(event.target.value)} /></label>
                <div className="report-date-label"><span>Selected dates</span><strong>{reportRange.from} — {reportRange.to}</strong></div>
              </div>
              <div className="printable-report">
                <div className="report-print-title"><h1>{tx(language, "Lottery Agent Business Report")}</h1><p>{reportRange.from} — {reportRange.to}</p></div>
                <div className="report-section-heading"><div><h2>{tx(language, "Ticket movement")}</h2><p>{tx(language, "Ticket counts cover recorded purchases through the selected period end.")}</p></div><span className="report-range-chip">{reportRange.from} – {reportRange.to}</span></div>
                <div className="metric-grid report-metrics">
                  <MetricCard title={tx(language, "Tickets bought")} value={String(reportSummary.ticketsBought)} caption={tx(language, "Received during this period")} icon={ShoppingBag} color="violet" />
                  <MetricCard title={tx(language, "Tickets sold")} value={String(reportSummary.ticketsSold)} caption={tx(language, "Sold during this period")} icon={Ticket} color="green" />
                  <MetricCard title={tx(language, "Tickets returned")} value={String(reportSummary.ticketsReturned)} caption={tx(language, "Returned during this period")} icon={ArrowUpRight} color="amber" />
                  <MetricCard title={tx(language, "Remaining stock")} value={String(reportSummary.ticketsClosing)} caption={`${tx(language, "Opening stock")}: ${reportSummary.ticketsOpening}`} icon={BookOpen} color="blue" />
                </div>
                <section className="panel report-breakdown">
                  <div className="panel-heading"><div><h2>{tx(language, "Sales, cash & operating result")}</h2><p>{tx(language, "Commission is shown separately; it is not added into the profit estimate.")}</p></div></div>
                  <div className="report-value-grid">
                    <ReportValue label={tx(language, "Ticket sales")} value={reportSummary.salesCents} />
                    <ReportValue label={tx(language, "Credit given")} value={reportSummary.creditGivenCents} />
                    <ReportValue label={tx(language, "Money collected")} value={reportSummary.moneyCollectedCents} />
                    <ReportValue label={tx(language, "Sold ticket cost")} value={reportSummary.ticketCostCents} />
                    <ReportValue label={tx(language, "Recorded commission")} value={reportSummary.commissionCents} />
                    <ReportValue label={tx(language, "Cash expenses")} value={reportSummary.expensesCents} />
                    <ReportValue label={tx(language, "Estimated operating result")} value={reportSummary.estimatedProfitCents} emphasis />
                    <ReportValue label={tx(language, "Current customer debt")} value={reportSummary.customerDebtCents} />
                    <ReportValue label={tx(language, "Current supplier debt")} value={reportSummary.supplierDebtCents} />
                  </div>
                  <div className="field-hint"><CircleHelp size={15} /> {tx(language, "Estimate formula: ticket sales − allocated cost of tickets sold − recorded expenses. Commission is separate because its accounting treatment has not been confirmed.")}</div>
                </section>
                <section className="panel report-breakdown"><div className="panel-heading"><div><h2>{tx(language, "Ticket counts by lottery")}</h2><p>{tx(language, "Transactions recorded within the selected period.")}</p></div></div>
                  <div className="table-scroll"><table className="data-table"><thead><tr><th>{tx(language, "Lottery")}</th><th>{tx(language, "Tickets bought")}</th><th>{tx(language, "Tickets sold")}</th><th>{tx(language, "Tickets returned")}</th><th>{tx(language, "Estimated stock remaining")}</th></tr></thead><tbody>{LOTTERIES.map((lottery) => {
                    const lotteryPurchases = data.purchases.filter((purchase) => purchase.lottery === lottery);
                    const bought = lotteryPurchases.filter((purchase) => localDateKey(purchase.createdAt) >= reportRange.from && localDateKey(purchase.createdAt) <= reportRange.to).reduce((sum, purchase) => sum + purchase.quantity, 0);
                    const sold = data.sales.filter((sale) => sale.lottery === lottery && localDateKey(sale.createdAt) >= reportRange.from && localDateKey(sale.createdAt) <= reportRange.to).reduce((sum, sale) => sum + sale.quantity, 0);
                    const returned = data.returns.filter((item) => {
                      const purchase = data.purchases.find((candidate) => candidate.id === item.purchaseId);
                      return purchase?.lottery === lottery && localDateKey(item.createdAt) >= reportRange.from && localDateKey(item.createdAt) <= reportRange.to;
                    }).reduce((sum, item) => sum + item.quantity, 0);
                    const stock = Math.max(0, lotteryPurchases.filter((purchase) => localDateKey(purchase.createdAt) <= reportRange.to).reduce((sum, purchase) => sum + purchase.quantity, 0)
                      - data.sales.filter((sale) => sale.lottery === lottery && localDateKey(sale.createdAt) <= reportRange.to).reduce((sum, sale) => sum + sale.quantity, 0)
                      - data.returns.filter((item) => {
                        const purchase = data.purchases.find((candidate) => candidate.id === item.purchaseId);
                        return purchase?.lottery === lottery && localDateKey(item.createdAt) <= reportRange.to;
                      }).reduce((sum, item) => sum + item.quantity, 0));
                    return <tr key={lottery}><td><span className={`lottery-tag lottery-${lottery.toLowerCase()}`}>{lottery}</span></td><td>{bought}</td><td>{sold}</td><td>{returned}</td><td>{stock}</td></tr>;
                  })}</tbody></table></div>
                </section>
              </div>
            </PageSection>
          )}

          {view === "settings" && (
            <PageSection eyebrow={tx(language, "WORKSPACE")} title={label("settings", language)} subtitle={tx(language, "Set your selling prices and record supplier terms only when confirmed.")}>
              <form className="settings-stack" onSubmit={saveSettings}>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>{tx(language, "Ticket selling price")}</h2><p>{tx(language, "Effective for new sales; old sales keep their recorded amount.")}</p></div><div className="settings-icon"><Ticket size={19} /></div></div>
                  <div className="price-fields">
                    {LOTTERIES.map((lottery) => <label className="field" key={lottery}><span>{lottery} selling price <small>LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input key={`${lottery}-${hydrated}`} name={`price-${lottery}`} inputMode="decimal" defaultValue={(data.settings.prices[lottery] / 100).toFixed(2)} aria-label={`${lottery} selling price`} required /></div></label>)}
                  </div>
                  <div className="field-hint"><CircleHelp size={15} /> {tx(language, "The current selling price starts at LKR 40 as you specified. Change it here when needed.")}</div>
                </section>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>{tx(language, "Suppliers & terms")}</h2><p>{tx(language, "Costs, commissions, and return cutoffs are not assumed.")}</p></div><div className="settings-icon"><Users size={19} /></div></div>
                  <div className="supplier-editor">
                    <label className="field"><span>{tx(language, "Add supplier")}</span><input name="newSupplier" placeholder={tx(language, "Supplier / higher agent name")} /></label>
                    <label className="field"><span>{tx(language, "Choose supplier to set terms")}</span><select name="termSupplier" defaultValue=""><option value="">{tx(language, "Select a supplier")}</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
                    <label className="field"><span>{tx(language, "Lottery")}</span><select name="termLottery" defaultValue="NLB"><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label>
                    <label className="field"><span>{tx(language, "Actual supplier cost")} <small>LKR {tx(language, "per ticket")}</small></span><div className="amount-field"><b>LKR</b><input name="termCost" inputMode="decimal" placeholder={tx(language, "Leave blank until confirmed")} /></div></label>
                    <label className="field"><span>{tx(language, "Commission")} <small>LKR {tx(language, "per ticket")}</small></span><div className="amount-field"><b>LKR</b><input name="termCommission" inputMode="decimal" placeholder={tx(language, "Leave blank until confirmed")} /></div></label>
                    <label className="field"><span>{tx(language, "Return cutoff")} <small>{tx(language, "Local time")}</small></span><input name="termCutoff" type="time" /></label>
                  </div>
                  {data.settings.suppliers.length > 0 && <div className="supplier-chips">{data.settings.suppliers.map((supplier) => <span className="supplier-chip" key={supplier}>{supplier}<small>{LOTTERIES.map((lottery) => {
                    const terms = data.settings.terms[`${supplier}::${lottery}`];
                    return `${lottery}: ${terms?.costCents === null || terms?.costCents === undefined ? "cost not set" : formatLkr(terms.costCents)}`;
                  }).join(" · ")}</small></span>)}</div>}
                  <div className="field-hint"><CircleHelp size={15} /> {tx(language, "Enter each supplier's actual terms after confirming them. A return without a configured cutoff asks you to confirm before recording.")}</div>
                </section>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>{tx(language, "Banks & prize limit")}</h2><p>{tx(language, "Configure accounts for deposits and the maximum prize you accept.")}</p></div><div className="settings-icon"><Landmark size={19} /></div></div>
                  <div className="supplier-editor">
                    <label className="field"><span>{tx(language, "Add bank account")}</span><input name="newBankAccount" placeholder={tx(language, "Bank and account name")} /></label>
                    <label className="field"><span>{tx(language, "Maximum prize accepted")} <small>LKR</small></span><div className="amount-field"><b>LKR</b><input key={`max-prize-${hydrated}`} name="maxPrize" inputMode="decimal" defaultValue={data.settings.maxPrizeCents === null ? "" : (data.settings.maxPrizeCents / 100).toFixed(2)} placeholder={tx(language, "Set before recording prizes")} /></div></label>
                  </div>
                  {data.settings.bankAccounts.length > 0 && <div className="supplier-chips">{data.settings.bankAccounts.map((account) => <span className="supplier-chip" key={account}>{account}<small>Available for deposit entries</small></span>)}</div>}
                  <div className="field-hint"><CircleHelp size={15} /> {tx(language, "Prizes above your limit are referred to the board. A winning ticket does not change customer or supplier balances until it is confirmed as credited.")}</div>
                </section>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>{tx(language, "Language")}</h2><p>{tx(language, "Choose English, Sinhala, Tamil, or English with Sinhala on the screen.")}</p></div><div className="settings-icon"><Languages size={19} /></div></div>
                  <div className="language-options">
                    {[["en", "English"], ["si", "සිංහල"], ["ta", "தமிழ்"], ["both", "English + Sinhala"]].map(([value, title]) => <button type="button" key={value} className={`language-option ${language === value ? "language-selected" : ""}`} onClick={() => setLanguage(value as Language)}>{title}{language === value && <span>Selected</span>}</button>)}
                  </div>
                </section>
                <div className="settings-footer"><span><CreditCard size={16} /> {tx(language, "Your data stays in a local SQLite database on this computer.")}</span><div className="inline-actions"><button type="button" className={buttonClass("secondary")} onClick={backupDatabase}>{tx(language, "Create backup")}</button><button type="submit" className={buttonClass("primary")}>{tx(language, "Save settings")}</button></div></div>
              </form>
            </PageSection>
          )}
        </div>
      </section>

      {modal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-heading"><div><span className="eyebrow">QUICK ENTRY</span><h2 id="modal-title">{modalTitle[modal]}</h2></div><button className="icon-button" onClick={closeModal} aria-label="Close"><X size={20} /></button></div>
            {modal === "sale" && <SaleForm data={data} selectedCustomer={selectedCustomer} onSubmit={saveSale} onCancel={closeModal} />}
            {modal === "purchase" && <PurchaseForm data={data} onSubmit={savePurchase} onCancel={closeModal} />}
            {modal === "return" && <ReturnForm data={data} onSubmit={saveReturn} onCancel={closeModal} />}
            {modal === "payment" && <PaymentForm data={data} selectedCustomer={selectedCustomer} onSubmit={savePayment} onCancel={closeModal} />}
            {modal === "customer" && <CustomerForm onSubmit={saveCustomer} onCancel={closeModal} />}
            {modal === "winning" && <WinningTicketForm data={data} onSubmit={saveWinningTicket} onCancel={closeModal} />}
            {modal === "handover" && <HandoverForm data={data} ticketId={selectedTicketId} onSubmit={saveHandover} onCancel={closeModal} />}
            {modal === "supplierOpening" && <SupplierOpeningForm data={data} selectedSupplier={selectedSupplier} onSubmit={saveSupplierOpening} onCancel={closeModal} />}
            {modal === "supplierPayment" && <SupplierPaymentForm data={data} selectedSupplier={selectedSupplier} onSubmit={saveSupplierPayment} onCancel={closeModal} />}
            {modal === "deposit" && <DepositForm data={data} onSubmit={saveDeposit} onCancel={closeModal} />}
            {modal === "expense" && <ExpenseForm onSubmit={saveExpense} onCancel={closeModal} />}
          </section>
        </div>
      )}

      {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={16} /></button></div>}
    </main>
  );
}

function MetricCard({ title, value, caption, icon: Icon, color }: { title: string; value: string; caption: string; icon: typeof Ticket; color: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{title}</span><div className={`metric-icon metric-${color}`}><Icon size={18} strokeWidth={1.9} /></div></div><strong className="metric-value">{value}</strong><span className="metric-caption">{caption}</span></article>;
}

function ReportValue({ label, value, emphasis = false }: { label: string; value: number; emphasis?: boolean }) {
  return <div className={`report-value ${emphasis ? "report-value-emphasis" : ""}`}><span>{label}</span><strong>{formatLkr(value)}</strong></div>;
}

function PageSection({ eyebrow, title, subtitle, action, children }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> {eyebrow}</div><h1>{title}<span className="heading-period">.</span></h1><p className="page-subtitle">{subtitle}</p></div>{action}</div>{children}</>;
}

function EmptyState({ icon: Icon, title, detail, action, onAction }: { icon: typeof Ticket; title: string; detail: string; action: string; onAction: () => void }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={22} /></div><strong>{title}</strong><p>{detail}</p><button className="text-link" onClick={onAction}>{action} <ArrowUpRight size={14} /></button></div>;
}

function QuickAction({ icon: Icon, title, subtitle, onClick }: { icon: typeof Ticket; title: string; subtitle: string; onClick: () => void }) {
  return <button className="quick-action" onClick={onClick}><div className="quick-icon"><Icon size={19} /></div><span><strong>{title}</strong><small>{subtitle}</small></span><ArrowUpRight size={16} className="quick-arrow" /></button>;
}

function SalesTable({ data, sales }: { data: AppData; sales: Sale[] }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Customer</th><th>Lottery / draw</th><th>Tickets</th><th>Sale total</th><th>Payment</th><th>Status</th></tr></thead><tbody>
    {sales.map((sale) => {
      const customer = data.customers.find((item) => item.id === sale.customerId);
      const due = saleOutstandingCents(sale, data.payments);
      const totalPaid = sale.totalCents - due;
      return <tr key={sale.id}><td><strong>{customer?.name ?? "Customer"}</strong><small>{new Date(sale.createdAt).toLocaleString("en-LK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></td><td><span className={`lottery-tag lottery-${sale.lottery.toLowerCase()}`}>{sale.lottery}</span><small>{new Date(`${sale.drawDate}T00:00:00`).toLocaleDateString("en-LK", { day: "numeric", month: "short", year: "numeric" })}</small></td><td>{sale.quantity}</td><td>{formatLkr(sale.totalCents)}</td><td>{formatLkr(totalPaid)}</td><td><span className={`status-pill ${due ? "status-credit" : "status-paid"}`}>{due ? `${formatLkr(due)} due` : "Paid"}</span></td></tr>;
    })}
  </tbody></table></div>;
}

function PurchasesTable({ data }: { data: AppData }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Supplier</th><th>Lottery / draw</th><th>Serial range</th><th>Received</th><th>Returned</th><th>On hand</th><th>Unit cost</th></tr></thead><tbody>
    {[...data.purchases].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((purchase) => {
      const returned = data.returns.filter((ticketReturn) => ticketReturn.purchaseId === purchase.id).reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);
      const onHand = availableForPurchase(data, purchase);
      return <tr key={purchase.id}><td><strong>{purchase.supplier}</strong><small>{new Date(purchase.createdAt).toLocaleDateString("en-LK")}</small></td><td><span className={`lottery-tag lottery-${purchase.lottery.toLowerCase()}`}>{purchase.lottery}</span><small>{new Date(`${purchase.drawDate}T00:00:00`).toLocaleDateString("en-LK", { day: "numeric", month: "short" })}</small></td><td>{purchase.serialStart || "—"}{purchase.serialEnd && purchase.serialEnd !== purchase.serialStart ? ` – ${purchase.serialEnd}` : ""}</td><td>{purchase.quantity}</td><td>{returned}</td><td><strong>{onHand}</strong></td><td>{purchase.unitCostCents === null ? "Not set" : formatLkr(purchase.unitCostCents)}</td></tr>;
    })}
  </tbody></table></div>;
}

function FormFooter({ onCancel }: { onCancel: () => void }) {
  return <div className="form-footer"><button type="button" className={buttonClass("quiet")} onClick={onCancel}>Cancel</button><button type="submit" className={buttonClass("primary")}>Save record</button></div>;
}

function SaleForm({ data, selectedCustomer, onSubmit, onCancel }: { data: AppData; selectedCustomer: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  const [lottery, setLottery] = useState<LotteryCode>("NLB");
  const [quantity, setQuantity] = useState("1");
  const [mode, setMode] = useState("paid");
  const customer = data.customers.find((item) => item.id === selectedCustomer);
  const [drawDate, setDrawDate] = useState(todayString());
  const stock = inventorySummary(data.purchases, data.sales, data.returns, lottery, drawDate).closing;
  const total = data.settings.prices[lottery] * (Number(quantity) || 0);
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Customer name</span><input name="customerName" list="customer-options" placeholder="Type or choose a customer" defaultValue={customer?.name} autoFocus required /><datalist id="customer-options">{data.customers.map((customer) => <option key={customer.id} value={customer.name} />)}</datalist></label>
    <label className="field"><span>Phone <small>Optional</small></span><input name="phone" inputMode="tel" placeholder="07X XXX XXXX" defaultValue={customer?.phone} /></label>
    <div className="field-row"><label className="field"><span>Lottery</span><select name="lottery" value={lottery} onChange={(event) => setLottery(event.target.value as LotteryCode)}><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label><label className="field"><span>Draw date</span><input name="drawDate" type="date" value={drawDate} onChange={(event) => setDrawDate(event.target.value)} required /></label></div>
    <div className="field-row"><label className="field"><span>Number of tickets</span><input name="quantity" type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></label><div className="stock-hint"><Ticket size={16} /><span>{stock} in stock for this draw</span></div></div>
    <div className="sale-total"><span>{quantity || 0} × {formatLkr(data.settings.prices[lottery])}</span><strong>{formatLkr(total)}</strong></div>
    <fieldset className="payment-choice"><legend>Payment</legend><div className="choice-grid"><label className={mode === "paid" ? "choice-selected" : ""}><input type="radio" name="paymentMode" value="paid" checked={mode === "paid"} onChange={() => setMode("paid")} /><span>Paid now</span></label><label className={mode === "partial" ? "choice-selected" : ""}><input type="radio" name="paymentMode" value="partial" checked={mode === "partial"} onChange={() => setMode("partial")} /><span>Part paid</span></label><label className={mode === "credit" ? "choice-selected" : ""}><input type="radio" name="paymentMode" value="credit" checked={mode === "credit"} onChange={() => setMode("credit")} /><span>Credit</span></label></div></fieldset>
    {mode === "partial" && <label className="field"><span>Paid now <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="paidNow" inputMode="decimal" placeholder="0.00" required /></div></label>}
    <div className="form-hint"><CreditCard size={15} /> Unpaid amounts are added to the customer balance.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function PurchaseForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Supplier / higher agent</span><input name="supplier" list="supplier-options" placeholder="Supplier name" autoFocus required /><datalist id="supplier-options">{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier} />)}</datalist></label>
    <div className="field-row"><label className="field"><span>Lottery</span><select name="lottery"><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label><label className="field"><span>Draw date</span><input name="drawDate" type="date" defaultValue={todayString()} required /></label></div>
    <label className="field"><span>Quantity received</span><input name="quantity" type="number" min="1" step="1" placeholder="Number of tickets" required /></label>
    <div className="field-row"><label className="field"><span>First serial <small>Optional</small></span><input name="serialStart" placeholder="Serial number" /></label><label className="field"><span>Last serial <small>Optional</small></span><input name="serialEnd" placeholder="Serial number" /></label></div>
    <label className="field"><span>Actual unit cost <small>LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input name="unitCost" inputMode="decimal" placeholder="Enter from supplier bill" required /></div></label>
    <div className="form-hint"><CircleHelp size={15} /> Record the cost shown on the bill. This value is never pre-filled.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function ReturnForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  const available = data.purchases.filter((purchase) => availableForPurchase(data, purchase) > 0);
  return <form className="entry-form" onSubmit={onSubmit}>
    {available.length === 0 ? <div className="form-empty">There are no unaccounted tickets available to return.</div> : <>
      <label className="field"><span>Delivery to return from</span><select name="purchaseId" required defaultValue=""><option value="" disabled>Select a supplier delivery</option>{available.map((purchase) => <option key={purchase.id} value={purchase.id}>{purchase.supplier} · {purchase.lottery} · {purchase.drawDate} · {availableForPurchase(data, purchase)} left</option>)}</select></label>
      <label className="field"><span>Quantity returned</span><input name="quantity" type="number" min="1" step="1" placeholder="Number of tickets" required /></label>
      <label className="field"><span>Serials returned <small>Optional</small></span><input name="serials" placeholder="Serials or range" /></label>
      <label className="field"><span>Received by</span><input name="receivedBy" placeholder="Name of receiving supplier/person" required /></label>
      <div className="form-hint warning-hint"><Clock3 size={15} /> Confirm the supplier's return cutoff first. If none is set, you will be asked to confirm before saving.</div>
    </>}
    <FormFooter onCancel={onCancel} />
  </form>;
}

function PaymentForm({ data, selectedCustomer, onSubmit, onCancel }: { data: AppData; selectedCustomer: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Customer</span><select name="customerId" defaultValue={selectedCustomer} required><option value="" disabled>Select a customer</option>{data.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {formatLkr(balanceFor(data, customer.id))}</option>)}</select></label>
    <label className="field"><span>Amount received <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="0.00" autoFocus required /></div></label>
    <div className="form-hint"><ArrowDownLeft size={15} /> Payment is applied to the oldest outstanding sale first. Any excess remains as customer credit.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function CustomerForm({ onSubmit, onCancel }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Customer name</span><input name="name" placeholder="Full name" autoFocus required /></label>
    <label className="field"><span>Phone <small>Optional</small></span><input name="phone" inputMode="tel" placeholder="07X XXX XXXX" /></label>
    <label className="field"><span>Credit limit <small>Optional · LKR</small></span><div className="amount-field"><b>LKR</b><input name="creditLimit" inputMode="decimal" placeholder="Leave blank for no limit" /></div></label>
    <label className="field"><span>Customer-specific commission <small>Optional · LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input name="commission" inputMode="decimal" placeholder="Leave blank until confirmed" /></div></label>
    <div className="field-row"><label className="field"><span>Opening balance <small>Optional · LKR</small></span><div className="amount-field"><b>LKR</b><input name="openingBalance" inputMode="decimal" placeholder="0.00" /></div></label><label className="field"><span>Balance direction</span><select name="openingDirection"><option value="owes">Customer owes</option><option value="credit">Customer credit</option></select></label></div>
    <div className="form-hint"><BookOpen size={15} /> Opening balances are recorded as ledger entries, not typed over later.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function WinningTicketForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    {data.settings.maxPrizeCents === null && <div className="form-hint warning-hint"><CircleHelp size={15} /> Configure the maximum accepted prize in Settings first.</div>}
    <div className="field-row"><label className="field"><span>Lottery</span><select name="lottery"><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label><label className="field"><span>Draw number</span><input name="drawNumber" placeholder="Draw identifier" required /></label></div>
    <label className="field"><span>Ticket serial</span><input name="serial" placeholder="Serial printed on ticket" required /></label>
    <label className="field"><span>Prize amount <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="prize" inputMode="decimal" placeholder="Confirmed prize amount" required /></div></label>
    <label className="field"><span>Customer</span><select name="customerId" defaultValue="" required><option value="" disabled>Select the customer who gave you the ticket</option>{data.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
    <div className="form-hint"><Ticket size={15} /> Duplicate lottery + draw + serial combinations are blocked. Above-limit prizes are referred to the board and do not create customer credit.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function HandoverForm({ data, ticketId, onSubmit, onCancel }: { data: AppData; ticketId: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  const ticket = data.winningTickets.find((item) => item.id === ticketId);
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Winning ticket</span><select name="ticketId" defaultValue={ticketId} required><option value="" disabled>Select a ticket</option>{data.winningTickets.filter((item) => item.status === "received").map((item) => <option key={item.id} value={item.id}>{item.lottery} · {item.drawNumber} · {item.serial} · {formatLkr(item.prizeCents)}</option>)}</select></label>
    {ticket && <div className="sale-total"><span>{ticket.lottery} · serial {ticket.serial}</span><strong>{formatLkr(ticket.prizeCents)}</strong></div>}
    <label className="field"><span>Supplier receiving ticket</span><select name="supplierId" defaultValue="" required><option value="" disabled>Choose supplier</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Supplier representative / signature confirmation</span><input name="receivedBy" placeholder="Name confirming receipt" required /></label>
    <label className="field"><span>Receipt reference <small>Optional</small></span><input name="receiptReference" placeholder="Leave blank to generate a receipt number" /></label>
    <div className="form-hint"><BookOpen size={15} /> Keep the supplier's signed receipt or photo with this reference. This ticket remains pending until credit is confirmed.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function SupplierOpeningForm({ data, selectedSupplier, onSubmit, onCancel }: { data: AppData; selectedSupplier: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Supplier</span><select name="supplierId" defaultValue={selectedSupplier || data.settings.suppliers[0] || ""} required><option value="" disabled>Choose supplier</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Agreed opening balance <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount agreed with supplier" required /></div></label>
    <label className="field"><span>Balance direction</span><select name="direction"><option value="we_owe">We owe the supplier</option><option value="they_owe">Supplier owes us</option></select></label>
    <div className="form-hint"><BookOpen size={15} /> Opening balances are added to the supplier ledger and are not overwritten by later transactions.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function SupplierPaymentForm({ data, selectedSupplier, onSubmit, onCancel }: { data: AppData; selectedSupplier: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Supplier</span><select name="supplierId" defaultValue={selectedSupplier || data.settings.suppliers[0] || ""} required><option value="" disabled>Choose supplier</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Cash paid <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount handed over" required /></div></label>
    <label className="field"><span>Receipt / note <small>Optional</small></span><input name="note" placeholder="Receipt number or payment note" /></label>
    <div className="form-hint"><Banknote size={15} /> Cash is removed from expected cash and from this supplier's balance once.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function DepositForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    {data.settings.bankAccounts.length === 0 && <div className="form-hint warning-hint"><CircleHelp size={15} /> Add a bank account in Settings before recording a deposit.</div>}
    <label className="field"><span>Bank account</span><select name="bankAccount" defaultValue="" required><option value="" disabled>Choose bank account</option>{data.settings.bankAccounts.map((account) => <option key={account} value={account}>{account}</option>)}</select></label>
    <label className="field"><span>Deposit amount <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount deposited" required /></div></label>
    <label className="field"><span>Supplier this deposit pays <small>Optional</small></span><select name="supplierId" defaultValue=""><option value="">Own account / no supplier payment</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Slip reference <small>Optional</small></span><input name="slipReference" placeholder="Bank slip number" /></label>
    <div className="form-hint"><Landmark size={15} /> A linked deposit reduces cash and the selected supplier balance once. It is not entered again as a separate payment.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function ExpenseForm({ onSubmit, onCancel }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Expense category</span><select name="category">{EXPENSE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
    <label className="field"><span>Cash amount <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount paid" required /></div></label>
    <div className="form-hint"><Wallet size={15} /> Expenses reduce the expected cash balance for today.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}
