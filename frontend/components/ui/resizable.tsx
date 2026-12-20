"use client";

import * as React from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { cva, type VariantProps } from "class-variance-authority";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

const resizablePanelVariants = cva("relative min-w-0 min-h-0", {
  variants: {
    border: {
      none: "",
      left: "border-l border-[var(--line2)]",
      right: "border-r border-[var(--line2)]",
      top: "border-t border-[var(--line2)]",
      bottom: "border-b border-[var(--line2)]",
      all: "border border-[var(--line2)]",
      vertical: "border-l border-r border-[var(--line2)]",
      horizontal: "border-t border-b border-[var(--line2)]",
    },
  },
  defaultVariants: {
    border: "none",
  },
});

const ResizablePanelGroup = React.forwardRef<
  React.ElementRef<typeof Group>,
  React.ComponentPropsWithoutRef<typeof Group>
>(({ className, orientation = "horizontal", ...props }, ref) => (
  <Group
    elementRef={ref}
    orientation={orientation}
    className={cn(
      "flex h-full w-full min-w-0 min-h-0",
      orientation === "vertical" ? "flex-col" : "flex-row",
      className,
    )}
    {...props}
  />
));
ResizablePanelGroup.displayName = "ResizablePanelGroup";

interface ResizablePanelProps
  extends React.ComponentPropsWithoutRef<typeof Panel>,
    VariantProps<typeof resizablePanelVariants> {}

const ResizablePanel = React.forwardRef<
  React.ElementRef<typeof Panel>,
  ResizablePanelProps
>(({ className, border, ...props }, ref) => (
  <Panel
    elementRef={ref}
    className={cn(resizablePanelVariants({ border }), className)}
    {...props}
  />
));
ResizablePanel.displayName = "ResizablePanel";

const ResizableHandle = ({
  withHandle = true,
  orientation = "horizontal",
  className,
  ...props
}: React.ComponentProps<typeof Separator> & {
  withHandle?: boolean;
  orientation?: "horizontal" | "vertical";
}) => (
  <Separator
    className={cn(
      "group relative flex items-center justify-center bg-[var(--line2)] transition-colors hover:bg-[#FF6A3D]/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF6A3D] data-[separator=active]:bg-[#FF6A3D]",
      orientation === "horizontal"
        ? "h-full w-px cursor-col-resize after:absolute after:inset-y-0 after:left-1/2 after:w-2 after:-translate-x-1/2"
        : "h-px w-full cursor-row-resize after:absolute after:inset-x-0 after:top-1/2 after:h-2 after:-translate-y-1/2",
      className,
    )}
    {...props}
  >
    {withHandle && (
      <div
        className={cn(
          "z-10 flex h-4 w-3 items-center justify-center rounded-sm border border-[var(--line2)] bg-[#111114] text-[var(--muted)] transition-colors group-hover:border-[#FF6A3D]/60 group-hover:text-[#FAFAFA]",
          orientation === "vertical" && "rotate-90",
        )}
      >
        <GripVertical className="h-2.5 w-2.5" />
      </div>
    )}
  </Separator>
);

export {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
  resizablePanelVariants,
};
