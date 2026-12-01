export interface PublicEventInfo {
  budget_min: number;
  budget_max: number;
  exchange_date: string;
  location: string;
  rules: string;
  notes: string;
  registrations_open: boolean;
  draw_completed: boolean;
  draw_date: string | null;
  participant_count: number;
  self_registered_name: string | null;
}

export interface ParticipantSessionInfo {
  id: string;
  first_name: string;
  last_name: string;
  username: string;
  wishlist: string;
  has_viewed_assignment: boolean;
  draw_completed: boolean;
}

export interface RevealedRecipient {
  first_name: string;
  last_name: string;
  username: string;
  wishlist: string;
}

export interface AdminParticipant {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  username: string;
  personal_code: string;
  access_token: string;
  wishlist: string;
  owner_uid: string | null;
  has_viewed_assignment: boolean;
  last_viewed_at: string | null;
  created_at: string;
}

export interface AdminAssignment {
  id: string;
  participant_id: string;
  participant_name: string;
  recipient_id: string;
  recipient_name: string;
  has_viewed_assignment: boolean;
  last_viewed_at: string | null;
  draw_date: string;
}

export interface AdminSettings {
  budget_min: number;
  budget_max: number;
  exchange_date: string;
  location: string;
  rules: string;
  notes: string;
  registrations_open: boolean;
  draw_completed: boolean;
  draw_date: string | null;
  draw_epoch: string;
}

export interface AdminDashboardData {
  settings: AdminSettings;
  participants: AdminParticipant[];
  assignments: AdminAssignment[];
}
