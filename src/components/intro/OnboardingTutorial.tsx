import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import {
  Wallet,
  Plus,
  MessageSquare,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Sparkles,
  Target,
  ScanLine,
  Users,
  Calendar,
} from 'lucide-react-native';
import { GekoWalker } from './GekoWalker';
import { getDb } from '../../database/sqlite';

const { width: SCREEN_W } = Dimensions.get('window');

export const ONBOARDING_STORAGE_KEY = 'geko_first_install_tutorial_done_v1';
export const ONBOARDING_META_KEY = 'first_install_tutorial_done_v1';

/**
 * Checks whether the first-install onboarding tutorial has already been completed.
 * Reads both AsyncStorage and SQLite __app_meta__ so it is guaranteed to show
 * ONLY ONCE on fresh install and never again on subsequent app opens.
 */
export const checkOnboardingCompleted = async (): Promise<boolean> => {
  try {
    const asyncVal = await AsyncStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (asyncVal === '1') {
      return true;
    }
  } catch (e) {}

  try {
    const db = getDb();
    await db.execute('CREATE TABLE IF NOT EXISTS __app_meta__ (key TEXT PRIMARY KEY, value TEXT)');
    const res = await db.execute('SELECT value FROM __app_meta__ WHERE key = ?', [ONBOARDING_META_KEY]);
    const rows = res.rows?._array || [];
    if (rows.length > 0 && rows[0]?.value === '1') {
      await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, '1').catch(() => {});
      return true;
    }
  } catch (e) {}

  return false;
};

/**
 * Marks the first-install onboarding tutorial as completed in both AsyncStorage and SQLite.
 */
