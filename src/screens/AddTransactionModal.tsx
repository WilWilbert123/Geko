import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Keyboard,
  TouchableOpacity,
  ScrollView,
  Alert,
  DeviceEventEmitter,
} from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useTransactions } from '../hooks/useTransactions';
import { useCards } from '../hooks/useCards';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { PanGestureHandler } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, runOnJS } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  Coffee,
  ShoppingCart,
  Train,
  DollarSign,
  ArrowRightLeft,
  Zap,
  Gift,
  ScanLine,
  HeartPulse,
  Home,
  Briefcase,
  TrendingUp,
  Plus,
  CreditCard,
  Wallet,
  CheckCircle2,
  Sparkles,
  ChevronRight,
} from 'lucide-react-native';
import { ReceiptScannerModal } from '../components/receipt/ReceiptScannerModal';
import { ParsedReceipt } from '../services/receipt/receiptParser';
import { getBankTheme } from '../utils/bankThemes';

type Props = NativeStackScreenProps<RootStackParamList, 'AddTransaction'>;

interface QuickWalletPreset {
  name: string;
  type: 'EWALLET' | 'BANK' | 'CASH';
  color1: string;
  color2: string;
  network: 'VISA' | 'MASTERCARD' | 'OTHER';
  tag: string;
}

const QUICK_WALLET_PRESETS: QuickWalletPreset[] = [
  { name: 'GCash', type: 'EWALLET', color1: '#0026B3', color2: '#0055FF', network: 'VISA', tag: 'E-Wallet' },
  { name: 'Maya', type: 'EWALLET', color1: '#AD1457', color2: '#EC4899', network: 'VISA', tag: 'E-Wallet' },
  { name: 'GoTyme', type: 'BANK', color1: '#0F172A', color2: '#00D2C8', network: 'VISA', tag: 'Digital Bank' },
  { name: 'BPI', type: 'BANK', color1: '#8B0000', color2: '#C8102E', network: 'MASTERCARD', tag: 'Bank' },
  { name: 'BDO', type: 'BANK', color1: '#002B66', color2: '#004080', network: 'MASTERCARD', tag: 'Bank' },
  { name: 'Physical Cash', type: 'CASH', color1: '#0B0D12', color2: '#10B981', network: 'OTHER', tag: 'On-Hand Cash' },
  { name: 'SeaBank', type: 'BANK', color1: '#C2410C', color2: '#FF6B00', network: 'MASTERCARD', tag: 'Digital Bank' },
  { name: 'MariBank', type: 'BANK', color1: '#7A0F05', color2: '#FA5210', network: 'MASTERCARD', tag: 'Digital Bank' },
  { name: 'UnionBank', type: 'BANK', color1: '#C2410C', color2: '#EA580C', network: 'VISA', tag: 'Bank' },
  { name: 'Metrobank', type: 'BANK', color1: '#002277', color2: '#0044CC', network: 'VISA', tag: 'Bank' },
  { name: 'RCBC', type: 'BANK', color1: '#1E3A8A', color2: '#3B82F6', network: 'MASTERCARD', tag: 'Bank' },
  { name: 'Security Bank', type: 'BANK', color1: '#003830', color2: '#007366', network: 'MASTERCARD', tag: 'Bank' },
  { name: 'Landbank', type: 'BANK', color1: '#004D25', color2: '#0A8A43', network: 'MASTERCARD', tag: 'Bank' },
  { name: 'PNB', type: 'BANK', color1: '#854D0E', color2: '#EAB308', network: 'VISA', tag: 'Bank' },
  { name: 'Beep', type: 'EWALLET', color1: '#1E1B4B', color2: '#2563EB', network: 'OTHER', tag: 'Transit Card' },
];

const EXPENSE_CATEGORIES = [
  { id: 'Food', icon: Coffee },
  { id: 'Shopping', icon: ShoppingCart },
  { id: 'Transport', icon: Train },
  { id: 'Utilities', icon: Zap },
  { id: 'Health', icon: HeartPulse },
  { id: 'Housing', icon: Home },
];

