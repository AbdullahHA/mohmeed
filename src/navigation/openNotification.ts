import { Linking } from 'react-native';
import type { RootStackParamList } from './types';

type Navigate = <Name extends keyof RootStackParamList>(name: Name, params?: RootStackParamList[Name]) => void;

/**
 * Opens the screen a notification is about. Shared by the in-app list and by
 * taps on phone notifications. Returns false when there is nothing to open.
 */
export function openNotification(navigate: Navigate, type: string, data: Record<string, unknown> | null): boolean {
  const text = (key: string) => (typeof data?.[key] === 'string' ? (data[key] as string) : undefined);

  if (type === 'friend_request' || type === 'friend_request_accepted') {
    navigate('Friends');
    return true;
  }
  if (type === 'new_follower') {
    const userId = text('followerId');
    if (userId) navigate('UserProfile', { userId });
    return Boolean(userId);
  }
  if (type === 'person_post' || type === 'person_visit') {
    const userId = text('personId');
    if (userId) navigate('UserProfile', { userId, postId: text('postId') });
    return Boolean(userId);
  }
  if (type === 'person_trip') {
    const publishedTripId = text('tripId');
    if (publishedTripId) navigate('PublishedTrip', { tripId: publishedTripId });
    return Boolean(publishedTripId);
  }
  if (type === 'direct_message') {
    const friendId = text('senderId');
    if (friendId) navigate('FriendChat', { friendId });
    return Boolean(friendId);
  }
  if (type === 'community_reply') {
    const communityId = text('communityId');
    if (communityId) navigate('CommunityChat', { communityId });
    return Boolean(communityId);
  }
  if (type === 'guide_application') {
    navigate('TourGuideApply');
    return true;
  }
  if (type === 'guide_message') {
    const conversationId = text('conversationId');
    const guideId = text('guideId');
    if (!conversationId || !guideId) return false;
    navigate('TourGuideChat', {
      conversationId,
      guideId,
      guideName: text('name') ?? '',
      asGuide: data?.asGuide === true,
    });
    return true;
  }
  if (type === 'trip_message') {
    const chatTripId = text('tripId');
    if (chatTripId) navigate('GroupChat', { tripId: chatTripId });
    return Boolean(chatTripId);
  }
  if (type === 'support_reply') {
    const ticketId = text('ticketId');
    if (ticketId) navigate('SupportTicket', { ticketId });
    return Boolean(ticketId);
  }
  if (type === 'staff_alert') {
    // Reports and support are handled in the dashboard. Only its own pages.
    const page = text('path');
    if (!page || !/^\/[a-z-]+$/.test(page)) return false;
    Linking.openURL(`https://abdullahha.github.io/mohmeed${page}`).catch(() => {});
    return true;
  }
  if (type === 'documents') {
    navigate('PersonalDocuments');
    return true;
  }
  if (type === 'event') {
    const eventId = text('eventId');
    if (eventId) navigate('EventDetail', { eventId });
    return Boolean(eventId);
  }
  // Trip notifications, and the trip reminders scheduled on the phone itself.
  const tripId = text('tripId');
  if (tripId && type === 'schedule') {
    navigate('TripDetail', { tripId, tab: 'schedule', day: text('day') });
    return true;
  }
  if (tripId) navigate('TripDetail', text('kind') === 'settled' ? { tripId, tab: 'budget' } : { tripId });
  return Boolean(tripId);
}
