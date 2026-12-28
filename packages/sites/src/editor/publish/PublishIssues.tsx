import { type SiteDraft, type SitePublishIssue } from '@gruenerator/contracts';

import { fieldLabel } from '../../preview/fieldPaths';

/** Paths of a form that `fieldLabel` does not know. */
const FORMAT_LABELS: Record<string, string> = {
  'sections.format.intro': 'Kurz über dich',
  'sections.format.address': 'Adresse',
  'sections.format.postsFrom': 'Artikel aus',
  'sections.format.design': 'Design',
};

interface PublishIssuesProps {
  issues: SitePublishIssue[];
  /** For the labels: which block and card a path points at. */
  draft: SiteDraft;
  onPick: (path: string) => void;
}

export function PublishIssues({ issues, draft, onPick }: PublishIssuesProps) {
  return (
    <div className="flex flex-col gap-xs" role="group" aria-labelledby="publish-issues-title">
      <p id="publish-issues-title" className="m-0 text-sm font-medium">
        Das fehlt noch, bevor du veröffentlichen kannst:
      </p>
      <ul className="m-0 flex list-none flex-col gap-xs p-0">
        {issues.map((issue) => (
          <li key={`${issue.path}:${issue.message}`}>
            <button
              type="button"
              onClick={() => onPick(issue.path)}
              className="w-full rounded-md px-sm py-xs text-left text-sm text-foreground hover:bg-grey-100 dark:hover:bg-grey-700"
            >
              {issue.path === 'legal'
                ? 'Impressum'
                : (FORMAT_LABELS[issue.path] ?? fieldLabel(issue.path, draft))}
              : {issue.message}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
