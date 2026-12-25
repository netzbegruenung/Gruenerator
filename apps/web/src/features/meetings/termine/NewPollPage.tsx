import { useNavigate } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../../components/common/PageContainer';
import { messageOf } from '../useMeetings';

import { pollPath } from './paths';
import { EMPTY_FIELDS, PollForm } from './PollForm';
import { toSlots } from './slots';
import { formPage } from './styles';
import { useCreatePoll } from './usePolls';

function NewPollPage() {
  const navigate = useNavigate();
  const create = useCreatePoll();
  return (
    <PageContainer bgClassName="bg-background" className={formPage}>
      <h1 className="mt-0 mb-6 text-[28px] leading-tight font-bold text-foreground-heading">
        Neue Terminumfrage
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

export default withAuthRequired(NewPollPage, { title: 'Neue Terminumfrage' });
