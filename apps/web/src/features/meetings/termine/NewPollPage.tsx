import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { useNavigate } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../../components/common/PageContainer';
import { useNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import { messageOf } from '../useMeetings';

import { pollPath } from './paths';
import { EMPTY_FIELDS, PollForm } from './PollForm';
import { toSlots } from './slots';
import { formPage } from './styles';
import { useCreatePoll } from './usePolls';

const TITLE = SCHEDULE_POLL_COPY.newTitle;
const BAR = { title: TITLE, canEdit: false, onRename: () => {} };

function NewPollPage() {
  const navigate = useNavigate();
  const create = useCreatePoll();
  const isInAppBar = useNativeEditorBar(BAR);
  return (
    <PageContainer bgClassName="bg-background" className={formPage}>
      <h1
        className={
          isInAppBar
            ? 'sr-only'
            : 'mt-0 mb-6 text-[28px] leading-tight font-bold text-foreground-heading'
        }
      >
        {TITLE}
      </h1>
      <PollForm
        initialFields={EMPTY_FIELDS}
        initialRows={[]}
        submitLabel="Umfrage erstellen"
        isSaving={create.isPending}
        error={create.error && messageOf(create.error)}
        onSubmit={(fields, rows) =>
          create.mutate(
            { ...fields, options: toSlots(rows) },
            { onSuccess: ({ shareToken }) => void navigate(`${pollPath(shareToken)}?teilen=1`) }
          )
        }
      />
    </PageContainer>
  );
}

export default withAuthRequired(NewPollPage, { title: TITLE });
