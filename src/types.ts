import type { ImageSourcePropType } from 'react-native';

export type Friend = {
  id: string;
  name: string;
  username: string;
  emoji: string;
  color: string;
  avatarUrl?: string | null;
};

export type BudgetCategory = 'hotels' | 'food' | 'transport' | 'activities' | 'other';

export type BudgetItem = {
  id: string;
  category: BudgetCategory;
  label: string;
  amount: number;
  paidBy: string | null;
  splitBetween: string[];
  /** The day it was paid, when someone wrote it. */
  spentOn?: string | null;
  createdAt?: string | null;
};

/** One person paid another back for what they shared. */
export type TripSettlement = {
  id: string;
  fromId: string;
  toId: string;
  amount: number;
};

export type ItinerarySlot = 'breakfast' | 'lunch' | 'dinner' | 'morning' | 'afternoon' | 'evening';
export type ItineraryKind = 'place' | 'note' | 'flight' | 'stay';

export type ItineraryItem = {
  id: string;
  day: string;
  time: string;
  title: string;
  note?: string;
  itemDate: string | null;
  /** Its day in a plan without dates, from 1. Cleared once it has a date. */
  dayNumber?: number | null;
  slot: ItinerarySlot | null;
  addedBy: string | null;
  placeId: string | null;
  kind: ItineraryKind;
  done: boolean;
};

/** What editing a schedule item can change. Its written day follows the date or the number. */
export type ItineraryItemChange = Pick<ItineraryItem, 'title' | 'itemDate' | 'dayNumber' | 'slot'> & { time?: string | null };
export type NewItineraryItem = ItineraryItemChange & Pick<ItineraryItem, 'placeId' | 'kind' | 'note'>;

export type ChecklistGroup = 'الحجوزات' | 'الشنطة' | 'الأوراق' | 'أخرى';

export type ChecklistItem = {
  id: string;
  group: ChecklistGroup;
  title: string;
  assigneeId: string | null;
  /** The person without an account it's for (a `TripPerson`). */
  personId?: string | null;
  dueDate: string | null;
  done: boolean;
};

export type GuidePlanDay = {
  label: string;
  activities: string[];
};

export type ChatMessage = {
  id: string;
  fromId: string;
  text: string;
  at: number;
  planDays?: GuidePlanDay[];
  /** The city the plan is for, when it's known. */
  planCity?: string | null;
  /** Places from the app shown as cards under سند's reply. */
  placeIds?: string[];
  /** Events, packages and guides, kept as they were when سند showed them. */
  cards?: GuideCard[];
  /** سند's answer to a guest, with a button to make an account under it. */
  needsAccount?: boolean;
  /** Asked how to become a guide: a button to apply under it. */
  guideApply?: boolean;
  /** Has nothing worth sending to anyone: we have none of it, or سند couldn't answer. */
  empty?: boolean;
  /** Kept for the team to review, so it can be rated: from the AI, or from the app's own lists. */
  logged?: 'ai' | 'app';
  rated?: 'good' | 'bad';
};

export type GuideCard = {
  kind: 'event' | 'package' | 'template' | 'tour_guide' | 'destination';
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  destinationId?: string | null;
};

export type TravelerType = 'solo' | 'couple' | 'family' | 'group';
export type TripNeed = 'kids_under_5' | 'elderly' | 'wheelchair';
export type TripDatesMode = 'exact' | 'flexible' | 'vote';

export const TRAVELER_TYPE_LABELS: Record<TravelerType, string> = {
  solo: 'لحالي',
  couple: 'مع شريكي',
  family: 'مع العائلة',
  group: 'مع الشلة',
};

export const TRIP_NEED_LABELS: Record<TripNeed, string> = {
  kids_under_5: 'أطفال تحت 5',
  elderly: 'كبار سن',
  wheelchair: 'كرسي متحرك',
};

export type TripPersonKind = 'adult' | 'senior' | 'child';

/** Someone on a trip without an account: family a member added, or a friend
 * who joined from the trip's page in the browser. */
export type TripPerson = {
  id: string;
  name: string;
  kind: TripPersonKind;
  needs: TripNeed[];
  /** Null for someone from the browser. */
  addedBy: string | null;
  source: 'family' | 'web';
};

export type TripDateVote = {
  id: string;
  tripId: string;
  userId: string;
  date: string;
};

export type TripMemberRole = 'organizer' | 'member' | 'viewer';
export type TripMemberInfo = { id: string; name: string; avatarUrl: string | null; role: TripMemberRole };

