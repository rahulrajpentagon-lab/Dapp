import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors } from '../theme/styles';
import type { AdminStackParamList, AuthStackParamList } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AdminStack = createNativeStackNavigator<AdminStackParamList>();

export function getAdminLoginScreen() {
  return require('../screens/AdminLoginScreen').AdminLoginScreen;
}

/** Dedicated staff entry — opened only via `/admin` on web. */
export function AdminAuthFlow() {
  return (
    <AuthStack.Navigator
      initialRouteName="AdminLogin"
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <AuthStack.Screen name="AdminLogin" getComponent={getAdminLoginScreen} />
    </AuthStack.Navigator>
  );
}

export function AdminFlow() {

  return (
    <AdminStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.elev },
        headerTintColor: colors.heading,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <AdminStack.Screen
        name="AdminMembers"
        getComponent={() => require('../screens/AdminMembersScreen').AdminMembersScreen}
        options={{ headerShown: false }}
      />
      <AdminStack.Screen
        name="AdminMemberDetail"
        getComponent={() => require('../screens/AdminMemberDetailScreen').AdminMemberDetailScreen}
        options={{ title: 'Member details' }}
      />
      <AdminStack.Screen
        name="AdminCoinSettings"
        getComponent={() => require('../screens/AdminCoinSettingsScreen').AdminCoinSettingsScreen}
        options={{ title: 'Wallet settings' }}
      />
      <AdminStack.Screen
        name="AdminAccounts"
        getComponent={() => require('../screens/AdminAccountsScreen').AdminAccountsScreen}
        options={{ title: 'Admin accounts' }}
      />
    </AdminStack.Navigator>
  );
}

