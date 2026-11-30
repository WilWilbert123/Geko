import { Card } from '../hooks/useCards';
import { getBankTheme } from './bankThemes';

export interface ExtractedCardInfo {
  id?: string;
  bankName: string;
  balance?: number;
  type?: string;
  color1: string;
  color2: string;
  cardNumber?: string;
}

const KNOWN_BANKS = [
  'GCash',
  'GoTyme',
  'BPI',
  'Maya',
  'PNB',
  'BDO',
  'MariBank',
  'SeaBank',
  'Metrobank',
  'UnionBank',
  'Landbank',
  'Security Bank',
  'RCBC',
  'EastWest',
  'Chinabank',
  'HSBC',
  'CIMB Bank',
  'CIMB',
  'Tonik',
  'OwnBank',
  'Komo',
  'DiskarTech',
  'Salmon',
  'UNO Bank',
  'UnionDigital',
  'OFBank',
  'Netbank',
  'Zed',
  'Wise',
  'GrabPay',
  'ShopeePay',
  'PayPal',
  'Payoneer',
  'Beep',
  'PalawanPay',
  'BanKo',
  'Coins.ph',
  'CLiQQ',
  'Autosweep',
  'Easytrip',
  'SMAC',
  'Robinsons',
  'Puregold',
  'Mastercard',
  'Citibank',
  'PSBank',
  'AUB',
  'Maybank',
  'DBP',
  'Visa',
  'Physical Cash',
  'Cash',
];

// Canonical bank key normalization (GCash, GCash E-Wallet, GCash Wallet -> 'gcash')
export const getCanonicalBankKey = (bankName?: string): string => {
  if (!bankName) return '';
  const lower = bankName.toLowerCase().trim();
  if (lower === 'cash' || lower === 'physical cash') return 'cash'; // physical on-hand cash
  if (lower.startsWith('gcash') || lower.includes('gcash')) {
    return 'gcash';
  }
  if (lower.startsWith('maya') || lower.includes('paymaya')) {
    return 'maya';
  }
  if (lower.startsWith('gotyme') || lower.includes('gotyme')) {
    return 'gotyme';
  }
  if (lower.startsWith('maribank') || lower.includes('maribank') || lower.includes('mari bank')) {
    return 'maribank';
  }
  if (lower.startsWith('seabank') || lower.includes('seabank') || lower.includes('sea bank')) {
    return 'seabank';
  }
  if (lower.startsWith('grabpay') || lower.includes('grab pay') || lower.includes('grabpay')) {
    return 'grabpay';
  }
  if (lower.startsWith('shopeepay') || lower.includes('shopee pay') || lower.includes('shopee')) {
    return 'shopee';
  }
  return lower.replace(/\s+(e-wallet|ewallet|wallet|digital bank|bank|philippines|card)$/i, '').trim();
};

// Accurate word-boundary text matcher to prevent "Cash" matching inside "GCash"
const isBankInText = (bankName: string, text: string): boolean => {
  if (!bankName || !text) return false;
  const lowerBank = bankName.toLowerCase().trim();
  const lowerText = text.toLowerCase();

  if (lowerBank === 'cash') {
    // Strictly match standalone word "cash", ignore when part of "gcash"
    return /\bcash\b/i.test(text) && !/\bgcash\b/i.test(text);
  }

  // Exact word boundary check for bank names (e.g. \bBPI\b, \bGCash\b, \bGoTyme\b)
  const escaped = lowerBank.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  const regex = new RegExp(`\\b${escaped}\\b`, 'i');
  return regex.test(lowerText);
};

