import { protokollTypSchema, type Meeting } from '@gruenerator/contracts';
import { toast, useAnnouncement, WidgetCard, widgetAction } from '@gruenerator/ui';
import { PiTextAlignLeft } from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';

import { ActionMenu } from '../../../components/common/ActionMenu';
import { messageOf, useCreateProtokoll } from '../useMeetings';

export function SummaryCard({ meeting }: { meeting: Meeting }) {
  const navigate = useNavigate();
  const protokoll = useCreateProtokoll(meeting.id);
  const busy = 'Protokoll wird erstellt …';
  useAnnouncement(protokoll.isPending ? busy : '');
  return (
    <WidgetCard
      icon={PiTextAlignLeft}
      title="Zusammenfassung"
      actions={
        <ActionMenu
          actions={protokollTypSchema.options.map((typ) => ({
            label: typ,
            run: () =>
              protokoll.mutate(typ, {
                onSuccess: (documentId) => void navigate(`/office/${documentId}`),
                onError: (error) => toast.error(messageOf(error)),
              }),
          }))}
        >
          <button type="button" disabled={protokoll.isPending} className={widgetAction}>
            {protokoll.isPending ? busy : 'Protokoll erstellen'}
          </button>
        </ActionMenu>
      }
    >
      <p className="m-0 text-base leading-normal whitespace-pre-line">{meeting.analysis.summary}</p>
    </WidgetCard>
  );
}
