import { cn } from "@/lib/utils"

function Skeleton({
  className,
  shape = "default",
  ...props
}: React.ComponentProps<"div"> & {
  // square matches the square panels.
  shape?: "default" | "square"
}) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "animate-pulse rounded-md bg-muted",
        shape === "square" && "rounded-none",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
