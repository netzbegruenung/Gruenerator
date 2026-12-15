import { type SiteHeroLayout } from '@gruenerator/contracts';

import { formatAddress } from '../utils/siteAddress';

import { type BlogDesign } from './siteDesign';

/** The three tops as small drawings (design: Porträt, Vollbild, Karte). */
export function HeroSketch({ layout, photo }: { layout: SiteHeroLayout; photo: string }) {
  const bar = (width: string) => (
    <span className="block h-[10px] bg-white" style={{ width }} aria-hidden="true" />
  );
  const image = photo ? { backgroundImage: `url("${photo}")` } : undefined;
  if (layout === 'portrait') {
    return (
      <span className="grid h-full grid-cols-2 bg-[#22543A]">
        <span className="flex flex-col justify-center gap-[10px] pl-[16%]">
          {bar('88%')}
          {bar('58%')}
        </span>
        <span className="site-create__photo" style={image} />
      </span>
    );
  }
  if (layout === 'vollbild') {
    return (
      <span
        className="site-create__photo flex h-full flex-col justify-end gap-[10px] p-[9%]"
        style={{
          backgroundImage: `linear-gradient(to top, rgba(11,37,27,.88), rgba(11,37,27,.15) 75%)${photo ? `, url("${photo}")` : ''}`,
        }}
      >
        {bar('62%')}
        {bar('40%')}
      </span>
    );
  }
  return (
    <span
      className="site-create__photo flex h-full items-end p-[8%]"
      style={photo ? image : { backgroundColor: '#B9CFC2' }}
    >
      <span className="flex w-[58%] flex-col gap-[10px] bg-[#22543A] p-[9%]">
        {bar('100%')}
        {bar('62%')}
      </span>
    </span>
  );
}

/** What the conversation knows so far; null where nothing was said yet. */
export interface DraftFacts {
  handle: string | null;
  /** The person's own words, or the PDF the page is made from. */
  about: string | null;
  hero: SiteHeroLayout | null;
  photo: string;
  blog: BlogDesign | null;
}

const LABEL = 'm-0 text-[11px] font-bold uppercase tracking-[0.08em] text-[#22543A]';
const GREY = 'block rounded-md bg-[#E6EBE8]';

/**
 * The page before it is written: a phone-sized sketch that takes on each answer as it comes
 * (address, own words, top, photo, blog), so the person sees where the conversation leads.
 * Each part keys on its value and fades in when it changes.
 */
export function DraftPage({
  facts,
  publicOrigin,
}: {
  facts: DraftFacts;
  publicOrigin: string | null;
}) {
  return (
    <div aria-hidden="true" className="flex h-full flex-col overflow-hidden bg-white">
      <div className="flex h-11 flex-shrink-0 items-center justify-center border-b border-[#E6EBE8] px-4">
        {facts.handle ? (
          <span
            key={facts.handle}
            className="site-create__in truncate rounded-full bg-[#F1F4F2] px-3 py-1 text-[12px] text-[#3c4a43]"
          >
            {formatAddress(publicOrigin, facts.handle)}
          </span>
        ) : (
          <span className={`${GREY} h-5 w-40`} />
        )}
      </div>

      <div className="h-[280px] flex-shrink-0">
        {facts.hero ? (
          <span key={`${facts.hero}${facts.photo}`} className="site-create__in block h-full">
            <HeroSketch layout={facts.hero} photo={facts.photo} />
          </span>
        ) : (
          <span
            className={
              facts.photo ? 'site-create__photo block h-full' : 'block h-full bg-[#E6EBE8]'
            }
            style={facts.photo ? { backgroundImage: `url("${facts.photo}")` } : undefined}
          />
        )}
      </div>

      <section className="flex flex-col gap-3 px-6 pt-7 pb-6">
        <p className={LABEL}>Über mich</p>
        {facts.about ? (
          <p
            key={facts.about}
            className="site-create__in m-0 line-clamp-6 text-[15px] leading-relaxed text-[#1d2b24]"
          >
            {facts.about}
          </p>
        ) : (
          <>
            <span className={`${GREY} h-3 w-full`} />
            <span className={`${GREY} h-3 w-11/12`} />
            <span className={`${GREY} h-3 w-3/5`} />
          </>
        )}
      </section>

      <section className="flex flex-col gap-3 px-6 pb-6">
        <p className={LABEL}>Meine Themen</p>
        <span className={`${GREY} h-14 w-full`} />
        <span className={`${GREY} h-14 w-full`} />
      </section>

      {facts.blog !== null && facts.blog !== 'none' && (
        <section className="site-create__in flex flex-col gap-3 px-6 pb-6">
          <p className={LABEL}>Blog</p>
          <div className="grid grid-cols-2 gap-3">
            <span className={`${GREY} h-24`} />
            <span className={`${GREY} h-24`} />
          </div>
        </section>
      )}
    </div>
  );
}
