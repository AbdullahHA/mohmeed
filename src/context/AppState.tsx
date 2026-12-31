import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View, AppState as RNAppState, type ImageSourcePropType } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Alert } from '../lib/alert';
import { alertNotSaved, alertRefused } from '../lib/notSaved';
import { seedTripTemplates } from '../data/tripTemplates';
import { useContent } from './ContentContext';
import { useAuth } from './AuthContext';
import { useRegion } from './RegionContext';
import { supabase } from '../lib/supabase';
import { saveForAccount, STATE_KEY } from '../lib/accountData';
import { stopSharingWhen } from '../lib/liveLocation';
import { useShownAlerts } from '../hooks/useShownAlerts';
import { onReturn, uniqueTopic } from '../lib/realtimeTopic';
import { maybeRequestPushPermission, refreshPushToken } from '../lib/pushNotifications';
import { logEvent } from '../lib/analytics';
import { foldArabic } from '../lib/arabic';
import { describeGuideQuestion, destinationsForGuide, cityAskedAbout, findAskedCity, guideMessageText, searchAppPlaces, tokenize } from '../lib/guideSearch';
import { logGuideQuestion, guideReplyText, logGuideReply } from '../lib/guideQuestions';
import type { Destination } from '../data/destinations';
import { answerFromCatalog, readCatalogQuestion } from '../lib/guideCatalog';
import { tripDocumentsAnywhere } from '../lib/tripDocuments';
import { tripsAbroad } from '../lib/personalDocuments';
import { forgetTripDocuments, keepDocumentsOnlyOf } from '../lib/savedTripDocuments';
import { cancelTripReminders, refreshDocumentReminders, refreshScheduleReminders, refreshTripReminders } from '../lib/smartReminders';
import { answerForGuest } from '../lib/guestGuide';
import { findDestinationByName, NEUTRAL_COVER } from '../lib/tripDestination';
import { dateAfter, daysBetween, itemDayName, moveItemDay, parseIsoDate, planLength, toIsoDate } from '../lib/tripDates';
import { writtenTime } from '../lib/itineraryTime';
import { insertOnce, isRefused } from '../lib/insertOnce';
import { clearLeftoverFiles } from '../lib/leftoverFiles';
import { removeTripCover, uploadTripCover } from '../lib/coverPhoto';
import { canonicalCountry } from '../data/countryFlags';
import { smallCopy } from '../lib/photoUpload';
import { colors } from '../theme/colors';
import { useTheme } from './ThemeContext';
import type { ImagePickerAsset } from 'expo-image-picker';
import type {
  BudgetItem,
  ChatMessage,
  GuidePlanDay,
  ChecklistItem,
  Community,
  CommunityRequest,
  Feedback,
  Friend,
  ItineraryItem,
  ItineraryItemChange,
  NewItineraryItem,
  LoyaltyMembership,
  PersonalDocument,
  Trip,
  TripPerson,
  TripPlan,
  TripPreview,
  TripSettlement,
  TripTemplate,
  TripTemplateItem,
  VisitedStamp,
  WishlistItem,
  ManualVisitedPlace,
  PlaceSearchResult,
  CheckInRecord,
  TravelPost,
  FeedPost,
  TripWindow,
  MeetupMatch,
  FollowPerson,
  ProfileHead,
  TravelerType,
  TripNeed,
  TripDatesMode,
  AppNotification,
  NotificationType,
} from '../types';
import type { ChatKind } from '../lib/chats';
import { ensureAiConsent } from '../lib/aiConsent';


const WELCOME_MESSAGE: ChatMessage = {
  id: 'guide-welcome',
  fromId: 'guide',
  text: 'هلا، أنا سند. قل لي وين رايح وكم يوم، وأرتبها لك',
  at: Date.now(),
};

type PersistedState = {
  guideMessages: ChatMessage[];
  feedback: Feedback | null;
  recommendedPlaceIds: string[];
  /** Hearts the server doesn't have yet: true to add, false to take away.
   * Missing before 1.0.4, when saved places were only on the phone. */
  placesToSend?: Record<string, boolean>;
  // favoriteDestinationIds/loyaltyMemberships/wishlist used to live here too
  // (AsyncStorage-only, never synced) — now synced to Supabase (favorite_
  // destinations/loyalty_memberships/wishlist_items, migration 0068) and no
  // longer written here. The hydration effect below still reads them out of
  // whatever's already in STORAGE_KEY on disk (see LegacyLocalLists) purely
  // to migrate any pre-existing local-only data into Supabase once.
  tripTemplates: TripTemplate[];
};

/** The post, message or comment a report is about. */
export type ReportedContent = {
  kind:
    | 'post'
    | 'trip_message'
    | 'direct_message'
    | 'guide_message'
    | 'check_in'
    | 'check_in_comment'
    | 'place_rating'
    | 'guide_review'
    | 'community_message'
    | 'published_trip';
  id: string;
  /** Not needed for a message: the server copies it. */
  text?: string;
};

type LegacyLocalLists = {
  favoriteDestinationIds: string[];
  loyaltyMemberships: LoyaltyMembership[];
  wishlist: WishlistItem[];
};

// A little more than the server's own limit, so its answer comes first.
const GUIDE_WAIT_MS = 100_000;

const LEGACY_LISTS_MIGRATED_KEY = 'yalla-nsafer:legacy-lists-migrated:v1';

type NewTripInput = {
  title: string;
  destination: string;
  coverImage: ImageSourcePropType;
  startDate: string;
  endDate: string;
  memberIds: string[];
  budgetTotal: number;
  travelerType: TravelerType | null;
  needs: TripNeed[];
  datesMode: TripDatesMode;
  flexibleMonth: string | null;
  flexibleDays: number | null;
};

type PlanItem = Pick<ItineraryItem, 'id' | 'title' | 'itemDate' | 'dayNumber' | 'placeId'>;
export type NewBudgetItem = Omit<BudgetItem, 'id' | 'createdAt'>;
/** `gone`: someone else removed it first, so trying again can't help. */
export type EditResult = { error: string | null; gone?: boolean };

type NewCommunityRequestInput = {
  name: string;
  tagline: string;
  emoji: string;
  reason: string;
};

type NewTripTemplateInput = {
  title: string;
  destinationId: string;
  days: number;
  items: Omit<TripTemplateItem, 'id'>[];
};

type AppStateValue = {
  currentUser: Friend;
  friends: Friend[];
  trips: Trip[];
  tripsLoading: boolean;
  tripsOffline: boolean;
  /** The trips didn't load and this phone has no copy: an empty list means nothing. */
  tripsFailed: boolean;
  /** There's no connection, so the lists are the copy saved on the phone. */
  showingSavedCopy: boolean;
  reloadAll: () => Promise<void>;
  /** After a kind of reminder was turned on, or notifications were allowed. */
  refreshReminders: () => Promise<void>;
  pendingTripWritesCount: number;
  /** Right now, without waiting to see if they arrive: for signing out. */
  countUnsentChanges: () => number;
  guideMessages: ChatMessage[];
  guideThinking: boolean;
  communities: Community[];
  communitiesLoading: boolean;
  /** The last try didn't reach the server. What's shown is the saved copy, if there is one. */
  communitiesFailed: boolean;
  loadCommunities: () => Promise<void>;
  communityRequests: CommunityRequest[];
  feedback: Feedback | null;
  visitedStamps: VisitedStamp[];
  recommendedPlaceIds: string[];
  favoriteDestinationIds: string[];
  loyaltyMemberships: LoyaltyMembership[];
  wishlist: WishlistItem[];
  manualVisitedPlaces: ManualVisitedPlace[];
  tripTemplates: TripTemplate[];
  personalDocuments: PersonalDocument[];
  friendsLoading: boolean;
  friendsFailed: boolean;
  blockedUserIds: string[];
  incomingRequests: Friend[];
  outgoingRequests: Friend[];
  notifications: AppNotification[];
  notificationsState: 'loading' | 'failed' | 'ready';
  /** Messages waiting in each trip's chat. */
  markChatRead: (kind: ChatKind, chatId: string) => void;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  addFriend: (username: string) => Promise<{ error: string | null }>;
  removeFriend: (friendId: string) => Promise<{ error: string | null }>;
  blockUser: (friendId: string) => Promise<{ error: string | null }>;
  unblockUser: (userId: string) => Promise<{ error: string | null }>;
  acceptFriendRequest: (requesterId: string) => Promise<{ error: string | null }>;
  declineFriendRequest: (requesterId: string) => Promise<{ error: string | null }>;
  cancelFriendRequest: (recipientId: string) => Promise<{ error: string | null }>;
  createTrip: (input: NewTripInput) => Promise<Trip | null>;
  /** A ready plan as a new trip, with its whole schedule. */
  createPlannedTrip: (plan: TripPlan, startDate: string | null) => Promise<Trip | null>;
  confirmTripDates: (tripId: string, startDate: string, endDate: string) => Promise<{ error: string | null }>;
  /** New dates, and everything dated in the schedule moves by as many days. */
  moveTripDates: (tripId: string, startDate: string, endDate: string, days: number) => Promise<{ error: string | null }>;
  publishTrip: (tripId: string, published: boolean) => Promise<{ error: string | null }>;
  /** Its name, city and photo. A picked photo is uploaded; null goes back to the city's. */
  updateTripInfo: (tripId: string, info: { title: string; destination: string; photo?: ImagePickerAsset | null }) => Promise<{ error: string | null }>;
  /** A new trip like this one: the schedule by its days and the list unticked.
   * Only friends come along; `leftOut` is how many don't. */
  duplicateTrip: (tripId: string, startDate: string | null) => Promise<{ trip: Trip; leftOut: number } | null>;
  /** The start day puts the plan's days on dates. Null leaves them numbered. */
  copyPublishedTrip: (tripId: string, startDate: string | null) => Promise<{ tripId: string | null; error: string | null }>;
  joinTripByCode: (code: string) => Promise<{ tripId: string | null; error: string | null }>;
  /** `canRetry`: the answer never came, so the same code is worth another try. */
  previewTripByCode: (code: string) => Promise<{ preview: TripPreview | null; error: string | null; canRetry?: boolean }>;
  updateTripBudget: (tripId: string, budgetTotal: number) => Promise<{ error: string | null }>;
  /** Changes only the currency's name: the numbers stay as they are. */
  updateTripCurrency: (tripId: string, code: string) => Promise<{ error: string | null }>;
  /** How many days the group is voting for. */
  updateTripLength: (tripId: string, days: number) => Promise<{ error: string | null }>;
  /** Brings the people of an earlier trip to a new one. Resolves to how many joined, or null when it failed. */
  addSameGroup: (fromTripId: string, toTripId: string) => Promise<number | null>;
  deleteTrip: (tripId: string) => Promise<{ error: string | null }>;
  leaveTrip: (tripId: string) => Promise<{ error: string | null }>;
  addMember: (tripId: string, friendId: string) => Promise<{ error: string | null }>;
  addBudgetItem: (tripId: string, item: NewBudgetItem) => Promise<boolean>;
  /** The edits below take only what was changed: the rest may have been edited by someone else meanwhile. */
  updateBudgetItem: (tripId: string, itemId: string, change: Partial<NewBudgetItem>) => Promise<EditResult>;
  removeBudgetItem: (tripId: string, itemId: string) => Promise<void>;
  /** Records that one person paid another back. 'changed' when less than that is left between them. */
  addSettlement: (tripId: string, settlement: Omit<TripSettlement, 'id'>) => Promise<'saved' | 'changed' | 'failed'>;
  removeSettlement: (tripId: string, settlementId: string) => Promise<boolean>;
  /** Takes someone out of a trip and gives the trip a new invite code. */
  removeMember: (tripId: string, memberId: string) => Promise<{ error: string | null }>;
  resetTripCode: (tripId: string) => Promise<{ error: string | null }>;
  /** Makes another member the organizer. Whoever hands it over stays as a member. */
  transferTrip: (tripId: string, memberId: string) => Promise<{ error: string | null }>;
  /** Opens or closes the trip's page in the browser. */
  setTripWebOpen: (tripId: string, open: boolean) => Promise<{ error: string | null }>;
  /** One trip as it is on the server now, or null when it didn't load. */
  refreshTrip: (tripId: string) => Promise<Trip | null>;
  /** Adds someone without an account, or changes the one with `id`. */
  saveTripPerson: (tripId: string, person: Pick<TripPerson, 'name' | 'kind' | 'needs'> & { id?: string }) => Promise<{ error: string | null }>;
  removeTripPerson: (tripId: string, person: TripPerson) => Promise<{ error: string | null }>;
  addItineraryItem: (tripId: string, item: NewItineraryItem) => Promise<ItineraryItem | null>;
  /** سند's plan in a trip's schedule. The ids stay the same when it is tried again. */
  addPlanItems: (tripId: string, items: PlanItem[]) => Promise<boolean>;
  /** Changes an item's words, day or time. A day goes with its number, and a time with its slot. */
  updateItineraryItem: (tripId: string, itemId: string, change: Partial<ItineraryItemChange>) => Promise<EditResult>;
  removeItineraryItem: (tripId: string, itemId: string) => Promise<void>;
  addChecklistItem: (tripId: string, item: Omit<ChecklistItem, 'id' | 'done'>) => Promise<boolean>;
  /** Who has to do it, and by when. */
  updateChecklistItem: (tripId: string, itemId: string, change: Partial<Pick<ChecklistItem, 'assigneeId' | 'personId' | 'dueDate'>>) => Promise<EditResult>;
  toggleChecklistItem: (tripId: string, itemId: string) => Promise<void>;
  removeChecklistItem: (tripId: string, itemId: string) => Promise<void>;
  applyTripRealtimeChange: (
    tripId: string,
    table: 'itinerary_items' | 'budget_items' | 'trip_checklist' | 'trip_settlements',
    eventType: 'INSERT' | 'UPDATE' | 'DELETE',
    row: any
  ) => void;
  /** False when سند is still answering the one before. */
  sendGuideMessage: (text: string) => boolean;
  /** How many questions are left today, once سند has said so. */
  guideRemaining: number | null;
  rateGuideReply: (messageId: string, good: boolean) => void;
  resetGuideConversation: () => void;
  joinCommunity: (communityId: string) => Promise<{ error: string | null }>;
  leaveCommunity: (communityId: string) => Promise<{ error: string | null }>;
  loadCommunityRequests: () => Promise<void>;
  submitCommunityRequest: (input: NewCommunityRequestInput) => Promise<{ error: string | null }>;
  reportCommunityMessage: (communityId: string, messageId: string, reason: string) => Promise<{ error: string | null }>;
  reportCommunityMember: (communityId: string, memberId: string, reason: string) => Promise<{ error: string | null }>;
  reportUser: (userId: string, reason: string, content?: ReportedContent) => Promise<{ error: string | null }>;
  sendFeedback: (value: Feedback) => Promise<{ error: string | null }>;
  toggleVisited: (destinationId: string) => Promise<void>;
  toggleRecommended: (placeId: string) => void;
  toggleFavoriteDestination: (destinationId: string) => Promise<void>;
  /** Saves it even while the list isn't here yet, and leaves it saved if it was. */
  saveFavoriteDestination: (destinationId: string) => Promise<boolean>;
  addLoyaltyMembership: (input: Omit<LoyaltyMembership, 'id'>) => Promise<boolean>;
  removeLoyaltyMembership: (id: string) => Promise<void>;
  addWishlistItem: (name: string) => Promise<boolean>;
  removeWishlistItem: (id: string) => Promise<void>;
  addPersonalDocument: (input: Omit<PersonalDocument, 'id'>) => Promise<boolean>;
  updatePersonalDocument: (id: string, input: Omit<PersonalDocument, 'id'>) => Promise<boolean>;
  removePersonalDocument: (id: string) => Promise<void>;
  /** Several countries and a city at once: all of them are saved or none. */
  addVisitedPlaces: (countries: string[], city: { name: string; country: string | null } | null) => Promise<boolean>;
  removeManualVisitedPlace: (id: string) => Promise<void>;
  addTripTemplate: (input: NewTripTemplateInput) => TripTemplate;
  removeTripTemplate: (id: string) => void;
  applyTripTemplate: (templateId: string, startDate: string | null) => Promise<Trip | null>;
  myCheckIns: CheckInRecord[];
  myCheckInsLoading: boolean;
  searchVenues: (query: string) => Promise<PlaceSearchResult[]>;
  checkInToVenue: (
    venue: PlaceSearchResult,
    isPrivate?: boolean,
    extra?: { note?: string; photoUrl?: string | null; taggedIds?: string[] }
  ) => Promise<{ error: string | null }>;
  removeCheckIn: (id: string) => Promise<{ error: string | null }>;
  loadVenueCheckIns: (venueId: string) => Promise<CheckInRecord[] | null>;
  loadFriendsCheckInFeed: () => Promise<CheckInRecord[] | null>;
  loadWeeklyCheckIns: () => Promise<CheckInRecord[] | null>;
  loadTrips: (options?: { quiet?: boolean }) => Promise<void>;
  loadFriends: () => Promise<void>;
  loadFriendRequests: () => Promise<void>;
  loadNotifications: () => Promise<void>;
  followersCount: number;
  followingCount: number;
  followingIds: string[];
  followUser: (userId: string) => Promise<{ error: string | null }>;
  unfollowUser: (userId: string) => Promise<{ error: string | null }>;
  /** The top of someone's page. Null when the account isn't available to me; throws when it couldn't be loaded. */
  loadProfileHead: (userId: string) => Promise<ProfileHead | null>;
  /** Throws when it couldn't be loaded. */
  loadUserVisitedPlaces: (userId: string) => Promise<{ stamps: VisitedStamp[]; manual: ManualVisitedPlace[] }>;
  /** Fifty at a time, my friends first. Throws when it couldn't be loaded. */
  loadFollowList: (userId: string, kind: 'followers' | 'following', search: string, offset: number) => Promise<{ people: FollowPerson[]; total: number }>;
  myPosts: TravelPost[];
  myPostsLoading: boolean;
  addTravelPost: (imageUrl: string, caption: string, destinationId: string | null) => Promise<{ error: string | null }>;
  removeTravelPost: (id: string) => Promise<{ error: string | null }>;
  /** Newest first, one page at a time: `before` is the last one's createdAt. Throws when it couldn't be loaded. */
  loadUserPosts: (userId: string, before?: number) => Promise<TravelPost[]>;
  /** Null when it was deleted; throws when it couldn't be loaded. */
  loadPost: (postId: string) => Promise<TravelPost | null>;
  /** Throws when it couldn't be loaded. */
  loadFollowingFeed: (limit?: number) => Promise<FeedPost[]>;
  meetupMatches: MeetupMatch[];
};

/** What the database says when someone reached a daily limit. */
function limitMessage(error: { message: string } | null): string | null {
  // The database speaks English, except for what our own rules say.
  return error && /[\u0600-\u06FF]/.test(error.message) ? error.message : null;
}

/** What makes two alerts be about one chat. Same as one_alert_per_chat in 0100. */
const ALERT_KEYS: Partial<Record<NotificationType, string[]>> = {
  direct_message: ['senderId'],
  trip_message: ['tripId'],
  guide_message: ['conversationId'],
  community_reply: ['communityId', 'senderId'],
  staff_alert: ['kind'],
};

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

// A write that failed while offline — replayed against Supabase once the
// connection is back (SPEC §22.2 extension: not just viewing cached trips,
// but the two most common quick actions while traveling without signal).
type PendingTripMutation =
  | { id: string; kind: 'toggleChecklist'; tripId: string; itemId: string; done: boolean }
  | { id: string; kind: 'addBudgetItem'; tripId: string; tempId: string; item: NewBudgetItem };
type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;

// The guide-chat model sometimes replies with markdown emphasis
// (**bold**), but every place this text gets rendered — the guide bubble,
// a shared copy pasted into a trip/community chat — is a plain Text node
// with no markdown parser, so the literal asterisks showed up to users.
// Stripped once here, at the one place the reply enters app state.
function stripMarkdownEmphasis(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '$1');
}

