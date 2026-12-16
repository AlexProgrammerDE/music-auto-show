import { RegistryContext, scheduleTask } from "@effect/atom-react"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import { AtomRegistry } from "effect/reactivity"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import { ThemeProvider } from "@/components/theme-provider.tsx"

import "./index.css"
import { Toaster } from "@/components/ui/sonner.tsx"
import { TooltipProvider } from "@/components/ui/tooltip.tsx"

import { recoverPreload } from "./preload-recovery"
import { routeTree } from "./routeTree.gen"

if (typeof window !== "undefined" && import.meta.env.PROD) {
  globalThis.addEventListener("vite:preloadError", (event) => {
    recoverPreload({ event, browser: globalThis, now: performance.timeOrigin + event.timeStamp })
  })
}

// Route loaders and components share this registry, so loaded atoms stay cached for rendering.
const registry = AtomRegistry.make({ scheduleTask, defaultIdleTTL: 400 })

const router = createRouter({ routeTree, context: { registry } })

declare module "@tanstack/react-router" {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- module augmentation merges into the library's interface
  interface Register {
    router: typeof router
  }
}

// index.html provides #root. Mount into a new element if a page ever lacks it.
const mountRoot = () => {
  const element = document.createElement("div")
  document.body.append(element)
  return element
}
const rootElement = document.querySelector("#root") ?? mountRoot()

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider defaultTheme="dark" storageKey="music-auto-show-theme">
      <RegistryContext.Provider value={registry}>
        <TooltipProvider>
          <RouterProvider router={router} />
          <Toaster richColors position="bottom-right" />
        </TooltipProvider>
      </RegistryContext.Provider>
    </ThemeProvider>
  </StrictMode>,
)
