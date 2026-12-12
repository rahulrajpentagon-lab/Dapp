import React, { useEffect, useRef } from 'react';
import { StackActions } from '@react-navigation/native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import type { AppStackParamList } from '../navigation/types';
import {
  addNotificationResponseListener,
  getLastNotificationResponseData,
  parsePushData,
} from '../notifications/push';

type NavRef = NavigationContainerRefWithCurrent<AppStackParamList>;

type Props = {
  navigationRef: NavRef;
};

function navigateFromPush(ref: NavRef, data: Record<string, unknown> | undefined) {
  const target = parsePushData(data);
  if (!target) return;
  if (!ref.isReady()) return;
  if (target.type === 'call') {
    ref.dispatch(StackActions.push('Call', {
      profileId: target.profileId,
      kind: target.kind,
      callId: target.sessionId,
    }));
    return;
  }
  if (target.type === 'support') ref.navigate('SupportChat', { id: target.id });
  else if (target.type === 'wallet') ref.navigate('TalkPay', { action: 'chat' });
  else ref.navigate('ChatThread', { id: target.conversationId });
}

/** Opens Call / Chat when the user taps a closed-app push. */
export function PushNotificationBridge({ navigationRef }: Props) {
  const pendingRef = useRef<Record<string, unknown> | null>(null);

  useEffect(() => {
    const remove = addNotificationResponseListener((data) => {
      if (navigationRef.isReady()) {
        navigateFromPush(navigationRef, data);
      } else {
        pendingRef.current = data ?? null;
      }
    });

    void getLastNotificationResponseData().then((data) => {
      if (!data) return;
      if (navigationRef.isReady()) {
        navigateFromPush(navigationRef, data);
      } else {
        pendingRef.current = data;
      }
    });

    return () => {
      remove?.();
    };
  }, [navigationRef]);

  useEffect(() => {
    if (!navigationRef.isReady() || !pendingRef.current) return;
    const data = pendingRef.current;
    pendingRef.current = null;
    navigateFromPush(navigationRef, data);
  });

  return null;
}
