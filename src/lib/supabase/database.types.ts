/**
 * Types for the Supabase schema in `supabase/migrations`.
 *
 * Hand-written in the shape `supabase gen types typescript` produces — once the
 * project is linked, regenerate with:
 *   npx supabase gen types typescript --linked > src/lib/supabase/database.types.ts
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type RoomStatus = 'lobby' | 'active' | 'finished'
export type SetLogType = 'number' | 'W' | 'D'
export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other'
export type ReportStatus = 'open' | 'actioned' | 'dismissed'
export type AppEventName =
  | 'app_opened'
  | 'account_created'
  | 'routine_created'
  | 'session_finished'
  | 'room_created'
  | 'room_joined'
  | 'session_shared'
  | 'kudos_given'
  | 'user_followed'
  | 'review_requested'
  | 'install_banner_tapped'
  | 'workout_card_shared'
  | 'share_sheet_opened'
  | 'workout_card_saved'
  | 'workout_card_shared_instagram'
  | 'workout_card_shared_whatsapp'

// A type alias, not an interface: supabase-js needs rows assignable to Record<string, unknown>.
/** A room your partners are working out in, as the Friends tab gets it (get_partner_rooms). */
export type PartnerRoomRow = {
  id: string
  code: string
  status: RoomStatus
  routine_name: string
  routine_wtt: string
  created_at: string
  started_at: string | null
  exercise_order: number[] | null
  removed_slots: number[] | null
  added_exercises: string[] | null
  focus_slot: number | null
  /** Everyone who ever joined, as join_room counts toward its 8. */
  member_count: number
  /** Your partners still working out in it, in join order, with their names. */
  partner_ids: string[]
  partner_names: string[]
}

/** A routine on Explore, as get_explore_routines returns it. author_id null = written by WTX. */
export type ExploreRoutineRow = {
  id: string
  author_id: string | null
  author_name: string | null
  name: string
  raw_text: string
  created_at: string
  /** People who finished a workout from it, its author not counted. */
  trained_count: number
  by_followee: boolean
}

/** One of your own routines on Explore (get_my_shared_routines); week_* cover trains since Monday. */
export type MySharedRoutineRow = {
  id: string
  routine_id: string
  name: string
  raw_text: string
  updated_at: string
  trained_count: number
  week_count: number
  week_first_at: string | null
}

export type RoomRow = {
  id: string
  code: string
  host_id: string | null
  routine_name: string
  routine_wtt: string
  unit: string | null
  status: RoomStatus
  created_at: string
  started_at: string | null
  finished_at: string | null
  /** The host kept it off partners' Friends tab. Optional so a server without the column still reads. */
  is_private?: boolean
  /**
   * The host's order: a permutation of the routine's exercise slots; `null` is
   * the routine as written. Optional so a server without the column still reads.
   */
  exercise_order?: number[] | null
  /**
   * Routine slots the host removed for everyone. Optional so a server without
   * the column still reads.
   */
  removed_slots?: number[] | null
  /**
   * Exercises the host added mid-workout, by name; each takes the next slot
   * after the written routine's. Optional so a server without the column still reads.
   */
  added_exercises?: string[] | null
  /** Slot (as text) → the movement the host swapped into it. Optional, like the above. */
  swapped_slots?: Record<string, string> | null
  /** The slot the host is on right now; members follow it. Optional, like the above. */
  focus_slot?: number | null
  /** Goes up with every change to the host's plan; an older one is never applied over a newer one. */
  order_version?: number
}

/** What follow_by_code / follow_user return about the person followed (`public.profile_card`). */
export type ProfileCard = {
  id: string
  display_name: string
  bio: string
}

/**
 * A composite-returning RPC that returns SQL `null` comes back from PostgREST
 * as a row of nulls — join_room / follow_by_code do this for an unknown code.
 */
export type EmptyRow<T> = { [K in keyof T]: null }