export const extractCardsFromText = (
  text: string,
  userCards: Card[] = []
): ExtractedCardInfo[] => {
  if (!text) return [];

  const cleanText = text.replace(/\*\*/g, '');

  // If Geko AI is asking a question for the starting balance of a non-existent card,
  // or sending a follow-up barkada roast reaction bubble, do NOT render a duplicate card badge!
  const isAskingStartingBalanceQuestion =
    cleanText.includes('?') &&
    /(?:magkano ang starting balance|how much will be the starting balance|how much is the starting balance|starting balance para sa iyong bagong|starting balance for your new)/i.test(
      cleanText
    ) &&
    !/(?:natitirang balance|bagong balance|new\s+.*?\s+balance:|na-create na|created your new)/i.test(cleanText);

  const isFollowUpRoastBubble =
    /(?:sobrang gastos mo|tama ka na kakagastos|tama kana kaka gastos|tama kana kakagastos|tama kana kaka kape|matigbak ka ngani|parahubog kana|bili ka naman ng alak|dildil ka talaga ng asin|dildil asin|anak ng mayor|anak ka ba ng ceo|arayyy mo boi|aray mo boi|mag-laylow ka muna|spending like you're the ceo)/i.test(
      cleanText
    ) &&
    !/(?:✓|na-record na ang|na-create na ang|logged\s+|created your new)/i.test(cleanText);

  if (isAskingStartingBalanceQuestion || isFollowUpRoastBubble) {
    return [];
  }

  const foundMap = new Map<string, ExtractedCardInfo>();

  // Helper to match a raw bank name string against userCards DB or KNOWN_BANKS
  const findMatchingBank = (str: string): { canonicalName: string; matchedCard?: Card } | null => {
    if (!str) return null;
    const cleanStr = str.trim().toLowerCase();

    // Ignore long sentences / paragraphs falsely captured by loose regex
    if (cleanStr.length > 25) return null;

    const targetKey = getCanonicalBankKey(cleanStr);

    // 1. Match against user's actual cards in DB using canonical key & word boundary
    const cardMatch = userCards.find(c => {
      const cKey = getCanonicalBankKey(c.bankName);
      if (cKey && cKey === targetKey) return true;
      return c.bankName.toLowerCase() === cleanStr || isBankInText(c.bankName, cleanStr);
    });

    if (cardMatch) {
      return { canonicalName: cardMatch.bankName, matchedCard: cardMatch };
    }

    // 2. Match against known bank list
    const knownMatch = KNOWN_BANKS.find(b => {
      const bKey = getCanonicalBankKey(b);
      if (bKey && bKey === targetKey) return true;
      return b.toLowerCase() === cleanStr || isBankInText(b, cleanStr);
    });

    if (knownMatch) {
      return { canonicalName: knownMatch };
    }

    return null;
  };

  const resolveAndSetCard = (bankName: string, parsedBal?: number, matchedCard?: Card) => {
    const key = getCanonicalBankKey(bankName);
    const theme = getBankTheme(bankName, matchedCard?.color1, matchedCard?.color2);

    const balance = parsedBal !== undefined && !isNaN(parsedBal)
      ? parsedBal
      : matchedCard
        ? (matchedCard.type === 'CREDIT_CARD' ? (matchedCard.outstandingBalance || 0) : matchedCard.balance)
        : 0;

    if (foundMap.has(key)) {
      // Deduplicate: If an entry already exists under this canonical key, update balance
      const existing = foundMap.get(key)!;
      if (parsedBal !== undefined && !isNaN(parsedBal)) {
        existing.balance = parsedBal;
      } else if ((existing.balance === 0 || existing.balance === undefined) && balance > 0) {
        existing.balance = balance;
      }
      if (!existing.id && matchedCard?.id) {
        existing.id = matchedCard.id;
        existing.bankName = matchedCard.bankName;
      }
    } else {
      foundMap.set(key, {
        id: matchedCard?.id || key,
        bankName: matchedCard ? matchedCard.bankName : bankName,
        balance,
        type: matchedCard?.type || (key === 'visa' ? 'CREDIT_CARD' : key === 'cash' ? 'CASH' : 'EWALLET'),
        color1: matchedCard?.color1 || theme.bg1,
        color2: matchedCard?.color2 || theme.bg2,
        cardNumber: matchedCard?.cardNumber || `•••• ${Math.floor(1000 + Math.random() * 9000)}`,
      });
    }
  };

  // Helper to extract confirmed final balance for any bank mentioned in action confirmations
  // Always prioritizes final/remaining/new/total balance (e.g. ₱800.00) over "Starting Balance: ₱1,000.00"
  const extractConfirmationBalance = (targetText: string): number | null => {
    // 1. Final / Remaining / New / Total balance pattern:
    const finalMatch = targetText.match(
      /(?:natitirang balance|remaining balance|bagong balance|total balance|kabuuang balance|final balance|current balance|balance is now|balance ngayon ay|new\s+[A-Za-z0-9\s.&-]{1,25}\s+balance)[^₱\d]*₱?\s*([\d,]+(?:\.\d+)?)/i
    );
    if (finalMatch) {
      const val = parseFloat(finalMatch[1].replace(/,/g, ''));
      if (!isNaN(val)) return val;
    }

    // 2. Initial / deposit with balance pattern (only used when there is no deduction/remaining balance):
    const withMatch = targetText.match(
      /(?:account with|card with|na may panimulang balance na|na may|panimulang balance)\s*₱?\s*([\d,]+(?:\.\d+)?)/i
    );
    if (withMatch) {
      const val = parseFloat(withMatch[1].replace(/,/g, ''));
      if (!isNaN(val)) return val;
    }

    return null;
  };

  const textConfirmedBal = extractConfirmationBalance(cleanText);

  // 1. Line list pattern (e.g. "BPI = 1,290" or "GCash: ₱280.00" or "Cash = 500")
  const lines = cleanText.split(/\r?\n/);
  for (const line of lines) {
    const listMatch = line.match(/^\s*([A-Za-z0-9\s-]+?)\s*[:=–-]\s*₱?\s*([\d,]+(?:\.\d+)?)\b/);
    if (listMatch) {
      const rawBank = listMatch[1].trim();
      const rawBal = parseFloat(listMatch[2].replace(/,/g, ''));
      const matchRes = findMatchingBank(rawBank);
      if (matchRes && !isNaN(rawBal)) {
        resolveAndSetCard(matchRes.canonicalName, rawBal, matchRes.matchedCard);
      }
    }
  }

  // 2. Sentence balance pattern (e.g. "balance sa GCash ay ₱500.00" or "Natitirang balance sa GCash: ₱800.00")
  const sentenceRegex = /(?:natitirang balance|bagong balance|remaining balance|balance|natitirang pera|pera|laman|remaining|owed)(?:\s+(?:mo|ko|ng|sa|in|on|for|from|ay))+\s+([A-Za-z0-9\s.&-]+?)(?:\s+(?:ay|is|na|sa|:|=|-))+\s*₱?\s*([\d,]+(?:\.\d+)?)/gi;
  let sMatch;
  while ((sMatch = sentenceRegex.exec(cleanText)) !== null) {
    const rawBank = sMatch[1] ? sMatch[1].trim() : '';
    const rawBal = parseFloat(sMatch[2].replace(/,/g, ''));
    if (rawBank) {
      const matchRes = findMatchingBank(rawBank);
      if (matchRes) {
        resolveAndSetCard(matchRes.canonicalName, !isNaN(rawBal) ? rawBal : undefined, matchRes.matchedCard);
      } else if (rawBank.length >= 2 && rawBank.length <= 22 && !isNaN(rawBal)) {
        resolveAndSetCard(rawBank, rawBal);
      }
    }
  }

  // 2.5. Direct confirmation pattern for "New <BankName> balance: ₱800.00" (including custom card names)
  const newBankBalMatch = cleanText.match(/\bNew\s+([A-Za-z0-9][A-Za-z0-9\s.&-]{0,22}?)\s+balance\s*:\s*₱?\s*([\d,]+(?:\.\d+)?)/i);
  if (newBankBalMatch) {
    const rawBank = newBankBalMatch[1].trim();
    const rawBal = parseFloat(newBankBalMatch[2].replace(/,/g, ''));
    const matchRes = findMatchingBank(rawBank);
    if (matchRes && !isNaN(rawBal)) {
      resolveAndSetCard(matchRes.canonicalName, rawBal, matchRes.matchedCard);
    } else if (!isNaN(rawBal)) {
      resolveAndSetCard(rawBank, rawBal);
    }
  }

  // 3. Check for specific cards mentioned with strict word boundaries in text
  for (const card of userCards) {
    const bKey = getCanonicalBankKey(card.bankName);
    const isMentioned = isBankInText(card.bankName, cleanText) || (bKey && isBankInText(bKey, cleanText));
    if (isMentioned) {
      // If the text explicitly confirms a total/new/remaining balance, prioritize that balance!
      const balToUse = textConfirmedBal !== null ? textConfirmedBal : undefined;
      resolveAndSetCard(card.bankName, balToUse, card);
    }
  }

  // 4. Fallback for KNOWN_BANKS:
  for (const kBank of KNOWN_BANKS) {
    const key = getCanonicalBankKey(kBank);
    const userCard = userCards.find(c => getCanonicalBankKey(c.bankName) === key);
    if (userCard) {
      if (isBankInText(kBank, cleanText)) {
        const balToUse = textConfirmedBal !== null ? textConfirmedBal : undefined;
        resolveAndSetCard(userCard.bankName, balToUse, userCard);
      }
    } else {
      const explicitlyUsedInReply = new RegExp(`(?:nabawas|nadagdag|naidagdag|na-add|recorded|deducted|added|created|create|na-create|success|logged|natitirang balance).*\\b${kBank.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'i').test(cleanText);
      if ((userCards.length === 0 || explicitlyUsedInReply) && isBankInText(kBank, cleanText)) {
        const balToUse = textConfirmedBal !== null ? textConfirmedBal : undefined;
        resolveAndSetCard(kBank, balToUse);
      }
    }
  }

  return Array.from(foundMap.values());
};
