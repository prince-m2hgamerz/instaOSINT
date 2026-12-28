export interface BioLinkItem {
  url: string | null;
  title: string | null;
  link_type: string | null;
  is_pinned: boolean;
  link_id: string | null;
}

export interface HighlightItem {
  id: string | null;
  title: string | null;
  cover_url: string | null;
  owner_username: string | null;
}

export interface ThreadsInfo {
  badge_label: string | null;
  show_badge: boolean;
}

export interface ProfileData {
  id: string;
  username: string;
  full_name: string | null;
  biography: string | null;
  profile_url: string | null;
  profile_pic_url: string | null;
  follower_count: number | null;
  following_count: number | null;
  post_count: number | null;
  post_count_text: string | null;
  is_private: boolean;
  is_verified: boolean;
  is_memorialized: boolean;
  is_unpublished: boolean;
  has_any_clips: boolean;
  is_coppa_enforced: boolean | null;
  latest_reel_media_unix: number | null;
  latest_reel_media_iso: string | null;
  bio_links: BioLinkItem[];
  linked_facebook: Record<string, unknown> | null;
  threads: ThreadsInfo;
  pronouns: string[];
  account_badges: unknown[];
  highlights: HighlightItem[];
  highlights_has_next_page: boolean;
  og_title: string | null;
  og_description: string | null;
  field_errors?: string[];
}

export interface AuthorRef {
  id: string | null;
  username: string | null;
}

export interface PostItem {
  id: string;
  shortcode: string | null;
  url: string | null;
  type: string | null;
  media_type: number | null;
  media_type_name: string;
  product_type: string | null;
  caption: string | null;
  accessibility_caption: string | null;
  image_url: string | null;
  carousel_media_count: number | null;
  author: AuthorRef | null;
  is_collaboration: boolean;
  estimated_taken_at: string | null;
}

export interface ReelItem {
  id: string;
  shortcode: string | null;
  url: string | null;
  type: string | null;
  product_type: string | null;
  image_url: string | null;
  like_count: number | null;
  comment_count: number | null;
  play_count: number | null;
  like_and_view_counts_disabled: boolean;
  is_pinned: boolean;
  author: AuthorRef | null;
  is_collaboration: boolean;
  estimated_taken_at: string | null;
}

export interface PageInfo {
  has_next_page: boolean;
  end_cursor: string | null;
}

export interface FullReport {
  queried_username: string;
  retrieved_at: string;
  profile: ProfileData;
  posts: PostItem[];
  reels: ReelItem[];
  counts: {
    posts_returned: number;
    reels_returned: number;
  };
  pagination: {
    posts: PageInfo;
    reels: PageInfo;
  };
  warnings: string[];
}

export interface PaginatedTabResponse<T> {
  username: string;
  items: T[];
  pagination: PageInfo;
  warnings: string[];
}

export interface HealthStatus {
  ok: boolean;
  configured: boolean;
  missing_env: string[];
  runtime: string;
  endpoints: string[];
}

export interface ApiErrorPayload {
  error: string;
  code?: string;
  missing_env?: string[];
}

export interface RecentSearch {
  username: string;
  full_name: string | null;
  profile_pic_url: string | null;
  is_verified: boolean;
}

export interface VideoVersion {
  url: string;
  type: number | null;
  width: number | null;
  height: number | null;
}

export interface CarouselSlide {
  id: string;
  media_type: number | null;
  media_type_name: string;
  image_url: string | null;
  video_url: string | null;
  video_versions: VideoVersion[];
  width: number | null;
  height: number | null;
  accessibility_caption: string | null;
}

export interface AudioInfo {
  title: string | null;
  artist: string | null;
  is_original: boolean;
  is_trending: boolean;
}

export interface MediaAuthorDetail {
  id: string;
  username: string;
  full_name: string | null;
  profile_pic_url: string | null;
  is_verified: boolean;
}

export interface MediaDetail {
  id: string;
  shortcode: string | null;
  url: string;
  media_type: number | null;
  media_type_name: string;
  product_type: string | null;
  author?: MediaAuthorDetail | null;
  image_url: string | null;
  video_url: string | null;
  video_versions: VideoVersion[];
  has_audio: boolean | null;
  audio?: AudioInfo | null;
  width: number | null;
  height: number | null;
  caption: string | null;
  accessibility_caption: string | null;
  like_count: number | null;
  comment_count: number | null;
  like_and_view_counts_disabled: boolean;
  taken_at_unix: number | null;
  taken_at_iso: string | null;
  location: { id: string | number | null; name: string } | null;
  carousel_media: CarouselSlide[];
}

export interface ExploreSection {
  id: string;
  title: string;
}

export interface ExploreReelItem {
  id: string;
  shortcode: string;
  url: string;
  image_url: string | null;
  video_url: string;
  video_versions: VideoVersion[];
  topic: string | null;
  keyword: string | null;
  media_count: number | null;
  section: string;
  section_title: string;
  rank: number | null;
}

export interface ExploreReelsResponse {
  retrieved_at: string;
  sections: ExploreSection[];
  items: ExploreReelItem[];
  total: number;
}

export interface HomeStoryUser {
  id: string;
  username: string;
  full_name: string | null;
  profile_pic_url: string | null;
  is_verified: boolean;
  has_story: boolean;
  highlights_count: number;
}

export interface HomeSuggestionUser {
  id: string;
  username: string;
  full_name: string | null;
  profile_pic_url: string | null;
  is_verified: boolean;
  follower_count: number | null;
}

export interface HomeFeedItem {
  kind: "post" | "reel";
  owner: MediaAuthorDetail;
  id: string;
  shortcode: string | null;
  url: string | null;
  type: string | null;
  media_type?: number | null;
  media_type_name?: string;
  product_type: string | null;
  caption?: string | null;
  accessibility_caption?: string | null;
  image_url: string | null;
  carousel_media_count?: number | null;
  like_count?: number | null;
  comment_count?: number | null;
  play_count?: number | null;
  like_and_view_counts_disabled?: boolean;
  author: AuthorRef | null;
  is_collaboration: boolean;
  estimated_taken_at: string | null;
}

export interface HomeFeedResponse {
  retrieved_at: string;
  stories: HomeStoryUser[];
  feed: HomeFeedItem[];
  suggestions: HomeSuggestionUser[];
}

export type ProfileTab = "posts" | "reels" | "osint";
