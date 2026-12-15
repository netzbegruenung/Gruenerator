import {
  checkSiteHandle,
  SITE_HANDLE_MESSAGES,
  WEBSITE_DESCRIPTION_MIN,
  type SiteHeroLayout,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMediaUpload } from '@gruenerator/shared/media-library';
import { AIPromptInput } from '@gruenerator/ui';
import { useVoxtralDictation } from '@gruenerator/voice';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FiPaperclip, FiX } from 'react-icons/fi';

import '../styles/components/create-chat.css';

import { HERO_LAYOUT_LABELS } from '../editor/hero/HeroLayoutPicker';
import { useHandleCheck } from '../hooks/useHandleCheck';
import { formatAddress } from '../utils/siteAddress';

import { PhoneFrame } from './PhoneFrame';
import { type BlogDesign, type SiteDesign } from './siteDesign';

/** What the conversation hands over once the last question is answered. */
export interface CreateChoices {
  /** The person's own words; empty when a PDF is the source. */
  description: string;
  file: File | null;
  handle: string;
  /** A project the site belongs to; empty for a personal site. */
  groupId: string;
  design: SiteDesign;
  photo: string;
}

/** The run after the last answer, as the parent reports it. */
export type CreateRun =
  | { state: 'idle' }
  | { state: 'running'; label: string; canCancel: boolean }
  | { state: 'done' }
  | { state: 'failed'; message: string; canRetry: boolean };

type Stage =
  'start' | 'more' | 'address' | 'address-custom' | 'project' | 'hero' | 'blog' | 'run' | 'paused';

interface Line {
  id: number;
  from: 'ki' | 'me';
  text: ReactNode;
}

const HERO_ORDER: readonly SiteHeroLayout[] = ['portrait', 'vollbild', 'karte'];
const BLOG_YES: BlogDesign = 'cards';

/* The look of the app's chat: answers as in an assistant message, own words in the user bubble,
   choices as its follow-up suggestions. */
const KI = 'site-create__in m-0 text-sm leading-relaxed text-foreground';
const ME =
  'site-create__in m-0 ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-3xl bg-user-bubble px-4 py-3 text-sm text-foreground';
const CHIP =
  'cursor-pointer rounded-2xl border border-border bg-transparent px-4 py-2 text-left text-sm text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** What a typed answer to „Wie soll deine Seite oben aussehen?“ picks, if anything. */
function heroFromText(text: string): SiteHeroLayout | null {
  if (/portr/i.test(text)) return 'portrait';
  if (/voll/i.test(text)) return 'vollbild';
  if (/karte/i.test(text)) return 'karte';
  return null;
}

