import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { useTheme } from '../../hooks/useTheme';
import { Card } from '../../hooks/useCards';
import { Goal } from '../../hooks/useGoals';
import { Installment } from '../../hooks/useInstallments';
import { ChatMessage } from '../../types/ai';
import { extractCardsFromText } from '../../utils/cardExtractor';
import { extractGoalsFromText } from '../../utils/goalExtractor';
import { extractInstallmentsFromText } from '../../utils/installmentExtractor';
import { ChatCardBadgeList } from './ChatCardBadge';
import { ChatGoalBadgeList } from './ChatGoalBadge';
import { ChatInstallmentBadgeList } from './ChatInstallmentBadge';

interface ChatBubbleProps {
  message: ChatMessage;
  onDelete?: (id: string) => void;
  userCards?: Card[];
  userGoals?: Goal[];
  userInstallments?: Installment[];
}

export const renderFormattedChatText = (raw: string) => {
  if (!raw) return null;
  // Clean single italic asterisks around parentheses like *(...)* -> (...)
  const cleaned = raw.replace(/\*(\([^*\n]+\))\*/g, '$1');
  // Split by **bold** segments
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2).replace(/\*/g, '');
      return (
        <Text key={idx} style={{ fontWeight: '800' }}>
          {inner}
        </Text>
      );
    }
    return <Text key={idx}>{part.replace(/\*\*/g, '')}</Text>;
  });
};

const ChatBubbleComponent: React.FC<ChatBubbleProps> = ({
  message,
  onDelete,
  userCards = [],
  userGoals = [],
  userInstallments = [],
}) => {
  const { colors } = useTheme();
  const isUser = message.role === 'user';
  const isSystem = message.role === 'system';

  const extractedCards = useMemo(() => {
    if (isUser || isSystem) return [];
    return extractCardsFromText(message.content, userCards);
  }, [message.content, userCards, isUser, isSystem]);

  const extractedGoals = useMemo(() => {
    if (isUser || isSystem) return [];
    return extractGoalsFromText(message.content, userGoals);
  }, [message.content, userGoals, isUser, isSystem]);

  const extractedInstallments = useMemo(() => {
    if (isUser || isSystem) return [];
    return extractInstallmentsFromText(message.content, userInstallments);
  }, [message.content, userInstallments, isUser, isSystem]);

  if (isSystem) {
    return (
      <View style={styles.systemContainer}>
        <Text style={[styles.systemText, { color: colors.danger }]}>{message.content}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, isUser ? styles.userContainer : styles.botContainer]}>
      {isUser && onDelete && (
        <TouchableOpacity
          style={styles.deleteSideBtn}
          onPress={() => onDelete(message.id)}
          activeOpacity={0.6}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Trash2 size={14} color={colors.textMuted} />
        </TouchableOpacity>
      )}

      <View style={[
        styles.bubble, 
        isUser ? { backgroundColor: colors.primary } : { backgroundColor: colors.surfaceHighlight }
      ]}>
        <Text style={[styles.text, { color: isUser ? '#000' : colors.text }]}>
          {isUser ? message.content : renderFormattedChatText(message.content)}
        </Text>

        {!isUser && extractedCards.length > 0 && (
          <ChatCardBadgeList cards={extractedCards} liveCards={userCards} />
        )}

        {!isUser && extractedGoals.length > 0 && (
          <ChatGoalBadgeList goals={extractedGoals} />
        )}

        {!isUser && extractedInstallments.length > 0 && (
          <ChatInstallmentBadgeList installments={extractedInstallments} />
        )}
      </View>

      {!isUser && onDelete && (
        <TouchableOpacity
          style={styles.deleteSideBtn}
          onPress={() => onDelete(message.id)}
          activeOpacity={0.6}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Trash2 size={14} color={colors.textMuted} />
        </TouchableOpacity>
      )}
    </View>
  );
};

export const ChatBubble = React.memo(ChatBubbleComponent);

const styles = StyleSheet.create({
  container: {
    marginVertical: 6,
    maxWidth: '100%',
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  userContainer: {
    justifyContent: 'flex-end',
  },
  botContainer: {
    justifyContent: 'flex-start',
  },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    maxWidth: '85%',
  },
  deleteSideBtn: {
    padding: 6,
    marginHorizontal: 2,
    opacity: 0.7,
  },
  actionColumn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
  },
  systemContainer: {
    alignItems: 'center',
    marginVertical: 8,
  },
  systemText: {
    fontSize: 12,
  }
});

