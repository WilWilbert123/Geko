import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withRepeat, Easing } from 'react-native-reanimated';
import { useTheme } from '../../hooks/useTheme';
import { renderFormattedChatText } from './ChatBubble';

interface StreamingTextProps {
  text: string;
  isGenerating: boolean;
}

export const StreamingText: React.FC<StreamingTextProps> = ({ text, isGenerating }) => {
  const { colors } = useTheme();
  const cursorOpacity = useSharedValue(1);

  useEffect(() => {
    if (isGenerating) {
      cursorOpacity.value = withRepeat(
        withTiming(0, { duration: 500, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    } else {
      cursorOpacity.value = 1;
    }
  }, [isGenerating]);

  const cursorStyle = useAnimatedStyle(() => ({
    opacity: cursorOpacity.value,
  }));

  if (!text && !isGenerating) return null;

  return (
    <View style={styles.container}>
      <View style={[styles.bubble, { backgroundColor: colors.surfaceHighlight }]}>
        <Text style={[styles.text, { color: colors.text }]}>
          {renderFormattedChatText(text)}
          {isGenerating && (
            <Animated.View style={[styles.cursor, { backgroundColor: colors.primary }, cursorStyle]} />
          )}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 6,
    maxWidth: '96%',
    alignSelf: 'flex-start',
  },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    maxWidth: '100%',
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
  },
  cursor: {
    width: 6,
    height: 14,
    marginLeft: 2,
    top: 2,
  }
});
