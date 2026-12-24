import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import CustomTabBar from './CustomTabBar';
import HomeScreen from '../screens/HomeScreen';
import DiscoverScreen from '../screens/DiscoverScreen';
import TripsScreen from '../screens/TripsScreen';
import ChatScreen from '../screens/ChatScreen';
import ProfileScreen from '../screens/ProfileScreen';
import PlaceDetailScreen from '../screens/PlaceDetailScreen';
import DestinationDetailScreen from '../screens/DestinationDetailScreen';
import ResultsScreen from '../screens/ResultsScreen';
import TripDetailScreen from '../screens/TripDetailScreen';
import CreateTripScreen from '../screens/CreateTripScreen';
import TripReadyScreen from '../screens/TripReadyScreen';
import TripMembersScreen from '../screens/TripMembersScreen';
import TripDatesVoteScreen from '../screens/TripDatesVoteScreen';
import TripSummaryScreen from '../screens/TripSummaryScreen';
import TripCardScreen from '../screens/TripCardScreen';
import DayMapScreen from '../screens/DayMapScreen';
import DocumentsScreen from '../screens/DocumentsScreen';
import DocumentViewScreen from '../screens/DocumentViewScreen';
import JoinTripScreen from '../screens/JoinTripScreen';
import GroupChatScreen from '../screens/GroupChatScreen';
import GuideChatScreen from '../screens/GuideChatScreen';
import CommunityChatScreen from '../screens/CommunityChatScreen';
import CommunityRequestScreen from '../screens/CommunityRequestScreen';
import PublishedTripScreen from '../screens/PublishedTripScreen';
import AddFriendScreen from '../screens/AddFriendScreen';
import FriendsScreen from '../screens/FriendsScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import EventsScreen from '../screens/EventsScreen';
import EventDetailScreen from '../screens/EventDetailScreen';
import ContactScreen from '../screens/ContactScreen';
import SupportScreen from '../screens/SupportScreen';
import NewSupportTicketScreen from '../screens/NewSupportTicketScreen';
import SupportTicketScreen from '../screens/SupportTicketScreen';
import CuratedListScreen from '../screens/CuratedListScreen';
import TrendingScreen from '../screens/TrendingScreen';
import SavedPlacesScreen from '../screens/SavedPlacesScreen';
import BlockedUsersScreen from '../screens/BlockedUsersScreen';
import FriendChatScreen from '../screens/FriendChatScreen';
import LocationShareScreen from '../screens/LocationShareScreen';
import LocationViewScreen from '../screens/LocationViewScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import TravelPreferencesScreen from '../screens/TravelPreferencesScreen';
import InterestsScreen from '../screens/InterestsScreen';
import FavoriteDestinationsScreen from '../screens/FavoriteDestinationsScreen';
import PassportScreen from '../screens/PassportScreen';
import PersonalInfoScreen from '../screens/PersonalInfoScreen';
import ChangePasswordScreen from '../screens/ChangePasswordScreen';
import YearWrappedScreen from '../screens/YearWrappedScreen';
import OccasionScreen from '../screens/OccasionScreen';
import NotificationDeliveryStatusScreen from '../screens/NotificationDeliveryStatusScreen';
import AddLoyaltyMembershipScreen from '../screens/AddLoyaltyMembershipScreen';
import AddWishlistItemScreen from '../screens/AddWishlistItemScreen';
import PersonalDocumentsScreen from '../screens/PersonalDocumentsScreen';
import AddVisitedPlaceScreen from '../screens/AddVisitedPlaceScreen';
import CheckInSearchScreen from '../screens/CheckInSearchScreen';
import CheckInVenueScreen from '../screens/CheckInVenueScreen';
import MyCheckInsScreen from '../screens/MyCheckInsScreen';
import UserProfileScreen from '../screens/UserProfileScreen';
import UserPassportScreen from '../screens/UserPassportScreen';
import FollowListScreen from '../screens/FollowListScreen';
import AddTravelPostScreen from '../screens/AddTravelPostScreen';
import WalletScreen from '../screens/WalletScreen';
import SettingsScreen from '../screens/SettingsScreen';
import OnboardingQuizScreen from '../screens/OnboardingQuizScreen';
import CountrySettingScreen from '../screens/CountrySettingScreen';
import CurrencySettingScreen from '../screens/CurrencySettingScreen';
import CurrencyConverterScreen from '../screens/CurrencyConverterScreen';
import AppearanceSettingScreen from '../screens/AppearanceSettingScreen';
import AboutScreen from '../screens/AboutScreen';
import ImageCreditsScreen from '../screens/ImageCreditsScreen';
import TermsScreen from '../screens/TermsScreen';
import PrivacyPolicyScreen from '../screens/PrivacyPolicyScreen';
import TripTemplatesScreen from '../screens/TripTemplatesScreen';
import TripTemplateDetailScreen from '../screens/TripTemplateDetailScreen';
import DiscoverTripsScreen from '../screens/DiscoverTripsScreen';
import TripPackagesScreen from '../screens/TripPackagesScreen';
import TripPackageDetailScreen from '../screens/TripPackageDetailScreen';
import CreateTripTemplateScreen from '../screens/CreateTripTemplateScreen';
import AdminDashboardScreen from '../screens/AdminDashboardScreen';
import AdminEditDestinationScreen from '../screens/AdminEditDestinationScreen';
import AdminEditPlaceScreen from '../screens/AdminEditPlaceScreen';
import AdminNotificationsScreen from '../screens/AdminNotificationsScreen';
import TourGuidesScreen from '../screens/TourGuidesScreen';
import TourGuideProfileScreen from '../screens/TourGuideProfileScreen';
import TourGuideChatScreen from '../screens/TourGuideChatScreen';
import TourGuideApplyScreen from '../screens/TourGuideApplyScreen';
import TourGuideInboxScreen from '../screens/TourGuideInboxScreen';
import { opensFullScreen } from './fullScreen';
import type { MainTabParamList, RootStackParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  return (
    <Tab.Navigator
      initialRouteName="Home"
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <CustomTabBar {...props} />}
    >
      {/*
        Declaration order here is deliberate, not incidental: CustomTabBar
        renders `state.routes` with a plain `flexDirection: 'row'` (not
        'row-reverse' — see the note above that style in CustomTabBar.tsx),
        so the LAST screen declared ends up at the visual right edge and the
        FIRST at the visual left edge. Declaring Home last puts it at the
        right — matching yalla-handoff/SPEC.md's BottomNav order ("الرئيسية،
        اكتشف، رحلاتي، المحادثة، حسابي", which reads right-to-left as Home,
        Discover, Trips, Chat, Profile) and the layout users are already used
        to. A prior session flipped CustomTabBar to 'row-reverse' assuming
        this array was already in natural reading order, which instead
        pushed Home to the left and Profile to the right — reverted in
        3a52486 ("Revert bottom tab bar order back to original"). Don't
        re-flip one side (this order, or CustomTabBar's flexDirection)
        without the other.
      */}
      <Tab.Screen name="Profile" component={ProfileScreen} />
      <Tab.Screen name="Chat" component={ChatScreen} />
      <Tab.Screen name="Trips" component={TripsScreen} />
      <Tab.Screen name="Discover" component={DiscoverScreen} />
      <Tab.Screen name="Home" component={HomeScreen} />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  return (
    <Stack.Navigator
      screenOptions={({ route, navigation }) => ({
        headerShown: false,
        ...(opensFullScreen(route, navigation.getState().routes) ? { presentation: 'fullScreenModal' as const } : null),
      })}
    >
      <Stack.Screen name="MainTabs" component={MainTabs} />
      <Stack.Screen name="PlaceDetail" component={PlaceDetailScreen} />
      <Stack.Screen name="DestinationDetail" component={DestinationDetailScreen} />
      <Stack.Screen name="Results" component={ResultsScreen} />
      {/* Screens with getId keep one copy per trip, chat or ticket: with `pop`,
          going to it again returns to it, and another chat never takes over its draft. */}
      <Stack.Screen name="TripDetail" component={TripDetailScreen} getId={({ params }) => params.tripId} />
      <Stack.Screen name="CreateTrip" component={CreateTripScreen} />
      <Stack.Screen name="TripReady" component={TripReadyScreen} />
      <Stack.Screen name="TripMembers" component={TripMembersScreen} />
      <Stack.Screen name="TripDatesVote" component={TripDatesVoteScreen} />
      <Stack.Screen name="TripSummary" component={TripSummaryScreen} />
      <Stack.Screen name="TripCard" component={TripCardScreen} />
      <Stack.Screen name="DayMap" component={DayMapScreen} />
      <Stack.Screen name="Documents" component={DocumentsScreen} />
      <Stack.Screen name="DocumentView" component={DocumentViewScreen} />
      <Stack.Screen name="JoinTrip" component={JoinTripScreen} />
      <Stack.Screen name="GroupChat" component={GroupChatScreen} getId={({ params }) => params.tripId} />
      <Stack.Screen name="GuideChat" component={GuideChatScreen} />
      <Stack.Screen name="CommunityChat" component={CommunityChatScreen} />
      <Stack.Screen name="CommunityRequest" component={CommunityRequestScreen} />
      <Stack.Screen name="PublishedTrip" component={PublishedTripScreen} />
      <Stack.Screen name="AddFriend" component={AddFriendScreen} />
      <Stack.Screen name="Friends" component={FriendsScreen} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen name="Events" component={EventsScreen} />
      <Stack.Screen name="EventDetail" component={EventDetailScreen} />
      <Stack.Screen name="Contact" component={ContactScreen} />
      <Stack.Screen name="Support" component={SupportScreen} />
      <Stack.Screen name="NewSupportTicket" component={NewSupportTicketScreen} />
      <Stack.Screen name="SupportTicket" component={SupportTicketScreen} getId={({ params }) => params.ticketId} />
      <Stack.Screen name="CuratedList" component={CuratedListScreen} />
      <Stack.Screen name="Trending" component={TrendingScreen} />
      <Stack.Screen name="SavedPlaces" component={SavedPlacesScreen} />
      <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
      <Stack.Screen name="FriendChat" component={FriendChatScreen} getId={({ params }) => params.friendId} />
      <Stack.Screen name="LocationShare" component={LocationShareScreen} />
      <Stack.Screen name="LocationView" component={LocationViewScreen} />
      <Stack.Screen name="EditProfile" component={EditProfileScreen} />
      <Stack.Screen name="TravelPreferences" component={TravelPreferencesScreen} />
      <Stack.Screen name="Interests" component={InterestsScreen} />
      <Stack.Screen name="FavoriteDestinations" component={FavoriteDestinationsScreen} />
      <Stack.Screen name="Passport" component={PassportScreen} />
      <Stack.Screen name="PersonalInfo" component={PersonalInfoScreen} />
      <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
      <Stack.Screen name="YearWrapped" component={YearWrappedScreen} />
      <Stack.Screen name="Occasion" component={OccasionScreen} />
      <Stack.Screen name="NotificationDeliveryStatus" component={NotificationDeliveryStatusScreen} />
      <Stack.Screen name="AddLoyaltyMembership" component={AddLoyaltyMembershipScreen} />
      <Stack.Screen name="AddWishlistItem" component={AddWishlistItemScreen} />
      <Stack.Screen name="AddVisitedPlace" component={AddVisitedPlaceScreen} />
      <Stack.Screen name="CheckInSearch" component={CheckInSearchScreen} />
      <Stack.Screen name="CheckInVenue" component={CheckInVenueScreen} />
      <Stack.Screen name="MyCheckIns" component={MyCheckInsScreen} />
      <Stack.Screen name="UserProfile" component={UserProfileScreen} />
      <Stack.Screen name="UserPassport" component={UserPassportScreen} />
      <Stack.Screen name="FollowList" component={FollowListScreen} />
      <Stack.Screen name="AddTravelPost" component={AddTravelPostScreen} />
      <Stack.Screen name="Wallet" component={WalletScreen} />
      <Stack.Screen name="PersonalDocuments" component={PersonalDocumentsScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="OnboardingQuiz" component={OnboardingQuizScreen} />
      <Stack.Screen name="CountrySetting" component={CountrySettingScreen} />
      <Stack.Screen name="CurrencySetting" component={CurrencySettingScreen} />
      <Stack.Screen name="CurrencyConverter" component={CurrencyConverterScreen} />
      <Stack.Screen name="AppearanceSetting" component={AppearanceSettingScreen} />
      <Stack.Screen name="About" component={AboutScreen} />
      <Stack.Screen name="ImageCredits" component={ImageCreditsScreen} />
      <Stack.Screen name="Terms" component={TermsScreen} />
      <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
      <Stack.Screen name="TripTemplates" component={TripTemplatesScreen} />
      <Stack.Screen name="TripTemplateDetail" component={TripTemplateDetailScreen} />
      <Stack.Screen name="DiscoverTrips" component={DiscoverTripsScreen} />
      <Stack.Screen name="TripPackages" component={TripPackagesScreen} />
      <Stack.Screen name="TripPackageDetail" component={TripPackageDetailScreen} />
      <Stack.Screen name="CreateTripTemplate" component={CreateTripTemplateScreen} />
      <Stack.Screen name="AdminDashboard" component={AdminDashboardScreen} />
      <Stack.Screen name="AdminEditDestination" component={AdminEditDestinationScreen} />
      <Stack.Screen name="AdminEditPlace" component={AdminEditPlaceScreen} />
      <Stack.Screen name="AdminNotifications" component={AdminNotificationsScreen} />
      <Stack.Screen name="TourGuides" component={TourGuidesScreen} />
      <Stack.Screen name="TourGuideProfile" component={TourGuideProfileScreen} />
      <Stack.Screen name="TourGuideChat" component={TourGuideChatScreen} getId={({ params }) => params.conversationId} />
      <Stack.Screen name="TourGuideApply" component={TourGuideApplyScreen} />
      <Stack.Screen name="TourGuideInbox" component={TourGuideInboxScreen} />
    </Stack.Navigator>
  );
}
