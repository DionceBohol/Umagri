import './migratePreferences'
export function applyTheme(userId?:string){
  const dark=!!userId && localStorage.getItem('umagri.theme.'+userId)==='dark'
  document.documentElement.classList.toggle('dark-mode',dark)
  document.documentElement.style.colorScheme=dark?'dark':'light'
  return dark?'dark':'light'
}

export function saveTheme(userId:string,theme:string){
  localStorage.setItem('umagri.theme.'+userId,theme)
  applyTheme(userId)
}
