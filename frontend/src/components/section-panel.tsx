import type { ReactNode } from "react"

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function SectionPanel({
  title,
  description,
  action,
  children,
  className,
}: {
  readonly title: string
  readonly description?: string
  readonly action?: ReactNode
  readonly children: ReactNode
  readonly className?: string
}) {
  return (
    <section className="min-w-0">
      <Card size="sm" variant="panel" className={className}>
        <CardHeader>
          <CardTitle>
            <h2 className="text-sm font-semibold tracking-tight text-balance">{title}</h2>
          </CardTitle>
          {description ? (
            <CardDescription title={description}>{description}</CardDescription>
          ) : null}
          {action ? <CardAction>{action}</CardAction> : null}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  )
}
