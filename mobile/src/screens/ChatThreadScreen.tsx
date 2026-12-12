import { appErrorMessage, reportAppFailure } from '../utils/appFailure';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useHeaderHeight } from '@react-navigation/elements';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  deleteChat,
  deleteMessageForEveryone,
  fetchChat,
  markVoicePlayed,
  sendImageMessage,
  sendMessage,
  sendVoiceMessage,
  startChat,
  viewChatImage,
  type ChatPrivacySettings,
  type ChatThreadData,
} from '../api/chat';
import {
  AudioModule,
  RecordingPresets,
  createAudioPlayer,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
} from 'expo-audio';
import { isApiError } from '../api/client';
import { blockMember, updateProfileSettings } from '../api/profile';
import { endChatUsage } from '../api/talkUsages';
import { AddPhotoSheet } from '../components/AddPhotoSheet';
import { Button } from '../components/Button';
import { ChatPeerMenu } from '../components/ChatPeerMenu';
import { KeyboardAvoidingLayout } from '../components/KeyboardAvoidingLayout';
import { ReportMemberDialog, type ReportTarget } from '../components/ReportMemberDialog';
import { MsgTicks } from '../components/MsgTicks';
import { useAuth } from '../context/AuthContext';
import { useAppStats } from '../context/AppStatsContext';
import { useSystemBottomInset } from '../hooks/useSystemBottomInset';
import type { AppStackParamList } from '../navigation/types';
import type { ChatMessage, ProfileCard } from '../types';
import { handleCoinError, maybeWarnLowCoins, promptBeforePaidAction } from '../utils/coinAlerts';
import { formatIstTime } from '../utils/ist';
import { manCanAccess, type TalkAction } from '../utils/talkAccess';
import { colors, radius, shared, spacing } from '../theme/styles';

type Props = NativeStackScreenProps<AppStackParamList, 'ChatThread'>;

function formatDuration(total: number) {
  const m = Math.floor(total / 60)
    .toString()
    .padStart(2, '0');
  const s = Math.floor(total % 60)
    .toString()
    .padStart(2, '0');
  return `${m}:${s}`;
}

export function ChatThreadScreen(props: Props) {
  const { id, profileId } = props.route.params;
  return <ChatThread key={id ? `chat-${id}` : `profile-${profileId}`} {...props} />;
}

