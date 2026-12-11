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
      app_settings: {
        Row: {
          ai_debounce_seconds: number;
          auto_lost_days: number;
          automations_enabled: boolean;
          id: number;
          read_receipts_enabled: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_debounce_seconds?: number;
          auto_lost_days?: number;
          automations_enabled?: boolean;
          id?: number;
          read_receipts_enabled?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          ai_debounce_seconds?: number;
          auto_lost_days?: number;
          automations_enabled?: boolean;
          id?: number;
          read_receipts_enabled?: boolean;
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
      permissions: {
        Row: {
          description: string | null;
          key: string;
        };
        ComputedFields: never;
        Insert: {
          description?: string | null;
          key: string;
        };
        Update: {
          description?: string | null;
          key?: string;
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
          active: boolean;
          battery_capacity_ah: number | null;
          battery_removable: boolean | null;
          battery_type: string | null;
          battery_voltage_v: number | null;
          brakes: string | null;
          brand: string;
          created_at: string;
          dashboard: string | null;
          default_payment_condition: string | null;
          description: string | null;
          id: string;
          included_items: string[];
          model: string;
          position: number;
          power_w: number | null;
          price: number | null;
          range_km: number | null;
          top_speed_kmh: number | null;
          updated_at: string;
          version: string | null;
          video_url: string | null;
          wheel_size: string | null;
          year: number | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          battery_capacity_ah?: number | null;
          battery_removable?: boolean | null;
          battery_type?: string | null;
          battery_voltage_v?: number | null;
          brakes?: string | null;
          brand: string;
          created_at?: string;
          dashboard?: string | null;
          default_payment_condition?: string | null;
          description?: string | null;
          id?: string;
          included_items?: string[];
          model: string;
          position?: number;
          power_w?: number | null;
          price?: number | null;
          range_km?: number | null;
          top_speed_kmh?: number | null;
          updated_at?: string;
          version?: string | null;
          video_url?: string | null;
          wheel_size?: string | null;
          year?: number | null;
        };
        Update: {
          active?: boolean;
          battery_capacity_ah?: number | null;
          battery_removable?: boolean | null;
          battery_type?: string | null;
          battery_voltage_v?: number | null;
          brakes?: string | null;
          brand?: string;
          created_at?: string;
          dashboard?: string | null;
          default_payment_condition?: string | null;
          description?: string | null;
          id?: string;
          included_items?: string[];
          model?: string;
          position?: number;
          power_w?: number | null;
          price?: number | null;
          range_km?: number | null;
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
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      current_role_key: { Args: Record<PropertyKey, never>; Returns: string };
      has_permission: { Args: { p: string }; Returns: boolean };
      reorder_pipeline_stages: {
        Args: {
          p_ids: string[];
          p_phase: Database['public']['Enums']['pipeline_phase'];
        };
        Returns: undefined;
      };
    };
    Enums: {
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
      pipeline_phase: 'presales' | 'sales';
      source_type: 'seeds' | 'nets' | 'spears';
      stage_system_kind:
        | 'new_lead'
        | 'ai_handling'
        | 'qualified'
        | 'negotiating'
        | 'visit_scheduled'
        | 'attended'
        | 'won'
        | 'lost';
      stock_movement_reason: 'initial' | 'manual' | 'sale' | 'sale_reverted';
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
      pipeline_phase: ['presales', 'sales'],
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
      ],
      stock_movement_reason: ['initial', 'manual', 'sale', 'sale_reverted'],
    },
  },
} as const;
