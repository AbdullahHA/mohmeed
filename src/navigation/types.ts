import type { NavigatorScreenParams } from '@react-navigation/native';
import type { PlaceSearchResult } from '../types';
import type { PlaceType } from '../data/places';
import type { TripItem } from '../lib/tripItem';

export type MainTabParamList = {
  Discover: undefined;
  Trips: undefined;
  Home: undefined;
  Chat: { filter?: 'communities' } | undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  PlaceDetail: { placeId: string };
  DestinationDetail: { destinationId: string };
  Results: { title: string; category?: PlaceType; query?: string; destinationId?: string };
  /** `tab`: the part to open on. */
  TripDetail: { tripId: string; tab?: 'schedule' | 'checklist' | 'budget'; day?: string };
  /** `sameGroupAs`: a trip whose people come along to the new one. */
  /** `adding`: goes on its schedule once it is saved. */
  CreateTrip:
    | { destinationId?: string; draft?: string; sameGroupAs?: string; startDate?: string; endDate?: string; adding?: TripItem }
    | undefined;
  /** Shown once, right after creating a trip with others. */
  /** `guideQuestion` goes to سند when his step is tapped. */
  TripReady: { tripId: string; guideQuestion?: string };
  /** `leave` asks right away about leaving the trip. */
  TripMembers: { tripId: string; leave?: boolean };
  TripDatesVote: { tripId: string };
  TripSummary: { tripId: string };
  TripCard: { tripId: string };
  DayMap: { tripId: string; day?: string };
  Documents: { tripId: string };
  DocumentView: { documentId: string; tripId: string };
  JoinTrip: { code?: string } | undefined;
  GroupChat: { tripId: string };
  GuideChat: undefined;
  CommunityChat: { communityId: string };
  CommunityRequest: undefined;
  PublishedTrip: { tripId: string };
  AddFriend: undefined;
  Friends: undefined;
  Notifications: undefined;
  /** `city` is a city's name, to start with its events. */
  Events: { city?: string } | undefined;
  /** What suits this month: its cities, seasons and events. */
  Month: undefined;
  SuggestPlace: { name?: string; city?: string } | undefined;
  EventDetail: { eventId: string };
  Contact: undefined;
  Support: undefined;
  NewSupportTicket: undefined;
  SupportTicket: { ticketId: string };
  CuratedList: { listId: string; title: string };
  Trending: undefined;
  SavedPlaces: undefined;
  BlockedUsers: undefined;
  VisitedPrivacy: undefined;
  /** `draft` waits in the message box, unsent. */
  FriendChat: { friendId: string; draft?: string };
  LocationShare: { friendId: string };
  LocationView: { channel: string; friendId: string; expiresAtMs: number };
  EditProfile: undefined;
  Interests: undefined;
  FavoriteDestinations: undefined;
  Passport: undefined;
  /** «سفراتي», a picture of your countries to post. */
  TravelsCard: undefined;
  PersonalInfo: undefined;
  ChangePassword: undefined;
  YearWrapped: undefined;
  Occasion: undefined;
  AddLoyaltyMembership: undefined;
  PersonalDocuments: undefined;
  AddVisitedPlace: undefined;
  CheckInSearch: undefined;
  CheckInVenue: { venue: PlaceSearchResult };
  MyCheckIns: undefined;
  /** `postId` opens that post on top of the profile. */
  UserProfile: { userId: string; postId?: string };
  UserPassport: { userId: string; name: string };
  FollowList: { userId: string; mode: 'followers' | 'following' };
  AddTravelPost: { destinationId?: string; caption?: string } | undefined;
  Wallet: undefined;
  Settings: undefined;
  Reminders: undefined;
  Marketing: undefined;
  OnboardingQuiz: undefined;
  CountrySetting: undefined;
  CurrencySetting: undefined;
  AppearanceSetting: undefined;
  About: undefined;
  ImageCredits: undefined;
  Terms: undefined;
  PrivacyPolicy: undefined;
  /** Templates, the team's plans and trips other travellers published. */
  ReadyTrips: undefined;
  TripTemplateDetail: { templateId: string };
  TripPackageDetail: { packageId: string };
  CreateTripTemplate: undefined;
  TourGuides: { destinationId?: string } | undefined;
  TourGuideProfile: { guideId: string };
  TourGuideChat: {
    conversationId: string;
    guideId: string;
    /** Name of the other person, whichever side the user is on. */
    guideName: string;
    asGuide?: boolean;
  };
  TourGuideApply: undefined;
  TourGuideInbox: undefined;
};
