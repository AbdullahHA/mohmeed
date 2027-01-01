import type { Destination } from '../../data/destinations';
import { findDestinationByName, NEUTRAL_COVER } from '../../lib/tripDestination';
import type {
  BudgetItem,
  ChecklistItem,
  ItineraryItem,
  TravelerType,
  Trip,
  TripDatesMode,
  TripNeed,
  TripPerson,
  TripSettlement,
} from '../../types';
import type { NewBudgetItem } from '../AppState';

// How a trip and what is in it look in the database, and in the app.

export const mapBudgetRow = (row: any): BudgetItem => ({
  id: row.id,
  category: row.category,
  label: row.label,
  amount: Number(row.amount) || 0,
  paidBy: row.paid_by ?? null,
  splitBetween: row.split_between ?? [],
  spentOn: row.spent_on ?? null,
  createdAt: row.created_at ?? null,
});

export const budgetRow = (item: Partial<NewBudgetItem>) => ({
  category: item.category,
  label: item.label,
  amount: item.amount,
  paid_by: item.paidBy,
  split_between: item.splitBetween,
  spent_on: item.spentOn,
});

export const mapSettlementRow = (row: any): TripSettlement => ({
  id: row.id,
  fromId: row.from_id,
  toId: row.to_id,
  amount: Number(row.amount) || 0,
});

export const mapItineraryRow = (row: any): ItineraryItem => ({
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

export const mapChecklistRow = (row: any): ChecklistItem => ({
  id: row.id,
  group: row.group_name,
  title: row.title,
  assigneeId: row.assignee_id ?? null,
  personId: row.person_id ?? null,
  dueDate: row.due_date ?? null,
  done: row.done,
});

export const mapPersonRow = (row: any): TripPerson => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  needs: row.needs ?? [],
  addedBy: row.added_by ?? null,
  source: row.source,
});

/** `destinations` gives a trip without a cover the photo of its city. */
export const mapTripRow = (row: any, destinations: Destination[]): Trip => {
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
      : findDestinationByName(destinations, row.destination)?.image ?? NEUTRAL_COVER,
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

export const TRIP_SELECT =
  'id,owner_id,title,destination,cover_image_url,start_date,end_date,budget_total,share_code,is_published,' +
  'traveler_type,needs,dates_mode,flexible_month,flexible_days,' +
  'owner:profiles!trips_owner_id_fkey(name,avatar_url),trip_members(profile_id,role,profile:profiles(name,avatar_url)),' +
  'budget_items(id,category,label,amount,paid_by,split_between,spent_on,created_at),' +
  'itinerary_items(id,day,time,title,note,item_date,day_number,slot,added_by,place_id,kind,done),' +
  'trip_checklist(id,group_name,title,assignee_id,due_date,done)';
