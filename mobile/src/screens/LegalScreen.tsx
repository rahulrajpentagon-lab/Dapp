import React, { useLayoutEffect, useMemo } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { LEGAL_DOCS, SUPPORT_EMAIL, type LegalDocKey } from '../content/legalDocs';
import type { LegalDocParam } from '../navigation/types';
import { colors, shared, spacing } from '../theme/styles';

const DOC_ALIAS: Record<string, LegalDocKey> = {
  about: 'about',
  terms: 'terms',
  privacy: 'privacy',
  refund: 'refund',
  payment: 'payment',
  guidelines: 'guidelines',
  safety: 'safety',
  support: 'support',
  'delete-account': 'delete-account',
};

export function LegalScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<{ Legal: { doc?: LegalDocParam } }, 'Legal'>>();
  const raw = route.params?.doc || 'terms';
  const key = DOC_ALIAS[raw] || 'terms';
  const doc = LEGAL_DOCS[key];
  const body = useMemo(() => doc.paragraphs, [doc]);

  useLayoutEffect(() => {
    navigation.setOptions({ title: doc.title, headerShown: true });
  }, [navigation, doc.title]);

  return (
    <View style={shared.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={shared.h2}>{doc.title}</Text>
        <Text style={styles.updated}>Last updated {doc.updated}</Text>
        {body.map((p) => (
          <Text key={p.slice(0, 24)} style={styles.para}>
            {p}
          </Text>
        ))}
        <Pressable onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}>
          <Text style={styles.link}>Email {SUPPORT_EMAIL}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: 14, paddingBottom: 48 },
  updated: { color: colors.muted, fontSize: 13, marginTop: -6 },
  para: { color: colors.text, fontSize: 15, lineHeight: 22 },
  link: { color: colors.accentText, fontWeight: '700', fontSize: 14 },
});
