export type RoleOption = {
  key: string;
  name_pt: string;
  is_system: boolean;
};

export function sortRoleOptions<T extends RoleOption>(roles: T[]): T[] {
  const builtInOrder = ['admin', 'manager', 'seller'];

  return [...roles].sort((left, right) => {
    const leftRank = builtInOrder.indexOf(left.key);
    const rightRank = builtInOrder.indexOf(right.key);
    if (leftRank >= 0 && rightRank >= 0) return leftRank - rightRank;
    if (leftRank >= 0) return -1;
    if (rightRank >= 0) return 1;
    return left.name_pt.localeCompare(right.name_pt, 'pt-BR');
  });
}

export function defaultRoleKey(roles: RoleOption[]) {
  const ordered = sortRoleOptions(roles);
  return (
    [...ordered].reverse().find(({ is_system }) => is_system)?.key ??
    ordered[0]?.key
  );
}
