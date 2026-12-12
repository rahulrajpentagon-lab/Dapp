import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { StackActions } from '@react-navigation/native';
import { endCall, endCallReliable, fetchIncomingCalls, type CallSession } from '../api/calls';
import { useAppStats } from '../context/AppStatsContext';
import type { AppStackParamList } from '../navigation/types';
import { IncomingCallPopup } from './IncomingCallPopup';

type NavRef = NavigationContainerRefWithCurrent<AppStackParamList>;

type Props = {
  /** Ref attached to NavigationContainer — host must stay outside navigators. */
  navigationRef: NavRef;
};

function isOnCallRoute(ref: NavRef | null | undefined): boolean {
  try {
    if (!ref || typeof ref.isReady !== 'function' || !ref.isReady()) return false;
    return ref.getCurrentRoute()?.name === 'Call';
  } catch {
    return false;
  }
}

/** Full-screen answer/decline UI — fast /calls/incoming poll so cancel/answer reflects quickly. */
export function IncomingCallHost({ navigationRef }: Props) {
  const { incomingCall: pulseCall, dismissIncomingCall } = useAppStats();
  const actionBusyRef = useRef(false);
  const pollBusyRef = useRef(false);
  const dismissedRef = useRef<Set<number>>(new Set());
  const [onCallScreen, setOnCallScreen] = useState(false);
  const [polledCall, setPolledCall] = useState<CallSession | null>(null);

  useEffect(() => {
    const syncRoute = () => setOnCallScreen(isOnCallRoute(navigationRef));
    syncRoute();
    if (!navigationRef || typeof navigationRef.addListener !== 'function') {
      return;
    }
    return navigationRef.addListener('state', syncRoute);
  }, [navigationRef]);

  const refreshIncoming = useCallback(async () => {
    if (onCallScreen) {
      setPolledCall((prev) => (prev ? null : prev));
      return;
    }
    if (pollBusyRef.current) return;
    pollBusyRef.current = true;
    try {
      const res = await fetchIncomingCalls();
      if (isOnCallRoute(navigationRef)) return;
      const next = (res.calls ?? []).find((c) => c?.id && !dismissedRef.current.has(c.id)) ?? null;
      setPolledCall((prev) => {
        const nextId = next?.id ?? null;
        const prevId = prev?.id ?? null;
        if (nextId === prevId) return prev;
        return next;
      });
    } catch {
      /* ignore */
    } finally {
      pollBusyRef.current = false;
    }
  }, [navigationRef, onCallScreen]);

  useEffect(() => {
    if (onCallScreen) {
      setPolledCall((prev) => (prev ? null : prev));
      return;
    }
    let alive = true;
    const tick = () => {
      if (!alive || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      void refreshIncoming();
    };
    // Pulse already carries incoming calls; poll faster only while a ring is active.
    const intervalMs = pulseCall ? 2000 : 6000;
    tick();
    const poll = setInterval(tick, intervalMs);
    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') tick();
    };
    const sub = AppState.addEventListener('change', onAppState);
    return () => {
      alive = false;
      clearInterval(poll);
      sub.remove();
    };
  }, [onCallScreen, pulseCall, refreshIncoming]);

  // Prefer the fast poll; fall back to pulse if poll is empty but pulse has a ring.
  const incoming =
    polledCall ??
    (pulseCall && !dismissedRef.current.has(pulseCall.id) ? pulseCall : null);
  const call = onCallScreen ? null : incoming;

  const answer = () => {
    if (!call || actionBusyRef.current) return;
    actionBusyRef.current = true;
    dismissedRef.current.add(call.id);
    dismissIncomingCall(call.id);
    setPolledCall(null);
    try {
      if (!navigationRef?.isReady?.()) return;
      navigationRef.dispatch(StackActions.push('Call', {
        kind: call.kind === 'video' ? 'video' : 'audio',
        profileId: call.profile?.id ?? 0,
        profileName: call.profile?.name,
        callId: call.id,
      }));
    } catch {
      /* ignore */
    } finally {
      setTimeout(() => {
        actionBusyRef.current = false;
      }, 800);
    }
  };

  const decline = () => {
    if (!call || actionBusyRef.current) return;
    actionBusyRef.current = true;
    const session = call;
    dismissedRef.current.add(session.id);
    dismissIncomingCall(session.id);
    setPolledCall(null);
    void endCallReliable(session.id, { status: 'missed', durationSeconds: 0 })
      .catch(() => endCall(session.id, { status: 'missed', durationSeconds: 0 }).catch(() => undefined))
      .finally(() => {
        actionBusyRef.current = false;
      });
  };

  if (!call) return null;
  return <IncomingCallPopup call={call} onAnswer={answer} onDecline={decline} />;
}
