export type FormActionState = {
  fieldErrors?: Record<string, string[] | undefined>;
  ok?: boolean;
  error?: string;
  message?: string;
  temporaryPassword?: string;
} | null;
