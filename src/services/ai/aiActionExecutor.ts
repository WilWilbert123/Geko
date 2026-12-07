import { DeviceEventEmitter } from 'react-native';
import { format, isToday, addDays, addWeeks, addMonths } from 'date-fns';
import { getDb } from '../../database/sqlite';
import { uuidv4 } from '../../utils/uuid';
import { formatCurrency } from '../../utils/formatters';
import { getInstallmentImageUri } from '../../utils/installmentExtractor';
import { getGoalImageUri } from '../../utils/goalExtractor';
import { getBankTheme } from '../../utils/bankThemes';
import { getCanonicalBankKey } from '../../utils/cardExtractor';
import { findPresetByName } from '../../utils/cardPresets';
import { ChatMessage } from '../../types/ai';
import {
  parseTransactionsFromText,
  ParsedTransaction,
  normalizeAmount,
  detectBank,
  CATEGORY_KEYWORDS,
} from './engine/nlpTransactionParser';

const BANK_ALIASES: Record<string, string> = {
  gcash: 'GCash',
  'g-cash': 'GCash',
  'g cash': 'GCash',
  maya: 'Maya',
  paymaya: 'Maya',
  'pay-maya': 'Maya',
  'pay maya': 'Maya',
  gotyme: 'GoTyme',
  'go tyme': 'GoTyme',
  'go-tyme': 'GoTyme',
  'gotyme bank': 'GoTyme',
  maribank: 'MariBank',
  'mari bank': 'MariBank',
  'mari-bank': 'MariBank',
  seabank: 'SeaBank',
  'sea bank': 'SeaBank',
  'sea-bank': 'SeaBank',
  bdo: 'BDO',
  'bdo bank': 'BDO',
  'bdo unibank': 'BDO',
  bpi: 'BPI',
  'bpi bank': 'BPI',
  pnb: 'PNB',
  'pnb bank': 'PNB',
  unionbank: 'UnionBank',
  'union bank': 'UnionBank',
  ub: 'UnionBank',
  metrobank: 'Metrobank',
  'metro bank': 'Metrobank',
  rcbc: 'RCBC',
  'rcbc bank': 'RCBC',
  'security bank': 'Security Bank',
  securitybank: 'Security Bank',
  security: 'Security Bank',
  landbank: 'Landbank',
  'land bank': 'Landbank',
  eastwest: 'EastWest',
  'east west': 'EastWest',
  'eastwest bank': 'EastWest',
  chinabank: 'Chinabank',
  'china bank': 'Chinabank',
  cimb: 'CIMB Bank',
  'cimb bank': 'CIMB Bank',
  tonik: 'Tonik',
  'tonik bank': 'Tonik',
  ownbank: 'OwnBank',
  'own bank': 'OwnBank',
  komo: 'Komo',
  diskartech: 'DiskarTech',
  salmon: 'Salmon',
  uno: 'UNO Bank',
  'uno bank': 'UNO Bank',
  uniondigital: 'UnionDigital',
  'union digital': 'UnionDigital',
  ofbank: 'OFBank',
  netbank: 'Netbank',
  zed: 'Zed',
  wise: 'Wise',
  transferwise: 'Wise',
  grabpay: 'GrabPay',
  'grab pay': 'GrabPay',
  shopeepay: 'ShopeePay',
  'shopee pay': 'ShopeePay',
  shopee: 'ShopeePay',
  paypal: 'PayPal',
  'pay pal': 'PayPal',
  payoneer: 'Payoneer',
  hsbc: 'HSBC',
  'hsbc bank': 'HSBC',
  visa: 'Visa',
  mastercard: 'Mastercard',
  'physical cash': 'Physical Cash',
  cash: 'Cash',
  beep: 'Beep',
  'beep card': 'Beep',
  palawanpay: 'PalawanPay',
  'palawan pay': 'PalawanPay',
  banko: 'BanKo',
  'coins.ph': 'Coins.ph',
  coinsph: 'Coins.ph',
  cliqq: 'CLiQQ',
  autosweep: 'Autosweep',
  easytrip: 'Easytrip',
  smac: 'SMAC',
  citibank: 'Citibank',
  citi: 'Citibank',
  psbank: 'PSBank',
  'ps bank': 'PSBank',
  aub: 'AUB',
  maybank: 'Maybank',
  dbp: 'DBP',
};