const INCOME_CATEGORIES = [
  { id: 'Salary', icon: Briefcase },
  { id: 'Deposit', icon: DollarSign },
  { id: 'Bonus', icon: Gift },
  { id: 'Cash In', icon: Plus },
  { id: 'Freelance', icon: Zap },
  { id: 'Investment', icon: TrendingUp },
];

const TRANSFER_CATEGORIES = [
  { id: 'Transfer', icon: ArrowRightLeft },
];

export const AddTransactionModal: React.FC<Props> = ({ navigation }) => {
  const { colors, isDark } = useTheme();
  const { addTransaction, transferBetweenAccounts } = useTransactions();
  const { cards, isLoading: isCardsLoading, addCard } = useCards();

  // Show user's actual cards that are registered in their wallet
  const bankOptions = useMemo(() => {
    if (cards && cards.length > 0) {
      return cards.map((c) => {
        const theme = getBankTheme(c.bankName, c.color1, c.color2);
        const displayBal = c.type === 'CREDIT_CARD' ? (c.outstandingBalance || 0) : c.balance;
        return {
          id: c.id,
          name: c.bankName,
          color: c.color1 || theme.bg1,
          color2: c.color2 || theme.bg2,
          type: c.type,
          balance: displayBal,
          isCredit: c.type === 'CREDIT_CARD',
        };
      });
    }
    return [];
  }, [cards]);

  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  // Default to 'wallet' (Step 1: Add Wallet/Card) when the user has 0 cards, otherwise 'income' or 'expense'
  const [type, setType] = useState<'wallet' | 'income' | 'expense' | 'transfer'>('wallet');
  const [hasInitializedMode, setHasInitializedMode] = useState(false);

  // Quick Add Wallet state
  const [selectedWalletPreset, setSelectedWalletPreset] = useState<QuickWalletPreset>(QUICK_WALLET_PRESETS[0]);
  const [customWalletName, setCustomWalletName] = useState(QUICK_WALLET_PRESETS[0].name);
  const [walletStartingBalance, setWalletStartingBalance] = useState('');
  const [justCreatedCardName, setJustCreatedCardName] = useState<string | null>(null);

  const [category, setCategory] = useState('Salary');
  const [selectedBank, setSelectedBank] = useState(() => {
    if (cards && cards.length > 0) return cards[0].bankName;
    return '';
  });
  const [destinationBank, setDestinationBank] = useState(() => {
    if (cards && cards.length > 1) return cards[1].bankName;
    if (cards && cards.length === 1) return cards[0].bankName;
    return '';
  });
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!isCardsLoading && !hasInitializedMode) {
      if (cards.length === 0) {
        setType('wallet');
      } else {
        setType('expense');
        setCategory('Food');
      }
      setHasInitializedMode(true);
    }
  }, [isCardsLoading, cards.length, hasInitializedMode]);

  useEffect(() => {
    if (cards && cards.length > 0) {
      const exists = cards.some((c) => c.bankName.toLowerCase() === selectedBank.toLowerCase());
      if (!exists) {
        setSelectedBank(cards[0].bankName);
      }
      if (!destinationBank || !cards.some((c) => c.bankName.toLowerCase() === destinationBank.toLowerCase())) {
        setDestinationBank(cards.length > 1 ? cards[1].bankName : cards[0].bankName);
      }
    } else {
      setSelectedBank('');
      setDestinationBank('');
    }
  }, [cards, selectedBank, destinationBank]);

  const handleReceiptScanned = (parsed: ParsedReceipt) => {
    setAmount(parsed.total > 0 ? parsed.total.toString() : '');
    let itemNote = parsed.merchant;
    if (parsed.items && parsed.items.length > 0) {
      itemNote += `: ${parsed.items.map((it) => `${it.qty}x ${it.name}`).slice(0, 3).join(', ')}`;
    }
    setNote(itemNote);
    setType('expense');
    if (parsed.category) setCategory(parsed.category);
    if (parsed.suggestedBank) {
      const matchedCard = bankOptions.find(b => b.name.toLowerCase() === parsed.suggestedBank?.toLowerCase());
      if (matchedCard) {
        setSelectedBank(matchedCard.name);
      }
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const translateY = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const dismiss = () => {
    Keyboard.dismiss();
    navigation.goBack();
  };

  const handleTypeChange = (newType: 'wallet' | 'income' | 'expense' | 'transfer') => {
    Haptics.selectionAsync();
    setType(newType);
    if (newType === 'income') {
      setCategory('Salary');
    } else if (newType === 'expense') {
      setCategory('Food');
    } else if (newType === 'transfer') {
      setCategory('Transfer');
      if (destinationBank.toLowerCase() === selectedBank.toLowerCase()) {
        const alt = bankOptions.find((b) => b.name.toLowerCase() !== selectedBank.toLowerCase());
        if (alt) setDestinationBank(alt.name);
      }
    }
  };

  const handleSelectQuickPreset = (preset: QuickWalletPreset) => {
    Haptics.selectionAsync();
    setSelectedWalletPreset(preset);
    setCustomWalletName(preset.name);
  };

  const handleQuickCreateWallet = async (goToIncomeAfter: boolean = false) => {
    const cleanName = customWalletName.trim() || selectedWalletPreset.name;
    const initBal = parseFloat(walletStartingBalance.replace(/,/g, '')) || 0;
    const theme = getBankTheme(cleanName, selectedWalletPreset.color1, selectedWalletPreset.color2);

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await addCard({
        bankName: cleanName,
        balance: initBal,
        type: selectedWalletPreset.type,
        color1:
          cleanName.toLowerCase() === selectedWalletPreset.name.toLowerCase()
            ? selectedWalletPreset.color1
            : theme.bg1,
        color2:
          cleanName.toLowerCase() === selectedWalletPreset.name.toLowerCase()
            ? selectedWalletPreset.color2
            : theme.bg2,
        paymentNetwork:
          cleanName.toLowerCase() === selectedWalletPreset.name.toLowerCase()
            ? selectedWalletPreset.network
            : theme.network,
      });

      setSelectedBank(cleanName);
      setJustCreatedCardName(cleanName);
      setWalletStartingBalance('');

      if (goToIncomeAfter) {
        setType('income');
        setCategory('Salary');
      } else {
        dismiss();
      }
    } catch (e) {
      Alert.alert('Error', 'Could not create wallet card. Please try again.');
    }
  };

  const handleOpenFull3DCustomizer = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    dismiss();
    navigation.navigate('Main', { screen: 'Wallet' });
    setTimeout(() => {
      DeviceEventEmitter.emit('open_add_card_modal');
    }, 180);
  };

  const handleSave = async () => {
    if (cards.length === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setType('wallet');
      return;
    }

    const val = parseFloat(amount.replace(/,/g, ''));
    if (isNaN(val) || val <= 0) return;

    const targetAccount = selectedBank || cards[0].bankName;

    if (type === 'transfer') {
      if (targetAccount.toLowerCase() === destinationBank.toLowerCase()) {
        Alert.alert('Same Account', 'Please choose different source and destination accounts for a transfer.');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await transferBetweenAccounts({
        fromBank: targetAccount,
        toBank: destinationBank,
        amount: val,
        note,
        date: Date.now(),
      });
      dismiss();
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    let finalCategory = category;
    if (type === 'income' && !['Cash In', 'Deposit', 'Bonus', 'Salary', 'Freelance', 'Investment'].includes(finalCategory)) {
      finalCategory = 'Deposit';
    }
    await addTransaction({
      amount: val,
      type: type === 'income' ? 'income' : 'expense',
      categoryId: finalCategory,
      date: Date.now(),
      note,
      bankName: targetAccount,
    });
    dismiss();
  };

  const activeColor =
    type === 'wallet'
      ? colors.primary
      : type === 'income'
        ? colors.income
        : type === 'expense'
          ? colors.expense
          : '#3B82F6';

  const categoriesList =
    type === 'income' ? INCOME_CATEGORIES : type === 'transfer' ? TRANSFER_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <View style={styles.overlay}>
      <TouchableOpacity
        style={styles.backdropTouchable}
        activeOpacity={1}
        onPress={dismiss}
      />
      <PanGestureHandler
        activeOffsetY={[-10, 100]}
        failOffsetX={[-15, 15]}
        onGestureEvent={(e: any) => {
          if (e.nativeEvent.translationY > 0) {
            translateY.value = e.nativeEvent.translationY;
          }
        }}
        onEnded={(e: any) => {
          if (e.nativeEvent.translationY > 100) {
            runOnJS(dismiss)();
          } else {
            translateY.value = withSpring(0);
          }
        }}
      >
        <Animated.View style={[styles.container, { backgroundColor: colors.surface }, animatedStyle]}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          {/* Top Step / Mode Selector — "+ Wallet" is placed FIRST so users always see Add Wallet / Card before Income & Expense */}
          <View style={styles.typeSelector}>
            {(
              [
                { id: 'wallet', label: '+ Wallet', color: colors.primary },
                { id: 'income', label: 'Income', color: colors.income },
                { id: 'expense', label: 'Expense', color: colors.expense },
                { id: 'transfer', label: 'Transfer', color: '#3B82F6' },
              ] as const
            ).map((tab) => {
              const isSelected = type === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[
                    styles.typeButton,
                    isSelected
                      ? { backgroundColor: tab.color }
                      : { backgroundColor: colors.surfaceHighlight },
                  ]}
                  onPress={() => handleTypeChange(tab.id)}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.typeText,
                      { color: isSelected ? '#FFFFFF' : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {type === 'wallet' ? (
            /* ── STEP 1: QUICK ADD WALLET / CARD VIEW ── */
            <View>
              <View
                style={[
                  styles.onboardingBanner,
                  {
                    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5',
                    borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0',
                  },
                ]}
              >
                <View style={styles.onboardingBadgeRow}>
                  <View style={[styles.stepPill, { backgroundColor: colors.primary }]}>
                    <Text style={styles.stepPillText}>
                      {cards.length === 0 ? 'STEP 1 • START HERE' : 'ADD WALLET / CARD'}
                    </Text>
                  </View>
                  {cards.length > 0 && (
                    <Text style={[styles.walletCountBadge, { color: colors.textMuted }]}>
                      {cards.length} {cards.length === 1 ? 'wallet active' : 'wallets active'}
                    </Text>
                  )}
                </View>
                <Text style={[styles.onboardingTitle, { color: colors.text }]}>
                  {cards.length === 0
                    ? 'Add your first Wallet or Card first'
                    : 'Add a Wallet, Bank, or Card'}
                </Text>
                <Text style={[styles.onboardingSub, { color: colors.textMuted }]}>
                  {cards.length === 0
                    ? 'Pick your e-wallet, bank card, or cash account first so you can easily deposit your income, salary, and track expenses.'
                    : 'Select a popular wallet below or enter any custom card name and starting balance.'}
                </Text>
              </View>

              {/* Popular Wallets & Banks Quick Selector */}
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionLabel, { color: colors.textMuted, marginBottom: 0 }]}>
                  1. CHOOSE WALLET OR BANK PRESET
                </Text>
                <TouchableOpacity onPress={handleOpenFull3DCustomizer} activeOpacity={0.75}>
                  <Text style={[styles.linkText, { color: colors.primary }]}>100+ Presets & 3D →</Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                nestedScrollEnabled={true}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollContentContainer}
                style={styles.categoriesScroll}
              >
                {QUICK_WALLET_PRESETS.map((preset) => {
                  const isSelected = customWalletName.trim().toLowerCase() === preset.name.toLowerCase();
                  const alreadyExists = cards.some(
                    (c) => c.bankName.toLowerCase() === preset.name.toLowerCase()
                  );
                  return (
                    <TouchableOpacity
                      key={preset.name}
                      style={[
                        styles.walletPresetChip,
                        {
                          backgroundColor: isSelected ? preset.color1 : colors.surfaceHighlight,
                          borderColor: isSelected ? preset.color2 : colors.border,
                          borderWidth: isSelected ? 1.5 : 1,
                        },
                      ]}
                      onPress={() => handleSelectQuickPreset(preset)}
                      activeOpacity={0.85}
                    >
                      <View
                        style={[
                          styles.bankDot,
                          { backgroundColor: isSelected ? '#FFFFFF' : preset.color2 },
                        ]}
                      />
                      <View>
                        <Text
                          style={[
                            styles.categoryText,
                            { color: isSelected ? '#FFFFFF' : colors.text },
                          ]}
                        >
                          {preset.name}
                        </Text>
                        <Text
                          style={[
                            styles.bankBalanceSub,
                            {
                              color: isSelected
                                ? 'rgba(255,255,255,0.85)'
                                : alreadyExists
                                  ? colors.primary
                                  : colors.textMuted,
                            },
                          ]}
                        >
                          {alreadyExists ? '✓ In Wallet' : preset.tag}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Wallet Name & Starting Balance Inputs */}
              <View style={styles.walletInputsRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                    2. WALLET / CARD NAME
                  </Text>
                  <TextInput
                    style={[
                      styles.walletNameInput,
                      {
                        color: colors.text,
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                    placeholder="e.g. GCash, Maya, BPI..."
                    placeholderTextColor={colors.textMuted}
                    value={customWalletName}
                    onChangeText={setCustomWalletName}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                    3. STARTING BALANCE (₱)
                  </Text>
                  <TextInput
                    style={[
                      styles.walletNameInput,
                      {
                        color: colors.primary,
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                        fontWeight: '700',
                      },
                    ]}
                    placeholder="0.00 (or Salary)"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    value={walletStartingBalance}
                    onChangeText={setWalletStartingBalance}
                  />
                </View>
              </View>

              {/* Action Buttons */}
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
                onPress={() => handleQuickCreateWallet(false)}
                activeOpacity={0.85}
              >
                <Text style={styles.saveBtnText}>
                  {walletStartingBalance && parseFloat(walletStartingBalance) > 0
                    ? `Save ${customWalletName || 'Wallet'} with ₱${walletStartingBalance}`
                    : `Add ${customWalletName || 'Wallet'} to My Wallet`}
                </Text>
              </TouchableOpacity>

              <View style={styles.walletSecondaryActionsRow}>
                <TouchableOpacity
                  style={[
                    styles.secondaryWalletBtn,
                    { backgroundColor: colors.surfaceHighlight, borderColor: colors.border },
                  ]}
                  onPress={() => handleQuickCreateWallet(true)}
                  activeOpacity={0.8}
                >
                  <DollarSign size={14} color={colors.income} />
                  <Text style={[styles.secondaryWalletBtnText, { color: colors.text }]}>
                    Add & Log Income Next
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.secondaryWalletBtn,
                    { backgroundColor: colors.surfaceHighlight, borderColor: colors.border },
                  ]}
                  onPress={handleOpenFull3DCustomizer}
                  activeOpacity={0.8}
                >
                  <Sparkles size={14} color={colors.primary} />
                  <Text style={[styles.secondaryWalletBtnText, { color: colors.text }]}>
                    3D Customizer
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            /* ── INCOME / EXPENSE / TRANSFER VIEW ── */
            <View>
              {justCreatedCardName && (
                <View
                  style={[
                    styles.createdSuccessPill,
                    {
                      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5',
                      borderColor: colors.primary,
                    },
                  ]}
                >
                  <CheckCircle2 size={14} color={colors.primary} />
                  <Text style={[styles.createdSuccessText, { color: colors.text }]}>
                    Added <Text style={{ fontWeight: '800' }}>{justCreatedCardName}</Text>! Now you can log your income or expense.
                  </Text>
                </View>
              )}

              {/* Quick Receipt Auto-Fill Bar */}
              {type === 'expense' && (
                <TouchableOpacity
                  style={styles.scanReceiptBar}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setScannerOpen(true);
                  }}
                  activeOpacity={0.8}
                >
                  <ScanLine size={15} color="#D97706" />
                  <Text style={styles.scanReceiptBarText}>Scan Receipt / Bill to Auto-Fill</Text>
                </TouchableOpacity>
              )}

              {/* Account / Bank Selector Placed Prominently so User Always Sees Wallet First */}
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionLabel, { color: colors.textMuted, marginBottom: 0 }]}>
                  {type === 'transfer'
                    ? '1. FROM WALLET / ACCOUNT'
                    : type === 'income'
                      ? '1. DEPOSIT TO WALLET / CARD'
                      : '1. PAY FROM WALLET / CARD'}
                </Text>
                <TouchableOpacity
                  onPress={() => handleTypeChange('wallet')}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.linkText, { color: colors.primary }]}>+ Add New Wallet</Text>
                </TouchableOpacity>
              </View>

              {cards.length === 0 ? (
                /* Empty Wallet Guidance Card if user tapped Income/Expense without adding a card first */
                <TouchableOpacity
                  style={[
                    styles.emptyWalletPromptCard,
                    {
                      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.1)' : '#F0FDF4',
                      borderColor: colors.primary,
                    },
                  ]}
                  onPress={() => handleTypeChange('wallet')}
                  activeOpacity={0.85}
                >
                  <View style={[styles.emptyWalletIconCircle, { backgroundColor: colors.primary }]}>
                    <Wallet size={18} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.emptyWalletPromptTitle, { color: colors.text }]}>
                      Add a Wallet or Card First
                    </Text>
                    <Text style={[styles.emptyWalletPromptSub, { color: colors.textMuted }]}>
                      Tap here to add GCash, Maya, GoTyme, BPI, or Cash before adding {type}.
                    </Text>
                  </View>
                  <ChevronRight size={18} color={colors.primary} />
                </TouchableOpacity>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  nestedScrollEnabled={true}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.scrollContentContainer}
                  style={styles.categoriesScroll}
                >
                  {bankOptions.map((b) => {
                    const isSelected = selectedBank.toLowerCase() === b.name.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={b.name}
                        style={[
                          styles.categoryChip,
                          {
                            backgroundColor: isSelected ? b.color : colors.surfaceHighlight,
                            borderColor: isSelected ? b.color : colors.border,
                            borderWidth: 1,
                          },
                        ]}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setSelectedBank(b.name);
                        }}
                      >
                        <View
                          style={[
                            styles.bankDot,
                            { backgroundColor: isSelected ? '#FFFFFF' : b.color },
                          ]}
                        />
                        <View>
                          <Text
                            style={[
                              styles.categoryText,
                              { color: isSelected ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {b.name}
                          </Text>
                          {b.balance !== undefined && (
                            <Text
                              style={[
                                styles.bankBalanceSub,
                                {
                                  color: isSelected
                                    ? 'rgba(255,255,255,0.85)'
                                    : colors.textMuted,
                                },
                              ]}
                            >
                              ₱
                              {Number(b.balance).toLocaleString('en-US', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}

                  {/* Quick Add Card Shortcut Pill */}
                  <TouchableOpacity
                    style={[
                      styles.addCardQuickChip,
                      { borderColor: colors.primary, backgroundColor: colors.surfaceHighlight },
                    ]}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      handleTypeChange('wallet');
                    }}
                  >
                    <Plus size={14} color={colors.primary} />
                    <Text style={[styles.addCardQuickText, { color: colors.primary }]}>
                      Add Wallet
                    </Text>
                  </TouchableOpacity>
                </ScrollView>
              )}

              {/* Amount Input */}
              <TextInput
                style={[styles.input, { color: activeColor, borderBottomColor: colors.border }]}
                placeholder="0.00"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={setAmount}
              />

              {type === 'transfer' ? (
                <>
                  <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                    2. TO WALLET / ACCOUNT
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    nestedScrollEnabled={true}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.scrollContentContainer}
                    style={styles.categoriesScroll}
                  >
                    {bankOptions.map((b) => {
                      const isSelected = destinationBank.toLowerCase() === b.name.toLowerCase();
                      return (
                        <TouchableOpacity
                          key={`dest-${b.name}`}
                          style={[
                            styles.categoryChip,
                            {
                              backgroundColor: isSelected ? b.color : colors.surfaceHighlight,
                              borderColor: isSelected ? b.color : colors.border,
                              borderWidth: 1,
                            },
                          ]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setDestinationBank(b.name);
                          }}
                        >
                          <View
                            style={[
                              styles.bankDot,
                              { backgroundColor: isSelected ? '#FFFFFF' : b.color },
                            ]}
                          />
                          <View>
                            <Text
                              style={[
                                styles.categoryText,
                                { color: isSelected ? '#FFFFFF' : colors.text },
                              ]}
                            >
                              {b.name}
                            </Text>
                            {b.balance !== undefined && (
                              <Text
                                style={[
                                  styles.bankBalanceSub,
                                  {
                                    color: isSelected
                                      ? 'rgba(255,255,255,0.85)'
                                      : colors.textMuted,
                                  },
                                ]}
                              >
                                ₱
                                {Number(b.balance).toLocaleString('en-US', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </Text>
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </>
              ) : (
                <>
                  {/* Category Selector */}
                  <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                    2. CATEGORY
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    nestedScrollEnabled={true}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.scrollContentContainer}
                    style={styles.categoriesScroll}
                  >
                    {categoriesList.map((cat) => {
                      const Icon = cat.icon;
                      const isSelected = category === cat.id;
                      return (
                        <TouchableOpacity
                          key={cat.id}
                          style={[
                            styles.categoryChip,
                            {
                              backgroundColor: isSelected
                                ? activeColor
                                : colors.surfaceHighlight,
                            },
                          ]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setCategory(cat.id);
                          }}
                        >
                          <Icon size={16} color={isSelected ? '#FFFFFF' : colors.text} />
                          <Text
                            style={[
                              styles.categoryText,
                              { color: isSelected ? '#FFFFFF' : colors.text },
                            ]}
                          >
                            {cat.id}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </>
              )}

              <TextInput
                style={[styles.noteInput, { color: colors.text, backgroundColor: colors.background }]}
                placeholder={
                  type === 'transfer'
                    ? 'Transfer note (optional)...'
                    : type === 'income'
                      ? 'e.g. Salary Cut-off, Allowance, Client Project...'
                      : 'Add a note (e.g. Jollibee, Coffee, Groceries)...'
                }
                placeholderTextColor={colors.textMuted}
                value={note}
                onChangeText={setNote}
              />

              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  {
                    backgroundColor: cards.length === 0 ? colors.primary : activeColor,
                    opacity: cards.length === 0 || amount ? 1 : 0.5,
                  },
                ]}
                disabled={cards.length > 0 && !amount}
                onPress={handleSave}
                activeOpacity={0.8}
              >
                <Text style={styles.saveBtnText}>
                  {cards.length === 0
                    ? '+ Add Your First Wallet / Card First'
                    : type === 'transfer'
                      ? `Transfer ${selectedBank} → ${destinationBank}`
                      : type === 'income'
                        ? `Save +₱${amount || '0'} Income to ${selectedBank}`
                        : `Save -₱${amount || '0'} Expense from ${selectedBank}`}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </Animated.View>
      </PanGestureHandler>

      <ReceiptScannerModal
        visible={scannerOpen}
        autoSave={false}
        onClose={() => setScannerOpen(false)}
        onSuccess={handleReceiptScanned}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
  },
  backdropTouchable: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  container: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    padding: 24,
    paddingBottom: 48,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 24,
  },
  typeSelector: {
    flexDirection: 'row',
    marginBottom: 16,
    gap: 6,
  },
  typeButton: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeText: {
    fontWeight: '700',
    fontSize: 13,
  },
  onboardingBanner: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16,
  },
  onboardingBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  stepPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  stepPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  walletCountBadge: {
    fontSize: 11,
    fontWeight: '600',
  },
  onboardingTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 3,
  },
  onboardingSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '700',
  },
  walletPresetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
    marginRight: 8,
    gap: 7,
  },
  walletInputsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  walletNameInput: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  walletSecondaryActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  secondaryWalletBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
  },
  secondaryWalletBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  createdSuccessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  createdSuccessText: {
    fontSize: 12,
    flex: 1,
  },
  emptyWalletPromptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    gap: 12,
    marginBottom: 14,
  },
  emptyWalletIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWalletPromptTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  emptyWalletPromptSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  input: {
    fontSize: 44,
    fontWeight: '700',
    borderBottomWidth: 1,
    paddingBottom: 8,
    marginBottom: 16,
    textAlign: 'center',
  },
  categoriesScroll: {
    marginBottom: 18,
    minHeight: 44,
  },
  scrollContentContainer: {
    paddingRight: 24,
    alignItems: 'center',
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    gap: 6,
  },
  categoryText: {
    fontWeight: '600',
    fontSize: 14,
  },
  noteInput: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  bankDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  saveBtn: {
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  scanReceiptBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF3C7',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 14,
    gap: 8,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  scanReceiptBarText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  bankBalanceSub: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  addCardQuickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    marginRight: 8,
  },
  addCardQuickText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
