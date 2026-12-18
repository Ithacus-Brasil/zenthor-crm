import { createClient } from '@supabase/supabase-js';

type UserRole = 'admin' | 'manager' | 'seller';
type ArgumentName = 'email' | 'password' | 'name' | 'role';

type UserArguments = {
  email: string;
  password: string;
  name: string;
  role: UserRole;
};

const usage =
  'Usage: pnpm create-user -- --email <email> --password <password> --name <name> [--role admin|manager|seller]';
const argumentNames: ArgumentName[] = ['email', 'password', 'name', 'role'];
const roles: UserRole[] = ['admin', 'manager', 'seller'];

function parseArguments(args: string[]): UserArguments {
  const values: Partial<Record<ArgumentName, string>> = {};
  let index = args[0] === '--' ? 1 : 0;

  while (index < args.length) {
    const flag = args[index];
    const value = args[index + 1];

    if (!flag?.startsWith('--') || !value || value.startsWith('--')) {
      throw new Error(usage);
    }

    const name = flag.slice(2) as ArgumentName;
    if (!argumentNames.includes(name) || values[name] !== undefined) {
      throw new Error(usage);
    }

    values[name] = value;
    index += 2;
  }

  const { email, password, name } = values;
  const role = values.role ?? 'admin';

  if (
    !email?.includes('@') ||
    !password ||
    !name ||
    !roles.includes(role as UserRole)
  ) {
    throw new Error(usage);
  }

  return { email, password, name, role: role as UserRole };
}

async function main() {
  const { email, password, name, role } = parseArguments(process.argv.slice(2));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.',
    );
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role },
    user_metadata: { full_name: name },
  });

  if (error) {
    throw new Error(error.message);
  }

  if (!data.user) {
    throw new Error('Supabase did not return the created user.');
  }

  console.log(data.user.id);
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'User creation failed.',
  );
  process.exitCode = 1;
});
