export type ClientStatus = 'Inquiry' | 'Booked' | 'Completed' | 'Archived';

export type ClientSource = 'Manual' | 'HoneyBook';

export interface ClientCoordinates {
  lat: number;
  lng: number;
}

export interface ClientRecord {
  id: string;
  messageId?: string;
  honeybookUrl?: string;
  name: string;
  partnerName?: string;
  email: string;
  phone: string;
  instagram: string;
  location: string;
  coordinates?: ClientCoordinates;
  placeId?: string;
  geocodedAt?: string;
  dateInquired: string; // YYYY-MM-DD or ISO string
  sessionDate?: string; // YYYY-MM-DD or ISO string
  sessionType: string;
  status: ClientStatus;
  tags: string[];
  budget?: string;
  packageValue?: number;
  referralSource?: string;
  planner?: string;
  pinterest?: string;
  whatStoodOut?: string;
  source: ClientSource;
  notes: string;
  // Past shoot gallery preview fields
  pastShootUrl?: string;
  pastShootCoverUrl?: string;
  pastShootIconUrl?: string;
  pastShootTitle?: string;
  // Pinterest board aesthetic preview fields
  pinterestCoverUrl?: string;
  pinterestTitle?: string;
  pinterestPreviewImages?: string[];
  pinterestFetchedUrl?: string;
  // Instagram profile preview fields
  instagramAvatarUrl?: string;
  instagramTitle?: string;
  instagramBio?: string;
  instagramPreviewImages?: string[];
  instagramFetchedHandle?: string;
  // Modeling List shoot planning fields
  modelingConcept?: string;
  modelingLocation?: string;
  modelingPricing?: string;
  modelingNotes?: string;
  createdAt: string;
}

export type SortField = 'dateInquiredDesc' | 'dateInquiredAsc' | 'nameAsc' | 'sessionTypeAsc' | 'locationAsc';

export type SearchScope =
  | 'all'
  | 'name'
  | 'email'
  | 'phone'
  | 'location'
  | 'notes'
  | 'tags'
  | 'instagram';

export type DateFieldTarget = 'dateInquired' | 'sessionDate';

export type DateRangePreset =
  | 'all'
  | 'past_week'
  | 'past_month'
  | 'past_3_months'
  | 'past_6_months'
  | 'past_year'
  | 'older_than'
  | 'newer_than'
  | 'custom_range'
  | `year:${string}`;

export interface DateFilterState {
  field: DateFieldTarget;
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
}

export interface ParsedClientDraft {
  tempId: string;
  messageId?: string;
  honeybookUrl?: string;
  name: string;
  partnerName?: string;
  email: string;
  phone: string;
  instagram: string;
  location: string;
  dateInquired: string;
  sessionDate: string;
  sessionType: string;
  status: ClientStatus;
  tags: string[];
  budget?: string;
  packageValue?: number;
  referralSource?: string;
  planner?: string;
  pinterest?: string;
  whatStoodOut?: string;
  notes: string;
  selected: boolean;
  isDuplicate: boolean;
}