export type Database = {
  public: {
    Tables: {
      profiles: {
        // invite_code exists but only its owner can read it, via my_invite_code()
        // (column-level SELECT) — so it isn't part of the readable row.
        Row: {
          id: string
          display_name: string
          bio: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          display_name: string
          bio?: string
          invite_code: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          display_name?: string
          bio?: string
        }
        Relationships: []
      }
      routine_sections: {
        Row: {
          id: string
          user_id: string
          name: string
          color: string
          position: number
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id: string
          user_id: string
          name: string
          color: string
          position?: number
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          name?: string
          color?: string
          position?: number
          deleted_at?: string | null
        }
        Relationships: []
      }
      routines: {
        Row: {
          id: string
          user_id: string
          section_id: string | null
          filename: string
          raw_text: string
          position: number
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id: string
          user_id: string
          section_id?: string | null
          filename: string
          raw_text: string
          position?: number
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          section_id?: string | null
          filename?: string
          raw_text?: string
          position?: number
          deleted_at?: string | null
        }
        Relationships: []
      }
      sessions: {
        Row: {
          id: string
          user_id: string
          routine_id: string | null
          room_id: string | null
          raw_text: string
          shared: boolean
          feed_snapshot: Json | null
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id: string
          user_id: string
          routine_id?: string | null
          room_id?: string | null
          raw_text: string
          shared?: boolean
          feed_snapshot?: Json | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          routine_id?: string | null
          room_id?: string | null
          raw_text?: string
          shared?: boolean
          feed_snapshot?: Json | null
          deleted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'sessions_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      rooms: {
        Row: RoomRow
        Insert: never
        Update: {
          status?: RoomStatus
        }
        Relationships: []
      }
      room_members: {
        Row: {
          room_id: string
          user_id: string
          joined_at: string
          finished_at: string | null
          /** When they left the running workout. Optional so a server without the column still reads. */
          left_at?: string | null
        }
        Insert: never
        Update: {
          finished_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'room_members_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'room_members_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      room_set_logs: {
        Row: {
          id: string
          room_id: string
          user_id: string
          exercise_name: string
          set_type: SetLogType
          weight: number
          reps: number
          completed_at: string
        }
        Insert: {
          id: string
          room_id: string
          user_id: string
          exercise_name: string
          set_type: SetLogType
          weight?: number
          reps?: number
          completed_at?: string
        }
        Update: {
          exercise_name?: string
          set_type?: SetLogType
          weight?: number
          reps?: number
        }
        Relationships: []
      }
      app_events: {
        Row: {
          id: number
          event: AppEventName
          user_id: string | null
          platform: string | null
          app_version: string | null
          source: string | null
          created_at: string
        }
        // Only these columns are granted; created_at is always the server's.
        Insert: {
          event: AppEventName
          user_id?: string | null
          platform?: string | null
          app_version?: string | null
          source?: string | null
        }
        Update: never
        Relationships: []
      }
      follows: {
        Row: {
          follower_id: string
          followee_id: string
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: 'follows_follower_id_fkey'
            columns: ['follower_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'follows_followee_id_fkey'
            columns: ['followee_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      session_kudos: {
        Row: {
          session_id: string
          user_id: string
          created_at: string
        }
        Insert: {
          session_id: string
          user_id: string
          created_at?: string
        }
        Update: never
        Relationships: [
          {
            foreignKeyName: 'session_kudos_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'session_kudos_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      user_blocks: {
        Row: {
          blocker_id: string
          blocked_id: string
          created_at: string
        }
        // Written only through the block_user RPC.
        Insert: never
        Update: never
        Relationships: []
      }
      content_reports: {
        // Insert-only from the app; reviewed in the dashboard.
        Row: {
          id: string
          reporter_id: string | null
          reported_user_id: string | null
          session_id: string | null
          shared_routine_id: string | null
          reason: ReportReason
          details: string
          status: ReportStatus
          created_at: string
        }
        Insert: {
          reported_user_id: string
          session_id?: string | null
          shared_routine_id?: string | null
          reason: ReportReason
          details?: string
        }
        Update: never
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      create_room: {
        Args: {
          p_routine_wtt: string
          p_routine_name: string
          p_unit?: string | null
          p_private?: boolean
        }
        Returns: RoomRow
      }
      get_partner_rooms: {
        Args: Record<PropertyKey, never>
        Returns: PartnerRoomRow[]
      }
      get_explore_routines: {
        Args: Record<PropertyKey, never>
        Returns: ExploreRoutineRow[]
      }
      get_my_shared_routines: {
        Args: Record<PropertyKey, never>
        Returns: MySharedRoutineRow[]
      }
      share_routine: {
        Args: { p_routine_id: string; p_name: string; p_raw_text: string }
        Returns: { id: string; updated_at: string }
      }
      stop_sharing_routine: {
        Args: { p_routine_id: string }
        Returns: undefined
      }
      record_explore_train: {
        Args: { p_shared_routine_id: string }
        Returns: undefined
      }
      set_room_routine: {
        Args: {
          p_room_id: string
          p_order: number[]
          p_removed: number[]
          p_added: string[]
          p_swaps: Record<string, string>
          p_focus: number | null
        }
        Returns: RoomRow
      }
      join_room: {
        Args: { p_code: string }
        Returns: RoomRow | EmptyRow<RoomRow>
      }
      leave_room: {
        Args: { p_room_id: string }
        Returns: undefined
      }
      room_host_beat: {
        Args: { p_room_id: string }
        Returns: undefined
      }
      claim_room_host: {
        Args: { p_room_id: string }
        Returns: RoomRow
      }
      follow_by_code: {
        Args: { p_code: string }
        Returns: ProfileCard | EmptyRow<ProfileCard>
      }
      follow_user: {
        Args: { p_user_id: string }
        Returns: ProfileCard
      }
      my_invite_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      rotate_invite_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_profile: {
        Args: { p_user_id: string }
        Returns: {
          id: string
          display_name: string
          bio: string
          created_at: string
          workout_count: number
          follower_count: number
          following_count: number
          i_follow: boolean
          follows_me: boolean
          trained_together: number
          workout_times: string[]
        }[]
      }
      get_session_likers: {
        Args: {
          p_session_id: string
          p_before?: string | null
          p_before_user?: string | null
          p_limit?: number
        }
        Returns: {
          user_id: string
          display_name: string
          liked_at: string
          i_follow: boolean
          follows_me: boolean
        }[]
      }
      block_user: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      get_blocked_users: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; display_name: string; blocked_at: string }[]
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: {
      profile_card: ProfileCard
    }
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