export type Trip = {
  id: string;
  ownerId: string;
  title: string;
  destination: string;
  coverImage: ImageSourcePropType;
  startDate: string;
  endDate: string;
  memberIds: string[];
  /** Everyone on the trip with a readable profile, as last loaded. */
  members?: TripMemberInfo[];
  budgetTotal: number;
  /** ISO code all the trip's amounts are in. Null until someone picks it, and
   * missing before the database has the column (0093). */
  currency?: string | null;
  budgetItems: BudgetItem[];
  /** Missing when it couldn't be loaded. */
  settlements?: TripSettlement[];
  itinerary: ItineraryItem[];
  checklist: ChecklistItem[];
  shareCode: string;
  travelerType: TravelerType | null;
  needs: TripNeed[];
  datesMode: TripDatesMode;
  flexibleMonth: string | null;
  flexibleDays: number | null;
  isPublished: boolean;
  /** Whether the trip's page opens in the browser. Missing before the database
   * has 0095, and then nothing that came with it is shown. */
  webOpen?: boolean;
  people?: TripPerson[];
  /** Stand in the expenses for people whose account is gone. */
  formerMemberIds?: string[];
};

export type TripPreview = {
  tripId: string;
  title: string;
  destination: string;
  coverImageUrl: string | null;
  startDate: string;
  endDate: string;
  ownerName: string;
  memberNames: string[];
  memberCount: number;
  itineraryCount: number;
  alreadyMember: boolean;
};

export type PublishedTripItineraryItem = {
  day: string;
  time: string;
  title: string;
  note?: string;
  slot: ItinerarySlot | null;
  placeId: string | null;
  kind: ItineraryKind;
};

export type PublishedTrip = {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  destination: string;
  coverImage: ImageSourcePropType;
  startDate: string;
  endDate: string;
  itinerary: PublishedTripItineraryItem[];
  budgetShares: { category: string; percent: number }[];
};

export const BUDGET_CATEGORY_LABELS: Record<BudgetCategory, string> = {
  hotels: 'الفنادق',
  food: 'المطاعم',
  transport: 'التنقل',
  activities: 'الأنشطة',
  other: 'أخرى',
};

export type CommunityRole = 'moderator' | 'member';

export type Community = {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  color: string;
  /** The city the community is about, if it's about one. */
  destinationId: string | null;
  /** Folder of the community's photos. */
  mediaKey: string | null;
  /** The team's question of the week, pinned on top of the chat. */
  question: string | null;
  memberCount: number;
  joined: boolean;
  myRole: CommunityRole | null;
};

export type CommunityRequestStatus = 'pending' | 'approved' | 'rejected';

export type CommunityRequest = {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  reason: string;
  status: CommunityRequestStatus;
  /** The community it became, once accepted. */
  communityId: string | null;
  createdAt: number;
};

export type Feedback = {
  rating: 1 | 2 | 3 | 4 | 5;
  reasons: string[];
  note: string;
};

export type VisitedStamp = {
  destinationId: string;
  visitedAt: number;
};

export type TripTemplateItem = {
  id: string;
  category: BudgetCategory;
  label: string;
  /** Which day of the trip it's on, from 1. The ones people write have none. */
  day?: number;
  slot?: ItinerarySlot;
  placeId?: string;
};

export type TripTemplate = {
  id: string;
  title: string;
  destinationId: string;
  authorName: string;
  isMine: boolean;
  days: number;
  /** Shown first, with this label, until its last day passes. */
  season?: { label: string; until: string };
  items: TripTemplateItem[];
};

/** A whole plan about to become a trip. */
export type TripPlan = {
  title: string;
  destination: string;
  coverImage: ImageSourcePropType;
  days: number;
  items: Pick<ItineraryItem, 'title' | 'time' | 'slot' | 'placeId' | 'kind' | 'dayNumber'>[];
  checklist?: Pick<ChecklistItem, 'group' | 'title'>[];
  memberIds?: string[];
  travelerType?: TravelerType | null;
  needs?: TripNeed[];
};

export type TripPackageStep = {
  title: string;
  description?: string | null;
  time?: string | null;
  /** From 1. Missing in plans written without days. */
  day?: number | null;
};

/** A plan the team wrote in the dashboard. */
export type TripPackageRow = {
  id: string;
  title: string;
  description: string | null;
  destination_id: string | null;
  image_url: string | null;
  itinerary: TripPackageStep[] | null;
  category: string | null;
  is_active: boolean;
};

export type LoyaltyMembership = {
  id: string;
  airline: string;
  memberNumber: string;
};

// A free-text "I've been here" stamp — unlike VisitedStamp (which only
// covers destinations in our own catalog), this lets someone log any
// country or city, matching how real travel-passport features work.
export type ManualVisitedPlace = {
  id: string;
  name: string;
  country: string | null;
  kind: 'country' | 'city';
  visitedAt: number;
};

export type WishlistItem = {
  id: string;
  name: string;
};

export type PersonalDocumentKind = 'passport' | 'national_id' | 'visa' | 'insurance' | 'other';

// A personal identity-document expiry tracker (passport/visa/insurance/...),
// independent of any specific trip — see migration 0069. Never shown to
// anyone but its owner.
export type PersonalDocument = {
  id: string;
  kind: PersonalDocumentKind;
  title: string;
  expiryDate: string;
  notes: string | null;
};

