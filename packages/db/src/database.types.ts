export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      activities: {
        Row: {
          actor_id: string | null;
          actor_kind: Database['public']['Enums']['actor_kind'];
          contact_id: string;
          created_at: string;
          id: number;
          is_demo: boolean;
          payload: NonNullable<Json>;
          type: Database['public']['Enums']['activity_type'];
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          actor_kind: Database['public']['Enums']['actor_kind'];
          contact_id: string;
          created_at?: string;
          id?: never;
          is_demo?: boolean;
          payload?: NonNullable<Json>;
          type: Database['public']['Enums']['activity_type'];
        };
        Update: {
          actor_id?: string | null;
          actor_kind?: Database['public']['Enums']['actor_kind'];
          contact_id?: string;
          created_at?: string;
          id?: never;
          is_demo?: boolean;
          payload?: NonNullable<Json>;
          type?: Database['public']['Enums']['activity_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'activities_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'activities_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
        ];
      };
      ai_faqs: {
        Row: {
          answer: string;
          created_at: string;
          enabled: boolean;
          id: string;
          position: number;
          question: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          answer?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          position: number;
          question: string;
          updated_at?: string;
        };
        Update: {
          answer?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          position?: number;
          question?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ai_settings: {
        Row: {
          can_state_prices: boolean;
          enabled: boolean;
          handoff_alert_minutes: number;
          handoff_notes: string;
          handoff_on_qualified: boolean;
          handoff_on_visit_scheduled: boolean;
          id: number;
          max_installments: number | null;
          payment_condition: string;
          payment_methods: Database['public']['Enums']['sale_payment_method'][];
          store_offering: string;
          updated_at: string;
          updated_by: string | null;
          visit_cities: string[];
          workshop_user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          can_state_prices?: boolean;
          enabled?: boolean;
          handoff_alert_minutes?: number;
          handoff_notes?: string;
          handoff_on_qualified?: boolean;
          handoff_on_visit_scheduled?: boolean;
          id?: number;
          max_installments?: number | null;
          payment_condition?: string;
          payment_methods?: Database['public']['Enums']['sale_payment_method'][];
          store_offering?: string;
          updated_at?: string;
          updated_by?: string | null;
          visit_cities?: string[];
          workshop_user_id?: string | null;
        };
        Update: {
          can_state_prices?: boolean;
          enabled?: boolean;
          handoff_alert_minutes?: number;
          handoff_notes?: string;
          handoff_on_qualified?: boolean;
          handoff_on_visit_scheduled?: boolean;
          id?: number;
          max_installments?: number | null;
          payment_condition?: string;
          payment_methods?: Database['public']['Enums']['sale_payment_method'][];
          store_offering?: string;
          updated_at?: string;
          updated_by?: string | null;
          visit_cities?: string[];
          workshop_user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_settings_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ai_settings_workshop_user_id_fkey';
            columns: ['workshop_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      ai_turns: {
        Row: {
          cached_prompt_tokens: number;
          completion_tokens: number;
          conversation_id: string | null;
          created_at: string;
          error: string | null;
          handoff: Json | null;
          id: string;
          input: NonNullable<Json>;
          is_demo: boolean;
          latency_ms: number | null;
          mode: Database['public']['Enums']['ai_mode'];
          model: string;
          output: NonNullable<Json>;
          prompt_tokens: number;
          rounds: number;
          test_session_id: string | null;
          tool_calls: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          cached_prompt_tokens?: number;
          completion_tokens?: number;
          conversation_id?: string | null;
          created_at?: string;
          error?: string | null;
          handoff?: Json | null;
          id?: string;
          input: NonNullable<Json>;
          is_demo?: boolean;
          latency_ms?: number | null;
          mode: Database['public']['Enums']['ai_mode'];
          model: string;
          output: NonNullable<Json>;
          prompt_tokens?: number;
          rounds?: number;
          test_session_id?: string | null;
          tool_calls?: NonNullable<Json>;
        };
        Update: {
          cached_prompt_tokens?: number;
          completion_tokens?: number;
          conversation_id?: string | null;
          created_at?: string;
          error?: string | null;
          handoff?: Json | null;
          id?: string;
          input?: NonNullable<Json>;
          is_demo?: boolean;
          latency_ms?: number | null;
          mode?: Database['public']['Enums']['ai_mode'];
          model?: string;
          output?: NonNullable<Json>;
          prompt_tokens?: number;
          rounds?: number;
          test_session_id?: string | null;
          tool_calls?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_turns_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
        ];
      };
      ai_usage_events: {
        Row: {
          ai_turn_id: string | null;
          audio_seconds: number | null;
          cached_input_tokens: number;
          conversation_id: string | null;
          cost_usd: number | null;
          created_at: string;
          error: string | null;
          id: number;
          input_tokens: number;
          is_demo: boolean;
          latency_ms: number | null;
          mode: Database['public']['Enums']['ai_mode'];
          model: string;
          output_tokens: number;
          price_version: string;
          purpose: Database['public']['Enums']['ai_usage_purpose'];
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_turn_id?: string | null;
          audio_seconds?: number | null;
          cached_input_tokens?: number;
          conversation_id?: string | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: never;
          input_tokens?: number;
          is_demo?: boolean;
          latency_ms?: number | null;
          mode: Database['public']['Enums']['ai_mode'];
          model: string;
          output_tokens?: number;
          price_version: string;
          purpose: Database['public']['Enums']['ai_usage_purpose'];
          user_id?: string | null;
        };
        Update: {
          ai_turn_id?: string | null;
          audio_seconds?: number | null;
          cached_input_tokens?: number;
          conversation_id?: string | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: never;
          input_tokens?: number;
          is_demo?: boolean;
          latency_ms?: number | null;
          mode?: Database['public']['Enums']['ai_mode'];
          model?: string;
          output_tokens?: number;
          price_version?: string;
          purpose?: Database['public']['Enums']['ai_usage_purpose'];
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_usage_events_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ai_usage_events_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      app_settings: {
        Row: {
          ai_debounce_seconds: number;
          auto_lost_days: number;
          automations_enabled: boolean;
          id: number;
          qualified_alert_minutes: number;
          read_receipts_enabled: boolean;
          unanswered_alert_minutes: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_debounce_seconds?: number;
          auto_lost_days?: number;
          automations_enabled?: boolean;
          id?: number;
          qualified_alert_minutes?: number;
          read_receipts_enabled?: boolean;
          unanswered_alert_minutes?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          ai_debounce_seconds?: number;
          auto_lost_days?: number;
          automations_enabled?: boolean;
          id?: number;
          qualified_alert_minutes?: number;
          read_receipts_enabled?: boolean;
          unanswered_alert_minutes?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'app_settings_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string | null;
          id: number;
          new: Json | null;
          old: Json | null;
          record_id: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string | null;
          id?: never;
          new?: Json | null;
          old?: Json | null;
          record_id: string;
          table_name: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string | null;
          id?: never;
          new?: Json | null;
          old?: Json | null;
          record_id?: string;
          table_name?: string;
        };
        Relationships: [];
      };
      automation_message_media: {
        Row: {
          code: Database['public']['Enums']['automation_code'];
          created_at: string;
          created_by: string | null;
          id: string;
          position: number;
          saved_file_id: string | null;
          source_media_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: Database['public']['Enums']['automation_code'];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          position: number;
          saved_file_id?: string | null;
          source_media_id?: string | null;
        };
        Update: {
          code?: Database['public']['Enums']['automation_code'];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          position?: number;
          saved_file_id?: string | null;
          source_media_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'automation_message_media_code_fkey';
            columns: ['code'];
            isOneToOne: false;
            referencedRelation: 'automation_messages';
            referencedColumns: ['code'];
          },
          {
            foreignKeyName: 'automation_message_media_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'automation_message_media_saved_file_id_fkey';
            columns: ['saved_file_id'];
            isOneToOne: false;
            referencedRelation: 'saved_files';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'automation_message_media_source_media_id_fkey';
            columns: ['source_media_id'];
            isOneToOne: false;
            referencedRelation: 'product_media';
            referencedColumns: ['id'];
          },
        ];
      };
      automation_messages: {
        Row: {
          ai_written: boolean;
          code: Database['public']['Enums']['automation_code'];
          created_at: string;
          enabled: boolean;
          name_pt: string;
          send_mode: Database['public']['Enums']['automation_send_mode'];
          template: string;
          timing: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_written?: boolean;
          code: Database['public']['Enums']['automation_code'];
          created_at?: string;
          enabled: boolean;
          name_pt: string;
          send_mode: Database['public']['Enums']['automation_send_mode'];
          template: string;
          timing: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          ai_written?: boolean;
          code?: Database['public']['Enums']['automation_code'];
          created_at?: string;
          enabled?: boolean;
          name_pt?: string;
          send_mode?: Database['public']['Enums']['automation_send_mode'];
          template?: string;
          timing?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'automation_messages_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      cadence_runs: {
        Row: {
          anchor_at: string;
          contact_id: string;
          created_at: string;
          id: string;
          is_demo: boolean;
          last_step: number;
          last_step_at: string | null;
          lost_at: string | null;
          status: Database['public']['Enums']['cadence_run_status'];
          stop_reason: string | null;
          total_steps: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          anchor_at: string;
          contact_id: string;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          last_step?: number;
          last_step_at?: string | null;
          lost_at?: string | null;
          status?: Database['public']['Enums']['cadence_run_status'];
          stop_reason?: string | null;
          total_steps: number;
          updated_at?: string;
        };
        Update: {
          anchor_at?: string;
          contact_id?: string;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          last_step?: number;
          last_step_at?: string | null;
          lost_at?: string | null;
          status?: Database['public']['Enums']['cadence_run_status'];
          stop_reason?: string | null;
          total_steps?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cadence_runs_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
        ];
      };
      channel_auth_state: {
        Row: {
          channel_id: string;
          key: string;
          updated_at: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          key: string;
          updated_at?: string;
          value: NonNullable<Json>;
        };
        Update: {
          channel_id?: string;
          key?: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'channel_auth_state_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'channel_auth_state_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels_public';
            referencedColumns: ['id'];
          },
        ];
      };
      channel_commands: {
        Row: {
          channel_id: string;
          command: Database['public']['Enums']['channel_command'];
          created_at: string;
          error: string | null;
          id: string;
          processed_at: string | null;
          requested_by: string | null;
          status: Database['public']['Enums']['command_status'];
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          command: Database['public']['Enums']['channel_command'];
          created_at?: string;
          error?: string | null;
          id?: string;
          processed_at?: string | null;
          requested_by?: string | null;
          status?: Database['public']['Enums']['command_status'];
        };
        Update: {
          channel_id?: string;
          command?: Database['public']['Enums']['channel_command'];
          created_at?: string;
          error?: string | null;
          id?: string;
          processed_at?: string | null;
          requested_by?: string | null;
          status?: Database['public']['Enums']['command_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'channel_commands_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'channel_commands_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels_public';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'channel_commands_requested_by_fkey';
            columns: ['requested_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      channel_connection_events: {
        Row: {
          channel_id: string;
          created_at: string;
          id: number;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          created_at?: string;
          id?: never;
          kind: string;
        };
        Update: {
          channel_id?: string;
          created_at?: string;
          id?: never;
          kind?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'channel_connection_events_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'channel_connection_events_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels_public';
            referencedColumns: ['id'];
          },
        ];
      };
      channels: {
        Row: {
          account_type: string | null;
          created_at: string;
          disconnected_since: string | null;
          history_sync_completed_at: string | null;
          history_sync_progress: number | null;
          history_sync_started_at: string | null;
          id: string;
          label: string;
          last_connected_at: string | null;
          last_error: string | null;
          phone_e164: string | null;
          provider: Database['public']['Enums']['channel_provider'];
          qr_code: string | null;
          qr_expires_at: string | null;
          status: Database['public']['Enums']['channel_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_type?: string | null;
          created_at?: string;
          disconnected_since?: string | null;
          history_sync_completed_at?: string | null;
          history_sync_progress?: number | null;
          history_sync_started_at?: string | null;
          id?: string;
          label: string;
          last_connected_at?: string | null;
          last_error?: string | null;
          phone_e164?: string | null;
          provider?: Database['public']['Enums']['channel_provider'];
          qr_code?: string | null;
          qr_expires_at?: string | null;
          status?: Database['public']['Enums']['channel_status'];
          updated_at?: string;
        };
        Update: {
          account_type?: string | null;
          created_at?: string;
          disconnected_since?: string | null;
          history_sync_completed_at?: string | null;
          history_sync_progress?: number | null;
          history_sync_started_at?: string | null;
          id?: string;
          label?: string;
          last_connected_at?: string | null;
          last_error?: string | null;
          phone_e164?: string | null;
          provider?: Database['public']['Enums']['channel_provider'];
          qr_code?: string | null;
          qr_expires_at?: string | null;
          status?: Database['public']['Enums']['channel_status'];
          updated_at?: string;
        };
        Relationships: [];
      };
      contact_tags: {
        Row: {
          contact_id: string;
          created_at: string;
          tag_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id: string;
          created_at?: string;
          tag_id: string;
        };
        Update: {
          contact_id?: string;
          created_at?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contact_tags_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contact_tags_tag_id_fkey';
            columns: ['tag_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['id'];
          },
        ];
      };
      contacts: {
        Row: {
          ad_referral: Json | null;
          anonymized_at: string | null;
          assignee_kind: Database['public']['Enums']['assignee_kind'];
          assignee_user_id: string | null;
          automations_paused: boolean;
          city: string | null;
          color_interest: string | null;
          created_at: string;
          daily_distance_km: number | null;
          first_inbound_at: string | null;
          first_response_at: string | null;
          handoff_alert_at: string | null;
          handoff_at: string | null;
          handoff_question: string | null;
          handoff_reason: string | null;
          id: string;
          imported_at: string | null;
          in_goiania: boolean | null;
          is_demo: boolean;
          last_inbound_at: string | null;
          last_outbound_at: string | null;
          lost_at: string | null;
          lost_back_in_stock_alert: boolean;
          lost_comment: string | null;
          lost_expected_price: number | null;
          lost_reason_id: string | null;
          lost_variant_id: string | null;
          lost_where: string | null;
          model_interest_id: string | null;
          name: string | null;
          name_from_whatsapp: boolean;
          notes: string | null;
          opt_out: boolean;
          opt_out_at: string | null;
          payment_interest: string[];
          phone_e164: string | null;
          purchase_type: string | null;
          qualification_incomplete: boolean;
          recovery_date: string | null;
          source_detail_id: string | null;
          source_type: Database['public']['Enums']['source_type'] | null;
          stage_entered_at: string | null;
          stage_id: string | null;
          status: Database['public']['Enums']['contact_status'];
          updated_at: string;
          usage: string | null;
          wa_jid: string | null;
        };
        ComputedFields: never;
        Insert: {
          ad_referral?: Json | null;
          anonymized_at?: string | null;
          assignee_kind?: Database['public']['Enums']['assignee_kind'];
          assignee_user_id?: string | null;
          automations_paused?: boolean;
          city?: string | null;
          color_interest?: string | null;
          created_at?: string;
          daily_distance_km?: number | null;
          first_inbound_at?: string | null;
          first_response_at?: string | null;
          handoff_alert_at?: string | null;
          handoff_at?: string | null;
          handoff_question?: string | null;
          handoff_reason?: string | null;
          id?: string;
          imported_at?: string | null;
          in_goiania?: boolean | null;
          is_demo?: boolean;
          last_inbound_at?: string | null;
          last_outbound_at?: string | null;
          lost_at?: string | null;
          lost_back_in_stock_alert?: boolean;
          lost_comment?: string | null;
          lost_expected_price?: number | null;
          lost_reason_id?: string | null;
          lost_variant_id?: string | null;
          lost_where?: string | null;
          model_interest_id?: string | null;
          name?: string | null;
          name_from_whatsapp?: boolean;
          notes?: string | null;
          opt_out?: boolean;
          opt_out_at?: string | null;
          payment_interest?: string[];
          phone_e164?: string | null;
          purchase_type?: string | null;
          qualification_incomplete?: boolean;
          recovery_date?: string | null;
          source_detail_id?: string | null;
          source_type?: Database['public']['Enums']['source_type'] | null;
          stage_entered_at?: string | null;
          stage_id?: string | null;
          status?: Database['public']['Enums']['contact_status'];
          updated_at?: string;
          usage?: string | null;
          wa_jid?: string | null;
        };
        Update: {
          ad_referral?: Json | null;
          anonymized_at?: string | null;
          assignee_kind?: Database['public']['Enums']['assignee_kind'];
          assignee_user_id?: string | null;
          automations_paused?: boolean;
          city?: string | null;
          color_interest?: string | null;
          created_at?: string;
          daily_distance_km?: number | null;
          first_inbound_at?: string | null;
          first_response_at?: string | null;
          handoff_alert_at?: string | null;
          handoff_at?: string | null;
          handoff_question?: string | null;
          handoff_reason?: string | null;
          id?: string;
          imported_at?: string | null;
          in_goiania?: boolean | null;
          is_demo?: boolean;
          last_inbound_at?: string | null;
          last_outbound_at?: string | null;
          lost_at?: string | null;
          lost_back_in_stock_alert?: boolean;
          lost_comment?: string | null;
          lost_expected_price?: number | null;
          lost_reason_id?: string | null;
          lost_variant_id?: string | null;
          lost_where?: string | null;
          model_interest_id?: string | null;
          name?: string | null;
          name_from_whatsapp?: boolean;
          notes?: string | null;
          opt_out?: boolean;
          opt_out_at?: string | null;
          payment_interest?: string[];
          phone_e164?: string | null;
          purchase_type?: string | null;
          qualification_incomplete?: boolean;
          recovery_date?: string | null;
          source_detail_id?: string | null;
          source_type?: Database['public']['Enums']['source_type'] | null;
          stage_entered_at?: string | null;
          stage_id?: string | null;
          status?: Database['public']['Enums']['contact_status'];
          updated_at?: string;
          usage?: string | null;
          wa_jid?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'contacts_assignee_user_id_fkey';
            columns: ['assignee_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contacts_lost_reason_id_fkey';
            columns: ['lost_reason_id'];
            isOneToOne: false;
            referencedRelation: 'lost_reasons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contacts_lost_variant_id_fkey';
            columns: ['lost_variant_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contacts_model_interest_id_fkey';
            columns: ['model_interest_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contacts_source_detail_type_fkey';
            columns: ['source_detail_id', 'source_type'];
            isOneToOne: false;
            referencedRelation: 'source_details';
            referencedColumns: ['id', 'source_type'];
          },
          {
            foreignKeyName: 'contacts_stage_id_fkey';
            columns: ['stage_id'];
            isOneToOne: false;
            referencedRelation: 'pipeline_stages';
            referencedColumns: ['id'];
          },
        ];
      };
      conversations: {
        Row: {
          ai_paused: boolean;
          ai_summary: string | null;
          ai_summary_at: string | null;
          channel_id: string;
          contact_id: string;
          contact_typing_at: string | null;
          created_at: string;
          id: string;
          inbox: Database['public']['Enums']['inbox_kind'];
          is_demo: boolean;
          last_message_at: string | null;
          last_message_direction:
            Database['public']['Enums']['message_direction'] | null;
          last_message_preview: string | null;
          unread_count: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ai_paused?: boolean;
          ai_summary?: string | null;
          ai_summary_at?: string | null;
          channel_id: string;
          contact_id: string;
          contact_typing_at?: string | null;
          created_at?: string;
          id?: string;
          inbox?: Database['public']['Enums']['inbox_kind'];
          is_demo?: boolean;
          last_message_at?: string | null;
          last_message_direction?:
            Database['public']['Enums']['message_direction'] | null;
          last_message_preview?: string | null;
          unread_count?: number;
          updated_at?: string;
        };
        Update: {
          ai_paused?: boolean;
          ai_summary?: string | null;
          ai_summary_at?: string | null;
          channel_id?: string;
          contact_id?: string;
          contact_typing_at?: string | null;
          created_at?: string;
          id?: string;
          inbox?: Database['public']['Enums']['inbox_kind'];
          is_demo?: boolean;
          last_message_at?: string | null;
          last_message_direction?:
            Database['public']['Enums']['message_direction'] | null;
          last_message_preview?: string | null;
          unread_count?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'conversations_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversations_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels_public';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversations_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
        ];
      };
      cost_settings: {
        Row: {
          ai_budget_usd: number;
          budget_alert_month: string | null;
          id: number;
          updated_at: string;
          updated_by: string | null;
          usd_brl_rate: number;
        };
        ComputedFields: never;
        Insert: {
          ai_budget_usd?: number;
          budget_alert_month?: string | null;
          id?: number;
          updated_at?: string;
          updated_by?: string | null;
          usd_brl_rate?: number;
        };
        Update: {
          ai_budget_usd?: number;
          budget_alert_month?: string | null;
          id?: number;
          updated_at?: string;
          updated_by?: string | null;
          usd_brl_rate?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'cost_settings_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      deployment_environment: {
        Row: {
          id: number;
          name: string;
          set_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: number;
          name: string;
          set_at?: string;
        };
        Update: {
          id?: number;
          name?: string;
          set_at?: string;
        };
        Relationships: [];
      };
      fixed_costs: {
        Row: {
          amount: number;
          created_at: string;
          currency: string;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          currency: string;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      holidays: {
        Row: {
          created_at: string;
          date: string;
          id: string;
          label: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          date: string;
          id?: string;
          label: string;
        };
        Update: {
          created_at?: string;
          date?: string;
          id?: string;
          label?: string;
        };
        Relationships: [];
      };
      jobs: {
        Row: {
          attempts: number;
          created_at: string;
          id: string;
          idempotency_key: string | null;
          last_error: string | null;
          locked_at: string | null;
          locked_by: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          run_at: string;
          status: Database['public']['Enums']['job_status'];
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          last_error?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          run_at?: string;
          status?: Database['public']['Enums']['job_status'];
          type: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          id?: string;
          idempotency_key?: string | null;
          last_error?: string | null;
          locked_at?: string | null;
          locked_by?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          run_at?: string;
          status?: Database['public']['Enums']['job_status'];
          type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      lost_reasons: {
        Row: {
          active: boolean;
          created_at: string;
          id: string;
          label: string;
          position: number;
          recovery_delay_days: number | null;
          system_kind: Database['public']['Enums']['lost_reason_kind'] | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          id?: string;
          label: string;
          position: number;
          recovery_delay_days?: number | null;
          system_kind?: Database['public']['Enums']['lost_reason_kind'] | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          id?: string;
          label?: string;
          position?: number;
          recovery_delay_days?: number | null;
          system_kind?: Database['public']['Enums']['lost_reason_kind'] | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      message_deleted_contents: {
        Row: {
          body: string | null;
          caption: string | null;
          deleted_at: string;
          edited_body_history: NonNullable<Json>;
          location: Json | null;
          media_duration_s: number | null;
          media_file_name: string | null;
          media_mime: string | null;
          media_path: string | null;
          media_size: number | null;
          message_id: string;
          saved_file_id: string | null;
          source_media_id: string | null;
          transcript: string | null;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          caption?: string | null;
          deleted_at: string;
          edited_body_history?: NonNullable<Json>;
          location?: Json | null;
          media_duration_s?: number | null;
          media_file_name?: string | null;
          media_mime?: string | null;
          media_path?: string | null;
          media_size?: number | null;
          message_id: string;
          saved_file_id?: string | null;
          source_media_id?: string | null;
          transcript?: string | null;
        };
        Update: {
          body?: string | null;
          caption?: string | null;
          deleted_at?: string;
          edited_body_history?: NonNullable<Json>;
          location?: Json | null;
          media_duration_s?: number | null;
          media_file_name?: string | null;
          media_mime?: string | null;
          media_path?: string | null;
          media_size?: number | null;
          message_id?: string;
          saved_file_id?: string | null;
          source_media_id?: string | null;
          transcript?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'message_deleted_contents_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: true;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'message_deleted_contents_saved_file_id_fkey';
            columns: ['saved_file_id'];
            isOneToOne: false;
            referencedRelation: 'saved_files';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'message_deleted_contents_source_media_id_fkey';
            columns: ['source_media_id'];
            isOneToOne: false;
            referencedRelation: 'product_media';
            referencedColumns: ['id'];
          },
        ];
      };
      message_reactions: {
        Row: {
          actor_kind: string;
          emoji: string;
          message_id: string;
          reacted_by_user_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor_kind: string;
          emoji: string;
          message_id: string;
          reacted_by_user_id?: string | null;
          updated_at?: string;
        };
        Update: {
          actor_kind?: string;
          emoji?: string;
          message_id?: string;
          reacted_by_user_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'message_reactions_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'message_reactions_reacted_by_user_id_fkey';
            columns: ['reacted_by_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      messages: {
        Row: {
          ad_referral: Json | null;
          attempts: number;
          body: string | null;
          caption: string | null;
          channel_id: string;
          client_id: string | null;
          conversation_id: string;
          created_at: string;
          deleted_at: string | null;
          deleted_by_kind: string | null;
          deleted_by_user_id: string | null;
          delivered_at: string | null;
          direction: Database['public']['Enums']['message_direction'];
          edited_at: string | null;
          edited_body_history: NonNullable<Json>;
          error: string | null;
          id: string;
          imported: boolean;
          is_demo: boolean;
          location: Json | null;
          media_duration_s: number | null;
          media_file_name: string | null;
          media_mime: string | null;
          media_path: string | null;
          media_size: number | null;
          media_status: Database['public']['Enums']['media_status'];
          next_attempt_at: string | null;
          provider_message_id: string | null;
          quoted_message_id: string | null;
          quoted_provider_message_id: string | null;
          read_at: string | null;
          saved_file_id: string | null;
          sender_kind: Database['public']['Enums']['sender_kind'];
          sender_user_id: string | null;
          sent_at: string | null;
          seq: number;
          source_media_id: string | null;
          status: Database['public']['Enums']['message_status'];
          transcript: string | null;
          type: Database['public']['Enums']['message_type'];
          updated_at: string;
          wa_timestamp: string | null;
        };
        ComputedFields: never;
        Insert: {
          ad_referral?: Json | null;
          attempts?: number;
          body?: string | null;
          caption?: string | null;
          channel_id: string;
          client_id?: string | null;
          conversation_id: string;
          created_at?: string;
          deleted_at?: string | null;
          deleted_by_kind?: string | null;
          deleted_by_user_id?: string | null;
          delivered_at?: string | null;
          direction: Database['public']['Enums']['message_direction'];
          edited_at?: string | null;
          edited_body_history?: NonNullable<Json>;
          error?: string | null;
          id?: string;
          imported?: boolean;
          is_demo?: boolean;
          location?: Json | null;
          media_duration_s?: number | null;
          media_file_name?: string | null;
          media_mime?: string | null;
          media_path?: string | null;
          media_size?: number | null;
          media_status?: Database['public']['Enums']['media_status'];
          next_attempt_at?: string | null;
          provider_message_id?: string | null;
          quoted_message_id?: string | null;
          quoted_provider_message_id?: string | null;
          read_at?: string | null;
          saved_file_id?: string | null;
          sender_kind: Database['public']['Enums']['sender_kind'];
          sender_user_id?: string | null;
          sent_at?: string | null;
          seq?: never;
          source_media_id?: string | null;
          status?: Database['public']['Enums']['message_status'];
          transcript?: string | null;
          type?: Database['public']['Enums']['message_type'];
          updated_at?: string;
          wa_timestamp?: string | null;
        };
        Update: {
          ad_referral?: Json | null;
          attempts?: number;
          body?: string | null;
          caption?: string | null;
          channel_id?: string;
          client_id?: string | null;
          conversation_id?: string;
          created_at?: string;
          deleted_at?: string | null;
          deleted_by_kind?: string | null;
          deleted_by_user_id?: string | null;
          delivered_at?: string | null;
          direction?: Database['public']['Enums']['message_direction'];
          edited_at?: string | null;
          edited_body_history?: NonNullable<Json>;
          error?: string | null;
          id?: string;
          imported?: boolean;
          is_demo?: boolean;
          location?: Json | null;
          media_duration_s?: number | null;
          media_file_name?: string | null;
          media_mime?: string | null;
          media_path?: string | null;
          media_size?: number | null;
          media_status?: Database['public']['Enums']['media_status'];
          next_attempt_at?: string | null;
          provider_message_id?: string | null;
          quoted_message_id?: string | null;
          quoted_provider_message_id?: string | null;
          read_at?: string | null;
          saved_file_id?: string | null;
          sender_kind?: Database['public']['Enums']['sender_kind'];
          sender_user_id?: string | null;
          sent_at?: string | null;
          seq?: never;
          source_media_id?: string | null;
          status?: Database['public']['Enums']['message_status'];
          transcript?: string | null;
          type?: Database['public']['Enums']['message_type'];
          updated_at?: string;
          wa_timestamp?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_channel_id_fkey';
            columns: ['channel_id'];
            isOneToOne: false;
            referencedRelation: 'channels_public';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_deleted_by_user_id_fkey';
            columns: ['deleted_by_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_quoted_message_id_fkey';
            columns: ['quoted_message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_saved_file_id_fkey';
            columns: ['saved_file_id'];
            isOneToOne: false;
            referencedRelation: 'saved_files';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_user_id_fkey';
            columns: ['sender_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_source_media_id_fkey';
            columns: ['source_media_id'];
            isOneToOne: false;
            referencedRelation: 'product_media';
            referencedColumns: ['id'];
          },
        ];
      };
      monthly_cost_snapshots: {
        Row: {
          ai_budget_usd: number;
          closed_at: string;
          fixed_costs: NonNullable<Json>;
          month: string;
          usd_brl_rate: number;
        };
        ComputedFields: never;
        Insert: {
          ai_budget_usd: number;
          closed_at?: string;
          fixed_costs?: NonNullable<Json>;
          month: string;
          usd_brl_rate: number;
        };
        Update: {
          ai_budget_usd?: number;
          closed_at?: string;
          fixed_costs?: NonNullable<Json>;
          month?: string;
          usd_brl_rate?: number;
        };
        Relationships: [];
      };
      monthly_targets: {
        Row: {
          created_at: string;
          id: string;
          month: string;
          revenue_target: number | null;
          sales_target: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          month: string;
          revenue_target?: number | null;
          sales_target: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          month?: string;
          revenue_target?: number | null;
          sales_target?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'monthly_targets_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          available_at: string;
          body: string;
          contact_id: string | null;
          created_at: string;
          id: string;
          is_demo: boolean;
          link: string | null;
          read_at: string | null;
          title: string;
          type: Database['public']['Enums']['notification_type'];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          available_at?: string;
          body?: string;
          contact_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          link?: string | null;
          read_at?: string | null;
          title: string;
          type: Database['public']['Enums']['notification_type'];
          user_id: string;
        };
        Update: {
          available_at?: string;
          body?: string;
          contact_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          link?: string | null;
          read_at?: string | null;
          title?: string;
          type?: Database['public']['Enums']['notification_type'];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notifications_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      opening_hours: {
        Row: {
          closed: boolean;
          closes_at: string | null;
          opens_at: string | null;
          updated_at: string;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          closed?: boolean;
          closes_at?: string | null;
          opens_at?: string | null;
          updated_at?: string;
          weekday: number;
        };
        Update: {
          closed?: boolean;
          closes_at?: string | null;
          opens_at?: string | null;
          updated_at?: string;
          weekday?: number;
        };
        Relationships: [];
      };
      payment_methods: {
        Row: {
          allows_installments: boolean;
          created_at: string;
          enabled: boolean;
          key: string;
          label: string;
          position: number;
          requires_down_payment: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          allows_installments?: boolean;
          created_at?: string;
          enabled?: boolean;
          key: string;
          label: string;
          position: number;
          requires_down_payment?: boolean;
          updated_at?: string;
        };
        Update: {
          allows_installments?: boolean;
          created_at?: string;
          enabled?: boolean;
          key?: string;
          label?: string;
          position?: number;
          requires_down_payment?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      permissions: {
        Row: {
          area: string;
          description: string | null;
          description_pt: string;
          key: string;
          label_pt: string;
          position: number;
          requires: string[];
        };
        ComputedFields: never;
        Insert: {
          area?: string;
          description?: string | null;
          description_pt: string;
          key: string;
          label_pt: string;
          position?: number;
          requires?: string[];
        };
        Update: {
          area?: string;
          description?: string | null;
          description_pt?: string;
          key?: string;
          label_pt?: string;
          position?: number;
          requires?: string[];
        };
        Relationships: [];
      };
      pipeline_stages: {
        Row: {
          active: boolean;
          created_at: string;
          id: string;
          name: string;
          phase: Database['public']['Enums']['pipeline_phase'];
          position: number;
          system_kind: Database['public']['Enums']['stage_system_kind'] | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          id?: string;
          name: string;
          phase: Database['public']['Enums']['pipeline_phase'];
          position: number;
          system_kind?: Database['public']['Enums']['stage_system_kind'] | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          id?: string;
          name?: string;
          phase?: Database['public']['Enums']['pipeline_phase'];
          position?: number;
          system_kind?: Database['public']['Enums']['stage_system_kind'] | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      product_media: {
        Row: {
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['media_kind'];
          mime: string;
          position: number;
          product_id: string;
          storage_path: string;
          variant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: Database['public']['Enums']['media_kind'];
          mime: string;
          position?: number;
          product_id: string;
          storage_path: string;
          variant_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: Database['public']['Enums']['media_kind'];
          mime?: string;
          position?: number;
          product_id?: string;
          storage_path?: string;
          variant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'product_media_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_media_variant_product_fkey';
            columns: ['variant_id', 'product_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id', 'product_id'];
          },
        ];
      };
      product_seller_notes: {
        Row: {
          created_at: string;
          notes: string;
          product_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          notes: string;
          product_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          notes?: string;
          product_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'product_seller_notes_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: true;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_seller_notes_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      product_variants: {
        Row: {
          color: string;
          color_hex: string | null;
          created_at: string;
          id: string;
          product_id: string;
          quantity: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          color: string;
          color_hex?: string | null;
          created_at?: string;
          id?: string;
          product_id: string;
          quantity?: number;
          updated_at?: string;
        };
        Update: {
          color?: string;
          color_hex?: string | null;
          created_at?: string;
          id?: string;
          product_id?: string;
          quantity?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'product_variants_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      products: {
        Row: {
          accepts_financing: boolean;
          active: boolean;
          battery_capacity_ah: number | null;
          battery_removable: boolean | null;
          battery_type: string | null;
          battery_voltage_v: number | null;
          brakes: string | null;
          brand: string;
          charge_cost_brl: number | null;
          charge_time: string | null;
          created_at: string;
          dashboard: string | null;
          default_payment_condition: string | null;
          description: string | null;
          features: string[];
          has_bluetooth: boolean | null;
          id: string;
          included_items: string[];
          ip_rating: string | null;
          max_load_kg: number | null;
          model: string;
          position: number;
          power_w: number | null;
          price: number | null;
          range_km: number | null;
          suspension: string | null;
          top_speed_kmh: number | null;
          updated_at: string;
          version: string | null;
          video_url: string | null;
          wheel_size: string | null;
          year: number | null;
        };
        ComputedFields: never;
        Insert: {
          accepts_financing?: boolean;
          active?: boolean;
          battery_capacity_ah?: number | null;
          battery_removable?: boolean | null;
          battery_type?: string | null;
          battery_voltage_v?: number | null;
          brakes?: string | null;
          brand: string;
          charge_cost_brl?: number | null;
          charge_time?: string | null;
          created_at?: string;
          dashboard?: string | null;
          default_payment_condition?: string | null;
          description?: string | null;
          features?: string[];
          has_bluetooth?: boolean | null;
          id?: string;
          included_items?: string[];
          ip_rating?: string | null;
          max_load_kg?: number | null;
          model: string;
          position?: number;
          power_w?: number | null;
          price?: number | null;
          range_km?: number | null;
          suspension?: string | null;
          top_speed_kmh?: number | null;
          updated_at?: string;
          version?: string | null;
          video_url?: string | null;
          wheel_size?: string | null;
          year?: number | null;
        };
        Update: {
          accepts_financing?: boolean;
          active?: boolean;
          battery_capacity_ah?: number | null;
          battery_removable?: boolean | null;
          battery_type?: string | null;
          battery_voltage_v?: number | null;
          brakes?: string | null;
          brand?: string;
          charge_cost_brl?: number | null;
          charge_time?: string | null;
          created_at?: string;
          dashboard?: string | null;
          default_payment_condition?: string | null;
          description?: string | null;
          features?: string[];
          has_bluetooth?: boolean | null;
          id?: string;
          included_items?: string[];
          ip_rating?: string | null;
          max_load_kg?: number | null;
          model?: string;
          position?: number;
          power_w?: number | null;
          price?: number | null;
          range_km?: number | null;
          suspension?: string | null;
          top_speed_kmh?: number | null;
          updated_at?: string;
          version?: string | null;
          video_url?: string | null;
          wheel_size?: string | null;
          year?: number | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          active: boolean;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          phone: string | null;
          role_key: string;
          rr_enabled: boolean;
          rr_order: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id: string;
          phone?: string | null;
          role_key?: string;
          rr_enabled?: boolean;
          rr_order?: number | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          phone?: string | null;
          role_key?: string;
          rr_enabled?: boolean;
          rr_order?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_role_key_fkey';
            columns: ['role_key'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['key'];
          },
        ];
      };
      quick_replies: {
        Row: {
          active: boolean;
          body: string;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['quick_reply_kind'];
          media_ids: string[];
          position: number;
          shortcut: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          body: string;
          created_at?: string;
          id?: string;
          kind?: Database['public']['Enums']['quick_reply_kind'];
          media_ids?: string[];
          position?: number;
          shortcut: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          body?: string;
          created_at?: string;
          id?: string;
          kind?: Database['public']['Enums']['quick_reply_kind'];
          media_ids?: string[];
          position?: number;
          shortcut?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          permission_key: string;
          role_key: string;
        };
        ComputedFields: never;
        Insert: {
          permission_key: string;
          role_key: string;
        };
        Update: {
          permission_key?: string;
          role_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'role_permissions_permission_key_fkey';
            columns: ['permission_key'];
            isOneToOne: false;
            referencedRelation: 'permissions';
            referencedColumns: ['key'];
          },
          {
            foreignKeyName: 'role_permissions_role_key_fkey';
            columns: ['role_key'];
            isOneToOne: false;
            referencedRelation: 'roles';
            referencedColumns: ['key'];
          },
        ];
      };
      roles: {
        Row: {
          is_system: boolean | null;
          key: string;
          name_pt: string;
        };
        ComputedFields: never;
        Insert: {
          is_system?: boolean | null;
          key: string;
          name_pt: string;
        };
        Update: {
          is_system?: boolean | null;
          key?: string;
          name_pt?: string;
        };
        Relationships: [];
      };
      round_robin_state: {
        Row: {
          id: number;
          last_user_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: number;
          last_user_id?: string | null;
          updated_at?: string;
        };
        Update: {
          id?: number;
          last_user_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'round_robin_state_last_user_id_fkey';
            columns: ['last_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      sales: {
        Row: {
          contact_id: string;
          created_at: string;
          delivery_date: string | null;
          delivery_type:
            Database['public']['Enums']['sale_delivery_type'] | null;
          down_payment: number | null;
          id: string;
          installments: number | null;
          is_demo: boolean;
          note: string | null;
          payment_method: string;
          product_id: string;
          reverted_at: string | null;
          seller_id: string | null;
          sold_at: string;
          updated_at: string;
          value: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id: string;
          created_at?: string;
          delivery_date?: string | null;
          delivery_type?:
            Database['public']['Enums']['sale_delivery_type'] | null;
          down_payment?: number | null;
          id?: string;
          installments?: number | null;
          is_demo?: boolean;
          note?: string | null;
          payment_method: string;
          product_id: string;
          reverted_at?: string | null;
          seller_id?: string | null;
          sold_at?: string;
          updated_at?: string;
          value: number;
          variant_id: string;
        };
        Update: {
          contact_id?: string;
          created_at?: string;
          delivery_date?: string | null;
          delivery_type?:
            Database['public']['Enums']['sale_delivery_type'] | null;
          down_payment?: number | null;
          id?: string;
          installments?: number | null;
          is_demo?: boolean;
          note?: string | null;
          payment_method?: string;
          product_id?: string;
          reverted_at?: string | null;
          seller_id?: string | null;
          sold_at?: string;
          updated_at?: string;
          value?: number;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'sales_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_payment_method_fkey';
            columns: ['payment_method'];
            isOneToOne: false;
            referencedRelation: 'payment_methods';
            referencedColumns: ['key'];
          },
          {
            foreignKeyName: 'sales_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_variant_product_fkey';
            columns: ['variant_id', 'product_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id', 'product_id'];
          },
        ];
      };
      saved_files: {
        Row: {
          ai_can_send: boolean;
          category: Database['public']['Enums']['saved_file_category'];
          created_at: string;
          created_by: string | null;
          file_name: string | null;
          id: string;
          kind: Database['public']['Enums']['saved_file_kind'];
          location: Json | null;
          mime: string | null;
          product_id: string | null;
          size_bytes: number | null;
          storage_path: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          ai_can_send?: boolean;
          category: Database['public']['Enums']['saved_file_category'];
          created_at?: string;
          created_by?: string | null;
          file_name?: string | null;
          id?: string;
          kind: Database['public']['Enums']['saved_file_kind'];
          location?: Json | null;
          mime?: string | null;
          product_id?: string | null;
          size_bytes?: number | null;
          storage_path?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          ai_can_send?: boolean;
          category?: Database['public']['Enums']['saved_file_category'];
          created_at?: string;
          created_by?: string | null;
          file_name?: string | null;
          id?: string;
          kind?: Database['public']['Enums']['saved_file_kind'];
          location?: Json | null;
          mime?: string | null;
          product_id?: string | null;
          size_bytes?: number | null;
          storage_path?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'saved_files_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'saved_files_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      saved_lists: {
        Row: {
          created_at: string;
          filters: NonNullable<Json>;
          id: string;
          name: string;
          owner_id: string;
          shared: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          name: string;
          owner_id?: string;
          shared?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          name?: string;
          owner_id?: string;
          shared?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'saved_lists_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      scheduled_messages: {
        Row: {
          code: Database['public']['Enums']['automation_code'];
          contact_id: string;
          conversation_id: string | null;
          created_at: string;
          id: string;
          is_demo: boolean;
          message_id: string | null;
          scheduled_for: string;
          skip_reason: string | null;
          status: Database['public']['Enums']['scheduled_message_status'];
          updated_at: string;
          visit_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: Database['public']['Enums']['automation_code'];
          contact_id: string;
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          message_id?: string | null;
          scheduled_for: string;
          skip_reason?: string | null;
          status?: Database['public']['Enums']['scheduled_message_status'];
          updated_at?: string;
          visit_id?: string | null;
        };
        Update: {
          code?: Database['public']['Enums']['automation_code'];
          contact_id?: string;
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          is_demo?: boolean;
          message_id?: string | null;
          scheduled_for?: string;
          skip_reason?: string | null;
          status?: Database['public']['Enums']['scheduled_message_status'];
          updated_at?: string;
          visit_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'scheduled_messages_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_messages_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_messages_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_messages_visit_id_fkey';
            columns: ['visit_id'];
            isOneToOne: false;
            referencedRelation: 'visits';
            referencedColumns: ['id'];
          },
        ];
      };
      source_details: {
        Row: {
          active: boolean;
          created_at: string;
          id: string;
          label: string;
          source_type: Database['public']['Enums']['source_type'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          id?: string;
          label: string;
          source_type: Database['public']['Enums']['source_type'];
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          id?: string;
          label?: string;
          source_type?: Database['public']['Enums']['source_type'];
          updated_at?: string;
        };
        Relationships: [];
      };
      stage_move_rules: {
        Row: {
          rule_key: string;
          stage_id: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          rule_key: string;
          stage_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          rule_key?: string;
          stage_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'stage_move_rules_stage_id_fkey';
            columns: ['stage_id'];
            isOneToOne: false;
            referencedRelation: 'pipeline_stages';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_movements: {
        Row: {
          actor_id: string | null;
          after: number;
          before: number;
          created_at: string;
          delta: number | null;
          id: number;
          note: string | null;
          reason: Database['public']['Enums']['stock_movement_reason'];
          sale_id: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          after: number;
          before: number;
          created_at?: string;
          delta?: never;
          id?: never;
          note?: string | null;
          reason: Database['public']['Enums']['stock_movement_reason'];
          sale_id?: string | null;
          variant_id: string;
        };
        Update: {
          actor_id?: string | null;
          after?: number;
          before?: number;
          created_at?: string;
          delta?: never;
          id?: never;
          note?: string | null;
          reason?: Database['public']['Enums']['stock_movement_reason'];
          sale_id?: string | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_movements_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_sale_id_fkey';
            columns: ['sale_id'];
            isOneToOne: false;
            referencedRelation: 'sales';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id'];
          },
        ];
      };
      store_settings: {
        Row: {
          address: string | null;
          id: number;
          legal_name: string | null;
          map_link: string | null;
          phone: string | null;
          store_name: string;
          timezone: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          id?: number;
          legal_name?: string | null;
          map_link?: string | null;
          phone?: string | null;
          store_name: string;
          timezone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          address?: string | null;
          id?: number;
          legal_name?: string | null;
          map_link?: string | null;
          phone?: string | null;
          store_name?: string;
          timezone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'store_settings_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      system_alerts: {
        Row: {
          active_since: string | null;
          kind: string;
          notified_at: string | null;
          resolved_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active_since?: string | null;
          kind: string;
          notified_at?: string | null;
          resolved_at?: string | null;
          updated_at?: string;
        };
        Update: {
          active_since?: string | null;
          kind?: string;
          notified_at?: string | null;
          resolved_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          color?: string;
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          assignee_id: string;
          cadence_run_id: string | null;
          completed_at: string | null;
          contact_id: string | null;
          created_at: string;
          dedupe_key: string | null;
          due_at: string;
          id: string;
          is_demo: boolean;
          origin: Database['public']['Enums']['task_origin'];
          priority: Database['public']['Enums']['task_priority'];
          status: Database['public']['Enums']['task_status'];
          suggested_message: string | null;
          title: string;
          type: Database['public']['Enums']['task_type'];
          updated_at: string;
          variant_id: string | null;
          visit_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          assignee_id: string;
          cadence_run_id?: string | null;
          completed_at?: string | null;
          contact_id?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          due_at: string;
          id?: string;
          is_demo?: boolean;
          origin?: Database['public']['Enums']['task_origin'];
          priority?: Database['public']['Enums']['task_priority'];
          status?: Database['public']['Enums']['task_status'];
          suggested_message?: string | null;
          title: string;
          type: Database['public']['Enums']['task_type'];
          updated_at?: string;
          variant_id?: string | null;
          visit_id?: string | null;
        };
        Update: {
          assignee_id?: string;
          cadence_run_id?: string | null;
          completed_at?: string | null;
          contact_id?: string | null;
          created_at?: string;
          dedupe_key?: string | null;
          due_at?: string;
          id?: string;
          is_demo?: boolean;
          origin?: Database['public']['Enums']['task_origin'];
          priority?: Database['public']['Enums']['task_priority'];
          status?: Database['public']['Enums']['task_status'];
          suggested_message?: string | null;
          title?: string;
          type?: Database['public']['Enums']['task_type'];
          updated_at?: string;
          variant_id?: string | null;
          visit_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'tasks_assignee_id_fkey';
            columns: ['assignee_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tasks_cadence_run_id_fkey';
            columns: ['cadence_run_id'];
            isOneToOne: false;
            referencedRelation: 'cadence_runs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tasks_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tasks_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'product_variants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tasks_visit_id_fkey';
            columns: ['visit_id'];
            isOneToOne: false;
            referencedRelation: 'visits';
            referencedColumns: ['id'];
          },
        ];
      };
      visits: {
        Row: {
          cancel_reason: string | null;
          confirmed_at: string | null;
          contact_id: string;
          created_at: string;
          created_by: string | null;
          created_by_kind: Database['public']['Enums']['visit_created_by_kind'];
          duration_min: number;
          id: string;
          is_demo: boolean;
          notes: string | null;
          product_id: string | null;
          rescheduled_to: string | null;
          seller_id: string;
          send_reminder_m6: boolean;
          starts_at: string;
          status: Database['public']['Enums']['visit_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancel_reason?: string | null;
          confirmed_at?: string | null;
          contact_id: string;
          created_at?: string;
          created_by?: string | null;
          created_by_kind?: Database['public']['Enums']['visit_created_by_kind'];
          duration_min?: number;
          id?: string;
          is_demo?: boolean;
          notes?: string | null;
          product_id?: string | null;
          rescheduled_to?: string | null;
          seller_id: string;
          send_reminder_m6?: boolean;
          starts_at: string;
          status?: Database['public']['Enums']['visit_status'];
          updated_at?: string;
        };
        Update: {
          cancel_reason?: string | null;
          confirmed_at?: string | null;
          contact_id?: string;
          created_at?: string;
          created_by?: string | null;
          created_by_kind?: Database['public']['Enums']['visit_created_by_kind'];
          duration_min?: number;
          id?: string;
          is_demo?: boolean;
          notes?: string | null;
          product_id?: string | null;
          rescheduled_to?: string | null;
          seller_id?: string;
          send_reminder_m6?: boolean;
          starts_at?: string;
          status?: Database['public']['Enums']['visit_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'visits_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'visits_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'visits_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'visits_rescheduled_to_fkey';
            columns: ['rescheduled_to'];
            isOneToOne: false;
            referencedRelation: 'visits';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'visits_seller_id_fkey';
            columns: ['seller_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      worker_heartbeats: {
        Row: {
          app_env: string;
          channel_status: string | null;
          details: NonNullable<Json>;
          has_lock: boolean;
          last_beat_at: string;
          loop_lag_ms: number;
          queue_depth: number;
          started_at: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          app_env: string;
          channel_status?: string | null;
          details?: NonNullable<Json>;
          has_lock?: boolean;
          last_beat_at?: string;
          loop_lag_ms?: number;
          queue_depth?: number;
          started_at?: string;
          worker_id: string;
        };
        Update: {
          app_env?: string;
          channel_status?: string | null;
          details?: NonNullable<Json>;
          has_lock?: boolean;
          last_beat_at?: string;
          loop_lag_ms?: number;
          queue_depth?: number;
          started_at?: string;
          worker_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      channels_public: {
        Row: {
          id: string;
          label: string;
          last_connected_at: string | null;
          provider: Database['public']['Enums']['channel_provider'];
          status: Database['public']['Enums']['channel_status'];
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
          label?: string | null;
          last_connected_at?: string | null;
          provider?: Database['public']['Enums']['channel_provider'] | null;
          status?: Database['public']['Enums']['channel_status'] | null;
        };
        Update: {
          id?: string | null;
          label?: string | null;
          last_connected_at?: string | null;
          provider?: Database['public']['Enums']['channel_provider'] | null;
          status?: Database['public']['Enums']['channel_status'] | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      activity_actor: {
        Args: Record<PropertyKey, never>;
        Returns: {
          actor_id: string;
          actor_kind: Database['public']['Enums']['actor_kind'];
        }[];
      };
      add_visit_scheduled_messages: {
        Args: {
          p_contact_id: string;
          p_planned_at: string;
          p_send_reminder_m6: boolean;
          p_starts_at: string;
          p_visit_id: string;
        };
        Returns: undefined;
      };
      ai_log_summary: {
        Args: { p_since: string };
        Returns: {
          cost_usd: number;
          live_turns: number;
          test_turns: number;
          unpriced_calls: number;
        }[];
      };
      ai_mark_qualified: {
        Args: { p_conversation_id: string };
        Returns: boolean;
      };
      ai_schedule_visit: {
        Args: {
          p_contact_id: string;
          p_product_id?: string;
          p_starts_at: string;
        };
        Returns: {
          seller_id: string;
          starts_at: string;
          visit_id: string;
        }[];
      };
      ai_visit_cities_valid: { Args: { p_cities: string[] }; Returns: boolean };
      anonymize_contact: { Args: { p_contact_id: string }; Returns: Json };
      anonymize_contact_before_handoff_question: {
        Args: { p_contact_id: string };
        Returns: Json;
      };
      apply_history_contacts: {
        Args: { p_channel_id: string; p_contacts: Json };
        Returns: number;
      };
      apply_history_unread: {
        Args: { p_channel_id: string; p_chats: Json };
        Returns: number;
      };
      apply_mark_lost: {
        Args: {
          p_actor_id: string;
          p_actor_kind: Database['public']['Enums']['actor_kind'];
          p_back_in_stock_alert: boolean;
          p_comment: string;
          p_contact_id: string;
          p_expected_price: number;
          p_reason_id: string;
          p_recovery_date: string;
          p_variant_id: string;
          p_where: string;
        };
        Returns: undefined;
      };
      apply_message_status: {
        Args: {
          p_channel_id: string;
          p_provider_message_id: string;
          p_status: Database['public']['Enums']['message_status'];
        };
        Returns: boolean;
      };
      apply_whatsapp_message_revoke: {
        Args: {
          p_channel_id: string;
          p_chat_jid: string;
          p_from_me: boolean;
          p_phone_e164: string;
          p_provider_message_id: string;
        };
        Returns: boolean;
      };
      automatic_stage_id: { Args: { p_rule: string }; Returns: string };
      backfill_monthly_cost_snapshots: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      can_read_message_media_path: {
        Args: { p_name: string };
        Returns: boolean;
      };
      can_see_contact: { Args: { p_contact_id: string }; Returns: boolean };
      can_see_conversation: {
        Args: { p_conversation_id: string };
        Returns: boolean;
      };
      can_see_message_media_folder: {
        Args: { p_name: string };
        Returns: boolean;
      };
      cancel_visit: {
        Args: { p_reason?: string; p_visit_id: string };
        Returns: undefined;
      };
      claim_jobs: {
        Args: { p_limit: number; p_types: string[]; p_worker: string };
        Returns: {
          attempts: number;
          created_at: string;
          id: string;
          idempotency_key: string | null;
          last_error: string | null;
          locked_at: string | null;
          locked_by: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          run_at: string;
          status: Database['public']['Enums']['job_status'];
          type: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'jobs';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_outbound_messages: {
        Args: { p_channel_id: string; p_limit: number };
        Returns: {
          ad_referral: Json | null;
          attempts: number;
          body: string | null;
          caption: string | null;
          channel_id: string;
          client_id: string | null;
          conversation_id: string;
          created_at: string;
          deleted_at: string | null;
          deleted_by_kind: string | null;
          deleted_by_user_id: string | null;
          delivered_at: string | null;
          direction: Database['public']['Enums']['message_direction'];
          edited_at: string | null;
          edited_body_history: NonNullable<Json>;
          error: string | null;
          id: string;
          imported: boolean;
          is_demo: boolean;
          location: Json | null;
          media_duration_s: number | null;
          media_file_name: string | null;
          media_mime: string | null;
          media_path: string | null;
          media_size: number | null;
          media_status: Database['public']['Enums']['media_status'];
          next_attempt_at: string | null;
          provider_message_id: string | null;
          quoted_message_id: string | null;
          quoted_provider_message_id: string | null;
          read_at: string | null;
          saved_file_id: string | null;
          sender_kind: Database['public']['Enums']['sender_kind'];
          sender_user_id: string | null;
          sent_at: string | null;
          seq: number;
          source_media_id: string | null;
          status: Database['public']['Enums']['message_status'];
          transcript: string | null;
          type: Database['public']['Enums']['message_type'];
          updated_at: string;
          wa_timestamp: string | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'messages';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      close_cost_month: { Args: { p_month: string }; Returns: undefined };
      close_missing_monthly_cost_snapshots: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      complete_job: { Args: { p_id: string }; Returns: undefined };
      complete_outbound: { Args: { p_id: string }; Returns: undefined };
      confirm_visit: { Args: { p_visit_id: string }; Returns: undefined };
      create_role: { Args: { p_name: string }; Returns: string };
      crm_costs_summary: {
        Args: { p_include_demo?: boolean; p_month: string };
        Returns: Json;
      };
      current_deployment_environment: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      current_role_key: { Args: Record<PropertyKey, never>; Returns: string };
      dashboard_metrics: {
        Args: { p_from: string; p_include_demo?: boolean; p_to: string };
        Returns: Json;
      };
      delete_contact: { Args: { p_contact_id: string }; Returns: Json };
      delete_message_for_everyone: {
        Args: { p_message_id: string };
        Returns: {
          ad_referral: Json | null;
          attempts: number;
          body: string | null;
          caption: string | null;
          channel_id: string;
          client_id: string | null;
          conversation_id: string;
          created_at: string;
          deleted_at: string | null;
          deleted_by_kind: string | null;
          deleted_by_user_id: string | null;
          delivered_at: string | null;
          direction: Database['public']['Enums']['message_direction'];
          edited_at: string | null;
          edited_body_history: NonNullable<Json>;
          error: string | null;
          id: string;
          imported: boolean;
          is_demo: boolean;
          location: Json | null;
          media_duration_s: number | null;
          media_file_name: string | null;
          media_mime: string | null;
          media_path: string | null;
          media_size: number | null;
          media_status: Database['public']['Enums']['media_status'];
          next_attempt_at: string | null;
          provider_message_id: string | null;
          quoted_message_id: string | null;
          quoted_provider_message_id: string | null;
          read_at: string | null;
          saved_file_id: string | null;
          sender_kind: Database['public']['Enums']['sender_kind'];
          sender_user_id: string | null;
          sent_at: string | null;
          seq: number;
          source_media_id: string | null;
          status: Database['public']['Enums']['message_status'];
          transcript: string | null;
          type: Database['public']['Enums']['message_type'];
          updated_at: string;
          wa_timestamp: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'messages';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      delete_role: { Args: { p_key: string }; Returns: undefined };
      demo_data_counts: { Args: Record<PropertyKey, never>; Returns: Json };
      edit_outbound_message:
        | {
            Args: { p_body: string; p_message_id: string };
            Returns: {
              ad_referral: Json | null;
              attempts: number;
              body: string | null;
              caption: string | null;
              channel_id: string;
              client_id: string | null;
              conversation_id: string;
              created_at: string;
              deleted_at: string | null;
              deleted_by_kind: string | null;
              deleted_by_user_id: string | null;
              delivered_at: string | null;
              direction: Database['public']['Enums']['message_direction'];
              edited_at: string | null;
              edited_body_history: NonNullable<Json>;
              error: string | null;
              id: string;
              imported: boolean;
              is_demo: boolean;
              location: Json | null;
              media_duration_s: number | null;
              media_file_name: string | null;
              media_mime: string | null;
              media_path: string | null;
              media_size: number | null;
              media_status: Database['public']['Enums']['media_status'];
              next_attempt_at: string | null;
              provider_message_id: string | null;
              quoted_message_id: string | null;
              quoted_provider_message_id: string | null;
              read_at: string | null;
              saved_file_id: string | null;
              sender_kind: Database['public']['Enums']['sender_kind'];
              sender_user_id: string | null;
              sent_at: string | null;
              seq: number;
              source_media_id: string | null;
              status: Database['public']['Enums']['message_status'];
              transcript: string | null;
              type: Database['public']['Enums']['message_type'];
              updated_at: string;
              wa_timestamp: string | null;
            };
            SetofOptions: {
              from: '*';
              to: 'messages';
              isOneToOne: true;
              isSetofReturn: false;
            };
          }
        | {
            Args: { p_body: string; p_caption: string; p_message_id: string };
            Returns: {
              ad_referral: Json | null;
              attempts: number;
              body: string | null;
              caption: string | null;
              channel_id: string;
              client_id: string | null;
              conversation_id: string;
              created_at: string;
              deleted_at: string | null;
              deleted_by_kind: string | null;
              deleted_by_user_id: string | null;
              delivered_at: string | null;
              direction: Database['public']['Enums']['message_direction'];
              edited_at: string | null;
              edited_body_history: NonNullable<Json>;
              error: string | null;
              id: string;
              imported: boolean;
              is_demo: boolean;
              location: Json | null;
              media_duration_s: number | null;
              media_file_name: string | null;
              media_mime: string | null;
              media_path: string | null;
              media_size: number | null;
              media_status: Database['public']['Enums']['media_status'];
              next_attempt_at: string | null;
              provider_message_id: string | null;
              quoted_message_id: string | null;
              quoted_provider_message_id: string | null;
              read_at: string | null;
              saved_file_id: string | null;
              sender_kind: Database['public']['Enums']['sender_kind'];
              sender_user_id: string | null;
              sent_at: string | null;
              seq: number;
              source_media_id: string | null;
              status: Database['public']['Enums']['message_status'];
              transcript: string | null;
              type: Database['public']['Enums']['message_type'];
              updated_at: string;
              wa_timestamp: string | null;
            };
            SetofOptions: {
              from: '*';
              to: 'messages';
              isOneToOne: true;
              isSetofReturn: false;
            };
          };
      enqueue_job: {
        Args: {
          p_idempotency_key?: string;
          p_payload: Json;
          p_run_at?: string;
          p_type: string;
        };
        Returns: string;
      };
      fail_job: {
        Args: { p_error: string; p_id: string; p_retry_delay: string };
        Returns: undefined;
      };
      fail_outbound: {
        Args: { p_error: string; p_id: string; p_retry_at: string };
        Returns: undefined;
      };
      fail_outbound_ack: {
        Args: { p_channel_id: string; p_provider_message_id: string };
        Returns: undefined;
      };
      forward_message: {
        Args: { p_conversation_id: string; p_message_id: string };
        Returns: {
          ad_referral: Json | null;
          attempts: number;
          body: string | null;
          caption: string | null;
          channel_id: string;
          client_id: string | null;
          conversation_id: string;
          created_at: string;
          deleted_at: string | null;
          deleted_by_kind: string | null;
          deleted_by_user_id: string | null;
          delivered_at: string | null;
          direction: Database['public']['Enums']['message_direction'];
          edited_at: string | null;
          edited_body_history: NonNullable<Json>;
          error: string | null;
          id: string;
          imported: boolean;
          is_demo: boolean;
          location: Json | null;
          media_duration_s: number | null;
          media_file_name: string | null;
          media_mime: string | null;
          media_path: string | null;
          media_size: number | null;
          media_status: Database['public']['Enums']['media_status'];
          next_attempt_at: string | null;
          provider_message_id: string | null;
          quoted_message_id: string | null;
          quoted_provider_message_id: string | null;
          read_at: string | null;
          saved_file_id: string | null;
          sender_kind: Database['public']['Enums']['sender_kind'];
          sender_user_id: string | null;
          sent_at: string | null;
          seq: number;
          source_media_id: string | null;
          status: Database['public']['Enums']['message_status'];
          transcript: string | null;
          type: Database['public']['Enums']['message_type'];
          updated_at: string;
          wa_timestamp: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'messages';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      handoff_contact: {
        Args: {
          p_alert_at: string;
          p_conversation_id: string;
          p_notify_at: string;
          p_qualification_complete: boolean;
          p_question: string;
          p_reason: string;
        };
        Returns: {
          already_handed_off: boolean;
          seller_id: string;
          seller_name: string;
        }[];
      };
      has_demo_data: { Args: Record<PropertyKey, never>; Returns: boolean };
      has_permission: { Args: { p: string }; Returns: boolean };
      import_contacts: { Args: { p_rows: Json }; Returns: Json };
      ingest_inbound_message: {
        Args: { p_channel_id: string; p_import?: boolean; p_message: Json };
        Returns: {
          contact_id: string;
          conversation_id: string;
          inserted: boolean;
          message_id: string;
        }[];
      };
      is_message_media_path_referenced: {
        Args: { p_name: string };
        Returns: boolean;
      };
      list_contacts: {
        Args: { p_filters: Json };
        Returns: {
          ad_referral: Json | null;
          anonymized_at: string | null;
          assignee_kind: Database['public']['Enums']['assignee_kind'];
          assignee_user_id: string | null;
          automations_paused: boolean;
          city: string | null;
          color_interest: string | null;
          created_at: string;
          daily_distance_km: number | null;
          first_inbound_at: string | null;
          first_response_at: string | null;
          handoff_alert_at: string | null;
          handoff_at: string | null;
          handoff_question: string | null;
          handoff_reason: string | null;
          id: string;
          imported_at: string | null;
          in_goiania: boolean | null;
          is_demo: boolean;
          last_inbound_at: string | null;
          last_outbound_at: string | null;
          lost_at: string | null;
          lost_back_in_stock_alert: boolean;
          lost_comment: string | null;
          lost_expected_price: number | null;
          lost_reason_id: string | null;
          lost_variant_id: string | null;
          lost_where: string | null;
          model_interest_id: string | null;
          name: string | null;
          name_from_whatsapp: boolean;
          notes: string | null;
          opt_out: boolean;
          opt_out_at: string | null;
          payment_interest: string[];
          phone_e164: string | null;
          purchase_type: string | null;
          qualification_incomplete: boolean;
          recovery_date: string | null;
          source_detail_id: string | null;
          source_type: Database['public']['Enums']['source_type'] | null;
          stage_entered_at: string | null;
          stage_id: string | null;
          status: Database['public']['Enums']['contact_status'];
          updated_at: string;
          usage: string | null;
          wa_jid: string | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'contacts';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      list_conversation_page_ids: {
        Args: {
          p_assignee_id?: string;
          p_assignee_mode?: string;
          p_cursor_at?: string;
          p_cursor_id?: string;
          p_focus?: string;
          p_inbox?: Database['public']['Enums']['inbox_kind'];
          p_limit?: number;
          p_phone_digits?: string;
          p_query?: string;
          p_source_type?: Database['public']['Enums']['source_type'];
          p_stage_id?: string;
          p_stage_none?: boolean;
        };
        Returns: {
          conversation_id: string;
        }[];
      };
      mark_lost: {
        Args: {
          p_back_in_stock_alert?: boolean;
          p_comment?: string;
          p_contact_id: string;
          p_expected_price?: number;
          p_reason_id: string;
          p_recovery_date?: string;
          p_variant_id?: string;
          p_where?: string;
        };
        Returns: undefined;
      };
      mark_notifications_read: {
        Args: { p_ids?: string[] };
        Returns: undefined;
      };
      mark_visit_attended: { Args: { p_visit_id: string }; Returns: undefined };
      mark_visit_no_show: { Args: { p_visit_id: string }; Returns: string };
      mark_won: {
        Args: {
          p_contact_id: string;
          p_delivery_date?: string;
          p_delivery_type?: Database['public']['Enums']['sale_delivery_type'];
          p_down_payment?: number;
          p_installments?: number;
          p_note?: string;
          p_payment_method: string;
          p_product_id: string;
          p_sale_date: string;
          p_value: number;
          p_variant_id: string;
        };
        Returns: string;
      };
      monitor_system_health: { Args: { p_now?: string }; Returns: undefined };
      move_contact_stage: {
        Args: { p_contact_id: string; p_stage_id: string };
        Returns: undefined;
      };
      move_message_to_deleted: {
        Args: { p_kind: string; p_message_id: string; p_user_id: string };
        Returns: boolean;
      };
      move_quick_reply: {
        Args: { p_direction: string; p_id: string };
        Returns: undefined;
      };
      normalize_city_name: { Args: { p_city: string }; Returns: string };
      pick_round_robin_seller: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      plan_visit_confirmations: {
        Args: { p_planned_at: string; p_send_m6: boolean; p_starts_at: string };
        Returns: {
          code: Database['public']['Enums']['automation_code'];
          scheduled_for: string;
        }[];
      };
      process_back_in_stock: {
        Args: { p_job_id: string; p_variant_id: string };
        Returns: Json;
      };
      process_follow_ups: { Args: { p_now?: string }; Returns: Json };
      process_handoff_alerts: { Args: { p_now: string }; Returns: number };
      process_recovery: { Args: { p_now?: string }; Returns: Json };
      react_to_message: {
        Args: { p_emoji: string; p_message_id: string };
        Returns: undefined;
      };
      release_job: { Args: { p_id: string }; Returns: undefined };
      remove_demo_data: { Args: Record<PropertyKey, never>; Returns: Json };
      rename_role: {
        Args: { p_key: string; p_name: string };
        Returns: undefined;
      };
      reorder_pipeline_stages: {
        Args: {
          p_ids: string[];
          p_phase: Database['public']['Enums']['pipeline_phase'];
        };
        Returns: undefined;
      };
      reorder_product_media: {
        Args: {
          p_media_ids: string[];
          p_product_id: string;
          p_variant_id: string;
        };
        Returns: undefined;
      };
      requeue_stale_jobs: { Args: { p_cutoff: string }; Returns: number };
      requeue_stale_sending: {
        Args: { p_channel_id: string; p_older_than?: string };
        Returns: number;
      };
      requeue_worker_jobs: { Args: { p_worker: string }; Returns: number };
      reschedule_visit: {
        Args: {
          p_seller_id?: string;
          p_send_reminder_m6?: boolean;
          p_starts_at: string;
          p_visit_id: string;
        };
        Returns: string;
      };
      restore_message_after_failed_revoke: {
        Args: { p_message_id: string };
        Returns: boolean;
      };
      retry_outbound_message: {
        Args: { p_message_id: string };
        Returns: undefined;
      };
      revert_sale: { Args: { p_sale_id: string }; Returns: undefined };
      role_has_permission: {
        Args: { p: string; p_role: string };
        Returns: boolean;
      };
      save_ai_faqs: { Args: { p_faqs: Json }; Returns: undefined };
      save_product_seller_notes: {
        Args: { p_notes: Json };
        Returns: undefined;
      };
      saved_file_send_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          saved_file_id: string;
          sends: number;
        }[];
      };
      saved_list_filters_valid: { Args: { p_filters: Json }; Returns: boolean };
      schedule_visit: {
        Args: {
          p_contact_id: string;
          p_duration_min?: number;
          p_notes?: string;
          p_product_id?: string;
          p_seller_id?: string;
          p_send_reminder_m6?: boolean;
          p_starts_at: string;
        };
        Returns: string;
      };
      seed_demo_data: { Args: { p_now?: string }; Returns: Json };
      set_automation_ai_written: {
        Args: {
          p_code: Database['public']['Enums']['automation_code'];
          p_enabled: boolean;
        };
        Returns: undefined;
      };
      set_automation_message_media: {
        Args: {
          p_code: Database['public']['Enums']['automation_code'];
          p_items: Json;
        };
        Returns: undefined;
      };
      set_conversation_ai_paused: {
        Args: { p_conversation_id: string; p_paused: boolean };
        Returns: undefined;
      };
      set_conversation_inbox: {
        Args: {
          p_conversation_id: string;
          p_inbox: Database['public']['Enums']['inbox_kind'];
        };
        Returns: undefined;
      };
      set_role_permission: {
        Args: { p_enabled: boolean; p_permission: string; p_role: string };
        Returns: undefined;
      };
      set_round_robin_pool: {
        Args: { p_user_ids: string[] };
        Returns: undefined;
      };
      start_conversation: {
        Args: { p_contact_id?: string; p_name?: string; p_phone?: string };
        Returns: string;
      };
      system_status: { Args: Record<PropertyKey, never>; Returns: Json };
      update_automation_message: {
        Args: {
          p_code: Database['public']['Enums']['automation_code'];
          p_enabled: boolean;
          p_template: string;
          p_timing: Json;
        };
        Returns: undefined;
      };
      update_follow_up_settings: {
        Args: { p_auto_lost_days: number };
        Returns: undefined;
      };
      visit_fits_opening_hours: {
        Args: { p_duration_min: number; p_start: string };
        Returns: boolean;
      };
    };
    Enums: {
      activity_type:
        | 'created'
        | 'stage_changed'
        | 'assigned'
        | 'visit_scheduled'
        | 'visit_attended'
        | 'visit_no_show'
        | 'visit_cancelled'
        | 'task_created'
        | 'task_done'
        | 'won'
        | 'lost'
        | 'note'
        | 'opt_out'
        | 'ai_handoff'
        | 'field_changed'
        | 'ai_paused'
        | 'ai_resumed'
        | 'inbox_changed'
        | 'visit_confirmed'
        | 'cadence_started'
        | 'cadence_stopped'
        | 'auto_lost';
      actor_kind: 'user' | 'ai' | 'system';
      ai_mode: 'live' | 'test';
      ai_usage_purpose:
        | 'reply'
        | 'transcription_auto'
        | 'transcription_on_demand'
        | 'test_reply'
        | 'follow_up';
      assignee_kind: 'none' | 'ai' | 'user';
      automation_code: 'M5' | 'M6' | 'M7' | 'M8' | 'M9' | 'M10' | 'M11';
      automation_send_mode: 'automatic' | 'assisted';
      cadence_run_status: 'active' | 'stopped' | 'completed' | 'lost';
      channel_command: 'connect' | 'reconnect' | 'logout';
      channel_provider: 'baileys' | 'meta_cloud';
      channel_status:
        | 'disconnected'
        | 'qr_pending'
        | 'connecting'
        | 'connected'
        | 'logged_out';
      command_status: 'pending' | 'processing' | 'done' | 'failed';
      contact_status: 'lead' | 'customer';
      inbox_kind: 'sales' | 'other';
      job_status: 'pending' | 'running' | 'done' | 'failed';
      lost_reason_kind:
        | 'price'
        | 'payment'
        | 'bought_elsewhere'
        | 'lives_far'
        | 'stopped_responding'
        | 'unavailable'
        | 'just_browsing'
        | 'other';
      media_kind: 'image' | 'video';
      media_status: 'none' | 'pending' | 'ready' | 'failed';
      message_direction: 'in' | 'out';
      message_status:
        | 'queued'
        | 'sending'
        | 'sent'
        | 'delivered'
        | 'read'
        | 'failed'
        | 'received';
      message_type:
        | 'text'
        | 'image'
        | 'video'
        | 'audio'
        | 'document'
        | 'location'
        | 'sticker'
        | 'reaction'
        | 'unsupported';
      notification_type:
        | 'handoff'
        | 'handoff_unassigned'
        | 'back_in_stock'
        | 'whatsapp_down'
        | 'task_due'
        | 'visit_today'
        | 'ai_budget'
        | 'worker_down'
        | 'workshop'
        | 'handoff_no_reply';
      pipeline_phase: 'presales' | 'sales';
      quick_reply_kind: 'quick_reply' | 'follow_up';
      sale_delivery_type: 'store_pickup' | 'home_delivery';
      sale_payment_method: 'credit_card' | 'pix' | 'cash' | 'down_payment_card';
      saved_file_category:
        'catalog' | 'spec_sheet' | 'video' | 'location' | 'other';
      saved_file_kind: 'file' | 'location';
      scheduled_message_status:
        'scheduled' | 'sent' | 'skipped' | 'cancelled' | 'failed';
      sender_kind: 'contact' | 'user' | 'ai' | 'automation' | 'system';
      source_type: 'seeds' | 'nets' | 'spears';
      stage_system_kind:
        | 'new_lead'
        | 'ai_handling'
        | 'qualified'
        | 'negotiating'
        | 'visit_scheduled'
        | 'attended'
        | 'won'
        | 'lost'
        | 'disqualified';
      stock_movement_reason: 'initial' | 'manual' | 'sale' | 'sale_reverted';
      task_origin:
        | 'manual'
        | 'post_visit'
        | 'no_show'
        | 'cadence'
        | 'recovery'
        | 'back_in_stock'
        | 'reschedule';
      task_priority: 'low' | 'normal' | 'high';
      task_status: 'open' | 'done' | 'cancelled';
      task_type: 'call' | 'whatsapp' | 'visit' | 'other';
      visit_created_by_kind: 'user' | 'ai';
      visit_status:
        'scheduled' | 'attended' | 'no_show' | 'cancelled' | 'rescheduled';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  'public'
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      activity_type: [
        'created',
        'stage_changed',
        'assigned',
        'visit_scheduled',
        'visit_attended',
        'visit_no_show',
        'visit_cancelled',
        'task_created',
        'task_done',
        'won',
        'lost',
        'note',
        'opt_out',
        'ai_handoff',
        'field_changed',
        'ai_paused',
        'ai_resumed',
        'inbox_changed',
        'visit_confirmed',
        'cadence_started',
        'cadence_stopped',
        'auto_lost',
      ],
      actor_kind: ['user', 'ai', 'system'],
      ai_mode: ['live', 'test'],
      ai_usage_purpose: [
        'reply',
        'transcription_auto',
        'transcription_on_demand',
        'test_reply',
        'follow_up',
      ],
      assignee_kind: ['none', 'ai', 'user'],
      automation_code: ['M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11'],
      automation_send_mode: ['automatic', 'assisted'],
      cadence_run_status: ['active', 'stopped', 'completed', 'lost'],
      channel_command: ['connect', 'reconnect', 'logout'],
      channel_provider: ['baileys', 'meta_cloud'],
      channel_status: [
        'disconnected',
        'qr_pending',
        'connecting',
        'connected',
        'logged_out',
      ],
      command_status: ['pending', 'processing', 'done', 'failed'],
      contact_status: ['lead', 'customer'],
      inbox_kind: ['sales', 'other'],
      job_status: ['pending', 'running', 'done', 'failed'],
      lost_reason_kind: [
        'price',
        'payment',
        'bought_elsewhere',
        'lives_far',
        'stopped_responding',
        'unavailable',
        'just_browsing',
        'other',
      ],
      media_kind: ['image', 'video'],
      media_status: ['none', 'pending', 'ready', 'failed'],
      message_direction: ['in', 'out'],
      message_status: [
        'queued',
        'sending',
        'sent',
        'delivered',
        'read',
        'failed',
        'received',
      ],
      message_type: [
        'text',
        'image',
        'video',
        'audio',
        'document',
        'location',
        'sticker',
        'reaction',
        'unsupported',
      ],
      notification_type: [
        'handoff',
        'handoff_unassigned',
        'back_in_stock',
        'whatsapp_down',
        'task_due',
        'visit_today',
        'ai_budget',
        'worker_down',
        'workshop',
        'handoff_no_reply',
      ],
      pipeline_phase: ['presales', 'sales'],
      quick_reply_kind: ['quick_reply', 'follow_up'],
      sale_delivery_type: ['store_pickup', 'home_delivery'],
      sale_payment_method: ['credit_card', 'pix', 'cash', 'down_payment_card'],
      saved_file_category: [
        'catalog',
        'spec_sheet',
        'video',
        'location',
        'other',
      ],
      saved_file_kind: ['file', 'location'],
      scheduled_message_status: [
        'scheduled',
        'sent',
        'skipped',
        'cancelled',
        'failed',
      ],
      sender_kind: ['contact', 'user', 'ai', 'automation', 'system'],
      source_type: ['seeds', 'nets', 'spears'],
      stage_system_kind: [
        'new_lead',
        'ai_handling',
        'qualified',
        'negotiating',
        'visit_scheduled',
        'attended',
        'won',
        'lost',
        'disqualified',
      ],
      stock_movement_reason: ['initial', 'manual', 'sale', 'sale_reverted'],
      task_origin: [
        'manual',
        'post_visit',
        'no_show',
        'cadence',
        'recovery',
        'back_in_stock',
        'reschedule',
      ],
      task_priority: ['low', 'normal', 'high'],
      task_status: ['open', 'done', 'cancelled'],
      task_type: ['call', 'whatsapp', 'visit', 'other'],
      visit_created_by_kind: ['user', 'ai'],
      visit_status: [
        'scheduled',
        'attended',
        'no_show',
        'cancelled',
        'rescheduled',
      ],
    },
  },
} as const;
