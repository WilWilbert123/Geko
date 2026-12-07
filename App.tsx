import './src/utils/silenceLogs';
import React, { useEffect, useState, Component } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { AppNavigator } from './src/navigation/AppNavigator';
import { initDb } from './src/database/sqlite';
import { initUserStore } from './src/store/userStore';
import { useTheme } from './src/hooks/useTheme';
import { View, Text, StyleSheet, ScrollView, LogBox } from 'react-native';
import { IntroSplash, INTRO_BG_BOTTOM } from './src/components/intro/IntroSplash';
import {
  OnboardingTutorial,
  checkOnboardingCompleted,
} from './src/components/intro/OnboardingTutorial';

LogBox.ignoreLogs([
  '`new NativeEventEmitter()` was called with a non-null argument',
  'new NativeEventEmitter',
  'EXGL: gl.pixelStorei',
]);

// Error boundary to catch silent render crashes that cause blank screens
class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <ScrollView style={styles.errorContainer} contentContainerStyle={styles.errorContent}>
          <Text style={styles.errorTitle}>🐛 Render Error</Text>
          <Text style={styles.errorMessage}>{String(this.state.error)}</Text>
          <Text style={styles.errorHint}>{(this.state.error as any)?.stack}</Text>
        </ScrollView>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const { theme, colors } = useTheme();
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    const setup = async () => {
      try {
        await Promise.all([initDb(), initUserStore()]);
        const alreadyDone = await checkOnboardingCompleted();
        setShowOnboarding(!alreadyDone);
        setDbReady(true);
      } catch (err) {
        console.error('DB init failed:', err);
        setDbError(String(err));
      }
    };
    setup();
  }, []);

  if (dbError) {
    return (
      <ScrollView style={styles.errorContainer} contentContainerStyle={styles.errorContent}>
        <Text style={styles.errorTitle}>🐛 DB Init Error</Text>
        <Text style={styles.errorMessage}>{dbError}</Text>
      </ScrollView>
    );
  }

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: showIntro ? INTRO_BG_BOTTOM : colors.background }}>
        <StatusBar
          style={showIntro || showOnboarding ? 'light' : theme === 'dark' ? 'light' : 'dark'}
          translucent
          backgroundColor="transparent"
        />
        <SafeAreaProvider style={{ backgroundColor: showIntro ? INTRO_BG_BOTTOM : colors.background }}>
          {dbReady && (
            <NavigationContainer>
              <AppNavigator />
            </NavigationContainer>
          )}
          {dbReady && !showIntro && showOnboarding && (
            <OnboardingTutorial onFinish={() => setShowOnboarding(false)} />
          )}
          {showIntro && <IntroSplash ready={dbReady} onFinish={() => setShowIntro(false)} />}
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#1a0000',
  },
  errorContent: {
    padding: 20,
    paddingTop: 60,
  },
  errorTitle: {
    color: '#ff6b6b',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  errorMessage: {
    color: '#ffaaaa',
    fontSize: 14,
    marginBottom: 12,
  },
  errorHint: {
    color: '#888',
    fontSize: 11,
    fontFamily: 'monospace',
  },
});
