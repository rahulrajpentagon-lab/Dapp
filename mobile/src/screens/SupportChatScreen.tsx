import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import { AudioModule, createAudioPlayer, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { getToken } from '../api/client';
import { fetchSupportChat, markSupportChatRead, sendSupportChat, signalSupportChatTyping, startSupportChat } from '../api/support';
import type { SupportChatMessage, SupportChatThread } from '../api/support';
import { KeyboardAvoidingLayout } from '../components/KeyboardAvoidingLayout';
import { MsgTicks } from '../components/MsgTicks';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import { API_URL } from '../config';
import { useAppStats } from '../context/AppStatsContext';
import type { AppStackParamList } from '../navigation/types';
import { colors, shared } from '../theme/styles';
import { appErrorMessage } from '../utils/appFailure';

type Attachment = { uri: string; name: string; kind: 'image' | 'voice' };

function nonce() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const digit = Math.floor(Math.random() * 16);
    return (character === 'x' ? digit : (digit & 3) | 8).toString(16);
  });
}

function PrivateMedia({ message }: { message: SupportChatMessage }) {
  const [uri, setUri] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const player = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const mounted = useRef(true);
  const asset = useRef('');
  const remove = (local: string) => {
    if (Platform.OS === 'web') URL.revokeObjectURL(local);
    else if (local) void FileSystem.deleteAsync(local, { idempotent: true }).catch(() => undefined);
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      player.current?.remove();
      remove(asset.current);
    };
  }, []);

  async function open() {
    if (!message.attachment || loading) return;
    setLoading(true);
    setError(false);
    try {
      let local = asset.current;
      if (!local) {
        const token = await getToken();
        const headers = { Authorization: 'Bearer ' + token };
        const url = API_URL + message.attachment;
        if (Platform.OS === 'web') {
          const response = await fetch(url, { headers, cache: 'no-store' });
          if (!response.ok) throw new Error('Download failed');
          local = URL.createObjectURL(await response.blob());
        } else {
          const extension = message.mime?.includes('webm') ? 'webm' : message.mime?.includes('ogg') ? 'ogg' :
            message.mime?.includes('wav') ? 'wav' : message.mime?.includes('mpeg') ? 'mp3' : message.mime?.includes('png') ? 'png' :
              message.mime?.includes('webp') ? 'webp' : message.kind === 'voice' ? 'm4a' : 'jpg';
          const target = FileSystem.cacheDirectory + 'support-' + nonce() + '.' + extension;
          const result = await FileSystem.downloadAsync(url, target, { headers });
          if (result.status !== 200) {
            remove(target);
            throw new Error('Download failed');
          }
          local = result.uri;
        }
        if (!mounted.current) { remove(local); return; }
        asset.current = local;
      }
      if (message.kind === 'image') setUri(local);
      else {
        player.current?.remove();
        player.current = createAudioPlayer({ uri: local });
        player.current.play();
      }
    } catch {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }

  return uri ? <Image source={{ uri }} style={styles.photo} resizeMode="contain" accessibilityLabel="Support chat photo" /> : (
    <Pressable accessibilityRole="button" onPress={() => void open()} disabled={loading} style={styles.media}>
      <Text style={styles.action}>{loading ? 'Opening…' : error ? 'Could not open. Retry' : message.kind === 'voice' ? '▶ Play voice note' : 'View photo'}</Text>
    </Pressable>
  );
}