function ChatThread({ route, navigation }: Props) {
  const { id: routeId, name, profileId: profileIdParam } = route.params;
  const [id, setId] = useState(routeId);
  const [openAttempt, setOpenAttempt] = useState(0);
  const [openError, setOpenError] = useState('');
  const initialThread = useRef<ChatThreadData | undefined>(undefined);
  const { user, setUser } = useAuth();
  const { todayEarningsInr, refreshStats } = useAppStats();
  const isWoman = user?.gender === 'Woman';
  const bottomInset = useSystemBottomInset();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const nearBottom = useRef(true);
  const [inputHeight, setInputHeight] = useState(24);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [profile, setProfile] = useState<ProfileCard | null>(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [peerMenuOpen, setPeerMenuOpen] = useState(false);
  const [privacy, setPrivacy] = useState<ChatPrivacySettings | null>(null);
  const [viewingImage, setViewingImage] = useState<{ url: string; messageId: number; expiresAt?: string | null } | null>(null);
  const imageExpiryTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const [mutedPeer, setMutedPeer] = useState(false);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder, 200);
  const recording = recorderState.isRecording;
  const [recordingMs, setRecordingMs] = useState(0);
  const [voiceDraft, setVoiceDraft] = useState<{ uri: string; durationMs: number } | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [playingVoiceId, setPlayingVoiceId] = useState<number | null>(null);
  const recordingTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartedAt = useRef(0);
  const soundRef = useRef<AudioPlayer | null>(null);
  const voiceMaxMs = Math.max(3000, (privacy?.voiceMaxSeconds ?? 10) * 1000);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const listRef = useRef<FlatList>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const textRef = useRef('');
  const sendingRef = useRef(false);
  const usageIdRef = useRef<number | null>(null);
  const endedRef = useRef(false);
  const sendRef = useRef<() => void>(() => undefined);
  const skipSendBalancePrompt = useRef(false);

  useEffect(() => {
    if (routeId || !profileIdParam) return;
    let active = true;
    setOpenError('');
    void startChat(profileIdParam, true).then(({ conversationId, conversation }) => {
      if (!active) return;
      initialThread.current = conversation;
      setId(conversationId);
    }).catch((cause: unknown) => {
      if (!active) return;
      if (isApiError(cause) && handleCoinError(cause, navigation, { action: 'chat', profileId: profileIdParam, profileName: name })) {
        setOpenError('Chat needs a wallet top-up before it can open.');
      } else if (isApiError(cause) && (cause.status === 403 || cause.status === 404)) {
        setOpenError('This chat is currently unavailable.');
      } else if (isApiError(cause) && cause.status === 401) {
        setOpenError('Your session expired. Sign in again to open this chat.');
      } else {
        setOpenError(appErrorMessage(cause, 'Could not open the chat.'));
      }
    });
    return () => { active = false; };
  }, [openAttempt, routeId, name, navigation, profileIdParam]);

  // Images/voice are ephemeral. Sweep every second so the recipient loses the
  // bubble as soon as TTL ends (without waiting for the next poll).
  const hasExpiringMessages = messages.some((message) => message.from !== 'me' && !!message.expiresAt) || !!viewingImage?.expiresAt;
  useEffect(() => {
    if (!hasExpiringMessages) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setMessages((prev) => {
        let changed = false;
        const next = prev.flatMap((message) => {
          if (!message.expiresAt) return [message];
          const expiresMs = Date.parse(message.expiresAt);
          if (!Number.isFinite(expiresMs) || expiresMs > now) return [message];
          // Sender placeholders require confirmation from the server.
          if (message.from === 'me') {
            return [message];
          }
          changed = true;
          return [];
        });
        return changed ? next : prev;
      });
      setViewingImage((current) => {
        if (!current?.expiresAt) return current;
        const expiresMs = Date.parse(current.expiresAt);
        if (Number.isFinite(expiresMs) && expiresMs <= now) return null;
        return current;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [hasExpiringMessages]);

  const profileId = profileIdParam || profile?.id;
  const openPeerProfile = useCallback(() => {
    if (!profileId) return;
    setPeerMenuOpen(false);
    navigation.navigate('ProfileDetail', {
      id: profileId,
      name: profile?.name || name,
      preview: profile ?? undefined,
    });
  }, [name, navigation, profile, profileId]);

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvt, () => {
      setKeyboardOpen(true);
      if (nearBottom.current) requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
    });
    const onHide = Keyboard.addListener(hideEvt, () => setKeyboardOpen(false));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  // Open keyboard so the member can type as soon as the thread is ready.
  useEffect(() => {
    if (!id || openError || recording || voiceDraft) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 280);
    return () => clearTimeout(timer);
  }, [id, openError, recording, voiceDraft]);

  const openPaywall = (action: TalkAction) => {
    navigation.navigate('TalkPay', {
      action: action === 'chat-image' ? 'chat' : action,
      profileId: profileId || undefined,
      profileName: profile?.name || name,
      conversationId: id,
    });
  };

  /** Start call/video when wallet balance allows; only open plan/recharge if balance is too low. */
  const startFromChat = useCallback(
    (action: TalkAction) => {
      if (!profileId) {
        setError('Profile unavailable for this chat.');
        return;
      }
      if (user?.gender === 'Man' && !manCanAccess(user, action)) {
        openPaywall(action);
        return;
      }
      if (user?.gender === 'Man' && promptBeforePaidAction(Number(user.coins), navigation, action, {
        profileId, profileName: profile?.name || name, conversationId: id,
      }, () => navigation.push('Call', {
        kind: action === 'call' ? 'audio' : 'video', profileId,
        profileName: profile?.name || name,
      }))) return;
      if (action === 'chat') {
        // Already in chat — messaging is handled by send().
        return;
      }
      navigation.push('Call', {
        kind: action === 'call' ? 'audio' : 'video',
        profileId,
        profileName: profile?.name || name,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileId, profile?.name, name, user, navigation],
  );

  const lastMsgIdRef = useRef(0);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let active = true;
      endedRef.current = false;
      usageIdRef.current = null;
      lastMsgIdRef.current = 0;
      setError('');
      setLoadError('');
      const apply = (res: Awaited<ReturnType<typeof fetchChat>>, soft = false) => {
        const incoming = res.conversation.messages ?? [];
        const peerReadUpTo = Number(res.conversation.peerReadUpTo || 0);
        const after = Number(res.conversation.after || 0);
        const deletedIds = (res.conversation.deletedIds ?? []).map(Number);
        setMessages((prev) => {
          let next = prev;
          if (!soft || !after) {
            const temps = prev.filter((m) => Number(m.id) < 0);
            const server = incoming
              .filter((m) => m.from === 'me' || !m.expiresAt || Date.parse(m.expiresAt) > Date.now())
              .map((m) => ({ ...m, read: !!m.read }));
            next = server.length ? server : prev.filter((m) => Number(m.id) > 0);
            for (const temp of temps) {
              const arrived = next.some(
                (m) => m.from === 'me' && m.text === temp.text && Number(m.id) > 0,
              );
              if (!arrived) next = [...next, temp];
            }
          } else if (incoming.length) {
            const byId = new Map(prev.map((m) => [m.id, m]));
            const merged = [...prev];
            for (const msg of incoming.filter((m) => m.from === 'me' || !m.expiresAt || Date.parse(m.expiresAt) > Date.now())) {
              const existing = byId.get(msg.id);
              if (existing) {
                const idx = merged.findIndex((m) => m.id === msg.id);
                if (idx >= 0) {
                  merged[idx] = { ...merged[idx], ...msg, read: !!msg.read || !!merged[idx].read };
                }
                continue;
              }
              if (msg.from === 'me') {
                const tempIdx = merged.findIndex(
                  (m) => Number(m.id) < 0 && m.text === msg.text && m.from === 'me',
                );
                if (tempIdx >= 0) merged.splice(tempIdx, 1);
              }
              merged.push({ ...msg, read: !!msg.read });
              byId.set(msg.id, msg);
            }
            next = merged;
          }

          if (deletedIds.length) {
            const remove = new Set(deletedIds);
            next = next
              .map((m) => {
                if (!remove.has(Number(m.id))) return m;
                // Keep sender media; mark recipient-deleted instead of dropping the bubble.
                if (m.from === 'me' && (m.type === 'image' || m.type === 'voice')) {
                  return { ...m, deletedFromRecipient: true };
                }
                return null;
              })
              .filter((m): m is ChatMessage => m != null);
          }

          if (peerReadUpTo > 0) {
            next = next.map((m) =>
              m.from === 'me' && Number(m.id) > 0 && Number(m.id) <= peerReadUpTo && !m.read
                ? { ...m, read: true }
                : m,
            );
          }

          const maxId = next.reduce((m, msg) => Math.max(m, Number(msg.id) || 0), 0);
          lastMsgIdRef.current = Math.max(lastMsgIdRef.current, maxId);
          return next;
        });
        if (res.conversation.profile) {
          setProfile(res.conversation.profile);
        }
        if (res.conversation.privacy) {
          setPrivacy(res.conversation.privacy);
        }
        if (res.conversation.usage) {
          usageIdRef.current = res.conversation.usage.id;
        }
      };
      const ready = (res: Awaited<ReturnType<typeof fetchChat>>) => {
        if (!active) return;
        apply(res);
        setLoading(false);
        void refreshStats();
      };
      const seeded = initialThread.current;
      initialThread.current = undefined;
      let polling = !seeded;
      if (seeded) {
        ready({ conversation: seeded });
      } else {
        void fetchChat(id).then(ready).catch((e) => {
            if (!active) return;
            setLoadError(isApiError(e) && e.status === 401
              ? 'Your session expired. Sign in again to load messages.'
              : appErrorMessage(e, 'Could not load messages.'));
            setLoading(false);
          }).finally(() => { polling = false; });
      }

      // Incremental polls — only new messages after last id.
      let lastProfileRefresh = Date.now();
      const poll = setInterval(() => {
        if (polling || sendingRef.current) return;
        polling = true;
        const afterId = lastMsgIdRef.current;
        const refreshProfile = Date.now() - lastProfileRefresh > 30000;
        fetchChat(id, { afterId, lite: !refreshProfile })
          .then((res) => {
            if (!active) return;
            if (refreshProfile) lastProfileRefresh = Date.now();
            apply(res, true);
            setLoadError('');
          })
          .catch(() => undefined)
          .finally(() => { polling = false; });
      }, 3500);

      return () => {
        active = false;
        clearInterval(poll);
        const usageId = usageIdRef.current;
        if (usageId && !endedRef.current) {
          endedRef.current = true;
          void endChatUsage(usageId).catch(() => undefined);
        }
      };
    }, [id, name, navigation, refreshStats]),
  );

  useEffect(() => {
    const muted = Array.isArray(user?.settings?.mutedPeers)
      ? (user?.settings?.mutedPeers as number[]).includes(Number(profileId))
      : false;
    setMutedPeer(muted);
  }, [profileId, user?.settings]);

  useLayoutEffect(() => {
    const titleName = profile?.name || name || 'Chat';
    const firstName = titleName.trim().split(/\s+/)[0] || 'Chat';
    const photo = profile?.photos?.[0];
    const online = !!profile?.online;
    const peerIsWoman = (profile?.gender || '').toLowerCase() === 'woman';
    // Listing cards always allow calling men; only women gate by voice/video prefs.
    const showVoice = !profile?.busy && (peerIsWoman ? !!profile?.voice : true);
    const showVideo = !profile?.busy && (peerIsWoman ? !!profile?.video : true);
    const moneyLabel = Number(todayEarningsInr || 0).toFixed(2);
    navigation.setOptions({
      header: () => (
        <View style={[styles.headerBackground, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
          <View style={styles.headerBar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to chats" onPress={navigation.goBack} style={styles.headerBack}>
              <Ionicons name="chevron-back" size={24} color={colors.heading} />
            </Pressable>
            <Pressable
              style={styles.headerTitle}
              onPress={openPeerProfile}
              disabled={!profileId}
              accessibilityRole="button"
              accessibilityLabel={`View ${firstName}'s profile, ${online ? 'online' : 'offline'}`}
            >
              {photo ? (
                <Image
                  source={{ uri: photo }}
                  style={styles.headerAvatar}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  recyclingKey={`chat-avatar-${profileId || photo}`}
                />
              ) : (
                <View style={[styles.headerAvatar, styles.headerAvatarFallback]}>
                  <Ionicons name="person" size={16} color={colors.muted} />
                </View>
              )}
              <View style={styles.headerTitleCopy}>
                <View style={styles.headerTitleRow}>
                  <Text style={styles.headerTitleText} numberOfLines={1}>
                    {firstName}
                  </Text>
                  {profile?.verified ? (
                    <Ionicons name="checkmark-circle" size={14} color="#3b82f6" />
                  ) : null}
                </View>
                <View style={styles.headerPresence}>
                  <View style={[styles.presenceDot, online && styles.presenceDotOnline]} />
                  <Text style={[styles.presenceText, online && styles.presenceTextOnline]}>
                    {online ? 'Online' : 'Offline'}
                  </Text>
                  {isWoman ? (
                    <View style={styles.headerMoneyPill} accessibilityLabel={`Today's earnings ₹${moneyLabel}`}>
                      <Text style={styles.headerMoney} numberOfLines={1} adjustsFontSizeToFit>₹{moneyLabel}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
            <View style={styles.headerActions}>
              {showVoice ? (
                <Pressable
                  style={({ pressed }) => [styles.headerBtn, styles.headerAudio, pressed && styles.sendBtnPressed]}
                  accessibilityRole="button"
                  onPress={() => startFromChat('call')}
                  accessibilityLabel="Voice call"
                >
                  <Ionicons name="call-outline" size={23} color="#86efac" />
                </Pressable>
              ) : null}
              {showVideo ? (
                <Pressable
                  style={({ pressed }) => [styles.headerBtn, styles.headerVideo, pressed && styles.sendBtnPressed]}
                  accessibilityRole="button"
                  onPress={() => startFromChat('video')}
                  accessibilityLabel="Video call"
                >
                  <Ionicons name="videocam-outline" size={25} color="#d8b4fe" />
                </Pressable>
              ) : null}
              <Pressable
                style={({ pressed }) => [styles.headerMenu, pressed && styles.sendBtnPressed]}
                accessibilityRole="button"
                onPress={() => setPeerMenuOpen(true)}
                accessibilityLabel="Chat menu"
              >
                <Ionicons name="ellipsis-vertical" size={18} color={colors.accentBright} />
              </Pressable>
            </View>
          </View>
        </View>
      ),
    });
  }, [
    navigation,
    insets,
    profileId,
    openPeerProfile,
    startFromChat,
    profile?.name,
    profile?.photos,
    profile?.online,
    profile?.verified,
    profile?.gender,
    profile?.busy,
    profile?.voice,
    profile?.video,
    name,
    isWoman,
    todayEarningsInr,
  ]);

  const send = useCallback(async () => {
    const body = textRef.current.trim();
    if (!id || loading || !body || sendingRef.current) return;
    if (user?.gender === 'Man' && !manCanAccess(user, 'chat')) {
      openPaywall('chat');
      return;
    }
    if (user?.gender === 'Man' && !skipSendBalancePrompt.current && promptBeforePaidAction(Number(user.coins), navigation, 'chat', {
      profileId: profileId ?? undefined, profileName: profile?.name || name, conversationId: id,
    }, () => {
      skipSendBalancePrompt.current = true;
      sendRef.current();
      skipSendBalancePrompt.current = false;
    })) return;
    sendingRef.current = true;
    setSending(true);
    setError('');
    // Optimistic UI — bubble + clear composer immediately.
    const tempId = -Date.now();
    const optimistic: ChatMessage = {
      id: tempId,
      from: 'me',
      type: 'text',
      text: body,
      time: formatIstTime(new Date()),
      read: false,
    };
    textRef.current = '';
    setText('');
    setMessages((prev) => [...prev, optimistic]);
    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
      inputRef.current?.focus();
    }, 30);
    try {
      const res = await sendMessage(id, body);
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        if (withoutTemp.some((m) => m.id === res.message.id)) {
          return withoutTemp.map((m) =>
            m.id === res.message.id ? { ...m, ...res.message, read: !!res.message.read } : m,
          );
        }
        return [...withoutTemp, { ...res.message, read: !!res.message.read }];
      });
      lastMsgIdRef.current = Math.max(lastMsgIdRef.current, Number(res.message.id) || 0);
      if (res.usage) {
        usageIdRef.current = res.usage.id;
      }
      if (res.balance != null && user) {
        setUser({ ...user, coins: res.balance });
      }
      if (user?.gender === 'Man') {
        maybeWarnLowCoins(!!res.lowCoins, navigation, res.balance, {
          profileId: profileId ?? undefined,
          profileName: profile?.name || name,
          conversationId: id,
        });
      }
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      textRef.current = body;
      setText(body);
      if (
        isApiError(e) &&
        handleCoinError(e, navigation, {
          action: 'chat',
          profileId: profileId ?? undefined,
          profileName: profile?.name || name,
          conversationId: id,
        })
      ) {
        return;
      }
      setError(appErrorMessage(e, 'Send failed.'));
    } finally {
      sendingRef.current = false;
      setSending(false);
      inputRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loading, profileId, profile?.name, name, user]);
  sendRef.current = () => void send();

  const imageBusyRef = useRef(false);

  const sendPickedImage = useCallback(
    async (asset: ImagePicker.ImagePickerAsset) => {
      if (!id || loading || imageBusyRef.current) return;
      imageBusyRef.current = true;
      setError('');
      const tempId = -Date.now();
      const optimistic: ChatMessage = {
        id: tempId,
        from: 'me',
        type: 'image',
        text: 'Photo',
        time: formatIstTime(new Date()),
        read: false,
        image: { url: asset.uri },
      };
      // Show the bubble immediately — never block the send button on image upload.
      setMessages((prev) => [...prev, optimistic]);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 30);
      try {
        const res = await sendImageMessage(id, asset.uri, {
          mimeType: asset.mimeType || 'image/jpeg',
          fileName: asset.fileName || `chat-${Date.now()}.jpg`,
        });
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m.id !== tempId);
          const merged = {
            ...res.message,
            read: !!res.message.read,
            image: {
              ...(res.message.image || {}),
              url: res.message.image?.url || asset.uri,
              locked: false,
            },
          };
          if (withoutTemp.some((m) => m.id === res.message.id)) {
            return withoutTemp.map((m) => (m.id === res.message.id ? { ...m, ...merged } : m));
          }
          return [...withoutTemp, merged];
        });
        lastMsgIdRef.current = Math.max(lastMsgIdRef.current, Number(res.message.id) || 0);
        if (res.usage) {
          usageIdRef.current = res.usage.id;
        }
        if (res.balance != null && user) {
          setUser({ ...user, coins: res.balance });
        }
        if (user?.gender === 'Man') {
          maybeWarnLowCoins(!!res.lowCoins, navigation, res.balance, {
            profileId: profileId ?? undefined,
            profileName: profile?.name || name,
            conversationId: id,
          });
        }
      } catch (e) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        if (
          isApiError(e) &&
          handleCoinError(e, navigation, {
            action: 'chat',
            profileId: profileId ?? undefined,
            profileName: profile?.name || name,
            conversationId: id,
          })
        ) {
          return;
        }
        setError(appErrorMessage(e, 'Could not send image.'));
      } finally {
        imageBusyRef.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, loading, profileId, profile?.name, name, user],
  );

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);

  const openGalleryPicker = useCallback(() => {
    void (async () => {
      Keyboard.dismiss();
      inputRef.current?.blur();
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError('Photo library permission is required to send images.');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.55,
        allowsEditing: false,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      await sendPickedImage(picked.assets[0]);
    })();
  }, [sendPickedImage]);

  const openCameraPicker = useCallback(() => {
    void (async () => {
      Keyboard.dismiss();
      inputRef.current?.blur();
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError('Camera permission is required to take photos.');
        return;
      }
      const picked = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.55,
        allowsEditing: false,
        cameraType: ImagePicker.CameraType.front,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      await sendPickedImage(picked.assets[0]);
    })();
  }, [sendPickedImage]);

  const pickAndSendImage = useCallback(() => {
    if (!id || loading || imageBusyRef.current) return;
    if (user?.gender === 'Man' && !manCanAccess(user, 'chat-image')) {
      openPaywall('chat');
      return;
    }
    Keyboard.dismiss();
    inputRef.current?.blur();
    setPhotoSheetOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loading, user]);

  const clearRecordingTimer = () => {
    if (recordingTimer.current) {
      clearInterval(recordingTimer.current);
      recordingTimer.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearRecordingTimer();
      imageExpiryTimers.current.forEach((timer) => clearTimeout(timer));
      imageExpiryTimers.current.clear();
      void audioRecorder.stop().catch(() => undefined);
      try {
        soundRef.current?.release();
      } catch {
        /* ignore */
      }
      soundRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopVoiceRecording = useCallback(async () => {
    clearRecordingTimer();
    if (!recorderState.isRecording && !audioRecorder.isRecording) {
      setRecordingMs(0);
      return null;
    }
    try {
      await audioRecorder.stop();
    } catch {
      /* already stopped */
    }
    const uri = audioRecorder.uri;
    const durationMs = Math.min(
      voiceMaxMs,
      Math.max(
        200,
        Math.round((recorderState.durationMillis || Date.now() - recordingStartedAt.current)),
      ),
    );
    setRecordingMs(0);
    if (!uri) return null;
    return { uri, durationMs };
  }, [audioRecorder, recorderState.durationMillis, recorderState.isRecording, voiceMaxMs]);

  const startVoiceRecording = useCallback(async () => {
    if (!id || loading || voiceBusy || recording || voiceDraft) return;
    if (user?.gender === 'Man' && !manCanAccess(user, 'chat')) {
      openPaywall('chat');
      return;
    }
    try {
      Keyboard.dismiss();
      inputRef.current?.blur();
      const current = await AudioModule.getRecordingPermissionsAsync();
      let granted = current.granted;
      if (!granted && current.canAskAgain) {
        const asked = await AudioModule.requestRecordingPermissionsAsync();
        granted = asked.granted;
      }
      if (!granted) {
        setError('Microphone permission is needed for voice notes and calls.');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      recordingStartedAt.current = Date.now();
      setRecordingMs(0);
      clearRecordingTimer();
      recordingTimer.current = setInterval(() => {
        const elapsed = Date.now() - recordingStartedAt.current;
        setRecordingMs(elapsed);
        if (elapsed >= voiceMaxMs) {
          void stopVoiceRecording().then((draft) => {
            if (draft) setVoiceDraft(draft);
          });
        }
      }, 200);
    } catch (cause) {
      setError(appErrorMessage(cause, 'Could not start recording.'));
      clearRecordingTimer();
      setRecordingMs(0);
    }
  }, [
    audioRecorder,
    id,
    loading,
    openPaywall,
    recording,
    stopVoiceRecording,
    user,
    voiceBusy,
    voiceDraft,
    voiceMaxMs,
  ]);

  const cancelVoiceDraft = useCallback(() => {
    setVoiceDraft(null);
    setRecordingMs(0);
  }, []);

  const sendVoiceDraft = useCallback(async () => {
    if (!id || !voiceDraft || voiceBusy || sendingRef.current) return;
    if (user?.gender === 'Man' && !manCanAccess(user, 'chat')) {
      openPaywall('chat');
      return;
    }
    sendingRef.current = true;
    setVoiceBusy(true);
    setError('');
    const draft = voiceDraft;
    setVoiceDraft(null);
    const tempId = -Date.now();
    const optimistic: ChatMessage = {
      id: tempId,
      from: 'me',
      type: 'voice',
      text: 'Voice message',
      time: formatIstTime(new Date()),
      read: false,
      voice: { url: draft.uri, durationMs: draft.durationMs, playbacks: 0 },
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const res = await sendVoiceMessage(id, draft.uri, {
        durationMs: draft.durationMs,
        mimeType: Platform.OS === 'web' ? 'audio/webm' : 'audio/m4a',
      });
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        if (withoutTemp.some((m) => m.id === res.message.id)) {
          return withoutTemp.map((m) => (m.id === res.message.id ? { ...m, ...res.message } : m));
        }
        return [...withoutTemp, { ...res.message, read: !!res.message.read }];
      });
      if (typeof res.balance === 'number') {
        maybeWarnLowCoins(!!res.lowCoins, navigation, res.balance, {
          profileId: profileId ?? undefined,
          profileName: profile?.name || name,
          conversationId: id,
        });
      }
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      if (
        isApiError(e) &&
        handleCoinError(e, navigation, {
          action: 'chat',
          profileId: profileId ?? undefined,
          profileName: profile?.name || name,
          conversationId: id,
        })
      ) {
        return;
      }
      setError(appErrorMessage(e, 'Could not send voice note.'));
    } finally {
      sendingRef.current = false;
      setVoiceBusy(false);
    }
  }, [id, name, navigation, openPaywall, profile?.name, profileId, user, voiceBusy, voiceDraft]);

  const playVoiceMessage = useCallback(
    async (item: ChatMessage) => {
      if (!item.voice?.url || !id) return;
      try {
        if (soundRef.current) {
          try {
            soundRef.current.release();
          } catch {
            /* ignore */
          }
          soundRef.current = null;
        }
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
        const player = createAudioPlayer({ uri: item.voice.url });
        soundRef.current = player;
        setPlayingVoiceId(Number(item.id));
        const sub = player.addListener('playbackStatusUpdate', (status) => {
          if (!status.didJustFinish) return;
          setPlayingVoiceId(null);
          sub.remove();
          try {
            player.release();
          } catch {
            /* ignore */
          }
          if (soundRef.current === player) soundRef.current = null;
          if (item.from === 'them' && Number(item.id) > 0) {
            void markVoicePlayed(id, Number(item.id))
              .then((res) => {
                if (res.deleted) {
                  setMessages((prev) => prev.filter((m) => m.id !== item.id));
                } else if (res.message) {
                  setMessages((prev) =>
                    prev.map((m) => (m.id === item.id ? { ...m, ...res.message } : m)),
                  );
                }
              })
              .catch(() => undefined);
          }
        });
        player.play();
      } catch (cause) {
        setPlayingVoiceId(null);
        setError(appErrorMessage(cause, 'Could not play voice note.'));
      }
    },
    [id],
  );

  const readyToSend = !!id && !loading && !sending && !voiceBusy && !recording;
  const canSend = readyToSend && text.trim().length > 0;
  const composerPad = keyboardOpen ? 10 : Math.max(bottomInset, 10);

  return (
    <KeyboardAvoidingLayout style={[shared.screen, styles.threadScreen]} keyboardVerticalOffset={headerHeight}>
      {error || loadError ? (
        <Text accessibilityLiveRegion="polite" style={[shared.fieldError, styles.err]}>{error || loadError}</Text>
      ) : null}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => String(item.id)}
        style={styles.listFlex}
        contentContainerStyle={[styles.list, { paddingBottom: 12 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        onLayout={() => {
          if (keyboardOpen && nearBottom.current) requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
        }}
        ListEmptyComponent={openError ? (
          <View style={styles.threadState}>
            <Text accessibilityLiveRegion="polite" style={shared.fieldError}>{openError}</Text>
            <Button title="Retry opening chat" variant="ghost" onPress={() => {
              setOpenError('');
              setOpenAttempt(value => value + 1);
            }} />
          </View>
        ) : loading ? (
          <View style={styles.threadState} accessibilityLabel="Loading messages">
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : undefined}
        ListHeaderComponent={
          messages.length ? (
            <View style={styles.datePillWrap}>
              <View style={styles.datePill}>
                <Text style={styles.datePillText}>Today</Text>
              </View>
            </View>
          ) : undefined
        }
        ListFooterComponent={<View style={styles.listEnd} />}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          nearBottom.current = contentSize.height - layoutMeasurement.height - contentOffset.y < 72;
        }}
        onContentSizeChange={() => {
          if (nearBottom.current) listRef.current?.scrollToEnd({ animated: false });
        }}
        renderItem={({ item }) => {
          const mine = item.from === 'me';
          const peerPhoto = profile?.photos?.[0];
          const imageTtl = Math.max(1, privacy?.imageViewTtlSeconds ?? 30);

          if (item.type === 'call') {
            const kindLabel = item.call?.kind === 'video' ? 'Video call' : 'Voice call';
            const dur = item.call?.durationSeconds ?? 0;
            const statusBit =
              item.call?.status === 'missed'
                ? ' · Missed'
                : ['rejected', 'declined'].includes(item.call?.status ?? '')
                  ? ' · Rejected'
                  : dur <= 0
                    ? ' · No answer'
                    : ` · ${formatDuration(dur)}`;
            return (
              <View style={[styles.rowWrap, mine ? styles.rowWrapMine : styles.rowWrapTheirs]}>
                <Pressable
                  style={[styles.callEvent, mine ? styles.callEventMine : styles.callEventTheirs]}
                  onPress={() => startFromChat(item.call?.kind === 'video' ? 'video' : 'call')}
                  accessibilityRole="button"
                  accessibilityLabel={`Call again: ${kindLabel}`}
                >
                  <View style={[styles.callIcon, mine && styles.callIconMine]}>
                    <Ionicons
                      name={item.call?.kind === 'video' ? 'videocam' : 'call'}
                      size={16}
                      color={mine ? '#fff' : colors.accentBright}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.callTitle, mine && styles.mineText]}>
                      {kindLabel}
                      {statusBit}
                    </Text>
                    <View style={styles.callMetaRow}>
                      <Text style={[styles.callMeta, mine && styles.mineTime]}>
                        {item.from === 'me' ? 'Outgoing' : 'Incoming'} · {item.time}
                      </Text>
                      {mine ? <MsgTicks read={!!item.read} pending={Number(item.id) < 0} /> : null}
                    </View>
                  </View>
                </Pressable>
              </View>
            );
          }

          const imageLocked = item.type === 'image' && (item.image?.locked || !item.image?.url);
          const voiceSecs = Math.max(1, Math.round((item.voice?.durationMs || 1000) / 1000));
          const confirmDeleteOwnText = () => {
            if (!mine || item.type === 'image' || item.type === 'voice' || Number(item.id) < 1 || !id) {
              return;
            }
            Alert.alert('Delete for everyone?', 'This removes the message from both chats.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  void deleteMessageForEveryone(id, Number(item.id))
                    .then(() => {
                      setMessages((prev) => prev.filter((m) => m.id !== item.id));
                    })
                    .catch((cause) => setError(appErrorMessage(cause, 'Could not delete message.')));
                },
              },
            ]);
          };

          const removedForRecipient =
            mine && !!item.deletedFromRecipient && (item.type === 'image' || item.type === 'voice');

          if (removedForRecipient) {
            return (
              <View style={[styles.rowWrap, styles.rowWrapMine]}>
                <View style={styles.removedCard}>
                  <View style={styles.removedIconWrap}>
                    <Ionicons name={item.type === "voice" ? "mic-outline" : "image-outline"} size={18} color="#dcfce7" />
                    <Ionicons name="shield-checkmark" size={12} color="#4ade80" style={styles.removedCheck} />
                  </View>
                  <View style={styles.removedCopy}>
                    <Text style={styles.removedTitle}>Safely Removed</Text>
                    <Text style={styles.removedSubtitle}>From recipient's chat</Text>
                  </View>
                  <View style={styles.removedMetaRow}>
                    <Text style={styles.removedTime}>{item.time}</Text>
                    <MsgTicks read={!!item.read} pending={Number(item.id) < 0} />
                  </View>
                </View>
              </View>
            );
          }

          return (
            <View style={[styles.rowWrap, mine ? styles.rowWrapMine : styles.rowWrapTheirs]}>
              {!mine ? (
                peerPhoto ? (
                  <Image
                    source={{ uri: peerPhoto }}
                    style={styles.bubbleAvatar}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View style={[styles.bubbleAvatar, styles.headerAvatarFallback]}>
                    <Ionicons name="person" size={12} color={colors.muted} />
                  </View>
                )
              ) : null}
              <View style={styles.bubbleColumn}>
                <Pressable
                  style={[styles.bubble, mine ? styles.mine : styles.theirs]}
                  onLongPress={confirmDeleteOwnText}
                  delayLongPress={350}
                >
                  {item.type === 'image' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={imageLocked ? 'Tap to view photo' : 'View photo'}
                      onPress={() => {
                        if (!id || Number(item.id) < 1) return;
                        void (async () => {
                          try {
                            const res = await viewChatImage(id, Number(item.id));
                            if (res.url) {
                              const expiresAt = res.expiresAt || res.message?.expiresAt || null;
                              setViewingImage({
                                url: res.url,
                                messageId: Number(item.id),
                                expiresAt,
                              });
                              setMessages((prev) =>
                                prev.map((m) => (m.id === item.id
                                  ? { ...m, ...res.message, expiresAt: expiresAt || res.message?.expiresAt || m.expiresAt }
                                  : m)),
                              );
                              // Hard fallback: hide viewer + bubble when TTL elapses even if parse drifts.
                              const ttlMs = Math.max(
                                5,
                                privacy?.imageViewTtlSeconds ?? 30,
                              ) * 1000;
                              const delay = expiresAt && Number.isFinite(Date.parse(expiresAt))
                                ? Math.max(0, Date.parse(expiresAt) - Date.now())
                                : ttlMs;
                              const messageId = Number(item.id);
                              const prior = imageExpiryTimers.current.get(messageId);
                              if (prior) clearTimeout(prior);
                              const hideTimer = setTimeout(() => {
                                imageExpiryTimers.current.delete(messageId);
                                setViewingImage((current) => (
                                  current && Number(current.messageId) === messageId ? null : current
                                ));
                                setMessages((prev) => prev.flatMap((m) => {
                                  if (Number(m.id) !== messageId) return [m];
                                  if (m.from === 'me') {
                                    return [{
                                      ...m,
                                      expiresAt: null,
                                      deletedFromRecipient: true,
                                      image: { ...(m.image || {}), url: null, locked: true },
                                    }];
                                  }
                                  return [];
                                }));
                              }, delay + 50);
                              imageExpiryTimers.current.set(messageId, hideTimer);
                            }
                          } catch (cause) {
                            setError(appErrorMessage(cause, 'Could not open photo.'));
                          }
                        })();
                      }}
                      style={styles.tapToView}
                    >
                      {imageLocked || !item.image?.url ? (
                        <>
                          <View style={styles.ttlBadge}>
                            <Ionicons name="time-outline" size={11} color="#fff" />
                            <Text style={styles.ttlBadgeText}>{imageTtl}s</Text>
                          </View>
                          <Ionicons name="image-outline" size={26} color={colors.accentBright} />
                          <Text style={styles.tapToViewText}>Tap to View</Text>
                        </>
                      ) : (
                        <View style={styles.bubbleImageWrap}>
                          <Image source={{ uri: item.image.url }} style={styles.bubbleImage} />
                          <Text style={styles.bubbleWatermark} pointerEvents="none">
                            #{user?.id ?? '—'}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  ) : null}
                  {item.type === 'voice' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        playingVoiceId === Number(item.id) ? 'Playing voice note' : 'Play voice note'
                      }
                      onPress={() => void playVoiceMessage(item)}
                      style={styles.voiceRow}
                    >
                      <View style={[styles.voicePlay, mine && styles.voicePlayMine]}>
                        <Ionicons
                          name={playingVoiceId === Number(item.id) ? 'pause' : 'play'}
                          size={16}
                          color="#fff"
                        />
                      </View>
                      <View style={styles.waveform}>
                        {[5, 11, 7, 14, 9, 16, 8, 13, 6, 12, 9, 15, 7, 11, 5].map((h, i) => (
                          <View
                            key={`${item.id}-w-${i}`}
                            style={[
                              styles.waveBar,
                              { height: h },
                              mine ? styles.waveBarMine : null,
                              playingVoiceId === Number(item.id) ? styles.waveBarActive : null,
                            ]}
                          />
                        ))}
                      </View>
                      <View style={styles.voiceMeta}>
                        <Text style={[styles.voiceDuration, mine && styles.mineText]}>0:{String(voiceSecs).padStart(2, '0')}</Text>
                        <Text style={[styles.time, mine && styles.mineTime]}>{item.time}</Text>
                      </View>
                    </Pressable>
                  ) : null}
                  {item.type === 'image' && item.text && item.text !== 'Photo' ? (
                    <Text style={[styles.bubbleText, mine && styles.mineText]}>{item.text}</Text>
                  ) : null}
                  {item.type !== 'image' && item.type !== 'voice' ? (
                    <Text style={[styles.bubbleText, mine && styles.mineText]}>{item.text}</Text>
                  ) : null}
                  {item.type !== 'voice' ? (
                    <View style={[styles.metaRow, !mine && styles.metaRowTheirs]}>
                      <Text style={[styles.time, mine && styles.mineTime]}>{item.time}</Text>
                      {mine ? <MsgTicks read={!!item.read} pending={Number(item.id) < 0} /> : null}
                    </View>
                  ) : null}
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      <AddPhotoSheet
        visible={photoSheetOpen}
        onClose={() => setPhotoSheetOpen(false)}
        onCamera={openCameraPicker}
        onGallery={openGalleryPicker}
      />

      {reportTarget ? <ReportMemberDialog target={reportTarget} onClose={() => setReportTarget(null)} /> : null}
      <ChatPeerMenu
        visible={peerMenuOpen}
        name={profile?.name || name || 'Member'}
        muted={mutedPeer}
        onClose={() => setPeerMenuOpen(false)}
        onViewProfile={openPeerProfile}
        onToggleMute={() => {
          setPeerMenuOpen(false);
          if (!profileId) return;
          const current = Array.isArray(user?.settings?.mutedPeers)
            ? ([...(user?.settings?.mutedPeers as number[])] as number[])
            : [];
          const next = mutedPeer
            ? current.filter((peer) => peer !== Number(profileId))
            : [...current, Number(profileId)];
          setMutedPeer(!mutedPeer);
          void updateProfileSettings({ settings: { mutedPeers: next } }).catch(reportAppFailure);
        }}
        onReport={() => {
          setPeerMenuOpen(false);
          if (profileId) {
            setReportTarget({ id: profileId, name: profile?.name || name });
          }
        }}
        onDeleteChat={() => {
          setPeerMenuOpen(false);
          if (!id) return;
          Alert.alert(
            'Delete chat?',
            'This removes the chat from your inbox only. You can still message them again later.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  void deleteChat(id)
                    .then(() => {
                      navigation.goBack();
                    })
                    .catch((cause) => setError(appErrorMessage(cause, 'Could not delete chat.')));
                },
              },
            ],
          );
        }}
        onBlock={() => {
          setPeerMenuOpen(false);
          if (!profileId) return;
          Alert.alert('Block user?', 'They will no longer be able to message or call you.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Block',
              style: 'destructive',
              onPress: () => {
                void blockMember(profileId)
                  .then(() => {
                    navigation.goBack();
                  })
                  .catch(reportAppFailure);
              },
            },
          ]);
        }}
      />
      <Modal visible={!!viewingImage} transparent animationType="fade" onRequestClose={() => setViewingImage(null)}>
        <Pressable style={styles.imageViewer} onPress={() => setViewingImage(null)}>
          {viewingImage?.url ? (
            <View style={styles.imageViewerFrame}>
              <Image source={{ uri: viewingImage.url }} style={styles.imageViewerImg} resizeMode="contain" />
              <Text style={styles.imageWatermark} pointerEvents="none">
                #{user?.id ?? '—'}
              </Text>
            </View>
          ) : null}
          <Text style={styles.imageViewerHint}>Tap to close</Text>
        </Pressable>
      </Modal>

      <View style={[styles.composer, { paddingBottom: composerPad }]}>
        {recording || voiceDraft ? (
          <View style={styles.voiceComposer}>
            <Text style={styles.voiceComposerText}>
              {recording
                ? `Recording ${Math.min(voiceMaxMs, recordingMs) / 1000 >= 1 ? (Math.min(voiceMaxMs, recordingMs) / 1000).toFixed(1) : '0.0'}s / ${(voiceMaxMs / 1000).toFixed(0)}s`
                : `Preview · ${((voiceDraft?.durationMs || 0) / 1000).toFixed(1)}s`}
            </Text>
            {recording ? (
              <Pressable
                accessibilityLabel="Stop recording"
                onPress={() => {
                  void stopVoiceRecording().then((draft) => {
                    if (draft) setVoiceDraft(draft);
                  });
                }}
                style={styles.voiceAction}
              >
                <Ionicons name="stop-circle" size={28} color={colors.danger} />
              </Pressable>
            ) : (
              <>
                <Pressable accessibilityLabel="Cancel voice note" onPress={cancelVoiceDraft} style={styles.voiceAction}>
                  <Ionicons name="trash-outline" size={22} color={colors.muted} />
                </Pressable>
                <Pressable
                  accessibilityLabel="Send voice note"
                  disabled={voiceBusy}
                  onPress={() => void sendVoiceDraft()}
                  style={[styles.sendBtn, styles.sendBtnReady]}
                >
                  {voiceBusy ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Ionicons name="send" size={18} color="#fff" />
                  )}
                </Pressable>
              </>
            )}
          </View>
        ) : (
          <>
            <View style={styles.inputShell}>
              <TextInput
                ref={inputRef}
                style={[styles.input, { height: text ? inputHeight : 24 }]}
                onContentSizeChange={({ nativeEvent }) => {
                  setInputHeight(Math.max(24, Math.min(96, Math.ceil(nativeEvent.contentSize.height))));
                }}
                value={text}
                onChangeText={(value) => {
                  textRef.current = value;
                  setText(value);
                }}
                placeholder="Type a message..."
                placeholderTextColor={colors.softText}
                multiline
                maxLength={2000}
                submitBehavior="newline"
              />
              <Pressable
                accessibilityLabel="Send image"
                disabled={!readyToSend}
                onPress={() => void pickAndSendImage()}
                style={({ pressed }) => [
                  styles.inputAction,
                  pressed && readyToSend && styles.sendBtnPressed,
                  !readyToSend && { opacity: 0.45 },
                ]}
              >
                <Ionicons name="camera-outline" size={20} color={colors.accentBright} />
              </Pressable>
              <Pressable
                accessibilityLabel="Record voice note"
                disabled={!readyToSend}
                onPress={() => void startVoiceRecording()}
                style={({ pressed }) => [
                  styles.inputMic,
                  pressed && readyToSend && styles.sendBtnPressed,
                  !readyToSend && { opacity: 0.45 },
                ]}
              >
                <Ionicons name="mic" size={16} color="#fff" />
              </Pressable>
            </View>
            <Pressable
              accessibilityLabel="Send message"
              disabled={!canSend}
              onPress={() => void send()}
              style={({ pressed }) => [
                styles.sendBtn,
                canSend ? styles.sendBtnReady : styles.sendBtnIdle,
                pressed && canSend && styles.sendBtnPressed,
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Ionicons name="send" size={18} color="#fff" />
              )}
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingLayout>
  );
}

