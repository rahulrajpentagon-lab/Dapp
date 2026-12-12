import React, { memo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ProfileCard as ProfileCardType } from '../types';
import { profileImageSource } from '../utils/profilePhotos';
import { colors, radius } from '../theme/styles';

type Props = {
  profile: ProfileCardType;
  liked?: boolean;
  onPress?: () => void;
  onLike?: () => void;
  onDislike?: () => void;
  onReport?: () => void;
  onChat?: () => void;
  onCall?: () => void;
  onVideo?: () => void;
  style?: ViewStyle;
};

/** Discover listing card — photo-forward, clear actions, easy taps. */
function ProfileCardComponent({
  profile,
  liked: likedProp,
  onPress,
  onLike,
  onDislike,
  onReport,
  onChat,
  onCall,
  onVideo,
  style,
}: Props) {
  const [liked, setLiked] = useState(!!likedProp);
  const photo = profile.photos?.[0];
  const distance = String(profile.distance || '').replace(/^(\d+)\s*km$/i, '$1 km away');
  const ratingAvg = profile.ratingAvg;
  const ratingCount = profile.ratingCount ?? 0;
  const filledStars =
    ratingCount > 0 && ratingAvg != null
      ? Math.min(5, Math.max(0, Math.round(ratingAvg)))
      : 0;
  const isWoman = (profile.gender || '').toLowerCase() === 'woman';
  const canChat = isWoman ? !!profile.chat : true;
  const canCall = !profile.busy && (isWoman ? !!profile.voice : true);
  const canVideo = !profile.busy && (isWoman ? !!profile.video : true);
  const highlights = [
    profile.availableToCall && 'Available to call',
    profile.sameLanguage && profile.compatibility >= 75 && 'Best match',
    profile.newMember && 'New member',
    profile.sameLanguage && 'Same language',
    profile.recentlyActive && 'Recently active',
  ].filter(Boolean).slice(0, 2);

  const toggleLike = () => {
    setLiked((v) => !v);
    onLike?.();
  };

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, style, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${profile.name}'s profile`}
    >
      <View style={styles.photoCol}>
        <View style={styles.thumb}>
          <Image
            source={profileImageSource(photo, profile.gender)}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={`discover-${profile.id}`}
            transition={0}
          />
          {/* Public cards are already server face-blurred — skip a second blur decode. */}
          <LinearGradient
            colors={['transparent', 'rgba(20,9,16,0.55)']}
            style={styles.photoFade}
            pointerEvents="none"
          />
          {profile.online ? (
            <View style={styles.online}>
              <View style={styles.onlineDot} />
              <Text style={styles.onlineText}>{profile.busy ? 'Busy' : 'Online now'}</Text>
            </View>
          ) : profile.matched ? (
            <View style={styles.matchedFlag}>
              <Ionicons name="heart" size={11} color="#ffe4ee" />
              <Text style={styles.matchedFlagText}>Matched</Text>
            </View>
          ) : null}
          <Pressable
            style={[styles.likeBtn, liked && styles.likeBtnActive]}
            onPress={(e) => {
              e.stopPropagation?.();
              toggleLike();
            }}
            hitSlop={10}
            accessibilityLabel={liked ? 'Unlike' : 'Like'}
          >
            <Ionicons
              name={liked ? 'heart' : 'heart-outline'}
              size={16}
              color={liked ? '#ffe4ee' : '#fff'}
            />
          </Pressable>
          <Pressable
            style={styles.dislikeBtn}
            onPress={(e) => {
              e.stopPropagation?.();
              onDislike?.();
            }}
            hitSlop={10}
            accessibilityLabel="Dislike"
          >
            <Ionicons name="thumbs-down-outline" size={14} color="rgba(255,255,255,0.88)" />
          </Pressable>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.main}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>
              {profile.name}
              {profile.age != null ? `, ${profile.age}` : ''}
            </Text>
            {profile.verified ? (
              <Ionicons name="checkmark-circle" size={17} color="#4b9dff" accessibilityLabel="Verified profile" />
            ) : null}
            <Pressable
              style={styles.reportBtn}
              onPress={(e) => {
                e.stopPropagation?.();
                onReport?.();
              }}
              hitSlop={10}
              accessibilityLabel="Report"
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.muted} />
            </Pressable>
          </View>

          <View
            style={styles.ratingRow}
            accessible
            accessibilityLabel={
              filledStars > 0 ? `Rating ${filledStars} out of 5` : 'No ratings yet'
            }
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <Ionicons
                key={n}
                name={n <= filledStars ? 'star' : 'star-outline'}
                size={13}
                color={n <= filledStars ? '#f5c542' : 'rgba(255,255,255,0.28)'}
              />
            ))}
          </View>

          <View style={styles.location}>
            <Ionicons name="location" size={13} color={colors.accentBright} />
            <Text style={styles.locationText} numberOfLines={1}>
              {[profile.city, distance].filter(Boolean).join(' · ') || 'Nearby'}
            </Text>
          </View>

          <View style={styles.meta}>
            {profile.gender ? (
              <View style={styles.pill}>
                <Ionicons
                  name={profile.gender === 'Man' ? 'male' : 'female'}
                  size={11}
                  color={colors.accentText}
                />
                <Text style={styles.pillText}>{profile.gender}</Text>
              </View>
            ) : null}
            {profile.maritalStatus ? (
              <View style={styles.pill}>
                <Text style={styles.pillText}>{profile.maritalStatus}</Text>
              </View>
            ) : null}
            {(profile.interestMatchCount ?? 0) > 0 ? (
              <View style={[styles.pill, styles.interestPill]}>
                <Ionicons name="sparkles" size={11} color="#ffd27a" />
                <Text style={[styles.pillText, styles.interestPillText]}>
                  {profile.interestMatchCount} interest
                  {(profile.interestMatchCount ?? 0) === 1 ? '' : 's'}
                </Text>
              </View>
            ) : null}
          </View>
          {highlights.length ? <Text style={styles.sharedInterests} numberOfLines={1}>{highlights.join(' · ')}</Text> : null}
          {profile.sharedInterests?.length ? (
            <Text style={styles.sharedInterests} numberOfLines={1}>
              Shared: {profile.sharedInterests.slice(0, 3).join(' · ')}
            </Text>
          ) : null}
        </View>

        <View style={styles.actions}>
          <ActionIcon
            label={canChat ? 'Message' : 'Messaging unavailable'}
            colors={canChat ? ['#5aa8ff', '#2f78e8'] : ['#5a5160', '#3f3844']}
            icon="chatbubble"
            onPress={canChat ? onChat : undefined}
            disabled={!canChat}
          />
          <ActionIcon
            label={canCall ? 'Call' : 'Voice call unavailable'}
            colors={canCall ? ['#47e892', '#14b85f'] : ['#5a5160', '#3f3844']}
            icon="call"
            onPress={canCall ? onCall : undefined}
            disabled={!canCall}
          />
          <ActionIcon
            label={canVideo ? 'Video call' : 'Video call unavailable'}
            colors={canVideo ? ['#c984ff', '#8a3ce0'] : ['#5a5160', '#3f3844']}
            icon="videocam"
            onPress={canVideo ? onVideo : undefined}
            disabled={!canVideo}
          />
        </View>
      </View>
    </Pressable>
  );
}

