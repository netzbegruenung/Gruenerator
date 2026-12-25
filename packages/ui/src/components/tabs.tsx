import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Tabs as TabsPrimitive } from 'radix-ui';

import { cn } from '../lib/cn';

function Tabs({
  className,
  orientation = 'horizontal',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      orientation={orientation}
      className={cn('group/tabs flex gap-2 data-[orientation=horizontal]:flex-col', className)}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  'group/tabs-list inline-flex w-fit items-center justify-center rounded-lg text-grey-500 dark:text-grey-400 group-data-[orientation=horizontal]/tabs:h-9 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none',
  {
    variants: {
      variant: {
        default: 'bg-background-alt p-[3px]',
        line: 'gap-1 bg-transparent p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

function TabsList({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-muted-foreground transition-all',
        'group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start',
        'hover:text-foreground',
        'focus-visible:border-[var(--interactive-accent-color)] focus-visible:ring-[3px] focus-visible:ring-[var(--interactive-accent-color)]/20 focus-visible:outline-1 focus-visible:outline-[var(--interactive-accent-color)]',
        'disabled:pointer-events-none disabled:opacity-50',
        'group-data-[variant=default]/tabs-list:data-[state=active]:shadow-sm',
        'group-data-[variant=line]/tabs-list:data-[state=active]:shadow-none',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        'group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent',
        // The active state, routed through variables so a caller can restyle
        // it. Written as `dark:` utilities these defaults quietly won: a
        // caller's `data-[state=active]:bg-secondary-600` and our
        // `dark:data-[state=active]:bg-grey-800/30` are different Tailwind
        // variants, so tailwind-merge keeps both and the `dark:` one takes dark
        // mode — a passed className restyled the active tab in light mode only.
        // Through a variable both sides are the same utility, so the caller's
        // class replaces ours and the then-unused variable does nothing. The
        // values are exactly what the utilities compiled to before.
        'data-[state=active]:border-(color:--tabs-active-border) data-[state=active]:bg-(color:--tabs-active-bg) data-[state=active]:text-(color:--tabs-active-fg)',
        '[--tabs-active-bg:var(--color-background)] [--tabs-active-border:var(--color-grey-500)] [--tabs-active-fg:var(--color-foreground)]',
        'dark:[--tabs-active-bg:color-mix(in_oklab,var(--color-grey-800)_30%,transparent)] dark:[--tabs-active-border:var(--color-grey-500)]',
        'after:absolute after:bg-foreground after:opacity-0 after:transition-opacity',
        'group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:bottom-[-5px] group-data-[orientation=horizontal]/tabs:after:h-0.5',
        'group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-right-1 group-data-[orientation=vertical]/tabs:after:w-0.5',
        'group-data-[variant=line]/tabs-list:data-[state=active]:after:opacity-100',
        className
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn('flex-1 outline-none', className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