const styles = StyleSheet.create({
  threadScreen: { backgroundColor: '#16080f' },
  listFlex: { flex: 1, minHeight: 0, backgroundColor: 'transparent', zIndex: 1 },
  threadState: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  presenceDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.muted },
  presenceDotOnline: { backgroundColor: '#22c55e' },
  presenceText: { color: colors.softText, fontSize: 11, fontWeight: '600' },
  presenceTextOnline: { color: '#4ade80' },
  headerBackground: { backgroundColor: '#170a12', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#44303f' },
  headerBar: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  headerBack: { width: 36, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerMoneyPill: { paddingHorizontal: 4, borderRadius: 8, backgroundColor: '#193a2a', flexShrink: 1, minWidth: 0 },
  headerMoney: { color: '#bbf7d0', fontSize: 11, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  headerBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  headerAudio: { backgroundColor: '#193a2a' },
  headerVideo: { backgroundColor: '#35204a' },
  headerMenu: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0, marginRight: 4 },
  headerTitleCopy: { flex: 1, minWidth: 0, gap: 1, alignItems: 'flex-start' },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  headerTitleText: { color: colors.heading, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  headerPresence: { flexDirection: 'row', alignItems: 'center', gap: 3, flexWrap: 'wrap' },
  headerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.elev },
  headerAvatarFallback: { alignItems: 'center', justifyContent: 'center' },
  datePillWrap: { alignItems: 'center', marginBottom: 14 },
  datePill: {
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(90, 30, 55, 0.88)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 141, 163, 0.28)',
  },
  datePillText: { color: colors.heading, fontSize: 12, fontWeight: '700' },
  rowWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 12,
    gap: 8,
    maxWidth: '100%',
  },
  rowWrapMine: { alignSelf: 'flex-end', justifyContent: 'flex-end' },
  rowWrapTheirs: { alignSelf: 'flex-start', justifyContent: 'flex-start' },
  bubbleColumn: { maxWidth: '78%', gap: 6 },
  bubbleAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.elev,
    marginBottom: 2,
  },
  removedCard: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#34754d',
    backgroundColor: '#15271e',
  },
  removedIconWrap: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  removedCheck: { position: 'absolute', right: 0, bottom: 0 },
  removedCopy: { flexShrink: 1 },
  removedTitle: { color: '#dcfce7', fontSize: 12, fontWeight: '700' },
  removedSubtitle: { color: '#a8c4b2', fontSize: 11 },
  removedMetaRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 3 },
  removedTime: { color: '#a8c4b2', fontSize: 10 },
  tapToView: {
    width: 176,
    minHeight: 128,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(28, 14, 24, 0.92)',
    marginBottom: 4,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  ttlBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  ttlBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  tapToViewText: { color: colors.heading, fontWeight: '700', fontSize: 13 },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 210,
    marginBottom: 2,
  },
  voicePlay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ff4b91',
  },
  voicePlayMine: { backgroundColor: 'rgba(255,255,255,0.28)' },
  waveform: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 24,
  },
  waveBar: {
    width: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.88)',
  },
  waveBarMine: { backgroundColor: 'rgba(255,255,255,0.85)' },
  waveBarActive: { backgroundColor: '#ff8da3' },
  voiceMeta: { alignItems: 'flex-end', gap: 1, minWidth: 46 },
  voiceDuration: { color: colors.heading, fontSize: 11, fontWeight: '700' },
  voiceComposer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
  },
  voiceComposerText: { flex: 1, color: colors.heading, fontWeight: '700', fontSize: 13 },
  voiceAction: { paddingHorizontal: 6, paddingVertical: 6 },
  imageViewer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  imageViewerImg: { width: '100%', height: '80%' },
  imageViewerFrame: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  imageWatermark: {
    position: 'absolute',
    bottom: 18,
    right: 18,
    color: 'rgba(255,255,255,0.38)',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  imageViewerHint: { color: '#fff', marginTop: spacing.md, opacity: 0.7 },
  err: { paddingHorizontal: spacing.lg, zIndex: 2 },
  list: { paddingHorizontal: spacing.md, paddingTop: spacing.md, flexGrow: 1 },
  listEnd: { height: 16 },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  mine: {
    backgroundColor: '#ff3d7a',
    borderBottomRightRadius: 5,
  },
  theirs: {
    backgroundColor: 'rgba(36, 22, 34, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderBottomLeftRadius: 5,
  },
  bubbleText: { color: colors.text, fontSize: 15, lineHeight: 20 },
  mineText: { color: colors.white },
  bubbleImageWrap: {
    width: 176,
    height: 220,
    borderRadius: 14,
    marginBottom: 6,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  bubbleImage: {
    width: '100%',
    height: '100%',
  },
  bubbleWatermark: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    color: 'rgba(255,255,255,0.35)',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  inputAction: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputMic: {
    width: 42,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ff4b91',
  },
  metaRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
  },
  metaRowTheirs: { justifyContent: 'flex-start' },
  time: {
    fontSize: 10,
    color: colors.softText,
  },
  mineTime: { color: 'rgba(255,255,255,0.78)' },
  callEvent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 214,
    maxWidth: 280,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
  },
  callEventMine: {
    backgroundColor: '#ff3d7a',
    borderBottomRightRadius: 5,
  },
  callEventTheirs: {
    backgroundColor: 'rgba(36, 22, 34, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderBottomLeftRadius: 5,
  },
  callIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,107,134,0.16)',
  },
  callIconMine: { backgroundColor: 'rgba(255,255,255,0.2)' },
  callTitle: { color: colors.heading, fontWeight: '700', fontSize: 13 },
  callMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  callMeta: { color: colors.softText, fontSize: 11 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(18, 8, 14, 0.96)',
    zIndex: 2,
  },
  inputShell: {
    flex: 1,
    minHeight: 48,
    maxHeight: 110,
    borderRadius: 22,
    backgroundColor: 'rgba(40, 24, 36, 0.98)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: Platform.OS === 'web' ? 6 : 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  input: {
    flex: 1,
    color: colors.heading,
    fontSize: 16,
    lineHeight: 22,
    maxHeight: 96,
    padding: 0,
    margin: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 0,
    backgroundColor: '#ff4b91',
  },
  sendBtnIdle: {
    backgroundColor: '#ff4b91',
    opacity: 0.55,
  },
  sendBtnReady: {
    backgroundColor: '#ff4b91',
    borderWidth: 0,
    opacity: 1,
    shadowColor: '#ff4b91',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  sendBtnPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.96 }],
  },
});
