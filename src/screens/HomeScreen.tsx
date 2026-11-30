import React, { useState, useCallback, useSyncExternalStore } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Text,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useTransactions } from '../hooks/useTransactions';
import { BalanceCard } from '../components/home/BalanceCard';
import { ActionRow } from '../components/home/ActionRow';
import { RecentActivity } from '../components/home/RecentActivity';
import { useTodayStats } from '../hooks/useTodayStats';
import { useCurrency } from '../hooks/useCurrency';
import { useCards } from '../hooks/useCards';
import {
  getDisplayName,
  setDisplayName,
  getCutoffIncome,
  setCutoffIncome,
  subscribeUserStore,
} from '../store/userStore';
import { formatCurrency } from '../utils/formatters';
import { ThemeTogglePill } from '../components/common/ThemeTogglePill';
import {
  Sun,
  Moon,
  User,
  Check,
  Trash2,
  X,
  ShieldCheck,
  CreditCard,
  Wallet,
  RotateCcw,
  ChevronRight,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';

type Props = any;

const getTimeBasedGreeting = (name?: string) => {
  const hour = new Date().getHours();
  let timeStr = 'Good evening';
  if (hour >= 5 && hour < 12) {
    timeStr = 'Good morning';
  } else if (hour >= 12 && hour < 18) {
    timeStr = 'Good afternoon';
  }
  return name ? `${timeStr}, ${name}` : `${timeStr} 👋`;
};

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark, toggleTheme } = useTheme();
  const { balance, refresh: refreshTransactions } = useTransactions();
  const { spentToday, refresh: refreshStats } = useTodayStats();
  const { currency, toggleCurrency, symbol } = useCurrency();
  const { cards, totalAssets, netWorth, resetAllCardBalances } = useCards();

  const displayName = useSyncExternalStore(subscribeUserStore, getDisplayName);
  const cutoffIncome = useSyncExternalStore(subscribeUserStore, getCutoffIncome);

  const [refreshing, setRefreshing] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [inputName, setInputName] = useState(displayName || '');
  const [inputCutoff, setInputCutoff] = useState(String(cutoffIncome || 15000));

  // Show onboarding prompt if user has not set a name yet
  const showOnboarding = !displayName || displayName.trim().length === 0;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshTransactions(), refreshStats()]);
    require('react-native').DeviceEventEmitter.emit('transactions_updated');
    setRefreshing(false);
  }, [refreshTransactions, refreshStats]);

  const handleSaveName = (nameToSave: string) => {
    const trimmed = nameToSave.trim();
    const parsedCutoff = parseFloat(inputCutoff.replace(/,/g, ''));
    if (!isNaN(parsedCutoff) && parsedCutoff >= 0) {
      setCutoffIncome(parsedCutoff);
    }
    if (trimmed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDisplayName(trimmed);
      setProfileModalVisible(false);
    }
  };

  const handleResetCardBalances = () => {
    Alert.alert(
      'Reset All Cards Balance?',
      'Are you sure you want to reset all card and e-wallet balances to ₱0.00?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset to ₱0.00',
          style: 'destructive',
          onPress: async () => {
            await resetAllCardBalances(0);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Reset Complete', 'All card balances have been set to ₱0.00.');
          },
        },
      ]
    );
  };

  const handleResetData = () => {
    Alert.alert(
      'Reset All Financial Data?',
      'This will permanently delete your local accounts, transactions, budgets, goals, installments, and financial history. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Everything',
          style: 'destructive',
          onPress: async () => {
            try {
              const { getDb } = require('../database/sqlite');
              const db = getDb();
              await db.execute('DELETE FROM transactions');
              await db.execute('DELETE FROM cards');
              await db.execute('DELETE FROM budgets');
              await db.execute('DELETE FROM goals');
              await db.execute('DELETE FROM installments');
              require('react-native').DeviceEventEmitter.emit('transactions_updated');
              require('react-native').DeviceEventEmitter.emit('cards_updated');
            } catch (e) {
              await resetAllCardBalances(0);
            }
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setProfileModalVisible(false);
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 16, paddingBottom: 20 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* ── Header ── */}
        <View style={styles.header}>
          {/* Left: avatar + greeting */}
          <TouchableOpacity
            style={styles.headerLeft}
            activeOpacity={0.8}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setInputName(displayName || '');
              setInputCutoff(String(cutoffIncome || 15000));
              setProfileModalVisible(true);
            }}
          >
            <View
              style={[
                styles.avatar,
                {
                  backgroundColor: `${colors.primary}22`,
                  borderColor: `${colors.primary}44`,
                },
              ]}
            >
              <User size={16} color={colors.primary} strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[styles.greeting, { color: colors.text }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {getTimeBasedGreeting(displayName)}
              </Text>
              <Text
                style={[styles.subGreeting, { color: colors.textMuted }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Personal Finance Companion
              </Text>
            </View>
          </TouchableOpacity>

          {/* Right: currency pill + theme toggle */}
          <View style={styles.headerRight}>
            <TouchableOpacity
              style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                toggleCurrency();
              }}
              activeOpacity={0.75}
            >
              <Text style={[styles.pillText, { color: colors.primary }]}>
                {symbol} {currency}
              </Text>
            </TouchableOpacity>

            <ThemeTogglePill isDark={isDark} onToggle={toggleTheme} />
          </View>
        </View>

        {/* ── 3D Card (Preserving approved 3D design) ── */}
        <View style={{ marginHorizontal: -20 }}>
          <BalanceCard balance={totalAssets} spentToday={spentToday} />
        </View>

        <ActionRow />
        <RecentActivity />
      </ScrollView>

      {/* Onboarding / Profile Name Modal */}
      <Modal
        visible={showOnboarding || profileModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !showOnboarding && setProfileModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.profileCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {/* Top Profile Banner */}
            <View style={styles.modalHeader}>
              <View style={styles.profileHeaderLeft}>
                <View
                  style={[
                    styles.profileAvatarLarge,
                    {
                      backgroundColor: `${colors.primary}18`,
                      borderColor: `${colors.primary}45`,
                    },
                  ]}
                >
                  {displayName && displayName.trim().length > 0 ? (
                    <Text style={[styles.profileAvatarInitial, { color: colors.primary }]}>
                      {displayName.trim().charAt(0).toUpperCase()}
                    </Text>
                  ) : (
                    <User size={22} color={colors.primary} strokeWidth={2.2} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.modalTitle, { color: colors.text }]} numberOfLines={1}>
                    {showOnboarding ? "What's your name?" : displayName || 'Local Profile'}
                  </Text>
                  <View style={styles.vaultStatusRow}>
                    <View style={[styles.vaultDot, { backgroundColor: colors.primary }]} />
                    <Text style={[styles.vaultStatusText, { color: colors.textMuted }]}>
                      100% Offline Local Vault
                    </Text>
                  </View>
                </View>
              </View>

              {!showOnboarding && (
                <TouchableOpacity
                  style={[styles.closeCircleBtn, { backgroundColor: colors.surfaceHighlight || colors.background }]}
                  onPress={() => setProfileModalVisible(false)}
                  activeOpacity={0.75}
                >
                  <X size={18} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>

            {showOnboarding && (
              <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
                Welcome to Geko! Enter your name for local device personalization.
              </Text>
            )}

            {/* Live Financial Summary Strip */}
            {!showOnboarding && (
              <View
                style={[
                  styles.profileStatsRow,
                  {
                    backgroundColor: colors.surfaceHighlight || colors.background,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.profileStatItem}>
                  <Text style={[styles.profileStatLabel, { color: colors.textMuted }]}>WALLETS</Text>
                  <Text style={[styles.profileStatVal, { color: colors.text }]}>
                    {cards.length} {cards.length === 1 ? 'Card' : 'Cards'}
                  </Text>
                </View>
                <View style={[styles.profileStatDivider, { backgroundColor: colors.border }]} />
                <View style={styles.profileStatItem}>
                  <Text style={[styles.profileStatLabel, { color: colors.textMuted }]}>TOTAL CASH</Text>
                  <Text style={[styles.profileStatVal, { color: colors.primary }]} numberOfLines={1}>
                    {formatCurrency(totalAssets)}
                  </Text>
                </View>
                <View style={[styles.profileStatDivider, { backgroundColor: colors.border }]} />
                <View style={styles.profileStatItem}>
                  <Text style={[styles.profileStatLabel, { color: colors.textMuted }]}>NET WORTH</Text>
                  <Text style={[styles.profileStatVal, { color: colors.text }]} numberOfLines={1}>
                    {formatCurrency(netWorth)}
                  </Text>
                </View>
              </View>
            )}

            {/* Display Name & Payday Cutoff Inputs */}
            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>DISPLAY NAME</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={[
                  styles.nameInput,
                  {
                    color: colors.text,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                  },
                ]}
                placeholder="Enter your name (e.g. Wilbert)"
                placeholderTextColor={colors.textMuted}
                value={inputName}
                onChangeText={setInputName}
                autoFocus={showOnboarding}
              />
              {showOnboarding && (
                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: colors.primary }]}
                  onPress={() => handleSaveName(inputName)}
                >
                  <Check size={18} color="#fff" />
                </TouchableOpacity>
              )}
            </View>

            {!showOnboarding && (
              <>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                  SALARY CUTOFF PAY (15TH & 30TH)
                </Text>
                <View style={styles.inputRow}>
                  <TextInput
                    style={[
                      styles.nameInput,
                      {
                        color: colors.text,
                        borderColor: colors.border,
                        backgroundColor: colors.background,
                      },
                    ]}
                    placeholder="e.g. 15000"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    value={inputCutoff}
                    onChangeText={setInputCutoff}
                  />
                  <TouchableOpacity
                    style={[styles.saveProfileFullBtn, { backgroundColor: colors.primary }]}
                    onPress={() => handleSaveName(inputName)}
                    activeOpacity={0.85}
                  >
                    <Check size={16} color="#FFFFFF" strokeWidth={2.5} />
                    <Text style={styles.saveProfileFullBtnText}>Save</Text>
                  </TouchableOpacity>
                </View>

                {/* Privacy & Data Disclosure Row */}
                <TouchableOpacity
                  style={[
                    styles.privacyRowBtn,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.surfaceHighlight || colors.background,
                    },
                  ]}
                  onPress={() => {
                    setProfileModalVisible(false);
                    setPrivacyModalVisible(true);
                  }}
                  activeOpacity={0.78}
                >
                  <View style={styles.privacyRowLeft}>
                    <View style={[styles.privacyIconWrap, { backgroundColor: `${colors.primary}18` }]}>
                      <ShieldCheck size={16} color={colors.primary} />
                    </View>
                    <View>
                      <Text style={[styles.privacyRowTitle, { color: colors.text }]}>
                        Privacy Policy & Data Disclosure
                      </Text>
                      <Text style={[styles.privacyRowSub, { color: colors.textMuted }]}>
                        AES-256 Encrypted SQLite • No Cloud Tracking
                      </Text>
                    </View>
                  </View>
                  <ChevronRight size={16} color={colors.textMuted} />
                </TouchableOpacity>

                {/* Data Management Section */}
                <Text style={[styles.fieldLabel, { color: colors.textMuted, marginTop: 14 }]}>
                  DATA MANAGEMENT
                </Text>
                <View style={styles.dangerActionsRow}>
                  <TouchableOpacity
                    style={[
                      styles.compactDangerBtn,
                      {
                        borderColor: 'rgba(244, 63, 94, 0.25)',
                        backgroundColor: 'rgba(244, 63, 94, 0.08)',
                      },
                    ]}
                    onPress={handleResetCardBalances}
                    activeOpacity={0.78}
                  >
                    <RotateCcw size={14} color="#F43F5E" />
                    <Text style={[styles.compactDangerText, { color: '#F43F5E' }]}>
                      Zero Balances
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.compactDangerBtn,
                      {
                        borderColor: 'rgba(239, 68, 68, 0.25)',
                        backgroundColor: 'rgba(239, 68, 68, 0.08)',
                      },
                    ]}
                    onPress={handleResetData}
                    activeOpacity={0.78}
                  >
                    <Trash2 size={14} color="#EF4444" />
                    <Text style={[styles.compactDangerText, { color: '#EF4444' }]}>
                      Wipe All Data
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* In-App Privacy Policy Modal (Required by Google Play Store Policy) */}
      <Modal
        visible={privacyModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPrivacyModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.profileCard, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: '82%' }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Privacy Policy</Text>
              <TouchableOpacity onPress={() => setPrivacyModalVisible(false)}>
                <X size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalSubtitle, { color: colors.text, fontWeight: '700', marginBottom: 8 }]}>
                Geko Smart Budget Tracker (com.me.geko)
              </Text>
              <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
                1. Local-First Data Storage: All financial records, account balances, transactions, budgets, installments, and savings goals are stored 100% locally on your device in an encrypted SQLite database. We do not require user registration and never sell or share your personal data.{'\n\n'}
                2. Camera & Photos Permission: Used only when you scan a receipt or pick a goal photo. Receipt scans are transmitted securely over HTTPS to our OCR text extraction service solely to parse receipt totals and line items in real time.{'\n\n'}
                3. Microphone Permission (RECORD_AUDIO): Used only when you tap the microphone button in Chat Geko for voice-to-text input. Audio is never recorded in the background.{'\n\n'}
                4. Data Deletion: You can permanently delete all local financial data at any time from Profile → "Reset All Financial Data" or by uninstalling the app.
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  greeting: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subGreeting: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  themeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  profileCard: {
    width: '100%',
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  profileHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  profileAvatarLarge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarInitial: {
    fontSize: 20,
    fontWeight: '800',
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  vaultStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  vaultDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  vaultStatusText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  closeCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    marginBottom: 16,
  },
  profileStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  profileStatDivider: {
    width: 1,
    height: 26,
  },
  profileStatLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 3,
  },
  profileStatVal: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  modalSubtitle: {
    fontSize: 13,
    marginBottom: 16,
    lineHeight: 18,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  nameInput: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14.5,
    fontWeight: '600',
  },
  saveBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveProfileFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 18,
    height: 46,
    borderRadius: 14,
  },
  saveProfileFullBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  privacyRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 4,
  },
  privacyRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  privacyIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyRowTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  privacyRowSub: {
    fontSize: 11,
    marginTop: 1,
  },
  dangerActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  compactDangerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  compactDangerText: {
    fontWeight: '700',
    fontSize: 12.5,
  },
});
