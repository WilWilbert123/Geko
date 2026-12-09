import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  Modal,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../hooks/useTheme';
import { useRAGChat } from '../hooks/useRAGChat';
import { useCards } from '../hooks/useCards';
import { useGoals } from '../hooks/useGoals';
import { useInstallments } from '../hooks/useInstallments';
import { ChatBubble } from '../components/ai/ChatBubble';
import { StreamingText } from '../components/ai/StreamingText';
import { GekoWalker } from '../components/intro/GekoWalker';
import {
  Send,
  Target,
  BarChart3,
  CreditCard,
  Utensils,
  Calendar,
  Trash2,
  Mic,
  MicOff,
  HelpCircle,
  X,
  ChevronRight,
} from 'lucide-react-native';
import { loadModel } from '../services/ai/engine/llamaService';
import { getModelPath } from '../utils/fileSystem';
import { useSpeechToText } from '../hooks/useSpeechToText';

const PROMPT_CHIPS = [
  { icon: Target, title: 'What is my current financial goal?', query: 'What is my current financial goal?', color: '#EF4444' },
  { icon: BarChart3, title: 'Analyze my spending this week', query: 'Analyze my spending this week', color: '#3B82F6' },
  { icon: CreditCard, title: 'Check my card & wallet balances', query: 'Show all my bank card balances', color: '#EAB308' },
  { icon: Utensils, title: 'Can I afford dinner tonight?', query: 'Can I afford dinner tonight?', color: '#F97316' },
  { icon: Calendar, title: 'When is my salary cutoff?', query: 'When is my salary cutoff?', color: '#EC4899' },
];

type HelpExample = {
  prompt: string;
  hint: string;
  autoSend?: boolean;
};

type HelpSection = {
  title: string;
  examples: HelpExample[];
};

const GEKO_HELP_SECTIONS: HelpSection[] = [
  {
    title: 'CARDS & WALLETS',
    examples: [
      { prompt: 'Add new card GoTyme 2000', hint: 'Create a card with starting balance' },
      { prompt: 'Add 500 to GCash', hint: 'Top up an existing card or wallet' },
      { prompt: 'Show all my bank card balances', hint: 'View all cards and total balance', autoSend: true },
    ],
  },
  {
    title: 'EXPENSES (ENGLISH / TAGLISH)',
    examples: [
      { prompt: 'Bumili ako ng Jollibee gamit GCash 200', hint: 'Log expense and deduct from GCash' },
      { prompt: 'Coffee 150 sa Maya', hint: 'Quick Taglish expense entry' },
      { prompt: 'Bought groceries 1200 cash', hint: 'Deduct from Cash Wallet' },
    ],
  },
  {
    title: 'UTANG & RECEIVABLES',
    examples: [
      { prompt: 'Add 300 Gino I owe him', hint: 'Add to I Owe (Utang Ko)' },
      { prompt: 'Cham owes me 500', hint: 'Add to Owed to Me (Pautang)' },
      { prompt: 'Add a cash receivable 10000 after 30 days', hint: 'Schedule receivable with due date' },
      { prompt: 'Cham paid me 500', hint: 'Mark a pautang as settled' },
    ],
  },
  {
    title: 'SPENDING & INSIGHTS',
    examples: [
      { prompt: 'Magastos ba ako Geko?', hint: 'Quick spending habit check', autoSend: true },
      { prompt: 'Analyze my spending this week', hint: 'Weekly breakdown and top categories', autoSend: true },
      { prompt: 'Can I afford dinner tonight?', hint: 'Check safe daily budget', autoSend: true },
    ],
  },
  {
    title: 'GOALS & PAYDAY',
    examples: [
      { prompt: 'Add a goal Car 350000 savings 5000', hint: 'Create a tracked savings goal' },
      { prompt: 'When is my salary cutoff?', hint: 'Check next payday schedule', autoSend: true },
    ],
  },
];

type PeekEdge = 'right' | 'left' | 'top';
const PEEK_EDGES: PeekEdge[] = ['right', 'left', 'top'];

