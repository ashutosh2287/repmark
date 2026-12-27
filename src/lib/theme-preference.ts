export const themePreferenceKey = "repmark-theme";

export const initializeTheme = `(()=>{let value;try{value=localStorage.getItem(${JSON.stringify(themePreferenceKey)})}catch{};document.documentElement.dataset.theme=value==='light'||value==='dark'?value:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'})()`;