export type TripMessagePoll = {
  id: string;
  tripId: string;
  createdBy: string;
  question: string;
  options: string[];
  allowMultiple: boolean;
};

export type TripPollVote = {
  pollId: string;
  voterId: string;
  optionIndex: number;
};

// Real venue search result from the places-search edge function (Google Places).
export type VenueCategory = 'restaurant' | 'cafe' | 'hotel' | 'shopping' | 'attraction' | 'other';

export type PlaceSearchResult = {
  id: string;
  name: string;
  address: string;
  category: VenueCategory;
  lat: number | null;
  lng: number | null;
};

// A real check-in at a searched venue, stored in Supabase (not the destination-only local demo).
export type CheckInRecord = {
  id: string;
  venueId: string;
  venueName: string;
  venueAddress: string;
  category: VenueCategory;
  lat: number | null;
  lng: number | null;
  isPrivate: boolean;
  note: string;
  photoUrl: string | null;
  taggedIds: string[];
  createdAt: number;
  user?: {
    id: string;
    name: string;
    emoji?: string | null;
    color?: string | null;
    avatarUrl?: string | null;
  };
};

// A public photo post on someone's profile.
export type TravelPost = {
  id: string;
  userId: string;
  imageUrl: string;
  caption: string;
  destinationId: string | null;
  createdAt: number;
};

// A travel post from someone the current user follows, for Home.
export type FeedPost = {
  post: TravelPost;
  author: { id: string; name: string; username: string; avatarUrl: string | null };
};

/** The top of anyone's page, in one answer from the server. */
export type ProfileHead = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  interests: string[];
  followers: number;
  following: number;
  points: number;
  /** Null when they keep their cities private. The newest first. */
  visits: { stamps: VisitedStamp[]; manual: ManualVisitedPlace[] } | null;
  /** The approved guide listing behind them. */
  guideId: string | null;
  mutualFriends: { id: string; name: string; avatarUrl: string | null }[];
  mutualCommunities: string[];
};

export type FollowPerson = { id: string; name: string; username: string; avatarUrl: string | null; isFriend: boolean };

// A lightweight mirror of a local trip's destination + dates, used only to
// find genuine overlaps with people you follow ("نلتقي؟"). Full trip
// content (budget, itinerary, chat) never leaves the device.
export type TripWindow = {
  id: string;
  localTripId: string;
  title: string;
  destinationId: string | null;
  startDate: string | null;
  endDate: string | null;
};

// A detected overlap: someone you follow has a trip to the same destination
// with dates that intersect one of your own trips.
export type MeetupMatch = {
  user: Friend;
  destinationId: string;
  myTrip: TripWindow;
  theirTrip: TripWindow;
};

export type VisaStatus = 'required' | 'on_arrival' | 'e_visa' | 'none';
export const VISA_STATUS_LABELS: Record<VisaStatus, string> = {
  required: 'تأشيرة مسبقة مطلوبة',
  on_arrival: 'تأشيرة عند الوصول',
  e_visa: 'تأشيرة إلكترونية',
  none: 'بدون تأشيرة',
};

export type CountryInfo = {
  country: string;
  visaStatus: VisaStatus | null;
  passportValidityMonths: number | null;
  currency: string | null;
  plugTypes: string[];
  esimAvailable: boolean;
  emergencyNumber: string | null;
  embassyAddress: string | null;
  embassyPhone: string | null;
  sourceUrl: string | null;
  updatedAt: number;
};

export type TripDocumentKind = 'flight' | 'stay' | 'ticket' | 'personal';
export type TripDocumentVisibility = 'shared' | 'private';

export const TRIP_DOCUMENT_KIND_LABELS: Record<TripDocumentKind, string> = {
  flight: 'طيران',
  stay: 'سكن',
  ticket: 'تذاكر',
  personal: 'خاص فيك',
};

export type TripDocument = {
  id: string;
  tripId: string;
  ownerId: string;
  kind: TripDocumentKind;
  visibility: TripDocumentVisibility;
  title: string;
  data: Record<string, string>;
  fileUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: number;
};

export type QuickRateTag = 'يستاهل' | 'زحمة' | 'غالي' | 'للعوائل';
export const QUICK_RATE_TAGS: QuickRateTag[] = ['يستاهل', 'زحمة', 'غالي', 'للعوائل'];

export type PlaceQuickRating = {
  id: string;
  placeId: string;
  userId: string;
  stars: number;
  tags: QuickRateTag[];
  note: string | null;
  createdAt: number;
  user: { name: string; avatarUrl: string | null } | null;
};

export type NotificationType = 'friend_request' | 'friend_request_accepted' | 'trip_joined' | 'trip_added' | 'new_follower' | 'guide_application' | 'guide_message' | 'direct_message' | 'community_reply' | 'person_post' | 'person_trip' | 'person_visit' | 'trip_message' | 'support_reply' | 'staff_alert';

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  read: boolean;
  createdAt: number;
};
