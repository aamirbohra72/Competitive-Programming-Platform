export function userScopedStorageKey(namespace: string): string {
  if (typeof window === 'undefined') return `${namespace}:guest`;

  try {
    const rawUser = localStorage.getItem('user');
    if (rawUser) {
      const user = JSON.parse(rawUser) as { id?: unknown };
      if (typeof user.id === 'string' && user.id.length > 0) {
        return `${namespace}:user:${encodeURIComponent(user.id)}`;
      }
    }
  } catch {
    // Invalid cached auth data should not make local progress unreadable.
  }

  return `${namespace}:guest`;
}