export function SupportChatScreen({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'SupportChat'>) {
  const { supportChat, refreshStats } = useAppStats();
  const insets = useSafeAreaInsets();
  const bottomInset = useSystemBottomInset();
  const embeddedPreview = Platform.OS === 'web' && typeof window !== 'undefined' && window.self !== window.top;
  const nearEnd = useRef(true);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const list = useRef<FlatList<SupportChatMessage>>(null);
  const ticket = useRef(route.params?.id ?? 0);
  const latest = useRef(0);
  const read = useRef(0);
  const typingAt = useRef(0);
  const sending = useRef(false);
  const recording = useRef(false);
  const active = useRef(false);
  const requestId = useRef(nonce());
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [thread, setThread] = useState<SupportChatThread | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [isRecording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const retry = useRef<(() => Promise<void>) | null>(null);
  const identity = thread?.support ?? supportChat;

  useFocusEffect(useCallback(() => {
    let stopped = false;
    let running = false;
    active.current = true;
    async function sync() {
      if (running || stopped || AppState.currentState === 'background' || (Platform.OS === 'web' && document.hidden)) return;
      running = true;
      try {
        if (!ticket.current) ticket.current = (await startSupportChat()).id;
        if (stopped) return;
        const after = latest.current;
        const result = await fetchSupportChat(ticket.current, after ? { after } : undefined);
        if (stopped) return;
        setThread(result);
        if (!after) setHasOlder(result.hasOlder);
        if (result.messages.length) {
          latest.current = Math.max(latest.current, result.messages[result.messages.length - 1].id);
          setMessages((current) => [...current, ...result.messages.filter((message) => !current.some((prior) => prior.id === message.id))].sort((a, b) => a.id - b.id));
        }
        if (latest.current > read.current && result.support.unread) {
          const through = latest.current;
          await markSupportChatRead(ticket.current, through);
          read.current = through;
          if (!stopped) void refreshStats();
        }
      } catch (failure) {
        if (!stopped) setError(appErrorMessage(failure, 'Could not load support chat.'));
      } finally {
        running = false;
      }
    }
    retry.current = sync;
    void sync();
    const timer = setInterval(() => { if (ticket.current) void sync(); }, 4000);
    return () => {
      stopped = true;
      active.current = false;
      retry.current = null;
      clearInterval(timer);
      if (recording.current) {
        recording.current = false;
        setRecording(false);
        void recorder.stop().catch(() => undefined).finally(() => setAudioModeAsync({ allowsRecording: false }).catch(() => undefined));
      }
    };
  }, [recorder, refreshStats]));

  async function older() {
    if (!messages[0] || busy) return;
    setBusy(true);
    try {
      const result = await fetchSupportChat(ticket.current, { before: messages[0].id });
      setMessages((current) => [...result.messages, ...current]);
      setHasOlder(result.hasOlder);
    } catch (failure) {
      setError(appErrorMessage(failure, 'Could not load earlier messages.'));
    } finally { setBusy(false); }
  }

  async function send() {
    if (!ticket.current || sending.current || busy || (!text.trim() && !attachment)) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const payload = { text: text.trim(), requestId: requestId.current };
      let body: typeof payload | FormData = payload;
      if (attachment) {
        const file = Platform.OS === 'web' ? await (await fetch(attachment.uri)).blob() : new File(attachment.uri);
        if (file.size > (identity?.maxAttachmentMb ?? 6) * 1024 * 1024) throw new Error('This file exceeds the support attachment limit.');
        body = new FormData();
        body.append('text', payload.text);
        body.append('requestId', payload.requestId);
        body.append('kind', attachment.kind);
        body.append('file', file, attachment.name);
      }
      const { message } = await sendSupportChat(ticket.current, body);
      if (active.current) {
        setMessages((current) => current.some((row) => row.id === message.id) ? current : [...current, message]);
        setText('');
        setAttachment(null);
        requestId.current = nonce();
        requestAnimationFrame(() => list.current?.scrollToEnd({ animated: false }));
      }
    } catch (failure) {
      if (active.current) setError(appErrorMessage(failure, 'Could not send. Try again.'));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  async function pick() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.7 });
      const image = result.assets?.[0];
      if (!result.canceled && image && active.current) {
        setAttachment({ uri: image.uri, kind: 'image', name: image.fileName ?? 'photo.jpg' });
        requestId.current = nonce();
      }
    } catch (failure) { setError(appErrorMessage(failure, 'Could not open photos.')); }
  }

  async function record() {
    try {
      if (recording.current) {
        await recorder.stop();
        recording.current = false;
        setRecording(false);
        await setAudioModeAsync({ allowsRecording: false });
        if (recorder.uri && active.current) {
          setAttachment({ uri: recorder.uri, name: Platform.OS === 'web' ? 'voice.webm' : 'voice.m4a', kind: 'voice' });
          requestId.current = nonce();
        }
        return;
      }
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted || !active.current) {
        setError('Allow microphone access to record a voice note.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!active.current) {
        await recorder.stop().catch(() => undefined);
        await setAudioModeAsync({ allowsRecording: false });
        return;
      }
      recorder.record({ forDuration: 60 });
      recording.current = true;
      setRecording(true);
    } catch (failure) {
      recording.current = false;
      setRecording(false);
      void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      setError(appErrorMessage(failure, 'Could not record a voice note.'));
    }
  }

  return (
    <KeyboardAvoidingLayout style={[
      shared.screen,
      { paddingTop: Math.max(insets.top, embeddedPreview ? 42 : 0), paddingBottom: Math.max(bottomInset, embeddedPreview ? 18 : 0) },
    ]}>
      <View style={styles.header}>
        <Pressable style={styles.control} accessibilityLabel="Back" accessibilityRole="button" onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={25} color="#fff" />
        </Pressable>
        <View style={styles.avatar}>
          <Ionicons name={identity?.icon ?? 'headset'} size={20} color={colors.accent} />
        </View>
        <View style={styles.identity}>
          <View style={styles.titleRow}>
            <Text numberOfLines={1} style={styles.title}>{identity?.name ?? 'Ixoya Support'}</Text>
            <Ionicons name="shield-checkmark" size={14} color={colors.accent} accessibilityLabel="Official support" />
          </View>
          <View style={styles.titleRow}>
            <View style={[styles.presence, identity?.online && styles.online]} />
            <Text numberOfLines={1} style={styles.muted}>{identity ? (identity.online ? 'Online' : 'Offline') : 'Connecting'} · Official support</Text>
          </View>
        </View>
      </View>
      <FlatList ref={list} data={messages} keyExtractor={(message) => String(message.id)}
        keyboardShouldPersistTaps="handled" contentContainerStyle={styles.history}
        scrollEventThrottle={64}
        onScroll={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          nearEnd.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 90;
        }}
        onContentSizeChange={() => {
          if (nearEnd.current && !busy) list.current?.scrollToEnd({ animated: false });
        }}
        ListHeaderComponent={
          <View style={styles.historyHeader}>
            <Text style={styles.notice}>Free support · Keep passwords and payment details private.</Text>
            {hasOlder && <Pressable accessibilityRole="button" onPress={() => void older()}>
              <Text style={styles.action}>Load earlier messages</Text>
            </Pressable>}
          </View>
        }
        ListEmptyComponent={!thread && !error ? <Text style={styles.muted}>Opening support chat…</Text> : undefined}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.author === 'user' && styles.mine]}>
            {!!item.text && <Text style={styles.copy}>{item.text}</Text>}
            {!!item.attachment && <PrivateMedia message={item} />}
            <View style={styles.receipt} accessibilityLabel={item.author === 'user' ? (item.id <= (thread?.adminReadId ?? 0) ? 'Read' : 'Sent') : undefined}>
              <Text style={styles.timestamp}>{item.createdAt ? new Date(item.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}</Text>
              {item.author === 'user' && <MsgTicks read={item.id <= (thread?.adminReadId ?? 0)} />}
            </View>
          </View>
        )}
      />
      {thread?.typing && <Text style={styles.notice}>Support is typing…</Text>}
      {thread && thread.status !== 'new' && !thread.typing && <Text style={styles.status}>{thread.status === 'not_responding' ? 'User not responding' : thread.status.replace(/_/g, ' ')}</Text>}
      {!!error && <Pressable onPress={() => { setError(''); void retry.current?.(); }}><Text style={styles.notice}>{error} Tap to dismiss and refresh.</Text></Pressable>}
      {attachment && <Pressable disabled={busy} onPress={() => { setAttachment(null); requestId.current = nonce(); }}><Text style={styles.notice}>{attachment.kind === 'voice' ? 'Voice note attached' : 'Photo attached'} · Remove</Text></Pressable>}
      {!!thread && identity?.enabled && <View style={styles.composer}>
        {identity.attachments.includes('image') && <Pressable style={styles.control} accessibilityLabel="Attach photo" disabled={busy || isRecording} onPress={() => void pick()}><Ionicons name="image-outline" size={22} color={colors.accent} /></Pressable>}
        {identity.attachments.includes('voice') && <Pressable style={styles.control} accessibilityLabel={isRecording ? 'Stop recording' : 'Record voice note'} disabled={busy} onPress={() => void record()}><Ionicons name={isRecording ? 'stop-circle' : 'mic-outline'} size={23} color={colors.accent} /></Pressable>}
        <TextInput accessibilityLabel="Message support" multiline value={text} maxLength={5000} editable={!busy} placeholder="Message support" placeholderTextColor="#c9adb9" style={styles.input} onChangeText={(value) => {
          setText(value);
          requestId.current = nonce();
          if (value.trim() && Date.now() - typingAt.current > 5000) {
            typingAt.current = Date.now();
            void signalSupportChatTyping(ticket.current).catch(() => undefined);
          }
        }} />
        <Pressable disabled={busy || isRecording || (!text.trim() && !attachment)} style={[styles.control, styles.send, (busy || isRecording || (!text.trim() && !attachment)) && styles.sendDisabled]} accessibilityLabel="Send message" accessibilityRole="button" onPress={() => void send()}>
          <Ionicons name="send" color="#fff" size={17} />
        </Pressable>
      </View>}
    </KeyboardAvoidingLayout>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 62, paddingRight: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#563649' },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#382031', alignItems: 'center', justifyContent: 'center' },
  identity: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: { color: '#fff', fontWeight: '700', fontSize: 16, flexShrink: 1 },
  presence: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#baa5b5' },
  online: { backgroundColor: '#72ddae' },
  muted: { color: '#d5bdc9', fontSize: 12 },
  history: { padding: 12, gap: 8 },
  historyHeader: { alignItems: 'center', gap: 4, marginBottom: 5 },
  receipt: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', minHeight: 15 },
  timestamp: { color: '#e4cddc', fontSize: 11 },
  status: { textAlign: 'center', textTransform: 'capitalize', color: '#dbc0d2', fontSize: 11, paddingVertical: 4 },
  bubble: { alignSelf: 'flex-start', maxWidth: '88%', borderRadius: 15, padding: 10, gap: 5, backgroundColor: '#2a1926' },
  mine: { alignSelf: 'flex-end', backgroundColor: '#731c49' },
  copy: { color: '#fff', fontSize: 15 },
  photo: { width: 190, height: 155, borderRadius: 9 },
  media: { minHeight: 44, justifyContent: 'center' },
  action: { color: '#ffc4de', paddingVertical: 6 },
  notice: { color: '#e4bacb', fontSize: 12, paddingHorizontal: 14, paddingVertical: 5 },
  control: { minWidth: 42, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingHorizontal: 8, paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#563649' },
  input: { color: '#fff', flex: 1, minWidth: 0, minHeight: 44, maxHeight: 125, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: '#5b3b50', backgroundColor: '#2a1926' },
  send: { borderRadius: 24, backgroundColor: '#a62359', marginLeft: 3, minWidth: 44 },
  sendDisabled: { backgroundColor: '#4b293d' },
});