export const markOnboardingCompleted = async (): Promise<void> => {
  try {
    await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch (e) {}

  try {
    const db = getDb();
    await db.execute('CREATE TABLE IF NOT EXISTS __app_meta__ (key TEXT PRIMARY KEY, value TEXT)');
    await db.execute('INSERT OR REPLACE INTO __app_meta__ (key, value) VALUES (?, ?)', [
      ONBOARDING_META_KEY,
      '1',
    ]);
  } catch (e) {}
};

interface OnboardingTutorialProps {
  onFinish: () => void;
}

export const OnboardingTutorial: React.FC<OnboardingTutorialProps> = ({ onFinish }) => {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);

  // Animations
  const cardScale = useSharedValue(0.95);
  const cardOpacity = useSharedValue(0);
  const walkerGait = useSharedValue(1);

  useEffect(() => {
    walkerGait.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1400 }),
        withTiming(0.2, { duration: 900 })
      ),
      -1,
      true
    );
  }, []);

  useEffect(() => {
    cardOpacity.value = 0;
    cardScale.value = 0.95;
    cardOpacity.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
    cardScale.value = withSpring(1, { damping: 14, stiffness: 130 });
  }, [page]);

  const stageAnimStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ scale: cardScale.value }],
  }));

  const handleComplete = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    await markOnboardingCompleted();
    onFinish();
  };

  const handleNext = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (page < 3) {
      setPage(page + 1);
    } else {
      handleComplete();
    }
  };

  const handleBack = () => {
    Haptics.selectionAsync().catch(() => {});
    if (page > 0) {
      setPage(page - 1);
    }
  };

  const renderPageIllustration = () => {
    if (page === 0) {
      /* ── PAGE 1: WELCOME & 3D PHILIPPINE WALLETS ── */
      return (
        <View style={styles.illustrationBox}>
          <View style={styles.mascotAndCardsStage}>
            <View style={styles.miniCardStack}>
              {/* Maya Pink Card */}
              <View style={[styles.mock3DCard, { backgroundColor: '#AD1457', borderColor: '#EC4899', transform: [{ rotate: '-6deg' }, { translateY: -8 }] }]}>
                <View style={styles.mockCardTopRow}>
                  <Text style={styles.mockCardBank}>MAYA</Text>
                  <Text style={styles.mockCardNet}>VISA</Text>
                </View>
                <Text style={styles.mockCardBal}>₱5,000.00</Text>
              </View>

              {/* GoTyme Cyan Card */}
              <View style={[styles.mock3DCard, { backgroundColor: '#0F172A', borderColor: '#00D2C8', transform: [{ rotate: '4deg' }, { translateY: 6 }] }]}>
                <View style={styles.mockCardTopRow}>
                  <Text style={[styles.mockCardBank, { color: '#00D2C8' }]}>GOTYME BANK</Text>
                  <Text style={styles.mockCardNet}>VISA</Text>
                </View>
                <Text style={styles.mockCardBal}>₱2,500.00</Text>
              </View>

              {/* GCash Blue Foreground Card */}
              <View style={[styles.mock3DCardFront, { backgroundColor: '#0026B3', borderColor: '#3B82F6' }]}>
                <View style={styles.mockCardTopRow}>
                  <View style={styles.mockChip} />
                  <Text style={styles.mockCardBankFront}>GCASH WALLET</Text>
                  <Text style={styles.mockCardNet}>VISA</Text>
                </View>
                <Text style={styles.mockCardLabel}>AVAILABLE BALANCE</Text>
                <Text style={styles.mockCardBalFront}>₱8,450.00</Text>
              </View>
            </View>

            <View style={styles.floatingMascotCorner}>
              <GekoWalker walk={walkerGait} scale={0.38} />
            </View>
          </View>
        </View>
      );
    }

    if (page === 1) {
      /* ── PAGE 2: STEP 1 — TAP '+' TO ADD WALLET / CARD FIRST ── */
      return (
        <View style={styles.illustrationBox}>
          <View style={styles.mockModalSheet}>
            {/* Top Mode Tabs with '+ Wallet' highlighted first */}
            <View style={styles.mockTabsRow}>
              <View style={[styles.mockTabPill, { backgroundColor: '#10B981' }]}>
                <Text style={styles.mockTabTextActive}>+ Wallet</Text>
              </View>
              <View style={styles.mockTabPillInactive}>
                <Text style={styles.mockTabTextInactive}>Income</Text>
              </View>
              <View style={styles.mockTabPillInactive}>
                <Text style={styles.mockTabTextInactive}>Expense</Text>
              </View>
              <View style={styles.mockTabPillInactive}>
                <Text style={styles.mockTabTextInactive}>Transfer</Text>
              </View>
            </View>

            <View style={styles.mockStepCallout}>
              <Text style={styles.mockStepBadge}>STEP 1 • ADD WALLET FIRST</Text>
              <Text style={styles.mockStepTitle}>Choose Your Wallet or Bank Card</Text>
              <View style={styles.mockPresetRow}>
                <View style={[styles.mockPresetChip, { backgroundColor: '#0026B3', borderColor: '#3B82F6' }]}>
                  <View style={[styles.mockDot, { backgroundColor: '#FFF' }]} />
                  <Text style={styles.mockPresetChipTextActive}>GCash</Text>
                </View>
                <View style={[styles.mockPresetChip, { backgroundColor: '#1E293B', borderColor: '#EC4899' }]}>
                  <View style={[styles.mockDot, { backgroundColor: '#EC4899' }]} />
                  <Text style={styles.mockPresetChipText}>Maya</Text>
                </View>
                <View style={[styles.mockPresetChip, { backgroundColor: '#1E293B', borderColor: '#00D2C8' }]}>
                  <View style={[styles.mockDot, { backgroundColor: '#00D2C8' }]} />
                  <Text style={styles.mockPresetChipText}>GoTyme</Text>
                </View>
                <View style={[styles.mockPresetChip, { backgroundColor: '#1E293B', borderColor: '#C8102E' }]}>
                  <View style={[styles.mockDot, { backgroundColor: '#C8102E' }]} />
                  <Text style={styles.mockPresetChipText}>BPI</Text>
                </View>
              </View>

              <View style={styles.mockBalanceInputBox}>
                <Text style={styles.mockBalanceInputLabel}>STARTING BALANCE / SALARY</Text>
                <Text style={styles.mockBalanceInputVal}>₱1,000.00</Text>
              </View>
            </View>

            {/* Simulated Bottom Bar highlighting the Center '+' button */}
            <View style={styles.mockBottomNavBar}>
              <Text style={styles.mockNavLabel}>Home</Text>
              <Text style={styles.mockNavLabel}>Wallet</Text>
              <View style={styles.mockCenterPlusWrap}>
                <View style={styles.mockCenterPlusBtn}>
                  <Plus size={22} color="#FFFFFF" strokeWidth={3} />
                </View>
                <Text style={styles.mockTapHereTag}>TAP + FIRST</Text>
              </View>
              <Text style={styles.mockNavLabel}>Chat Geko</Text>
              <Text style={styles.mockNavLabel}>Dashboard</Text>
            </View>
          </View>
        </View>
      );
    }

    if (page === 2) {
      /* ── PAGE 3: GEKO AI CHAT AUTO-CREATE CARD & DEDUCT EXPENSE ── */
      return (
        <View style={styles.illustrationBox}>
          <View style={styles.mockChatContainer}>
            {/* User Bubble 1 */}
            <View style={styles.mockUserBubble}>
              <Text style={styles.mockUserBubbleText}>
                Bumili ako ng Jollibee gamit GCash 200
              </Text>
            </View>

            {/* Bot Bubble 1: Asks for starting balance if card doesn't exist */}
            <View style={styles.mockBotBubble}>
              <Text style={styles.mockBotBubbleText}>
                💳 Wala ka pang <Text style={styles.boldWhite}>GCash</Text> card! Magkano ang <Text style={styles.boldEmerald}>starting balance</Text> bago ibawas ang ₱200.00 (Jollibee)?
              </Text>
            </View>

            {/* User Bubble 2 */}
            <View style={styles.mockUserBubble}>
              <Text style={styles.mockUserBubbleText}>its 1000</Text>
            </View>

            {/* Bot Bubble 2: Shows created card with 1000 - 200 = 800 */}
            <View style={styles.mockBotBubble}>
              <Text style={styles.mockBotBubbleText}>
                ✓ Created <Text style={styles.boldWhite}>GCash</Text> (₱1,000 - ₱200 Jollibee)!{'\n'}
                Natitirang balance: <Text style={styles.boldEmerald}>₱800.00</Text>
              </Text>
              <View style={styles.mockInlineChatCard}>
                <View>
                  <Text style={styles.mockInlineCardTitle}>GCASH • NEW CARD</Text>
                  <Text style={styles.mockInlineCardMath}>₱1,000.00 - ₱200.00</Text>
                </View>
                <Text style={styles.mockInlineCardFinalBal}>₱800.00</Text>
              </View>
            </View>
          </View>
        </View>
      );
    }

    /* ── PAGE 4: UTANG / PAUTANG, 15TH/30TH CUTOFFS & RECEIPT OCR ── */
    return (
      <View style={styles.illustrationBox}>
        <View style={styles.featureCardsGrid}>
          {/* Feature 1: Debt & Pautang */}
          <View style={styles.featureHighlightCard}>
            <View style={[styles.featureIconCircle, { backgroundColor: 'rgba(239, 68, 68, 0.16)' }]}>
              <Users size={18} color="#F87171" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureCardTitle}>I Owe (Utang) & Owed to Me (Pautang)</Text>
              <Text style={styles.featureCardSub}>
                Say "add 300 Gino I owe him" or "Cham owes me 500" — Geko tracks & settles both!
              </Text>
            </View>
          </View>

          {/* Feature 2: 15th & 30th Salary Cutoffs */}
          <View style={styles.featureHighlightCard}>
            <View style={[styles.featureIconCircle, { backgroundColor: 'rgba(16, 185, 129, 0.16)' }]}>
              <Calendar size={18} color="#10B981" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureCardTitle}>15th & 30th Payday Cutoff Goals</Text>
              <Text style={styles.featureCardSub}>
                Auto-computes how much to set aside every salary cutoff to hit your goals on time.
              </Text>
            </View>
          </View>

          {/* Feature 3: Receipt Scanner */}
          <View style={styles.featureHighlightCard}>
            <View style={[styles.featureIconCircle, { backgroundColor: 'rgba(245, 158, 11, 0.16)' }]}>
              <ScanLine size={18} color="#FBBF24" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureCardTitle}>AI Receipt & Bill Scanner</Text>
              <Text style={styles.featureCardSub}>
                Snap any receipt from Jollibee, 7-Eleven, SM, or GCash to auto-fill items & totals.
              </Text>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const PAGES = [
    {
      step: '1 of 4',
      title: 'All Your Wallets & Cards in 3D',
      subtitle:
        'Manage GCash, Maya, GoTyme, BPI, BDO, Credit Cards, and Physical Cash in one sleek, 100% offline companion built for Filipinos.',
      bullets: [
        '100+ Philippine Bank & E-Wallet 3D presets',
        '100% offline & encrypted on your device',
      ],
    },
    {
      step: '2 of 4',
      title: 'Step 1: Add Your Wallet First',
      subtitle:
        'Tap the green + button in the center of the bottom bar. Select "+ Wallet" first to add your card or e-wallet before adding income, salary, or expenses!',
      bullets: [
        'Tap + → Pick GCash, Maya, GoTyme, BPI, or Cash',
        'Set your Starting Balance, then log Income or Expenses',
      ],
    },
    {
      step: '3 of 4',
      title: 'Chat to Auto-Add Cards & Expenses',
      subtitle:
        'Don’t have a card in your wallet yet? Just tell Geko AI: "Bumili ako ng Jollibee gamit GCash 200". Geko will ask for your starting balance (e.g. 1000) and create your GCash card with ₱800!',
      bullets: [
        'Understands Taglish, Tagalog & English naturally',
        'Auto-creates any missing card & deducts expenses',
      ],
    },
    {
      step: '4 of 4',
      title: 'Utang, Pautang, Cutoffs & Receipts',
      subtitle:
        'Track personal debts (I Owe) and receivables (Owed to Me / Pautang), plan savings around 15th & 30th paydays, and scan physical receipts.',
      bullets: [
        'One-tap Settle & Collect for Utang and Pautang',
        'Ready to start! This guide only shows once on first install',
      ],
    },
  ];

  const currentPage = PAGES[page];

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: Math.max(insets.top + 10, 28),
          paddingBottom: Math.max(insets.bottom + 14, 24),
        },
      ]}
    >
      {/* Top Bar: Step Indicator, Back & Skip Button */}
      <View style={styles.topBar}>
        <View style={styles.topLeftRow}>
          {page > 0 && (
            <TouchableOpacity
              style={styles.topBackBtn}
              onPress={handleBack}
              activeOpacity={0.75}
            >
              <ArrowLeft size={16} color="#CBD5E1" />
            </TouchableOpacity>
          )}
          <View style={styles.stepIndicatorPill}>
            <Text style={styles.stepIndicatorText}>{currentPage.step}</Text>
          </View>
        </View>

        {page < 3 && (
          <TouchableOpacity
            onPress={handleComplete}
            style={styles.skipBtn}
            activeOpacity={0.75}
          >
            <Text style={styles.skipBtnText}>Skip</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Center Animated Visual + Copy */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={[styles.mainCard, stageAnimStyle]}>
          {renderPageIllustration()}

          <View style={styles.textSection}>
            <Text style={styles.title}>{currentPage.title}</Text>
            <Text style={styles.subtitle}>{currentPage.subtitle}</Text>

            <View style={styles.bulletsContainer}>
              {currentPage.bullets.map((b, i) => (
                <View key={i} style={styles.bulletRow}>
                  <CheckCircle2 size={16} color="#10B981" />
                  <Text style={styles.bulletText}>{b}</Text>
                </View>
              ))}
            </View>
          </View>
        </Animated.View>
      </ScrollView>

      {/* Bottom Footer: Pagination Dots + Back / Next / Get Started Buttons */}
      <View style={styles.footer}>
        {/* Pagination Dots */}
        <View style={styles.dotsRow}>
          {[0, 1, 2, 3].map((idx) => {
            const active = idx === page;
            return (
              <TouchableOpacity
                key={idx}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setPage(idx);
                }}
                style={[
                  styles.dot,
                  active ? styles.dotActive : styles.dotInactive,
                ]}
              />
            );
          })}
        </View>

        {/* Centered Bottom Next / Get Started Button */}
        <View style={styles.buttonsRow}>
          <TouchableOpacity
            style={styles.nextBtn}
            onPress={handleNext}
            activeOpacity={0.88}
          >
            <Text style={styles.nextBtnText}>
              {page === 3 ? 'Get Started' : 'Next'}
            </Text>
            <ArrowRight size={18} color="#052E16" strokeWidth={2.6} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#070B12',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    zIndex: 998,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  topLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topBackBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepIndicatorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  stepIndicatorText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  skipBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  skipBtnText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 6,
  },
  mainCard: {
    backgroundColor: '#0F172A',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 10,
  },
  illustrationBox: {
    backgroundColor: '#090D16',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    padding: 14,
    marginBottom: 16,
    minHeight: 230,
    justifyContent: 'center',
  },
  gekoBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: 10,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  privacyPillText: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  mascotAndCardsStage: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  miniCardStack: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
  },
  mock3DCard: {
    width: '82%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mock3DCardFront: {
    width: '92%',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    marginTop: -6,
    shadowColor: '#0055FF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  mockCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  mockChip: {
    width: 24,
    height: 17,
    borderRadius: 4,
    backgroundColor: '#FDE68A',
  },
  mockCardBank: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  mockCardBankFront: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
    flex: 1,
    marginLeft: 8,
  },
  mockCardNet: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 10,
    fontWeight: '800',
    fontStyle: 'italic',
  },
  mockCardBal: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  mockCardLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  mockCardBalFront: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
  },
  floatingMascotCorner: {
    position: 'absolute',
    right: -12,
    top: -18,
  },
  /* Page 2 Styles */
  mockModalSheet: {
    gap: 10,
  },
  mockTabsRow: {
    flexDirection: 'row',
    gap: 5,
  },
  mockTabPill: {
    flex: 1.2,
    paddingVertical: 7,
    borderRadius: 12,
    alignItems: 'center',
  },
  mockTabPillInactive: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    alignItems: 'center',
  },
  mockTabTextActive: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  mockTabTextInactive: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '700',
  },
  mockStepCallout: {
    backgroundColor: '#131C2E',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  mockStepBadge: {
    color: '#34D399',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  mockStepTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  mockPresetRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  mockPresetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  mockDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  mockPresetChipTextActive: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  mockPresetChipText: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '700',
  },
  mockBalanceInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#090D16',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  mockBalanceInputLabel: {
    color: '#94A3B8',
    fontSize: 9,
    fontWeight: '800',
  },
  mockBalanceInputVal: {
    color: '#10B981',
    fontSize: 14,
    fontWeight: '900',
  },
  mockBottomNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111827',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  mockNavLabel: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
  },
  mockCenterPlusWrap: {
    alignItems: 'center',
    marginTop: -16,
  },
  mockCenterPlusBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#090D16',
  },
  mockTapHereTag: {
    color: '#34D399',
    fontSize: 8,
    fontWeight: '900',
    marginTop: 2,
    letterSpacing: 0.4,
  },
  /* Page 3 Styles */
  mockChatContainer: {
    gap: 7,
  },
  mockUserBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderBottomRightRadius: 4,
    maxWidth: '85%',
  },
  mockUserBubbleText: {
    color: '#052E16',
    fontSize: 12,
    fontWeight: '800',
  },
  mockBotBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderBottomLeftRadius: 4,
    maxWidth: '92%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  mockBotBubbleText: {
    color: '#E2E8F0',
    fontSize: 11.5,
    lineHeight: 16,
  },
  boldWhite: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  boldEmerald: {
    color: '#34D399',
    fontWeight: '800',
  },
  mockInlineChatCard: {
    marginTop: 7,
    backgroundColor: '#0026B3',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  mockInlineCardTitle: {
    color: '#93C5FD',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  mockInlineCardMath: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '600',
  },
  mockInlineCardFinalBal: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  /* Page 4 Styles */
  featureCardsGrid: {
    gap: 9,
  },
  featureHighlightCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#151F32',
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  featureIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureCardTitle: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    marginBottom: 2,
  },
  featureCardSub: {
    color: '#94A3B8',
    fontSize: 11,
    lineHeight: 15,
  },
  /* Text & Bullets */
  textSection: {
    paddingHorizontal: 4,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 14,
  },
  bulletsContainer: {
    gap: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.07)',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bulletText: {
    color: '#E2E8F0',
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
  },
  /* Footer */
  footer: {
    marginTop: 10,
    gap: 14,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  dotActive: {
    width: 28,
    backgroundColor: '#10B981',
  },
  dotInactive: {
    width: 8,
    backgroundColor: '#334155',
  },
  buttonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  nextBtn: {
    width: '82%',
    maxWidth: 320,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  nextBtnText: {
    color: '#052E16',
    fontSize: 16,
    fontWeight: '900',
  },
});