// guide-chat only answers signed-in users, so guests get told how to unlock it.
const GUEST_GUIDE_HINT = 'أنشئ حسابك المجاني عشان أجاوبك على سؤالك وأرتب لك خطة رحلة كاملة.';

/** Why guide-chat didn't answer, in the user's words. */
function guideFailureText(failure: string | null): string {
  if (failure === 'guest') return GUEST_GUIDE_HINT;
  if (failure === 'consent') return 'أحتاج موافقتك قبل ما أجاوبك. اسألني مرة ثانية واضغط «موافق»، أو فعّلها من الإعدادات.';
  if (failure === 'L1') return 'وصلت الحد اليومي للأسئلة. ارجع لي بكرة وأكمل معك.';
  if (failure === 'T1') return 'طوّلت عليك وما طلع معي جواب. أرسل سؤالك مرة ثانية، وهذا ما انحسب عليك.';
  if (failure === 'L2') return 'الأسئلة كثيرة علي اليوم ووصلت حدي. ارجع لي بكرة وأكمل معك.';
  if (failure === 'offline') return 'ما وصلني سؤالك. تأكد من الإنترنت وأرسله مرة ثانية.';
  // The code tells support what broke when a user sends a screenshot.
  return `ما قدرت أوصل للرد الحين. جرّب ترسل سؤالك مرة ثانية بعد شوي.${failure ? ` (رمز ${failure})` : ''}`;
}

/** What the app's own data says about a question سند couldn't answer. */
function guideAnswerFromApp(question: string, known: Destination[], destinations: ReturnType<typeof destinationsForGuide>): string | null {
  const text = foldArabic(question.trim());

  // By whole words: «الرياضة» isn't الرياض.
  const asked = findAskedCity(tokenize(question), known);
  const city = destinations.find((d) => d.name === asked?.name);
  if (city) {
    const asksFood = /مطعم|مطاعم|اكل|عشاء|غداء|فطور/.test(text);
    const asksHotels = /فندق|فنادق|سكن|اقامه|منتجع/.test(text);
    const hotels = city.topHotels.slice(0, 4).join('، ');
    const restaurants = city.topRestaurants.slice(0, 4).join('، ');
    const lines: string[] = [];
    if (!asksFood && !asksHotels) lines.push(`${city.name}: ${city.whyVisit}`);
    if (hotels && asksHotels) lines.push(`من الفنادق في ${city.name}: ${hotels}.`);
    if (restaurants && asksFood) lines.push(`من المطاعم في ${city.name}: ${restaurants}.`);
    if (lines.length > 0) return lines.join('\n');
  }

  const monthNames = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
  ];
  const monthIndex = monthNames.findIndex((m) => text.includes(foldArabic(m)));
  const matches = monthIndex < 0 ? [] : destinations.filter((d) => d.bestMonths.includes(monthIndex + 1));
  if (matches.length === 0) return null;
  const names = matches.map((d) => d.name).join('، ');
  return `في ${monthNames[monthIndex]}، أفضل الوجهات هي: ${names}. اكتب اسم وحدة منها وأعطيك تفاصيلها.`;
}

/** Said when guide-chat couldn't answer. The reason comes with whatever the app
 * knows, so its own text never passes for سند's answer. */
function guideFallbackReply(fromApp: string | null, failure: string | null): string {
  const reason = guideFailureText(failure);
  if (!fromApp) return reason;
  return failure === 'guest' ? `${fromApp}\n${reason}` : `${reason}\n\nوهذا اللي عندي الحين:\n${fromApp}`;
}

/** What this app asked for came with an update the database didn't get yet. */
function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === '42703' || error?.code === 'PGRST204';
}

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// The realtime copy of a new row can arrive before the insert's own reply.
function withItem<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((i) => i.id === item.id) ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item];
}

/** How many posts someone else's profile loads at a time. */
export const POSTS_PAGE = 30;

type ListName =
  | 'friends'
  | 'requests'
  | 'blocked'
  | 'visited'
  | 'saved'
  | 'savedPlaces'
  | 'documents'
  | 'notifications'
  | 'checkIns'
  | 'follows'
  | 'followers'
  | 'posts'
  | 'meetups'
  | 'communities'
  | 'communityRequests';

/** Which list each of these comes from. A list loads when the first screen
 * that shows it opens, so starting the app only asks for what Home needs. */
const LIST_OF: Partial<Record<keyof AppStateValue, ListName | ListName[]>> = {
  friends: 'friends',
  friendsLoading: 'friends',
  friendsFailed: 'friends',
  incomingRequests: 'requests',
  outgoingRequests: 'requests',
  blockedUserIds: 'blocked',
  visitedStamps: 'visited',
  manualVisitedPlaces: 'visited',
  favoriteDestinationIds: 'saved',
  loyaltyMemberships: 'saved',
  wishlist: 'saved',
  recommendedPlaceIds: 'savedPlaces',
  personalDocuments: 'documents',
  notifications: ['notifications', 'blocked'],
  myCheckIns: 'checkIns',
  followingIds: 'follows',
  followingCount: 'follows',
  followersCount: 'followers',
  myPosts: 'posts',
  meetupMatches: 'meetups',
  communities: 'communities',
  communitiesLoading: 'communities',
  communitiesFailed: 'communities',
  communityRequests: 'communityRequests',
  // Accepts instead, for someone who already asked me.
  addFriend: ['friends', 'requests'],
};

type ContextValue = { state: AppStateValue; needList: (list: ListName) => void };