/** A typed address, the way the field would clean it. */
function cleanHandle(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^[^/]*\//, '')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Null when the address can be had, else the sentence that says why not. */
async function addressProblem(handle: string): Promise<string | null> {
  const local = checkSiteHandle(handle);
  if (!local.ok) return SITE_HANDLE_MESSAGES[local.reason];
  try {
    const res = await getContractsClient().sites.checkSubdomain({ query: { subdomain: handle } });
    if (res.status !== 200 || res.body.available) return null;
    return SITE_HANDLE_MESSAGES[res.body.reason ?? 'taken'];
  } catch {
    // Unreachable check: creating the site checks again and says so.
    return null;
  }
}

/** The three tops as small drawings (design: Porträt, Vollbild, Karte). */
function HeroSketch({ layout, photo }: { layout: SiteHeroLayout; photo: string }) {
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

interface CreateChatProps {
  /** The address offered first (from the person's name); empty when there is none. */
  suggestedHandle: string;
  publicOrigin: string | null;
  /** Projects the person administers; asked about only when there is one. */
  projects: ReadonlyArray<{ id: string; name: string }>;
  /** False once the personal quota is used up: a project is then required. */
  allowPersonal: boolean;
  run: CreateRun;
  /** The page as it is written; shown beside the conversation once the run starts. */
  preview: ReactNode;
  onCreate: (choices: CreateChoices) => void;
  onCancel: () => void;
  onRetry: () => void;
  onOpenEditor: () => void;
  /** A change asked for after the site is done; the editor's chat takes it over. */
  onChangeRequest: (text: string) => void;
  onBack?: () => void;
}

/**
 * The creator as a conversation: the person tells about themselves, then answers four short
 * questions (address, project, top of the page, blog). After the last answer the page grows
 * beside the conversation, and changes go on in the editor's chat.
 */
export function CreateChat({
  suggestedHandle,
  publicOrigin,
  projects,
  allowPersonal,
  run,
  preview,
  onCreate,
  onCancel,
  onRetry,
  onOpenEditor,
  onChangeRequest,
  onBack,
}: CreateChatProps) {
  const [stage, setStage] = useState<Stage>('start');
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState('');
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState('');
  const choices = useRef<CreateChoices>({
    description: '',
    file: null,
    handle: suggestedHandle,
    groupId: allowPersonal ? '' : (projects[0]?.id ?? ''),
    design: { heroLayout: 'portrait', blog: 'none' },
    photo: '',
  });
  const nextId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const suggestion = useHandleCheck(suggestedHandle, null);
  const { upload, isUploading } = useMediaUpload({
    onSuccess: (result) => {
      const url = `/api/share/${result.shareToken}/preview`;
      setPhoto(url);
      choices.current.photo = url;
    },
  });

  const say = (...add: Array<Omit<Line, 'id'>>) =>
    setLines((prev) => [...prev, ...add.map((line) => ({ ...line, id: nextId.current++ }))]);

  // The conversation reads top-down; each new line scrolls into view.
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, stage, run.state]);

  // Every new question hands the keyboard to the answer field.
  useEffect(() => {
    if (stage !== 'run') composer.current?.querySelector('textarea')?.focus();
  }, [stage]);

  const address = (handle: string) => formatAddress(publicOrigin, handle);

  const askHero = () => {
    say({ from: 'ki', text: 'Wie soll deine Seite oben aussehen?' });
    setStage('hero');
  };

  const afterAddress = () => {
    if (projects.length > 0) {
      say({ from: 'ki', text: 'Für wen ist die Seite?' });
      setStage('project');
    } else {
      askHero();
    }
  };

  const askAddress = () => {
    const usable =
      suggestedHandle !== '' &&
      suggestion !== 'taken' &&
      suggestion !== 'invalid' &&
      suggestion !== 'reserved';
    if (usable) {
      // The suggestion settles once the own sites have loaded; what "Passt" confirms is the
      // address shown now, not the one from the first render.
      choices.current.handle = suggestedHandle;
      say({
        from: 'ki',
        text: (
          <>
            Danke dir! Deine Seite liegt dann unter <strong>{address(suggestedHandle)}</strong>.
            Passt das?
          </>
        ),
      });
      setStage('address');
    } else {
      say({ from: 'ki', text: 'Danke dir! Welche Adresse soll deine Seite bekommen?' });
      setStage('address-custom');
    }
  };

  const takeDescription = (description: string) => {
    choices.current.description = description;
    if (!file && description.trim().length < WEBSITE_DESCRIPTION_MIN) {
      say({
        from: 'ki',
        text: 'Erzähl mir noch etwas mehr: wer du bist, wofür du kandidierst und zwei, drei Themen, die dir wichtig sind.',
      });
      setStage('more');
      return;
    }
    askAddress();
  };

  const start = () => {
    const typed = text.trim();
    if (!typed && !file) return;
    choices.current.file = file;
    say(
      { from: 'ki', text: 'Erzähl mir von dir.' },
      { from: 'me', text: typed || `PDF: ${file?.name ?? ''}` }
    );
    takeDescription(typed);
  };

  const tryAddress = async (raw: string) => {
    const handle = cleanHandle(raw);
    say({ from: 'me', text: raw });
    setBusy(true);
    const problem = await addressProblem(handle);
    setBusy(false);
    if (problem) {
      say({ from: 'ki', text: `${problem}. Welche Adresse möchtest du stattdessen?` });
      setStage('address-custom');
      return;
    }
    choices.current.handle = handle;
    afterAddress();
  };

  const pickProject = (id: string, label: string) => {
    choices.current.groupId = id;
    say({ from: 'me', text: label });
    askHero();
  };

  const pickHero = (layout: SiteHeroLayout) => {
    choices.current.design = { ...choices.current.design, heroLayout: layout };
    say(
      { from: 'me', text: HERO_LAYOUT_LABELS[layout] },
      { from: 'ki', text: 'Möchtest du auch einen Blog?' }
    );
    setStage('blog');
  };

  const pickBlog = (blog: BlogDesign, label: string) => {
    choices.current.design = { ...choices.current.design, blog };
    say({ from: 'me', text: label });
    setStage('run');
    onCreate({ ...choices.current });
  };

  const cancel = () => {
    onCancel();
    say(
      { from: 'me', text: 'Abbrechen' },
      { from: 'ki', text: 'Ich habe angehalten. Sag Bescheid, wenn ich weitermachen soll.' }
    );
    setStage('paused');
  };

  const resume = () => {
    say({ from: 'me', text: 'Weitermachen' });
    setStage('run');
    onCreate({ ...choices.current });
  };

  const attach = async (picked: File) => {
    if (picked.type === 'application/pdf') {
      if (stage !== 'start') return;
      setFile(picked);
      return;
    }
    if (!picked.type.startsWith('image/')) return;
    if (stage !== 'start') say({ from: 'me', text: `Foto: ${picked.name}` });
    const result = await upload(picked);
    if (result && stage !== 'start') {
      say({ from: 'ki', text: 'Danke, dein Foto kommt oben auf deine Seite.' });
    }
  };

  const done = run.state === 'done';

  const send = () => {
    const typed = input.trim();
    if (!typed || busy) return;
    setInput('');
    if (done) {
      onChangeRequest(typed);
      return;
    }
    switch (stage) {
      case 'more':
        say({ from: 'me', text: typed });
        takeDescription(`${choices.current.description}\n${typed}`.trim());
        return;
      case 'address':
        if (/^(passt|ja|ok|okay)\b/i.test(typed)) {
          say({ from: 'me', text: typed });
          afterAddress();
        } else {
          void tryAddress(typed);
        }
        return;
      case 'address-custom':
        void tryAddress(typed);
        return;
      case 'project': {
        const project = projects.find((p) => p.name.toLowerCase() === typed.toLowerCase());
        if (project) pickProject(project.id, project.name);
        else if (allowPersonal && /mich|ich|persönlich/i.test(typed)) pickProject('', typed);
        return;
      }
      case 'hero': {
        const layout = heroFromText(typed);
        if (layout) pickHero(layout);
        return;
      }
      case 'blog':
        pickBlog(/nein|ohne|kein/i.test(typed) ? 'none' : BLOG_YES, typed);
        return;
      default:
        return;
    }
  };

  const filePicker = (
    <>
      <button
        type="button"
        className="site-create__clip"
        aria-label={stage === 'start' ? 'Foto oder PDF anhängen' : 'Foto anhängen'}
        onClick={() => fileInput.current?.click()}
        disabled={isUploading}
      >
        <FiPaperclip className="size-[18px]" aria-hidden="true" />
      </button>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept={stage === 'start' ? 'image/*,.pdf,application/pdf' : 'image/*'}
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) void attach(picked);
        }}
      />
    </>
  );

  const head = (
    <header className="site-create__head">
      <div>
        {onBack && (
          <button
            type="button"
            className="site-create__quiet"
            aria-label="Abbrechen"
            onClick={onBack}
          >
            <FiX className="size-[22px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );

  if (stage === 'start') {
    const ready = text.trim() !== '' || file !== null;
    return (
      <div className="site-create">
        {head}
        <div className="mx-auto flex w-full max-w-3xl flex-grow flex-col items-center justify-center gap-8 pb-24 text-center">
          <h1 className="site-create__title">Erzähl mir von dir</h1>
          <div ref={composer} className="w-full">
            <AIPromptInput
              rows={3}
              className="max-w-none text-left"
              ariaLabel="Über dich"
              value={text}
              onChange={setText}
              onSubmit={start}
              canSubmit={ready && !isUploading}
              disabled={isUploading}
              placeholder="Wer bist du, wofür kandidierst du und was ist dir wichtig? Stichpunkte reichen."
              useDictation={useVoxtralDictation}
              toolbar={filePicker}
              footer={
                (file || photo || isUploading) && (
                  <p className="m-0 text-[16px]">
                    {file
                      ? `Die Seite entsteht aus ${file.name}.`
                      : isUploading
                        ? 'Foto wird hochgeladen …'
                        : 'Foto angehängt.'}
                    {(file || photo) && (
                      <button
                        type="button"
                        className="site-create__quiet ml-2 underline"
                        onClick={() => {
                          setFile(null);
                          setPhoto('');
                          choices.current.photo = '';
                        }}
                      >
                        Entfernen
                      </button>
                    )}
                  </p>
                )
              }
            />
          </div>
        </div>
      </div>
    );
  }

  const split = stage === 'run' || stage === 'paused' || run.state === 'done';
  const hint = done
    ? 'Was soll ich ändern?'
    : stage === 'address-custom'
      ? 'Deine Wunschadresse'
      : 'Antworten';
  const canType = done || (stage !== 'run' && stage !== 'paused');

  const conversation = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-6">
      <div
        ref={log}
        className="site-create__log"
        role="log"
        aria-live="polite"
        aria-label="Gespräch"
      >
        <div className="flex flex-col gap-5 px-1 pt-2 pb-3">
          {lines.map((line) =>
            line.from === 'ki' ? (
              <p key={line.id} className={KI}>
                {line.text}
              </p>
            ) : (
              <p key={line.id} className={ME}>
                {line.text}
              </p>
            )
          )}

          {stage === 'address' && (
            <div className="site-create__in flex flex-wrap gap-3">
              <button
                type="button"
                className={CHIP}
                onClick={() => {
                  say({ from: 'me', text: 'Passt' });
                  afterAddress();
                }}
              >
                Passt
              </button>
              <button
                type="button"
                className={CHIP}
                onClick={() => {
                  say(
                    { from: 'me', text: 'Andere Adresse' },
                    { from: 'ki', text: 'Kein Problem. Welche Adresse möchtest du?' }
                  );
                  setStage('address-custom');
                }}
              >
                Andere Adresse
              </button>
            </div>
          )}

          {stage === 'project' && (
            <div className="site-create__in flex flex-wrap gap-3">
              {allowPersonal && (
                <button type="button" className={CHIP} onClick={() => pickProject('', 'Für mich')}>
                  Für mich
                </button>
              )}
              {projects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  className={CHIP}
                  onClick={() => pickProject(project.id, project.name)}
                >
                  {project.name}
                </button>
              ))}
            </div>
          )}

          {stage === 'hero' && (
            <div className="site-create__in grid max-w-[560px] grid-cols-3 gap-4">
              {HERO_ORDER.map((layout) => (
                <button
                  key={layout}
                  type="button"
                  className="site-create__tile"
                  onClick={() => pickHero(layout)}
                >
                  <span aria-hidden="true">
                    <HeroSketch layout={layout} photo={photo} />
                  </span>
                  <span>{HERO_LAYOUT_LABELS[layout]}</span>
                </button>
              ))}
            </div>
          )}

          {stage === 'blog' && (
            <div className="site-create__in flex flex-wrap gap-3">
              <button
                type="button"
                className={CHIP}
                onClick={() => pickBlog(BLOG_YES, 'Ja, mit Blog')}
              >
                Ja, mit Blog
              </button>
              <button
                type="button"
                className={CHIP}
                onClick={() => pickBlog('none', 'Nein, ohne Blog')}
              >
                Nein, ohne Blog
              </button>
            </div>
          )}

          {stage === 'run' && run.state === 'running' && (
            <div className="site-create__in flex flex-col gap-3">
              <p className="m-0 text-sm leading-relaxed text-foreground">{run.label}</p>
              {run.canCancel && (
                <div>
                  <button type="button" className={CHIP} onClick={cancel}>
                    Abbrechen
                  </button>
                </div>
              )}
            </div>
          )}

          {stage === 'run' && run.state === 'failed' && (
            <div className="site-create__in flex flex-col gap-3">
              <p className="m-0 text-sm leading-relaxed text-foreground">{run.message}</p>
              {run.canRetry && (
                <div>
                  <button type="button" className={CHIP} onClick={onRetry}>
                    Noch einmal versuchen
                  </button>
                </div>
              )}
            </div>
          )}

          {stage === 'paused' && (
            <div className="site-create__in">
              <button type="button" className={CHIP} onClick={resume}>
                Weitermachen
              </button>
            </div>
          )}

          {done && (
            <p className={KI}>Deine Seite ist fertig. Schreib mir einfach, was ich ändern soll.</p>
          )}
        </div>
      </div>
      <div ref={composer} className="flex-shrink-0">
        <AIPromptInput
          rows={1}
          className="max-w-none"
          ariaLabel="Nachricht"
          value={input}
          onChange={setInput}
          onSubmit={send}
          canSubmit={canType && input.trim() !== ''}
          isLoading={busy}
          disabled={!canType}
          placeholder={hint}
          useDictation={useVoxtralDictation}
          toolbar={done ? null : filePicker}
        />
      </div>
    </div>
  );

  if (!split) {
    return (
      <div className="site-create h-full">
        {head}
        <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1">{conversation}</div>
      </div>
    );
  }

  return (
    <div className="site-create h-full">
      {head}
      {/* Wide: chat beside the phone. Narrow: the phone on top (it shrinks to fit), chat below. */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row lg:gap-8">
        <div className="order-2 flex min-h-0 min-w-0 flex-1 lg:order-1 lg:max-w-xl">
          {conversation}
        </div>
        <div className="order-1 flex h-[44dvh] min-w-0 flex-shrink-0 flex-col items-center gap-4 rounded-3xl bg-surface p-4 lg:order-2 lg:h-auto lg:flex-1 lg:p-8">
          <PhoneFrame>{preview}</PhoneFrame>
          <div className="grid min-h-[44px] place-items-center empty:hidden">
            {done && (
              <button
                type="button"
                className="site-create__in cursor-pointer rounded-full border-0 bg-primary-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-600/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                onClick={onOpenEditor}
              >
                Im Editor öffnen
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
