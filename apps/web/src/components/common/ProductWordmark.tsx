import { CURRENT_PRODUCT, IS_GRUENERATOR } from '../../config/product';

import { cn } from '@/utils/cn';

/** The product's name as its logo: the Grünerator's drawing, else set in Raleway. */
export const ProductWordmark = ({ className }: { className?: string }) =>
  IS_GRUENERATOR ? (
    <span className={cn('flex shrink-0', className)}>
      <img
        src="/images/gruenerator_logo_gruen.svg"
        alt="Grünerator"
        className="h-7 w-auto shrink-0 dark:hidden"
      />
      <img
        src="/images/gruenerator_logo_weiss.svg"
        alt="Grünerator"
        className="hidden h-7 w-auto shrink-0 dark:block"
      />
    </span>
  ) : (
    <span
      className={cn(
        'shrink-0 font-[Raleway,sans-serif] text-xl font-bold text-primary-600 dark:text-primary-300',
        className
      )}
    >
      {CURRENT_PRODUCT.name}
    </span>
  );