const AppStateContext = createContext<ContextValue | undefined>(undefined);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const { colors: themeColors } = useTheme();
  const { destinations, allDestinations, places: contentPlaces, isHiddenCity, cityOf } = useContent();
  const { profile, session, loading: authLoading } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const currentUser: Friend = profile
    ? {
        id: 'me',
        name: profile.name,
        username: profile.username,
        emoji: profile.emoji,
        color: profile.color,
        avatarUrl: profile.avatarUrl,
      }
    : authLoading
      ? { id: 'me', name: '...', username: '', emoji: '🧳', color: colors.primaryInk }
      : { id: 'me', name: 'ضيف', username: 'guest', emoji: '🧳', color: colors.textFaint };
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(true);
  const [friendsFailed, setFriendsFailed] = useState(false);
  const [myCheckIns, setMyCheckIns] = useState<CheckInRecord[]>([]);
  const [myCheckInsLoading, setMyCheckInsLoading] = useState(true);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [myPosts, setMyPosts] = useState<TravelPost[]>([]);
  const [myPostsLoading, setMyPostsLoading] = useState(true);
  const [meetupMatches, setMeetupMatches] = useState<MeetupMatch[]>([]);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<Friend[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<Friend[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const shownNotifications = useShownAlerts(notifications, blockedUserIds);
  const [notificationsState, setNotificationsState] = useState<AppStateValue['notificationsState']>('loading');
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [tripsOffline, setTripsOffline] = useState(false);
  const [tripsFailed, setTripsFailed] = useState(false);
  const tripsRef = useRef(trips);
  tripsRef.current = trips;
  const [pendingTripMutations, setPendingTripMutations] = useState<PendingTripMutation[]>([]);
  const [guideMessages, setGuideMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [guideRemaining, setGuideRemaining] = useState<number | null>(null);
  const [guideThinking, setGuideThinking] = useState(false);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [communitiesLoading, setCommunitiesLoading] = useState(true);
  const [communitiesFailed, setCommunitiesFailed] = useState(false);
  const [communityRequests, setCommunityRequests] = useState<CommunityRequest[]>([]);
  const [feedback, setFeedbackState] = useState<Feedback | null>(null);
  const [visitedStamps, setVisitedStamps] = useState<VisitedStamp[]>([]);
  const [recommendedPlaceIds, setRecommendedPlaceIds] = useState<string[]>([]);
  const [placesToSend, setPlacesToSend] = useState<Record<string, boolean>>({});
  const placesToSendRef = useRef(placesToSend);
  const waitToSend = (places: Record<string, boolean>) => {
    placesToSendRef.current = places;
    setPlacesToSend(places);
  };
  const [favoriteDestinationIds, setFavoriteDestinationIds] = useState<string[]>([]);
  const [loyaltyMemberships, setLoyaltyMemberships] = useState<LoyaltyMembership[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [personalDocuments, setPersonalDocuments] = useState<PersonalDocument[]>([]);
  const [manualVisitedPlaces, setManualVisitedPlaces] = useState<ManualVisitedPlace[]>([]);
  const [tripTemplates, setTripTemplates] = useState<TripTemplate[]>(seedTripTemplates);
  const [hydrated, setHydrated] = useState(false);
  // This state is kept on the phone, one copy per account, so the next person
  // to sign in doesn't see someone else's chat with سند or saved places. The
  // plain key belongs to whoever is browsing without an account.
  const storageUserId = session?.user.id ?? null;
  const storageKey = authLoading ? null : storageUserId ? `${STATE_KEY}:${storageUserId}` : STATE_KEY;
  const hydratedKeyRef = useRef<string | null>(null);
  // Legacy AsyncStorage-only data for the three lists below, read once at
  // hydration so it can be migrated into Supabase the first time a signed-in
  // profile is available (see migrateLegacyLocalListsIfNeeded).
  const legacyLocalListsRef = useRef<LegacyLocalLists | null>(null);

  useEffect(() => {
    hydratedKeyRef.current = null;
    if (!storageKey) return;
    let cancelled = false;
    (async () => {
      let parsed: Partial<PersistedState> = {};
      try {
        let raw = await AsyncStorage.getItem(storageKey);
        if (!raw && storageUserId) {
          // First sign-in on this phone: what was saved before it carries over.
          raw = await AsyncStorage.getItem(STATE_KEY);
          if (raw) {
            await saveForAccount(storageUserId, storageKey, raw);
            await AsyncStorage.removeItem(STATE_KEY);
          }
        }
        if (raw) parsed = JSON.parse(raw) ?? {};
      } catch {
        // corrupt or unavailable storage: start from the defaults
      }
      if (cancelled) return;
      setGuideMessages(
        Array.isArray(parsed.guideMessages) && parsed.guideMessages.length > 0 ? parsed.guideMessages : [WELCOME_MESSAGE]
      );
      setFeedbackState(
        parsed.feedback && typeof parsed.feedback === 'object' && [1, 2, 3, 4, 5].includes(parsed.feedback.rating)
          ? parsed.feedback
          : null
      );
      const savedPlaces = Array.isArray(parsed.recommendedPlaceIds) ? parsed.recommendedPlaceIds : [];
      setRecommendedPlaceIds(savedPlaces);
      waitToSend(parsed.placesToSend ?? Object.fromEntries(savedPlaces.map((id) => [id, true])));
      // The ones that come with the app are read fresh, so changing them in an
      // update also changes them on phones that already saved a copy.
      const ownTemplates = Array.isArray(parsed.tripTemplates) ? parsed.tripTemplates.filter((t) => t.isMine) : [];
      setTripTemplates([...ownTemplates, ...seedTripTemplates]);
      // Favourites, loyalty cards and the wishlist used to live here. They are
      // in Supabase now, so an old local copy is only kept for the one-time
      // migration (see migrateLegacyLocalListsIfNeeded).
      const legacy = parsed as Partial<LegacyLocalLists>;
      if (
        Array.isArray(legacy.favoriteDestinationIds) ||
        Array.isArray(legacy.loyaltyMemberships) ||
        Array.isArray(legacy.wishlist)
      ) {
        legacyLocalListsRef.current = {
          favoriteDestinationIds: Array.isArray(legacy.favoriteDestinationIds) ? legacy.favoriteDestinationIds : [],
          loyaltyMemberships: Array.isArray(legacy.loyaltyMemberships) ? legacy.loyaltyMemberships : [],
          wishlist: Array.isArray(legacy.wishlist) ? legacy.wishlist : [],
        };
      }
      hydratedKeyRef.current = storageKey;
      setHydrated(true);
      if (wantedListsRef.current.has('savedPlaces') || Object.keys(placesToSendRef.current).length > 0) syncSavedPlaces();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey || hydratedKeyRef.current !== storageKey) return;
    const payload: PersistedState = {
      guideMessages,
      feedback,
      recommendedPlaceIds,
      placesToSend: storageUserId ? placesToSend : undefined,
      tripTemplates,
    };
    saveForAccount(storageUserId, storageKey, JSON.stringify(payload)).catch(() => {});
  }, [
    guideMessages,
    feedback,
    recommendedPlaceIds,
    placesToSend,
    tripTemplates,
  ]);

  // The person's own lists, kept on the phone so losing the connection doesn't
  // empty them.
  const accountCopyKey = (userId: string) => `yalla-nsafer:account-copy:${userId}`;
  const accountCopyForRef = useRef<string | null>(null);
  const answeredListsRef = useRef(new Set<string>());
  const failedListsRef = useRef(new Set<string>());
  const [listsOffline, setListsOffline] = useState(false);

  /** Whether a list came back from the server. If not, what's shown stays. */
  const listArrived = (list: string, error: unknown): boolean => {
    // One list arriving says nothing about another that didn't.
    if (error) failedListsRef.current.add(list);
    else {
      failedListsRef.current.delete(list);
      answeredListsRef.current.add(list);
    }
    setListsOffline(failedListsRef.current.size > 0);
    return !error;
  };

  // The lists that are loaded together under one name.
  const LOADED_WITH: Record<string, string> = { incoming: 'requests', outgoing: 'requests', following: 'follows', followers: 'followers' };

  const showAccountCopy = async (userId: string) => {
    let copy: Record<string, any> = {};
    try {
      copy = JSON.parse((await AsyncStorage.getItem(accountCopyKey(userId))) ?? '{}') ?? {};
    } catch {
      // unreadable copy: start empty
    }
    if (currentUserRef.current !== userId) return;
    const show = (list: string, set: (items: any[]) => void) => {
      if (!answeredListsRef.current.has(LOADED_WITH[list] ?? list)) set(copy[list] ?? []);
    };
    show('friends', setFriends);
    show('checkIns', setMyCheckIns);
    show('blocked', setBlockedUserIds);
    show('stamps', setVisitedStamps);
    show('visited', setManualVisitedPlaces);
    show('favorites', setFavoriteDestinationIds);
    show('loyalty', setLoyaltyMemberships);
    show('wishlist', setWishlist);
    show('documents', setPersonalDocuments);
    show('notifications', setNotifications);
    show('incoming', setIncomingRequests);
    show('outgoing', setOutgoingRequests);
    show('posts', setMyPosts);
    show('following', setFollowingIds);
    show('communities', setCommunities);
    if ((copy.communities ?? []).length > 0) setCommunitiesLoading(false);
    if (!answeredListsRef.current.has('followers')) setFollowersCount(copy.followers ?? 0);
    if ((copy.posts ?? []).length > 0) setMyPostsLoading(false);
    if ((copy.friends ?? []).length > 0) setFriendsLoading(false);
    accountCopyForRef.current = userId;
  };

  const loadFriends = async () => {
    if (!profile) {
      setFriends([]);
      setFriendsLoading(false);
      return;
    }
    // A refresh keeps the list on screen.
    if (!answeredListsRef.current.has('friends')) setFriendsLoading(true);
    try {
      const [outgoing, incoming] = await Promise.all([
        supabase
          .from('friendships')
          .select('friend:profiles!friendships_friend_id_fkey(id,name,username,emoji,color,avatar_url)')
          .eq('user_id', profile.id),
        supabase
          .from('friendships')
          .select('user:profiles!friendships_user_id_fkey(id,name,username,emoji,color,avatar_url)')
          .eq('friend_id', profile.id),
      ]);
      const arrived = listArrived('friends', outgoing.error ?? incoming.error);
      setFriendsFailed(!arrived);
      if (!arrived) return;
      const mapRow = (row: any): Friend => ({
        id: row.id,
        name: row.name,
        username: row.username,
        emoji: row.emoji,
        color: row.color,
        avatarUrl: row.avatar_url ?? null,
      });
      const list: Friend[] = [
        ...((outgoing.data ?? []).map((r: any) => r.friend).filter(Boolean).map(mapRow)),
        ...((incoming.data ?? []).map((r: any) => r.user).filter(Boolean).map(mapRow)),
      ];
      setFriends(list);
    } catch {
      // keep whatever we had — network/Supabase hiccup
      setFriendsFailed(true);
    } finally {
      setFriendsLoading(false);
    }
  };

  const mapCheckInRow = (row: any): CheckInRecord => ({
    id: row.id,
    venueId: row.venue_id,
    venueName: row.venue_name,
    venueAddress: row.venue_address ?? '',
    category: row.venue_category ?? 'other',
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    isPrivate: row.is_private ?? false,
    note: row.note ?? '',
    photoUrl: row.photo_url ?? null,
    taggedIds: row.tagged_ids ?? [],
    createdAt: new Date(row.created_at).getTime(),
    user: row.user
      ? {
          id: row.user.id,
          name: row.user.name,
          emoji: row.user.emoji,
          color: row.user.color,
          avatarUrl: row.user.avatar_url ?? null,
        }
      : undefined,
  });

  const loadMyCheckIns = async () => {
    if (!profile) {
      setMyCheckIns([]);
      setMyCheckInsLoading(false);
      return;
    }
    setMyCheckInsLoading(true);
    try {
      const { data, error } = await supabase
        .from('check_ins')
        .select('id,venue_id,venue_name,venue_address,venue_category,lat,lng,is_private,note,photo_url,tagged_ids,created_at')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (!listArrived('checkIns', error)) return;
      setMyCheckIns((data ?? []).map(mapCheckInRow));
    } catch {
      // keep whatever we had — network/Supabase hiccup
    } finally {
      setMyCheckInsLoading(false);
    }
  };

  const loadBlocked = async () => {
    if (!profile) {
      setBlockedUserIds([]);
      return;
    }
    const { data, error } = await supabase.from('blocked_users').select('blocked_id').eq('blocker_id', profile.id);
    if (!listArrived('blocked', error)) return;
    setBlockedUserIds((data ?? []).map((r: any) => r.blocked_id));
  };

  const mapVisitedPlaceRow = (row: any): ManualVisitedPlace => ({
    id: row.id,
    name: row.name,
    country: row.country ?? null,
    kind: row.kind === 'country' ? 'country' : 'city',
    visitedAt: new Date(row.visited_at).getTime(),
  });

  const loadVisitedPlaces = async () => {
    if (!profile) {
      setVisitedStamps([]);
      setManualVisitedPlaces([]);
      return;
    }
    const [stampsRes, manualRes] = await Promise.all([
      supabase.from('visited_stamps').select('destination_id,visited_at').eq('profile_id', profile.id),
      supabase.from('manual_visited_places').select('id,name,country,kind,visited_at').eq('profile_id', profile.id),
    ]);
    if (listArrived('stamps', stampsRes.error)) setVisitedStamps(
      (stampsRes.data ?? []).map((r: any) => ({
        destinationId: r.destination_id,
        visitedAt: new Date(r.visited_at).getTime(),
      }))
    );
    if (listArrived('visited', manualRes.error)) setManualVisitedPlaces(
      (manualRes.data ?? []).map(mapVisitedPlaceRow)
    );
  };

  // favorite_destinations / loyalty_memberships / wishlist_items — see
  // migration 0068. All three are private to their owner (no "readable by
  // any signed-in user" policy, unlike visited_stamps), so these loads are
  // always scoped to the signed-in profile's own rows.
  const loadUserLists = async () => {
    if (!profile) {
      setFavoriteDestinationIds([]);
      setLoyaltyMemberships([]);
      setWishlist([]);
      return;
    }
    const [favRes, loyaltyRes, wishRes] = await Promise.all([
      supabase.from('favorite_destinations').select('destination_id').eq('profile_id', profile.id),
      supabase
        .from('loyalty_memberships')
        .select('id,airline,member_number,created_at')
        .eq('profile_id', profile.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('wishlist_items')
        .select('id,name,created_at')
        .eq('profile_id', profile.id)
        .order('created_at', { ascending: false }),
    ]);
    if (listArrived('favorites', favRes.error)) setFavoriteDestinationIds((favRes.data ?? []).map((r: any) => r.destination_id));
    if (listArrived('loyalty', loyaltyRes.error)) setLoyaltyMemberships(
      (loyaltyRes.data ?? []).map((r: any) => ({ id: r.id, airline: r.airline, memberNumber: r.member_number }))
    );
    if (listArrived('wishlist', wishRes.error)) setWishlist((wishRes.data ?? []).map((r: any) => ({ id: r.id, name: r.name })));
  };

  // Saved places used to be on the phone only, so signing out lost them. They
  // are in recommended_places now, one private row per heart. The phone's list
  // changes at once, and what the server hasn't taken yet waits in placesToSend.
  const placeTapsRef = useRef(0);
  const placeQueueRef = useRef<Promise<void>>(Promise.resolve());
  // A few places come with the app and have no row on the server to point at.
  // Their hearts stay on the phone, and are tried once each time it opens.
  const phoneOnlyPlacesRef = useRef(new Set<string>());

  const sendSavedPlaces = async (userId: string) => {
    if (currentUserRef.current !== userId) return;
    const waiting = Object.entries(placesToSendRef.current);
    const add = waiting.filter(([id, saved]) => saved && !phoneOnlyPlacesRef.current.has(id)).map(([id]) => id);
    const remove = waiting.filter(([, saved]) => !saved).map(([id]) => id);
    const sent = (ids: string[], saved: boolean) => {
      if (currentUserRef.current !== userId) return;
      // One that was tapped again meanwhile keeps waiting.
      waitToSend(Object.fromEntries(Object.entries(placesToSendRef.current).filter(([id, v]) => v !== saved || !ids.includes(id))));
    };
    const insert = (ids: string[]) =>
      supabase
        .from('recommended_places')
        .upsert(ids.map((id) => ({ profile_id: userId, place_id: id })), { onConflict: 'profile_id,place_id', ignoreDuplicates: true });
    if (remove.length > 0) {
      const { error } = await supabase.from('recommended_places').delete().eq('profile_id', userId).in('place_id', remove);
      if (!error) sent(remove, false);
    }
    if (add.length === 0) return;
    const { error } = await insert(add);
    if (!error) sent(add, true);
    else if (error.code === '23503') {
      for (const id of add) {
        const { error: one } = await insert([id]);
        if (!one) sent([id], true);
        else if (one.code === '23503') phoneOnlyPlacesRef.current.add(id);
      }
    }
  };
  const queueSavedPlaces = (userId: string) => {
    placeQueueRef.current = placeQueueRef.current.then(() => sendSavedPlaces(userId)).catch(() => {});
  };

  const syncSavedPlaces = async () => {
    const userId = currentUserRef.current;
    // It runs once the phone's list and the profile are both here.
    if (!userId || hydratedKeyRef.current !== `${STATE_KEY}:${userId}`) return;
    const taps = placeTapsRef.current;
    const { data, error } = await supabase.from('recommended_places').select('place_id').eq('profile_id', userId);
    if (error || currentUserRef.current !== userId) return;
    // A heart tapped while this was loading may be missing from the answer.
    if (taps === placeTapsRef.current) {
      const waiting = placesToSendRef.current;
      const saved = new Set(data.map((row) => row.place_id as string));
      for (const id of Object.keys(waiting)) {
        if (waiting[id]) saved.add(id);
        else saved.delete(id);
      }
      setRecommendedPlaceIds((prev) => [...new Set([...prev.filter((id) => saved.has(id)), ...saved])]);
    }
    queueSavedPlaces(userId);
  };

  const mapPersonalDocumentRow = (row: any): PersonalDocument => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    expiryDate: row.expiry_date,
    notes: row.notes ?? null,
  });

  // personal_documents — see migration 0069. Private to its owner (no
  // public-read policy), same reasoning as loadUserLists above — no screen
  // anywhere shows another user's documents.
  const loadPersonalDocuments = async () => {
    if (!profile) {
      setPersonalDocuments([]);
      return;
    }
    const { data, error } = await supabase
      .from('personal_documents')
      .select('id,kind,title,expiry_date,notes')
      .eq('profile_id', profile.id)
      .order('expiry_date', { ascending: true });
    if (listArrived('documents', error)) setPersonalDocuments((data ?? []).map(mapPersonalDocumentRow));
  };

  // One-time best-effort migration of whatever these three looked like when
  // they were AsyncStorage-only (pre migration 0068), so an existing user
  // doesn't silently lose loyalty numbers / favorites / wishlist items they
  // already had on this device. Runs once per device (guarded by
  // LEGACY_LISTS_MIGRATED_KEY), the first time a signed-in profile is seen
  // after hydration. Deliberately not retried on partial failure — this is
  // a one-off cleanup, not an ongoing sync path, and retrying could create
  // duplicate rows for the items that *did* succeed.
  const migrateLegacyLocalListsIfNeeded = async (profileId: string) => {
    const legacy = legacyLocalListsRef.current;
    if (!legacy) return;
    try {
      const alreadyMigrated = await AsyncStorage.getItem(LEGACY_LISTS_MIGRATED_KEY);
      if (alreadyMigrated) return;
      const jobs: PromiseLike<unknown>[] = [];
      if (legacy.favoriteDestinationIds.length > 0) {
        jobs.push(
          supabase
            .from('favorite_destinations')
            .upsert(
              legacy.favoriteDestinationIds.map((destinationId) => ({
                profile_id: profileId,
                destination_id: destinationId,
              })),
              { onConflict: 'profile_id,destination_id', ignoreDuplicates: true }
            )
        );
      }
      if (legacy.loyaltyMemberships.length > 0) {
        jobs.push(
          supabase.from('loyalty_memberships').insert(
            legacy.loyaltyMemberships.map((m) => ({
              profile_id: profileId,
              airline: m.airline,
              member_number: m.memberNumber,
            }))
          )
        );
      }
      if (legacy.wishlist.length > 0) {
        jobs.push(
          supabase.from('wishlist_items').insert(
            legacy.wishlist.map((w) => ({ profile_id: profileId, name: w.name }))
          )
        );
      }
      await Promise.all(jobs);
    } finally {
      legacyLocalListsRef.current = null;
      await AsyncStorage.setItem(LEGACY_LISTS_MIGRATED_KEY, 'true').catch(() => {});
      await loadUserLists();
    }
  };

  const loadUserVisitedPlaces = async (userId: string) => {
    const [stampsRes, manualRes] = await Promise.all([
      supabase.from('visited_stamps').select('destination_id,visited_at').eq('profile_id', userId),
      supabase.from('manual_visited_places').select('id,name,country,kind,visited_at').eq('profile_id', userId),
    ]);
    if (stampsRes.error ?? manualRes.error) throw stampsRes.error ?? manualRes.error;
    const stamps: VisitedStamp[] = (stampsRes.data ?? []).map((r: any) => ({
      destinationId: r.destination_id,
      visitedAt: new Date(r.visited_at).getTime(),
    }));
    const manual: ManualVisitedPlace[] = (manualRes.data ?? []).map(mapVisitedPlaceRow);
    return { stamps, manual };
  };

  const mapRequestRow = (row: any, key: 'sender' | 'recipient'): Friend => {
    const r = row[key];
    return { id: r.id, name: r.name, username: r.username, emoji: r.emoji, color: r.color, avatarUrl: r.avatar_url ?? null };
  };

  const loadFriendRequests = async () => {
    if (!profile) {
      setIncomingRequests([]);
      setOutgoingRequests([]);
      return;
    }
    const [incoming, outgoing] = await Promise.all([
      supabase
        .from('friend_requests')
        .select('sender:profiles!friend_requests_sender_id_fkey(id,name,username,emoji,color,avatar_url)')
        .eq('recipient_id', profile.id),
      supabase
        .from('friend_requests')
        .select('recipient:profiles!friend_requests_recipient_id_fkey(id,name,username,emoji,color,avatar_url)')
        .eq('sender_id', profile.id),
    ]);
    if (!listArrived('requests', incoming.error ?? outgoing.error)) return;
    // Someone who can't be seen any more, blocked or gone, has no profile here.
    setIncomingRequests(((incoming.data ?? []) as any[]).filter((r) => r.sender).map((r) => mapRequestRow(r, 'sender')));
    setOutgoingRequests(((outgoing.data ?? []) as any[]).filter((r) => r.recipient).map((r) => mapRequestRow(r, 'recipient')));
  };

  const mapNotificationRow = (row: any): AppNotification => ({
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data,
    read: row.read,
    createdAt: new Date(row.created_at).getTime(),
  });

  const loadNotifications = async () => {
    if (!profile) {
      setNotifications([]);
      setNotificationsState('ready');
      return;
    }
    const { data, error } = await supabase
      .from('notifications')
      .select('id,type,title,body,data,read,created_at')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(50);
    const arrived = listArrived('notifications', error);
    setNotificationsState(arrived ? 'ready' : 'failed');
    if (arrived) setNotifications(((data ?? []) as any[]).map(mapNotificationRow));
  };

  /** The server marks the chat's alerts read along with it. */
  const markChatRead = (kind: ChatKind, chatId: string) => {
    const key = { direct: 'senderId', trip: 'tripId', community: 'communityId', guide: 'conversationId' }[kind];
    const type = { direct: 'direct_message', trip: 'trip_message', community: 'community_reply', guide: 'guide_message' }[kind];
    const isAbout = (n: AppNotification) => n.type === type && !n.read && n.data?.[key] === chatId;
    if (kind === 'guide') {
      notifications.filter(isAbout).forEach((n) => void markNotificationRead(n.id));
      return;
    }
    setNotifications((prev) => (prev.some(isAbout) ? prev.map((n) => (isAbout(n) ? { ...n, read: true } : n)) : prev));
    supabase.rpc('mark_chat_read', { _kind: kind, _chat_id: chatId }).then(() => {});
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await supabase.from('notifications').update({ read: true }).eq('id', id);
  };

  const markAllNotificationsRead = async () => {
    if (!profile) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await supabase.from('notifications').update({ read: true }).eq('user_id', profile.id).eq('read', false);
  };

  const mapProfileToFriend = (r: any): Friend => ({
    id: r.id,
    name: r.name,
    username: r.username,
    emoji: r.emoji,
    color: r.color,
    avatarUrl: r.avatar_url ?? null,
  });

  const loadFollowing = async () => {
    if (!profile) {
      setFollowingIds([]);
      return;
    }
    const { data, error } = await supabase.from('follows').select('following_id').eq('follower_id', profile.id);
    if (listArrived('follows', error)) setFollowingIds((data ?? []).map((r: any) => r.following_id as string));
  };

  const loadFollowersCount = async () => {
    if (!profile) {
      setFollowersCount(0);
      return;
    }
    const { count, error } = await supabase
      .from('follows')
      .select('follower_id', { count: 'exact', head: true })
      .eq('following_id', profile.id);
    if (listArrived('followers', error)) setFollowersCount(count ?? 0);
  };

  const followUser = async (userId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase.from('follows').insert({ follower_id: profile.id, following_id: userId });
    // Already followed, on another phone or before the list arrived.
    if (error && error.code !== '23505') return { error: 'ما قدرنا نضيف المتابعة، حاول مرة ثانية' };
    setFollowingIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));
    logEvent('user_followed', { userId });
    return { error: null };
  };

  const unfollowUser = async (userId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', profile.id)
      .eq('following_id', userId);
    if (error) return { error: 'ما قدرنا نلغي المتابعة، حاول مرة ثانية' };
    setFollowingIds((prev) => prev.filter((id) => id !== userId));
    return { error: null };
  };

  const loadProfileHead = async (userId: string): Promise<ProfileHead | null> => {
    const { data, error } = await supabase.rpc('profile_head', { _user_id: userId });
    if (error) throw error;
    if (!data) return null;
    const at = (iso: string) => new Date(iso).getTime();
    return {
      id: data.id,
      name: data.name,
      username: data.username,
      bio: data.bio,
      interests: data.interests ?? [],
      avatarUrl: data.avatar_url,
      coverUrl: data.cover_url,
      followers: data.followers,
      following: data.following,
      points: data.points ?? 0,
      visits: data.visits_open
        ? {
            stamps: data.visited.map((v: any) => ({ destinationId: v.destination_id, visitedAt: at(v.visited_at) })),
            manual: data.visited_by_hand.map((v: any, i: number) => ({
              id: String(i),
              name: v.name,
              country: v.country,
              kind: v.kind,
              visitedAt: at(v.visited_at),
            })),
          }
        : null,
      guideId: data.guide_id,
      mutualFriends: data.mutual_friends.map((f: any) => ({ id: f.id, name: f.name, avatarUrl: f.avatar_url })),
      mutualCommunities: data.mutual_communities,
    };
  };

  const loadFollowList: AppStateValue['loadFollowList'] = async (userId, kind, search, offset) => {
    const { data, error } = await supabase.rpc('follow_list', { _user_id: userId, _kind: kind, _search: search, _offset: offset });
    if (error) throw error;
    const rows = (data ?? []) as any[];
    return {
      people: rows.map((r) => ({ id: r.id, name: r.name, username: r.username, avatarUrl: r.avatar_url, isFriend: r.is_friend })),
      total: Number(rows[0]?.total ?? 0),
    };
  };

  const mapPostRow = (row: any): TravelPost => ({
    id: row.id,
    userId: row.user_id,
    imageUrl: row.image_url,
    caption: row.caption ?? '',
    destinationId: row.destination_id,
    createdAt: new Date(row.created_at).getTime(),
  });

  const loadMyPosts = async () => {
    if (!profile) {
      setMyPosts([]);
      setMyPostsLoading(false);
      return;
    }
    if (!answeredListsRef.current.has('posts')) setMyPostsLoading(true);
    try {
      const { data, error } = await supabase
        .from('travel_posts')
        .select('id,user_id,image_url,caption,destination_id,created_at')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false });
      if (listArrived('posts', error)) setMyPosts((data ?? []).map(mapPostRow));
    } catch {
      // keep whatever we had
    } finally {
      setMyPostsLoading(false);
    }
  };

  const addTravelPost = async (
    imageUrl: string,
    caption: string,
    destinationId: string | null
  ): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { data, error } = await supabase
      .from('travel_posts')
      .insert({ user_id: profile.id, image_url: imageUrl, caption: caption.trim(), destination_id: destinationId })
      .select('id,user_id,image_url,caption,destination_id,created_at')
      .single();
    if (error || !data) return { error: limitMessage(error) ?? 'ما انتشرت الصورة، حاول مرة ثانية' };
    setMyPosts((prev) => [mapPostRow(data), ...prev]);
    return { error: null };
  };

  const removeTravelPost = async (id: string): Promise<{ error: string | null }> => {
    const { data, error } = await supabase.from('travel_posts').delete().eq('id', id).select('image_url');
    if (error || !data?.length) return { error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    setMyPosts((prev) => prev.filter((p) => p.id !== id));
    await removeOwnPhoto('travel-posts', data[0].image_url);
    return { error: null };
  };

  /** The picture behind a deleted row. Its link would stay open otherwise. */
  const removeOwnPhoto = async (bucket: 'travel-posts' | 'check-in-photos', url: string | null) => {
    const path = url?.split(`/${bucket}/`)[1]?.split('?')[0];
    if (!path || !profile || !path.startsWith(`${profile.id}/`)) return;
    await supabase.storage.from(bucket).remove([path, smallCopy(path)]).catch(() => {});
  };

  const loadUserPosts = async (userId: string, before?: number) => {
    let query = supabase
      .from('travel_posts')
      .select('id,user_id,image_url,caption,destination_id,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(POSTS_PAGE);
    if (before) query = query.lt('created_at', new Date(before).toISOString());
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map(mapPostRow);
  };

  const loadPost = async (postId: string): Promise<TravelPost | null> => {
    const { data, error } = await supabase
      .from('travel_posts')
      .select('id,user_id,image_url,caption,destination_id,created_at')
      .eq('id', postId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapPostRow(data) : null;
  };

  // Photos from people the current user follows, newest first, for Home.
  const loadFollowingFeed = async (limit = 6): Promise<FeedPost[]> => {
    if (followingIds.length === 0) return [];
    const { data, error } = await supabase
      .from('travel_posts')
      .select('id,user_id,image_url,caption,destination_id,created_at,author:profiles!travel_posts_user_id_fkey(id,name,username,avatar_url)')
      .in('user_id', followingIds)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as any[])
      .filter((row) => row.author)
      .map((row) => ({
        post: mapPostRow(row),
        author: {
          id: row.author.id,
          name: row.author.name,
          username: row.author.username,
          avatarUrl: row.author.avatar_url,
        },
      }));
  };

  const mapBudgetRow = (row: any): BudgetItem => ({
    id: row.id,
    category: row.category,
    label: row.label,
    amount: Number(row.amount) || 0,
    paidBy: row.paid_by ?? null,
    splitBetween: row.split_between ?? [],
    spentOn: row.spent_on ?? null,
    createdAt: row.created_at ?? null,
  });

  const budgetRow = (item: Partial<NewBudgetItem>) => ({
    category: item.category,
    label: item.label,
    amount: item.amount,
    paid_by: item.paidBy,
    split_between: item.splitBetween,
    spent_on: item.spentOn,
  });

  const mapSettlementRow = (row: any): TripSettlement => ({
    id: row.id,
    fromId: row.from_id,
    toId: row.to_id,
    amount: Number(row.amount) || 0,
  });

  const mapItineraryRow = (row: any): ItineraryItem => ({
    id: row.id,
    day: row.day,
    time: row.time,
    title: row.title,
    note: row.note ?? undefined,
    itemDate: row.item_date ?? null,
    dayNumber: row.day_number ?? null,
    slot: row.slot ?? null,
    addedBy: row.added_by ?? null,
    placeId: row.place_id ?? null,
    kind: row.kind ?? 'place',
    done: row.done ?? false,
  });

  const mapChecklistRow = (row: any): ChecklistItem => ({
    id: row.id,
    group: row.group_name,
    title: row.title,
    assigneeId: row.assignee_id ?? null,
    personId: row.person_id ?? null,
    dueDate: row.due_date ?? null,
    done: row.done,
  });

  const mapPersonRow = (row: any): TripPerson => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    needs: row.needs ?? [],
    addedBy: row.added_by ?? null,
    source: row.source,
  });

  const mapTripRow = (row: any): Trip => {
    const memberIds = Array.from(
      new Set<string>([row.owner_id, ...((row.trip_members ?? []) as any[]).map((m) => m.profile_id)])
    );
    return {
      id: row.id,
      ownerId: row.owner_id,
      title: row.title,
      destination: row.destination,
      coverImage: row.cover_image_url
        ? { uri: row.cover_image_url }
        : findDestinationByName(allDestinations, row.destination)?.image ?? NEUTRAL_COVER,
      startDate: row.start_date,
      endDate: row.end_date,
      memberIds,
      members: [
        ...(row.owner ? [{ profile_id: row.owner_id, role: 'organizer', profile: row.owner }] : []),
        ...((row.trip_members ?? []) as any[]).filter((m) => m.profile && m.profile_id !== row.owner_id),
      ].map((m) => ({ id: m.profile_id, name: m.profile.name, avatarUrl: m.profile.avatar_url ?? null, role: m.role ?? 'member' })),
      budgetTotal: Number(row.budget_total) || 0,
      currency: 'currency' in row ? row.currency : undefined,
      budgetItems: ((row.budget_items ?? []) as any[]).map(mapBudgetRow),
      itinerary: ((row.itinerary_items ?? []) as any[]).map(mapItineraryRow),
      checklist: ((row.trip_checklist ?? []) as any[]).map(mapChecklistRow),
      shareCode: row.share_code,
      travelerType: (row.traveler_type as TravelerType | null) ?? null,
      needs: ((row.needs ?? []) as TripNeed[]),
      datesMode: (row.dates_mode as TripDatesMode) ?? 'exact',
      flexibleMonth: row.flexible_month ?? null,
      flexibleDays: row.flexible_days ?? null,
      isPublished: Boolean(row.is_published),
      webOpen: 'web_open' in row ? row.web_open : undefined,
    };
  };

  const TRIP_SELECT =
    'id,owner_id,title,destination,cover_image_url,start_date,end_date,budget_total,share_code,is_published,' +
    'traveler_type,needs,dates_mode,flexible_month,flexible_days,' +
    'owner:profiles!trips_owner_id_fkey(name,avatar_url),trip_members(profile_id,role,profile:profiles(name,avatar_url)),' +
    'budget_items(id,category,label,amount,paid_by,split_between,spent_on,created_at),' +
    'itinerary_items(id,day,time,title,note,item_date,day_number,slot,added_by,place_id,kind,done),' +
    'trip_checklist(id,group_name,title,assignee_id,due_date,done)';

  // Off when the database doesn't have trips.currency yet (0093), or the
  // people without accounts and the page in the browser (0095).
  const tripCurrencyRef = useRef(true);
  const tripPeopleRef = useRef(true);
  const fetchTrips = async (tripId?: string) => {
    const select = (columns: string) => {
      const query = supabase
        .from('trips')
        .select(columns)
        .order('created_at', { ascending: false })
        // The list keeps one order, whatever was ticked last.
        .order('created_at', { referencedTable: 'trip_checklist' })
        .order('id', { referencedTable: 'trip_checklist' });
      return tripId ? query.eq('id', tripId) : query;
    };
    if (tripPeopleRef.current) {
      const result = await select(`currency,web_open,${TRIP_SELECT.replace('assignee_id,', 'assignee_id,person_id,')}`);
      if (!isMissingColumn(result.error)) return result;
      tripPeopleRef.current = false;
    }
    if (tripCurrencyRef.current) {
      const result = await select(`currency,${TRIP_SELECT}`);
      if (!isMissingColumn(result.error)) return result;
      tripCurrencyRef.current = false;
    }
    return select(TRIP_SELECT);
  };

  // Expenses added offline aren't on the server yet, so a fresh load (or the
  // saved copy after a restart) doesn't have them.
  const pendingTripMutationsRef = useRef<PendingTripMutation[]>([]);
  const syncedWritesRef = useRef(0);
  const withPendingWrites = (list: Trip[]): Trip[] =>
    list.map((loaded) => {
      const ticks = pendingTripMutationsRef.current.flatMap((m) =>
        m.kind === 'toggleChecklist' && m.tripId === loaded.id ? [m] : []
      );
      const trip =
        ticks.length > 0
          ? {
              ...loaded,
              checklist: loaded.checklist.map((c) => ({ ...c, done: ticks.find((m) => m.itemId === c.id)?.done ?? c.done })),
            }
          : loaded;
      const missing = pendingTripMutationsRef.current.flatMap((m) =>
        m.kind === 'addBudgetItem' && m.tripId === trip.id && !trip.budgetItems.some((b) => b.id === m.tempId)
          ? [{ id: m.tempId, ...m.item }]
          : []
      );
      return missing.length > 0 ? { ...trip, budgetItems: [...trip.budgetItems, ...missing] } : trip;
    });

  const PERSON_COLUMNS = 'id,trip_id,name,kind,needs,added_by,source';
  /** For every trip, or for one. Null when they couldn't be loaded. */
  const fetchTripPeople = async (tripId?: string) => {
    if (!tripPeopleRef.current) return null;
    const people = supabase.from('trip_people').select(PERSON_COLUMNS).order('created_at');
    const former = supabase.from('trip_former_members').select('id,trip_id');
    const [peopleResult, formerResult] = await Promise.all(
      tripId ? [people.eq('trip_id', tripId), former.eq('trip_id', tripId)] : [people, former]
    );
    if (peopleResult.error || formerResult.error) return null;
    const peopleRows = peopleResult.data as any[];
    const formerRows = formerResult.data as any[];
    return (id: string): Pick<Trip, 'people' | 'formerMemberIds'> => ({
      people: peopleRows.filter((row) => row.trip_id === id).map(mapPersonRow),
      formerMemberIds: formerRows.filter((row) => row.trip_id === id).map((row) => row.id),
    });
  };

  const tripsCacheKey = (userId: string) => `yalla-nsafer:trips-cache:${userId}`;
  // Tracks which profile's trips have actually finished loading (success or
  // offline-fallback), so the persist effect below can't fire on the brief
  // transient render where `profile` has just resolved but `tripsLoading` is
  // still a stale `false` left over from an earlier early-return — which would
  // otherwise overwrite the real offline cache with an empty array.
  const tripsLoadedForRef = useRef<string | null>(null);

  const coordinateOfTrip = (trip: Trip) => {
    const city = findDestinationByName(allDestinations, trip.destination);
    return city?.latitude != null && city.longitude != null ? { latitude: city.latitude, longitude: city.longitude, country: city.country } : null;
  };

  const refreshReminders = async () => {
    if (!profile) return;
    const flightsOf = async (trip: Trip) =>
      (await tripDocumentsAnywhere(profile.id, trip.id))?.filter((d) => d.kind === 'flight') ?? null;
    await refreshTripReminders(trips, coordinateOfTrip, flightsOf).catch(() => {});
    await refreshDocumentReminders(personalDocuments, tripsAbroad(trips, allDestinations)).catch(() => {});
    await refreshScheduleReminders(trips).catch(() => {});
  };

  // Every way a schedule changes ends up here: this person's edits, the others',
  // new dates, and a trip that is gone.
  useEffect(() => {
    if (!profile || tripsLoadedForRef.current !== profile.id) return;
    refreshScheduleReminders(trips).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, trips]);

  useEffect(() => {
    // Not from an empty list that is only still loading.
    if (!profile || !answeredListsRef.current.has('documents')) return;
    refreshDocumentReminders(personalDocuments, tripsAbroad(trips, allDestinations)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, personalDocuments, trips]);

  /** Every trip, or one, with its people and what was paid back. Throws when they didn't load. */
  const readTrips = async (tripId?: string): Promise<Trip[]> => {
    while (true) {
      // A write that landed while the list was loading may be missing from it.
      const writesSeen = syncedWritesRef.current;
      const settlementRows = supabase.from('trip_settlements').select('id,trip_id,from_id,to_id,amount').order('created_at');
      const [result, paid, peopleOf] = await Promise.all([
        fetchTrips(tripId),
        tripId ? settlementRows.eq('trip_id', tripId) : settlementRows,
        fetchTripPeople(tripId),
      ]);
      if (result.error) throw result.error;
      if (writesSeen !== syncedWritesRef.current) continue;
      return ((result.data ?? []) as any[]).map((row) => {
        const trip = { ...mapTripRow(row), settlements: paid.error ? undefined : paid.data.filter((s) => s.trip_id === row.id).map(mapSettlementRow) };
        if (peopleOf) return { ...trip, ...peopleOf(trip.id) };
        // Without them the sums would change, so the last ones known stay.
        const known = tripsRef.current.find((t) => t.id === trip.id);
        return trip.webOpen === undefined ? trip : { ...trip, people: known?.people, formerMemberIds: known?.formerMemberIds };
      });
    }
  };

  const refreshTrip = async (tripId: string): Promise<Trip | null> => {
    if (!profile || tripsLoadedForRef.current !== profile.id) return null;
    // An expense still on the phone counts in what people owe.
    await Promise.race([flushPendingMutations(), new Promise((resolve) => setTimeout(resolve, 4000))]);
    try {
      const [trip] = withPendingWrites(await readTrips(tripId));
      if (currentUserRef.current !== profile.id) return null;
      if (!trip) {
        // Deleted, or this person was taken out of it: the whole list says so.
        await loadTrips({ quiet: true });
        return null;
      }
      setTrips((prev) => prev.map((t) => (t.id === tripId ? trip : t)));
      // The connection is back, so the rest can be read again too.
      if (tripsOffline) loadTrips({ quiet: true });
      return trip;
    } catch {
      setTripsOffline(true);
      return null;
    }
  };

  // What is on screen stays there while it loads again, and when that fails.
  // `quiet` also doesn't say that it failed.
  const loadTrips = async ({ quiet = false }: { quiet?: boolean } = {}) => {
    if (!profile) {
      tripsLoadedForRef.current = null;
      setTrips([]);
      setTripsLoading(false);
      setTripsOffline(false);
      setTripsFailed(false);
      return;
    }
    const loadedBefore = tripsLoadedForRef.current === profile.id;
    if (quiet && !loadedBefore) return;
    if (!loadedBefore) setTripsLoading(true);
    const showSavedCopy = async () => {
      try {
        const raw = await AsyncStorage.getItem(tripsCacheKey(profile.id));
        if (!raw || answered) return;
        setTrips(withPendingWrites(JSON.parse(raw)));
        setTripsOffline(true);
        setTripsFailed(false);
        setTripsLoading(false);
        tripsLoadedForRef.current = profile.id;
      } catch {
        // corrupt cache: leave trips as they were
      }
    };
    let answered = false;
    // Without a connection the request can take half a minute to give up.
    const slow = loadedBefore ? null : setTimeout(showSavedCopy, 3000);
    try {
      const loaded = await readTrips();
      answered = true;
      // Signed out, or into another account, while this was loading.
      if (currentUserRef.current !== profile.id) return;
      setTrips(withPendingWrites(loaded));
      setTripsFailed(false);
      setTripsOffline(false);
      refreshTripReminders(loaded, coordinateOfTrip).catch(() => {});
      keepDocumentsOnlyOf(profile.id, loaded.map((t) => t.id));
      tripsLoadedForRef.current = profile.id;
      flushPendingMutations();
    } catch {
      // Network/Supabase unavailable — fall back to the last offline-saved copy
      // (SPEC §22.2: the trip schedule stays viewable without internet).
      if (quiet || currentUserRef.current !== profile.id) return;
      if (tripsLoadedForRef.current === profile.id) setTripsOffline(true);
      else await showSavedCopy();
      setTripsFailed(tripsLoadedForRef.current !== profile.id);
    } finally {
      if (slow) clearTimeout(slow);
      setTripsLoading(false);
    }
  };

  useEffect(() => {
    if (!profile || tripsLoading || tripsOffline) return;
    if (tripsLoadedForRef.current !== profile.id) return;
    // Keep the offline copy in sync with every local change (not just a fresh
    // fetch), so a trip created/edited while online is still there if the
    // network drops right after — not just whatever the last full reload saw.
    saveForAccount(profile.id, tripsCacheKey(profile.id), JSON.stringify(trips)).catch(() => {});
  }, [trips, tripsLoading, tripsOffline, profile?.id]);

  const pendingMutationsKey = (userId: string) => `yalla-nsafer:pending-trip-writes:${userId}`;
  // Every write waits here while it's being sent. Only one still here after a
  // few seconds is worth telling the user about.
  const [pendingTripWritesCount, setPendingTripWritesCount] = useState(0);
  useEffect(() => {
    const count = pendingTripMutations.length;
    const timer = setTimeout(() => setPendingTripWritesCount(count), count === 0 ? 0 : 4000);
    return () => clearTimeout(timer);
  }, [pendingTripMutations.length]);

  const pendingMutationsLoadedForRef = useRef<string | null>(null);

  const changePendingMutations = (change: (prev: PendingTripMutation[]) => PendingTripMutation[]) => {
    const next = change(pendingTripMutationsRef.current);
    pendingTripMutationsRef.current = next;
    setPendingTripMutations(next);
    const userId = pendingMutationsLoadedForRef.current;
    if (userId) saveForAccount(userId, pendingMutationsKey(userId), JSON.stringify(next)).catch(() => {});
  };

  useEffect(() => {
    pendingMutationsLoadedForRef.current = null;
    pendingTripMutationsRef.current = [];
    setPendingTripMutations([]);
    if (!profile) return;
    const userId = profile.id;
    let cancelled = false;
    (async () => {
      let saved: PendingTripMutation[] = [];
      try {
        const raw = await AsyncStorage.getItem(pendingMutationsKey(userId));
        if (raw) saved = JSON.parse(raw) ?? [];
      } catch {
        // unreadable queue: nothing to replay
      }
      if (cancelled) return;
      pendingMutationsLoadedForRef.current = userId;
      if (saved.length === 0 && pendingTripMutationsRef.current.length === 0) return;
      changePendingMutations((prev) => [...saved, ...prev]);
      setTrips(withPendingWrites);
      // Otherwise the trips are still loading, and that sends the queue when done.
      if (tripsLoadedForRef.current === userId) flushPendingMutations();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const queuePendingMutation = (mutation: DistributiveOmit<PendingTripMutation, 'id'>) => {
    changePendingMutations((prev) => [...prev, { ...mutation, id: uid('pending') } as PendingTripMutation]);
  };

  // Sends the waiting writes in order: right after each one is made, once a
  // trips reload succeeds, and when the app comes back to the foreground.
  const flushRef = useRef<Promise<void> | null>(null);
  // Adds whose screen is still waiting to hear whether they were refused.
  const watchedAddsRef = useRef(new Map<string, boolean>());
  const flushPendingMutations = (): Promise<void> => {
    // Two at once would send the same write twice. The one running picks up
    // anything added meanwhile.
    if (!flushRef.current) flushRef.current = sendPendingMutations();
    return flushRef.current;
  };
  const sendPendingMutations = async () => {
    await Promise.resolve();
    const tried = new Set<string>();
    let refusedExpense = false;
    let refusedTick = false;
    try {
      while (true) {
        const mutation = pendingTripMutationsRef.current.find((m) => !tried.has(m.id));
        if (!mutation) break;
        tried.add(mutation.id);
        // Only ever as the person who made it.
        const { data: auth } = await supabase.auth.getSession();
        if (!auth.session || auth.session.user.id !== pendingMutationsLoadedForRef.current) break;
        const waiting = () => pendingTripMutationsRef.current.some((m) => m.id === mutation.id);
        if (!waiting()) continue;
        let error: { code?: string } | null;
        // The database refuses a tick by changing nothing.
        let untouched = false;
        if (mutation.kind === 'toggleChecklist') {
          const ticked = await supabase.from('trip_checklist').update({ done: mutation.done }).eq('id', mutation.itemId).select('id');
          error = ticked.error;
          untouched = !error && !ticked.data?.length;
        } else {
          ({ error } = await supabase.from('budget_items').insert({
            // The id is made on the phone, so sending it again after a lost
            // reply can't add the expense twice.
            ...(UUID_RE.test(mutation.tempId) ? { id: mutation.tempId } : null),
            trip_id: mutation.tripId,
            ...budgetRow(mutation.item),
          }));
          // It arrived before, and may have been edited since.
          if (error?.code === '23505') ({ error } = await supabase.from('budget_items').update(budgetRow(mutation.item)).eq('id', mutation.tempId));
        }
        if (error && !isRefused(error)) {
          // No code means no connection: the rest would fail the same way.
          if (!error.code) break;
          continue;
        }
        if (!error && !untouched) syncedWritesRef.current += 1;
        // Removed or tapped again while it was being sent.
        if (!waiting()) continue;
        changePendingMutations((prev) => prev.filter((m) => m.id !== mutation.id));
        if (!error && !untouched) continue;
        if (mutation.kind === 'toggleChecklist') {
          refusedTick = true;
          updateTripLocal(mutation.tripId, (t) => ({
            ...t,
            checklist: t.checklist.map((c) => (c.id === mutation.itemId ? { ...c, done: !mutation.done } : c)),
          }));
        } else {
          updateTripLocal(mutation.tripId, (t) => ({
            ...t,
            budgetItems: t.budgetItems.filter((b) => b.id !== mutation.tempId),
          }));
          if (watchedAddsRef.current.has(mutation.tempId)) watchedAddsRef.current.set(mutation.tempId, true);
          else refusedExpense = true;
        }
      }
    } finally {
      flushRef.current = null;
    }
    if (refusedExpense) Alert.alert('مصروف ما انحفظ', 'ما عندك صلاحية تضيف على هذي الرحلة.');
    else if (refusedTick) alertRefused();
    if (refusedExpense || refusedTick) loadTrips({ quiet: true });
  };

  // The latest one: the first knows no account when the person signed in after opening.
  const flushNowRef = useRef(flushPendingMutations);
  flushNowRef.current = flushPendingMutations;

  // Back online after opening without a connection.
  useEffect(() => {
    if (tripsOffline || tripsFailed) loadTrips();
    if (listsOffline) loadAccountLists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.access_token]);

  useEffect(() => {
    const subscription = RNAppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') flushNowRef.current();
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The connection coming back isn't announced, so while something waits it is
  // tried again without leaving the app.
  const hasPendingWrites = pendingTripMutations.length > 0;
  useEffect(() => {
    if (!hasPendingWrites) return;
    const timer = setInterval(() => {
      if (RNAppState.currentState === 'active') flushNowRef.current();
    }, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPendingWrites]);

  // What others changed while the app was away: members, codes, dates, unread
  // messages. Only after leaving it, not after a glance at the lock screen.
  useEffect(() => {
    if (!profile) return;
    let away = false;
    const subscription = RNAppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') away = true;
      if (nextState !== 'active' || !away) return;
      away = false;
      loadTrips({ quiet: tripsLoadedForRef.current === profile.id });
      loadNotifications();
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const mirrorTripWindow = (trip: Trip) => {
    if (!profile) return;
    const destination = findDestinationByName(allDestinations, trip.destination);
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) ? trip.startDate : null;
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(trip.endDate) ? trip.endDate : null;
    supabase
      .from('trip_windows')
      .upsert(
        {
          user_id: profile.id,
          local_trip_id: trip.id,
          title: trip.title,
          destination_id: destination?.id ?? null,
          start_date: startDate,
          end_date: endDate,
        },
        { onConflict: 'user_id,local_trip_id' }
      )
      .then(() => {});
  };

  const loadMeetupMatches = async () => {
    if (!profile) {
      setMeetupMatches([]);
      return;
    }
    // A trip that ended has nobody left to meet.
    const { data, error } = await supabase
      .from('trip_windows')
      .select('id,local_trip_id,title,destination_id,start_date,end_date,user_id,user:profiles!trip_windows_user_id_fkey(id,name,username,emoji,color,avatar_url)')
      .gte('end_date', toIsoDate(new Date()));
    if (error) return;
    const rows = ((data ?? []) as any[]).filter((r) => r.user);
    const mine = rows.filter((r) => r.user_id === profile.id && r.destination_id && r.start_date && r.end_date);
    const theirs = rows.filter((r) => r.user_id !== profile.id && r.destination_id && r.start_date && r.end_date);

    const toWindow = (r: any): TripWindow => ({
      id: r.id,
      localTripId: r.local_trip_id,
      title: r.title,
      destinationId: r.destination_id,
      startDate: r.start_date,
      endDate: r.end_date,
    });

    const matches: MeetupMatch[] = [];
    mine.forEach((myRow) => {
      theirs.forEach((theirRow) => {
        if (myRow.destination_id !== theirRow.destination_id) return;
        const overlap = myRow.start_date <= theirRow.end_date && theirRow.start_date <= myRow.end_date;
        if (!overlap) return;
        matches.push({
          user: mapProfileToFriend(theirRow.user),
          destinationId: myRow.destination_id,
          myTrip: toWindow(myRow),
          theirTrip: toWindow(theirRow),
        });
      });
    });
    // Each person once, whoever travels first at the top.
    matches.sort((a, b) => (a.theirTrip.startDate ?? '').localeCompare(b.theirTrip.startDate ?? ''));
    setMeetupMatches(matches.filter((m, i) => matches.findIndex((other) => other.user.id === m.user.id) === i));
  };

  // The documents have reminders of their own, whichever screen is open.
  const wantedListsRef = useRef(new Set<ListName>(['documents']));
  // The account the lists were started for: before that, one is only noted down.
  const listsForRef = useRef<string | null | undefined>(undefined);
  const loadList = async (list: ListName) => {
    if (listsForRef.current !== (profile?.id ?? null)) return;
    const loaders: Record<ListName, () => Promise<void>> = {
      friends: loadFriends,
      requests: loadFriendRequests,
      blocked: loadBlocked,
      visited: loadVisitedPlaces,
      saved: loadUserLists,
      savedPlaces: syncSavedPlaces,
      documents: loadPersonalDocuments,
      notifications: loadNotifications,
      checkIns: loadMyCheckIns,
      follows: loadFollowing,
      followers: loadFollowersCount,
      posts: loadMyPosts,
      meetups: loadMeetupMatches,
      communities: loadCommunities,
      communityRequests: loadCommunityRequests,
    };
    await loaders[list]();
  };
  const loadListRef = useRef(loadList);
  loadListRef.current = loadList;
  const needList = useCallback((list: ListName) => {
    if (wantedListsRef.current.has(list)) return;
    wantedListsRef.current.add(list);
    void loadListRef.current(list);
  }, []);

  const loadAccountLists = () => Promise.all([...wantedListsRef.current].map(loadList));

  const reloadAll = async () => {
    if (!profile) return;
    await Promise.all([loadAccountLists(), loadTrips({ quiet: tripsLoadedForRef.current === profile.id })]);
  };

  // Back online: the phone returns to the app, or the session renews.
  useEffect(() => {
    if (!listsOffline || !profile) return;
    const sub = RNAppState.addEventListener('change', (state) => {
      if (state === 'active') loadAccountLists();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listsOffline, profile?.id]);

  useEffect(() => {
    if (!profile || accountCopyForRef.current !== profile.id) return;
    const copy = {
      friends,
      checkIns: myCheckIns,
      blocked: blockedUserIds,
      stamps: visitedStamps,
      visited: manualVisitedPlaces,
      favorites: favoriteDestinationIds,
      loyalty: loyaltyMemberships,
      wishlist,
      documents: personalDocuments,
      notifications: notifications.slice(0, 50),
      incoming: incomingRequests,
      outgoing: outgoingRequests,
      posts: myPosts.slice(0, 60),
      following: followingIds,
      followers: followersCount,
      communities,
    };
    saveForAccount(profile.id, accountCopyKey(profile.id), JSON.stringify(copy)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    friends,
    myCheckIns,
    blockedUserIds,
    visitedStamps,
    manualVisitedPlaces,
    favoriteDestinationIds,
    loyaltyMemberships,
    wishlist,
    personalDocuments,
    notifications,
    incomingRequests,
    outgoingRequests,
    myPosts,
    followingIds,
    followersCount,
    communities,
  ]);

  const currentUserRef = useRef<string | null>(null);
  useEffect(() => {
    currentUserRef.current = profile?.id ?? null;
    accountCopyForRef.current = null;
    answeredListsRef.current = new Set();
    failedListsRef.current.clear();
    setListsOffline(false);
    setNotificationsState('loading');
    // Signed in, and the account's details are on their way.
    if (!profile && session) return;
    listsForRef.current = profile?.id ?? null;
    if (profile) showAccountCopy(profile.id);
    void loadAccountLists();
    if (profile) logEvent('app_opened');
    if (profile) refreshPushToken(profile.id).catch(() => {});
    if (profile) clearLeftoverFiles().catch(() => {});
    loadTrips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  // Runs once per device after hydration (so legacyLocalListsRef has had a
  // chance to be populated) for whichever profile is first signed in — see
  // migrateLegacyLocalListsIfNeeded for why this isn't retried indefinitely.
  useEffect(() => {
    if (!hydrated || !profile) return;
    migrateLegacyLocalListsIfNeeded(profile.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, profile?.id]);

  useEffect(() => {
    if (!profile) return;
    const channel = supabase
      .channel(uniqueTopic(`notifications-${profile.id}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        (payload) => {
          const row = mapNotificationRow(payload.new);
          // A chat keeps one unread alert: the server removed the one before it.
          const isSame = (n: AppNotification) =>
            n.type === row.type && !n.read && ALERT_KEYS[row.type]!.every((key) => n.data?.[key] === row.data?.[key]);
          setNotifications((prev) =>
            prev.some((n) => n.id === row.id) ? prev : [row, ...(ALERT_KEYS[row.type] ? prev.filter((n) => !isSame(n)) : prev)]
          );
          if (row.type === 'trip_joined' || row.type === 'trip_added') loadTrips({ quiet: true });
          if (row.type === 'friend_request' || row.type === 'friend_request_accepted') void loadListRef.current('requests');
          if (row.type === 'friend_request_accepted') void loadListRef.current('friends');
        }
      )
      .subscribe(
        onReturn(() => {
          for (const list of ['notifications', 'requests', 'friends'] as const) void loadListRef.current(list);
        })
      );
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const addFriend = async (username: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const handle = username.trim().toLowerCase().replace(/^@/, '');
    if (!handle) return { error: 'اكتب اسم المستخدم' };
    if (handle === profile.username) return { error: 'ما تقدر تضيف نفسك' };

    const { data: found, error: lookupError } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', handle)
      .maybeSingle();
    if (lookupError) return { error: 'ما قدرنا نبحث، حاول مرة ثانية' };
    if (!found) return { error: 'ما فيه مستخدم بهذا الاسم' };

    const alreadyFriend = friends.some((f) => f.username === handle);
    if (alreadyFriend) return { error: 'هذا الشخص بالفعل في قائمة أصدقائك' };
    if (outgoingRequests.some((f) => f.id === found.id)) return { error: 'سبق أرسلت له طلب صداقة' };

    const { data: blockRows } = await supabase
      .from('blocked_users')
      .select('blocker_id,blocked_id')
      .or(
        `and(blocker_id.eq.${profile.id},blocked_id.eq.${found.id}),and(blocker_id.eq.${found.id},blocked_id.eq.${profile.id})`
      );
    if (blockRows && blockRows.length > 0) return { error: 'ما تقدر تضيف هذا المستخدم' };

    // If they already sent me a request, accepting it is more natural than
    // sending a second one that would just sit next to theirs.
    const reverseRequest = incomingRequests.some((f) => f.id === found.id);
    if (reverseRequest) {
      return acceptFriendRequest(found.id);
    }

    const { error: insertError } = await supabase
      .from('friend_requests')
      .insert({ sender_id: profile.id, recipient_id: found.id });
    if (insertError) {
      if (insertError.code === '23505') return { error: 'سبق أرسلت له طلب صداقة' };
      return { error: 'ما قدرنا نرسل الطلب، حاول مرة ثانية' };
    }

    await loadFriendRequests();
    logEvent('friend_request_sent', { recipientId: found.id });
    return { error: null };
  };

  const acceptFriendRequest = async (requesterId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error: insertError } = await supabase
      .from('friendships')
      .insert({ user_id: requesterId, friend_id: profile.id });
    // Already friends: accepted a moment ago, or on another phone.
    if (insertError && insertError.code !== '23505') return { error: 'ما قدرنا نقبل الطلب، حاول مرة ثانية' };
    await supabase
      .from('friend_requests')
      .delete()
      .eq('sender_id', requesterId)
      .eq('recipient_id', profile.id);
    await Promise.all([loadFriends(), loadFriendRequests(), followUser(requesterId)]);
    logEvent('friend_request_accepted', { requesterId });
    return { error: null };
  };

  const declineFriendRequest = async (requesterId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase
      .from('friend_requests')
      .delete()
      .eq('sender_id', requesterId)
      .eq('recipient_id', profile.id);
    if (error) return { error: 'ما قدرنا نحذف الطلب، حاول مرة ثانية' };
    setIncomingRequests((prev) => prev.filter((f) => f.id !== requesterId));
    return { error: null };
  };

  const cancelFriendRequest = async (recipientId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase
      .from('friend_requests')
      .delete()
      .eq('sender_id', profile.id)
      .eq('recipient_id', recipientId);
    if (error) return { error: 'ما قدرنا نلغي الطلب، حاول مرة ثانية' };
    setOutgoingRequests((prev) => prev.filter((f) => f.id !== recipientId));
    return { error: null };
  };

  const removeFriend = async (friendId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase
      .from('friendships')
      .delete()
      .or(
        `and(user_id.eq.${profile.id},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${profile.id})`
      );
    if (error) return { error: 'ما قدرنا نلغي الصداقة، حاول مرة ثانية' };
    setFriends((prev) => prev.filter((f) => f.id !== friendId));
    return { error: null };
  };

  const blockUser = async (friendId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    stopSharingWhen((share) => share.friendId === friendId);
    const { error } = await supabase
      .from('blocked_users')
      .insert({ blocker_id: profile.id, blocked_id: friendId });
    if (error) return { error: 'ما قدرنا نحظره، حاول مرة ثانية' };
    await supabase
      .from('friendships')
      .delete()
      .or(
        `and(user_id.eq.${profile.id},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${profile.id})`
      );
    await supabase.rpc('unfollow_both_directions', { p_other_id: friendId });
    setFriends((prev) => prev.filter((f) => f.id !== friendId));
    setIncomingRequests((prev) => prev.filter((r) => r.id !== friendId));
    setOutgoingRequests((prev) => prev.filter((r) => r.id !== friendId));
    setFollowingIds((prev) => prev.filter((id) => id !== friendId));
    setBlockedUserIds((prev) => (prev.includes(friendId) ? prev : [...prev, friendId]));
    return { error: null };
  };

  const unblockUser = async (userId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase
      .from('blocked_users')
      .delete()
      .eq('blocker_id', profile.id)
      .eq('blocked_id', userId);
    if (error) return { error: 'ما قدرنا نلغي الحظر، حاول مرة ثانية' };
    setBlockedUserIds((prev) => prev.filter((id) => id !== userId));
    return { error: null };
  };

  const updateTripLocal = (tripId: string, updater: (trip: Trip) => Trip) => {
    // A list being loaded right now was read before this change.
    syncedWritesRef.current += 1;
    setTrips((prev) => prev.map((trip) => (trip.id === tripId ? updater(trip) : trip)));
  };

  const createTrip = async (input: NewTripInput): Promise<Trip | null> => {
    if (!profile) return null;
    const uri = (input.coverImage as { uri?: string } | undefined)?.uri;
    // Pictures that come with the app are found again by the city's name. A
    // photo someone put on their own trip goes when that trip does.
    const coverUri = uri?.startsWith('http') && !uri.includes('/covers/') ? uri : null;
    const { data, error } = await insertOnce(
      'trips',
      {
        owner_id: profile.id,
        title: input.title,
        destination: input.destination,
        cover_image_url: coverUri,
        start_date: input.startDate,
        end_date: input.endDate,
        budget_total: input.budgetTotal,
        currency: phoneCurrency.code,
        traveler_type: input.travelerType,
        needs: input.needs,
        dates_mode: input.datesMode,
        flexible_month: input.flexibleMonth,
        flexible_days: input.flexibleDays,
      },
      'id,owner_id,title,destination,cover_image_url,start_date,end_date,budget_total,currency,share_code,traveler_type,needs,dates_mode,flexible_month,flexible_days'
    );
    if (error || !data) return null;

    let memberIds = input.memberIds.filter((id) => id !== profile.id);
    if (memberIds.length > 0) {
      const { error: membersError } = await supabase
        .from('trip_members')
        .insert(memberIds.map((id) => ({ trip_id: data.id, profile_id: id })));
      // One insert, so either all of them joined or none did.
      if (membersError) {
        memberIds = [];
        Alert.alert('انحفظت الرحلة بدون أصدقائك', 'ما قدرنا نضيفهم. ادعهم من صفحة الرحلة.');
      }
    }

    const trip: Trip = {
      ...mapTripRow({
        ...data,
        ...(tripPeopleRef.current ? { web_open: false } : null),
        owner: { name: profile.name, avatar_url: profile.avatarUrl },
        trip_members: memberIds.map((id) => {
          const friend = friends.find((f) => f.id === id);
          return { profile_id: id, profile: friend && { name: friend.name, avatar_url: friend.avatarUrl } };
        }),
        budget_items: [],
        itinerary_items: [],
        trip_checklist: [],
      }),
      settlements: [],
    };
    // A list being loaded right now doesn't have it.
    syncedWritesRef.current += 1;
    setTrips((prev) => [trip, ...prev]);
    mirrorTripWindow(trip);
    logEvent('trip_created', { tripId: trip.id });
    maybeRequestPushPermission(profile.id, 'أنشأت رحلة جديدة. فعّل الإشعارات عشان نذكّرك بتحديثات رحلتك ورسائل أعضائها.');
    return trip;
  };

  /** A place this phone knows and the server doesn't is written by name only, and the others keep their pages. */
  const insertItinerary = async <Row extends { place_id: string | null }>(rows: Row[]) => {
    const { error } = await supabase.from('itinerary_items').insert(rows);
    if (error?.code !== '23503') return error;
    const ids = rows.flatMap((row) => row.place_id ?? []);
    const { data } = await supabase.from('places').select('id').in('id', ids);
    const known = new Set((data ?? []).map((place) => place.id as string));
    const named = rows.map((row) => (row.place_id && known.has(row.place_id) ? row : { ...row, place_id: null }));
    return (await supabase.from('itinerary_items').insert(named)).error;
  };

  const createPlannedTrip = async (plan: TripPlan, startDate: string | null): Promise<Trip | null> => {
    const trip = await createTrip({
      title: plan.title,
      destination: plan.destination,
      coverImage: plan.coverImage,
      startDate: startDate ?? '—',
      endDate: startDate ? dateAfter(startDate, Math.max(plan.days, 1) - 1) : '—',
      memberIds: plan.memberIds ?? [],
      budgetTotal: 0,
      travelerType: plan.travelerType ?? null,
      needs: plan.needs ?? [],
      datesMode: 'exact',
      flexibleMonth: null,
      flexibleDays: null,
    });
    if (!trip || !profile) return trip;
    const rows = plan.items.map((item) => {
      const itemDate = startDate && item.dayNumber ? dateAfter(startDate, item.dayNumber - 1) : null;
      const dayNumber = itemDate ? null : item.dayNumber ?? null;
      return {
        id: Crypto.randomUUID() as string,
        trip_id: trip.id,
        day: itemDayName(itemDate, dayNumber),
        item_date: itemDate,
        day_number: dayNumber,
        time: writtenTime(item.time, item.slot),
        title: item.title,
        slot: item.slot,
        added_by: profile.id,
        place_id: item.placeId,
        kind: item.kind,
      };
    });
    const tasks = (plan.checklist ?? []).map((task) => ({
      id: Crypto.randomUUID() as string,
      trip_id: trip.id,
      group_name: task.group,
      title: task.title,
      done: false,
    }));
    const isIn = (error: { code?: string } | null) => !error || error.code === '23505';
    // All of them at once, so the schedule is either whole or not there.
    const addSchedule = async () => {
      let error = rows.length > 0 ? await insertItinerary(rows) : null;
      if (isIn(error) && tasks.length > 0) ({ error } = await supabase.from('trip_checklist').insert(tasks));
      if (!isIn(error)) {
        Alert.alert('انحفظت الرحلة بدون جدولها', 'تأكد من الاتصال ونضيفه لك.', [
          { text: 'بعدين', style: 'cancel' },
          { text: 'أضف الجدول', onPress: () => void addSchedule() },
        ]);
        return;
      }
      updateTripLocal(trip.id, (t) => ({
        ...t,
        itinerary: rows.reduce((list, row) => withItem(list, mapItineraryRow(row)), t.itinerary),
        checklist: tasks.reduce((list, row) => withItem(list, mapChecklistRow(row)), t.checklist),
      }));
    };
    await addSchedule();
    return trip;
  };

  /** A numbered day of a plan, on its date. The database does the same. */
  const putOnDate = (item: ItineraryItem, startDate: string): ItineraryItem => {
    if (item.itemDate || !item.dayNumber) return item;
    const itemDate = dateAfter(startDate, item.dayNumber - 1);
    return { ...item, itemDate, day: itemDayName(itemDate), dayNumber: null };
  };

  const confirmTripDates = async (tripId: string, startDate: string, endDate: string): Promise<{ error: string | null }> => {
    const { data, error } = await supabase
      .from('trips')
      .update({ start_date: startDate, end_date: endDate, dates_mode: 'exact' })
      .eq('id', tripId)
      .select('id');
    if (error || !data?.length) return { error: 'ما قدرنا نحفظ التواريخ. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({ ...t, startDate, endDate, datesMode: 'exact', itinerary: t.itinerary.map((i) => putOnDate(i, startDate)) }));
    const trip = trips.find((t) => t.id === tripId);
    if (trip) mirrorTripWindow({ ...trip, startDate, endDate });
    return { error: null };
  };

  const moveTripDates = async (
    tripId: string,
    startDate: string,
    endDate: string,
    days: number
  ): Promise<{ error: string | null }> => {
    const trip = trips.find((t) => t.id === tripId);
    if (!trip) return { error: 'ما قدرنا نحفظ التواريخ. حاول مرة ثانية.' };
    const { error } = await supabase.rpc('shift_trip_schedule', {
      _trip_id: tripId,
      _start_date: startDate,
      _end_date: endDate,
      _days: days,
    });
    if (error) return { error: 'ما قدرنا نحفظ التواريخ. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({
      ...t,
      startDate,
      endDate,
      datesMode: 'exact',
      itinerary: t.itinerary.map((i) => putOnDate(moveItemDay(i, days), startDate)),
      checklist: t.checklist.map((c) => (c.dueDate && !c.done ? { ...c, dueDate: dateAfter(c.dueDate, days) } : c)),
    }));
    mirrorTripWindow({ ...trip, startDate, endDate });
    // The others may have changed the schedule since this phone last read it.
    loadTrips({ quiet: true });
    return { error: null };
  };

  const updateTripBudget = async (tripId: string, budgetTotal: number): Promise<{ error: string | null }> => {
    const { data, error } = await supabase.from('trips').update({ budget_total: budgetTotal }).eq('id', tripId).select('id');
    if (error || !data?.length) return { error: 'ما قدرنا نحفظ الميزانية. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({ ...t, budgetTotal }));
    return { error: null };
  };

  const updateTripCurrency = async (tripId: string, code: string): Promise<{ error: string | null }> => {
    const { data, error } = await supabase.from('trips').update({ currency: code }).eq('id', tripId).select('id');
    if (error || !data?.length) return { error: 'ما قدرنا نحفظ العملة. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({ ...t, currency: code }));
    return { error: null };
  };

  const updateTripLength = async (tripId: string, days: number): Promise<{ error: string | null }> => {
    const { data, error } = await supabase.from('trips').update({ flexible_days: days }).eq('id', tripId).select('id');
    if (error || !data?.length) return { error: 'ما قدرنا نحفظ عدد الأيام. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({ ...t, flexibleDays: days }));
    return { error: null };
  };

  const updateTripInfo = async (
    tripId: string,
    { title, destination, photo }: { title: string; destination: string; photo?: ImagePickerAsset | null }
  ): Promise<{ error: string | null }> => {
    const trip = trips.find((t) => t.id === tripId);
    if (!profile || !trip) return { error: 'سجّل دخولك أولاً' };
    const change: { title: string; destination: string; cover_image_url?: string | null } = { title, destination };
    const usedCityPhoto = !(trip.coverImage as { uri?: string }).uri?.includes('/covers/');
    if (photo) {
      try {
        change.cover_image_url = await uploadTripCover(profile.id, tripId, photo);
      } catch {
        return { error: 'ما قدرنا نرفع الصورة. تأكد من الاتصال وحاول مرة ثانية.' };
      }
    } else if (photo === null || (usedCityPhoto && destination !== trip.destination)) {
      const uri = (findDestinationByName(allDestinations, destination)?.image as { uri?: string } | undefined)?.uri;
      change.cover_image_url = uri?.startsWith('http') ? uri : null;
    }
    const { data, error } = await supabase.from('trips').update(change).eq('id', tripId).select('id,cover_image_url');
    if (error || !data?.length) return { error: 'ما قدرنا نحفظ التعديل. تأكد من الاتصال وحاول مرة ثانية.' };
    const coverImage = data[0].cover_image_url
      ? { uri: data[0].cover_image_url as string }
      : findDestinationByName(allDestinations, destination)?.image ?? NEUTRAL_COVER;
    updateTripLocal(tripId, (t) => ({ ...t, title, destination, coverImage }));
    mirrorTripWindow({ ...trip, title, destination });
    return { error: null };
  };

  const deleteTrip = async (tripId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { data, error } = await supabase.from('trips').delete().eq('id', tripId).select('id');
    if (error || !data?.length) return { error: 'ما قدرنا نحذف الرحلة. حاول مرة ثانية.' };
    // Its rows went with it, but not the photos behind them.
    clearLeftoverFiles().catch(() => {});
    removeTripCover(profile.id, tripId).catch(() => {});
    await forgetTrip(tripId);
    return { error: null };
  };

  const leaveTrip = async (tripId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase.from('trip_members').delete().eq('trip_id', tripId).eq('profile_id', profile.id);
    if (error) return { error: 'ما قدرنا نطلعك من الرحلة. حاول مرة ثانية.' };
    await forgetTrip(tripId);
    return { error: null };
  };

  // After deleting or leaving a trip: its reminders, its queued changes and
  // the dates friends see for it all go with it.
  const forgetTrip = async (tripId: string) => {
    // A list being loaded right now would bring it back.
    syncedWritesRef.current += 1;
    if (profile) {
      await supabase.from('trip_windows').delete().eq('user_id', profile.id).eq('local_trip_id', tripId);
    }
    await cancelTripReminders(tripId);
    if (profile) await forgetTripDocuments(profile.id, tripId);
    changePendingMutations((prev) => prev.filter((m) => m.tripId !== tripId));
    setTrips((prev) => prev.filter((t) => t.id !== tripId));
  };

  const publishTrip = async (tripId: string, published: boolean): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { data, error } = await supabase
      .from('trips')
      .update({ is_published: published })
      .eq('id', tripId)
      .eq('owner_id', profile.id)
      .select('id');
    if (error || !data?.length) return { error: published ? 'ما قدرنا ننشر الرحلة. حاول مرة ثانية.' : 'ما قدرنا نلغي النشر. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({ ...t, isPublished: published }));
    return { error: null };
  };

  const copyPublishedTrip = async (tripId: string, startDate: string | null): Promise<{ tripId: string | null; error: string | null }> => {
    const { data: plan, error } = await supabase.rpc('get_published_trip', { _trip_id: tripId });
    if (error) return { tripId: null, error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    if (!plan) return { tripId: null, error: 'يمكن صاحبها ألغى نشرها.' };
    const items = (plan.items as any[]).map((row) => ({
      title: row.title as string,
      time: row.time as string,
      slot: row.slot as ItineraryItem['slot'],
      placeId: row.place_id as string | null,
      kind: row.kind as ItineraryItem['kind'],
      dayNumber: row.day_number as number | null,
    }));
    const newTrip = await createPlannedTrip(
      {
        title: plan.title,
        destination: plan.destination,
        coverImage: plan.cover_image_url
          ? { uri: plan.cover_image_url }
          : findDestinationByName(allDestinations, plan.destination)?.image ?? NEUTRAL_COVER,
        days: planLength(items),
        items,
      },
      startDate
    );
    if (!newTrip) return { tripId: null, error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    logEvent('trip_copied_from_published', { sourceTripId: tripId, tripId: newTrip.id });
    return { tripId: newTrip.id, error: null };
  };

  const duplicateTrip = async (tripId: string, startDate: string | null): Promise<{ trip: Trip; leftOut: number } | null> => {
    const from = trips.find((t) => t.id === tripId);
    if (!from || !profile) return null;
    const others = from.memberIds.filter((id) => id !== profile.id);
    const memberIds = others.filter((id) => friends.some((f) => f.id === id));
    // Bookings belong to the first trip.
    const items = from.itinerary
      .filter((i) => i.kind === 'place' || i.kind === 'note')
      .map((i) => {
        const day = i.itemDate && parseIsoDate(from.startDate) ? daysBetween(from.startDate, i.itemDate) + 1 : i.dayNumber;
        return { ...i, dayNumber: day && day > 0 ? day : null };
      });
    const trip = await createPlannedTrip(
      {
        title: from.title,
        destination: from.destination,
        coverImage: from.coverImage,
        days: parseIsoDate(from.startDate) && parseIsoDate(from.endDate) ? daysBetween(from.startDate, from.endDate) + 1 : planLength(items),
        items,
        checklist: from.checklist,
        memberIds,
        travelerType: from.travelerType,
        needs: from.needs,
      },
      startDate
    );
    return trip && { trip, leftOut: others.length - memberIds.length };
  };

  const TOO_MANY_CODES = 'جربت رموز كثيرة. حاول مرة ثانية بعد ساعة.';

  const joinTripByCode = async (code: string): Promise<{ tripId: string | null; error: string | null }> => {
    if (!profile) return { tripId: null, error: 'سجّل دخولك أولاً' };
    const trimmed = code.trim();
    if (!trimmed) return { tripId: null, error: 'اكتب رمز الدعوة' };
    const { data, error } = await supabase.rpc('join_trip_by_code', { _code: trimmed });
    if (error?.message.includes('too_many_codes')) return { tripId: null, error: TOO_MANY_CODES };
    if (error) return { tripId: null, error: 'ما قدرنا نضيفك للرحلة. تأكد من الاتصال وحاول مرة ثانية.' };
    if (!data) return { tripId: null, error: 'ما لقينا رحلة بهذا الرمز. تأكد منه مع اللي أرسل لك الدعوة.' };
    syncedWritesRef.current += 1;
    await loadTrips();
    logEvent('trip_joined', { tripId: data as string });
    maybeRequestPushPermission(profile.id, 'انضميت لرحلة. فعّل الإشعارات عشان نذكّرك بتحديثات رحلتك ورسائل أعضائها.');
    return { tripId: data as string, error: null };
  };

  const previewTripByCode = async (code: string): Promise<{ preview: TripPreview | null; error: string | null; canRetry?: boolean }> => {
    const trimmed = code.trim();
    if (!trimmed) return { preview: null, error: 'اكتب رمز الدعوة' };
    const { data, error } = await supabase.rpc('preview_trip_by_code', { _code: trimmed });
    if (error?.message.includes('too_many_codes')) return { preview: null, error: TOO_MANY_CODES };
    if (error) return { preview: null, error: 'ما قدرنا ندور على الرحلة. تأكد من الاتصال وحاول مرة ثانية.', canRetry: true };
    const row = Array.isArray(data) ? data[0] : null;
    if (!row) return { preview: null, error: 'ما لقينا رحلة بهذا الرمز. تأكد منه مع اللي أرسل لك الدعوة.' };
    return {
      preview: {
        tripId: row.trip_id,
        title: row.title,
        destination: row.destination,
        coverImageUrl: row.cover_image_url ?? null,
        startDate: row.start_date,
        endDate: row.end_date,
        ownerName: row.owner_name,
        memberNames: row.member_names ?? [],
        memberCount: row.member_count ?? 0,
        itineraryCount: row.itinerary_count ?? 0,
        alreadyMember: !!row.already_member,
      },
      error: null,
    };
  };

  const addMember = async (tripId: string, friendId: string): Promise<{ error: string | null }> => {
    const trip = trips.find((t) => t.id === tripId);
    if (trip?.memberIds.includes(friendId)) return { error: null };
    const { error } = await supabase.from('trip_members').insert({ trip_id: tripId, profile_id: friendId });
    // 23505: they joined in the meantime, by code or through another organizer.
    if (error && error.code !== '23505') return { error: 'ما قدرنا نضيفه. تأكد من الاتصال وحاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({
      ...t,
      memberIds: Array.from(new Set([...t.memberIds, friendId])),
    }));
    return { error: null };
  };

  const addSameGroup = async (fromTripId: string, toTripId: string): Promise<number | null> => {
    const { data, error } = await supabase.rpc('add_same_group', { _from: fromTripId, _to: toTripId });
    let added = typeof data === 'number' ? data : null;
    if (error?.code === 'PGRST202') {
      // Before 0092 only friends can be added.
      const group = trips.find((t) => t.id === fromTripId)?.memberIds ?? [];
      const rows = friends.filter((f) => group.includes(f.id)).map((f) => ({ trip_id: toTripId, profile_id: f.id }));
      const { error: friendsError } = rows.length > 0 ? await supabase.from('trip_members').insert(rows) : { error: null };
      added = friendsError ? null : rows.length;
    }
    if (added) await loadTrips({ quiet: true });
    return added;
  };

  const removeMember = async (tripId: string, memberId: string): Promise<{ error: string | null }> => {
    const { data, error } = await supabase
      .from('trip_members')
      .delete()
      .eq('trip_id', tripId)
      .eq('profile_id', memberId)
      .select('profile_id');
    if (error || !data?.length) return { error: 'ما قدرنا نشيله من الرحلة. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({ ...t, memberIds: t.memberIds.filter((id) => id !== memberId) }));
    // The database changed the code, so the old invite can't bring them back.
    const { data: row } = await supabase.from('trips').select('share_code').eq('id', tripId).maybeSingle();
    if (row?.share_code) updateTripLocal(tripId, (t) => ({ ...t, shareCode: row.share_code }));
    // The family they added went with them.
    if (tripPeopleRef.current) loadTrips({ quiet: true });
    return { error: null };
  };

  const resetTripCode = async (tripId: string): Promise<{ error: string | null }> => {
    const { data, error } = await supabase.rpc('reset_trip_code', { _trip_id: tripId });
    if (error || typeof data !== 'string') return { error: 'ما قدرنا نغيّر الرمز. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({ ...t, shareCode: data }));
    return { error: null };
  };

  const transferTrip = async (tripId: string, memberId: string): Promise<{ error: string | null }> => {
    const { error } = await supabase.rpc('transfer_trip', { _trip_id: tripId, _new_owner: memberId });
    if (error) {
      // Someone else changed the trip since this phone last read it.
      if (error.code) loadTrips({ quiet: true });
      return {
        error: error.message.includes('not_a_member')
          ? 'ما تقدر تسلّم التنظيم لهذا العضو. اختر عضو ثاني.'
          : 'ما قدرنا نسلّم التنظيم. تأكد من الاتصال وحاول مرة ثانية.',
      };
    }
    updateTripLocal(tripId, (t) => ({
      ...t,
      ownerId: memberId,
      memberIds: [memberId, ...t.memberIds.filter((id) => id !== memberId)],
      isPublished: false,
    }));
    return { error: null };
  };

  const setTripWebOpen = async (tripId: string, open: boolean): Promise<{ error: string | null }> => {
    const { data, error } = await supabase.from('trips').update({ web_open: open }).eq('id', tripId).select('id');
    if (error || !data?.length) return { error: 'تأكد من الاتصال وحاول مرة ثانية' };
    updateTripLocal(tripId, (t) => ({ ...t, webOpen: open }));
    return { error: null };
  };

  const saveTripPerson = async (
    tripId: string,
    { id, name, kind, needs }: Pick<TripPerson, 'name' | 'kind' | 'needs'> & { id?: string }
  ): Promise<{ error: string | null }> => {
    const { data, error } = await (id
      ? supabase.from('trip_people').update({ name, kind, needs }).eq('id', id).select(PERSON_COLUMNS).maybeSingle()
      : supabase.from('trip_people').insert({ trip_id: tripId, name, kind, needs }).select(PERSON_COLUMNS).single());
    if (error || !data) {
      if (error?.message.includes('trip_full')) return { error: 'وصلت لأكثر عدد، وهو 30 شخص بدون حساب' };
      // The database says in Arabic what is wrong with a name.
      return { error: error?.message.startsWith('الاسم') ? error.message : 'تأكد من الاتصال وحاول مرة ثانية' };
    }
    const saved = mapPersonRow(data);
    updateTripLocal(tripId, (t) => ({ ...t, people: withItem(t.people ?? [], saved) }));
    return { error: null };
  };

  const removeTripPerson = async (tripId: string, person: TripPerson): Promise<{ error: string | null }> => {
    // Someone from the browser: the invite code changes too, so the link they
    // have doesn't bring them back.
    const { data, error } = await (person.source === 'web'
      ? supabase.rpc('remove_web_guest', { _person_id: person.id })
      : supabase.from('trip_people').delete().eq('id', person.id).select('id'));
    if (error || !data?.length) return { error: 'ما قدرنا نحذفه. حاول مرة ثانية.' };
    updateTripLocal(tripId, (t) => ({
      ...t,
      people: t.people?.filter((p) => p.id !== person.id),
      checklist: t.checklist.map((c) => (c.personId === person.id ? { ...c, personId: null } : c)),
      ...(person.source === 'web' ? { shareCode: data as string } : null),
    }));
    // In the expenses, whoever added them or «عضو سابق» took their place.
    await loadTrips({ quiet: true });
    return { error: null };
  };

  // Shows the expense at once and sends it in the background, so it also works
  // without a connection (SPEC §22.2). False means the database refused it.
  const addBudgetItem = async (tripId: string, item: NewBudgetItem): Promise<boolean> => {
    const id = Crypto.randomUUID();
    updateTripLocal(tripId, (t) => ({ ...t, budgetItems: withItem(t.budgetItems, { id, createdAt: new Date().toISOString(), ...item }) }));
    watchedAddsRef.current.set(id, false);
    queuePendingMutation({ kind: 'addBudgetItem', tripId, tempId: id, item });
    await Promise.race([flushPendingMutations(), new Promise((resolve) => setTimeout(resolve, 4000))]);
    const refused = watchedAddsRef.current.get(id) === true;
    watchedAddsRef.current.delete(id);
    return !refused;
  };

  /** Takes a row off a trip. When someone else removed it first there is nothing
   * to say; when it's refused or didn't arrive, `putBack` runs and says why. */
  const deleteTripRow = async (
    table: 'budget_items' | 'itinerary_items' | 'trip_checklist',
    id: string,
    putBack: () => void
  ) => {
    const { data, error } = await supabase.from(table).delete().eq('id', id).select('id');
    if (!error && data?.length) return;
    if (!error) {
      const left = await supabase.from(table).select('id').eq('id', id);
      if (!left.error && !left.data?.length) return;
    }
    putBack();
    if (error) {
      alertNotSaved();
    } else {
      alertRefused();
      loadTrips({ quiet: true });
    }
  };
  /** Why an edit changed nothing: the row is gone, or this person only views the trip now. */
  const whyNotEdited = async (
    table: 'budget_items' | 'itinerary_items' | 'trip_checklist',
    id: string,
    goneText: string
  ): Promise<EditResult> => {
    const left = await supabase.from(table).select('id').eq('id', id);
    if (left.error) return { error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    loadTrips({ quiet: true });
    return left.data?.length ? { error: 'صرت تشوف الرحلة بس، وما تقدر تعدلها.' } : { error: goneText, gone: true };
  };
  /** Back where it was in the list. */
  const withItemAt = <T extends { id: string }>(list: T[], item: T, index: number): T[] =>
    list.some((i) => i.id === item.id) ? list : [...list.slice(0, index), item, ...list.slice(index)];

  const updateBudgetItem = async (tripId: string, itemId: string, change: Partial<NewBudgetItem>): Promise<EditResult> => {
    const waiting = () => pendingTripMutationsRef.current.some((m) => m.kind === 'addBudgetItem' && m.tempId === itemId);
    const show = (saved: Partial<BudgetItem>) =>
      updateTripLocal(tripId, (t) => ({ ...t, budgetItems: t.budgetItems.map((b) => (b.id === itemId ? { ...b, ...saved } : b)) }));
    if (waiting()) await Promise.race([flushPendingMutations(), new Promise((resolve) => setTimeout(resolve, 4000))]);
    if (waiting()) {
      // Still without a connection: it goes out the way it is now. A new id for
      // the write, so one already on its way doesn't count as this one.
      changePendingMutations((prev) =>
        prev.map((m) => (m.kind === 'addBudgetItem' && m.tempId === itemId ? { ...m, id: uid('pending'), item: { ...m.item, ...change } } : m))
      );
      show(change);
      return { error: null };
    }
    const { data, error } = await supabase.from('budget_items').update(budgetRow(change)).eq('id', itemId).select('*');
    if (error) return { error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    if (!data?.length) return whyNotEdited('budget_items', itemId, 'انحذف المصروف قبل تحفظ.');
    show(mapBudgetRow(data[0]));
    return { error: null };
  };

  const removeBudgetItem = async (tripId: string, itemId: string) => {
    const before = tripsRef.current.find((t) => t.id === tripId)?.budgetItems ?? [];
    const index = before.findIndex((b) => b.id === itemId);
    updateTripLocal(tripId, (t) => ({ ...t, budgetItems: t.budgetItems.filter((b) => b.id !== itemId) }));
    if (pendingTripMutationsRef.current.some((m) => m.kind === 'addBudgetItem' && m.tempId === itemId)) {
      changePendingMutations((prev) => prev.filter((m) => m.kind !== 'addBudgetItem' || m.tempId !== itemId));
      // It may have reached the server without the reply reaching us.
      await flushRef.current;
      if (UUID_RE.test(itemId)) await supabase.from('budget_items').delete().eq('id', itemId);
      return;
    }
    await deleteTripRow('budget_items', itemId, () => {
      if (index >= 0) updateTripLocal(tripId, (t) => ({ ...t, budgetItems: withItemAt(t.budgetItems, before[index], index) }));
    });
  };

  const addSettlement = async (tripId: string, settlement: Omit<TripSettlement, 'id'>): Promise<'saved' | 'changed' | 'failed'> => {
    const { data, error } = await supabase
      .from('trip_settlements')
      .insert({ trip_id: tripId, from_id: settlement.fromId, to_id: settlement.toId, amount: settlement.amount })
      .select()
      .single();
    if (error?.message.includes('more_than_owed')) return 'changed';
    if (error || !data) return 'failed';
    updateTripLocal(tripId, (t) => ({ ...t, settlements: withItem(t.settlements ?? [], mapSettlementRow(data)) }));
    return 'saved';
  };

  const removeSettlement = async (tripId: string, settlementId: string): Promise<boolean> => {
    const { data, error } = await supabase.from('trip_settlements').delete().eq('id', settlementId).select('id');
    if (error || !data?.length) return false;
    updateTripLocal(tripId, (t) => ({ ...t, settlements: t.settlements?.filter((s) => s.id !== settlementId) }));
    return true;
  };

  const itineraryDay = (item: Pick<ItineraryItemChange, 'itemDate' | 'dayNumber'>) => ({
    day: itemDayName(item.itemDate, item.dayNumber),
    item_date: item.itemDate,
    day_number: item.itemDate ? null : item.dayNumber ?? null,
  });
  const itineraryTime = (item: Pick<ItineraryItemChange, 'time' | 'slot'>) => ({ time: writtenTime(item.time, item.slot), slot: item.slot });
  const itineraryRow = (item: ItineraryItemChange) => ({ title: item.title, ...itineraryDay(item), ...itineraryTime(item) });

  const addItineraryItem = async (tripId: string, item: NewItineraryItem): Promise<ItineraryItem | null> => {
    if (!profile) return null;
    const row = {
      trip_id: tripId,
      ...itineraryRow(item),
      note: item.note ?? null,
      added_by: profile.id,
      place_id: item.placeId,
      kind: item.kind,
    };
    let { data, error } = await insertOnce('itinerary_items', row);
    // A place this phone knows and the server doesn't.
    if (error?.code === '23503' && item.placeId) ({ data, error } = await insertOnce('itinerary_items', { ...row, place_id: null }));
    if (error || !data) return null;
    const mapped = mapItineraryRow(data);
    updateTripLocal(tripId, (t) => ({ ...t, itinerary: withItem(t.itinerary, mapped) }));
    return mapped;
  };

  const addPlanItems = async (tripId: string, items: PlanItem[]): Promise<boolean> => {
    if (!profile) return false;
    const rows = items.map((item) => ({
      id: item.id,
      trip_id: tripId,
      ...itineraryRow({ ...item, slot: null }),
      added_by: profile.id,
      place_id: item.placeId,
      kind: 'place',
    }));
    // All of them at once, so a plan is either whole or not there.
    const error = await insertItinerary(rows);
    // 23505: they arrived the first time, and only the answer was lost.
    if (error && error.code !== '23505') return false;
    updateTripLocal(tripId, (t) => ({ ...t, itinerary: rows.reduce((list, row) => withItem(list, mapItineraryRow(row)), t.itinerary) }));
    return true;
  };

  const updateItineraryItem = async (tripId: string, itemId: string, change: Partial<ItineraryItemChange>): Promise<EditResult> => {
    const { title, itemDate, dayNumber, time, slot } = change;
    const row = {
      ...(title !== undefined ? { title } : null),
      ...(itemDate !== undefined ? itineraryDay({ itemDate, dayNumber }) : null),
      ...(slot !== undefined ? itineraryTime({ time, slot }) : null),
    };
    const { data, error } = await supabase.from('itinerary_items').update(row).eq('id', itemId).select('*');
    if (error) return { error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    if (!data?.length) return whyNotEdited('itinerary_items', itemId, 'انحذف النشاط قبل تحفظ.');
    const mapped = mapItineraryRow(data[0]);
    updateTripLocal(tripId, (t) => ({ ...t, itinerary: t.itinerary.map((i) => (i.id === itemId ? mapped : i)) }));
    return { error: null };
  };

  const removeItineraryItem = async (tripId: string, itemId: string) => {
    const before = tripsRef.current.find((t) => t.id === tripId)?.itinerary ?? [];
    const index = before.findIndex((i) => i.id === itemId);
    updateTripLocal(tripId, (t) => ({ ...t, itinerary: t.itinerary.filter((i) => i.id !== itemId) }));
    await deleteTripRow('itinerary_items', itemId, () => {
      if (index >= 0) updateTripLocal(tripId, (t) => ({ ...t, itinerary: withItemAt(t.itinerary, before[index], index) }));
    });
  };

  const addChecklistItem = async (tripId: string, item: Omit<ChecklistItem, 'id' | 'done'>): Promise<boolean> => {
    const { data, error } = await insertOnce('trip_checklist', {
      trip_id: tripId,
      group_name: item.group,
      title: item.title,
      assignee_id: item.assigneeId,
      ...(item.personId ? { person_id: item.personId } : null),
      due_date: item.dueDate,
    });
    if (error || !data) return false;
    updateTripLocal(tripId, (t) => ({ ...t, checklist: withItem(t.checklist, mapChecklistRow(data)) }));
    return true;
  };

  const updateChecklistItem = async (
    tripId: string,
    itemId: string,
    change: Partial<Pick<ChecklistItem, 'assigneeId' | 'personId' | 'dueDate'>>
  ): Promise<EditResult> => {
    const { data, error } = await supabase
      .from('trip_checklist')
      .update({ assignee_id: change.assigneeId, person_id: change.personId, due_date: change.dueDate })
      .eq('id', itemId)
      .select('*');
    if (error) return { error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    if (!data?.length) return whyNotEdited('trip_checklist', itemId, 'انحذفت المهمة قبل تحفظ.');
    const { assigneeId, personId, dueDate } = mapChecklistRow(data[0]);
    updateTripLocal(tripId, (t) => ({
      ...t,
      checklist: t.checklist.map((c) => (c.id === itemId ? { ...c, assigneeId, personId, dueDate } : c)),
    }));
    return { error: null };
  };

  const toggleChecklistItem = async (tripId: string, itemId: string) => {
    const trip = trips.find((t) => t.id === tripId);
    const item = trip?.checklist.find((c) => c.id === itemId);
    if (!item) return;
    const done = !item.done;
    // The latest tap wins over an earlier one still waiting to be sent.
    changePendingMutations((prev) => prev.filter((m) => m.kind !== 'toggleChecklist' || m.itemId !== itemId));
    updateTripLocal(tripId, (t) => ({
      ...t,
      checklist: t.checklist.map((c) => (c.id === itemId ? { ...c, done } : c)),
    }));
    queuePendingMutation({ kind: 'toggleChecklist', tripId, itemId, done });
    await flushPendingMutations();
  };

  const removeChecklistItem = async (tripId: string, itemId: string) => {
    const before = tripsRef.current.find((t) => t.id === tripId)?.checklist ?? [];
    const index = before.findIndex((c) => c.id === itemId);
    updateTripLocal(tripId, (t) => ({ ...t, checklist: t.checklist.filter((c) => c.id !== itemId) }));
    await deleteTripRow('trip_checklist', itemId, () => {
      if (index >= 0) updateTripLocal(tripId, (t) => ({ ...t, checklist: withItemAt(t.checklist, before[index], index) }));
    });
  };

  // One change someone else made, as it happens. Our own comes back too, and
  // changes nothing.
  const applyTripRealtimeChange = (
    tripId: string,
    table: 'itinerary_items' | 'budget_items' | 'trip_checklist' | 'trip_settlements',
    eventType: 'INSERT' | 'UPDATE' | 'DELETE',
    row: any
  ) => {
    const lists = (t: Trip) => ({
      itinerary_items: t.itinerary,
      budget_items: t.budgetItems,
      trip_checklist: t.checklist,
      trip_settlements: t.settlements ?? [],
    });
    // A deletion brings only the row's id.
    if (eventType === 'DELETE') {
      const trip = tripsRef.current.find((t) => t.id === tripId);
      if (!trip || !lists(trip)[table].some((i) => i.id === row.id)) return;
    }
    const apply = <T extends { id: string }>(list: T[], map: (row: any) => T): T[] =>
      eventType === 'DELETE' ? list.filter((i) => i.id !== row.id) : withItem(list, map(row));
    updateTripLocal(tripId, (t) => {
      if (table === 'trip_settlements') return { ...t, settlements: apply(t.settlements ?? [], mapSettlementRow) };
      if (table === 'itinerary_items') return { ...t, itinerary: apply(t.itinerary, mapItineraryRow) };
      if (table === 'budget_items') return { ...t, budgetItems: apply(t.budgetItems, mapBudgetRow) };
      return { ...t, checklist: apply(t.checklist, mapChecklistRow) };
    });
  };

  // Goes up with every question and every reset, so an answer to a
  // conversation that was cleared is dropped.
  const guideTurnRef = useRef(0);
  const guideBusyRef = useRef(false);
  const setGuideBusy = (busy: boolean) => {
    guideBusyRef.current = busy;
    setGuideThinking(busy);
  };

  const sendGuideMessage = (text: string): boolean => {
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (guideBusyRef.current) {
      Alert.alert('لحظة', 'سند يجاوب على سؤالك اللي قبل. اسأله بعد ما يخلص.');
      return false;
    }
    guideTurnRef.current += 1;
    const turn = guideTurnRef.current;
    const userMessage: ChatMessage = { id: uid('gmsg'), fromId: 'me', text: trimmed, at: Date.now() };
    const earlierQuestions = guideMessages.filter((m) => m.fromId === 'me').map((m) => m.text);
    const fromApp = searchAppPlaces(trimmed, earlierQuestions, destinations, contentPlaces);
    const catalogQuestion = readCatalogQuestion(trimmed, earlierQuestions, destinations);
    const forGuest = session || fromApp || catalogQuestion ? null : answerForGuest(trimmed, earlierQuestions, destinations);
    if (forGuest) {
      setGuideMessages((prev) => [
        ...prev,
        userMessage,
        { id: uid('gmsg'), fromId: 'guide', ...forGuest, at: Date.now() + 1, needsAccount: true },
      ]);
      return true;
    }
    const described = describeGuideQuestion(trimmed, earlierQuestions, destinations, catalogQuestion);
    // One about events is counted below, once it's known whether we have any.
    const teamAnswer = catalogQuestion ? null : logGuideQuestion(described, !!fromApp?.complete);
    if (fromApp?.complete && !catalogQuestion) {
      const { text, placeIds } = fromApp;
      setGuideMessages((prev) => [
        ...prev,
        userMessage,
        { id: uid('gmsg'), fromId: 'guide', text, at: Date.now() + 1, placeIds, ...(described ? { logged: 'app' as const } : null) },
      ]);
      const shown = guideMessageText({ id: '', fromId: 'guide', text, at: 0, placeIds }, contentPlaces);
      void teamAnswer?.then(() => logGuideReply(described, shown, 'app'));
      return true;
    }
    // The Claude API rejects a conversation that opens with an assistant turn,
    // and this one always starts with سند's welcome message.
    const recent = [...guideMessages, userMessage].slice(-12);
    const history = recent.slice(recent.findIndex((m) => m.fromId === 'me')).map((m) => ({
      role: m.fromId === 'me' ? 'user' : 'assistant',
      content: guideMessageText(m, contentPlaces),
    }));
    setGuideMessages((prev) => [...prev, userMessage]);
    setGuideBusy(true);
    const answer = (reply: Omit<ChatMessage, 'id' | 'fromId' | 'at'>): boolean => {
      if (turn !== guideTurnRef.current) return false;
      setGuideMessages((prev) => [...prev, { id: uid('gmsg'), fromId: 'guide', at: Date.now(), ...reply }]);
      setGuideBusy(false);
      return true;
    };
    (async () => {
      const own = catalogQuestion
        ? await answerFromCatalog(catalogQuestion, destinations, session?.user.id ?? null, isHiddenCity)
        : null;
      const hasCards = !!own && own.cards.length > 0;
      const fromPlaces = !hasCards && fromApp?.complete ? fromApp : null;
      // An answer the team wrote is checked, free, and works for guests too.
      const written = await (teamAnswer ?? logGuideQuestion(described, hasCards || !!fromPlaces));
      if (hasCards || fromPlaces || (own && !written)) {
        const reply = {
          text: fromPlaces?.text ?? own?.text ?? '',
          ...(fromPlaces ? { placeIds: fromPlaces.placeIds } : { cards: own?.cards, needsAccount: own?.needsAccount, guideApply: own?.guideApply, empty: !hasCards }),
          ...(described ? { logged: 'app' as const } : null),
        };
        if (answer(reply)) logGuideReply(described, guideMessageText({ id: '', fromId: 'guide', at: 0, ...reply }, contentPlaces), 'app');
        return;
      }
      if (written) {
        answer({ text: written, placeIds: fromApp?.placeIds });
        return;
      }
      let replyText: string | null = null;
      let failure: string | null = null;
      let planDays: GuidePlanDay[] | undefined;
      try {
        if (!session) {
          failure = 'guest';
          throw new Error('guest');
        }
        if (!(await ensureAiConsent(session.user.id))) {
          failure = 'consent';
          throw new Error('consent');
        }
        // Only the signed-in user's own profile fields (never another
        // user's) so سند can tailor tone/suggestions to them — e.g. visa
        // notes for a non-Saudi, or pacing for the traveler's age. Never
        // shown back to the user unless they ask; purely used as context.
        let ageApprox: number | null = null;
        if (profile?.birthDate) {
          const birth = parseIsoDate(profile.birthDate);
          if (birth) {
            const now = new Date();
            ageApprox = now.getFullYear() - birth.getFullYear();
            const hadBirthdayThisYear =
              now.getMonth() > birth.getMonth() ||
              (now.getMonth() === birth.getMonth() && now.getDate() >= birth.getDate());
            if (!hadBirthdayThisYear) ageApprox -= 1;
          }
        }
        const { data, error } = await supabase.functions.invoke('guide-chat', {
          body: {
            messages: history,
            destinations: destinationsForGuide(destinations, contentPlaces),
            userContext: {
              gender: profile?.gender || null,
              nationality: profile?.nationality || null,
              ageApprox,
            },
          },
          timeout: GUIDE_WAIT_MS,
        });
        if (error) {
          // No status means the request never got an answer (offline).
          const status = error.context?.status;
          failure = status === 429 ? 'L1' : typeof status === 'number' ? `H${status}` : 'offline';
          throw error;
        }
        if (typeof data?.remaining === 'number') setGuideRemaining(data.remaining);
        if (data?.errorCode === 'L1') setGuideRemaining(0);
        if (typeof data?.errorCode === 'string') {
          failure = data.errorCode;
          throw new Error(data.errorCode);
        }
        if (typeof data?.reply === 'string' && data.reply.trim()) {
          replyText = stripMarkdownEmphasis(data.reply.trim());
        }
        if (Array.isArray(data?.days) && data.days.length > 0) {
          const valid = data.days.filter(
            (d: any) => d && typeof d.label === 'string' && Array.isArray(d.activities) && d.activities.length > 0
          );
          if (valid.length > 0) planDays = valid;
        }
      } catch {
        // fall back below
      }
      const reply = {
        text:
          replyText ??
          guideFallbackReply(
            fromApp?.text ?? guideAnswerFromApp(trimmed, destinations, destinationsForGuide(destinations, contentPlaces)),
            failure
          ),
        placeIds: fromApp?.placeIds,
        // The plan's own words before older questions, which may be about another city.
        ...(planDays
          ? {
              planDays,
              planCity: cityAskedAbout(
                [trimmed, replyText ?? '', planDays.flatMap((d) => [d.label, ...d.activities]).join(' '), ...[...earlierQuestions].reverse()],
                destinations
              ),
            }
          : null),
        ...(failure === 'guest' ? { needsAccount: true } : null),
        ...(replyText ? null : { empty: true }),
        ...(replyText && described ? { logged: 'ai' as const } : null),
      };
      if (answer(reply) && replyText) logGuideReply(described, replyText, 'ai', profile?.name);
    })();
    return true;
  };

  const resetGuideConversation = () => {
    guideTurnRef.current += 1;
    setGuideBusy(false);
    setGuideMessages([WELCOME_MESSAGE]);
  };

  const rateGuideReply = (messageId: string, good: boolean) => {
    const message = guideMessages.find((m) => m.id === messageId);
    if (!message?.logged || message.rated) return;
    setGuideMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, rated: good ? 'good' : 'bad' } : m)));
    // The same words it was kept under.
    const kept = message.logged === 'ai' ? guideReplyText(message.text, profile?.name) : guideReplyText(guideMessageText(message, contentPlaces));
    supabase.rpc('rate_guide_reply', { _reply: kept, _good: good }).then(({ error }) => {
      if (!error) return;
      setGuideMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, rated: undefined } : m)));
      Alert.alert('ما وصل رأيك', limitMessage(error) ?? 'تأكد من الاتصال وحاول مرة ثانية.');
    });
  };

  const loadCommunities = async () => {
    setCommunitiesLoading(true);
    const [list, counts, mine] = await Promise.all([
      supabase.from('communities').select('*'),
      supabase.rpc('community_member_counts'),
      profile
        ? supabase.from('community_members').select('community_id,role').eq('profile_id', profile.id)
        : Promise.resolve({ data: [], error: null }),
    ]);
    setCommunitiesLoading(false);
    const error = list.error ?? mine.error;
    setCommunitiesFailed(!!error);
    // What's shown stays: an empty list would look like they left all of them.
    if (!listArrived('communities', error)) return;
    const memberCounts: Record<string, number> = {};
    (counts.data ?? []).forEach((c: any) => (memberCounts[c.community_id] = Number(c.members)));
    const myMemberships: Record<string, Community['myRole']> = {};
    (mine.data ?? []).forEach((m: any) => (myMemberships[m.community_id] = m.role));
    setCommunities((prev) =>
      (list.data ?? []).map((c: any) => ({
        id: c.id,
        name: c.name,
        tagline: c.tagline,
        emoji: c.emoji,
        color: c.color,
        destinationId: c.destination_id ?? null,
        mediaKey: c.media_key ?? null,
        question: c.question ?? null,
        memberCount: memberCounts[c.id] ?? (counts.error ? prev.find((p) => p.id === c.id)?.memberCount ?? 0 : 0),
        joined: Boolean(myMemberships[c.id]),
        myRole: myMemberships[c.id] ?? null,
      }))
    );
  };

  const loadCommunityRequests = async () => {
    if (!profile) {
      setCommunityRequests([]);
      return;
    }
    const { data, error } = await supabase
      .from('community_requests')
      .select('id,name,tagline,emoji,reason,status,community_id,created_at')
      .eq('requester_id', profile.id)
      .order('created_at', { ascending: false });
    // Offline, what's shown stays: an empty list would offer the form to someone still waiting.
    if (error) return;
    setCommunityRequests(
      (data ?? []).map((r: any) => ({
        id: r.id,
        name: r.name,
        tagline: r.tagline,
        emoji: r.emoji,
        reason: r.reason,
        status: r.status,
        communityId: r.community_id ?? null,
        createdAt: new Date(r.created_at).getTime(),
      }))
    );
  };

  const joinCommunity = async (communityId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase
      .from('community_members')
      .insert({ community_id: communityId, profile_id: profile.id });
    if (error && error.code !== '23505') return { error: limitMessage(error) ?? 'ما قدرنا نضيفك، حاول مرة ثانية' };
    await loadCommunities();
    return { error: null };
  };

  const leaveCommunity = async (communityId: string): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase
      .from('community_members')
      .delete()
      .eq('community_id', communityId)
      .eq('profile_id', profile.id);
    if (error) return { error: 'ما قدرنا نطلّعك من المجتمع، حاول مرة ثانية' };
    await loadCommunities();
    return { error: null };
  };

  const submitCommunityRequest = async (input: NewCommunityRequestInput): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase.from('community_requests').insert({
      requester_id: profile.id,
      name: input.name.trim(),
      tagline: input.tagline.trim(),
      emoji: input.emoji.trim() || '🧭',
      reason: input.reason.trim(),
    });
    if (error) return { error: limitMessage(error) ?? 'ما قدرنا نرسل الطلب، حاول مرة ثانية' };
    await loadCommunityRequests();
    return { error: null };
  };

  const reportCommunityMessage = async (
    communityId: string,
    messageId: string,
    reason: string
  ): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase.from('community_reports').insert({
      community_id: communityId,
      reporter_id: profile.id,
      reported_message_id: messageId,
      reason: reason.trim() || 'غير محدد',
    });
    if (error) return { error: limitMessage(error) ?? 'ما وصلنا بلاغك، حاول مرة ثانية' };
    return { error: null };
  };

  const reportCommunityMember = async (
    communityId: string,
    memberId: string,
    reason: string
  ): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const { error } = await supabase.from('community_reports').insert({
      community_id: communityId,
      reporter_id: profile.id,
      reported_user_id: memberId,
      reason: reason.trim() || 'غير محدد',
    });
    if (error) return { error: limitMessage(error) ?? 'ما وصلنا بلاغك، حاول مرة ثانية' };
    return { error: null };
  };

  const reportUser = async (
    userId: string,
    reason: string,
    content?: ReportedContent
  ): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك أولاً' };
    const why = reason.trim() || 'غير محدد';
    const report = { reporter_id: profile.id, reported_user_id: userId, reason: why };
    const about = content
      ? { content_kind: content.kind, content_id: content.id, content_text: content.text?.slice(0, 300) || null }
      : null;
    const { error } = await supabase.from('user_reports').insert({ ...report, ...about });
    if (error) return { error: limitMessage(error) ?? 'ما وصلنا بلاغك، حاول مرة ثانية' };
    return { error: null };
  };

  const sendFeedback = async (value: Feedback): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'سجّل دخولك عشان يوصلنا تقييمك.' };
    const row = {
      profile_id: profile.id,
      rating: value.rating >= 4 ? 'loved' : value.rating === 3 ? 'ok' : 'bad',
      submitted_at: new Date().toISOString(),
    };
    let { error } = await supabase
      .from('feedback')
      .upsert({ ...row, stars: value.rating, reasons: value.reasons, note: value.note || null });
    // PGRST204: the server doesn't have the detail columns yet (0084).
    if (error?.code === 'PGRST204') ({ error } = await supabase.from('feedback').upsert(row));
    if (error) return { error: 'تأكد من اتصالك بالإنترنت وحاول مرة ثانية.' };
    setFeedbackState(value);
    return { error: null };
  };

  const toggleVisited = async (destinationId: string) => {
    if (!profile) return;
    const existing = visitedStamps.find((s) => s.destinationId === destinationId);
    if (existing) {
      setVisitedStamps((prev) => prev.filter((s) => s.destinationId !== destinationId));
      const { error } = await supabase
        .from('visited_stamps')
        .delete()
        .eq('profile_id', profile.id)
        .eq('destination_id', destinationId);
      // Optimistic update must not silently drift from the database on
      // failure (network blip, RLS) — put the stamp back rather than leave
      // the badge showing "not visited" while the server still has it.
      if (error) setVisitedStamps((prev) => [...prev, existing]);
    } else {
      const visitedAt = Date.now();
      setVisitedStamps((prev) => [...prev, { destinationId, visitedAt }]);
      const { error } = await supabase.from('visited_stamps').insert({
        profile_id: profile.id,
        destination_id: destinationId,
        visited_at: new Date(visitedAt).toISOString(),
      });
      if (error) setVisitedStamps((prev) => prev.filter((s) => s.destinationId !== destinationId));
    }
  };

  const toggleRecommended = (placeId: string) => {
    const saved = !recommendedPlaceIds.includes(placeId);
    setRecommendedPlaceIds((prev) => (saved ? [...new Set([...prev, placeId])] : prev.filter((id) => id !== placeId)));
    if (!storageUserId) return;
    placeTapsRef.current += 1;
    waitToSend({ ...placesToSendRef.current, [placeId]: saved });
    queueSavedPlaces(storageUserId);
  };

  // Optimistic update must not silently drift from the database on failure
  // (network blip, RLS) — revert rather than leave the heart showing a state
  // the server doesn't actually have, same pattern as toggleVisited above.
  const toggleFavoriteDestination = async (destinationId: string) => {
    if (!profile) return;
    const wasFavorite = favoriteDestinationIds.includes(destinationId);
    if (wasFavorite) {
      setFavoriteDestinationIds((prev) => prev.filter((id) => id !== destinationId));
      const { error } = await supabase
        .from('favorite_destinations')
        .delete()
        .eq('profile_id', profile.id)
        .eq('destination_id', destinationId);
      if (error) {
        setFavoriteDestinationIds((prev) => [...prev, destinationId]);
        Alert.alert('صار خطأ', 'ما قدرنا نشيلها من محفوظاتك، حاول مرة ثانية.');
      } else logEvent('favorite_toggled', { destinationId, isFavorite: false });
    } else {
      setFavoriteDestinationIds((prev) => [...prev, destinationId]);
      const { error } = await supabase
        .from('favorite_destinations')
        .insert({ profile_id: profile.id, destination_id: destinationId });
      if (error) {
        setFavoriteDestinationIds((prev) => prev.filter((id) => id !== destinationId));
        Alert.alert('صار خطأ', 'ما انحفظت، حاول مرة ثانية.');
      } else logEvent('favorite_toggled', { destinationId, isFavorite: true });
    }
  };

  const saveFavoriteDestination = async (destinationId: string): Promise<boolean> => {
    if (!profile) return false;
    const { error } = await supabase
      .from('favorite_destinations')
      .upsert({ profile_id: profile.id, destination_id: destinationId }, { onConflict: 'profile_id,destination_id', ignoreDuplicates: true });
    if (error) return false;
    // The list on screen may have been read before it.
    await loadUserLists();
    return true;
  };

  const addLoyaltyMembership = async (input: Omit<LoyaltyMembership, 'id'>): Promise<boolean> => {
    if (!profile) return false;
    const airline = input.airline.trim();
    const memberNumber = input.memberNumber.trim();
    if (!airline || !memberNumber) return false;
    const { data, error } = await supabase
      .from('loyalty_memberships')
      .insert({ profile_id: profile.id, airline, member_number: memberNumber })
      .select('id,airline,member_number')
      .single();
    if (error || !data) return false;
    setLoyaltyMemberships((prev) => [{ id: data.id, airline: data.airline, memberNumber: data.member_number }, ...prev]);
    logEvent('loyalty_membership_added', { airline });
    return true;
  };

  const removeLoyaltyMembership = async (id: string) => {
    if (!profile) return;
    const existing = loyaltyMemberships.find((m) => m.id === id);
    setLoyaltyMemberships((prev) => prev.filter((m) => m.id !== id));
    const { error } = await supabase
      .from('loyalty_memberships')
      .delete()
      .eq('id', id)
      .eq('profile_id', profile.id);
    if (error && existing) {
      setLoyaltyMemberships((prev) => [existing, ...prev]);
      Alert.alert('صار خطأ', 'ما انحذفت العضوية، حاول مرة ثانية.');
    } else if (!error) logEvent('loyalty_membership_removed', { id });
  };

  const addWishlistItem = async (name: string): Promise<boolean> => {
    if (!profile) return false;
    const trimmed = name.trim();
    if (!trimmed) return false;
    const { data, error } = await supabase
      .from('wishlist_items')
      .insert({ profile_id: profile.id, name: trimmed })
      .select('id,name')
      .single();
    if (error || !data) return false;
    setWishlist((prev) => [{ id: data.id, name: data.name }, ...prev]);
    logEvent('wishlist_item_added', { itemId: data.id });
    return true;
  };

  const removeWishlistItem = async (id: string) => {
    if (!profile) return;
    const existing = wishlist.find((item) => item.id === id);
    setWishlist((prev) => prev.filter((item) => item.id !== id));
    const { error } = await supabase.from('wishlist_items').delete().eq('id', id).eq('profile_id', profile.id);
    if (error && existing) {
      setWishlist((prev) => [existing, ...prev]);
      Alert.alert('صار خطأ', 'ما قدرنا نشيلها من محفوظاتك، حاول مرة ثانية.');
    } else if (!error) logEvent('wishlist_item_removed', { id });
  };

  const addPersonalDocument = async (input: Omit<PersonalDocument, 'id'>): Promise<boolean> => {
    if (!profile) return false;
    const title = input.title.trim();
    if (!title || !input.expiryDate) return false;
    const { data, error } = await supabase
      .from('personal_documents')
      .insert({
        profile_id: profile.id,
        kind: input.kind,
        title,
        expiry_date: input.expiryDate,
        notes: input.notes?.trim() || null,
      })
      .select('id,kind,title,expiry_date,notes')
      .single();
    if (error || !data) return false;
    setPersonalDocuments((prev) =>
      [mapPersonalDocumentRow(data), ...prev].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    );
    logEvent('personal_document_added', { kind: input.kind });
    return true;
  };

  const updatePersonalDocument = async (id: string, input: Omit<PersonalDocument, 'id'>): Promise<boolean> => {
    if (!profile) return false;
    const title = input.title.trim();
    if (!title || !input.expiryDate) return false;
    const existing = personalDocuments.find((d) => d.id === id);
    const optimistic: PersonalDocument = {
      id,
      kind: input.kind,
      title,
      expiryDate: input.expiryDate,
      notes: input.notes?.trim() || null,
    };
    setPersonalDocuments((prev) =>
      prev.map((d) => (d.id === id ? optimistic : d)).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    );
    const { error } = await supabase
      .from('personal_documents')
      .update({
        kind: optimistic.kind,
        title: optimistic.title,
        expiry_date: optimistic.expiryDate,
        notes: optimistic.notes,
      })
      .eq('id', id)
      .eq('profile_id', profile.id);
    if (error && existing) {
      setPersonalDocuments((prev) =>
        prev.map((d) => (d.id === id ? existing : d)).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
      );
      return false;
    }
    logEvent('personal_document_updated', { id, kind: optimistic.kind });
    return true;
  };

  const removePersonalDocument = async (id: string) => {
    if (!profile) return;
    const existing = personalDocuments.find((d) => d.id === id);
    setPersonalDocuments((prev) => prev.filter((d) => d.id !== id));
    const { error } = await supabase.from('personal_documents').delete().eq('id', id).eq('profile_id', profile.id);
    if (error && existing) {
      setPersonalDocuments((prev) => [...prev, existing].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)));
      Alert.alert('صار خطأ', 'ما انحذفت الوثيقة، حاول مرة ثانية.');
    } else if (!error) {
      logEvent('personal_document_removed', { id });
    }
  };

  const addVisitedPlaces: AppStateValue['addVisitedPlaces'] = async (countries, city) => {
    const rows: Pick<ManualVisitedPlace, 'name' | 'kind' | 'country'>[] = [
      ...countries.map((name) => ({ name, kind: 'country' as const, country: name })),
      ...(city ? [{ name: city.name.trim(), kind: 'city' as const, country: canonicalCountry(city.country) }] : []),
    ];
    if (!profile || rows.length === 0) return false;
    // One insert: friends who follow this get one alert, not one per country.
    const { data, error } = await supabase
      .from('manual_visited_places')
      .insert(rows.map((row) => ({ profile_id: profile.id, ...row })))
      .select('id,name,country,kind,visited_at');
    if (error || !data) return false;
    setManualVisitedPlaces((prev) => [...(data as any[]).map(mapVisitedPlaceRow), ...prev]);
    return true;
  };

  const removeManualVisitedPlace = async (id: string) => {
    if (!profile) return;
    const { error } = await supabase.from('manual_visited_places').delete().eq('id', id).eq('profile_id', profile.id);
    if (error) {
      Alert.alert('ما انحذف المكان', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    setManualVisitedPlaces((prev) => prev.filter((item) => item.id !== id));
  };

  const addTripTemplate = (input: NewTripTemplateInput): TripTemplate => {
    const template: TripTemplate = {
      id: uid('tpl'),
      title: input.title,
      destinationId: input.destinationId,
      authorName: currentUser.name,
      isMine: true,
      days: input.days,
      items: input.items.map((item) => ({ ...item, id: uid('tplitem') })),
    };
    setTripTemplates((prev) => [template, ...prev]);
    return template;
  };

  const removeTripTemplate = (id: string) => {
    setTripTemplates((prev) => prev.filter((t) => t.id !== id));
  };

  const applyTripTemplate = async (templateId: string, startDate: string | null): Promise<Trip | null> => {
    const template = tripTemplates.find((t) => t.id === templateId);
    if (!template) return null;
    const destination = cityOf(template.destinationId);
    return createPlannedTrip(
      {
        title: template.title,
        destination: destination?.name ?? template.destinationId,
        coverImage: destination?.image ?? NEUTRAL_COVER,
        days: template.days,
        items: template.items.map((item) => ({
          title: item.label,
          time: '',
          slot: item.slot ?? null,
          placeId: item.placeId ?? null,
          kind: 'place',
          dayNumber: item.day ?? null,
        })),
      },
      startDate
    );
  };

  const searchVenues = async (query: string): Promise<PlaceSearchResult[]> => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    try {
      const { data, error } = await supabase.functions.invoke('places-search', {
        body: { query: trimmed },
      });
      if (error || !Array.isArray(data?.results)) return [];
      return data.results as PlaceSearchResult[];
    } catch {
      return [];
    }
  };

  const checkInToVenue = async (
    venue: PlaceSearchResult,
    isPrivate = false,
    extra?: { note?: string; photoUrl?: string | null; taggedIds?: string[] }
  ): Promise<{ error: string | null }> => {
    if (!profile) return { error: 'يحتاج حساب حقيقي' };
    const { data, error } = await supabase
      .from('check_ins')
      .insert({
        user_id: profile.id,
        venue_id: venue.id,
        venue_name: venue.name,
        venue_address: venue.address,
        venue_category: venue.category,
        lat: venue.lat,
        lng: venue.lng,
        is_private: isPrivate,
        note: extra?.note ?? '',
        photo_url: extra?.photoUrl ?? null,
        tagged_ids: extra?.taggedIds ?? [],
      })
      .select('id,venue_id,venue_name,venue_address,venue_category,lat,lng,is_private,note,photo_url,tagged_ids,created_at')
      .single();
    if (error || !data) return { error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    setMyCheckIns((prev) => [mapCheckInRow(data), ...prev]);
    return { error: null };
  };

  const removeCheckIn = async (id: string): Promise<{ error: string | null }> => {
    const { data, error } = await supabase.from('check_ins').delete().eq('id', id).select('photo_url');
    if (error || !data?.length) return { error: 'ما انحذف تسجيل الوصول. تأكد من الاتصال وحاول مرة ثانية.' };
    setMyCheckIns((prev) => prev.filter((c) => c.id !== id));
    await removeOwnPhoto('check-in-photos', data[0].photo_url);
    return { error: null };
  };

  const loadVenueCheckIns = async (venueId: string): Promise<CheckInRecord[] | null> => {
    try {
      const { data, error } = await supabase
        .from('check_ins')
        .select(
          'id,venue_id,venue_name,venue_address,venue_category,lat,lng,is_private,note,photo_url,tagged_ids,created_at,user:profiles!check_ins_user_id_fkey(id,name,emoji,color,avatar_url)'
        )
        .eq('venue_id', venueId)
        .order('created_at', { ascending: false })
        .limit(30);
      return error ? null : data.map(mapCheckInRow);
    } catch {
      return null;
    }
  };

  // Friends' activity feed: RLS on check_ins already limits rows to the
  // caller's own + friends' non-private check-ins, so an unfiltered query
  // ordered by time is already the correct "people I follow" feed — we
  // just exclude the caller's own rows client-side (those live in "My
  // check-ins" already).
  const loadFriendsCheckInFeed = async (): Promise<CheckInRecord[] | null> => {
    if (!profile) return [];
    try {
      const { data, error } = await supabase
        .from('check_ins')
        .select(
          'id,venue_id,venue_name,venue_address,venue_category,lat,lng,is_private,note,photo_url,tagged_ids,created_at,user:profiles!check_ins_user_id_fkey(id,name,emoji,color,avatar_url)'
        )
        .neq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(50);
      return error ? null : data.map(mapCheckInRow);
    } catch {
      return null;
    }
  };

  // Last 7 days of check-ins visible to the caller (own + friends', same
  // RLS scope as above) — the raw data a weekly leaderboard is computed
  // from client-side in utils/checkInLeaderboard.ts.
  const loadWeeklyCheckIns = async (): Promise<CheckInRecord[] | null> => {
    if (!profile) return [];
    try {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from('check_ins')
        .select(
          'id,venue_id,venue_name,venue_address,venue_category,lat,lng,is_private,note,photo_url,tagged_ids,created_at,user:profiles!check_ins_user_id_fkey(id,name,emoji,color,avatar_url)'
        )
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(300);
      return error ? null : data.map(mapCheckInRow);
    } catch {
      return null;
    }
  };

  const value = useMemo<AppStateValue>(
    () => ({
      currentUser,
      friends,
      friendsLoading,
      friendsFailed,
      blockedUserIds,
      incomingRequests,
      outgoingRequests,
      notifications: shownNotifications,
      notificationsState,
      markChatRead,
      markNotificationRead,
      markAllNotificationsRead,
      trips,
      tripsLoading,
      tripsOffline,
      tripsFailed,
      showingSavedCopy: tripsOffline || listsOffline,
      reloadAll,
      refreshReminders,
      pendingTripWritesCount,
      countUnsentChanges: () => pendingTripMutationsRef.current.length,
      guideMessages,
      guideThinking,
      communities,
      communitiesLoading,
      communitiesFailed,
      loadCommunities,
      communityRequests,
      feedback,
      visitedStamps,
      recommendedPlaceIds,
      favoriteDestinationIds,
      loyaltyMemberships,
      wishlist,
      manualVisitedPlaces,
      tripTemplates,
      personalDocuments,
      addFriend,
      removeFriend,
      blockUser,
      unblockUser,
      acceptFriendRequest,
      declineFriendRequest,
      cancelFriendRequest,
      createTrip,
      createPlannedTrip,
      confirmTripDates,
      moveTripDates,
      publishTrip,
      updateTripBudget,
      updateTripInfo,
      duplicateTrip,
      updateTripCurrency,
      updateTripLength,
      addSameGroup,
      deleteTrip,
      leaveTrip,
      copyPublishedTrip,
      joinTripByCode,
      previewTripByCode,
      addMember,
      addBudgetItem,
      updateBudgetItem,
      removeBudgetItem,
      addSettlement,
      removeSettlement,
      removeMember,
      resetTripCode,
      transferTrip,
      setTripWebOpen,
      refreshTrip,
      saveTripPerson,
      removeTripPerson,
      addItineraryItem,
      addPlanItems,
      updateItineraryItem,
      removeItineraryItem,
      addChecklistItem,
      updateChecklistItem,
      toggleChecklistItem,
      removeChecklistItem,
      applyTripRealtimeChange,
      sendGuideMessage,
      guideRemaining,
      rateGuideReply,
      resetGuideConversation,
      joinCommunity,
      leaveCommunity,
      loadCommunityRequests,
      submitCommunityRequest,
      reportCommunityMessage,
      reportCommunityMember,
      reportUser,
      sendFeedback,
      toggleVisited,
      toggleRecommended,
      toggleFavoriteDestination,
      saveFavoriteDestination,
      addLoyaltyMembership,
      removeLoyaltyMembership,
      addWishlistItem,
      removeWishlistItem,
      addPersonalDocument,
      updatePersonalDocument,
      removePersonalDocument,
      addVisitedPlaces,
      removeManualVisitedPlace,
      addTripTemplate,
      removeTripTemplate,
      applyTripTemplate,
      myCheckIns,
      myCheckInsLoading,
      searchVenues,
      checkInToVenue,
      removeCheckIn,
      loadVenueCheckIns,
      loadFriendsCheckInFeed,
      loadWeeklyCheckIns,
      loadTrips,
      loadFriends,
      loadFriendRequests,
      loadNotifications,
      followersCount,
      followingCount: followingIds.length,
      followingIds,
      followUser,
      unfollowUser,
      loadProfileHead,
      loadUserVisitedPlaces,
      loadFollowList,
      myPosts,
      myPostsLoading,
      addTravelPost,
      removeTravelPost,
      loadUserPosts,
      loadPost,
      loadFollowingFeed,
      meetupMatches,
    }),
    [
      currentUser,
      friends,
      friendsLoading,
      friendsFailed,
      blockedUserIds,
      incomingRequests,
      outgoingRequests,
      shownNotifications,
      notificationsState,
      communitiesFailed,
      guideRemaining,
      trips,
      tripsLoading,
      tripsOffline,
      tripsFailed,
      listsOffline,
      pendingTripWritesCount,
      guideMessages,
      guideThinking,
      communities,
      communitiesLoading,
      communityRequests,
      feedback,
      visitedStamps,
      recommendedPlaceIds,
      favoriteDestinationIds,
      loyaltyMemberships,
      wishlist,
      manualVisitedPlaces,
      tripTemplates,
      personalDocuments,
      myCheckIns,
      myCheckInsLoading,
      followersCount,
      followingIds,
      myPosts,
      myPostsLoading,
      meetupMatches,
    ]
  );

  const context = useMemo(() => ({ state: value, needList }), [value, needList]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: themeColors.background }}>
        <ActivityIndicator color={themeColors.primary} />
      </View>
    );
  }

  return <AppStateContext.Provider value={context}>{children}</AppStateContext.Provider>;
}

/** The shared data as it is now, without loading a list that isn't here yet. */
export function useLoadedAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useLoadedAppState must be used within AppStateProvider');
  }
  return ctx.state;
}

/** The app's shared data. Reading a list from it is what loads that list. */
export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppStateProvider');
  }
  const { state, needList } = ctx;
  const readRef = useRef(new Set<ListName>());
  const tracked = useMemo(
    () =>
      new Proxy(state, {
        get(target, key: keyof AppStateValue) {
          const list = LIST_OF[key];
          if (list) [list].flat().forEach((name) => readRef.current.add(name));
          return target[key];
        },
      }),
    [state]
  );
  useEffect(() => {
    readRef.current.forEach(needList);
  });
  return tracked;
}