export const ProfileCard = memo(ProfileCardComponent);

function ActionIcon({
  label,
  colors: grads,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  colors: [string, string];
  icon: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={(e) => {
        e.stopPropagation?.();
        if (disabled) return;
        onPress?.();
      }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.iconPress,
        disabled && styles.iconDisabled,
        !disabled && pressed && styles.iconPressed,
      ]}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={label}
    >
      <LinearGradient
        colors={grads}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.actionIcon, disabled && styles.actionIconDisabled]}
      >
        <Ionicons name={icon} size={16} color={disabled ? 'rgba(255,255,255,0.45)' : '#fff'} />
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
    padding: 10,
    borderRadius: 22,
    backgroundColor: colors.elev,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.32,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 5,
  },
  cardPressed: {
    borderColor: 'rgba(240,182,212,0.45)',
    transform: [{ scale: 0.99 }],
  },
  photoCol: {
    width: 108,
    flexShrink: 0,
  },
  thumb: {
    flex: 1,
    minHeight: 128,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: colors.soft,
  },
  image: {
    width: '100%',
    height: '100%',
    minHeight: 128,
  },
  photoFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 48,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: colors.plum,
    fontSize: 40,
    fontWeight: '700',
  },
  online: {
    position: 'absolute',
    zIndex: 1,
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(18,15,27,0.78)',
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#24e28a',
  },
  onlineText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  matchedFlag: {
    position: 'absolute',
    zIndex: 1,
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,141,163,0.55)',
    backgroundColor: 'rgba(255,75,145,0.88)',
  },
  matchedFlagText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
  likeBtn: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    zIndex: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.85)',
    backgroundColor: 'rgba(18,10,20,0.5)',
  },
  likeBtnActive: {
    borderColor: 'rgba(255,180,205,0.95)',
    backgroundColor: 'rgba(255,120,160,0.45)',
  },
  dislikeBtn: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    zIndex: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(18,10,20,0.42)',
  },
  body: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 0,
  },
  main: {
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flex: 1,
    flexShrink: 1,
    color: colors.heading,
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.25,
  },
  reportBtn: {
    marginLeft: 'auto',
    padding: 2,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  location: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    flex: 1,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.plumSoft,
  },
  pillText: {
    color: colors.accentText,
    fontSize: 11,
    fontWeight: '700',
  },
  interestPill: {
    backgroundColor: 'rgba(58,42,20,0.9)',
  },
  interestPillText: {
    color: '#ffd27a',
  },
  sharedInterests: {
    marginTop: 2,
    color: 'rgba(255,210,122,0.9)',
    fontSize: 11,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    width: '100%',
    padding: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  iconPress: {
    flex: 1,
    minWidth: 0,
  },
  iconDisabled: {
    opacity: 0.36,
  },
  iconPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.97 }],
  },
  actionIcon: {
    width: '100%',
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionIconDisabled: {
    opacity: 0.9,
  },
});