/* ─── Full-Body Transparent-Background Peeking & Walking Geko (Right, Left & Top!) ─── */
const ChatEdgePeeker: React.FC<{ isBusy: boolean }> = ({ isBusy }) => {
  const [edgeIdx, setEdgeIdx] = useState(0);
  const edge = PEEK_EDGES[edgeIdx % PEEK_EDGES.length];

  // 1 = tucked outside screen edge, 0.25 = head & hands peeking out, 0 = full body with feet & tail visible!
  const slideOut = useSharedValue(1);
  // 1 = legs & hands actively walking while climbing in/out, 0 = settled & looking around
  const walkGait = useSharedValue(1);
  const tilt = useSharedValue(0);

  const cycleToNextEdge = () => {
    setEdgeIdx((prev) => (prev + 1) % PEEK_EDGES.length);
  };

  useEffect(() => {
    slideOut.value = 1;
    walkGait.value = 1;
    tilt.value = 0;

    // 1. Climb out from edge (with hands, feet & tail walking!) -> pause to look around -> climb out more -> walk back in
    slideOut.value = withDelay(
      350,
      withSequence(
        withTiming(0.28, { duration: 550, easing: Easing.out(Easing.cubic) }),
        withTiming(0.25, { duration: 950, easing: Easing.inOut(Easing.quad) }),
        withSpring(0.02, { damping: 12, stiffness: 110 }),
        withTiming(0.02, { duration: 1400 }),
        withTiming(1, { duration: 550, easing: Easing.in(Easing.cubic) }, (done) => {
          if (done) runOnJS(cycleToNextEdge)();
        })
      )
    );

    // 2. Walk legs while climbing out, pause legs (gentle hand wave) while looking, walk legs again while climbing back
    walkGait.value = withDelay(
      350,
      withSequence(
        withTiming(1, { duration: 550 }),
        withTiming(0.15, { duration: 950 }),
        withTiming(0.85, { duration: 400 }),
        withTiming(0.15, { duration: 1200 }),
        withTiming(1, { duration: 550 })
      )
    );

    // 3. Curious head/body tilt left & right while peeking
    tilt.value = withDelay(
      850,
      withSequence(
        withTiming(-7, { duration: 350, easing: Easing.out(Easing.quad) }),
        withTiming(7, { duration: 450, easing: Easing.inOut(Easing.quad) }),
        withSpring(0, { damping: 10, stiffness: 120 })
      )
    );
  }, [edgeIdx, isBusy]);

  const peekerTransform = useAnimatedStyle(() => {
    // Full body scaled height is 250 * 0.44 = 110px
    const offset = slideOut.value * 96;
    if (edge === 'right') {
      return {
        transform: [
          { translateX: offset },
          { rotate: `${-90 + tilt.value}deg` },
        ],
      };
    }
    if (edge === 'left') {
      return {
        transform: [
          { translateX: -offset },
          { rotate: `${90 + tilt.value}deg` },
        ],
      };
    }
    // Top edge: upside-down clinging under the header bar with hands, feet & tail!
    return {
      transform: [
        { translateY: -offset },
        { rotate: `${180 + tilt.value}deg` },
      ],
    };
  });

  const posStyle =
    edge === 'right'
      ? { right: -16, top: 132 }
      : edge === 'left'
        ? { left: -16, top: 218 }
        : { right: 56, top: -18 };

  return (
    <View style={[styles.peekerAnchor, posStyle]} pointerEvents="box-none">
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
          cycleToNextEdge();
        }}
      >
        {/* 100% Transparent Background — Full Body Cartoon Geko with Hands, Feet & Tail! */}
        <Animated.View style={[styles.transparentPeekerWrap, peekerTransform]}>
          <GekoWalker walk={walkGait} scale={0.44} />
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
};

const INITIAL_VISIBLE_MESSAGES = 3;

