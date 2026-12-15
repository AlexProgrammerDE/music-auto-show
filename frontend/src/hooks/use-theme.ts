import * as React from "react"

export type Theme = "dark" | "light" | "system"

type ThemeProviderState = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

// Outside a ThemeProvider the theme follows the system and cannot change.
export const ThemeProviderContext = React.createContext<ThemeProviderState>({
  theme: "system",
  setTheme: () => undefined,
})

export const useTheme = () => React.useContext(ThemeProviderContext)
