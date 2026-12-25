// Carry over preferences from before the rename without changing Supabase sessions.
for (const kind of ['localStorage', 'sessionStorage'] as const) {
  try {
    const storage = window[kind]
    for (const key of Object.keys(storage)) {
      if (!/^farmsense\.(remember|language|recoveryEmail|reportMedia|theme\..+)$/.test(key)) continue
      const next = key.replace('farmsense.', 'umagri.')
      const value = storage.getItem(key)
      if (value !== null && storage.getItem(next) === null) storage.setItem(next, value)
      storage.removeItem(key)
    }
  } catch {
    // Storage may be restricted in private browsing.
  }
}
export {}
