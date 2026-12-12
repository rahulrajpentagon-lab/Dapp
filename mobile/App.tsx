import React, { useState } from 'react';
import { AppFailureBoundary, AppFailureHost } from './src/components/AppFailureHost';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import { WebAppShell } from './src/components/WebAppShell';
import { AdminProvider } from './src/context/AdminContext';
import { AppStatsProvider } from './src/context/AppStatsContext';
import { AuthProvider } from './src/context/AuthContext';
import { useAppCaptureGuard } from './src/hooks/useAppCaptureGuard';
import { RootNavigator } from './src/navigation/RootNavigator';

function AppTree() {
  useAppCaptureGuard(true);
  return (
    <>
      <StatusBar style="light" />
      <RootNavigator />
    </>
  );
}

export default function App() {
  const [appVersion, setAppVersion] = useState(0);
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <AppFailureBoundary key={appVersion}>
          <WebAppShell>
            <AdminProvider>
              <AuthProvider>
                <AppStatsProvider>
                  <AppTree />
                </AppStatsProvider>
              </AuthProvider>
            </AdminProvider>
          </WebAppShell>
        </AppFailureBoundary>
        <AppFailureHost onRefresh={() => setAppVersion(version => version + 1)} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
