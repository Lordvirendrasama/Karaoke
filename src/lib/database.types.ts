export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'transition';
export type SourceType = 'youtube' | 'local';
export type QueueItemStatus = 'queued' | 'playing' | 'completed' | 'skipped';
export type GuestRequestStatus = 'pending' | 'accepted' | 'rejected';

export type EventStateRow = {
  id: number;
  accepting_requests: boolean;
  queue_ending: boolean;
  event_ended: boolean;
  playback_status: PlaybackStatus;
  current_item_id: string | null;
  playback_position_sec: number;
  updated_at: string;
};

export type QueueItemRow = {
  id: string;
  singer_name: string;
  song_title: string;
  artist: string;
  source_type: SourceType;
  youtube_video_id: string | null;
  youtube_url: string | null;
  local_file_id: string | null;
  local_file_name: string | null;
  artwork_url: string | null;
  position: number;
  status: QueueItemStatus;
  created_at: string;
};

export type GuestRequestRow = {
  id: string;
  guest_name: string;
  song_title: string;
  artist: string;
  status: GuestRequestStatus;
  assigned_queue_item_id: string | null;
  created_at: string;
};

export type DefaultVersionRow = {
  id: string;
  song_title: string;
  artist: string;
  tag: string | null;
  video_id: string;
  video_title: string;
  channel_title: string;
  thumbnail_url: string;
  saved_at: string;
};

export type Database = {
  public: {
    Tables: {
      event_state: {
        Row: EventStateRow;
        Insert: Partial<EventStateRow> & { id?: number };
        Update: Partial<EventStateRow>;
        Relationships: [];
      };
      queue_items: {
        Row: QueueItemRow;
        Insert: Omit<QueueItemRow, 'id' | 'created_at' | 'status'> & {
          id?: string;
          created_at?: string;
          status?: QueueItemStatus;
        };
        Update: Partial<QueueItemRow>;
        Relationships: [];
      };
      guest_requests: {
        Row: GuestRequestRow;
        Insert: Omit<GuestRequestRow, 'id' | 'created_at' | 'status' | 'assigned_queue_item_id'> & {
          id?: string;
          created_at?: string;
          status?: GuestRequestStatus;
          assigned_queue_item_id?: string | null;
        };
        Update: Partial<GuestRequestRow>;
        Relationships: [];
      };
      default_versions: {
        Row: DefaultVersionRow;
        Insert: Omit<DefaultVersionRow, 'saved_at'> & { saved_at?: string };
        Update: Partial<DefaultVersionRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