export const AIChatScreen = () => {
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { cards: userCards, refresh: refreshCards } = useCards();
  const { goals: userGoals } = useGoals();
  const { installments: userInstallments } = useInstallments();
  const [input, setInput] = useState('');
  const [inputHeight, setInputHeight] = useState(48);
  const [helpVisible, setHelpVisible] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_MESSAGES);
  const { messages, isGenerating, currentStream, sendMessage, clearHistory, deleteMessage } = useRAGChat({
    onActionExecuted: async () => {
      await refreshCards();
    },
  });
  const scrollViewRef = useRef<ScrollView>(null);

  // Reset to latest 3 messages every time the user opens Chat Geko tab so switching tabs is instant with zero lag
  useFocusEffect(
    useCallback(() => {
      setVisibleCount(INITIAL_VISIBLE_MESSAGES);
    }, [])
  );

  const visibleMessages = useMemo(() => {
    if (messages.length <= visibleCount) return messages;
    return messages.slice(-visibleCount);
  }, [messages, visibleCount]);

  const hiddenCount = Math.max(0, messages.length - visibleMessages.length);

  const [error, setError] = useState<string | null>(null);

  // Cartoon walking hero in empty state
  const heroWalk = useSharedValue(1);
  const heroPatrolX = useSharedValue(-36);

  useEffect(() => {
    heroWalk.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1800 }),
        withTiming(0, { duration: 1100 }),
        withTiming(1, { duration: 1800 }),
        withTiming(0, { duration: 1100 })
      ),
      -1,
      false
    );
    heroPatrolX.value = withRepeat(
      withSequence(
        withTiming(36, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
        withTiming(36, { duration: 1100 }),
        withTiming(-36, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
        withTiming(-36, { duration: 1100 })
      ),
      -1,
      false
    );
  }, []);

  const heroPatrolStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: heroPatrolX.value }],
  }));

  useEffect(() => {
    const initLLM = async () => {
      try {
        const path = getModelPath('qwen2.5-1.5b-instruct-q4_k_m.gguf');
        await loadModel(path);
        setError(null);
      } catch (err) {
        setError('Model file not found. Please ensure qwen2.5-1.5b-instruct-q4_k_m.gguf is in your Downloads folder (Android) or App Bundle (iOS).');
      }
    };
    initLLM();
  }, []);

  const { isListening, toggleListening, stopListening } = useSpeechToText((transcript) => {
    setInput(transcript);
  });

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 60);
    });
    return () => showSub.remove();
  }, []);

  const handleSend = (text: string = input) => {
    if (text.trim()) {
      stopListening();
      sendMessage(text.trim());
      setInput('');
      setInputHeight(48);
    }
  };

  const handleSelectHelpExample = (example: HelpExample) => {
    Haptics.selectionAsync();
    setHelpVisible(false);
    if (example.autoSend) {
      handleSend(example.prompt);
    } else {
      setInput(example.prompt);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Top Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12, borderBottomColor: colors.border }]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Geko</Text>
          <View style={[styles.activeDot, { backgroundColor: colors.primary }]} />
        </View>

        {messages.length > 0 && (
          <TouchableOpacity
            style={[styles.clearButton, { backgroundColor: colors.surfaceHighlight }]}
            onPress={clearHistory}
            activeOpacity={0.7}
          >
            <Trash2 size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {error && (
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
        </View>
      )}

      <View style={{ flex: 1, overflow: 'hidden' }}>
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContent}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 && (
            <View style={styles.emptyState}>
              {/* Full-Body Cartoon Walking Geko Hero Companion */}
              <Animated.View style={[styles.heroWalkerStage, heroPatrolStyle]}>
                <GekoWalker walk={heroWalk} scale={0.52} />
              </Animated.View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>How can I help?</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
                Record expenses in Taglish or ask anything about your budget
              </Text>
              <View style={styles.chipsContainer}>
                {PROMPT_CHIPS.map(chip => {
                  const IconComponent = chip.icon;
                  return (
                    <TouchableOpacity
                      key={chip.title}
                      style={[styles.chip, { backgroundColor: colors.surfaceHighlight || 'rgba(255,255,255,0.06)', borderColor: colors.border }]}
                      onPress={() => handleSend(chip.query)}
                      activeOpacity={0.8}
                    >
                      <IconComponent size={18} color={chip.color} strokeWidth={2} />
                      <Text style={[styles.chipText, { color: colors.text }]}>{chip.title}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {hiddenCount > 0 && (
            <TouchableOpacity
              style={[
                styles.loadOlderPill,
                {
                  backgroundColor: colors.surfaceHighlight,
                  borderColor: colors.border,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setVisibleCount((prev) => prev + 3);
              }}
              activeOpacity={0.75}
            >
              <Text style={[styles.loadOlderText, { color: colors.textMuted }]}>
                Load earlier messages ({hiddenCount} more)
              </Text>
            </TouchableOpacity>
          )}

          {visibleMessages.map((msg) => (
            <ChatBubble
              key={msg.id}
              message={msg}
              userCards={userCards}
              userGoals={userGoals}
              userInstallments={userInstallments}
              onDelete={deleteMessage}
            />
          ))}
          {isGenerating && currentStream !== '' && (
            <StreamingText text={currentStream} isGenerating={isGenerating} />
          )}
        </ScrollView>

        {/* Transparent-Background Full-Body Peeking & Climbing Geko (only animates while AI tab is focused) */}
        {isFocused && <ChatEdgePeeker isBusy={isGenerating || isListening} />}
      </View>

      {isListening && (
        <View style={[styles.listeningBanner, { backgroundColor: colors.surfaceHighlight || 'rgba(255,255,255,0.06)' }]}>
          <View style={[styles.recordingDot, { backgroundColor: colors.danger }]} />
          <Text style={[styles.listeningText, { color: colors.text }]}>
            Listening... Speak your prompt now
          </Text>
        </View>
      )}

      <View style={[styles.inputContainer, { paddingBottom: 12, borderTopColor: colors.border, backgroundColor: colors.background }]}>
        <TouchableOpacity
          onPress={() => {
            Haptics.selectionAsync();
            setHelpVisible(true);
          }}
          style={[
            styles.helpButton,
            { backgroundColor: colors.surfaceHighlight }
          ]}
          activeOpacity={0.7}
          accessibilityLabel="Geko AI Help Guide"
        >
          <HelpCircle color={colors.primary} size={20} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={toggleListening}
          style={[
            styles.micButton,
            { backgroundColor: isListening ? colors.danger : colors.surfaceHighlight }
          ]}
          activeOpacity={0.7}
        >
          {isListening ? (
            <MicOff color="#FFF" size={20} />
          ) : (
            <Mic color={colors.textMuted} size={20} />
          )}
        </TouchableOpacity>

        <TextInput
          style={[
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.surfaceHighlight,
              height: !input ? 48 : Math.min(105, Math.max(48, inputHeight)),
            }
          ]}
          multiline={true}
          maxLength={500}
          placeholder={isListening ? "Listening... Speak now" : "Ask Geko"}
          placeholderTextColor={colors.textMuted}
          value={input}
          onChangeText={(val) => {
            setInput(val);
            if (!val) setInputHeight(48);
          }}
          onContentSizeChange={(e) => {
            if (!input) {
              setInputHeight(48);
              return;
            }
            const contentH = e.nativeEvent.contentSize.height;
            if (contentH > 24) {
              setInputHeight(contentH + 16);
            }
          }}
          returnKeyType="default"
        />
        <TouchableOpacity
          onPress={() => handleSend()}
          disabled={isGenerating || !input.trim()}
          style={[
            styles.sendButton,
            { backgroundColor: isGenerating || !input.trim() ? colors.border : colors.primary }
          ]}
        >
          <Send color={colors.background} size={20} />
        </TouchableOpacity>
      </View>

      {/* Interactive Geko AI Help & Command Suggestions Sheet */}
      <Modal
        visible={helpVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setHelpVisible(false)}
      >
        <View style={styles.helpBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setHelpVisible(false)} />
          <View
            style={[
              styles.helpSheet,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
              },
            ]}
          >
            <View style={[styles.helpHandle, { backgroundColor: colors.border }]} />

            <View style={[styles.helpHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.helpTitle, { color: colors.text }]}>How to Use Geko</Text>
                <Text style={[styles.helpSubtitle, { color: colors.textMuted }]}>
                  Tap any example to fill or ask right away
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setHelpVisible(false)}
                style={[styles.helpCloseBtn, { backgroundColor: colors.surfaceHighlight }]}
                activeOpacity={0.7}
              >
                <X size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.helpScroll}
              contentContainerStyle={styles.helpScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {GEKO_HELP_SECTIONS.map((section) => (
                <View key={section.title} style={styles.helpSection}>
                  <Text style={[styles.helpSectionTitle, { color: colors.textMuted }]}>
                    {section.title}
                  </Text>

                  <View
                    style={[
                      styles.helpGroupCard,
                      {
                        backgroundColor: colors.surfaceHighlight,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    {section.examples.map((ex, idx) => {
                      const isLast = idx === section.examples.length - 1;
                      return (
                        <TouchableOpacity
                          key={ex.prompt}
                          activeOpacity={0.65}
                          onPress={() => handleSelectHelpExample(ex)}
                          style={[
                            styles.helpRow,
                            !isLast && {
                              borderBottomWidth: StyleSheet.hairlineWidth,
                              borderBottomColor: colors.border,
                            },
                          ]}
                        >
                          <View style={styles.helpExampleTextWrap}>
                            <Text style={[styles.helpExamplePrompt, { color: colors.text }]}>
                              {ex.prompt}
                            </Text>
                            <Text style={[styles.helpExampleHint, { color: colors.textMuted }]}>
                              {ex.hint}
                            </Text>
                          </View>
                          <View style={styles.helpRowRight}>
                            <Text
                              style={[
                                styles.helpRowActionText,
                                { color: ex.autoSend ? colors.primary : colors.textMuted },
                              ]}
                            >
                              {ex.autoSend ? 'Ask' : 'Use'}
                            </Text>
                            <ChevronRight
                              size={15}
                              color={ex.autoSend ? colors.primary : colors.textMuted}
                            />
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}

              <Text style={[styles.helpFooterNote, { color: colors.textMuted }]}>
                Works in English, Tagalog, or Taglish — by typing or using the mic button.
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingBottom: 14,
    borderBottomWidth: 1,
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    zIndex: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  loadOlderPill: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
  },
  loadOlderText: {
    fontSize: 12,
    fontWeight: '700',
  },
  headerPatrolTrack: {
    flex: 1,
    height: 38,
    marginLeft: 10,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  emptyState: {
    alignItems: 'center',
    marginTop: 12,
  },
  heroWalkerStage: {
    height: 132,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 22,
    textAlign: 'center',
  },
  chipsContainer: {
    gap: 12,
    alignItems: 'center',
    width: '100%',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 22,
    borderWidth: 1,
    width: '100%',
    maxWidth: 340,
    justifyContent: 'flex-start',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  chipText: {
    fontSize: 14.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  peekerAnchor: {
    position: 'absolute',
    zIndex: 20,
  },
  transparentPeekerWrap: {
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputContainer: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    alignItems: 'flex-end',
  },
  input: {
    flex: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 12 : 11,
    paddingBottom: Platform.OS === 'ios' ? 12 : 11,
    fontSize: 15.5,
    lineHeight: 20,
    marginRight: 8,
    minHeight: 48,
    maxHeight: 105,
  },
  helpButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginBottom: 2,
  },
  micButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginBottom: 2,
  },
  listeningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  listeningText: {
    fontSize: 13,
    fontWeight: '600',
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 0,
  },
  errorContainer: {
    padding: 20,
    marginHorizontal: 20,
    marginTop: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderRadius: 12,
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
  },
  clearButton: {
    padding: 8,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  helpSheet: {
    maxHeight: '82%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  helpHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  helpHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  helpTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  helpSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  helpCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpScroll: {
    flexGrow: 0,
  },
  helpScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 18,
  },
  helpSection: {
    gap: 7,
  },
  helpSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    paddingHorizontal: 4,
  },
  helpGroupCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  helpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  helpExampleTextWrap: {
    flex: 1,
    gap: 2,
  },
  helpExamplePrompt: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  helpExampleHint: {
    fontSize: 12,
  },
  helpRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  helpRowActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  helpFooterNote: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 8,
    paddingTop: 2,
  },
});