export const normalizeBankName = (rawName: string): string => {
  const clean = rawName.trim().toLowerCase();
  if (BANK_ALIASES[clean]) return BANK_ALIASES[clean];
  const sortedKeys = Object.keys(BANK_ALIASES).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (key === 'cash' && clean.includes('gcash')) continue;
    const escaped = key.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    if (clean === key || new RegExp(`\\b${escaped}\\b`, 'i').test(clean)) {
      return BANK_ALIASES[key];
    }
  }
  const preset = findPresetByName(rawName);
  if (preset) return preset.shortName;
  return rawName
    .trim()
    .split(/\s+/)
    .map(w => (w.length <= 4 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
};

const findExistingCard = (allCards: any[], targetBank: string): any | null => {
  if (!targetBank || !allCards || allCards.length === 0) return null;
  const targetLower = targetBank.toLowerCase().trim();
  const targetKey = getCanonicalBankKey(targetBank);

  // 1. Exact case-insensitive match
  const exact = allCards.find((c: any) => (c.bankName || '').toLowerCase().trim() === targetLower);
  if (exact) return exact;

  // 2. Canonical key match (e.g. 'GCash' <-> 'GCash E-Wallet', 'Cash' <-> 'Physical Cash', 'GoTyme' <-> 'GoTyme Bank')
  if (targetKey) {
    const canonical = allCards.find((c: any) => getCanonicalBankKey(c.bankName) === targetKey);
    if (canonical) return canonical;
  }

  // 3. Word-boundary inclusion match (excluding cash vs gcash)
  if (targetKey === 'cash') {
    return (
      allCards.find((c: any) => {
        const n = (c.bankName || '').toLowerCase().trim();
        return n === 'cash' || n === 'physical cash';
      }) || null
    );
  }

  const escapedKey = (targetKey || targetLower).replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  const wordRegex = new RegExp(`\\b${escapedKey}\\b`, 'i');
  return allCards.find((c: any) => wordRegex.test(c.bankName || '')) || null;
};

const getBankStyle = (bankName: string) => {
  const theme = getBankTheme(bankName);
  const lower = bankName.toLowerCase();
  let type: 'EWALLET' | 'BANK' | 'CASH' = 'BANK';
  if (lower.includes('cash') && !lower.includes('gcash')) {
    type = 'CASH';
  } else if (
    lower.includes('gcash') ||
    lower.includes('maya') ||
    lower.includes('grabpay') ||
    lower.includes('shopee') ||
    lower.includes('paypal') ||
    lower.includes('payoneer') ||
    lower.includes('wise') ||
    lower.includes('palawan') ||
    lower.includes('coins')
  ) {
    type = 'EWALLET';
  }
  return {
    c1: theme.bg1,
    c2: theme.bg2,
    type,
    paymentNetwork: theme.network,
  };
};

const isTagalog = (text: string): boolean => {
  const lower = text.toLowerCase();
  return (
    lower.includes('bumili') ||
    lower.includes('bili') ||
    lower.includes('binili') ||
    lower.includes('gamit') ||
    lower.includes('gastos') ||
    lower.includes('gumastos') ||
    lower.includes('nagastos') ||
    lower.includes('nagbayad') ||
    lower.includes('bayad') ||
    lower.includes('kain') ||
    lower.includes('kumain') ||
    lower.includes('sweldo') ||
    lower.includes('sahod') ||
    lower.includes('utang') ||
    lower.includes('pautang') ||
    lower.includes('magkano') ||
    lower.includes('paano') ||
    lower.includes('pano') ||
    lower.includes('magdagdag') ||
    lower.includes('dagdag') ||
    lower.includes('maglagay') ||
    lower.includes('lagyan') ||
    lower.includes('hulugan') ||
    lower.includes('ipon') ||
    lower.includes('kotse') ||
    lower.includes('bahay') ||
    lower.includes('ko') ||
    lower.includes('ako') ||
    lower.includes('meron') ||
    lower.includes('nako') ||
    lower.includes('kailangan') ||
    lower.includes('sa') ||
    lower.includes('ng') ||
    lower.includes('bago') ||
    lower.includes('bagong') ||
    lower.includes('gawa') ||
    lower.includes('gumawa')
  );
};

// In-memory store for last deleted item to support Undo
let lastDeletedItem: { table: 'goals' | 'cards' | 'installments'; data: any } | null = null;

// In-memory store for pending transaction when the target card doesn't exist in the wallet yet
interface PendingMissingCardTx {
  bankName: string;
  transactions: ParsedTransaction[];
  isTagalog: boolean;
  timestamp: number;
}

let pendingMissingCardTx: PendingMissingCardTx | null = null;
let roastRotationIdx = 0;

export const clearPendingAIIntent = () => {
  pendingMissingCardTx = null;
};

const ALAK_REGEX = /\b(alak|beer|red\s*horse|redhorse|san\s*mig|san\s*miguel|pilsen|gin|ginebra|alfonso|emperador|empe|soju|tequila|whiskey|vodka|brandy|tanduay|mojito|smirnoff|mule|inuman|tagay|pulutan|liquor|alcohol)\b/i;
const COFFEE_REGEX = /\b(kape|coffee|coffe|coffie|kopi|starbucks|latte|espresso|americano|cappuccino|macchiato|frappe|iced\s*coffee|cafe|brew)\b/i;
const FOOD_ITEM_REGEX = /\b(pagkain|ulam|kain|kumain|lunch|dinner|breakfast|almusal|tanghalian|hapunan|merienda|snack|jollibee|mcdo|mcdonalds|fastfood|food|burger|pizza|chicken|kanin|chilis|chillis|mang\s*inasal|chowking|kfc|greenwich|shawarma|ramen|samgyup|buffet|tinapay|milktea)\b/i;

interface HabitStreakContext {
  foodStreakCount?: number;
  coffeeCount?: number;
  alakCount?: number;
}

/**
 * Generates a human Pinoy barkada follow-up reaction bubble after logging an expense
 */
const buildExpenseFollowUpRoast = (
  spentAmount: number,
  itemNote: string,
  previousBalance: number,
  remainingBalance: number,
  useTagalog: boolean,
  sameItemCount: number = 1,
  streaks?: HabitStreakContext
): string => {
  const idx = roastRotationIdx++;
  const remFormatted = formatCurrency(Math.max(0, remainingBalance));
  const spentFormatted = formatCurrency(spentAmount);
  const ratio = previousBalance > 0 ? spentAmount / previousBalance : 0;
  const isHeavySpend = spentAmount >= 500 || ratio >= 0.4 || remainingBalance <= 500;

  const isAlak = ALAK_REGEX.test(itemNote);
  const isCoffee = COFFEE_REGEX.test(itemNote);
  const isFood = !isAlak && !isCoffee && FOOD_ITEM_REGEX.test(itemNote);

  const alakCount = streaks?.alakCount || (isAlak ? 1 : 0);
  const coffeeCount = streaks?.coffeeCount || (isCoffee ? 1 : 0);
  const foodStreakCount = streaks?.foodStreakCount || (isFood ? 1 : 0);

  // 1. ALAK / BEER / INUMAN ROASTS ("boi parahubog kana tama na sun haha")
  if (isAlak) {
    const alakRoasts = [
      `Boi parahubog kana, tama na sun haha! 🍻💀 ${alakCount >= 2 ? `Nakaka-${alakCount}x ka nang bili ng alak/beer ngayong linggo ah, ` : ''}maawa ka naman sa atay at wallet mo boi!`,
      `Alak na naman (**${itemNote}** — **${spentFormatted}**)?! 🍺 Boi parahubog kana tama na sun haha! Ginawa mo nang tubig yang alak ah, **${remFormatted}** na lang natira oh! 😂`,
      `Huy boi parahubog kana talaga, tama na sun haha! 🍻😭 ${alakCount >= 3 ? `Pang-${alakCount} na tagay session mo na yan ngayong linggo! ` : ''}Tama kana kaka-inom boi, baka mag-dildil ka na ng asin nyan! 🧂😂`,
      `Tagay pa more boi (**${spentFormatted}** sa **${itemNote}**)! 🍺💀 Boi parahubog kana tama na sun haha! Maka-tagay akala mo anak ng Mayor o may-ari ng San Miguel ha! 😂`,
      `Arayyy mo boi, **${itemNote}** na naman?! 🍻 Boi parahubog kana, tama na sun haha! Mag-laylow ka muna sa alak boi bago sumuko yang atay at wallet mo! 😂`,
    ];
    return alakRoasts[idx % alakRoasts.length];
  }

  // 2. COFFEE / KAPE / STARBUCKS ROASTS ("tama kana kaka kape boi matigbak ka ngani sun")
  if (isCoffee) {
    const coffeeRoasts = [
      `Tama kana kaka kape boi, matigbak ka ngani sun! ☕💀 Nanginginig na laman-loob mo kakabili ng **${itemNote}** (**${spentFormatted}**) haha!`,
      `Huy **${itemNote}** na naman (**${spentFormatted}**)?! ☕ Tama kana kaka kape boi matigbak ka ngani sun! 😂 Tubig-tubig din boi baka mag-palpitate malala ka na nyan!`,
      `Puro ka kape boi${coffeeCount >= 2 ? ` (nakaka-${coffeeCount}x ka na!)` : ''}! ☕😭 Tama kana kaka kape boi matigbak ka ngani sun—di ka na nga makakatulog, dildil asin pa wallet mo haha!`,
      `Arayyy mo boi, kape na naman (**${spentFormatted}**)! ☕💀 Tama kana kaka kape boi matigbak ka ngani sun! Maka-kape akala mo anak ng CEO ng Starbucks ha, laylow muna! 😂`,
      `Kape pa more boi! ☕😂 Tama kana kaka kape boi matigbak ka ngani sun! Pang-ilang tasa mo na yan, pati yang natitirang **${remFormatted}** mo nanginginig na sa kaba haha!`,
    ];
    return coffeeRoasts[idx % coffeeRoasts.length];
  }

  // 3. FOOD STREAK ROASTS (When user buys 3+ or 5+ food items straight -> "bili ka naman ng alak boi puro ka nalang ganyan na pagkain alak naman haha")
  if (isFood && (foodStreakCount >= 3 || (isFood && idx % 3 === 0))) {
    const foodStreakRoasts = [
      `Bili ka naman ng alak boi, puro ka nalang ganyan na pagkain, alak naman haha! 🍻😂 ${foodStreakCount >= 2 ? `Nakaka-${foodStreakCount} straight na pagkain ka na oh!` : ''}`,
      `Huy puro **${itemNote}** at pagkain na lang binibili mo ah! 😂 Bili ka naman ng alak boi puro ka nalang ganyan na pagkain, alak naman paminsan-minsan haha! 🍺🦎`,
      `Lamon pa more boi (**${spentFormatted}** sa **${itemNote}**)! 😭 Bili ka naman ng alak boi puro ka nalang ganyan na pagkain, alak naman haha! Tama kana kakagastos boi! 🍻😂`,
      `Nakaka-${Math.max(3, foodStreakCount)} na bili ka na ng pagkain straight boi! 👀 Bili ka naman ng alak boi puro ka nalang ganyan na pagkain, alak naman haha! Tapos pag naubos yang **${remFormatted}** mo, dildil asin na naman! 😂`,
      `Puro lamon na lang nasa listahan mo boi (**${itemNote}**)! 😂 Bili ka naman ng alak boi puro ka nalang ganyan na pagkain, tagay at alak naman dyan haha! 🍻`,
    ];
    return foodStreakRoasts[idx % foodStreakRoasts.length];
  }

  if (!useTagalog) {
    const enRoasts = [
      `Sobrang gastos mo naman boi! 💀 **${spentFormatted}** on **${itemNote}**?! Too expensive—you have to lay low muna! Maka-gastos akala mo anak ng Mayor o CEO ha! Pag naubos yang **${remFormatted}** mo, dildil ka talaga ng asin nyan! 🧂😂`,
      `Tama kana kaka gastos, arayyy mo boi! 😭💸 **${spentFormatted}** for **${itemNote}**?! Bro you're spending like you're a CEO's kid! You only have **${remFormatted}** left—time to lay low before dildil asin era starts! 👔🧂`,
      `Maka-gastos akala mo anak ng Mayor ha! 🏛️💸 Sobrang gastos mo, anak ka ba ng CEO?! **${spentFormatted}** gone in one go for **${itemNote}**—lay low muna boi, **${remFormatted}** na lang natira oh! 😂🦎`,
      `Bro easy on the wallet! 💀 **${spentFormatted}** on **${itemNote}**?! Tama kana kakagastos boi, maka-gastos akala mo tagapagmana ng kumpanya ha! Lay low muna before your **${remFormatted}** disappears! 😂`,
      `Arayyy mo boi! 😭 **${spentFormatted}** just like that for **${itemNote}**?! You're spending like a billionaire's kid—lay low muna boi, baka dildil asin tayo before payday! 🧂💸`,
      `Whoa **${spentFormatted}** for **${itemNote}**! 👀 Sobrang gastos mo naman boi, anak ka ba ng CEO?! Keep that **${remFormatted}** safe and lay low on the spending spree! 😂`,
    ];
    return enRoasts[idx % enRoasts.length];
  }

  if (sameItemCount >= 2 && !isHeavySpend) {
    const repeatRoasts = [
      `Huy **${itemNote}** na naman (**${spentFormatted}**)?! 👀 Nakaka-${sameItemCount}x ka na nyan ah! Sobrang gastos mo naman boi—tama kana kaka gastos, arayyy mo boi! 😭 Maka-gastos akala mo anak ng Mayor o CEO ha, mag-laylow ka muna baka dildil ka talaga ng asin nyan! 🧂😂`,
      `Adik ka na ba sa **${itemNote}** boi?! 😂 Pang-${sameItemCount} mo na yan (**${spentFormatted}**)! Tama kana kakagastos arayyy mo boi, stockholder ka ba dyan o anak ng CEO?! Mag-laylow ka muna! 💸`,
      `Grabe suki ka na talaga ng **${itemNote}** (**${spentFormatted}**)! 👀 Maka-gastos akala mo anak ng Mayor ha, pang-${sameItemCount} na bili mo na yan boi—hinay-hinay baka dildil asin ang ending natin! 🧂😭`,
      `Na naman?! **${itemNote}** ulit (**${spentFormatted}**)?! 😭 Sobrang gastos mo naman boi, tama kana kakagastos! Mag-laylow ka muna bago umaray yang natitirang **${remFormatted}** mo! 😂`,
    ];
    return repeatRoasts[idx % repeatRoasts.length];
  }

  if (isHeavySpend) {
    const heavyRoasts = [
      `Sobrang gastos mo naman boi! 💀 **${spentFormatted}** para sa **${itemNote}**?! Too expensive, mag-laylow ka muna! Tama kana kaka gastos arayyy mo boi—**${remFormatted}** na lang natira oh, dildil ka talaga ng asin nyan! 🧂😭`,
      `Maka-gastos akala mo anak ng Mayor ha! 🏛️💸 Sobrang gastos mo, anak ka ba ng CEO?! 👔🔥 **${spentFormatted}** agad sa **${itemNote}**—tama kana kaka gastos arayyy mo boi! Pag naubos yang **${remFormatted}** mo, dildil ka talaga ng asin nyan! 🧂😂`,
      `Tama kana kaka gastos, arayyy mo boi! 😭💸 Grabe yung **${spentFormatted}** sa **${itemNote}**, sobrang gastos mo naman boi! Maka-gastos akala mo anak ng Mayor o anak ng CEO ha—mag-laylow ka muna bago ka mag-dildil ng asin! 🧂🦎`,
      `Sobrang gastos mo, anak ka ba ng CEO?! 👔💀 **${spentFormatted}** sa isang bagsakan para sa **${itemNote}**! Maka-gastos akala mo anak ng Mayor ha—**${remFormatted}** na lang natira boi, mag-laylow ka na kung ayaw mong mag-dildil ng asin hanggang next cutoff! 🧂😂`,
      `Arayyy mo boi! 😭 **${spentFormatted}** agad nawala para sa **${itemNote}**?! Maka-gastos ka akala mo may sariling bangko ha! **${remFormatted}** na lang natira oh, mag-laylow ka muna boi baka dildil asin tayo bukas! 🧂💀`,
      `Huy boi preno-preno din! 🛑 **${spentFormatted}** sa **${itemNote}**?! Sobrang gastos mo naman boi, tagapagmana ka ba ng hacienda?! Tama kana kakagastos, **${remFormatted}** na lang laman ng wallet mo oh! 😂💸`,
      `Grabe naman yang **${spentFormatted}** sa **${itemNote}** boi! 🤯 Maka-gastos akala mo anak ng Congressman o Mayor ha! Tama kana kakagastos arayyy mo boi—pag yang **${remFormatted}** naubos pa, tubig at asin na lang ulam natin! 🧂😭`,
      `Waldas pa more boi! 💸 **${spentFormatted}** para sa **${itemNote}**?! Sobrang gastos mo, anak ka ba ng CEO?! Humihingi na ng saklolo yang **${remFormatted}** mo boi, laylow muna sa gastos! 😂`,
      `Nako po, arayyy mo talaga boi! 😭 **${spentFormatted}** sa **${itemNote}**?! Parang barya lang sayo ang libo ah, maka-gastos akala mo anak ng Mayor! Mag-laylow ka na boi, **${remFormatted}** na lang natitira! 🧂`,
      `Tignan mo ginawa mo sa balance mo boi, **${remFormatted}** na lang natira dahil sa **${spentFormatted}** na **${itemNote}**! 💀 Sobrang gastos mo naman boi, tama kana kakagastos—dildil ka talaga ng asin nyan pag di ka pa nag-laylow! 😂`,
      `Galante natin ngayon ah, **${spentFormatted}** sa **${itemNote}**! 👔 Maka-gastos akala mo anak ng CEO na may unli-allowance ha! Arayyy mo boi, bantayan mo yang **${remFormatted}** mo at mag-laylow ka muna! 😭💸`,
      `Boi umiiyak na wallet mo oh! 😭 **${spentFormatted}** ba naman sa **${itemNote}**?! Tama kana kakagastos arayyy mo boi, pag di ka nag-laylow ngayon, skyflakes at asin na lang tayo hanggang 15th/30th! 🧂😂`,
      `Ano to boi, milyonaryo vibes?! 💀 **${spentFormatted}** sa **${itemNote}** tapos **${remFormatted}** na lang natira! Sobrang gastos mo naman boi, maka-gastos akala mo anak ng Mayor—preno at laylow na muna! 🛑😂`,
      `Aray ko po boi! 💸 **${spentFormatted}** isang swipe lang sa **${itemNote}**?! Tama kana kakagastos boi, anak ka ba ng CEO?! Pag naubos yang **${remFormatted}** mo, dildil ka talaga ng asin nyan haha! 🧂😭`,
      `Hala sige gastos pa boi! 😂 **${spentFormatted}** para sa **${itemNote}**—sobrang gastos mo talaga! Maka-gastos akala mo di nauubusan ng pera ha, **${remFormatted}** na lang yan kaya mag-laylow ka na! 🦎💸`,
    ];
    return heavyRoasts[idx % heavyRoasts.length];
  }

  const moderateRoasts = [
    `Bili na naman ng **${itemNote}** (**${spentFormatted}**)! 👀 Tama kana kaka gastos, arayyy mo boi! Maka-gastos akala mo anak ng Mayor ha—mag-laylow ka muna boi baka dildil ka talaga ng asin nyan! 🧂😂`,
    `Sobrang gastos mo naman boi! 💸 Anak ka ba ng CEO at panay waldas tayo sa **${itemNote}** (**${spentFormatted}**)?! 👔 Tama kana kaka gastos arayyy mo boi, laylow muna bago umiyak wallet mo! 😭🦎`,
    `Arayyy mo boi, nabawasan na naman ng **${spentFormatted}** para sa **${itemNote}**! 😭 Maka-gastos akala mo anak ng Mayor o CEO ha—hinay-hinay at laylow muna boi, baka dildil ka talaga ng asin nyan bago mag-payday! 🧂😂`,
    `Isa na namang gastos sa **${itemNote}** (**${spentFormatted}**)! 👀 Tama kana kakagastos boi, maka-gastos akala mo may pinatagong kayamanan ha! Laylow muna para di maubos yang **${remFormatted}** mo! 😂`,
    `Kaka-"deserve ko to" mo sa **${itemNote}** (**${spentFormatted}**), baka dildil asin tayo sa katapusan boi! 🧂😭 Sobrang gastos mo naman, tama kana kakagastos arayyy mo boi!`,
    `Bawas na naman ng **${spentFormatted}** sa **${itemNote}**! 💸 Maka-gastos akala mo anak ng CEO ha—hinay-hinay lang boi, alagaan mo yang natitirang **${remFormatted}** mo! 😂`,
    `Huy boi, nakikita ko yang **${spentFormatted}** sa **${itemNote}** ha! 👀 Sobrang gastos mo naman, tama kana kakagastos boi! Mag-laylow ka muna bago magtampo yang wallet mo! 😭`,
    `Panay labas ng pera ah—**${spentFormatted}** para sa **${itemNote}**! 😂 Anak ka ba ng Mayor boi?! Tama kana kakagastos arayyy mo boi, ipon-ipon din pag may time! 💸`,
    `Sarap gumastos sa **${itemNote}** (**${spentFormatted}**) no? 😂 Pero arayyy mo boi pag dating ng petsa de peligro! Maka-gastos akala mo anak ng CEO ha, laylow muna tayo! 🧂`,
    `Unti-unting nauubos sa pa-**${spentFormatted}** mo sa **${itemNote}** oh! 💀 Sobrang gastos mo naman boi, tama kana kakagastos—mag-laylow ka muna kung ayaw mong mag-dildil ng asin nyan! 😂`,
    `Waldas cutie na naman ng **${spentFormatted}** sa **${itemNote}**! 😭 Maka-gastos akala mo anak ng Mayor o senador ha! Preno muna boi, ingatan yang **${remFormatted}**! 🛑😂`,
    `Arayyy mo boi! **${spentFormatted}** na naman lumipad para sa **${itemNote}**! 💸 Sobrang gastos mo, anak ka ba ng CEO?! Tama kana kakagastos boi, laylow mode na! 😂🦎`,
  ];
  return moderateRoasts[idx % moderateRoasts.length];
};

export const processAIIntent = async (
  input: string,
  chatHistory: ChatMessage[] = []
): Promise<{ executed: boolean; message?: string; followUpMessage?: string }> => {
  const text = input.trim();
  const lower = text.toLowerCase();
  const db = getDb();
  const tagalog = isTagalog(text);

  const isQuestionOrTutorial =
    lower.includes('?') ||
    lower.startsWith('how') ||
    lower.startsWith('paano') ||
    lower.startsWith('pano') ||
    lower.includes('how to') ||
    lower.includes('how do') ||
    lower.includes('paano mag') ||
    lower.includes('pano mag') ||
    lower.includes('tutorial') ||
    lower.includes('guide') ||
    lower.includes('who') ||
    lower.includes('sino') ||
    lower.includes('magkano') ||
    lower.includes('what is');

  // ── 0. RESET / CLEAR DATA INTENT ──────────────────────────────
  if (
    lower.includes('reset data') ||
    lower.includes('clear data') ||
    lower.includes('clear records') ||
    lower.includes('reset all') ||
    lower.includes('clear all') ||
    lower.includes('burahin lahat') ||
    lower.includes('fresh start')
  ) {
    try {
      await db.execute('DELETE FROM cards');
      await db.execute('DELETE FROM transactions');
      await db.execute('DELETE FROM goals');
      await db.execute('DELETE FROM installments');
      await db.execute('DELETE FROM budgets');

      lastDeletedItem = null;
      pendingMissingCardTx = null;

      DeviceEventEmitter.emit('transactions_updated');
      DeviceEventEmitter.emit('cards_updated');
      DeviceEventEmitter.emit('goals_updated');
      DeviceEventEmitter.emit('installments_updated');

      return {
        executed: true,
        message: tagalog
          ? '🧹 Na-reset at na-clear na ang lahat ng records! Fresh slate na si Geko para sa mga bagong accounts, goals, at transactions mo.'
          : '🧹 Cleared all records! Geko is now starting fresh with a clean slate for your accounts, goals, and transactions.',
      };
    } catch (e) {
      console.error('Failed to reset data:', e);
    }
  }

  // ── 0.2. RESOLVE PENDING MISSING CARD STARTING BALANCE ─────────
  // When user previously tried to log a transaction on a card that wasn't in their wallet yet
  // (e.g. "bumili ako ng jollibee gamit gcash 200") and Geko AI asked:
  // "How much will be the starting balance of your GCash?" -> User replies: "its 1000" or "1000"
  if (pendingMissingCardTx) {
    const isCancel = /^(?:cancel|wag\s*na|huwag\s*na|never\s*mind|stop|abort|skip)$/i.test(lower);
    if (isCancel) {
      const cancelledBank = pendingMissingCardTx.bankName;
      const useTag = pendingMissingCardTx.isTagalog || tagalog;
      pendingMissingCardTx = null;
      return {
        executed: true,
        message: useTag
          ? `✖️ Na-cancel ang pag-add ng **${cancelledBank}** card at transaction.`
          : `✖️ Cancelled adding **${cancelledBank}** card and pending transaction.`,
      };
    }

    const hasNewExpenseVerb = /\b(bumili|bili|binili|bought|spent|spend|gastos|gumastos|nagastos|nagbayad|bayad|paid|kain|kumain|order|nag-order|ordered|transfer|nagtransfer|lipat|withdraw|nagwithdraw)\b/i.test(
      lower
    );
    const hasOtherFeatureIntent = /\b(goal|layunin|installment|hulugan|debt|utang|pautang|owe|owes|lent|delete|remove|burahin|undo)\b/i.test(
      lower
    );
    const mentionedBankInReply = detectBank(text);
    const isDifferentBankMentioned =
      mentionedBankInReply &&
      getCanonicalBankKey(mentionedBankInReply) !== getCanonicalBankKey(pendingMissingCardTx.bankName);

    const hasNumericReply = /\d/.test(text);

    if (
      hasNumericReply &&
      !isQuestionOrTutorial &&
      !hasNewExpenseVerb &&
      !hasOtherFeatureIntent &&
      !isDifferentBankMentioned
    ) {
      const startingBalance = normalizeAmount(text);
      const pending = pendingMissingCardTx;
      const bankName = pending.bankName;
      const useTag = pending.isTagalog || tagalog;
      const style = getBankStyle(bankName);

      let totalExpense = 0;
      let totalIncome = 0;
      for (const t of pending.transactions) {
        if (t.type === 'income') {
          totalIncome += t.amount;
        } else {
          totalExpense += t.amount;
        }
      }

      const finalBalance = startingBalance + totalIncome - totalExpense;
      const now = Date.now();

      try {
        // Check if card was somehow created in the meantime
        const allCardsRes = await db.execute('SELECT * FROM cards');
        const allCards = allCardsRes.rows?._array || [];
        const existing = findExistingCard(allCards, bankName);

        if (existing) {
          await db.execute('UPDATE cards SET balance = ? WHERE id = ?', [finalBalance, existing.id]);
        } else {
          const cardId = uuidv4();
          const cardNum = style.type === 'CASH' ? 'CASH' : `**** ${Math.floor(1000 + Math.random() * 9000)}`;
          await db.execute(
            'INSERT INTO cards (id, bankName, balance, color1, color2, cardNumber, budget, type, paymentNetwork) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [cardId, bankName, finalBalance, style.c1, style.c2, cardNum, 0, style.type, style.paymentNetwork || 'MASTERCARD']
          );
        }

        if (startingBalance > 0) {
          await db.execute(
            'INSERT INTO transactions (id, amount, date, categoryId, type, note, bankName) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [uuidv4(), startingBalance, now - 1000, 'Deposit', 'income', `Initial Deposit`, bankName]
          );
        }

        for (const item of pending.transactions) {
          await db.execute(
            'INSERT INTO transactions (id, amount, date, categoryId, type, note, bankName) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [uuidv4(), item.amount, now, item.categoryId, item.type === 'income' ? 'income' : 'expense', item.note, bankName]
          );
        }

        pendingMissingCardTx = null;
        DeviceEventEmitter.emit('transactions_updated');
        DeviceEventEmitter.emit('cards_updated');

        if (pending.transactions.length === 0) {
          return {
            executed: true,
            message: useTag
              ? `💳 Naisagawa na! Na-create ang **${bankName}** account na may panimulang balance na **${formatCurrency(finalBalance)}**.`
              : `💳 Success! Created **${bankName}** account with **${formatCurrency(finalBalance)}** balance.`,
          };
        }

        const notesLabel = pending.transactions.map(t => `${t.note} (${t.categoryId})`).join(', ');
        const notesShort = pending.transactions.map(t => t.note).join(', ');

        if (totalExpense > 0 && totalIncome === 0) {
          const followUp = buildExpenseFollowUpRoast(
            totalExpense,
            notesShort,
            startingBalance,
            finalBalance,
            useTag,
            1
          );
          return {
            executed: true,
            message: useTag
              ? `✓ Na-create na ang iyong bagong **${bankName}** card (Starting Balance: **${formatCurrency(startingBalance)}**) at na-record na ang **${notesShort}** worth **${formatCurrency(totalExpense)}**!\n\n• Starting Balance: **${formatCurrency(startingBalance)}**\n• Bawas (${notesLabel}): **-${formatCurrency(totalExpense)}**\n• Natitirang balance sa **${bankName}**: **${formatCurrency(finalBalance)}**`
              : `✓ Created your new **${bankName}** card (Starting Balance: **${formatCurrency(startingBalance)}**) and recorded **${notesShort}** worth **${formatCurrency(totalExpense)}**!\n\n• Starting Balance: **${formatCurrency(startingBalance)}**\n• Deducted (${notesLabel}): **-${formatCurrency(totalExpense)}**\n• New **${bankName}** balance: **${formatCurrency(finalBalance)}**`,
            followUpMessage: followUp,
          };
        } else {
          return {
            executed: true,
            message: useTag
              ? `✓ Na-create na ang iyong bagong **${bankName}** card (Starting Balance: **${formatCurrency(startingBalance)}**) at na-record na ang **${notesShort}** worth **+${formatCurrency(totalIncome)}**!\n\n• Starting Balance: **${formatCurrency(startingBalance)}**\n• Dagdag (${notesLabel}): **+${formatCurrency(totalIncome)}**\n• Bagong balance sa **${bankName}**: **${formatCurrency(finalBalance)}**`
              : `✓ Created your new **${bankName}** card (Starting Balance: **${formatCurrency(startingBalance)}**) and recorded **${notesShort}** worth **+${formatCurrency(totalIncome)}**!\n\n• Starting Balance: **${formatCurrency(startingBalance)}**\n• Added (${notesLabel}): **+${formatCurrency(totalIncome)}**\n• New **${bankName}** balance: **${formatCurrency(finalBalance)}**`,
          };
        }
      } catch (e) {
        console.error('Failed to resolve pending missing card transaction:', e);
      }
    } else {
      // User issued a different command or question; clear old pending state and process the new message
      pendingMissingCardTx = null;
    }
  }

  // ── 0.5. UNDO INTENT ───────────────────────────────────────────
  if (
    lower === 'undo' ||
    lower.includes('i-undo') ||
    lower.includes('undo delete') ||
    lower.includes('undo remove') ||
    lower.includes('ibalik') ||
    lower.includes('restore')
  ) {
    if (lastDeletedItem) {
      try {
        const item = lastDeletedItem;
        if (item.table === 'goals') {
          const g = item.data;
          await db.execute(
            'INSERT INTO goals (id, title, current, target, targetDate, iconName, imageUrl) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [g.id, g.title, g.current, g.target, g.targetDate || 'Dec 2026', g.iconName || 'Target', g.imageUrl || null]
          );
          DeviceEventEmitter.emit('goals_updated');
          lastDeletedItem = null;
          return {
            executed: true,
            message: tagalog
              ? `↩️ Na-undo na! Naibalik ang **${g.title}** goal.`
              : `↩️ Undo successful! Restored the **${g.title}** goal.`,
          };
        } else if (item.table === 'cards') {
          const c = item.data;
          await db.execute(
            'INSERT INTO cards (id, bankName, balance, color1, color2, cardNumber, type) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [c.id, c.bankName, c.balance, c.color1, c.color2, c.cardNumber, c.type]
          );
          DeviceEventEmitter.emit('transactions_updated');
          lastDeletedItem = null;
          return {
            executed: true,
            message: tagalog
              ? `↩️ Na-undo na! Naibalik ang **${c.bankName}** account.`
              : `↩️ Undo successful! Restored the **${c.bankName}** account.`,
          };
        } else if (item.table === 'installments') {
          const inst = item.data;
          await db.execute(
            'INSERT INTO installments (id, title, totalAmount, monthlyAmount, totalMonths, paidMonths, startDate, nextCutoff, status, imageUrl) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [inst.id, inst.title, inst.totalAmount, inst.monthlyAmount, inst.totalMonths, inst.paidMonths, inst.startDate, inst.nextCutoff, inst.status, inst.imageUrl || null]
          );
          DeviceEventEmitter.emit('installments_updated');
          lastDeletedItem = null;
          return {
            executed: true,
            message: tagalog
              ? `↩️ Na-undo na! Naibalik ang **${inst.title}** installment.`
              : `↩️ Undo successful! Restored the **${inst.title}** installment.`,
          };
        }
      } catch (e) {
        console.error('Failed to undo deletion:', e);
      }
    }
    return {
      executed: true,
      message: tagalog
        ? '↩️ Walang item na pwedeng i-undo.'
        : '↩️ No recent deletion to undo.',
    };
  }

  // ── 0.55. HUMAN BARKADA BANTER & CONVERSATIONAL REACTIONS ──────
  // Handles natural follow-up replies from the user like:
  // "ah talaga ba" -> "Oo talaga talaga!"
  // "weh", "di nga", "grabe ka naman", "oo na", "sorry na", "parahubog", "matigbak", etc.
  const cleanBanter = lower.replace(/[?!.,]/g, '').trim();
  const isTalagaBa =
    cleanBanter === 'ah talaga ba' ||
    cleanBanter === 'talaga ba' ||
    cleanBanter === 'ah talaga' ||
    cleanBanter === 'talaga lang' ||
    cleanBanter === 'talaga lang ha' ||
    cleanBanter === 'talaga' ||
    cleanBanter === 'ows talaga' ||
    cleanBanter === 'talaga ba geko' ||
    cleanBanter === 'ah talaga ba geko' ||
    /\bah\s+talaga\s+ba\b/i.test(cleanBanter);

  if (isTalagaBa) {
    const talagaReplies = [
      `Oo talaga talaga boi! 😂 Walang halong biro, kitang-kita ko lahat ng ginastos mo dito sa wallet mo haha!`,
      `Oo talaga talaga! 😭 Akala mo nagbibiro ako boi? Bantay-sarado ko bawat piso na lumalabas sa card mo haha!`,
      `Oo talaga talaga haha! 😂 Tignan mo pa listahan ng gastos mo boi, wag ka nang mag-maang-maangan dyan!`,
      `Oo talaga talaga boi! 💀 Kahit itago mo pa, naka-record na lahat sakin yan kaya mag-laylow ka na haha!`,
      `Oo talaga talaga! 😂100% legit boi, pag di ka pa tumigil kakagastos dildil asin talaga bagsak mo nyan haha!`,
    ];
    return {
      executed: true,
      message: talagaReplies[roastRotationIdx++ % talagaReplies.length],
    };
  }

  const isWehBanter =
    cleanBanter === 'weh' ||
    cleanBanter === 'wehh' ||
    cleanBanter === 'wehhh' ||
    cleanBanter === 'di nga' ||
    cleanBanter === 'weh di nga' ||
    cleanBanter === 'ows' ||
    cleanBanter === 'sus' ||
    cleanBanter === 'wew';

  if (isWehBanter) {
    const wehReplies = [
      `Oo talaga talaga boi, wag ka nang mag-deny! 😂 Nakalista lahat dito sa Geko oh, huli ka balbon haha!`,
      `Weh ka pa dyan boi, oo talaga talaga! 😭 Kitang-kita ko mga binili mo, mag-laylow ka na muna haha!`,
      `Oo talaga talaga! 😂 Wag mo na ako i-"weh" boi, yung wallet mo mismo nagsusumbong na sakin haha!`,
    ];
    return {
      executed: true,
      message: wehReplies[roastRotationIdx++ % wehReplies.length],
    };
  }

  const isGrabeBanter =
    cleanBanter === 'grabe ka' ||
    cleanBanter === 'grabe ka naman' ||
    cleanBanter === 'grabe sya' ||
    cleanBanter === 'grabe siya' ||
    cleanBanter === 'ang sama mo' ||
    cleanBanter === 'ansama mo' ||
    cleanBanter === 'mapanakit ka' ||
    cleanBanter === 'ansakit mo magsalita' ||
    cleanBanter === 'aray ko' ||
    cleanBanter === 'aray mo' ||
    cleanBanter === 'aray';

  if (isGrabeBanter) {
    const grabeReplies = [
      `Oo talaga talaga boi! 😂 Sinasabi ko lang ang totoo para di ka mag-dildil ng asin sa katapusan haha!`,
      `Mas masakit pag zero balance na wallet mo boi! 😭 Kaya makinig ka na sakin, tama kana kakagastos haha!`,
      `Real talk lang tayo dito boi! 😂 Mahal kita kaya pinagsasabihan kita, laylow muna sa waldas ha!`,
    ];
    return {
      executed: true,
      message: grabeReplies[roastRotationIdx++ % grabeReplies.length],
    };
  }

  const isSorryTipidBanter =
    cleanBanter === 'oo na' ||
    cleanBanter === 'sige na' ||
    cleanBanter === 'sorry na' ||
    cleanBanter === 'titigil na' ||
    cleanBanter === 'magtitipid na' ||
    cleanBanter === 'magtitipid na ako' ||
    cleanBanter === 'di na gagastos' ||
    cleanBanter === 'laylow na ako';

  if (isSorryTipidBanter) {
    const tipidReplies = [
      `Sus, ilang beses ko nang narinig yang "magtitipid na ako" mo boi! 😂 Sige nga, tignan natin kung makatiis ka hanggang bukas haha!`,
      `Yan dapat ganyan boi! 😂 Pero bantay-sarado pa rin kita ha—pag bumili ka na naman mamaya, yari ka talaga sakin haha!`,
      `Promise yan boi ha?! 😂 Wag puro salita, alagaan mo na yang natitirang balance mo bago mag-dildil asin!`,
    ];
    return {
      executed: true,
      message: tipidReplies[roastRotationIdx++ % tipidReplies.length],
    };
  }
  // ── 0.6. CONVERSATION & SPENDING HABIT ANALYZER ("Magastos ba ako Geko?") ──
  // Analyzes all recorded SQLite transactions AND conversation history:
  // - What the user spent every day, on specific days (e.g. Sunday), or last week
  // - Regular habits (e.g. regularly buying Starbucks, Jollibee, Coffee, Pagkain, etc.)
  // - Replies with a human Pinoy barkada real-talk breakdown!
  const hasNumericAmountInQuery = /\b\d+(?:,\d{3})*(?:\.\d+)?k?\b/i.test(lower);
  const isSpendingHabitQuery =
    lower.includes('magastos ba ako') ||
    lower.includes('magastos ba ko') ||
    lower.includes('magastos bako') ||
    lower.includes('magastos ba') ||
    lower.includes('sobrang gastos ko ba') ||
    lower.includes('gastos ko ba') ||
    lower.includes('gaano ako kagastos') ||
    lower.includes('am i spending too much') ||
    lower.includes('am i a big spender') ||
    lower.includes('do i spend too much') ||
    lower.includes('kamusta gastos ko') ||
    lower.includes('kumusta gastos ko') ||
    lower.includes('ano mga binili ko') ||
    lower.includes('ano yung mga binili ko') ||
    lower.includes('ano ginastos ko') ||
    lower.includes('ano mga ginastos ko') ||
    lower.includes('ano lagi kong binibili') ||
    lower.includes('what do i always buy') ||
    lower.includes('what did i buy') ||
    lower.includes('what did i spend') ||
    lower.includes('analyze my spending') ||
    lower.includes('analyze my conversation') ||
    (!hasNumericAmountInQuery &&
      (lower.includes('every sunday') ||
        lower.includes('tuwing sunday') ||
        lower.includes('tuwing linggo') ||
        lower.includes('nung sunday') ||
        lower.includes('every day') ||
        lower.includes('everyday') ||
        lower.includes('araw araw') ||
        lower.includes('araw-araw') ||
        lower.includes('regularly') ||
        lower.includes('last week') ||
        lower.includes('nakaraang linggo')));

  if (isSpendingHabitQuery) {
    try {
      const txRes = await db.execute(
        "SELECT * FROM transactions WHERE type = 'expense' OR type = 'credit_purchase' ORDER BY date DESC"
      );
      const rawExpenses = (txRes.rows?._array || []) as any[];

      // Filter out virtual debt/lent records so "Mga Binili Mo" only lists actual purchases & expenses!
      const realPurchases = rawExpenses.filter(t => {
        const cat = (t.categoryId || '').toLowerCase();
        const note = (t.note || '').toLowerCase();
        const bank = (t.bankName || '').toLowerCase();
        if (cat === 'debt' || cat === 'utang' || cat === 'lent' || cat === 'pautang') return false;
        if (bank === 'personal debt' || bank === 'personal receivable') return false;
        if (note.startsWith('debt to ') || note.includes('owes me') || note === 'utang') return false;
        return true;
      });

      const allExpenses = realPurchases.length > 0 ? realPurchases : rawExpenses;

      if (allExpenses.length === 0) {
        return {
          executed: true,
          message: tagalog
            ? `Sa ngayon mabait ka pa boi! 😂 Wala ka pang naka-record na gastos sa wallet mo (**₱0.00** pa lang).\n\nPero bantay-sarado kita ha—oras na gumastos ka na parang anak ng Mayor o CEO, pagsasabihan talaga kita agad! 🦎👀`
            : `You're actually behaving so far bro! 😂 You have **₱0.00** in recorded expenses right now.\n\nBut I'm watching your wallet—the moment you start spending like a Mayor's or CEO's kid, I'm calling you out! 🦎👀`,
        };
      }

      const totalSpentAll = allExpenses.reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const todayExpenses = allExpenses.filter(t => isToday(new Date(Number(t.date))));
      const totalToday = todayExpenses.reduce((sum, t) => sum + Number(t.amount || 0), 0);

      // 1. Group by Item / Note to detect regular buying habits (e.g. Starbucks, Jollibee, Pagkain, Coffee)
      const itemMap = new Map<string, { name: string; count: number; total: number; bank: string }>();
      // 2. Group by Day of Week (Sunday, Monday, etc.)
      const dayOfWeekMap = new Map<string, { day: string; count: number; total: number; items: string[] }>();

      for (const tx of allExpenses) {
        const rawNote = (tx.note || tx.categoryId || 'Expense').trim();
        const key = rawNote.toLowerCase();
        const amt = Number(tx.amount || 0);
        const bank = tx.bankName || 'Cash';

        if (!itemMap.has(key)) {
          itemMap.set(key, { name: rawNote, count: 1, total: amt, bank });
        } else {
          const cur = itemMap.get(key)!;
          cur.count += 1;
          cur.total += amt;
        }

        const dayName = format(new Date(Number(tx.date)), 'EEEE');
        if (!dayOfWeekMap.has(dayName)) {
          dayOfWeekMap.set(dayName, { day: dayName, count: 1, total: amt, items: [rawNote] });
        } else {
          const dCur = dayOfWeekMap.get(dayName)!;
          dCur.count += 1;
          dCur.total += amt;
          if (!dCur.items.includes(rawNote)) dCur.items.push(rawNote);
        }
      }

      const sortedItems = Array.from(itemMap.values()).sort((a, b) => b.total - a.total);
      const mostFrequentItems = Array.from(itemMap.values()).sort((a, b) => b.count - a.count || b.total - a.total);
      const topHabit = mostFrequentItems[0];
      const sortedDays = Array.from(dayOfWeekMap.values()).sort((a, b) => b.total - a.total);
      const topDay = sortedDays[0];

      // Clean, natural human list of recent purchases
      const recentListLines = allExpenses.slice(0, 5).map(t => {
        return `• **${t.note || t.categoryId}** — **${formatCurrency(Number(t.amount))}** (${t.bankName || 'Cash'})`;
      });

      const habitCallout =
        topHabit && topHabit.count >= 2
          ? `Panay bili ka pa ng **${topHabit.name}** (${topHabit.count}x na, **${formatCurrency(topHabit.total)}**)! `
          : '';

      const openingRoasts = [
        `Oo sobrang gastos mo! 😭 Ito mga binili mo last time:`,
        `Oo boi, sobrang gastos mo talaga! 💀 Tignan mo tong mga binili mo:`,
        `Sobrang gastos mo boi, walang biro! 😭💸 Ito mga pinamili mo oh:`,
        `Oo naman boi, grabe ka gumastos! 😂 Tignan mo mga winaldas mo last time:`,
        `Arayyy mo boi, oo sobrang gastos mo! 😭 Ito listahan ng mga binili mo:`,
        `Hay nako oo sobrang gastos mo talaga! 💀 Eto mga ginastos mo oh:`,
      ];

      const closingRoasts = [
        `Tignan mo sobrang gastos mo, tama kana kakagastos boi! Maka-gastos akala mo anak ng Mayor o CEO ha—mag-laylow ka muna bago ka mag-dildil ng asin nyan! 😂`,
        `Tignan mo yang ginastos mo, arayyy mo talaga boi! Tama kana kakagastos, anak ka ba ng CEO?! Mag-laylow ka na muna baka dildil ka talaga ng asin nyan haha! 😭`,
        `Hay nako tignan mo sobrang gastos mo talaga boi! Maka-gastos akala mo anak ng Mayor ha—tama kana kakagastos, laylow muna! 😂`,
        `Tignan mo yan boi, sobrang gastos mo! Maka-gastos akala mo may sariling bangko o anak ng CEO ha—tama kana kakagastos arayyy mo boi, dildil asin talaga abot mo nyan! 🧂😂`,
        `Grabe tignan mo sobrang gastos mo boi! Tama kana kakagastos, akala mo anak ng Mayor kung makawaldas eh—mag-laylow ka muna bago umiyak wallet mo! 😭💸`,
        `Tignan mo naman yan boi, arayyy mo talaga! Sobrang gastos mo, anak ka ba ng CEO?! Mag-laylow ka na kung ayaw mong mag-dildil ng asin hanggang next cutoff! 🧂😂`,
        `Sobrang gastos mo talaga boi tignan mo oh! Tama kana kakagastos, kaka-"deserve ko to" mo baka tubig at asin na lang ulam natin bukas—laylow muna! 😂`,
        `Tignan mo yang winaldas mo boi, maka-gastos akala mo tagapagmana ng Ayala o anak ng Mayor ha! Tama kana kakagastos arayyy mo boi, laylow muna! 💀😂`,
        `Arayyy mo talaga boi tignan mo sobrang gastos mo! Anak ka ba ng CEO at walang preno yang kamay mo kakabili?! Mag-laylow ka muna bago ka mag-dildil ng asin nyan! 🧂😭`,
        `Tignan mo sobrang gastos mo boi, daig mo pa nanalo sa lotto kung gumastos ah! Tama kana kakagastos, maka-gastos akala mo anak ng Mayor—laylow muna boi! 😂💸`,
        `Hay nako boi tignan mo yang gastos mo, sobrang gastos mo talaga! Tama kana kakagastos arayyy mo boi, baka skyflakes at asin na lang tayo sa susunod na linggo! 🧂😂`,
        `Tignan mo sobrang gastos mo boi, parang dumadaan lang sa palad mo yung pera! Maka-gastos akala mo anak ng CEO ha—tama kana kakagastos at mag-laylow ka na! 😭`,
        `Grabe ka gumastos boi tignan mo oh! Tama kana kakagastos arayyy mo boi, maka-gastos akala mo anak ng Mayor—preno muna bago ka mag-dildil ng asin nyan! 🧂😂`,
        `Tignan mo sobrang gastos mo boi! Kung may medalya lang sa pagiging magastos, champion ka na! Anak ka ba ng CEO?! Tama kana kakagastos at laylow muna haha! 🏆😂`,
        `Aray ko po tignan mo sobrang gastos mo boi! Maka-gastos akala mo may money tree sa likod ng bahay o anak ng Mayor ha—tama kana kakagastos, dildil ka talaga ng asin nyan! 🧂😭`,
        `Tignan mo yang mga binili mo boi, sobrang gastos mo! Tama kana kakagastos arayyy mo boi, anak ka ba ng CEO?! Mag-laylow ka na muna para may matira pa sa wallet mo! 😂💸`,
        `Sobrang gastos mo boi tignan mo yan! Maka-gastos akala mo unli ang laman ng card mo ha, anak ka ba ng Mayor?! Tama kana kakagastos, laylow mode na tayo! 🛑😂`,
        `Tignan mo sobrang gastos mo boi, humihingi na ng saklolo yang wallet mo! Tama kana kakagastos arayyy mo boi—mag-laylow ka muna bago ka mag-dildil ng asin nyan! 🧂😭`,
        `Hay nako arayyy mo talaga boi, tignan mo sobrang gastos mo! Maka-gastos akala mo anak ng CEO o Mayor ha—tama kana kakagastos, preno at laylow muna! 😂`,
        `Tignan mo sobrang gastos mo boi! Waldas dito, waldas doon—anak ka ba ng CEO?! Tama kana kakagastos arayyy mo boi, dildil ka talaga ng asin nyan pag di ka pa tumigil haha! 🧂😂`,
      ];

      const rIdx = roastRotationIdx++;
      const chosenOpening = openingRoasts[rIdx % openingRoasts.length];
      const chosenClosing = closingRoasts[rIdx % closingRoasts.length];

      return {
        executed: true,
        message:
          `${chosenOpening}\n\n` +
          `${recentListLines.join('\n')}\n\n` +
          `${habitCallout}Umabot na ng **${formatCurrency(totalSpentAll)}** lahat! ${chosenClosing}`,
      };
    } catch (e) {
      console.error('Failed to analyze spending habits:', e);
    }
  }
  // ── 0.8. DELETE GOAL INTENT ────────────────────────────────────
  if (
    lower.includes('delete') ||
    lower.includes('remove') ||
    lower.includes('burahin') ||
    lower.includes('alisin') ||
    lower.includes('tanggalin')
  ) {
    if (lower.includes('goal') || lower.includes('drone') || lower.includes('onexplayer') || lower.includes('oneplayer') || lower.includes('car') || lower.includes('house') || lower.includes('iphone') || lower.includes('laptop') || lower.includes('macbook') || lower.includes('ps5')) {
      try {
        const res = await db.execute('SELECT * FROM goals');
        const goals = res.rows?._array || [];
        if (goals.length > 0) {
          // Find matching goal
          const targetGoal = goals.find((g: any) => {
            const gTitle = (g.title || '').toLowerCase();
            return (
              (lower.includes('drone') && gTitle.includes('drone')) ||
              ((lower.includes('onexplayer') || lower.includes('oneplayer')) && (gTitle.includes('onexplayer') || gTitle.includes('oneplayer'))) ||
              (lower.includes('car') && (gTitle.includes('car') || gTitle.includes('kotse'))) ||
              (lower.includes('house') && (gTitle.includes('house') || gTitle.includes('bahay'))) ||
              (lower.includes('iphone') && gTitle.includes('iphone')) ||
              (lower.includes('macbook') && gTitle.includes('macbook')) ||
              (lower.includes('laptop') && gTitle.includes('laptop')) ||
              (lower.includes('ps5') && gTitle.includes('ps5')) ||
              gTitle.includes(lower.replace(/\b(delete|remove|burahin|alisin|tanggalin|my|goal)\b/gi, '').trim())
            );
          });

          if (targetGoal) {
            lastDeletedItem = { table: 'goals', data: targetGoal };
            await db.execute('DELETE FROM goals WHERE id = ?', [targetGoal.id]);
            DeviceEventEmitter.emit('goals_updated');
            return {
              executed: true,
              message: tagalog
                ? `🗑️ Goal Deleted! Na-delete ang **${targetGoal.title}** goal. *(I-type ang "undo" kung gustong ibalik.)*`
                : `🗑️ Goal Deleted! Removed **${targetGoal.title}** goal. *(Type "undo" if you want to restore it.)*`,
            };
          }
        }
      } catch (e) {
        console.error('Failed to delete goal intent:', e);
      }
    }
  }

  // ── 0.9. UPDATE GOAL INTENT ────────────────────────────────────
  if (
    lower.includes('update') ||
    lower.includes('baguhin') ||
    lower.includes('bago') ||
    lower.includes('change') ||
    lower.includes('dagdagan') ||
    lower.includes('bawasan') ||
    lower.includes('palitan') ||
    lower.includes('savings to') ||
    lower.includes('ipon to')
  ) {
    if (lower.includes('goal') || lower.includes('drone') || lower.includes('onexplayer') || lower.includes('oneplayer') || lower.includes('car') || lower.includes('house') || lower.includes('iphone') || lower.includes('laptop') || lower.includes('macbook') || lower.includes('ps5') || lower.includes('savings') || lower.includes('ipon')) {
      try {
        const res = await db.execute('SELECT * FROM goals');
        const goals = res.rows?._array || [];
        if (goals.length > 0) {
          const targetGoal = goals.find((g: any) => {
            const gTitle = (g.title || '').toLowerCase();
            return (
              (lower.includes('drone') && gTitle.includes('drone')) ||
              ((lower.includes('onexplayer') || lower.includes('oneplayer')) && (gTitle.includes('onexplayer') || gTitle.includes('oneplayer'))) ||
              (lower.includes('car') && (gTitle.includes('car') || gTitle.includes('kotse'))) ||
              (lower.includes('house') && (gTitle.includes('house') || gTitle.includes('bahay'))) ||
              (lower.includes('iphone') && gTitle.includes('iphone')) ||
              (lower.includes('macbook') && gTitle.includes('macbook')) ||
              (lower.includes('laptop') && gTitle.includes('laptop')) ||
              (lower.includes('ps5') && gTitle.includes('ps5')) ||
              (gTitle.length >= 3 && lower.includes(gTitle))
            );
          });

          if (targetGoal) {
            const numMatches = text.match(/(\d+[\d,]*\.?\d*)/g);
            if (numMatches && numMatches.length > 0) {
              const numbers = numMatches.map(n => parseFloat(n.replace(/,/g, ''))).filter(n => !isNaN(n) && n > 0);
              const pureFinNumbers = numbers.filter(n => n >= 100);
              const val = pureFinNumbers.length > 0 ? pureFinNumbers[0] : numbers[0];

              const isTargetUpdate = lower.includes('target') || lower.includes('price') || lower.includes('halaga') || lower.includes('kabuuan') || lower.includes('total');

              if (isTargetUpdate) {
                await db.execute('UPDATE goals SET target = ? WHERE id = ?', [val, targetGoal.id]);
                DeviceEventEmitter.emit('goals_updated');
                return {
                  executed: true,
                  message: tagalog
                    ? `🎯 Target Updated! Na-update ang target ng **${targetGoal.title}** to **${formatCurrency(val)}** (Naka-ipon: **${formatCurrency(targetGoal.current)}**).`
                    : `🎯 Target Updated! Updated target for **${targetGoal.title}** to **${formatCurrency(val)}** (Current Savings: **${formatCurrency(targetGoal.current)}**).`,
                };
              } else {
                let newSavings = val;
                if (lower.includes('dagdag') || lower.includes('add')) {
                  newSavings = Number(targetGoal.current || 0) + val;
                }
                await db.execute('UPDATE goals SET current = ? WHERE id = ?', [newSavings, targetGoal.id]);
                DeviceEventEmitter.emit('goals_updated');
                return {
                  executed: true,
                  message: tagalog
                    ? `🎯 Savings Updated! Na-update ang ipon sa **${targetGoal.title}** to **${formatCurrency(newSavings)}** (Target: **${formatCurrency(targetGoal.target)}**).`
                    : `🎯 Savings Updated! Updated savings for **${targetGoal.title}** to **${formatCurrency(newSavings)}** (Target: **${formatCurrency(targetGoal.target)}**).`,
                };
              }
            }
          }
        }
      } catch (e) {
        console.error('Failed to process update goal intent:', e);
      }
    }
  }

  // ── 1. ACCOUNT / BANK / CASH BALANCE INTENT ──────────────────
  // Matches phrases like:
  // "add new card maribank 500", "add new card maya 2500", "add 300 to my gotyme"
  // "create card bdo 1000", "add account 2000 gcash", "lagyan ng 500 ang maribank"
  const isCardKeyword =
    lower.includes('card') ||
    lower.includes('kard') ||
    lower.includes('account') ||
    lower.includes('akawnt') ||
    lower.includes('wallet');

  const isBankKeyword = Object.keys(BANK_ALIASES).some(alias => {
    if (alias === 'cash') {
      return /\bcash\b/i.test(lower) && !/\bgcash\b/i.test(lower);
    }
    return lower.includes(alias);
  });

  const isActionVerb =
    lower.includes('add') ||
    lower.includes('magdagdag') ||
    lower.includes('dagdag') ||
    lower.includes('maglagay') ||
    lower.includes('lagay') ||
    lower.includes('lagyan') ||
    lower.includes('set') ||
    lower.includes('palitan') ||
    lower.includes('create') ||
    lower.includes('gumawa') ||
    lower.includes('gawa') ||
    lower.includes('rehistro') ||
    lower.includes('register') ||
    lower.includes('new') ||
    lower.includes('bago') ||
    lower.includes('bagong');

  const hasExpenseVerbForAccountCheck =
    /\b(bumili|bili|binili|bought|spent|spend|gastos|gumastos|nagastos|nagbayad|bayad|paid|kain|kumain|order|nag-order|ordered)\b/i.test(
      lower
    );

  const isExcluded =
    lower.includes('goal') ||
    lower.includes('layunin') ||
    lower.includes('installment') ||
    lower.includes('hulugan') ||
    lower.includes('monthly') ||
    /\b(debt|utang|loan|pautang|hiram|borrow|borrowed|owe|owed|owes|lent|pinautang|nagpautang|receivable|recievable|receivables|recievables|collectible|collectibles|payable|payables)\b/i.test(lower) ||
    hasExpenseVerbForAccountCheck ||
    isQuestionOrTutorial;

  const isAccountIntent = (isCardKeyword || isBankKeyword) && isActionVerb && !isExcluded;

  if (isAccountIntent) {
    // Extract bank keyword first
    let rawBank = '';

    // Pattern 1: Explicit card/account phrase, e.g.:
    // "add new card maribank 500", "add card GoTyme 1000", "create new card Citibank 2000", "add new card gcash"
    const cardNamePattern = /(?:add|create|new|magdagdag|maglagay|dagdag|lagyan|gumawa)\s+(?:ng\s+)?(?:new\s+|bagong\s+)?(?:card|account|kard|wallet)\s+([A-Za-z0-9\s.&-]+?)(?:\s+(?:with|na may|amount|balance|ng|sa)?\s*(?:₱|p)?\s*\d+(?:[.,]\d+)*k?|$)/i;
    const cardMatch = text.match(cardNamePattern);
    if (cardMatch && cardMatch[1]) {
      const candidate = cardMatch[1].trim();
      if (candidate.length > 0 && candidate.length <= 30) {
        rawBank = candidate;
      }
    }

    // Pattern 2: Scan known bank aliases (longest first so 'security bank' matches before 'security')
    if (!rawBank) {
      const sortedAliases = Object.keys(BANK_ALIASES).sort((a, b) => b.length - a.length);
      for (const alias of sortedAliases) {
        if (alias === 'cash') {
          if (/\bcash\b/i.test(lower) && !/\bgcash\b/i.test(lower)) {
            rawBank = 'Cash';
            break;
          }
        } else {
          const escaped = alias.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
            rawBank = alias;
            break;
          }
        }
      }
    }

    // Pattern 3: Check detectBank or existing cards in DB
    if (!rawBank) {
      const detected = detectBank(text);
      if (detected) {
        rawBank = detected;
      } else {
        try {
          const existingCardsRes = await db.execute('SELECT bankName FROM cards');
          const existingCards = existingCardsRes.rows?._array || [];
          for (const ec of existingCards) {
            if (ec.bankName && lower.includes(ec.bankName.toLowerCase())) {
              rawBank = ec.bankName;
              break;
            }
          }
        } catch (e) {}
      }
    }

    // Extract numbers (amount)
    const numMatches = text.match(/(\d+[\d,]*\.?\d*k?)/gi);
    if (numMatches && numMatches.length > 0) {
      const amount = normalizeAmount(numMatches[0]);
      if (amount > 0) {
        if (!rawBank) {
          rawBank = 'GCash';
        }

        const bankName = normalizeBankName(rawBank);
        const style = getBankStyle(bankName);

        try {
          const allCardsRes = await db.execute('SELECT * FROM cards');
          const allCards = allCardsRes.rows?._array || [];
          const existing = findExistingCard(allCards, bankName);

          const date = Date.now();
          const isSetOnly = lower.includes('set') || lower.includes('palitan to') || lower.includes('gawing');
          let finalBalance = amount;

          if (existing) {
            finalBalance = isSetOnly ? amount : Number(existing.balance || 0) + amount;
            await db.execute('UPDATE cards SET balance = ? WHERE id = ?', [finalBalance, existing.id]);
            await db.execute(
              'INSERT INTO transactions (id, amount, date, categoryId, type, note, bankName) VALUES (?, ?, ?, ?, ?, ?, ?)',
              [uuidv4(), amount, date, 'Deposit', 'income', `Deposit to ${existing.bankName}`, existing.bankName]
            );
          } else {
            finalBalance = amount;
            const cardId = uuidv4();
            const cardNum = style.type === 'CASH' ? 'CASH' : `**** ${Math.floor(1000 + Math.random() * 9000)}`;
            await db.execute(
              'INSERT INTO cards (id, bankName, balance, color1, color2, cardNumber, budget, type, paymentNetwork) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [cardId, bankName, amount, style.c1, style.c2, cardNum, 0, style.type, style.paymentNetwork || 'MASTERCARD']
            );
            await db.execute(
              'INSERT INTO transactions (id, amount, date, categoryId, type, note, bankName) VALUES (?, ?, ?, ?, ?, ?, ?)',
              [uuidv4(), amount, date, 'Deposit', 'income', `Initial Deposit`, bankName]
            );
          }

          DeviceEventEmitter.emit('transactions_updated');
          DeviceEventEmitter.emit('cards_updated');

          const targetLabel = existing ? existing.bankName : bankName;
          return {
            executed: true,
            message: existing
              ? tagalog
                ? `💳 Naidagdag na ang **${formatCurrency(amount)}** sa iyong **${targetLabel}** account! Ang kabuuang balance mo ngayon ay **${formatCurrency(finalBalance)}**.`
                : `💳 Added **${formatCurrency(amount)}** to your **${targetLabel}** account! Total balance is now **${formatCurrency(finalBalance)}**.`
              : tagalog
                ? `💳 Naisagawa na! Na-create ang **${bankName}** account na may panimulang balance na **${formatCurrency(finalBalance)}**.`
                : `💳 Success! Created **${bankName}** account with **${formatCurrency(finalBalance)}** balance.`,
          };
        } catch (e) {
          console.error('Failed to process account intent:', e);
        }
      }
    } else if (rawBank) {
      // User asked to add a card without specifying a balance (e.g. "add new card gcash")
      const bankName = normalizeBankName(rawBank);
      pendingMissingCardTx = {
        bankName,
        transactions: [],
        isTagalog: tagalog,
        timestamp: Date.now(),
      };
      return {
        executed: true,
        message: tagalog
          ? `💳 Magkano ang ilalagay nating **starting balance** para sa iyong bagong **${bankName}** card?`
          : `💳 How much will be the **starting balance** for your new **${bankName}** card?`,
      };
    }
  }

  // ── 2. GOAL INTENT ─────────────────────────────────────────────
  // Matches single or multiple goals:
  // "add a goal car i have starting 5000 savings and total of this car is 350000"
  // "Add a goal OneXplayer 40000 my savings na ako 10000 at add another goal Drone DJI neo 2 25000 price meron akong savings na 9000"
  // "Onexplayer price 40000 and savings 10000 done dji neo 2 price 25000 savings 9000"
  if (
    !isQuestionOrTutorial &&
    (lower.includes('goal') ||
      lower.includes('layunin') ||
      lower.includes('onexplayer') ||
      lower.includes('oneplayer') ||
      lower.includes('drone') ||
      (lower.includes('ipon') && (lower.includes('target') || lower.includes('kotse') || lower.includes('car') || lower.includes('bahay') || lower.includes('house'))))
  ) {
    // Helper to split text into distinct goal clauses
    const splitGoalClauses = (rawText: string): string[] => {
      const majorDelimiter = /\b(done|add another goal|another goal|add another|isa pang goal|next goal|mag add ka ulit ng goal|mag add ka ulit|dagdag ulit ng goal|dagdag panibagong goal|at mag add|and mag add|tapos mag add)\b/i;
      
      const clauses: string[] = [];
      let initialChunks: string[] = [];

      if (majorDelimiter.test(rawText)) {
        const parts = rawText.split(majorDelimiter);
        for (const p of parts) {
          if (!p.trim() || majorDelimiter.test(p)) continue;
          initialChunks.push(p.trim());
        }
      } else {
        initialChunks.push(rawText.trim());
      }

      for (const chunk of initialChunks) {
        const itemRegex = /\b(drone|dji|onexplayer|oneplayer|car|kotse|house|bahay|iphone|cellphone|macbook|laptop|ps5)\b/gi;
        const matches = Array.from(chunk.matchAll(itemRegex));

        if (matches.length > 1) {
          let lastIdx = 0;
          for (let i = 1; i < matches.length; i++) {
            const m = matches[i];
            if (m.index !== undefined) {
              const sub = chunk.substring(lastIdx, m.index);
              const splitMatch = sub.match(/\b(and|at|tapos|,)\b/i);
              if (splitMatch && splitMatch.index !== undefined) {
                clauses.push(chunk.substring(lastIdx, lastIdx + splitMatch.index).trim());
                lastIdx = lastIdx + splitMatch.index;
              } else {
                clauses.push(chunk.substring(lastIdx, m.index).trim());
                lastIdx = m.index;
              }
            }
          }
          if (lastIdx < chunk.length) {
            clauses.push(chunk.substring(lastIdx).trim());
          }
        } else {
          clauses.push(chunk);
        }
      }

      return clauses.filter(c => c.trim().length > 0);
    };

    const clauses = splitGoalClauses(text);
    const createdGoals: { title: string; target: number; current: number }[] = [];

    for (const clause of clauses) {
      const cLower = clause.toLowerCase();
      const numMatches = clause.match(/(\d+[\d,]*\.?\d*)/g);
      if (!numMatches || numMatches.length === 0) continue;

      const numbers = numMatches
        .map(n => parseFloat(n.replace(/,/g, '')))
        .filter(n => !isNaN(n) && n > 0);

      if (numbers.length === 0) continue;

      // Filter numbers >= 100 to ignore model numbers like '2' in 'DJI Neo 2', and ignore Year numbers (2024 - 2035)
      const isYear = (n: number) => n >= 2024 && n <= 2035;
      const pureFinNumbers = numbers.filter(n => n >= 100 && !isYear(n));
      const finNumbers = pureFinNumbers.length > 0 ? pureFinNumbers : numbers.filter(n => !isYear(n));

      let target = 0;
      let current = 0;

      if (finNumbers.length >= 2) {
        // Larger number is ALWAYS the target price; smaller is ALWAYS the current savings
        target = Math.max(...finNumbers);
        current = Math.min(...finNumbers);
      } else if (finNumbers.length === 1) {
        const val = finNumbers[0];
        const isSavingsCtx = cLower.includes('savings') || cLower.includes('ipon') || cLower.includes('meron') || cLower.includes('have') || cLower.includes('nako') || cLower.includes('starting');
        if (isSavingsCtx) {
          current = val;
          target = val;
        } else {
          target = val;
          current = 0;
        }
      }

      if (target <= 0) continue;

      // Clean title determination
      let title = 'New Goal';
      if (cLower.includes('onexplayer') || cLower.includes('one xplayer') || cLower.includes('oneplayer') || cLower.includes('one player') || cLower.includes('onex')) {
        title = 'OneXplayer';
      } else if (cLower.includes('drone') || cLower.includes('dji') || cLower.includes('neo') || cLower.includes('done dji')) {
        if (cLower.includes('dji') || cLower.includes('neo')) {
          title = 'Drone DJI Neo 2';
        } else {
          title = 'Drone';
        }
      } else if (cLower.includes('car') || cLower.includes('kotse')) {
        title = 'Car';
      } else if (cLower.includes('house') || cLower.includes('bahay')) {
        title = 'House';
      } else if (cLower.includes('iphone') || cLower.includes('cellphone') || cLower.includes('phone')) {
        if (cLower.includes('11')) title = 'iPhone 11';
        else if (cLower.includes('iphone')) title = 'iPhone';
        else title = 'Cellphone';
      } else if (cLower.includes('macbook') || cLower.includes('laptop')) {
        title = 'MacBook';
      } else if (cLower.includes('ps5') || cLower.includes('playstation')) {
        title = 'PS5';
      } else if (cLower.includes('emergency')) {
        title = 'Emergency Fund';
      } else {
        const cleanWords = clause
          .replace(/\b(mag|magadd|mag-add|ka|ng|mo|pa|isang|is|are|of|to|for|this|that|it|its|add|another|a|an|the|goal|layunin|i|have|savings|and|at|tapos|done|meron|akong|halaga|target|price|cost|worth|total|ipon|umpisang|my|na|ako)\b/gi, '')
          .trim();
        const candidate = cleanWords.split(/\s+/).find(w => w.length >= 3 && !/\d/.test(w));
        if (candidate) {
          title = candidate.charAt(0).toUpperCase() + candidate.slice(1);
        }
      }

      const id = uuidv4();
      const imageUrl = getGoalImageUri({ title } as any);
      let iconName = 'Target';
      if (title.toLowerCase().includes('car') || title.toLowerCase().includes('kotse')) iconName = 'Car';
      else if (title.toLowerCase().includes('house') || title.toLowerCase().includes('bahay')) iconName = 'Home';
      else if (title.toLowerCase().includes('laptop') || title.toLowerCase().includes('macbook') || title.toLowerCase().includes('phone') || title.toLowerCase().includes('onexplayer') || title.toLowerCase().includes('iphone')) iconName = 'Laptop';
      else if (title.toLowerCase().includes('drone') || title.toLowerCase().includes('trip') || title.toLowerCase().includes('plane')) iconName = 'Plane';

      try {
        await db.execute(
          'INSERT INTO goals (id, title, current, target, targetDate, iconName, imageUrl) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, title, current, target, 'Dec 2026', iconName, imageUrl]
        );
        createdGoals.push({ title, target, current });
      } catch (e) {
        console.error('Failed to insert goal:', e);
      }
    }

    if (createdGoals.length > 0) {
      DeviceEventEmitter.emit('goals_updated');

      let replyMsg = '';
      if (createdGoals.length === 1) {
        const g = createdGoals[0];
        replyMsg = tagalog
          ? `🎯 Goal Created! Nalikha ang **${g.title}** goal (Target: **${formatCurrency(g.target)}**, Umpisang Ipon: **${formatCurrency(g.current)}**).`
          : `🎯 Goal Created! Added **${g.title}** (Target: **${formatCurrency(g.target)}**, Current Savings: **${formatCurrency(g.current)}**).`;
      } else {
        replyMsg = tagalog
          ? `🎯 Nalikha ang ${createdGoals.length} na mga Goal!\n` + createdGoals.map((g, i) => `${i + 1}. **${g.title}** (Target: **${formatCurrency(g.target)}**, Umpisang Ipon: **${formatCurrency(g.current)}**)`).join('\n')
          : `🎯 Created ${createdGoals.length} Savings Goals!\n` + createdGoals.map((g, i) => `${i + 1}. **${g.title}** (Target: **${formatCurrency(g.target)}**, Starting Savings: **${formatCurrency(g.current)}**)`).join('\n');
      }

      return {
        executed: true,
        message: replyMsg,
      };
    }
  }

  // ── 3. INSTALLMENT INTENT ──────────────────────────────────────
  // Matches:
  // "add a installment cellphone iphone 118000 ny current savings is 20000"
  // "magdagdag ng hulugan cellphone iphone 118000 tapos meron nako 20000"
  if (
    lower.includes('installment') ||
    lower.includes('hulugan') ||
    lower.includes('hulugang')
  ) {
    const numMatches = text.match(/(\d+[\d,]*\.?\d*)/g);
    if (numMatches && numMatches.length > 0) {
      const numbers = numMatches.map(n => parseFloat(n.replace(/,/g, ''))).filter(n => !isNaN(n) && n > 0);
      const pureFinNumbers = numbers.filter(n => n >= 100);
      const finNumbers = pureFinNumbers.length > 0 ? pureFinNumbers : numbers;

      if (finNumbers.length > 0) {
        const totalAmount = Math.max(...finNumbers);
        let currentSavings = 0;
        if (finNumbers.length >= 2) {
          currentSavings = Math.min(...finNumbers);
        }

        let totalMonths = 12; // default
        if (lower.includes('24 month') || lower.includes('24 buwan')) totalMonths = 24;
        else if (lower.includes('6 month') || lower.includes('6 buwan')) totalMonths = 6;
        else if (lower.includes('36 month')) totalMonths = 36;

        const monthlyAmount = Math.round((totalAmount / totalMonths) * 100) / 100;
        const paidMonths = Math.min(totalMonths, Math.floor((currentSavings / totalAmount) * totalMonths));

        let title = 'Installment Item';
        if (lower.includes('iphone') || lower.includes('cellphone') || lower.includes('phone')) {
          title = lower.includes('iphone') ? 'iPhone Cellphone' : 'Cellphone';
        } else if (lower.includes('motor') || lower.includes('motorcycle')) {
          title = 'Motorcycle';
        } else if (lower.includes('laptop') || lower.includes('macbook')) {
          title = 'Laptop';
        } else if (lower.includes('tv') || lower.includes('television')) {
          title = 'Smart TV';
        } else {
          // Extract words between installment and numbers
          const words = text.split(/\s+/);
          const instIdx = words.findIndex(w => w.toLowerCase().includes('installment') || w.toLowerCase().includes('hulugan'));
          if (instIdx >= 0 && instIdx + 1 < words.length) {
            const chunk = words.slice(instIdx + 1, instIdx + 3).join(' ').replace(/[^a-zA-Z0-9\s]/g, '');
            if (chunk && chunk.length > 2 && !/\d/.test(chunk)) {
              title = chunk;
            }
          }
        }

        try {
          await db.execute(`
            CREATE TABLE IF NOT EXISTS installments (
              id TEXT PRIMARY KEY,
              title TEXT NOT NULL,
              totalAmount REAL NOT NULL,
              monthlyAmount REAL NOT NULL,
              totalMonths INTEGER NOT NULL,
              paidMonths INTEGER NOT NULL,
              startDate INTEGER NOT NULL,
              nextCutoff INTEGER NOT NULL,
              status TEXT NOT NULL,
              imageUrl TEXT
            );
          `);

          const now = Date.now();
          const nextCutoff = now + 30 * 86400000;
          const id = uuidv4();
          const resolvedImage = getInstallmentImageUri({ title } as any);

          await db.execute(
            'INSERT INTO installments (id, title, totalAmount, monthlyAmount, totalMonths, paidMonths, startDate, nextCutoff, status, imageUrl) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [id, title, totalAmount, monthlyAmount, totalMonths, paidMonths, now, nextCutoff, 'active', resolvedImage]
          );

          DeviceEventEmitter.emit('installments_updated');

          return {
            executed: true,
            message: tagalog
              ? `📱 Na-add ang Hulugan! ${title} (Kabuuan: ${formatCurrency(totalAmount)}, Buwanan: ${formatCurrency(monthlyAmount)}/mo, Naka-ipon/Bayad: ${formatCurrency(currentSavings)}).`
              : `📱 Installment Added! ${title} (Total: ${formatCurrency(totalAmount)}, Monthly: ${formatCurrency(monthlyAmount)}/mo, Paid/Saved: ${formatCurrency(currentSavings)}).`,
          };
        } catch (e) {
          console.error('Failed to process installment intent:', e);
        }
      }
    }
  }

  // ── 3.5. DEBT / UTANG / LIABILITIES / LENT (PAUTANG) / RECEIVABLE INTENT ──────
  // Matches:
  // "add debt to cham 1500", "utang kay cham 1500", "cham owes me 500", "pautang kay cham 500",
  // "may utang sa akin si cham 500", "people who owe me 500", "pinautang ko si cham 500",
  // "add a cash receivable 10000 after 30 days", "add a cash recievable 10000 after 30 days"
  const isDebtIntent =
    !isQuestionOrTutorial &&
    (/\b(?:debt|utang|loan|pautang|hiram|borrow|borrowed|owe|owed|owes|lent|pinautang|nagpautang|receivable|recievable|receivables|recievables|collectible|collectibles|payable|payables)\b/i.test(lower) ||
      lower.includes('add debt') ||
      lower.includes('add utang') ||
      lower.includes('may utang') ||
      lower.includes('nagka-utang') ||
      lower.includes('owes me') ||
      lower.includes('owe me') ||
      lower.includes('own me') || // common typo for owe me
      lower.includes('utang to me') ||
      lower.includes('utang sa akin') ||
      lower.includes('utang sakin') ||
      lower.includes('nagpautang') ||
      lower.includes('pinautang'));

  if (isDebtIntent) {
    // 1. Parse optional due-date / schedule phrase first (e.g., "after 30 days", "in 2 weeks", "after 1 month")
    let dueDateLabel = '';
    let dueDurationLabel = '';
    let textWithoutDuration = text;
    const nowDate = new Date();

    const durationMatch = text.match(
      /\b(?:after|in|due\s+in|within|pagkatapos\s+ng|sa\s+loob\s+ng)?\s*(\d+)\s*(days?|araw|weeks?|linggo|months?|buwan)\b/i
    );
    if (durationMatch) {
      const qty = parseInt(durationMatch[1], 10);
      const unit = durationMatch[2].toLowerCase();
      if (!isNaN(qty) && qty > 0) {
        let computedDue = nowDate;
        if (unit.startsWith('day') || unit === 'araw') {
          computedDue = addDays(nowDate, qty);
          dueDurationLabel = `${qty} ${qty === 1 ? 'day' : 'days'}`;
        } else if (unit.startsWith('week') || unit === 'linggo') {
          computedDue = addWeeks(nowDate, qty);
          dueDurationLabel = `${qty} ${qty === 1 ? 'week' : 'weeks'}`;
        } else if (unit.startsWith('month') || unit === 'buwan') {
          computedDue = addMonths(nowDate, qty);
          dueDurationLabel = `${qty} ${qty === 1 ? 'month' : 'months'}`;
        }
        dueDateLabel = format(computedDue, 'MMM d, yyyy');
        textWithoutDuration = text.replace(durationMatch[0], ' ');
      }
    } else if (/\b(tomorrow|bukas)\b/i.test(lower)) {
      dueDateLabel = format(addDays(nowDate, 1), 'MMM d, yyyy');
      dueDurationLabel = '1 day';
    } else if (/\b(next\s+week|susunod\s+na\s+linggo)\b/i.test(lower)) {
      dueDateLabel = format(addWeeks(nowDate, 1), 'MMM d, yyyy');
      dueDurationLabel = '1 week';
    } else if (/\b(next\s+month|susunod\s+na\s+buwan)\b/i.test(lower)) {
      dueDateLabel = format(addMonths(nowDate, 1), 'MMM d, yyyy');
      dueDurationLabel = '1 month';
    }

    const numMatches = textWithoutDuration.match(/(?:[p₱]\s*)?\b\d+(?:,\d{3})*(?:\.\d{1,2})?(?:k)?\b/gi);
    if (numMatches && numMatches.length > 0) {
      let amount = 0;
      for (const m of numMatches) {
        let cleanVal = m.replace(/[p₱,\s]/gi, '').toLowerCase();
        let val = 0;
        if (cleanVal.endsWith('k')) {
          val = parseFloat(cleanVal.slice(0, -1)) * 1000;
        } else {
          val = parseFloat(cleanVal);
        }
        if (val > amount) amount = val;
      }

      if (amount > 0) {
        const isReceivable = /\b(?:receivable|recievable|receivables|recievables|collectible|collectibles)\b/i.test(lower);

        // Detect if user is saying "I owe" vs "they owe me / receivable"
        const isIOwe =
          !isReceivable &&
          (lower.includes('i owe') ||
            lower.includes('i owed') ||
            lower.includes('utang ko') ||
            lower.includes('may utang ako') ||
            lower.includes('umutang ako') ||
            lower.includes('nagkautang ako') ||
            lower.includes('borrowed from') ||
            lower.includes('payable'));

        const isLent =
          isReceivable ||
          (!isIOwe &&
            (lower.includes('pautang') ||
              lower.includes('nagpautang') ||
              lower.includes('pinautang') ||
              lower.includes('lent') ||
              lower.includes('owes me') ||
              lower.includes('owe me') ||
              lower.includes('own me') ||
              lower.includes('utang sa akin') ||
              lower.includes('utang sakin') ||
              lower.includes('utang sa kin') ||
              lower.includes('utang to me') ||
              (lower.includes('to me') && lower.includes('utang'))));

        // Extract counterparty / person name
        let person = '';
        // Pattern 1: "add 300 gino i owe" or "300 gino i owe"
        const amtPersonMatch = textWithoutDuration.match(/(?:add\s+)?(?:\d+(?:,\d{3})*(?:\.\d+)?(?:k)?)\s+([a-zA-Z0-9_\-]+)\s+(?:i\s+owe|who\s+i\s+owe|that\s+i\s+owe)/i);
        if (amtPersonMatch) {
          person = amtPersonMatch[1].trim();
        } else {
          // Pattern 2: "gino 300 i owe" or "gino i owe 300"
          const personAmtMatch = textWithoutDuration.match(/\b([a-zA-Z0-9_\-]+)\s+(?:(?:\d+(?:,\d{3})*(?:\.\d+)?(?:k)?)\s+)?(?:i\s+owe|that\s+i\s+owe)/i);
          if (personAmtMatch && !/^(?:add|i|owe|money|debt|utang)$/i.test(personAmtMatch[1])) {
            person = personAmtMatch[1].trim();
          } else {
            // Pattern 3: "i owe gino 300" or "owe money to gino 300"
            const iOweMatch = textWithoutDuration.match(/\b(?:i\s+owe|owe)\s+(?:money\s+(?:to|on)\s+)?([a-zA-Z0-9_\-]+)\s+(?:\d+)/i);
            if (iOweMatch) {
              person = iOweMatch[1].trim();
            } else {
              // Pattern 4: "Cham owes me", "Cham owe me", "Cham has an utang"
              const subjectMatch = textWithoutDuration.match(/\b([a-zA-Z0-9_\-]+)\s+(?:owes?\s+me|own\s+me|has\s+(?:an\s+)?utang)/i);
              if (subjectMatch) {
                person = subjectMatch[1].trim();
              } else {
                // Pattern 5: "to Cham", "kay Cham", "kina Cham", "from Cham", "galing kay Cham"
                const targetMatch = textWithoutDuration.match(/(?:to|kay|kina|from|galing\s+kay|galing\s+sa)\s+([a-zA-Z0-9_\-]+)/i);
                if (targetMatch) {
                  person = targetMatch[1].trim();
                } else {
                  // Pattern 6: "pinautang si Cham", "pautang kay Cham"
                  const lentMatch = textWithoutDuration.match(/(?:pinautang|nagpautang|pautang)\s+(?:si|ni)?\s*([a-zA-Z0-9_\-]+)/i);
                  if (lentMatch) {
                    person = lentMatch[1].trim();
                  }
                }
              }
            }
          }
        }

        // Stopwords & pronouns filtering
        const stopWords = new Set([
          'add', 'i', 'owe', 'owed', 'a', 'an', 'the', 'money', 'on', 'to', 'him', 'her', 'them',
          'me', 'from', 'my', 'debt', 'utang', 'loan', 'pautang', 'cash', 'gcash', 'maya',
          'bpi', 'gotyme', 'kay', 'si', 'ni', 'sa', 'akin', 'sakin', 'ko', 'mo', 'na', 'ng', 'din', 'rin', 'please',
          'ako', 'ikaw', 'ka', 'siya', 'kami', 'tayo', 'kayo', 'sila', 'namin', 'natin', 'ninyo', 'nila',
          'other', 'people', 'human', 'card', 'bank', 'account',
          'receivable', 'recievable', 'receivables', 'recievables', 'collectible', 'collectibles', 'payable', 'payables',
          'after', 'in', 'within', 'due', 'day', 'days', 'week', 'weeks', 'month', 'months',
          'araw', 'linggo', 'buwan', 'next', 'tomorrow', 'bukas', 'pagkatapos', 'loob', 'susunod', 'new', 'create'
        ]);

        if (stopWords.has(person.toLowerCase()) || !person) {
          // Token fallback: find the remaining non-stopword token
          const tokens = textWithoutDuration.replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/).filter(w => w && isNaN(Number(w)));
          const candidate = tokens.find(t => !stopWords.has(t.toLowerCase()));
          if (candidate) {
            person = candidate;
          } else {
            person = '';
          }
        }

        const formattedPerson = person ? person.charAt(0).toUpperCase() + person.slice(1) : '';
        const dueSuffix = dueDateLabel ? ` (Due ${dueDateLabel})` : '';

        const categoryId = isLent ? 'Lent' : 'Debt';
        const note = isReceivable
          ? (formattedPerson
              ? `Cash Receivable - ${formattedPerson}${dueSuffix}`
              : `Cash Receivable${dueSuffix}`)
          : isLent
            ? (formattedPerson ? `${formattedPerson} owes me${dueSuffix}` : `Pautang (Owed to Me)${dueSuffix}`)
            : (formattedPerson ? `Debt to ${formattedPerson}${dueSuffix}` : `Utang / Debt${dueSuffix}`);

        // Only link/deduct from a funded card if user explicitly paid/lent via a card (e.g. "gamit GCash", "via BPI")
        // Do NOT deduct from Physical Cash when user simply writes "cash receivable 10000"
        let bankName = isReceivable ? 'Cash Receivable' : (isLent ? 'Personal Receivable' : 'Personal Debt');
        const usedExplicitPaymentMethod = /\b(?:gamit|using|via|thru|through|from)\b/i.test(lower);
        if (!isReceivable || usedExplicitPaymentMethod) {
          const sortedAliases = Object.keys(BANK_ALIASES).sort((a, b) => b.length - a.length);
          for (const alias of sortedAliases) {
            if (alias === 'cash') {
              if (!isReceivable && /\bcash\b/i.test(lower) && !/\bgcash\b/i.test(lower)) {
                bankName = 'Physical Cash';
                break;
              }
            } else {
              const escaped = alias.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
              if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
                bankName = normalizeBankName(alias);
                break;
              }
            }
          }
        }

        try {
          const id = uuidv4();
          const now = Date.now();
          await db.execute(
            'INSERT INTO transactions (id, amount, date, categoryId, type, note, bankName) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id, amount, now, categoryId, 'expense', note, bankName]
          );

          // Only deduct balance if user explicitly lent from a funded card/wallet (never deduct for future Cash Receivable)
          if (
            !isReceivable &&
            bankName !== 'Personal Debt' &&
            bankName !== 'Personal Receivable' &&
            bankName !== 'Cash Receivable'
          ) {
            await db.execute('UPDATE cards SET balance = balance - ? WHERE LOWER(bankName) = LOWER(?)', [amount, bankName]);
          }

          DeviceEventEmitter.emit('transactions_updated');
          DeviceEventEmitter.emit('cards_updated');

          const dueInfoEn = dueDateLabel ? `\n• Expected Due Date: **${dueDateLabel}** (after ${dueDurationLabel})` : '';
          const dueInfoTl = dueDateLabel ? `\n• Inaasahang Petsa: **${dueDateLabel}** (pagkatapos ng ${dueDurationLabel})` : '';

          const replyMsg = isReceivable
            ? (tagalog
                ? `📋 Na-record na ang **${note}** (**${formatCurrency(amount)}**)!${dueInfoTl}\n\nMakikita mo ito agad sa **Debt & Payoff Tracker** → **Owed to Me** at pwede mong i-tap ang **Collect** kapag natanggap mo na!`
                : `📋 Recorded **${note}** (**${formatCurrency(amount)}**)!${dueInfoEn}\n\nAdded in real time to your **Debt & Payoff Tracker** → **Owed to Me**. Tap **Collect** once received!`)
            : isLent
              ? (tagalog
                  ? `📋 Naitala ang pautang: **${note}** (**${formatCurrency(amount)}**).${dueInfoTl} Makikita mo ito sa iyong **Debt & Payoff Tracker** sa ilalim ng **Owed to Me**!`
                  : `📋 Recorded receivable: **${note}** (**${formatCurrency(amount)}**).${dueInfoEn} Added to your **Debt & Payoff Tracker** under **Owed to Me**!`)
              : (tagalog
                  ? `📋 Naitala ang utang: **${note}** (**${formatCurrency(amount)}**).${dueInfoTl} Naidagdag na ito sa iyong **Debt & Payoff Tracker** sa **I Owe**!`
                  : `📋 Recorded debt: **${note}** (**${formatCurrency(amount)}**).${dueInfoEn} Added to your **Debt & Payoff Tracker** under **I Owe**!`);

          return {
            executed: true,
            message: replyMsg,
          };
        } catch (e) {
          console.error('Failed to process debt/lent intent:', e);
        }
      }
    }
  }

  // ── 3.6. DEBT REPAYMENT / COLLECTED LENT INTENT ─────────────────
  // Matches: "Cham paid me 500", "nagbayad na si cham 500", "bayad na si cham 500", "cham paid 500"
  const isRepaymentIntent =
    !isQuestionOrTutorial &&
    (/\b(?:paid\s+me|nagbayad|nag-bayad|bayad\s+na)\b/i.test(lower) ||
      (lower.includes('paid') && (lower.includes('utang') || lower.includes('debt') || lower.includes('lent'))));

  if (isRepaymentIntent) {
    const numMatches = text.match(/(?:[p₱]\s*)?\b\d+(?:,\d{3})*(?:\.\d{1,2})?(?:k)?\b/gi);
    if (numMatches && numMatches.length > 0) {
      let amount = 0;
      for (const m of numMatches) {
        let cleanVal = m.replace(/[p₱,\s]/gi, '').toLowerCase();
        let val = cleanVal.endsWith('k') ? parseFloat(cleanVal.slice(0, -1)) * 1000 : parseFloat(cleanVal);
        if (val > amount) amount = val;
      }

      if (amount > 0) {
        const pMatch =
          text.match(/(?:si|ni|from|galing\s+kay|by)?\s*([a-zA-Z0-9_\-]+)\s+(?:paid|nagbayad|bayad)/i) ||
          text.match(/(?:paid|nagbayad|bayad\s+na)\s+(?:si|ni)?\s*([a-zA-Z0-9_\-]+)/i);
        let person = pMatch ? pMatch[1].trim() : '';
        if (/^(?:my|the|a|an|ang|mga|sa|ko|mo|natin|namin|me|akin|sakin)$/i.test(person)) person = '';
        const formattedPerson = person ? person.charAt(0).toUpperCase() + person.slice(1) : '';

        try {
          const lentRows = await db.execute(
            "SELECT * FROM transactions WHERE categoryId = 'Lent' OR LOWER(note) LIKE '%owes me%' OR LOWER(note) LIKE '%pautang%' ORDER BY date DESC"
          );
          const allLent = lentRows.rows?._array || [];
          let matchedTx =
            allLent.find((t: any) =>
              formattedPerson && (t.note || '').toLowerCase().includes(formattedPerson.toLowerCase())
            ) || allLent.find((t: any) => t.amount === amount);

          if (matchedTx) {
            await db.execute('DELETE FROM transactions WHERE id = ?', [matchedTx.id]);
          }

          const id = uuidv4();
          const now = Date.now();
          const noteStr = formattedPerson ? `Collected payment from ${formattedPerson}` : 'Collected debt repayment';
          await db.execute(
            'INSERT INTO transactions (id, amount, date, categoryId, type, note, bankName) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id, amount, now, 'Debt Repayment', 'income', noteStr, 'Physical Cash']
          );
          await db.execute(
            "UPDATE cards SET balance = balance + ? WHERE LOWER(bankName) = 'cash' OR LOWER(bankName) = 'physical cash'",
            [amount]
          );

          DeviceEventEmitter.emit('transactions_updated');

          const replyMsg = tagalog
            ? `🎉 Na-settle na ang pautang${formattedPerson ? ` ni **${formattedPerson}**` : ''} (**${formatCurrency(amount)}**)! Na-record ito bilang natanggap na bayad at naidagdag sa iyong Cash balance.`
            : `🎉 Settled debt repayment${formattedPerson ? ` from **${formattedPerson}**` : ''} (**${formatCurrency(amount)}**)! Recorded as received income and added to your Cash balance.`;

          return { executed: true, message: replyMsg };
        } catch (e) {
          console.error('Failed to process repayment intent:', e);
        }
      }
    }
  }

  // ── 4. EXPENSE / INCOME / TRANSFER TRANSACTION INTENT ──────────
  // Matches:
  // "bumili ako ng jollibee gamit gcash 200", "bought coffee 150 from gotyme",
  // "bili ng coffee 190 sa maya", "tshirt 300 bdo", "sweldo 25000 sa bpi"
  // If the target card does NOT exist in the wallet yet, Geko AI prompts for the
  // starting balance of that card first, then auto-creates the card and deducts the amount!
  const isNonTransactionQuery =
    isQuestionOrTutorial ||
    /\b(magkano|how much|what is|what are|aabot|kaya ba|kakayanin|afford|can i buy|can i spend|should i buy|pwede ba|pila|ilan|ano|when|kailan|where|saan|why|bakit|actually|pala|cutoff|cut off|cut-off|payday|cards balance|card balance|wallet balance|list my card|list card|list wallet|show my cards|empty card|zero balance|0 balance|walang laman|may laman|spend today|spent today|spend this day|spent this day|gastos ngayong araw|this week|whole week)\b/i.test(
      lower
    );

  const hasTransactionSignal =
    /\b(bumili|bili|binili|bought|spent|spend|gastos|gumastos|nagastos|nagbayad|bayad|paid|pay|kain|kumain|order|nag-order|ordered|transfer|nagtransfer|lipat|withdraw|nagwithdraw|kuha cash|sweldo|sahod|salary|income|deposit|deposited|cash in|cashin|top up|topup|received|receive|got paid|nawala|nawalan|lost|stolen|nanakaw|nahulog|gamit|using|via|thru|through)\b/i.test(
      lower
    ) ||
    Object.values(CATEGORY_KEYWORDS).some(kwList => kwList.some(kw => lower.includes(kw)));

  if (!isNonTransactionQuery && hasTransactionSignal) {
    const candidateTransactions = parseTransactionsFromText(text);
    const validTransactions = candidateTransactions.filter(t => t.amount > 0);

    if (validTransactions.length > 0) {
      try {
        const allCardsRes = await db.execute('SELECT * FROM cards');
        const allCards = allCardsRes.rows?._array || [];

        // Check if any non-transfer transaction targets a card that does NOT exist in the wallet yet
        const firstTx = validTransactions[0];
        if (firstTx.type !== 'transfer' && firstTx.type !== 'credit_payment') {
          const rawTargetBank = firstTx.bankName || detectBank(text) || 'Cash';
          const targetBank = normalizeBankName(rawTargetBank);
          const isVirtualDebt = ['personal debt', 'personal receivable', 'utang', 'debt', 'lent', 'pautang'].includes(
            targetBank.toLowerCase()
          );

          if (!isVirtualDebt) {
            const existingCard = findExistingCard(allCards, targetBank);

            if (!existingCard) {
              // Card does NOT exist in the wallet! Store pending transaction and ask for starting balance.
              const normalizedTxs = validTransactions.map(t => ({
                ...t,
                bankName: targetBank,
                type: (t.type === 'credit_purchase' ? 'expense' : t.type) as ParsedTransaction['type'],
              }));

              pendingMissingCardTx = {
                bankName: targetBank,
                transactions: normalizedTxs,
                isTagalog: tagalog,
                timestamp: Date.now(),
              };

              const totalAmount = normalizedTxs.reduce((sum, t) => sum + t.amount, 0);
              const notesLabel = normalizedTxs.map(t => t.note).join(', ');
              const isAllIncome = normalizedTxs.every(t => t.type === 'income');

              return {
                executed: true,
                message: tagalog
                  ? `💳 Wala ka pang **${targetBank}** card sa iyong wallet!\n\nMagkano ang **starting balance** ng iyong **${targetBank}** bago ${isAllIncome ? 'idagdag' : 'ibawas'} ang **${formatCurrency(totalAmount)}** (**${notesLabel}**)?`
                  : `💳 You don't have a **${targetBank}** card in your wallet yet!\n\nHow much will be the **starting balance** of your **${targetBank}** before ${isAllIncome ? 'adding' : 'deducting'} **${formatCurrency(totalAmount)}** (**${notesLabel}**)?`,
              };
            }
          }
        } else if (firstTx.type === 'transfer') {
          // For transfer, check if sourceBank exists
          const srcBank = normalizeBankName(firstTx.sourceBank || 'Maya');
          const existingSrc = findExistingCard(allCards, srcBank);
          if (!existingSrc) {
            pendingMissingCardTx = {
              bankName: srcBank,
              transactions: [
                {
                  ...firstTx,
                  type: 'expense',
                  bankName: srcBank,
                },
              ],
              isTagalog: tagalog,
              timestamp: Date.now(),
            };
            return {
              executed: true,
              message: tagalog
                ? `💳 Wala ka pang **${srcBank}** card sa iyong wallet!\n\nMagkano ang **starting balance** ng iyong **${srcBank}** bago i-transfer ang **${formatCurrency(firstTx.amount)}**?`
                : `💳 You don't have a **${srcBank}** card in your wallet yet!\n\nHow much will be the **starting balance** of your **${srcBank}** before transferring **${formatCurrency(firstTx.amount)}**?`,
            };
          }
        }

        // Card already exists in the wallet -> execute transaction immediately!
        const savedItems: { tx: ParsedTransaction; resolvedBankName: string; updatedBalance?: number; isCreditCard?: boolean }[] = [];

        for (const item of validTransactions) {
          const newId = uuidv4();
          const date = Date.now();
          const rawBank = item.bankName || detectBank(text) || 'Cash';
          const normalizedBank = normalizeBankName(rawBank);
          const matchedCard = findExistingCard(allCards, normalizedBank);
          const resolvedBankName = matchedCard ? matchedCard.bankName : normalizedBank;

          await db.execute(
            'INSERT INTO transactions (id, amount, date, categoryId, type, note, bankName) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [newId, item.amount, date, item.categoryId, item.type, item.note, resolvedBankName]
          );

          let updatedBalance: number | undefined;
          let isCreditCard = false;

          if (item.type === 'transfer') {
            const src = normalizeBankName(item.sourceBank || 'Maya');
            const dst = normalizeBankName(item.destinationBank || 'MariBank');
            const srcCard = findExistingCard(allCards, src);
            const dstCard = findExistingCard(allCards, dst);
            if (srcCard) {
              const newSrcBal = Number(srcCard.balance || 0) - item.amount;
              await db.execute('UPDATE cards SET balance = ? WHERE id = ?', [newSrcBal, srcCard.id]);
              srcCard.balance = newSrcBal;
            }
            if (dstCard) {
              const newDstBal = Number(dstCard.balance || 0) + item.amount;
              await db.execute('UPDATE cards SET balance = ? WHERE id = ?', [newDstBal, dstCard.id]);
              dstCard.balance = newDstBal;
            } else {
              const dstStyle = getBankStyle(dst);
              const dstId = uuidv4();
              const dstNum = dstStyle.type === 'CASH' ? 'CASH' : `**** ${Math.floor(1000 + Math.random() * 9000)}`;
              await db.execute(
                'INSERT INTO cards (id, bankName, balance, color1, color2, cardNumber, budget, type, paymentNetwork) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [dstId, dst, item.amount, dstStyle.c1, dstStyle.c2, dstNum, 0, dstStyle.type, dstStyle.paymentNetwork || 'MASTERCARD']
              );
            }
          } else if (matchedCard) {
            if (matchedCard.type === 'CREDIT_CARD') {
              isCreditCard = true;
              const newDebt =
                item.type === 'income' || item.type === 'credit_payment'
                  ? Math.max(0, Number(matchedCard.outstandingBalance || 0) - item.amount)
                  : Number(matchedCard.outstandingBalance || 0) + item.amount;
              const newAvail =
                item.type === 'income' || item.type === 'credit_payment'
                  ? Number(matchedCard.availableCredit || 0) + item.amount
                  : Math.max(0, Number(matchedCard.availableCredit || 0) - item.amount);
              await db.execute('UPDATE cards SET outstandingBalance = ?, availableCredit = ? WHERE id = ?', [
                newDebt,
                newAvail,
                matchedCard.id,
              ]);
              matchedCard.outstandingBalance = newDebt;
              updatedBalance = newDebt;
            } else {
              const curBal = Number(matchedCard.balance || 0);
              const nextBal = item.type === 'income' ? curBal + item.amount : curBal - item.amount;
              await db.execute('UPDATE cards SET balance = ? WHERE id = ?', [nextBal, matchedCard.id]);
              matchedCard.balance = nextBal;
              updatedBalance = nextBal;
            }
          }

          savedItems.push({ tx: item, resolvedBankName, updatedBalance, isCreditCard });
        }

        DeviceEventEmitter.emit('transactions_updated');
        DeviceEventEmitter.emit('cards_updated');

        // Calculate recent habit streaks (Food streak, Coffee count, Alak count in the past 7 days)
        let streaks: HabitStreakContext = { foodStreakCount: 0, coffeeCount: 0, alakCount: 0 };
        try {
          const recentTxRes = await db.execute(
            "SELECT note, categoryId, date FROM transactions WHERE type = 'expense' OR type = 'credit_purchase' ORDER BY date DESC LIMIT 25"
          );
          const recentRows = (recentTxRes.rows?._array || []) as any[];
          const oneWeekAgo = Date.now() - 7 * 86400000;

          let fStreak = 0;
          let fStreakBroken = false;
          let cCount = 0;
          let aCount = 0;

          for (const r of recentRows) {
            const rNote = `${r.note || ''} ${r.categoryId || ''}`;
            const rDate = Number(r.date || Date.now());
            const rIsAlak = ALAK_REGEX.test(rNote);
            const rIsCoffee = COFFEE_REGEX.test(rNote);
            const rIsFood = !rIsAlak && !rIsCoffee && (r.categoryId === 'Food' || FOOD_ITEM_REGEX.test(rNote));

            if (rDate >= oneWeekAgo) {
              if (rIsAlak) aCount++;
              if (rIsCoffee) cCount++;
            }

            if (!fStreakBroken) {
              if (rIsFood) {
                fStreak++;
              } else {
                fStreakBroken = true;
              }
            }
          }

          streaks = { foodStreakCount: fStreak, coffeeCount: cCount, alakCount: aCount };
        } catch (e) {}

        if (savedItems.length === 1) {
          const { tx: single, resolvedBankName, updatedBalance, isCreditCard } = savedItems[0];
          const balSuffix =
            updatedBalance !== undefined
              ? isCreditCard
                ? tagalog
                  ? ` (Kasalukuyang utang sa **${resolvedBankName}**: **${formatCurrency(updatedBalance)}**)`
                  : ` (Current **${resolvedBankName}** debt: **${formatCurrency(updatedBalance)}**)`
                : tagalog
                  ? ` (Natitirang balance sa **${resolvedBankName}**: **${formatCurrency(updatedBalance)}**)`
                  : ` (New **${resolvedBankName}** balance: **${formatCurrency(updatedBalance)}**)`
              : '';

          if (single.type === 'transfer') {
            return {
              executed: true,
              message: tagalog
                ? `✓ Na-transfer na ang **${formatCurrency(single.amount)}** mula **${single.sourceBank}** papunta sa **${single.destinationBank}**.`
                : `✓ Transferred **${formatCurrency(single.amount)}** from **${single.sourceBank}** to **${single.destinationBank}**.`,
            };
          }

          if (single.type === 'income') {
            return {
              executed: true,
              message: tagalog
                ? `✓ Na-record na ang natanggap mong **${single.note}** worth **+${formatCurrency(single.amount)}** sa **${resolvedBankName}**!${balSuffix}`
                : `✓ Logged **+${formatCurrency(single.amount)}** income (**${single.note}**) to **${resolvedBankName}**.${balSuffix}`,
            };
          }

          return {
            executed: true,
            message: tagalog
              ? `✓ Na-record na ang **${single.note}** worth **${formatCurrency(single.amount)}** (${single.categoryId}). Nabawas na ito sa **${resolvedBankName}** card mo!${balSuffix}`
              : `✓ Logged **${formatCurrency(single.amount)}** expense for **${single.note}** (${single.categoryId}) on **${resolvedBankName}**.${balSuffix}`,
            followUpMessage: buildExpenseFollowUpRoast(
              single.amount,
              single.note,
              (updatedBalance !== undefined ? updatedBalance : 0) + single.amount,
              updatedBalance !== undefined ? updatedBalance : 0,
              tagalog,
              1,
              streaks
            ),
          };
        } else {
          const listStr = savedItems
            .map(i => `• **${i.tx.note}**: **${formatCurrency(i.tx.amount)}** [${i.resolvedBankName}]`)
            .join('\n');
          const lastItem = savedItems[savedItems.length - 1];
          const totalMultiSpent = savedItems.reduce((sum, i) => sum + i.tx.amount, 0);
          const multiNotes = savedItems.map(i => i.tx.note).join(', ');
          const balLine =
            lastItem.updatedBalance !== undefined
              ? tagalog
                ? `\n\nNatitirang balance sa **${lastItem.resolvedBankName}**: **${formatCurrency(lastItem.updatedBalance)}**`
                : `\n\nNew **${lastItem.resolvedBankName}** balance: **${formatCurrency(lastItem.updatedBalance)}**`
              : '';
          return {
            executed: true,
            message: tagalog
              ? `✓ Na-record ko na ang ${savedItems.length} transactions:\n${listStr}${balLine}`
              : `✓ Logged ${savedItems.length} transactions:\n${listStr}${balLine}`,
            followUpMessage: buildExpenseFollowUpRoast(
              totalMultiSpent,
              multiNotes,
              (lastItem.updatedBalance !== undefined ? lastItem.updatedBalance : 0) + totalMultiSpent,
              lastItem.updatedBalance !== undefined ? lastItem.updatedBalance : 0,
              tagalog,
              savedItems.length,
              streaks
            ),
          };
        }
      } catch (e) {
        console.error('Failed to process transaction intent:', e);
      }
    }
  }

  return { executed: false };
};
