export type AdminRole = 'owner' | 'mod' | 'editor' | 'analyst' | 'support';

export const ALL_ROLES: AdminRole[] = ['owner', 'mod', 'editor', 'analyst', 'support'];

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'مالك النظام',
  mod: 'مشرف محتوى',
  editor: 'محرر محتوى',
  analyst: 'محلل بيانات',
  support: 'دعم المستخدمين',
};

// A legacy admin (is_admin = true, admin_role not set yet) is treated as
// owner at this app layer only — the real security boundary is still
// is_admin in RLS, this just decides what the nav/UI shows.
export function effectiveRole(adminRole: string | null): AdminRole {
  if (adminRole && (ALL_ROLES as string[]).includes(adminRole)) return adminRole as AdminRole;
  return 'owner';
}

export type PageKey =
  | '/'
  | '/destinations'
  | '/country-info'
  | '/places'
  | '/place-suggestions'
  | '/guide-questions'
  | '/communities'
  | '/community-requests'
  | '/community-reports'
  | '/user-reports'
  | '/users'
  | '/notifications'
  | '/events'
  | '/curated-lists'
  | '/trip-packages'
  | '/season-highlights'
  | '/home-cards'
  | '/school-holidays'
  | '/posts-reviews'
  | '/support'
  | '/tour-guides'
  | '/analytics'
  | '/contact'
  | '/flags'
  | '/team'
  | '/audit'
  | '/system-health'
  | '/account';

export const PAGE_ROLES: Record<PageKey, AdminRole[] | '*'> = {
  '/': '*',
  '/destinations': ['owner', 'editor', 'mod'],
  '/country-info': ['owner', 'editor'],
  '/places': ['owner', 'editor', 'mod'],
  // Everyone who may read missed searches. The suggestions tab is for ANSWERS_SUGGESTIONS only.
  '/place-suggestions': ['owner', 'editor', 'mod', 'analyst'],
  // Same roles as the policy in 0082_guide_questions.sql.
  '/guide-questions': ['owner', 'editor', 'mod'],
  '/communities': ['owner', 'mod'],
  '/community-requests': ['owner', 'mod'],
  '/community-reports': ['owner', 'mod', 'support'],
  '/user-reports': ['owner', 'mod', 'support'],
  '/users': ['owner', 'mod', 'support'],
  '/notifications': ['owner', 'editor'],
  '/events': ['owner', 'editor', 'mod'],
  '/curated-lists': ['owner', 'editor'],
  // Same roles as the policy in 0097_staff_roles_and_guest_counts.sql.
  '/trip-packages': ['owner', 'editor'],
  // Same roles as the policies in 0083_message_alerts_and_season_photos.sql.
  '/season-highlights': ['owner', 'editor'],
  // Same roles as the policy in 0088_home_cards.sql.
  '/home-cards': ['owner', 'editor'],
  // Same roles as the policy in 0095_release_104.sql.
  '/school-holidays': ['owner', 'editor'],
  '/posts-reviews': ['owner', 'mod'],
  '/support': ['owner', 'mod', 'support'],
  // Same owner/mod pair as 0074_tour_guides.sql's "admins manage tour
  // guides" RLS policy — a role without that DB access shouldn't see the
  // nav item either.
  '/tour-guides': ['owner', 'mod'],
  '/analytics': ['owner', 'analyst'],
  '/contact': ['owner'],
  '/flags': ['owner'],
  '/team': ['owner'],
  '/audit': ['owner'],
  '/system-health': ['owner', 'analyst'],
  '/account': '*',
};

/** Who reads and answers place suggestions and clears missed searches, as in the database policies. */
export const ANSWERS_SUGGESTIONS: AdminRole[] = ['owner', 'editor', 'mod'];

export function canAccess(role: AdminRole, page: PageKey): boolean {
  const allowed = PAGE_ROLES[page];
  return allowed === '*' || allowed.includes(role);
}
