import { ArchivoBlack_400Regular } from '@expo-google-fonts/archivo-black';
import { Archivo_400Regular, Archivo_500Medium, Archivo_600SemiBold, Archivo_700Bold } from '@expo-google-fonts/archivo';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Helper } from '@/components/helper';
import { markActive } from '@/lib/activity';
import { Intro } from '@/components/intro';
import { StoreProvider, useStore } from '@/lib/store';
import { ThemeProvider, useTheme } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Themed />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

function Themed() {
  const { state, ready } = useStore();
  return (
    <ThemeProvider mode={state.theme}>
      <Root ready={ready} />
    </ThemeProvider>
  );
}

function Root({ ready }: { ready: boolean }) {
  const { c, scheme } = useTheme();
  const [fontsLoaded, fontError] = useFonts({
    ArchivoBlack_400Regular,
    Archivo_400Regular,
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
    JetBrainsMono_500Medium,
  });
  const loaded = ready && (fontsLoaded || !!fontError);
  // Coaches opening a profile link, and counselors opening a confirmation link, skip the opening animation.
  const path = usePathname();
  const isCoachLink = path.startsWith('/p/') || path.startsWith('/verify/');

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  if (!loaded) return null;

  // Every touch or scroll counts as activity, so Dash leaves busy people alone.
  const touched = () => {
    markActive();
    return false;
  };

  return (
    <View style={{ flex: 1 }} onStartShouldSetResponderCapture={touched} onMoveShouldSetResponderCapture={touched}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {isCoachLink ? (
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
          <Helper />
        </View>
      ) : (
        <Intro>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
          <Helper />
        </Intro>
      )}
    </View>
  );
}
