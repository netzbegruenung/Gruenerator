import { Badge, Button } from '@gruenerator/ui';
import { QRCodeSVG } from 'qrcode.react';
import { FaAndroid, FaApple } from 'react-icons/fa';
import { HiExternalLink } from 'react-icons/hi';

import { getDocsUrl } from '../../utils/docsUrl';
import { getVisitorDevice, type VisitorDevice } from '../../utils/platform';

import { APP_STORE_URL, PLAY_STORE_URL, STORE_URLS, type DeviceId } from './storeLinks';

const DEVICE_NAMES: Record<DeviceId, string> = {
  ios: 'iPhone & iPad',
  android: 'Android',
};

const DEVICE_CTAS: Record<DeviceId, string> = {
  ios: 'Im App Store öffnen',
  android: 'Bei Google Play öffnen',
};

// A detected visitor sees only their own platform's QR; desktop visitors see both.
const heroQrCodes = (device: VisitorDevice): Array<{ id: DeviceId; url: string }> => {
  const all = (['ios', 'android'] as const).map((id) => ({ id, url: STORE_URLS[id] }));
  return device ? all.filter((entry) => entry.id === device) : all;
};

const Hero = ({ device }: { device: VisitorDevice }) => {
  const storeHref = device ? STORE_URLS[device] : null;
  const qrCodes = heroQrCodes(device);

  return (
    <div className="mb-10 flex flex-wrap items-center gap-6 rounded-3xl border border-grey-200 bg-gradient-to-br from-green-50/80 to-background p-6 dark:border-grey-700 dark:from-green-950/30 sm:gap-8 sm:p-9">
      <div className="min-w-60 flex-1">
        <div className="mb-2 text-xs font-bold uppercase tracking-widest text-green-700 dark:text-green-400">
          {device ? 'Dein Gerät erkannt' : 'Grünerator App'}
        </div>
        <h2 className="flex flex-wrap items-center gap-2.5 text-xl font-bold text-foreground-heading sm:text-3xl">
          {device ? `Grünerator für ${DEVICE_NAMES[device]}` : 'Grünerator aufs Handy holen'}
          <Badge variant="outline">Beta</Badge>
        </h2>
        <p className="mt-2 max-w-md text-sm text-grey-600 dark:text-grey-400 sm:text-base">
          {device
            ? 'Direkt loslegen — die passende App für dieses Gerät.'
            : 'Die App gibt es für iPhone und iPad im App Store sowie für Android bei Google Play. Scanne den QR-Code oder öffne die Seite auf deinem Mobilgerät.'}
        </p>

        <div className="mt-5 flex flex-wrap gap-2.5">
          {device && storeHref && (
            <Button asChild variant="brand" size="lg">
              <a href={storeHref} target="_blank" rel="noopener noreferrer">
                {DEVICE_CTAS[device]}
              </a>
            </Button>
          )}
          {!device && (
            <>
              <Button
                asChild
                variant="brand"
                size="lg"
                className="gap-2"
                aria-label="Android-App bei Google Play öffnen"
              >
                <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
                  <FaAndroid className="text-lg" />
                  Android
                </a>
              </Button>
              <Button
                asChild
                variant="brand-outline"
                size="lg"
                className="gap-2"
                aria-label="iPhone & iPad: im App Store öffnen"
              >
                <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
                  <FaApple className="text-lg" />
                  iPhone & iPad
                </a>
              </Button>
            </>
          )}
        </div>
      </div>

      {qrCodes.length > 0 && (
        <div className="hidden shrink-0 gap-4 sm:flex">
          {qrCodes.map(({ id, url }) => (
            <div key={id} className="flex flex-col items-center gap-2">
              <span className="rounded-2xl border border-grey-200 bg-white p-3 dark:border-grey-600">
                <QRCodeSVG
                  value={url}
                  size={116}
                  title={`QR-Code: Grünerator-App für ${DEVICE_NAMES[id]} herunterladen`}
                />
              </span>
              <span className="text-xs text-grey-500">
                {device ? 'Mit dem Handy scannen' : `${DEVICE_NAMES[id]} scannen`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// Doppelte die Hero-Karte oben — vorerst ausgeblendet.
/*
const AppCard = ({
  title,
  sub,
  icon,
  detected,
  qrUrl,
  children,
}: {
  title: string;
  sub: string;
  icon: ReactNode;
  detected: boolean;
  qrUrl: string;
  children: ReactNode;
}) => (
  <div
    className={cn(
      'flex flex-col gap-4 rounded-2xl border bg-background p-6 sm:p-7',
      detected
        ? 'border-green-600/60 dark:border-green-500/60'
        : 'border-grey-200 dark:border-grey-700'
    )}
  >
    <div className="flex items-start justify-between gap-3">
      <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300">
        {icon}
      </span>
      <span className="hidden rounded-xl border border-grey-200 bg-white p-1.5 dark:border-grey-600 sm:block">
        <QRCodeSVG value={qrUrl} size={60} title={`QR-Code: ${title}-App herunterladen`} />
      </span>
    </div>
    <div className="flex-1">
      <h3 className="flex items-center gap-2 text-lg font-bold text-foreground-heading">
        {title}
        {detected && (
          <Badge variant="secondary" className="font-normal">
            Dein Gerät
          </Badge>
        )}
      </h3>
      <div className="mt-1 text-sm text-grey-600 dark:text-grey-400">{sub}</div>
    </div>
    {children}
  </div>
);

const AppCardsGrid = ({ device }: { device: VisitorDevice }) => (
  <div className="mb-12 grid grid-cols-1 gap-4 sm:grid-cols-2">
    <AppCard
      title="iOS"
      sub="App Store · ab iOS/iPadOS 16.4"
      icon={<FaApple className="text-[26px]" />}
      detected={device === 'ios'}
      qrUrl={APP_STORE_URL}
    >
      <div className="flex flex-col gap-1.5">
        <Button asChild variant={device === 'ios' ? 'brand' : 'brand-outline'}>
          <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
            Im App Store
          </a>
        </Button>
        <a
          href={`${getDocsUrl()}/docs/guides/einrichten/app-installieren#iphone-und-ipad`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex items-center gap-1.5 text-xs text-link underline underline-offset-2 hover:opacity-80"
        >
          Installationsanleitung
          <HiExternalLink />
        </a>
      </div>
    </AppCard>

    <AppCard
      title="Android"
      sub="Google Play · Experimentell"
      icon={<FaAndroid className="text-[26px]" />}
      detected={device === 'android'}
      qrUrl={PLAY_STORE_URL}
    >
      <div className="flex flex-col gap-1.5">
        <Button asChild variant={device === 'android' ? 'brand' : 'brand-outline'}>
          <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
            Bei Google Play
          </a>
        </Button>
        <a
          href={`${getDocsUrl()}/docs/guides/einrichten/app-installieren#android`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex items-center gap-1.5 text-xs text-link underline underline-offset-2 hover:opacity-80"
        >
          Installationsanleitung
          <HiExternalLink />
        </a>
      </div>
    </AppCard>
  </div>
);
*/

/** The MCP setup moved to the docs; this card keeps old bookmarks of /apps pointing there. */
const McpPointer = () => (
  <a
    href={`${getDocsUrl()}/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden/`}
    target="_blank"
    rel="noopener noreferrer"
    className="flex flex-wrap items-center gap-3 rounded-2xl border border-grey-200 bg-background p-5 hover:bg-background-alt dark:border-grey-700"
  >
    <span className="min-w-52 flex-1">
      <span className="block font-semibold text-foreground-heading">
        Den Grünerator in Claude, ChatGPT oder Le Chat nutzen?
      </span>
      <span className="block text-sm text-grey-600 dark:text-grey-400">
        Die Anleitung für den MCP-Server steht in der Dokumentation.
      </span>
    </span>
    <span className="inline-flex items-center gap-1.5 text-sm text-link">
      Zur Anleitung
      <HiExternalLink aria-hidden />
      <span className="sr-only">(öffnet in neuem Tab)</span>
    </span>
  </a>
);

const AppsPage = () => {
  const device = getVisitorDevice();

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
      <h1 className="mb-2 text-2xl font-bold tracking-tight text-foreground-heading sm:text-3xl">
        Apps
      </h1>
      <p className="mb-7 max-w-prose text-sm text-grey-600 dark:text-grey-400 sm:text-base">
        Hol dir den Grünerator aufs Smartphone.
      </p>

      <Hero device={device} />

      {/* Doppelte die Hero-Karte — vorerst ausgeblendet, siehe AppCardsGrid oben.
      <div className="mb-1.5 flex flex-wrap items-center gap-2.5">
        <h2 className="text-lg font-bold text-foreground-heading sm:text-xl">
          Apps für dein Smartphone
        </h2>
        <Badge variant="outline">Experimentell</Badge>
      </div>
      <p className="mb-4 max-w-prose text-sm text-grey-600 dark:text-grey-400">
        Die Apps befinden sich noch in einer experimentellen Phase — es kann vereinzelt zu Fehlern
        kommen. Feedback hilft uns, sie besser zu machen.
      </p>

      <AppCardsGrid device={device} />
      */}

      <McpPointer />
    </div>
  );
};

export default AppsPage;
