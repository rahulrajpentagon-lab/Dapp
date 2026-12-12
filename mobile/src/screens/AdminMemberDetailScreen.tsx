import { appErrorMessage } from '../utils/appFailure';
import React, { useCallback, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AdminMember,
  fetchAdminUser,
  updateAdminUser,
} from '../api/admin';
import { Button } from '../components/Button';
import { Loading } from '../components/Loading';
import { Surface } from '../components/Surface';
import type { AdminStackParamList } from '../navigation/types';
import { profileImageSource } from '../utils/profilePhotos';
import { colors, shared, spacing } from '../theme/styles';

type Props = NativeStackScreenProps<AdminStackParamList, 'AdminMemberDetail'>;

export function AdminMemberDetailScreen({ route }: Props) {
  const { id } = route.params;
  const [user, setUser] = useState<AdminMember | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetchAdminUser(id);
      setUser(res.user);
    } catch (e) {
      setError(appErrorMessage(e, 'Could not load member.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  const patch = async (body: Parameters<typeof updateAdminUser>[1], okMsg: string) => {
    if (!user || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await updateAdminUser(user.id, body);
      setUser(res.user);
      setError(okMsg);
    } catch (e) {
      setError(appErrorMessage(e, 'Update failed.'));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !user) return <Loading full label="Loading member…" />;
  if (!user) {
    return (
      <View style={[shared.screenPad, shared.center]}>
        <Text style={shared.muted}>{error || 'Member not found.'}</Text>
      </View>
    );
  }

  const photos = user.clearPhotos?.length
    ? user.clearPhotos
    : user.photos?.length
      ? user.photos
      : user.photo
        ? [user.photo]
        : [];
  const blocked = !!user.blocked || String(user.status).toLowerCase() === 'suspended';

  return (
    <ScrollView style={shared.screen} contentContainerStyle={styles.pad}>
      <Surface>
        <View style={styles.hero}>
          <Image source={profileImageSource(photos[0], user.gender)} style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>
              {user.name}
              {user.age != null ? `, ${user.age}` : ''}
            </Text>
            <Text style={styles.email}>{user.email}</Text>
            <Text style={styles.help}>{user.phone || 'No phone'}</Text>
          </View>
        </View>

        <View style={styles.chips}>
          {user.online ? <Chip text="Online" /> : null}
          <Chip text={blocked ? 'Blocked' : user.status || '—'} />
          <Chip text={String(user.verified || '—')} />
          {user.earning ? <Chip text="Earning" /> : null}
        </View>

        {photos.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
            {photos.map((uri) => (
              <Image key={uri} source={{ uri }} style={styles.photo} />
            ))}
          </ScrollView>
        ) : null}

        <View style={styles.grid}>
          <Field label="City" value={user.city} />
          <Field label="State" value={user.state} />
          <Field label="Country" value={user.country} />
          <Field label="Gender" value={user.gender} />
          <Field label="DOB" value={user.dob} />
          <Field label="Joined" value={user.joined} />
          <Field label="Education" value={user.education} />
          <Field label="Occupation" value={user.occupation} />
          <Field label="Marital" value={user.maritalStatus} />
          <Field label="Talk plan" value={user.talkPlan} />
          <Field label="Wallet balance (INR)" value={`₹${Number(user.coins ?? 0).toFixed(2)}`} />
          <Field label="Chats" value={String(user.talkTotals?.chats ?? user.chats ?? 0)} />
          <Field label="Audio calls" value={String(user.talkTotals?.audioCalls ?? user.voice ?? 0)} />
          <Field label="Video calls" value={String(user.talkTotals?.videoCalls ?? user.video ?? 0)} />
          <Field
            label="Messages sent"
            value={String(user.talkTotals?.messagesSent ?? 0)}
          />
          <Field
            label="Call time (s)"
            value={String(user.talkTotals?.totalCallSeconds ?? 0)}
          />
          <Field
            label="Paid (INR)"
            value={String(user.talkTotals?.totalPaid ?? 0)}
          />
        </View>

        {user.talkUsages && user.talkUsages.length > 0 ? (
          <View style={styles.block}>
            <Text style={styles.blockTitle}>Talk sessions</Text>
            {user.talkUsages.slice(0, 20).map((u) => (
              <View key={u.id} style={styles.usageRow}>
                <Text style={styles.usageKind}>
                  {u.kind} · {u.status}
                  {u.planKey ? ` · ${u.planKey}` : ''}
                </Text>
                <Text style={styles.help}>
                  {u.kind === 'chat'
                    ? `${u.messageCount} msgs (${u.messagesSent} sent / ${u.messagesReceived} recv)`
                    : `${u.durationSeconds}s`}
                  {u.startedAt ? ` · ${u.startedAt.slice(0, 16).replace('T', ' ')}` : ''}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {user.bio ? (
          <Text style={styles.bio}>
            <Text style={styles.bioLabel}>Bio · </Text>
            {user.bio}
          </Text>
        ) : null}

        <View style={styles.block}>
          <Text style={styles.blockTitle}>Payment / bank details</Text>
          <Field label="Holder" value={user.legalName} />
          <Field label="Bank" value={user.bankName} />
          <Field label="Account" value={user.accountNumber} />
          <Field label="IFSC" value={user.ifsc} />
        </View>

        {user.earnings ? (
          <View style={styles.block}>
            <Text style={styles.blockTitle}>Earnings</Text>
            <Field
              label="Total earned"
              value={`₹${Number(user.earnings.totalEarningsInr ?? 0).toLocaleString('en-IN')}`}
            />
            <Field
              label="Available"
              value={`₹${Number(user.earnings.availableInr ?? 0).toLocaleString('en-IN')}`}
            />
            <Field
              label="Transferred"
              value={`₹${Number(user.earnings.transferredInr ?? 0).toLocaleString('en-IN')}`}
            />
            <Field
              label="Pending withdraw"
              value={`₹${Number(user.earnings.pendingWithdrawInr ?? 0).toLocaleString('en-IN')}`}
            />
          </View>
        ) : null}

        {user.withdrawals && user.withdrawals.length > 0 ? (
          <View style={styles.block}>
            <Text style={styles.blockTitle}>Withdrawals</Text>
            {user.withdrawals.slice(0, 20).map((w) => (
              <View key={w.id} style={styles.usageRow}>
                <Text style={styles.usageKind}>
                  ₹{Number(w.amount || 0).toLocaleString('en-IN')} · {w.status}
                </Text>
                <Text style={styles.help}>
                  {[
                    w.bank?.accountNumber ? `A/c ${w.bank.accountNumber}` : null,
                    w.bank?.ifsc ? `IFSC ${w.bank.ifsc}` : null,
                    w.requestedAt
                      ? new Date(w.requestedAt).toLocaleString()
                      : w.time || null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {error ? (
          <Text
            style={[
              shared.fieldError,
              error.includes('failed') || error.includes('Could') || error.includes('Invalid')
                ? null
                : { color: colors.success },
              styles.mt,
            ]}
          >
            {error}
          </Text>
        ) : null}

        <Text style={[styles.blockTitle, styles.mt]}>Verification</Text>
        {user.verificationSnapshotUrl ? (
          <View style={styles.verifyMedia}>
            <Image
              accessibilityLabel="Verification selfie"
              source={{ uri: user.verificationSnapshotUrl }}
              style={styles.verifyShot}
              resizeMode="contain"
            />
            {user.verified !== 'Verified' ? (
              <Button
                title="Approve"
                loading={busy}
                onPress={() => patch({ verified: 'Verified', status: 'Active' }, 'Verified.')}
                style={styles.actionBtn}
              />
            ) : null}
          </View>
        ) : (
          <Text style={styles.noMedia}>No verification selfie on file.</Text>
        )}

        <Text style={[styles.blockTitle, styles.mt]}>Account</Text>
        <View style={styles.actions}>
          <Button
            title={blocked ? 'Unblock' : 'Block user'}
            variant={blocked ? 'soft' : 'danger'}
            loading={busy}
            onPress={() =>
              patch(
                { status: blocked ? 'active' : 'suspended' },
                blocked ? 'Unblocked.' : 'Blocked.',
              )
            }
            style={styles.actionBtn}
          />
          <Button
            title="Restore"
            variant="soft"
            loading={busy}
            onPress={() => patch({ status: 'active' }, 'Restored.')}
            style={styles.actionBtn}
          />
        </View>

        {user.gender === 'Woman' ? (
          <>
            <Text style={[styles.blockTitle, styles.mt]}>Wallet (INR)</Text>
            <Text style={styles.help}>Balance: ₹{Number(user.coins ?? 0).toFixed(2)}</Text>
            <View style={styles.actions}>
              <Button
                title="+100"
                variant="soft"
                loading={busy}
                onPress={() => patch({ coinsAdjust: 100 }, 'Added ₹100 to wallet.')}
                style={styles.actionBtn}
              />
              <Button
                title="+500"
                variant="soft"
                loading={busy}
                onPress={() => patch({ coinsAdjust: 500 }, 'Added ₹500 to wallet.')}
                style={styles.actionBtn}
              />
              <Button
                title="Set 0"
                variant="ghost"
                loading={busy}
                onPress={() => patch({ coins: 0 }, 'Wallet balance cleared.')}
                style={styles.actionBtn}
              />
            </View>

            <Text style={[styles.blockTitle, styles.mt]}>Earning</Text>
            <View style={styles.actions}>
              <Button
                title="Enroll"
                variant="soft"
                loading={busy}
                onPress={() => patch({ earningJoined: true }, 'Earning enabled.')}
                style={styles.actionBtn}
              />
              <Button
                title="Remove"
                variant="ghost"
                loading={busy}
                onPress={() => patch({ earningJoined: false }, 'Earning removed.')}
                style={styles.actionBtn}
              />
            </View>
          </>
        ) : null}
      </Surface>
    </ScrollView>
  );
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value || '—'}</Text>
    </View>
  );
}

function Chip({ text }: { text: string }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, paddingBottom: 48 },
  hero: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  avatar: { width: 72, height: 72, borderRadius: 20 },
  fallback: {
    backgroundColor: colors.plumSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: colors.plumMid, fontWeight: '800', fontSize: 24 },
  name: { color: colors.heading, fontSize: 20, fontWeight: '800' },
  email: { color: colors.muted, marginTop: 2 },
  help: { color: colors.softText, fontSize: 12.5, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  chip: {
    backgroundColor: colors.plumSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: { color: colors.accentText, fontWeight: '700', fontSize: 12 },
  photos: { gap: 8, marginTop: 14 },
  photo: { width: 96, height: 96, borderRadius: 14 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 16,
  },
  field: {
    width: '47%',
    backgroundColor: colors.soft,
    borderRadius: 12,
    padding: 10,
  },
  fieldLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', marginBottom: 2 },
  fieldValue: { color: colors.heading, fontWeight: '700', fontSize: 13.5 },
  bio: { color: colors.text, marginTop: 14, lineHeight: 20 },
  bioLabel: { color: colors.plumMid, fontWeight: '800' },
  block: { marginTop: 16, gap: 8 },
  blockTitle: {
    color: colors.heading,
    fontWeight: '800',
    fontSize: 14,
    marginBottom: 8,
  },
  usageRow: {
    backgroundColor: colors.soft,
    borderRadius: 12,
    padding: 10,
    marginBottom: 6,
  },
  usageKind: { color: colors.heading, fontWeight: '800', fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: { flexGrow: 1 },
  mt: { marginTop: 16 },
  verifyMedia: {
    marginBottom: 12,
    gap: 8,
  },
  verifyShot: {
    width: '100%',
    height: 240,
    borderRadius: 14,
    backgroundColor: colors.soft,
  },
  noMedia: {
    color: colors.softText,
    fontSize: 13,
    marginBottom: 12,
    lineHeight: 18,
  },
});
